//! Read-only status service for the client dependency chain.
//!
//! The scheduler runs the core diagnostic once per interval. The same binary serves the operator
//! login, status page and read-only JSON APIs. No media, credentials or upstream URLs are stored.

mod alerts;
mod evidence;
mod health;
mod mcp;

use askama::Template;
use axum::{
    Form, Json, Router,
    extract::{Path, Query, Request, State},
    http::{HeaderMap, HeaderValue, StatusCode, header},
    middleware::{self, Next},
    response::{IntoResponse, Redirect, Response},
    routing::{delete, get, post},
};
use base64::{
    Engine as _,
    engine::general_purpose::{STANDARD as BASE64, URL_SAFE_NO_PAD},
};
use hongguo_core::diagnostic::{
    self, DiagnosticClients, DiagnosticReport, DiagnosticStep, StepOutcome,
};
use rusqlite::{Connection, params};
use serde::Deserialize;
use serde_json::{Value, json};
use std::{
    collections::HashMap,
    env,
    net::SocketAddr,
    path::PathBuf,
    sync::{Arc, Mutex},
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use tokio::net::TcpListener;
use tokio::sync::watch;
use tower_http::{cors::CorsLayer, trace::TraceLayer};
use tracing::{error, info, warn};

const SCHEMA_VERSION: u32 = 2;
const DEFAULT_INTERVAL_SECONDS: u64 = 60;
const MAX_BACKOFF_SECONDS: u64 = 300;
const STALE_MULTIPLIER: f64 = 2.5;
const HISTORY_BUCKET_MS: u64 = 3 * 60 * 60 * 1000;
const HISTORY_WINDOW_MS: u64 = 7 * 24 * 60 * 60 * 1000;
const DEFAULT_LATENCY_THRESHOLD_MS: u64 = 5_000;
const MAX_MAINTENANCE_MS: u64 = 90 * 24 * 60 * 60 * 1000;
const DEFAULT_SESSION_TTL_SECONDS: u64 = 12 * 60 * 60;
const SESSION_COOKIE: &str = "hg-status-session";
const STATUS_CSS: &str = include_str!("../web/status.css");
const STATUS_JS: &str = include_str!("../web/status.js");
const LOGIN_CSS: &str = include_str!("../web/login.css");
const LOGIN_JS: &str = include_str!("../web/login.js");
const STATUS_FAVICON: &str = include_str!("../web/favicon.svg");
const STATUS_ROBOTS: &str = "User-agent: *\nDisallow: /\n";

#[derive(Template)]
#[template(path = "status.html")]
struct StatusPage {
    authenticated: bool,
}

#[derive(Template)]
#[template(path = "login.html")]
struct LoginPage<'a> {
    vantage_label: &'a str,
    build_id: &'a str,
    user: &'a str,
    error: &'a str,
    has_error: bool,
}

#[derive(Clone)]
struct Config {
    host: String,
    port: u16,
    data_dir: PathBuf,
    site_origins: Vec<HeaderValue>,
    vantage_id: String,
    vantage_label: String,
    interval: Duration,
    stale_after: Duration,
    latency_threshold_ms: u64,
    status_page_url: String,
    alert: Option<AlertConfig>,
    admin_token: Option<String>,
    operator_auth: Option<OperatorAuth>,
    session_ttl: Duration,
    session_secure: bool,
    mcp: Option<mcp::Config>,
}

#[derive(Clone)]
struct OperatorAuth {
    user: String,
    password: String,
}

#[derive(Clone)]
struct AlertConfig {
    provider: String,
    webhook_url: String,
}

struct App {
    config: Config,
    identity: evidence::Identity,
    db: Mutex<Connection>,
    snapshot: Mutex<Option<Snapshot>>,
    run_lock: tokio::sync::Mutex<()>,
    tick: Mutex<Option<u64>>,
    sessions: Mutex<HashMap<String, u64>>,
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
        run_lock: tokio::sync::Mutex::new(()),
        tick: Mutex::new(Some(now_ms())),
        sessions: Mutex::new(HashMap::new()),
    });
    info!(
        alert = config
            .alert
            .as_ref()
            .map(|value| value.provider.as_str())
            .unwrap_or("disabled"),
        admin = config.admin_token.is_some(),
        "status configuration loaded"
    );

    let (shutdown_tx, shutdown_rx) = watch::channel(false);
    let scheduler = {
        let app = Arc::clone(&app);
        tokio::spawn(async move { scheduler_loop(app, shutdown_rx).await })
    };

    let router = router(Arc::clone(&app));

    let address: SocketAddr = format!("{}:{}", config.host, config.port).parse()?;
    let listener = TcpListener::bind(address).await?;
    app.event("info", "SERVICE_STARTED", None, "startup", None);
    info!("status listening on {address}");
    axum::serve(listener, router)
        .with_graceful_shutdown(async move {
            shutdown_signal().await;
            let _ = shutdown_tx.send(true);
        })
        .await?;
    let _ = scheduler.await;
    app.event("warn", "SERVICE_STOPPED", None, "shutdown", None);
    Ok(())
}

