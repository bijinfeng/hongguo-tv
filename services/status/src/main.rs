//! Read-only status service for the client dependency chain.
//!
//! The scheduler runs the core diagnostic once per interval. The HTTP surface is public and
//! read-only; the static site consumes it. No media, credentials or upstream URLs are stored.

mod evidence;
mod mcp;

use axum::{
    Json, Router,
    extract::State,
    http::{HeaderMap, HeaderValue, StatusCode, header},
    response::{IntoResponse, Response},
    routing::get,
};
use hongguo_core::diagnostic::{
    self, DiagnosticClients, DiagnosticReport, DiagnosticStep, StepOutcome,
};
use rusqlite::{Connection, params};
use serde_json::{Value, json};
use std::{
    env,
    net::SocketAddr,
    path::PathBuf,
    sync::{Arc, Mutex},
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use tokio::net::TcpListener;
use tower_http::{cors::CorsLayer, trace::TraceLayer};
use tracing::{error, info, warn};

const SCHEMA_VERSION: u32 = 1;
const DEFAULT_INTERVAL_SECONDS: u64 = 60;
const STALE_MULTIPLIER: u64 = 3;
const HISTORY_BUCKET_MS: u64 = 3 * 60 * 60 * 1000;
const HISTORY_WINDOW_MS: u64 = 7 * 24 * 60 * 60 * 1000;

#[derive(Clone)]
struct Config {
    port: u16,
    data_dir: PathBuf,
    site_origins: Vec<HeaderValue>,
    vantage_id: String,
    vantage_label: String,
    interval: Duration,
    stale_after: Duration,
    mcp: Option<mcp::Config>,
}

struct App {
    config: Config,
    identity: evidence::Identity,
    db: Mutex<Connection>,
    snapshot: Mutex<Option<Snapshot>>,
}

#[derive(Clone)]
struct Snapshot {
    value: Value,
    checked_at_ms: u64,
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env().unwrap_or_else(|_| "info".into()),
        )
        .init();

    let config = Config::from_env()?;
    std::fs::create_dir_all(config.data_dir.join("canary"))?;
    let mut db = Connection::open(config.data_dir.join("status.sqlite3"))?;
    evidence::migrate(&mut db)?;
    let app = Arc::new(App {
        config: config.clone(),
        identity: evidence::Identity::new()?,
        db: Mutex::new(db),
        snapshot: Mutex::new(load_latest(&config)?),
    });

    let scheduler = {
        let app = Arc::clone(&app);
        tokio::spawn(async move { scheduler_loop(app).await })
    };

    let router = router(Arc::clone(&app));

    let address = SocketAddr::from(([0, 0, 0, 0], config.port));
    let listener = TcpListener::bind(address).await?;
    app.event("info", "SERVICE_STARTED", None, "startup", None);
    info!("status listening on {address}");
    axum::serve(listener, router)
        .with_graceful_shutdown(shutdown_signal())
        .await?;
    scheduler.abort();
    app.event("warn", "SERVICE_STOPPED", None, "shutdown", None);
    Ok(())
}

fn router(app: Arc<App>) -> Router {
    let origins = app.config.site_origins.clone();
    let cors = CorsLayer::new()
        .allow_origin(origins)
        .allow_methods([axum::http::Method::GET])
        .allow_headers([header::ACCEPT, header::IF_NONE_MATCH, header::CONTENT_TYPE]);
    let public = Router::new()
        .route("/healthz", get(healthz))
        .route("/readyz", get(readyz))
        .route("/api/status.json", get(status_json))
        .route("/api/history.json", get(history_json))
        .route("/api/incidents.json", get(incidents_json))
        .layer(cors)
        .layer(TraceLayer::new_for_http())
        .with_state(Arc::clone(&app));
    match app.config.mcp.clone() {
        Some(config) => public.merge(mcp::router(app, config)),
        None => public,
    }
}

