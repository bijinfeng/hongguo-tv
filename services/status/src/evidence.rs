//! Bounded, safe evidence shared by the scheduler and MCP queries.

use crate::{App, now_ms};
use rmcp::schemars::{self, JsonSchema};
use rusqlite::{Connection, params};
use serde::{Deserialize, Serialize};
use serde_json::Value;

pub(crate) const RETENTION_MS: u64 = 14 * 24 * 60 * 60 * 1000;
const MAX_EVENTS: i64 = 150_000;
pub(crate) const STEPS: [&str; 6] = [
    "content-site",
    "catalog-feed",
    "catalog-detail",
    "playback",
    "media",
    "github",
];

#[derive(Debug)]
pub(crate) enum QueryError {
    Invalid(&'static str),
    Storage,
    Budget,
    Missing,
}

impl From<rusqlite::Error> for QueryError {
    fn from(error: rusqlite::Error) -> Self {
        if error.sqlite_error_code() == Some(rusqlite::ErrorCode::OperationInterrupted) {
            Self::Budget
        } else {
            Self::Storage
        }
    }
}

#[derive(Clone, Serialize, JsonSchema)]
pub(crate) struct Identity {
    pub build_id: String,
    pub instance_id: String,
}

impl Identity {
    pub fn new() -> Result<Self, Box<dyn std::error::Error>> {
        let mut random = [0u8; 16];
        ring::rand::SecureRandom::fill(&ring::rand::SystemRandom::new(), &mut random)
            .map_err(|_| "system randomness unavailable")?;
        let version: Value = serde_json::from_str(include_str!("../../../product-version.json"))?;
        Ok(Self {
            build_id: format!(
                "{}+{}",
                version["version"]
                    .as_str()
                    .ok_or("product version missing")?,
                version["build"]
            ),
            instance_id: random.iter().map(|byte| format!("{byte:02x}")).collect(),
        })
    }
}

pub(crate) fn migrate(db: &mut Connection) -> Result<(), rusqlite::Error> {
    db.pragma_update(None, "journal_mode", "WAL")?;
    db.pragma_update(None, "busy_timeout", 5_000)?;
    let tx = db.transaction()?;
    tx.execute_batch(
        "CREATE TABLE IF NOT EXISTS runs (
        id INTEGER PRIMARY KEY AUTOINCREMENT, checked_at_ms INTEGER NOT NULL,
        report_json TEXT NOT NULL, completed INTEGER NOT NULL DEFAULT 1
    ); CREATE INDEX IF NOT EXISTS runs_checked_at ON runs(checked_at_ms);
    CREATE TABLE IF NOT EXISTS events (
        id INTEGER PRIMARY KEY AUTOINCREMENT, at_ms INTEGER NOT NULL,
        level TEXT NOT NULL, code TEXT NOT NULL, run_id INTEGER,
        build_id TEXT NOT NULL, instance_id TEXT NOT NULL, request_id TEXT NOT NULL,
        step TEXT, outcome TEXT, latency_ms INTEGER, http_status INTEGER, error_code TEXT
    );
    CREATE INDEX IF NOT EXISTS events_at ON events(at_ms);
    CREATE INDEX IF NOT EXISTS events_run ON events(run_id, id);
    CREATE TABLE IF NOT EXISTS steps (
        run_id INTEGER NOT NULL, step TEXT NOT NULL, outcome TEXT NOT NULL,
        latency_ms INTEGER NOT NULL, http_status INTEGER, error_code TEXT,
        PRIMARY KEY(run_id, step)
    );
    CREATE INDEX IF NOT EXISTS steps_step ON steps(step, run_id);
    CREATE TABLE IF NOT EXISTS component_states (
        component TEXT PRIMARY KEY, state TEXT NOT NULL,
        fail_streak INTEGER NOT NULL DEFAULT 0, pass_streak INTEGER NOT NULL DEFAULT 0,
        partial_streak INTEGER NOT NULL DEFAULT 0, updated_at_ms INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS incidents (
        id INTEGER PRIMARY KEY AUTOINCREMENT, component TEXT NOT NULL,
        severity TEXT NOT NULL, status TEXT NOT NULL, source TEXT NOT NULL,
        summary TEXT NOT NULL, started_at_ms INTEGER NOT NULL,
        ended_at_ms INTEGER, updated_at_ms INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS incidents_one_open
        ON incidents(component) WHERE status='open';
    CREATE INDEX IF NOT EXISTS incidents_started ON incidents(started_at_ms, id);
    CREATE TABLE IF NOT EXISTS incident_updates (
        id INTEGER PRIMARY KEY AUTOINCREMENT, incident_id INTEGER NOT NULL,
        at_ms INTEGER NOT NULL, status TEXT NOT NULL, message TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS incident_updates_incident ON incident_updates(incident_id, id);
    CREATE TABLE IF NOT EXISTS rollups (
        component TEXT NOT NULL, bucket_ms INTEGER NOT NULL, checks INTEGER NOT NULL DEFAULT 0,
        operational INTEGER NOT NULL DEFAULT 0, degraded INTEGER NOT NULL DEFAULT 0,
        outage INTEGER NOT NULL DEFAULT 0, no_data INTEGER NOT NULL DEFAULT 0,
        maintenance INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY(component, bucket_ms)
    );
    CREATE TABLE IF NOT EXISTS maintenance_windows (
        id INTEGER PRIMARY KEY AUTOINCREMENT, starts_at_ms INTEGER NOT NULL,
        ends_at_ms INTEGER NOT NULL, note TEXT NOT NULL, created_at_ms INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS maintenance_windows_span
        ON maintenance_windows(starts_at_ms, ends_at_ms);
    CREATE TABLE IF NOT EXISTS alert_deliveries (
        id INTEGER PRIMARY KEY AUTOINCREMENT, component TEXT NOT NULL,
        event TEXT NOT NULL, at_ms INTEGER NOT NULL, delivered INTEGER NOT NULL,
        error_code TEXT
    );
    CREATE INDEX IF NOT EXISTS alert_deliveries_cooldown
        ON alert_deliveries(component, event, delivered, at_ms);",
    )?;
    let has_completed = {
        let mut stmt = tx.prepare("PRAGMA table_info(runs)")?;
        let columns = stmt.query_map([], |r| r.get::<_, String>(1))?;
        columns
            .collect::<Result<Vec<_>, _>>()?
            .iter()
            .any(|name| name == "completed")
    };
    if !has_completed {
        tx.execute_batch("ALTER TABLE runs ADD COLUMN completed INTEGER NOT NULL DEFAULT 1;")?;
    }
    tx.commit()
}

/// Commit the check and its safe step evidence together; partial writes roll back.
pub(crate) fn complete_run(
    app: &App,
    run_id: i64,
    value: &mut Value,
    request_id: &str,
) -> Result<crate::health::Applied, rusqlite::Error> {
    let checked_at_ms = value["generatedAt"]
        .as_u64()
        .ok_or(rusqlite::Error::InvalidQuery)?;
    let mut db = app.db.lock().map_err(|_| rusqlite::Error::InvalidQuery)?;
    let tx = db.transaction()?;
    let applied =
        crate::health::apply_tx(&tx, value, checked_at_ms, app.config.latency_threshold_ms)?;
    value["overall"] = serde_json::json!(applied.overall);
    value["components"] = applied.components.clone();
    value["maintenance"] = serde_json::json!(applied.maintenance);
    let changed = tx.execute(
        "UPDATE runs SET checked_at_ms=?1, report_json=?2, completed=1 WHERE id=?3",
        params![checked_at_ms as i64, value.to_string(), run_id],
    )?;
    if changed != 1 {
        return Err(rusqlite::Error::QueryReturnedNoRows);
    }
    let steps = safe_steps(value);
    for step in &steps {
        tx.execute(
            "INSERT OR REPLACE INTO steps
                (run_id, step, outcome, latency_ms, http_status, error_code)
             VALUES (?1,?2,?3,?4,?5,?6)",
            params![
                run_id,
                step.id,
                step.outcome,
                step.latency_ms as i64,
                step.http_status,
                step.error_code
            ],
        )?;
        append_event(
            &tx,
            &app.identity,
            NewEvent {
                level: if step.outcome == "failed" {
                    "warn"
                } else {
                    "info"
                },
                code: "CHECK_STEP",
                run_id: Some(run_id),
                request_id,
                step: Some(step),
            },
        )?;
    }
    append_event(
        &tx,
        &app.identity,
        NewEvent {
            level: "info",
            code: "CHECK_COMPLETED",
            run_id: Some(run_id),
            request_id,
            step: None,
        },
    )?;
    prune(&tx, checked_at_ms)?;
    tx.commit().map(|()| applied)
}

/// Fixed event fields. No arbitrary text, upstream detail, URLs or raw errors.
pub(crate) struct NewEvent<'a> {
    pub level: &'a str,
    pub code: &'a str,
    pub run_id: Option<i64>,
    pub request_id: &'a str,
    pub step: Option<&'a SafeStep>,
}

pub(crate) fn append_event(
    db: &Connection,
    identity: &Identity,
    event: NewEvent<'_>,
) -> Result<(), rusqlite::Error> {
    let s = event.step;
    db.execute("INSERT INTO events (at_ms, level, code, run_id, build_id, instance_id, request_id,
        step, outcome, latency_ms, http_status, error_code) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12)",
        params![now_ms() as i64, event.level, event.code, event.run_id, identity.build_id,
            identity.instance_id, event.request_id, s.map(|s| s.id.as_str()),
            s.map(|s| s.outcome.as_str()), s.map(|s| s.latency_ms as i64),
            s.and_then(|s| s.http_status), s.and_then(|s| s.error_code.as_deref())])?;
    Ok(())
}

pub(crate) fn prune(db: &Connection, now: u64) -> Result<(), rusqlite::Error> {
    let cutoff = now.saturating_sub(RETENTION_MS) as i64;
    db.execute("DELETE FROM runs WHERE checked_at_ms < ?1", [cutoff])?;
    db.execute("DELETE FROM events WHERE at_ms < ?1 OR id <= (SELECT COALESCE(MAX(id),0) - ?2 FROM events)", params![cutoff, MAX_EVENTS])?;
    crate::health::prune(db, now)?;
    Ok(())
}

#[derive(Clone, Debug, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub(crate) struct Window {
    /// Inclusive Unix milliseconds. Defaults to 14 days before until_ms.
    pub since_ms: Option<u64>,
    /// Inclusive Unix milliseconds. Defaults to now; cannot be in the future.
    pub until_ms: Option<u64>,
    /// Page size, 1..=200; default 50.
    pub limit: Option<u16>,
    /// Exclusive id cursor returned as next_cursor by the previous page.
    pub cursor: Option<String>,
}