fn router(app: Arc<App>) -> Router {
    let origins = app.config.site_origins.clone();
    let cors = CorsLayer::new()
        .allow_origin(origins)
        .allow_methods([axum::http::Method::GET])
        .allow_headers([header::ACCEPT, header::IF_NONE_MATCH, header::CONTENT_TYPE]);
    let mut operator = Router::new()
        .route("/", get(status_page))
        .route("/status", get(status_redirect))
        .route("/status/", get(status_redirect))
        .route("/api/status.json", get(status_json))
        .route("/api/history.json", get(history_json))
        .route("/api/incidents.json", get(incidents_json));
    if app.config.admin_token.is_some() {
        operator = operator
            .route("/api/admin/maintenance", post(add_maintenance))
            .route("/api/admin/maintenance/{id}", delete(remove_maintenance));
    }
    if app.config.operator_auth.is_some() {
        operator = operator.layer(middleware::from_fn_with_state(
            Arc::clone(&app),
            require_operator,
        ));
    }
    let public = Router::new()
        .route("/login", get(login_page).post(login_submit))
        .route("/logout", post(logout))
        .route("/assets/status.css", get(status_css))
        .route("/assets/status.js", get(status_js))
        .route("/assets/login.css", get(login_css))
        .route("/assets/login.js", get(login_js))
        .route("/favicon.svg", get(status_favicon))
        .route("/healthz", get(healthz))
        .route("/readyz", get(readyz))
        .route("/robots.txt", get(status_robots))
        .merge(operator)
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
        let host = env::var("HOST").unwrap_or_else(|_| "127.0.0.1".into());
        let port = env::var("PORT")
            .ok()
            .and_then(|value| value.parse().ok())
            .unwrap_or(8787);
        let data_dir = env::var("DATA_DIR")
            .map(PathBuf::from)
            .unwrap_or_else(|_| PathBuf::from("data"));
        let origins = env::var("SITE_ORIGIN").unwrap_or_default();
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
        let interval = Duration::from_secs(interval_seconds);
        let alert = parse_alert_config(
            env::var("ALERT_PROVIDER").ok(),
            env::var("ALERT_WEBHOOK_URL").ok(),
        )?;
        let admin_token = env::var("ADMIN_TOKEN")
            .ok()
            .filter(|value| !value.trim().is_empty());
        let operator_auth = parse_operator_auth(
            env::var("OPERATOR_USER").ok(),
            env::var("OPERATOR_PASSWORD").ok(),
        )?;
        let status_page_url = parse_status_page_url(env::var("STATUS_PAGE_URL").ok(), port)?;
        let session_ttl_seconds = env::var("SESSION_TTL_SECONDS")
            .ok()
            .and_then(|value| value.parse().ok())
            .unwrap_or(DEFAULT_SESSION_TTL_SECONDS)
            .clamp(300, 7 * 24 * 60 * 60);
        let session_secure = match env::var("SESSION_COOKIE_SECURE").ok().as_deref() {
            Some("1") | Some("true") | Some("yes") => true,
            Some("0") | Some("false") | Some("no") => false,
            Some(_) => {
                return Err(Box::new(config_error(
                    "SESSION_COOKIE_SECURE must be true or false",
                )));
            }
            None => status_page_url.starts_with("https://"),
        };
        let latency_threshold_ms = env::var("LATENCY_THRESHOLD_MS")
            .ok()
            .and_then(|value| value.parse().ok())
            .unwrap_or(DEFAULT_LATENCY_THRESHOLD_MS)
            .max(100);
        Ok(Self {
            host,
            port,
            data_dir,
            site_origins,
            vantage_id: env::var("VANTAGE_ID").unwrap_or_else(|_| "vps".into()),
            vantage_label: env::var("VANTAGE_LABEL").unwrap_or_else(|_| "VPS".into()),
            interval,
            stale_after: interval.mul_f64(STALE_MULTIPLIER),
            latency_threshold_ms,
            status_page_url,
            alert,
            admin_token,
            operator_auth,
            session_ttl: Duration::from_secs(session_ttl_seconds),
            session_secure,
            mcp: mcp::Config::from_env()?,
        })
    }
}