impl Config {
    fn from_env() -> Result<Self, Box<dyn std::error::Error>> {
        let port = env::var("PORT")
            .ok()
            .and_then(|value| value.parse().ok())
            .unwrap_or(8787);
        let data_dir = env::var("DATA_DIR")
            .map(PathBuf::from)
            .unwrap_or_else(|_| PathBuf::from("data"));
        let origins = env::var("SITE_ORIGIN").unwrap_or_else(|_| "http://127.0.0.1:4321".into());
        let site_origins = origins
            .split(',')
            .map(str::trim)
            .filter(|origin| !origin.is_empty())
            .map(HeaderValue::from_str)
            .collect::<Result<Vec<_>, _>>()?;
        let interval_seconds = env::var("INTERVAL_SECONDS")
            .ok()
            .and_then(|value| value.parse().ok())
            .unwrap_or(DEFAULT_INTERVAL_SECONDS)
            .max(10);
        Ok(Self {
            port,
            data_dir,
            site_origins,
            vantage_id: env::var("VANTAGE_ID").unwrap_or_else(|_| "vps".into()),
            vantage_label: env::var("VANTAGE_LABEL").unwrap_or_else(|_| "VPS".into()),
            interval: Duration::from_secs(interval_seconds),
            stale_after: Duration::from_secs(interval_seconds.saturating_mul(STALE_MULTIPLIER)),
            mcp: mcp::Config::from_env()?,
        })
    }
}

async fn scheduler_loop(app: Arc<App>) {
    let mut interval = tokio::time::interval(app.config.interval);
    interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
    loop {
        interval.tick().await;
        run_once(&app).await;
    }
}

impl App {
    fn event(
        &self,
        level: &str,
        code: &str,
        run_id: Option<i64>,
        request_id: &str,
        step: Option<&evidence::SafeStep>,
    ) {
        let result = self.db.lock().map_err(|_| ()).and_then(|db| {
            evidence::append_event(
                &db,
                &self.identity,
                evidence::NewEvent {
                    level,
                    code,
                    run_id,
                    request_id,
                    step,
                },
            )
            .map_err(|_| ())
        });
        match level {
            "error" => {
                error!(build_id = %self.identity.build_id, instance_id = %self.identity.instance_id, request_id, run_id, code, step = step.map(|s| s.id.as_str()), "status event")
            }
            "warn" => {
                warn!(build_id = %self.identity.build_id, instance_id = %self.identity.instance_id, request_id, run_id, code, step = step.map(|s| s.id.as_str()), "status event")
            }
            _ => {
                info!(build_id = %self.identity.build_id, instance_id = %self.identity.instance_id, request_id, run_id, code, "status event")
            }
        }
        if result.is_err() {
            error!(
                code = "EVENT_STORE_FAILED",
                "structured event could not be stored"
            );
        }
    }
}