impl Window {
    pub fn bounds(&self) -> Result<(i64, i64, i64, i64), QueryError> {
        let now = now_ms();
        let until = self.until_ms.unwrap_or(now);
        let since = self.since_ms.unwrap_or(until.saturating_sub(RETENTION_MS));
        if since > until || until > now || until - since > RETENTION_MS || until > i64::MAX as u64 {
            return Err(QueryError::Invalid(
                "Use since_ms <= until_ms <= now and a window of at most 14 days",
            ));
        }
        let limit = self.limit.unwrap_or(50);
        if !(1..=200).contains(&limit) {
            return Err(QueryError::Invalid("limit must be between 1 and 200"));
        }
        let cursor = self
            .cursor
            .as_ref()
            .map(|s| s.parse::<i64>())
            .transpose()
            .map_err(|_| {
                QueryError::Invalid("cursor must be the positive id returned as next_cursor")
            })?
            .unwrap_or(i64::MAX);
        if cursor <= 0 {
            return Err(QueryError::Invalid("cursor must be positive"));
        }
        Ok((since as i64, until as i64, i64::from(limit), cursor))
    }
}

#[derive(Clone, Serialize, JsonSchema)]
pub(crate) struct SafeStep {
    pub id: String,
    pub outcome: String,
    pub latency_ms: u64,
    pub http_status: Option<u16>,
    pub error_code: Option<String>,
}