fn parse_status_page_url(configured: Option<String>, port: u16) -> Result<String, std::io::Error> {
    let value = configured
        .map(|value| value.trim().to_owned())
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| format!("http://127.0.0.1:{port}/"));
    let parsed = reqwest::Url::parse(&value)
        .map_err(|_| config_error("STATUS_PAGE_URL must be an absolute URL"))?;
    if !matches!(parsed.scheme(), "https" | "http") || parsed.host_str().is_none() {
        return Err(config_error(
            "STATUS_PAGE_URL must be an absolute HTTP(S) URL",
        ));
    }
    Ok(value)
}

fn parse_alert_config(
    provider: Option<String>,
    webhook_url: Option<String>,
) -> Result<Option<AlertConfig>, std::io::Error> {
    let provider = provider
        .map(|value| value.trim().to_ascii_lowercase())
        .filter(|value| !value.is_empty());
    let webhook_url = webhook_url
        .map(|value| value.trim().to_owned())
        .filter(|value| !value.is_empty());
    let provider = match (provider, webhook_url.as_deref()) {
        (None, None) => return Ok(None),
        (None, Some(_)) => "webhook".to_owned(),
        (Some(value), _) => value,
    };
    if !matches!(
        provider.as_str(),
        "feishu" | "discord" | "slack" | "webhook"
    ) {
        return Err(config_error(
            "ALERT_PROVIDER must be feishu, discord, slack, or webhook",
        ));
    }
    let url = webhook_url
        .ok_or_else(|| config_error("ALERT_WEBHOOK_URL is required when ALERT_PROVIDER is set"))?;
    let parsed = reqwest::Url::parse(&url)
        .map_err(|_| config_error("ALERT_WEBHOOK_URL must be an absolute URL"))?;
    if parsed.scheme() != "https" || parsed.host_str().is_none() {
        return Err(config_error("ALERT_WEBHOOK_URL must be an HTTPS URL"));
    }
    Ok(Some(AlertConfig {
        provider,
        webhook_url: url,
    }))
}

fn parse_operator_auth(
    user: Option<String>,
    password: Option<String>,
) -> Result<Option<OperatorAuth>, std::io::Error> {
    match (
        user.map(|value| value.trim().to_owned()),
        password.map(|value| value.trim().to_owned()),
    ) {
        (None, None) => Ok(None),
        (_, None) => Err(config_error(
            "OPERATOR_PASSWORD is required when OPERATOR_USER is set",
        )),
        (None, Some(_)) => Err(config_error(
            "OPERATOR_USER is required when OPERATOR_PASSWORD is set",
        )),
        (Some(user), Some(password)) => {
            if user.is_empty()
                || user.len() > 64
                || user.contains([':', '\r', '\n'])
                || user.chars().any(char::is_control)
            {
                return Err(config_error(
                    "OPERATOR_USER must be 1..=64 visible characters without ':'",
                ));
            }
            if !(12..=256).contains(&password.len())
                || !password.bytes().all(|byte| (33..=126).contains(&byte))
            {
                return Err(config_error(
                    "OPERATOR_PASSWORD must contain 12..=256 visible ASCII characters without spaces",
                ));
            }
            Ok(Some(OperatorAuth { user, password }))
        }
    }
}

fn config_error(message: &str) -> std::io::Error {
    std::io::Error::new(std::io::ErrorKind::InvalidInput, message)
}

/// Runner failures back off, but an upstream step failure is still a completed run: the state
/// machine needs consecutive samples and must not be slowed down by transport retries.
fn retry_delay(failures: u32, base: Duration) -> Duration {
    if failures == 0 {
        return base;
    }
    let exponent = failures.min(4) - 1;
    base.saturating_mul(1 << exponent)
        .min(Duration::from_secs(MAX_BACKOFF_SECONDS))
}

async fn scheduler_loop(app: Arc<App>, mut shutdown: watch::Receiver<bool>) {
    let mut failures = 0u32;
    loop {
        if *shutdown.borrow() {
            break;
        }
        let started = Instant::now();
        if run_once(&app).await {
            failures = 0;
        } else {
            failures = failures.saturating_add(1);
        }
        let wait = retry_delay(failures, app.config.interval).saturating_sub(started.elapsed());
        tokio::select! {
            _ = tokio::time::sleep(wait) => {}
            changed = shutdown.changed() => {
                if changed.is_err() {
                    break;
                }
            }
        }
    }
}

