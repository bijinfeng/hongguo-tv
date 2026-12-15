//! Confirmed component health, incidents and fixed-window rollups.
//!
//! A single failed check is visible immediately as degraded, but an incident and alert are
//! only opened after the failure repeats. Recovery likewise needs two consecutive passes.

use crate::{
    App,
    evidence::{self, SafeStep},
    now_ms,
};
use rusqlite::{Connection, OptionalExtension, Transaction, params};
use serde_json::{Value, json};
use std::collections::BTreeMap;

pub(crate) const COMPONENTS: [&str; 6] = [
    "content-site",
    "catalog-feed",
    "catalog-detail",
    "playback",
    "media",
    "github",
];
const CORE_COMPONENTS: [&str; 4] = ["content-site", "catalog-feed", "catalog-detail", "playback"];
const ROLLUP_BUCKET_MS: u64 = 5 * 60 * 1000;
const ROLLUP_RETENTION_MS: u64 = 90 * 24 * 60 * 60 * 1000;
const INCIDENT_MERGE_MS: u64 = 30 * 60 * 1000;
const INCIDENT_RETENTION_MS: u64 = 2 * 365 * 24 * 60 * 60 * 1000;
const UPTIME_WINDOW_MS: u64 = 7 * 24 * 60 * 60 * 1000;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Health {
    Operational,
    Degraded,
    Outage,
    NoData,
    Maintenance,
}

impl Health {
    pub(crate) fn as_str(self) -> &'static str {
        match self {
            Self::Operational => "operational",
            Self::Degraded => "degraded",
            Self::Outage => "outage",
            Self::NoData => "no_data",
            Self::Maintenance => "maintenance",
        }
    }

    fn from_str(value: &str) -> Self {
        match value {
            "operational" => Self::Operational,
            "degraded" => Self::Degraded,
            "outage" => Self::Outage,
            "maintenance" => Self::Maintenance,
            _ => Self::NoData,
        }
    }

    fn label(self) -> &'static str {
        match self {
            Self::Operational => "正常",
            Self::Degraded => "异常",
            Self::Outage => "中断",
            Self::NoData => "无数据",
            Self::Maintenance => "维护中",
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum TransitionEvent {
    Opened,
    Escalated,
    Reopened,
    Recovered,
}

impl TransitionEvent {
    pub(crate) fn as_str(self) -> &'static str {
        match self {
            Self::Opened => "opened",
            Self::Escalated => "escalated",
            Self::Reopened => "reopened",
            Self::Recovered => "recovered",
        }
    }

    fn label(self) -> &'static str {
        match self {
            Self::Opened => "自动开启事件",
            Self::Escalated => "升级为中断",
            Self::Reopened => "事件重新开启",
            Self::Recovered => "服务恢复",
        }
    }
}

#[derive(Clone, Debug)]
pub(crate) struct Transition {
    pub(crate) component: &'static str,
    pub(crate) from: Health,
    pub(crate) to: Health,
    pub(crate) event: TransitionEvent,
    pub(crate) at_ms: u64,
    pub(crate) maintenance: bool,
}