pub(crate) fn safe_steps(value: &Value) -> Vec<SafeStep> {
    STEPS
        .iter()
        .filter_map(|id| {
            let s = value
                .get("steps")?
                .as_array()?
                .iter()
                .find(|s| s["id"].as_str() == Some(id))?;
            let outcome = s["outcome"]
                .as_str()
                .filter(|s| ["ok", "failed", "skipped"].contains(s))
                .unwrap_or("unknown");
            Some(SafeStep {
                id: (*id).into(),
                outcome: outcome.into(),
                latency_ms: s["latencyMs"].as_u64().unwrap_or(0).min(i64::MAX as u64),
                http_status: s["httpStatus"]
                    .as_u64()
                    .filter(|s| (100..=599).contains(s))
                    .map(|s| s as u16),
                error_code: s["errorCode"]
                    .as_str()
                    .filter(|s| {
                        !s.is_empty()
                            && s.len() <= 80
                            && s.bytes()
                                .all(|b| b.is_ascii_uppercase() || b.is_ascii_digit() || b == b'_')
                    })
                    .map(str::to_owned),
            })
        })
        .collect()
}

#[derive(Serialize, JsonSchema)]
pub(crate) struct Check {
    pub run_id: Option<i64>,
    pub checked_at_ms: u64,
    pub completed: bool,
    pub overall: String,
    pub steps: Vec<SafeStep>,
}