impl App {
    fn create_session(&self) -> Option<String> {
        let mut random = [0u8; 32];
        ring::rand::SecureRandom::fill(&ring::rand::SystemRandom::new(), &mut random).ok()?;
        let token = URL_SAFE_NO_PAD.encode(random);
        let now = now_ms();
        let expires_at = now.saturating_add(self.config.session_ttl.as_millis() as u64);
        let mut sessions = self.sessions.lock().ok()?;
        sessions.retain(|_, expires| *expires > now);
        if sessions.len() >= 64
            && let Some(oldest) = sessions
                .iter()
                .min_by_key(|(_, expires)| *expires)
                .map(|(token, _)| token.clone())
        {
            sessions.remove(&oldest);
        }
        sessions.insert(token.clone(), expires_at);
        Some(token)
    }

    fn session_is_valid(&self, token: &str) -> bool {
        let Ok(mut sessions) = self.sessions.lock() else {
            return false;
        };
        let now = now_ms();
        sessions.retain(|_, expires| *expires > now);
        sessions.contains_key(token)
    }

    fn remove_session(&self, token: &str) {
        if let Ok(mut sessions) = self.sessions.lock() {
            sessions.remove(token);
        }
    }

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

async fn run_once(app: &App) -> bool {
    let Ok(_run_guard) = app.run_lock.try_lock() else {
        app.event("warn", "CHECK_SKIPPED_OVERLAP", None, "scheduler", None);
        return false;
    };
    if let Ok(mut tick) = app.tick.lock() {
        *tick = Some(now_ms());
    }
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
            return false;
        }
    };
    let report = diagnostic::run(&clients).await;
    let checked_at_ms = report.checked_at_ms;
    let mut steps = report.steps.clone();
    steps.push(check_github().await);
    let mut value = build_snapshot(app, &report, &steps, false);
    value["runId"] = json!(run_id);
    let safe_steps = evidence::safe_steps(&value);
    let stored = run_id
        .ok_or(rusqlite::Error::InvalidQuery)
        .and_then(|id| evidence::complete_run(app, id, &mut value, &request_id));
    if stored.is_err() {
        app.event("error", "CHECK_STORE_FAILED", run_id, &request_id, None);
    }
    let overall = value["overall"].as_str().unwrap_or("unknown").to_owned();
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
    let stored_ok = stored.is_ok();
    if let Ok(applied) = stored {
        alerts::deliver(app, &applied.transitions).await;
    }
    stored_ok
}