impl Transition {
    pub(crate) fn message(&self, vantage: &str, status_page_url: &str) -> String {
        let change = if self.from == self.to {
            format!("当前{}", self.to.label())
        } else {
            format!("从{}变为{}", self.from.label(), self.to.label())
        };
        format!(
            "[红果] {}：{} {change}（监控点：{vantage}）。状态页：{status_page_url}",
            self.event.label(),
            self.component
        )
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Sample {
    Pass,
    Slow,
    Skipped,
    Fail,
}

#[derive(Clone, Copy, Debug)]
struct ComponentState {
    health: Health,
    fail_streak: i64,
    pass_streak: i64,
    partial_streak: i64,
}

#[derive(Clone, Copy, Debug)]
struct NextState {
    health: Health,
    fail_streak: i64,
    pass_streak: i64,
    partial_streak: i64,
}

impl NextState {
    fn confirmed(self) -> bool {
        matches!(self.health, Health::Operational | Health::Outage)
            || (self.health == Health::Degraded
                && (self.fail_streak >= 2 || self.partial_streak >= 2))
    }
}

pub(crate) struct Applied {
    pub(crate) overall: &'static str,
    pub(crate) components: Value,
    pub(crate) maintenance: bool,
    pub(crate) transitions: Vec<Transition>,
}

/// Advance every component and persist the confirmed state in the run transaction.
pub(crate) fn apply_tx(
    tx: &Transaction<'_>,
    value: &Value,
    checked_at_ms: u64,
    latency_threshold_ms: u64,
) -> Result<Applied, rusqlite::Error> {
    let maintenance = active_maintenance_id(tx, checked_at_ms)?.is_some();
    let steps = evidence::safe_steps(value);
    let mut states = BTreeMap::new();
    let mut transitions = Vec::new();
    for component in COMPONENTS {
        let previous = load_state(tx, component)?;
        let sample = sample_for(&steps, component, latency_threshold_ms);
        let next = advance(previous, sample);
        persist_state(tx, component, next, checked_at_ms)?;
        let from = previous.map_or(Health::NoData, |state| state.health);
        let event = reconcile_incident(tx, component, from, next, checked_at_ms)?;
        if let Some(event) = event {
            transitions.push(Transition {
                component,
                from,
                to: next.health,
                event,
                at_ms: checked_at_ms,
                maintenance,
            });
        }
        let rollup_health = if maintenance {
            Health::Maintenance
        } else {
            next.health
        };
        upsert_rollup(tx, component, checked_at_ms, rollup_health)?;
        states.insert(component, next.health);
    }
    let overall = aggregate(&states, maintenance);
    let components = states
        .iter()
        .map(|(component, health)| ((*component).to_owned(), json!(health.as_str())))
        .collect::<serde_json::Map<_, _>>();
    Ok(Applied {
        overall: overall.as_str(),
        components: Value::Object(components),
        maintenance,
        transitions,
    })
}

fn sample_for(steps: &[SafeStep], component: &str, latency_threshold_ms: u64) -> Sample {
    let Some(step) = steps.iter().find(|step| step.id == component) else {
        return Sample::Skipped;
    };
    match step.outcome.as_str() {
        "ok" if step.latency_ms > latency_threshold_ms => Sample::Slow,
        "ok" => Sample::Pass,
        "degraded" => Sample::Slow,
        "failed" => Sample::Fail,
        _ => Sample::Skipped,
    }
}

fn advance(previous: Option<ComponentState>, sample: Sample) -> NextState {
    let Some(previous) = previous else {
        return match sample {
            Sample::Pass => NextState {
                health: Health::Operational,
                fail_streak: 0,
                pass_streak: 1,
                partial_streak: 0,
            },
            Sample::Slow => NextState {
                health: Health::Degraded,
                fail_streak: 0,
                pass_streak: 0,
                partial_streak: 1,
            },
            Sample::Skipped => NextState {
                health: Health::NoData,
                fail_streak: 0,
                pass_streak: 0,
                partial_streak: 1,
            },
            Sample::Fail => NextState {
                health: Health::Degraded,
                fail_streak: 1,
                pass_streak: 0,
                partial_streak: 0,
            },
        };
    };
    match sample {
        Sample::Pass => {
            let pass_streak = previous.pass_streak + 1;
            let health = if pass_streak >= 2 || previous.health == Health::Operational {
                Health::Operational
            } else {
                Health::Degraded
            };
            NextState {
                health,
                fail_streak: 0,
                pass_streak,
                partial_streak: 0,
            }
        }
        Sample::Slow => NextState {
            health: if previous.health == Health::Outage {
                Health::Outage
            } else {
                Health::Degraded
            },
            fail_streak: 0,
            pass_streak: 0,
            partial_streak: previous.partial_streak + 1,
        },
        Sample::Skipped => {
            let partial_streak = previous.partial_streak + 1;
            NextState {
                health: if previous.health == Health::Outage {
                    Health::Outage
                } else if partial_streak >= 2 {
                    Health::Degraded
                } else {
                    Health::NoData
                },
                fail_streak: 0,
                pass_streak: 0,
                partial_streak,
            }
        }
        Sample::Fail => {
            let fail_streak = previous.fail_streak + 1;
            NextState {
                health: if fail_streak >= 3 {
                    Health::Outage
                } else {
                    Health::Degraded
                },
                fail_streak,
                pass_streak: 0,
                partial_streak: 0,
            }
        }
    }
}

fn aggregate(states: &BTreeMap<&'static str, Health>, maintenance: bool) -> Health {
    if maintenance {
        return Health::Maintenance;
    }
    if CORE_COMPONENTS
        .iter()
        .any(|component| states.get(component) == Some(&Health::Outage))
    {
        return Health::Outage;
    }
    if states
        .values()
        .any(|health| matches!(health, Health::Degraded | Health::Outage))
    {
        return Health::Degraded;
    }
    if states.values().all(|health| *health == Health::NoData) {
        return Health::NoData;
    }
    if states.values().any(|health| *health == Health::NoData) {
        return Health::Degraded;
    }
    Health::Operational
}

fn load_state(db: &Connection, component: &str) -> Result<Option<ComponentState>, rusqlite::Error> {
    db.query_row(
        "SELECT state, fail_streak, pass_streak, partial_streak
         FROM component_states WHERE component=?1",
        [component],
        |row| {
            Ok(ComponentState {
                health: Health::from_str(&row.get::<_, String>(0)?),
                fail_streak: row.get(1)?,
                pass_streak: row.get(2)?,
                partial_streak: row.get(3)?,
            })
        },
    )
    .optional()
}

fn persist_state(
    db: &Connection,
    component: &str,
    state: NextState,
    at_ms: u64,
) -> Result<(), rusqlite::Error> {
    db.execute(
        "INSERT INTO component_states
            (component, state, fail_streak, pass_streak, partial_streak, updated_at_ms)
         VALUES (?1,?2,?3,?4,?5,?6)
         ON CONFLICT(component) DO UPDATE SET
            state=excluded.state, fail_streak=excluded.fail_streak,
            pass_streak=excluded.pass_streak, partial_streak=excluded.partial_streak,
            updated_at_ms=excluded.updated_at_ms",
        params![
            component,
            state.health.as_str(),
            state.fail_streak,
            state.pass_streak,
            state.partial_streak,
            at_ms as i64
        ],
    )?;
    Ok(())
}

fn reconcile_incident(
    tx: &Transaction<'_>,
    component: &'static str,
    from: Health,
    next: NextState,
    at_ms: u64,
) -> Result<Option<TransitionEvent>, rusqlite::Error> {
    if !next.confirmed() {
        return Ok(None);
    }
    if next.health == Health::Operational {
        if from == Health::Operational {
            return Ok(None);
        }
        let open = open_incident(tx, component)?;
        let Some((id, _)) = open else {
            return Ok(None);
        };
        tx.execute(
            "UPDATE incidents SET status='resolved', ended_at_ms=?1, updated_at_ms=?1 WHERE id=?2",
            params![at_ms as i64, id],
        )?;
        add_update(
            tx,
            id,
            at_ms,
            "recovered",
            &format!("{component} 连续通过检查，自动恢复"),
        )?;
        return Ok(Some(TransitionEvent::Recovered));
    }
    if !matches!(next.health, Health::Degraded | Health::Outage) {
        return Ok(None);
    }
    if let Some((id, severity)) = open_incident(tx, component)? {
        if next.health == Health::Outage && severity != "outage" {
            tx.execute(
                "UPDATE incidents SET severity='outage', updated_at_ms=?1 WHERE id=?2",
                params![at_ms as i64, id],
            )?;
            add_update(
                tx,
                id,
                at_ms,
                "escalated",
                &format!("{component} 连续失败达到阈值，升级为中断"),
            )?;
            return Ok(Some(TransitionEvent::Escalated));
        }
        return Ok(None);
    }
    let severity = if next.health == Health::Outage {
        "outage"
    } else {
        "degraded"
    };
    let merge_before = at_ms.saturating_sub(INCIDENT_MERGE_MS) as i64;
    let merged: Option<i64> = tx
        .query_row(
            "SELECT id FROM incidents
             WHERE component=?1 AND status='resolved' AND ended_at_ms>=?2
             ORDER BY id DESC LIMIT 1",
            params![component, merge_before],
            |row| row.get(0),
        )
        .optional()?;
    let summary = if severity == "outage" {
        format!("{component} 连续失败，确认中断")
    } else {
        format!("{component} 连续检查未通过")
    };
    if let Some(id) = merged {
        tx.execute(
            "UPDATE incidents SET severity=?1, status='open', summary=?2,
                ended_at_ms=NULL, updated_at_ms=?3 WHERE id=?4",
            params![severity, summary, at_ms as i64, id],
        )?;
        add_update(
            tx,
            id,
            at_ms,
            "reopened",
            &format!("{component} 在合并窗口内再次异常，重新开启事件"),
        )?;
        return Ok(Some(TransitionEvent::Reopened));
    }
    tx.execute(
        "INSERT INTO incidents
            (component, severity, status, source, summary, started_at_ms, updated_at_ms)
         VALUES (?1,?2,'open','automatic',?3,?4,?4)",
        params![component, severity, summary, at_ms as i64],
    )?;
    let id = tx.last_insert_rowid();
    add_update(
        tx,
        id,
        at_ms,
        "opened",
        &format!("{component} 连续检查未通过，自动开启事件"),
    )?;
    Ok(Some(TransitionEvent::Opened))
}

fn open_incident(
    db: &Connection,
    component: &str,
) -> Result<Option<(i64, String)>, rusqlite::Error> {
    db.query_row(
        "SELECT id, severity FROM incidents WHERE component=?1 AND status='open' LIMIT 1",
        [component],
        |row| Ok((row.get(0)?, row.get(1)?)),
    )
    .optional()
}

fn add_update(
    db: &Connection,
    incident_id: i64,
    at_ms: u64,
    status: &str,
    message: &str,
) -> Result<(), rusqlite::Error> {
    db.execute(
        "INSERT INTO incident_updates(incident_id, at_ms, status, message) VALUES (?1,?2,?3,?4)",
        params![incident_id, at_ms as i64, status, message],
    )?;
    Ok(())
}

fn active_maintenance_id(db: &Connection, at_ms: u64) -> Result<Option<i64>, rusqlite::Error> {
    db.query_row(
        "SELECT id FROM maintenance_windows
         WHERE starts_at_ms<=?1 AND ends_at_ms>?1 ORDER BY id DESC LIMIT 1",
        [at_ms as i64],
        |row| row.get(0),
    )
    .optional()
}

fn upsert_rollup(
    db: &Connection,
    component: &str,
    at_ms: u64,
    health: Health,
) -> Result<(), rusqlite::Error> {
    let bucket = (at_ms / ROLLUP_BUCKET_MS * ROLLUP_BUCKET_MS) as i64;
    let (operational, degraded, outage, no_data, maintenance) = match health {
        Health::Operational => (1, 0, 0, 0, 0),
        Health::Degraded => (0, 1, 0, 0, 0),
        Health::Outage => (0, 0, 1, 0, 0),
        Health::NoData => (0, 0, 0, 1, 0),
        Health::Maintenance => (0, 0, 0, 0, 1),
    };
    db.execute(
        "INSERT INTO rollups
            (component, bucket_ms, checks, operational, degraded, outage, no_data, maintenance)
         VALUES (?1,?2,1,?3,?4,?5,?6,?7)
         ON CONFLICT(component, bucket_ms) DO UPDATE SET
            checks=checks+1, operational=operational+excluded.operational,
            degraded=degraded+excluded.degraded, outage=outage+excluded.outage,
            no_data=no_data+excluded.no_data, maintenance=maintenance+excluded.maintenance",
        params![
            component,
            bucket,
            operational,
            degraded,
            outage,
            no_data,
            maintenance
        ],
    )?;
    Ok(())
}

pub(crate) fn prune(db: &Connection, now: u64) -> Result<(), rusqlite::Error> {
    db.execute(
        "DELETE FROM steps WHERE run_id NOT IN (SELECT id FROM runs)",
        [],
    )?;
    db.execute(
        "DELETE FROM rollups WHERE bucket_ms < ?1",
        [now.saturating_sub(ROLLUP_RETENTION_MS) as i64],
    )?;
    db.execute(
        "DELETE FROM maintenance_windows WHERE ends_at_ms < ?1",
        [now.saturating_sub(ROLLUP_RETENTION_MS) as i64],
    )?;
    db.execute(
        "DELETE FROM alert_deliveries WHERE at_ms < ?1",
        [now.saturating_sub(ROLLUP_RETENTION_MS) as i64],
    )?;
    db.execute(
        "DELETE FROM incidents WHERE status='resolved' AND ended_at_ms < ?1",
        [now.saturating_sub(INCIDENT_RETENTION_MS) as i64],
    )?;
    db.execute(
        "DELETE FROM incident_updates WHERE incident_id NOT IN (SELECT id FROM incidents)",
        [],
    )?;
    Ok(())
}

pub(crate) fn active_window(app: &App, at_ms: u64) -> bool {
    app.db
        .lock()
        .ok()
        .and_then(|db| active_maintenance_id(&db, at_ms).ok().flatten())
        .is_some()
}

pub(crate) fn overall_now(app: &App, at_ms: u64) -> Option<&'static str> {
    let db = app.db.lock().ok()?;
    let maintenance = active_maintenance_id(&db, at_ms).ok()?.is_some();
    let mut states = BTreeMap::new();
    for component in COMPONENTS {
        let health = load_state(&db, component).ok()??.health;
        states.insert(component, health);
    }
    Some(aggregate(&states, maintenance).as_str())
}

pub(crate) fn create_maintenance(
    app: &App,
    starts_at_ms: u64,
    ends_at_ms: u64,
    note: &str,
) -> Result<i64, rusqlite::Error> {
    let db = app.db.lock().map_err(|_| rusqlite::Error::InvalidQuery)?;
    db.execute(
        "INSERT INTO maintenance_windows(starts_at_ms, ends_at_ms, note, created_at_ms)
         VALUES (?1,?2,?3,?4)",
        params![
            starts_at_ms as i64,
            ends_at_ms as i64,
            note,
            now_ms() as i64
        ],
    )?;
    Ok(db.last_insert_rowid())
}

pub(crate) fn remove_maintenance(app: &App, id: i64) -> Result<bool, rusqlite::Error> {
    let db = app.db.lock().map_err(|_| rusqlite::Error::InvalidQuery)?;
    Ok(db.execute("DELETE FROM maintenance_windows WHERE id=?1", [id])? == 1)
}

pub(crate) fn uptime(app: &App, window_ms: u64) -> Value {
    let now = now_ms();
    let mut components = serde_json::Map::new();
    if let Ok(db) = app.db.lock() {
        for component in COMPONENTS {
            let row = db.query_row(
                "SELECT COALESCE(SUM(checks),0), COALESCE(SUM(operational),0),
                    COALESCE(SUM(degraded),0), COALESCE(SUM(outage),0),
                    COALESCE(SUM(no_data),0), COALESCE(SUM(maintenance),0)
                 FROM rollups WHERE component=?1 AND bucket_ms>=?2",
                params![component, now.saturating_sub(window_ms) as i64],
                |row| {
                    Ok((
                        row.get::<_, i64>(0)?,
                        row.get::<_, i64>(1)?,
                        row.get::<_, i64>(2)?,
                        row.get::<_, i64>(3)?,
                        row.get::<_, i64>(4)?,
                        row.get::<_, i64>(5)?,
                    ))
                },
            );
            let Ok((checks, operational, degraded, outage, no_data, maintenance)) = row else {
                continue;
            };
            let measured = checks - no_data - maintenance;
            let percent = (measured > 0).then(|| {
                let up = operational + degraded;
                (up as f64 / measured as f64 * 1000.0).round() / 10.0
            });
            components.insert(
                component.to_owned(),
                json!({
                    "percent": percent,
                    "checks": checks,
                    "operational": operational,
                    "degraded": degraded,
                    "outage": outage,
                    "noData": no_data,
                    "maintenance": maintenance,
                }),
            );
        }
    }
    json!({ "windowMs": window_ms, "components": components })
}

pub(crate) fn uptime_window_ms() -> u64 {
    UPTIME_WINDOW_MS
}

pub(crate) fn open_incidents(app: &App, limit: i64) -> Value {
    let Ok(db) = app.db.lock() else {
        return json!([]);
    };
    let Ok(mut statement) = db.prepare(
        "SELECT id, component, severity, started_at_ms, updated_at_ms
         FROM incidents WHERE status='open' ORDER BY updated_at_ms DESC LIMIT ?1",
    ) else {
        return json!([]);
    };
    let items = statement
        .query_map([limit], |row| {
            Ok(json!({
                "id": row.get::<_, i64>(0)?,
                "component": row.get::<_, String>(1)?,
                "severity": row.get::<_, String>(2)?,
                "startedAt": row.get::<_, i64>(3)?,
                "updatedAt": row.get::<_, i64>(4)?,
            }))
        })
        .and_then(|rows| rows.collect::<Result<Vec<_>, _>>())
        .unwrap_or_default();
    Value::Array(items)
}

pub(crate) fn list_incidents(app: &App, days: u64) -> Result<Value, rusqlite::Error> {
    let now = now_ms();
    let since = now.saturating_sub(days * 24 * 60 * 60 * 1000) as i64;
    let db = app.db.lock().map_err(|_| rusqlite::Error::InvalidQuery)?;
    let mut statement = db.prepare(
        "SELECT id, component, severity, status, source, summary,
            started_at_ms, ended_at_ms, updated_at_ms
         FROM incidents WHERE ended_at_ms IS NULL OR ended_at_ms>=?1
         ORDER BY started_at_ms DESC, id DESC LIMIT 200",
    )?;
    let mut rows = statement.query([since])?;
    let mut items = Vec::new();
    while let Some(row) = rows.next()? {
        let id: i64 = row.get(0)?;
        let mut updates = db.prepare(
            "SELECT at_ms, status, message FROM incident_updates
             WHERE incident_id=?1 ORDER BY id ASC LIMIT 50",
        )?;
        let updates = updates
            .query_map([id], |update| {
                Ok(json!({
                    "at": update.get::<_, i64>(0)?,
                    "status": update.get::<_, String>(1)?,
                    "message": update.get::<_, String>(2)?,
                }))
            })?
            .collect::<Result<Vec<_>, _>>()?;
        items.push(json!({
            "id": id,
            "component": row.get::<_, String>(1)?,
            "severity": row.get::<_, String>(2)?,
            "status": row.get::<_, String>(3)?,
            "source": row.get::<_, String>(4)?,
            "summary": row.get::<_, String>(5)?,
            "startedAt": row.get::<_, i64>(6)?,
            "endedAt": row.get::<_, Option<i64>>(7)?,
            "updatedAt": row.get::<_, i64>(8)?,
            "updates": updates,
        }));
    }
    Ok(json!({
        "generatedAt": now,
        "days": days,
        "items": items,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn test_app() -> std::sync::Arc<App> {
        let mut db = Connection::open_in_memory().unwrap();
        evidence::migrate(&mut db).unwrap();
        std::sync::Arc::new(App {
            config: crate::Config {
                host: "127.0.0.1".into(),
                port: 0,
                data_dir: PathBuf::new(),
                site_origins: vec![],
                vantage_id: "test".into(),
                vantage_label: "Fixture".into(),
                interval: std::time::Duration::from_secs(60),
                stale_after: std::time::Duration::from_secs(150),
                latency_threshold_ms: 5000,
                status_page_url: "https://site.example/status/".into(),
                alert: None,
                admin_token: None,
                operator_auth: None,
                session_ttl: std::time::Duration::from_secs(12 * 60 * 60),
                session_secure: false,
                mcp: None,
            },
            identity: evidence::Identity::new().unwrap(),
            db: std::sync::Mutex::new(db),
            snapshot: std::sync::Mutex::new(None),
            run_lock: tokio::sync::Mutex::new(()),
            tick: std::sync::Mutex::new(None),
            sessions: std::sync::Mutex::new(std::collections::HashMap::new()),
            github: crate::github::Checker::production(),
        })
    }

    fn report(samples: &[(&str, &str, u64)]) -> Value {
        let steps = samples
            .iter()
            .map(|(id, outcome, latency)| {
                json!({"id": id, "outcome": outcome, "latencyMs": latency})
            })
            .collect::<Vec<_>>();
        json!({"generatedAt": 1, "steps": steps})
    }

    fn apply(app: &App, value: &Value, at: u64) -> Applied {
        let mut db = app.db.lock().unwrap();
        let tx = db.transaction().unwrap();
        let applied = apply_tx(&tx, value, at, app.config.latency_threshold_ms).unwrap();
        tx.commit().unwrap();
        applied
    }

    fn full(outcome: &str) -> Value {
        report(
            &COMPONENTS
                .iter()
                .map(|component| (*component, outcome, 30))
                .collect::<Vec<_>>(),
        )
    }

    #[test]
    fn failures_need_three_checks_and_recovery_two_passes() {
        let app = test_app();
        assert_eq!(apply(&app, &full("ok"), 1).overall, "operational");
        let first = apply(&app, &full("failed"), 2);
        assert_eq!(first.overall, "degraded");
        assert!(first.transitions.is_empty());
        let second = apply(&app, &full("failed"), 3);
        assert_eq!(second.transitions.len(), 6);
        assert_eq!(
            open_incident(&app.db.lock().unwrap(), "media")
                .unwrap()
                .unwrap()
                .1,
            "degraded"
        );
        let third = apply(&app, &full("failed"), 4);
        assert_eq!(third.overall, "outage");
        assert_eq!(
            open_incident(&app.db.lock().unwrap(), "media")
                .unwrap()
                .unwrap()
                .1,
            "outage"
        );
        let pass_one = apply(&app, &full("ok"), 5);
        assert_eq!(pass_one.overall, "degraded");
        assert!(pass_one.transitions.is_empty());
        let pass_two = apply(&app, &full("ok"), 6);
        assert_eq!(pass_two.overall, "operational");
        assert_eq!(pass_two.transitions.len(), 6);
        assert!(
            open_incident(&app.db.lock().unwrap(), "media")
                .unwrap()
                .is_none()
        );
    }

    #[test]
    fn skipped_and_slow_samples_stay_out_of_outage() {
        let mut state = advance(None, Sample::Pass);
        state = advance(Some(state.component()), Sample::Skipped);
        assert_eq!(state.health, Health::NoData);
        state = advance(Some(state.component()), Sample::Skipped);
        assert_eq!(state.health, Health::Degraded);
        assert!(state.confirmed());
        state = advance(Some(state.component()), Sample::Slow);
        assert_eq!(state.health, Health::Degraded);
        assert!(state.confirmed());
        state = advance(Some(state.component()), Sample::Fail);
        assert_eq!(state.health, Health::Degraded);
        assert!(!state.confirmed());
        state = advance(Some(state.component()), Sample::Fail);
        assert_eq!(state.health, Health::Degraded);
        state = advance(Some(state.component()), Sample::Fail);
        assert_eq!(state.health, Health::Outage);
    }

    impl NextState {
        fn component(self) -> ComponentState {
            ComponentState {
                health: self.health,
                fail_streak: self.fail_streak,
                pass_streak: self.pass_streak,
                partial_streak: self.partial_streak,
            }
        }
    }

    #[test]
    fn incidents_merge_within_thirty_minutes_and_rollups_expose_uptime() {
        let app = test_app();
        let base = now_ms() - 100_000;
        apply(&app, &full("failed"), base + 1);
        let opened = apply(&app, &full("failed"), base + 2);
        let id = open_incident(&app.db.lock().unwrap(), "media")
            .unwrap()
            .unwrap()
            .0;
        apply(&app, &full("failed"), base + 3);
        apply(&app, &full("ok"), base + 4);
        let recovered = apply(&app, &full("ok"), base + 5);
        assert_eq!(recovered.transitions[0].event, TransitionEvent::Recovered);
        apply(&app, &full("failed"), base + 6);
        let reopened = apply(&app, &full("failed"), base + 7);
        assert_eq!(reopened.transitions[0].event, TransitionEvent::Reopened);
        assert_eq!(
            open_incident(&app.db.lock().unwrap(), "media")
                .unwrap()
                .unwrap()
                .0,
            id
        );
        assert_eq!(opened.transitions.len(), 6);
        let value = uptime(&app, UPTIME_WINDOW_MS);
        assert!(value["components"]["media"]["checks"].as_i64().unwrap() >= 7);
        let incidents = list_incidents(&app, 90).unwrap();
        let item = incidents["items"]
            .as_array()
            .unwrap()
            .iter()
            .find(|item| item["component"] == "media")
            .unwrap();
        assert_eq!(item["id"], id);
    }

    #[test]
    fn a_media_outage_degrades_the_service_without_claiming_a_core_outage() {
        let app = test_app();
        let mut value = full("ok");
        value["steps"][4]["outcome"] = json!("failed");
        apply(&app, &value, 1);
        apply(&app, &value, 2);
        let applied = apply(&app, &value, 3);
        assert_eq!(applied.overall, "degraded");
        assert_eq!(applied.components["media"], "outage");
        assert_eq!(applied.components["playback"], "operational");
    }

    #[test]
    fn maintenance_labels_checks_and_hides_alerts() {
        let app = test_app();
        let base = now_ms() - 100_000;
        let id = create_maintenance(&app, base + 1, base + 100_000, "fixture").unwrap();
        let applied = apply(&app, &full("ok"), base + 2);
        assert!(applied.maintenance);
        assert_eq!(applied.overall, "maintenance");
        assert!(active_window(&app, base + 2));
        assert!(remove_maintenance(&app, id).unwrap());
        assert!(!active_window(&app, base + 2));
        let value = uptime(&app, UPTIME_WINDOW_MS);
        assert_eq!(value["components"]["media"]["maintenance"], 1);
    }
}