fn project(id: i64, at: i64, completed: bool, text: String) -> Result<Check, QueryError> {
    let value: Value = serde_json::from_str(&text).map_err(|_| QueryError::Storage)?;
    let overall = value["overall"]
        .as_str()
        .filter(|s| {
            [
                "operational",
                "degraded",
                "outage",
                "unknown",
                "running",
                "failed",
            ]
            .contains(s)
        })
        .unwrap_or("unknown");
    Ok(Check {
        run_id: (id > 0).then_some(id),
        checked_at_ms: at.max(0) as u64,
        completed,
        overall: overall.into(),
        steps: safe_steps(&value),
    })
}

#[derive(Serialize, JsonSchema)]
pub(crate) struct Page<T> {
    pub items: Vec<T>,
    pub next_cursor: Option<String>,
    /// Keep this value as until_ms when following next_cursor.
    pub until_ms: u64,
}

struct QueryBudget<'a>(&'a mut Connection);

impl<'a> QueryBudget<'a> {
    fn new(db: &'a mut Connection) -> Result<Self, rusqlite::Error> {
        let started = std::time::Instant::now();
        db.progress_handler(
            1_000,
            Some(move || started.elapsed() > std::time::Duration::from_secs(2)),
        )?;
        Ok(Self(db))
    }
}

impl std::ops::Deref for QueryBudget<'_> {
    type Target = Connection;
    fn deref(&self) -> &Connection {
        self.0
    }
}

impl Drop for QueryBudget<'_> {
    fn drop(&mut self) {
        if self.0.progress_handler(0, None::<fn() -> bool>).is_err() {
            tracing::error!(
                code = "QUERY_BUDGET_RESET_FAILED",
                "SQLite query budget reset failed"
            );
        }
    }
}

pub(crate) fn get_check(app: &App, id: i64) -> Result<Check, QueryError> {
    if id <= 0 {
        return Err(QueryError::Invalid("run_id must be positive"));
    }
    let mut connection = app.db.lock().map_err(|_| QueryError::Storage)?;
    let db = QueryBudget::new(&mut connection)?;
    let mut stmt =
        db.prepare("SELECT id, checked_at_ms, completed, report_json FROM runs WHERE id=?1")?;
    let mut rows = stmt.query([id])?;
    let row = rows.next()?.ok_or(QueryError::Missing)?;
    project(row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)
}

pub(crate) fn list_checks(
    app: &App,
    window: &Window,
    step: Option<&str>,
    outcome: Option<&str>,
) -> Result<Page<Check>, QueryError> {
    let (since, until, limit, cursor) = window.bounds()?;
    if step.is_some_and(|s| !STEPS.contains(&s)) {
        return Err(QueryError::Invalid(
            "step must be one of content-site, catalog-feed, catalog-detail, playback, media, github",
        ));
    }
    if outcome.is_some_and(|s| !["ok", "failed", "skipped"].contains(&s)) {
        return Err(QueryError::Invalid("outcome must be ok, failed or skipped"));
    }
    let mut connection = app.db.lock().map_err(|_| QueryError::Storage)?;
    let db = QueryBudget::new(&mut connection)?;
    let mut stmt = db.prepare(
        "SELECT id, checked_at_ms, completed, report_json FROM runs
        WHERE checked_at_ms BETWEEN ?1 AND ?2 AND id < ?3
        AND ((?4 IS NULL AND ?5 IS NULL) OR EXISTS (
          SELECT 1 FROM json_each(report_json, '$.steps') s
          WHERE (?4 IS NULL OR json_extract(s.value,'$.id')=?4)
            AND (?5 IS NULL OR json_extract(s.value,'$.outcome')=?5)))
        ORDER BY id DESC LIMIT ?6",
    )?;
    let mut rows = stmt.query(params![since, until, cursor, step, outcome, limit + 1])?;
    let mut items = Vec::new();
    while let Some(row) = rows.next()? {
        items.push(project(row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)?);
    }
    let next_cursor = if items.len() > limit as usize {
        items.pop();
        items.last().and_then(|c| c.run_id.map(|id| id.to_string()))
    } else {
        None
    };
    Ok(Page {
        items,
        next_cursor,
        until_ms: until as u64,
    })
}

#[derive(Serialize, JsonSchema)]
pub(crate) struct Event {
    pub id: i64,
    pub at_ms: u64,
    pub level: String,
    pub code: String,
    pub run_id: Option<i64>,
    pub build_id: String,
    pub instance_id: String,
    pub request_id: String,
    pub step: Option<String>,
    pub outcome: Option<String>,
    pub latency_ms: Option<u64>,
    pub http_status: Option<u16>,
    pub error_code: Option<String>,
}