fn build_snapshot(
    app: &App,
    report: &DiagnosticReport,
    steps: &[DiagnosticStep],
    stale: bool,
) -> Value {
    json!({
        "schemaVersion": SCHEMA_VERSION,
        "generatedAt": report.checked_at_ms,
        "stale": stale,
        "vantage": { "id": app.config.vantage_id, "label": app.config.vantage_label },
        "overall": "unknown",
        "components": {},
        "maintenance": false,
        "decodeVerified": false,
        "steps": steps,
        "media": report.media,
        "lastRunAt": report.checked_at_ms,
        "nextRunAt": report.checked_at_ms + app.config.interval.as_millis() as u64,
    })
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

async fn require_operator(State(app): State<Arc<App>>, request: Request, next: Next) -> Response {
    if app.config.operator_auth.is_none() || operator_authenticated(&app, request.headers()) {
        return next.run(request).await;
    }
    if matches!(request.uri().path(), "/" | "/status" | "/status/") {
        let mut response = Redirect::to("/login").into_response();
        response
            .headers_mut()
            .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
        return response;
    }
    let mut response = (
        StatusCode::UNAUTHORIZED,
        Json(json!({"error":{"code":"UNAUTHORIZED","message":"operator login required"}})),
    )
        .into_response();
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    response
}

fn operator_authenticated(app: &App, headers: &HeaderMap) -> bool {
    let Some(expected) = app.config.operator_auth.as_ref() else {
        return true;
    };
    if basic_operator_matches(headers, expected) {
        return true;
    }
    session_from_headers(headers).is_some_and(|token| app.session_is_valid(token))
}

fn basic_operator_matches(headers: &HeaderMap, expected: &OperatorAuth) -> bool {
    headers.get_all(header::AUTHORIZATION).iter().count() == 1
        && headers
            .get(header::AUTHORIZATION)
            .and_then(|value| value.to_str().ok())
            .and_then(|value| value.strip_prefix("Basic "))
            .and_then(|value| {
                if value.len() > 1024 {
                    return None;
                }
                BASE64.decode(value).ok()
            })
            .and_then(|value| String::from_utf8(value).ok())
            .and_then(|value| {
                let (user, password) = value.split_once(':')?;
                Some(
                    constant_time_eq(user.as_bytes(), expected.user.as_bytes())
                        & constant_time_eq(password.as_bytes(), expected.password.as_bytes()),
                )
            })
            .unwrap_or(false)
}

fn session_from_headers(headers: &HeaderMap) -> Option<&str> {
    headers.get_all(header::COOKIE).iter().find_map(|value| {
        value.to_str().ok()?.split(';').find_map(|cookie| {
            let (name, value) = cookie.trim().split_once('=')?;
            (name == SESSION_COOKIE && (32..=128).contains(&value.len())).then_some(value)
        })
    })
}

async fn login_page(State(app): State<Arc<App>>, headers: HeaderMap) -> Response {
    if operator_authenticated(&app, &headers) {
        return redirect_root();
    }
    render_login(&app, "", "", StatusCode::OK)
}

#[derive(Deserialize)]
struct LoginForm {
    username: String,
    credential: String,
}

async fn login_submit(State(app): State<Arc<App>>, Form(form): Form<LoginForm>) -> Response {
    let Some(expected) = app.config.operator_auth.as_ref() else {
        return redirect_root();
    };
    let valid = form.username.len() <= 64
        && constant_time_eq(form.username.as_bytes(), expected.user.as_bytes())
            & constant_time_eq(form.credential.as_bytes(), expected.password.as_bytes());
    if !valid {
        tokio::time::sleep(Duration::from_millis(120)).await;
        return render_login(
            &app,
            &form.username,
            "用户名或密码不正确，请重试。",
            StatusCode::UNAUTHORIZED,
        );
    }
    let Some(token) = app.create_session() else {
        error!("failed to create an operator session");
        return render_login(
            &app,
            &form.username,
            "登录会话暂时不可用，请稍后重试。",
            StatusCode::INTERNAL_SERVER_ERROR,
        );
    };
    let mut response = Redirect::to("/").into_response();
    response.headers_mut().insert(
        header::SET_COOKIE,
        session_cookie(&token, app.config.session_ttl, app.config.session_secure),
    );
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    response
}

async fn logout(State(app): State<Arc<App>>, headers: HeaderMap) -> Response {
    if let Some(token) = session_from_headers(&headers) {
        app.remove_session(token);
    }
    let mut response = Redirect::to("/login").into_response();
    response.headers_mut().insert(
        header::SET_COOKIE,
        clear_session_cookie(app.config.session_secure),
    );
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    response
}

fn render_login(app: &App, user: &str, error: &str, status: StatusCode) -> Response {
    let template = LoginPage {
        vantage_label: &app.config.vantage_label,
        build_id: &app.identity.build_id,
        user,
        error,
        has_error: !error.is_empty(),
    };
    match template.render() {
        Ok(body) => {
            let mut response = html_response(body);
            *response.status_mut() = status;
            response
                .headers_mut()
                .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
            response
        }
        Err(error) => {
            error!(%error, "failed to render login page");
            StatusCode::INTERNAL_SERVER_ERROR.into_response()
        }
    }
}

fn session_cookie(token: &str, ttl: Duration, secure: bool) -> HeaderValue {
    let value = format!(
        "{SESSION_COOKIE}={token}; Path=/; HttpOnly; SameSite=Strict; Max-Age={}{}",
        ttl.as_secs(),
        if secure { "; Secure" } else { "" }
    );
    HeaderValue::from_str(&value).expect("session cookie is a valid header value")
}

fn clear_session_cookie(secure: bool) -> HeaderValue {
    let value = format!(
        "{SESSION_COOKIE}=deleted; Path=/; HttpOnly; SameSite=Strict; Max-Age=0; \
         Expires=Thu, 01 Jan 1970 00:00:00 GMT{}",
        if secure { "; Secure" } else { "" }
    );
    HeaderValue::from_str(&value).expect("clear session cookie is a valid header value")
}

fn redirect_root() -> Response {
    let mut response = Redirect::to("/").into_response();
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    response
}

async fn status_page(State(app): State<Arc<App>>) -> Response {
    let template = StatusPage {
        authenticated: app.config.operator_auth.is_some(),
    };
    match template.render() {
        Ok(body) => html_response(body),
        Err(error) => {
            error!(%error, "failed to render status page");
            StatusCode::INTERNAL_SERVER_ERROR.into_response()
        }
    }
}

async fn status_redirect() -> Redirect {
    Redirect::permanent("/")
}

async fn status_css() -> Response {
    static_response(STATUS_CSS, "text/css; charset=utf-8", "public, max-age=300")
}

async fn status_js() -> Response {
    static_response(
        STATUS_JS,
        "text/javascript; charset=utf-8",
        "public, max-age=300",
    )
}

async fn login_css() -> Response {
    static_response(LOGIN_CSS, "text/css; charset=utf-8", "public, max-age=300")
}

async fn login_js() -> Response {
    static_response(
        LOGIN_JS,
        "text/javascript; charset=utf-8",
        "public, max-age=300",
    )
}

async fn status_favicon() -> Response {
    static_response(
        STATUS_FAVICON,
        "image/svg+xml; charset=utf-8",
        "public, max-age=86400",
    )
}

async fn status_robots() -> Response {
    static_response(
        STATUS_ROBOTS,
        "text/plain; charset=utf-8",
        "public, max-age=86400",
    )
}

fn static_response(
    body: &'static str,
    content_type: &'static str,
    cache: &'static str,
) -> Response {
    let mut response = body.into_response();
    apply_static_headers(&mut response, content_type, cache);
    response
}

fn html_response(body: String) -> Response {
    let mut response = body.into_response();
    apply_static_headers(&mut response, "text/html; charset=utf-8", "no-cache");
    response
}

fn apply_static_headers(response: &mut Response, content_type: &'static str, cache: &'static str) {
    let headers = response.headers_mut();
    headers.insert(header::CONTENT_TYPE, HeaderValue::from_static(content_type));
    headers.insert(header::CACHE_CONTROL, HeaderValue::from_static(cache));
    headers.insert(
        header::CONTENT_SECURITY_POLICY,
        HeaderValue::from_static(
            "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; \
             img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; \
             form-action 'self'; frame-ancestors 'none'",
        ),
    );
    headers.insert(
        header::X_CONTENT_TYPE_OPTIONS,
        HeaderValue::from_static("nosniff"),
    );
    headers.insert(
        header::REFERRER_POLICY,
        HeaderValue::from_static("no-referrer"),
    );
    headers.insert(header::X_FRAME_OPTIONS, HeaderValue::from_static("DENY"));
    headers.insert(
        header::HeaderName::from_static("x-robots-tag"),
        HeaderValue::from_static("noindex, nofollow, noarchive"),
    );
}

async fn readyz(State(app): State<Arc<App>>) -> Response {
    let db_ok = app
        .db
        .lock()
        .map(|db| db.execute_batch("BEGIN IMMEDIATE; ROLLBACK").is_ok())
        .unwrap_or(false);
    let heartbeat = app
        .tick
        .lock()
        .ok()
        .and_then(|tick| *tick)
        .is_some_and(|tick| {
            now_ms().saturating_sub(tick) <= app.config.stale_after.as_millis() as u64
        });
    let fresh = app
        .snapshot
        .lock()
        .ok()
        .and_then(|snapshot| snapshot.as_ref().map(|value| value.checked_at_ms))
        .is_some_and(|checked| {
            now_ms().saturating_sub(checked) <= app.config.stale_after.as_millis() as u64
        });
    if db_ok && heartbeat && fresh {
        StatusCode::OK.into_response()
    } else {
        (
            StatusCode::SERVICE_UNAVAILABLE,
            Json(json!({"error":{"code":"NOT_READY","message":"database is not writable or the scheduler heartbeat is stale"}})),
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
    } else if let Some(overall) = health::overall_now(&app, now_ms()) {
        value["overall"] = json!(overall);
    }
    let maintenance = health::active_window(&app, now_ms());
    value["maintenance"] = json!(maintenance);
    let incidents = health::open_incidents(&app, 20);
    let incident_version = incidents
        .as_array()
        .and_then(|items| {
            items
                .iter()
                .filter_map(|item| item["updatedAt"].as_u64())
                .max()
        })
        .unwrap_or(0);
    value["incidents"] = incidents;
    value["uptime"] = health::uptime(&app, health::uptime_window_ms());
    let etag = format!(
        "\"{}-{}-{}-{}-{}\"",
        snapshot.checked_at_ms,
        u8::from(stale),
        u8::from(maintenance),
        value["overall"].as_str().unwrap_or("unknown"),
        incident_version
    );
    if headers
        .get(header::IF_NONE_MATCH)
        .and_then(|value| value.to_str().ok())
        .is_some_and(|value| value == etag)
    {
        let mut response = StatusCode::NOT_MODIFIED.into_response();
        response
            .headers_mut()
            .insert(header::ETAG, HeaderValue::from_str(&etag).unwrap());
        response.headers_mut().insert(
            header::CACHE_CONTROL,
            HeaderValue::from_static("public, max-age=10, stale-while-revalidate=20"),
        );
        return response;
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

#[derive(Deserialize)]
struct IncidentsQuery {
    days: Option<u64>,
}

async fn incidents_json(
    State(app): State<Arc<App>>,
    Query(query): Query<IncidentsQuery>,
) -> Response {
    let days = query.days.unwrap_or(90);
    if !(1..=90).contains(&days) {
        return (
            StatusCode::BAD_REQUEST,
            Json(
                json!({"error":{"code":"INVALID_DAYS","message":"days must be between 1 and 90"}}),
            ),
        )
            .into_response();
    }
    match health::list_incidents(&app, days) {
        Ok(mut value) => {
            value["schemaVersion"] = json!(SCHEMA_VERSION);
            Json(value).into_response()
        }
        Err(_) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({"error":{"code":"STORAGE","message":"incidents are unavailable"}})),
        )
            .into_response(),
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct MaintenanceRequest {
    starts_at: Option<u64>,
    ends_at: u64,
    note: Option<String>,
}

fn authorized(app: &App, headers: &HeaderMap) -> bool {
    let Some(expected) = app.config.admin_token.as_deref() else {
        return false;
    };
    let Some(actual) = headers
        .get(header::AUTHORIZATION)
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.strip_prefix("Bearer "))
    else {
        return false;
    };
    constant_time_eq(expected.as_bytes(), actual.as_bytes())
}

fn constant_time_eq(left: &[u8], right: &[u8]) -> bool {
    if left.len() != right.len() {
        return false;
    }
    let mut difference = 0u8;
    for (left, right) in left.iter().zip(right) {
        difference |= *left ^ *right;
    }
    difference == 0
}

fn unauthorized() -> Response {
    let mut response = (
        StatusCode::UNAUTHORIZED,
        Json(json!({"error":{"code":"UNAUTHORIZED","message":"admin token required"}})),
    )
        .into_response();
    response
        .headers_mut()
        .insert(header::WWW_AUTHENTICATE, HeaderValue::from_static("Bearer"));
    response
}

async fn add_maintenance(
    State(app): State<Arc<App>>,
    headers: HeaderMap,
    Json(input): Json<MaintenanceRequest>,
) -> Response {
    if !authorized(&app, &headers) {
        return unauthorized();
    }
    let now = now_ms();
    let starts_at_ms = input.starts_at.unwrap_or(now);
    if input.ends_at <= starts_at_ms
        || input.ends_at.saturating_sub(starts_at_ms) > MAX_MAINTENANCE_MS
    {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({"error":{"code":"INVALID_WINDOW","message":"maintenance must end after it starts and last at most 90 days"}})),
        )
            .into_response();
    }
    let note = input.note.unwrap_or_default().trim().to_owned();
    if note.chars().count() > 200 || note.chars().any(char::is_control) {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({"error":{"code":"INVALID_NOTE","message":"maintenance note must be at most 200 characters without control characters"}})),
        )
            .into_response();
    }
    let note = if note.is_empty() {
        "maintenance"
    } else {
        &note
    };
    match health::create_maintenance(&app, starts_at_ms, input.ends_at, note) {
        Ok(id) => (
            StatusCode::CREATED,
            Json(json!({
                "id": id,
                "startsAt": starts_at_ms,
                "endsAt": input.ends_at,
                "note": note,
            })),
        )
            .into_response(),
        Err(_) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({"error":{"code":"STORAGE","message":"maintenance window could not be stored"}})),
        )
            .into_response(),
    }
}