async fn run_once(app: &App) {
    let started = SystemTime::now();
    let at = now_ms();
    let request_id = format!("{}-{at}", app.identity.instance_id);
    let run_id = app.db.lock().ok().and_then(|db| {
        db.execute(
            "INSERT INTO runs (checked_at_ms, report_json, completed) VALUES (?1, ?2, 0)",
            params![at as i64, r#"{"overall":"running"}"#],
        )
        .ok()?;
        let id = db.last_insert_rowid();
        if evidence::prune(&db, at).is_err() {
            error!(code = "RETENTION_FAILED", "evidence cleanup failed");
        }
        Some(id)
    });
    app.event("info", "CHECK_STARTED", run_id, &request_id, None);
    let clients = match DiagnosticClients::production(&app.config.data_dir.join("canary")) {
        Ok(clients) => clients,
        Err(_) => {
            app.event("error", "DIAGNOSTIC_INIT_FAILED", run_id, &request_id, None);
            let stored = run_id.is_some_and(|id| {
                app.db.lock().is_ok_and(|db| {
                    db.execute(
                        "UPDATE runs SET report_json=?1 WHERE id=?2",
                        params![r#"{"overall":"failed"}"#, id],
                    )
                    .is_ok()
                })
            });
            if !stored {
                app.event("error", "CHECK_STORE_FAILED", run_id, &request_id, None);
            }
            return;
        }
    };
    let report = diagnostic::run(&clients).await;
    let checked_at_ms = report.checked_at_ms;
    let mut steps = report.steps.clone();
    steps.push(check_github().await);
    let overall = overall(&steps);
    let mut value = build_snapshot(app, &report, &steps, overall, false);
    value["runId"] = json!(run_id);
    let safe_steps = evidence::safe_steps(&value);
    let stored = run_id
        .ok_or(rusqlite::Error::InvalidQuery)
        .and_then(|id| evidence::complete_run(app, id, &value, &request_id));
    if stored.is_err() {
        app.event("error", "CHECK_STORE_FAILED", run_id, &request_id, None);
    }
    if let Ok(mut snapshot) = app.snapshot.lock() {
        *snapshot = Some(Snapshot {
            value,
            checked_at_ms,
        });
    }
    info!(build_id = %app.identity.build_id, instance_id = %app.identity.instance_id, request_id, run_id,
        elapsed_ms = started.elapsed().map(|v| v.as_millis()).unwrap_or(0), overall, "diagnostic run completed");
    for step in &safe_steps {
        if step.outcome == "failed" {
            warn!(
                run_id,
                request_id,
                step = step.id,
                error_code = step.error_code,
                http_status = step.http_status,
                latency_ms = step.latency_ms,
                "diagnostic step failed"
            );
        }
    }
}

fn build_snapshot(
    app: &App,
    report: &DiagnosticReport,
    steps: &[DiagnosticStep],
    overall: &str,
    stale: bool,
) -> Value {
    json!({
        "schemaVersion": SCHEMA_VERSION,
        "generatedAt": report.checked_at_ms,
        "stale": stale,
        "vantage": { "id": app.config.vantage_id, "label": app.config.vantage_label },
        "overall": overall,
        "decodeVerified": false,
        "steps": steps,
        "media": report.media,
        "lastRunAt": report.checked_at_ms,
        "nextRunAt": report.checked_at_ms + app.config.interval.as_millis() as u64,
    })
}

fn overall(steps: &[DiagnosticStep]) -> &'static str {
    let core_failed = steps.iter().any(|step| {
        step.outcome == StepOutcome::Failed
            && matches!(
                step.id,
                "content-site" | "catalog-feed" | "catalog-detail" | "playback"
            )
    });
    if core_failed {
        return "outage";
    }
    if steps
        .iter()
        .any(|step| step.outcome == StepOutcome::Failed || step.outcome == StepOutcome::Skipped)
    {
        return "degraded";
    }
    "operational"
}

fn load_latest(config: &Config) -> Result<Option<Snapshot>, Box<dyn std::error::Error>> {
    let db = Connection::open(config.data_dir.join("status.sqlite3"))?;
    let mut statement = db.prepare(
        "SELECT checked_at_ms, report_json, id FROM runs WHERE completed=1 ORDER BY checked_at_ms DESC LIMIT 1",
    )?;
    let mut rows = statement.query([])?;
    let Some(row) = rows.next()? else {
        return Ok(None);
    };
    let checked_at_ms: i64 = row.get(0)?;
    let text: String = row.get(1)?;
    let mut value: Value = serde_json::from_str(&text)?;
    value["runId"] = json!(row.get::<_, i64>(2)?);
    let stale =
        now_ms().saturating_sub(checked_at_ms as u64) > config.stale_after.as_millis() as u64;
    value["stale"] = json!(stale);
    if stale {
        value["overall"] = json!("unknown");
    }
    Ok(Some(Snapshot {
        value,
        checked_at_ms: checked_at_ms as u64,
    }))
}

async fn healthz() -> StatusCode {
    StatusCode::OK
}

async fn readyz(State(app): State<Arc<App>>) -> Response {
    let db_ok = app
        .db
        .lock()
        .map(|db| {
            db.query_row("SELECT 1", [], |row| row.get::<_, i64>(0))
                .is_ok()
        })
        .unwrap_or(false);
    let fresh = app
        .snapshot
        .lock()
        .ok()
        .and_then(|snapshot| snapshot.as_ref().map(|value| value.checked_at_ms))
        .is_some_and(|checked| {
            now_ms().saturating_sub(checked) <= app.config.stale_after.as_millis() as u64
        });
    if db_ok && fresh {
        StatusCode::OK.into_response()
    } else {
        (
            StatusCode::SERVICE_UNAVAILABLE,
            Json(json!({"error":{"code":"NOT_READY","message":"database or diagnostic heartbeat is stale"}})),
        )
            .into_response()
    }
}

async fn status_json(State(app): State<Arc<App>>, headers: HeaderMap) -> Response {
    let Some(snapshot) = app.snapshot.lock().ok().and_then(|value| value.clone()) else {
        return (
            StatusCode::SERVICE_UNAVAILABLE,
            Json(json!({"error":{"code":"NO_DATA","message":"no diagnostic run yet"}})),
        )
            .into_response();
    };
    let stale =
        now_ms().saturating_sub(snapshot.checked_at_ms) > app.config.stale_after.as_millis() as u64;
    let mut value = snapshot.value.clone();
    value["stale"] = json!(stale);
    if stale {
        value["overall"] = json!("unknown");
    }
    let etag = format!("\"{}\"", snapshot.checked_at_ms);
    if headers
        .get(header::IF_NONE_MATCH)
        .and_then(|value| value.to_str().ok())
        .is_some_and(|value| value == etag)
    {
        return StatusCode::NOT_MODIFIED.into_response();
    }
    let mut response = Json(value).into_response();
    response
        .headers_mut()
        .insert(header::ETAG, HeaderValue::from_str(&etag).unwrap());
    response.headers_mut().insert(
        header::CACHE_CONTROL,
        HeaderValue::from_static("public, max-age=10, stale-while-revalidate=20"),
    );
    response
}

async fn incidents_json() -> Json<Value> {
    Json(json!({"schemaVersion": SCHEMA_VERSION, "items": []}))
}

fn outcome_rank(outcome: &str) -> u8 {
    match outcome {
        "failed" => 3,
        "degraded" => 2,
        "skipped" => 1,
        _ => 0,
    }
}

fn bucket_outcome(outcome: &str) -> &'static str {
    match outcome {
        "failed" => "outage",
        "degraded" => "degraded",
        "skipped" => "no_data",
        _ => "operational",
    }
}