pub(crate) fn query_logs(
    app: &App,
    window: &Window,
    level: Option<&str>,
    run: Option<i64>,
) -> Result<Page<Event>, QueryError> {
    let (since, until, limit, cursor) = window.bounds()?;
    if level.is_some_and(|s| !["info", "warn", "error"].contains(&s)) {
        return Err(QueryError::Invalid("level must be info, warn or error"));
    }
    if run.is_some_and(|r| r <= 0) {
        return Err(QueryError::Invalid("run_id must be positive"));
    }
    let mut connection = app.db.lock().map_err(|_| QueryError::Storage)?;
    let db = QueryBudget::new(&mut connection)?;
    let mut stmt = db.prepare("SELECT id, at_ms, level, code, run_id, build_id, instance_id, request_id,
        step, outcome, latency_ms, http_status, error_code FROM events
        WHERE at_ms BETWEEN ?1 AND ?2 AND id < ?3 AND (?4 IS NULL OR level=?4) AND (?5 IS NULL OR run_id=?5)
        ORDER BY id DESC LIMIT ?6")?;
    let rows = stmt.query_map(params![since, until, cursor, level, run, limit + 1], |r| {
        Ok(Event {
            id: r.get(0)?,
            at_ms: r.get::<_, i64>(1)?.max(0) as u64,
            level: r.get(2)?,
            code: r.get(3)?,
            run_id: r.get(4)?,
            build_id: r.get(5)?,
            instance_id: r.get(6)?,
            request_id: r.get(7)?,
            step: r.get(8)?,
            outcome: r.get(9)?,
            latency_ms: r.get::<_, Option<i64>>(10)?.map(|n| n.max(0) as u64),
            http_status: r.get(11)?,
            error_code: r.get(12)?,
        })
    })?;
    let mut items = rows.collect::<Result<Vec<_>, _>>()?;
    let next_cursor = if items.len() > limit as usize {
        items.pop();
        items.last().map(|e| e.id.to_string())
    } else {
        None
    };
    Ok(Page {
        items,
        next_cursor,
        until_ms: until as u64,
    })
}

#[derive(Serialize, JsonSchema)]
pub(crate) struct Status {
    pub generated_at_ms: u64,
    pub stale: bool,
    pub overall: String,
    pub vantage: Vantage,
    pub runtime: Identity,
    pub database: String,
    pub check: Option<Check>,
    pub decode_verified: bool,
}

#[derive(Serialize, JsonSchema)]
pub(crate) struct Vantage {
    pub id: String,
    pub label: String,
}

pub(crate) fn status(app: &App) -> Result<Status, QueryError> {
    let snapshot = app
        .snapshot
        .lock()
        .map_err(|_| QueryError::Storage)?
        .clone();
    let mut connection = app.db.lock().map_err(|_| QueryError::Storage)?;
    let db = QueryBudget::new(&mut connection)?;
    db.query_row("SELECT 1", [], |r| r.get::<_, i64>(0))?;
    let now = now_ms();
    let stale = snapshot.as_ref().is_none_or(|s| {
        now.saturating_sub(s.checked_at_ms) > app.config.stale_after.as_millis() as u64
    });
    let snapshot = snapshot
        .map(|s| {
            project(
                s.value["runId"].as_i64().unwrap_or(0),
                s.checked_at_ms as i64,
                true,
                s.value.to_string(),
            )
        })
        .transpose()?;
    let overall = if stale {
        if snapshot.is_none() {
            "no_data"
        } else {
            "unknown"
        }
    } else {
        snapshot
            .as_ref()
            .map(|s| s.overall.as_str())
            .unwrap_or("no_data")
    };
    Ok(Status {
        generated_at_ms: now,
        stale,
        overall: overall.into(),
        vantage: Vantage {
            id: app.config.vantage_id.clone(),
            label: app.config.vantage_label.clone(),
        },
        runtime: app.identity.clone(),
        database: "ok".into(),
        check: snapshot,
        decode_verified: false,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn expensive_sql_is_interrupted_and_the_budget_is_cleared() {
        let mut db = Connection::open_in_memory().unwrap();
        {
            let budget = QueryBudget::new(&mut db).unwrap();
            let result = budget.query_row("WITH RECURSIVE n(x) AS (VALUES(0) UNION ALL SELECT x+1 FROM n WHERE x<1000000000) SELECT SUM(x) FROM n", [], |r| r.get::<_,i64>(0));
            assert_eq!(
                result.unwrap_err().sqlite_error_code(),
                Some(rusqlite::ErrorCode::OperationInterrupted)
            );
        }
        assert_eq!(
            db.query_row("SELECT 1", [], |r| r.get::<_, i64>(0))
                .unwrap(),
            1
        );
    }
}