async fn remove_maintenance(
    State(app): State<Arc<App>>,
    headers: HeaderMap,
    Path(id): Path<i64>,
) -> Response {
    if !authorized(&app, &headers) {
        return unauthorized();
    }
    if id <= 0 {
        return StatusCode::NOT_FOUND.into_response();
    }
    match health::remove_maintenance(&app, id) {
        Ok(true) => StatusCode::NO_CONTENT.into_response(),
        Ok(false) => StatusCode::NOT_FOUND.into_response(),
        Err(_) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({"error":{"code":"STORAGE","message":"maintenance window could not be removed"}})),
        )
            .into_response(),
    }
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

    #[test]
    fn retry_backoff_is_exponential_and_bounded() {
        let base = Duration::from_secs(60);
        assert_eq!(retry_delay(0, base), base);
        assert_eq!(retry_delay(1, base), Duration::from_secs(60));
        assert_eq!(retry_delay(2, base), Duration::from_secs(120));
        assert_eq!(retry_delay(3, base), Duration::from_secs(240));
        assert_eq!(retry_delay(4, base), Duration::from_secs(300));
        assert_eq!(retry_delay(100, base), Duration::from_secs(300));
    }

    #[test]
    fn alert_config_is_optional_but_rejects_incomplete_or_insecure_values() {
        assert!(parse_alert_config(None, None).unwrap().is_none());
        assert_eq!(
            parse_alert_config(Some("discord".into()), None)
                .err()
                .unwrap()
                .kind(),
            std::io::ErrorKind::InvalidInput
        );
        assert_eq!(
            parse_alert_config(None, Some("http://example.invalid/hook".into()))
                .err()
                .unwrap()
                .kind(),
            std::io::ErrorKind::InvalidInput
        );
        assert_eq!(
            parse_alert_config(
                Some("unknown".into()),
                Some("https://example.invalid/hook".into())
            )
            .err()
            .unwrap()
            .kind(),
            std::io::ErrorKind::InvalidInput
        );
        let webhook = parse_alert_config(None, Some("https://example.invalid/hook".into()))
            .unwrap()
            .unwrap();
        assert_eq!(webhook.provider, "webhook");
        assert_eq!(webhook.webhook_url, "https://example.invalid/hook");
        let feishu = parse_alert_config(
            Some("feishu".into()),
            Some("https://example.invalid/hook".into()),
        )
        .unwrap()
        .unwrap();
        assert_eq!(feishu.provider, "feishu");
    }

    #[test]
    fn operator_auth_is_optional_but_requires_complete_bounded_credentials() {
        assert!(parse_operator_auth(None, None).unwrap().is_none());
        assert!(parse_operator_auth(Some("operator".into()), None).is_err());
        assert!(parse_operator_auth(None, Some("a".repeat(32))).is_err());
        assert!(parse_operator_auth(Some("operator".into()), Some("a".repeat(11))).is_err());
        assert!(parse_operator_auth(Some("operator:bad".into()), Some("a".repeat(32))).is_err());
        assert!(
            parse_operator_auth(Some("operator".into()), Some("a".repeat(12)))
                .unwrap()
                .is_some()
        );
        let auth = parse_operator_auth(Some("operator".into()), Some("a".repeat(32)))
            .unwrap()
            .unwrap();
        assert_eq!(auth.user, "operator");
        assert_eq!(auth.password.len(), 32);
    }

    #[test]
    fn status_page_url_defaults_to_the_service_root() {
        assert_eq!(
            parse_status_page_url(None, 8787).unwrap(),
            "http://127.0.0.1:8787/"
        );
        assert_eq!(
            parse_status_page_url(Some("https://status.example/".into()), 8787).unwrap(),
            "https://status.example/"
        );
        assert!(parse_status_page_url(Some("not-a-url".into()), 8787).is_err());
    }

    #[test]
    fn embedded_status_page_disables_unsafe_browser_embedding() {
        let html = StatusPage {
            authenticated: true,
        }
        .render()
        .unwrap();
        assert!(html.contains("action=\"/logout\""));
        let response = html_response(html);
        assert_eq!(response.status(), StatusCode::OK);
        assert_eq!(
            response.headers().get(header::CONTENT_TYPE).unwrap(),
            "text/html; charset=utf-8"
        );
        assert_eq!(
            response
                .headers()
                .get(header::CONTENT_SECURITY_POLICY)
                .unwrap(),
            "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; \
             img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; \
             form-action 'self'; frame-ancestors 'none'"
        );
        assert_eq!(
            response.headers().get("x-robots-tag").unwrap(),
            "noindex, nofollow, noarchive"
        );
    }

    #[test]
    fn login_page_is_rust_rendered_and_escapes_user_input() {
        let html = LoginPage {
            vantage_label: "VPS <test>",
            build_id: "0.1.12+test",
            user: "operator\"<script>",
            error: "用户名或密码不正确",
            has_error: true,
        }
        .render()
        .unwrap();
        assert!(html.contains("VPS &#60;test&#62;"));
        assert!(html.contains("operator&#34;&#60;script&#62;"));
        assert!(!html.contains("<script>alert"));
        assert!(html.contains("action=\"/login\""));
        assert!(html.contains("role=\"alert\""));
    }
}

#[cfg(test)]
mod agent_tests;