async fn history_json(State(app): State<Arc<App>>) -> Json<Value> {
    let now = now_ms();
    let window_start = now.saturating_sub(HISTORY_WINDOW_MS);
    let bucket_count = (HISTORY_WINDOW_MS / HISTORY_BUCKET_MS) as usize;
    let step_ids = [
        "content-site",
        "catalog-feed",
        "catalog-detail",
        "playback",
        "media",
        "github",
    ];

    // steps -> bucket index -> worst outcome rank (and its label)
    let mut ranks: std::collections::HashMap<&str, Vec<(u8, &'static str)>> = step_ids
        .iter()
        .map(|id| (*id, vec![(0u8, "operational"); bucket_count]))
        .collect();
    let mut has_data: std::collections::HashMap<&str, Vec<bool>> = step_ids
        .iter()
        .map(|id| (*id, vec![false; bucket_count]))
        .collect();

    if let Ok(db) = app.db.lock() {
        let mut statement = match db.prepare(
            "SELECT checked_at_ms, report_json FROM runs WHERE completed=1 AND checked_at_ms >= ?1 ORDER BY checked_at_ms ASC",
        ) {
            Ok(statement) => statement,
            Err(_) => {
                return Json(json!({
                    "schemaVersion": SCHEMA_VERSION,
                    "bucketMs": HISTORY_BUCKET_MS,
                    "windowMs": HISTORY_WINDOW_MS,
                    "generatedAt": now,
                    "steps": {},
                }));
            }
        };
        let rows = statement.query_map(params![window_start as i64], |row| {
            Ok((row.get::<_, i64>(0)?, row.get::<_, String>(1)?))
        });
        if let Ok(rows) = rows {
            for row in rows.flatten() {
                let (checked_at_ms, text) = row;
                let checked = checked_at_ms.max(0) as u64;
                if checked < window_start {
                    continue;
                }
                let bucket = ((checked - window_start) / HISTORY_BUCKET_MS) as usize;
                if bucket >= bucket_count {
                    continue;
                }
                let value: Value = match serde_json::from_str(&text) {
                    Ok(value) => value,
                    Err(_) => continue,
                };
                let Some(steps) = value.get("steps").and_then(|v| v.as_array()) else {
                    continue;
                };
                for step in steps {
                    let Some(id) = step.get("id").and_then(|v| v.as_str()) else {
                        continue;
                    };
                    let Some(outcome) = step.get("outcome").and_then(|v| v.as_str()) else {
                        continue;
                    };
                    if let Some(slot) = ranks.get_mut(id) {
                        let rank = outcome_rank(outcome);
                        if rank > slot[bucket].0 || !has_data[id][bucket] {
                            slot[bucket] = (rank, bucket_outcome(outcome));
                            has_data.get_mut(id).unwrap()[bucket] = true;
                        }
                    }
                }
            }
        }
    }

    let mut steps = serde_json::Map::new();
    for id in step_ids {
        let labels: Vec<Value> = ranks[id]
            .iter()
            .enumerate()
            .map(|(idx, (_, label))| {
                if has_data[id][idx] {
                    Value::String(label.to_string())
                } else {
                    Value::Null
                }
            })
            .collect();
        steps.insert(id.to_string(), Value::Array(labels));
    }

    Json(json!({
        "schemaVersion": SCHEMA_VERSION,
        "bucketMs": HISTORY_BUCKET_MS,
        "windowMs": HISTORY_WINDOW_MS,
        "generatedAt": now,
        "steps": steps,
    }))
}

async fn check_github() -> DiagnosticStep {
    let started = std::time::Instant::now();
    let client = match reqwest::Client::builder()
        .timeout(Duration::from_secs(8))
        .redirect(reqwest::redirect::Policy::limited(2))
        .build()
    {
        Ok(client) => client,
        Err(_) => return github_failed(started, None, "GITHUB_CONFIGURATION_ERROR"),
    };
    let mut version = None;
    for url in [
        "https://github.com/bijinfeng/hongguo-tv/releases/latest/download/latest.json",
        "https://github.com/bijinfeng/hongguo-tv/releases/latest/download/tv-latest.json",
    ] {
        let response = match client
            .get(url)
            .header(header::ACCEPT, "application/json")
            .header(header::USER_AGENT, "hongguo-status")
            .send()
            .await
        {
            Ok(response) => response,
            Err(_) => return github_failed(started, None, "GITHUB_MANIFEST_TRANSPORT"),
        };
        let status = response.status().as_u16();
        if !response.status().is_success() {
            return github_failed(started, Some(status), "GITHUB_MANIFEST_HTTP");
        }
        let body = match response.bytes().await {
            Ok(body) => body,
            Err(_) => return github_failed(started, Some(status), "GITHUB_MANIFEST_TRANSPORT"),
        };
        let payload: Value = match serde_json::from_slice(&body) {
            Ok(payload) => payload,
            Err(_) => return github_failed(started, Some(status), "GITHUB_MANIFEST_INVALID"),
        };
        let expected = if url.contains("tv-latest.json") {
            "dev.hongguo.tv"
        } else {
            "dev.hongguo.desktop"
        };
        if payload.get("id").and_then(Value::as_str) != Some(expected)
            || payload.get("version").and_then(Value::as_str).is_none()
        {
            return github_failed(started, Some(status), "GITHUB_MANIFEST_INVALID");
        }
        version = payload
            .get("version")
            .and_then(Value::as_str)
            .map(str::to_owned);
    }
    DiagnosticStep {
        id: "github",
        outcome: StepOutcome::Ok,
        latency_ms: started.elapsed().as_millis() as u64,
        http_status: Some(200),
        error_code: None,
        detail: version.map(|version| format!("清单 {version}")),
    }
}

fn github_failed(
    started: std::time::Instant,
    status: Option<u16>,
    code: &'static str,
) -> DiagnosticStep {
    DiagnosticStep {
        id: "github",
        outcome: StepOutcome::Failed,
        latency_ms: started.elapsed().as_millis() as u64,
        http_status: status,
        error_code: Some(code),
        detail: None,
    }
}

async fn shutdown_signal() {
    let ctrl_c = async {
        let _ = tokio::signal::ctrl_c().await;
    };
    #[cfg(unix)]
    let terminate = async {
        if let Ok(mut signal) =
            tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
        {
            signal.recv().await;
        }
    };
    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();
    tokio::select! {
        _ = ctrl_c => {},
        _ = terminate => {},
    }
    warn!("shutdown requested");
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn step(id: &'static str, outcome: StepOutcome) -> DiagnosticStep {
        DiagnosticStep {
            id,
            outcome,
            latency_ms: 1,
            http_status: None,
            error_code: None,
            detail: None,
        }
    }

    #[test]
    fn overall_collapses_core_failure_and_media_only_failure() {
        assert_eq!(
            overall(&[step("content-site", StepOutcome::Ok)]),
            "operational"
        );
        assert_eq!(
            overall(&[
                step("playback", StepOutcome::Failed),
                step("media", StepOutcome::Ok)
            ]),
            "outage"
        );
        assert_eq!(
            overall(&[
                step("playback", StepOutcome::Ok),
                step("media", StepOutcome::Failed)
            ]),
            "degraded"
        );
        assert_eq!(
            overall(&[
                step("playback", StepOutcome::Ok),
                step("media", StepOutcome::Skipped)
            ]),
            "degraded"
        );
    }
}

#[cfg(test)]
mod agent_tests;
