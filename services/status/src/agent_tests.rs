//! Regression tests for evidence boundaries and the real HTTP MCP transport.
use super::*;
use axum::routing::post as axum_post;
use evidence::{QueryError, Window};
use rmcp::{
    ServiceExt,
    model::{CallToolRequestParams, ClientConfig, ProtocolVersion},
    transport::{
        StreamableHttpClientTransport, streamable_http_client::StreamableHttpClientTransportConfig,
    },
};

const TOKEN: &str = concat!("test-only-not-a-real-token-", "1234567890");
const OPERATOR_PASSWORD: &str = "test-only-operator-password";

fn app(enabled: bool) -> Arc<App> {
    app_with(enabled, None, None, None)
}

fn app_with(
    enabled: bool,
    alert: Option<AlertConfig>,
    admin_token: Option<String>,
    operator_auth: Option<OperatorAuth>,
) -> Arc<App> {
    let _ = rustls::crypto::ring::default_provider().install_default();
    let mut db = Connection::open_in_memory().unwrap();
    evidence::migrate(&mut db).unwrap();
    Arc::new(App {
        config: Config {
            host: "127.0.0.1".into(),
            port: 0,
            data_dir: PathBuf::new(),
            site_origins: vec![HeaderValue::from_static("https://site.example")],
            vantage_id: "test".into(),
            vantage_label: "Fixture".into(),
            interval: Duration::from_secs(60),
            stale_after: Duration::from_secs(180),
            latency_threshold_ms: 5_000,
            status_page_url: "https://site.example/status/".into(),
            alert,
            admin_token,
            operator_auth,
            session_ttl: Duration::from_secs(12 * 60 * 60),
            session_secure: false,
            mcp: enabled.then(|| {
                mcp::Config::new(TOKEN, "https://agent.example", "localhost,127.0.0.1").unwrap()
            }),
        },
        identity: evidence::Identity::new().unwrap(),
        db: Mutex::new(db),
        snapshot: Mutex::new(None),
        run_lock: tokio::sync::Mutex::new(()),
        tick: Mutex::new(Some(now_ms())),
        sessions: Mutex::new(HashMap::new()),
        github: github::Checker::production(),
    })
}

fn insert(app: &App, at: u64, overall: &str, outcome: &str) -> i64 {
    let db = app.db.lock().unwrap();
    let value = json!({"overall":overall,"steps":[{"id":"media","outcome":outcome,"latencyMs":42,"httpStatus":503,"errorCode":"MEDIA_TRANSPORT","detail":"https://secret.invalid/token=never-export"}],"unexpected":"private body"});
    db.execute(
        "INSERT INTO runs(checked_at_ms,report_json) VALUES (?1,?2)",
        params![at as i64, value.to_string()],
    )
    .unwrap();
    db.last_insert_rowid()
}

fn window(limit: u16) -> Window {
    Window {
        since_ms: None,
        until_ms: None,
        limit: Some(limit),
        cursor: None,
    }
}

#[test]
fn legacy_migration_preserves_checks_and_does_not_reconstruct_logs() {
    let mut db = Connection::open_in_memory().unwrap();
    db.execute_batch("CREATE TABLE runs(id INTEGER PRIMARY KEY AUTOINCREMENT,checked_at_ms INTEGER NOT NULL,report_json TEXT NOT NULL); INSERT INTO runs VALUES (42,1,'{\"overall\":\"operational\",\"steps\":[]}');").unwrap();
    evidence::migrate(&mut db).unwrap();
    evidence::migrate(&mut db).unwrap();
    let (id, completed): (i64, bool) = db
        .query_row("SELECT id,completed FROM runs", [], |r| {
            Ok((r.get(0)?, r.get(1)?))
        })
        .unwrap();
    assert_eq!((id, completed), (42, true));
    assert_eq!(
        db.query_row("SELECT COUNT(*) FROM events", [], |r| r.get::<_, i64>(0))
            .unwrap(),
        0
    );
}

#[test]
fn check_filters_pagination_and_safe_projection() {
    let app = app(false);
    let at = now_ms() - 100;
    let oldest = insert(&app, at, "degraded", "failed");
    insert(&app, at, "operational", "ok");
    let newest = insert(&app, at, "degraded", "failed");
    let mut w = window(1);
    let first = evidence::list_checks(&app, &w, Some("media"), Some("failed")).unwrap();
    assert_eq!(first.items[0].run_id, Some(newest));
    w.cursor = first.next_cursor;
    w.until_ms = Some(first.until_ms);
    let second = evidence::list_checks(&app, &w, Some("media"), Some("failed")).unwrap();
    assert_eq!(second.items[0].run_id, Some(oldest));
    assert!(second.next_cursor.is_none());
    let text = serde_json::to_string(&evidence::get_check(&app, newest).unwrap()).unwrap();
    assert!(!text.contains("secret"));
    assert!(!text.contains("private body"));
    assert!(text.contains("MEDIA_TRANSPORT"));
    assert!(matches!(
        evidence::get_check(&app, 999),
        Err(QueryError::Missing)
    ));
    assert!(matches!(
        evidence::list_checks(&app, &window(201), None, None),
        Err(QueryError::Invalid(_))
    ));
    assert!(matches!(
        evidence::list_checks(&app, &window(1), Some("';DROP TABLE runs"), None),
        Err(QueryError::Invalid(_))
    ));
    let invalid = Window {
        cursor: Some("-1".into()),
        ..window(1)
    };
    assert!(invalid.bounds().is_err());
    let invalid = Window {
        since_ms: Some(0),
        until_ms: Some(evidence::RETENTION_MS + 1),
        ..window(1)
    };
    assert!(invalid.bounds().is_err());
    let invalid = Window {
        until_ms: Some(u64::MAX),
        ..window(1)
    };
    assert!(invalid.bounds().is_err());
}

#[test]
fn events_correlate_filter_prune_and_report_storage_failure() {
    let app = app(false);
    let id = insert(&app, now_ms(), "degraded", "failed");
    app.event("warn", "CHECK_STEP", Some(id), "test-request", None);
    app.event("info", "CHECK_COMPLETED", Some(id), "test-request", None);
    let page = evidence::query_logs(&app, &window(10), Some("warn"), Some(id)).unwrap();
    assert_eq!(page.items.len(), 1);
    let event = &page.items[0];
    assert_eq!(event.run_id, Some(id));
    assert_eq!(event.build_id, app.identity.build_id);
    assert_eq!(event.request_id, "test-request");
    assert!(matches!(
        evidence::query_logs(&app, &window(1), Some("sql"), None),
        Err(QueryError::Invalid(_))
    ));
    let mut w = window(1);
    let first = evidence::query_logs(&app, &w, None, Some(id)).unwrap();
    w.cursor = first.next_cursor;
    w.until_ms = Some(first.until_ms);
    assert_eq!(
        evidence::query_logs(&app, &w, None, Some(id))
            .unwrap()
            .items[0]
            .id,
        event.id
    );
    {
        let db = app.db.lock().unwrap();
        db.execute("UPDATE events SET at_ms=0", []).unwrap();
        db.execute("UPDATE runs SET checked_at_ms=0", []).unwrap();
        evidence::prune(&db, now_ms()).unwrap();
        assert_eq!(
            db.query_row("SELECT COUNT(*) FROM events", [], |r| r.get::<_, i64>(0))
                .unwrap(),
            0
        );
        assert_eq!(
            db.query_row("SELECT COUNT(*) FROM runs", [], |r| r.get::<_, i64>(0))
                .unwrap(),
            0
        );
        db.execute_batch("DROP TABLE events").unwrap();
    }
    assert!(matches!(
        evidence::query_logs(&app, &window(1), None, None),
        Err(QueryError::Storage)
    ));
}

#[test]
fn status_is_conservative_and_never_exports_legacy_text() {
    let app = app(false);
    assert_eq!(evidence::status(&app).unwrap().overall, "no_data");
    let at = now_ms();
    *app.snapshot.lock().unwrap() = Some(Snapshot {
        checked_at_ms: at,
        value: json!({"runId":7,"overall":"operational","detail":"SECRET"}),
    });
    assert_eq!(evidence::status(&app).unwrap().overall, "operational");
    app.snapshot.lock().unwrap().as_mut().unwrap().checked_at_ms = at - 181_000;
    let value = serde_json::to_value(evidence::status(&app).unwrap()).unwrap();
    assert_eq!(value["overall"], "unknown");
    assert_eq!(value["stale"], true);
    assert!(!value.to_string().contains("SECRET"));
}

async fn serve(app: Arc<App>) -> (String, tokio::task::JoinHandle<()>) {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let uri = format!("http://{}/mcp", listener.local_addr().unwrap());
    let task = tokio::spawn(async move {
        axum::serve(listener, router(app)).await.unwrap();
    });
    (uri, task)
}

#[tokio::test]
async fn http_access_control_and_public_api_compatibility() {
    assert!(mcp::Config::new("short", "", "localhost").is_err());
    assert!(mcp::Config::new(TOKEN, "https://agent.example/path", "localhost").is_err());
    assert!(mcp::Config::new(TOKEN, "", "*").is_err());
    let (uri, task) = serve(app(false)).await;
    let http = reqwest::Client::new();
    assert_eq!(http.post(&uri).send().await.unwrap().status(), 404);
    task.abort();
    let (uri, task) = serve(app(true)).await;
    assert_eq!(http.post(&uri).send().await.unwrap().status(), 401);
    assert_eq!(
        http.post(&uri)
            .bearer_auth("wrong")
            .send()
            .await
            .unwrap()
            .status(),
        401
    );
    assert_eq!(
        http.post(&uri)
            .bearer_auth(TOKEN)
            .header("Origin", "https://evil.example")
            .send()
            .await
            .unwrap()
            .status(),
        403
    );
    assert_eq!(
        http.post(&uri)
            .bearer_auth(TOKEN)
            .header("Host", "evil.example")
            .send()
            .await
            .unwrap()
            .status(),
        403
    );
    let initialize = json!({"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-11-25","capabilities":{},"clientInfo":{"name":"test","version":"1"}}});
    assert_eq!(
        http.post(&uri)
            .bearer_auth(TOKEN)
            .header("Origin", "https://agent.example")
            .header("Accept", "application/json, text/event-stream")
            .json(&initialize)
            .send()
            .await
            .unwrap()
            .status(),
        200
    );
    let large = "x".repeat(17 * 1024);
    assert_eq!(
        http.post(&uri)
            .bearer_auth(TOKEN)
            .header("Content-Type", "application/json")
            .header("Accept", "application/json, text/event-stream")
            .body(large)
            .send()
            .await
            .unwrap()
            .status(),
        413
    );
    let response = http
        .get(uri.replace("/mcp", "/healthz"))
        .header("Origin", "https://site.example")
        .send()
        .await
        .unwrap();
    assert_eq!(response.status(), 200);
    assert_eq!(
        response.headers()["access-control-allow-origin"],
        "https://site.example"
    );
    assert_eq!(
        http.get(uri.replace("/mcp", "/api/status.json"))
            .send()
            .await
            .unwrap()
            .status(),
        503
    );
    task.abort();
}

#[tokio::test]
async fn operator_login_guards_the_page_and_data_without_touching_probes_or_mcp() {
    let app = app_with(
        true,
        None,
        None,
        Some(OperatorAuth {
            user: "operator".into(),
            password: OPERATOR_PASSWORD.into(),
        }),
    );
    let (uri, task) = serve(app).await;
    let http = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .unwrap();
    let root = uri.replace("/mcp", "/");
    let login = uri.replace("/mcp", "/login");
    let page = http.get(&root).send().await.unwrap();
    assert_eq!(page.status(), 303);
    assert_eq!(page.headers()["location"], "/login");
    assert!(!page.headers().contains_key("www-authenticate"));
    let login_page = http.get(&login).send().await.unwrap();
    assert_eq!(login_page.status(), 200);
    assert!(login_page.text().await.unwrap().contains("进入运行控制台"));
    assert_eq!(
        http.get(uri.replace("/mcp", "/api/status.json"))
            .send()
            .await
            .unwrap()
            .status(),
        401
    );
    assert_eq!(
        http.get(uri.replace("/mcp", "/assets/status.css"))
            .send()
            .await
            .unwrap()
            .status(),
        200
    );

    let bad_login = http
        .post(&login)
        .header(header::CONTENT_TYPE, "application/x-www-form-urlencoded")
        .body("username=operator&credential=wrong")
        .send()
        .await
        .unwrap();
    assert_eq!(bad_login.status(), 401);
    assert!(!bad_login.headers().contains_key(header::SET_COOKIE));

    let login_response = http
        .post(&login)
        .header(header::CONTENT_TYPE, "application/x-www-form-urlencoded")
        .body(format!("username=operator&credential={OPERATOR_PASSWORD}"))
        .send()
        .await
        .unwrap();
    assert_eq!(login_response.status(), 303);
    let session = login_response.headers()[header::SET_COOKIE]
        .to_str()
        .unwrap()
        .split(';')
        .next()
        .unwrap()
        .to_owned();
    assert!(session.starts_with("hg-status-session="));

    let page = http
        .get(&root)
        .header(header::COOKIE, &session)
        .send()
        .await
        .unwrap();
    assert_eq!(page.status(), 200);
    assert!(page.text().await.unwrap().contains("id=\"status-root\""));
    assert_eq!(
        http.get(uri.replace("/mcp", "/status/"))
            .header(header::COOKIE, &session)
            .send()
            .await
            .unwrap()
            .status(),
        308
    );
    assert_eq!(
        http.get(&root)
            .basic_auth("operator", Some(OPERATOR_PASSWORD))
            .send()
            .await
            .unwrap()
            .status(),
        200
    );
    assert_eq!(
        http.get(uri.replace("/mcp", "/healthz"))
            .send()
            .await
            .unwrap()
            .status(),
        200
    );
    let mcp = http.post(&uri).send().await.unwrap();
    assert_eq!(mcp.status(), 401);
    assert_eq!(
        mcp.headers()["www-authenticate"],
        "Bearer realm=\"hongguo-status\""
    );

    let logout = http
        .post(uri.replace("/mcp", "/logout"))
        .header(header::COOKIE, &session)
        .send()
        .await
        .unwrap();
    assert_eq!(logout.status(), 303);
    assert!(
        logout.headers()[header::SET_COOKIE]
            .to_str()
            .unwrap()
            .contains("Max-Age=0")
    );
    assert_eq!(
        http.get(&root)
            .header(header::COOKIE, &session)
            .send()
            .await
            .unwrap()
            .status(),
        303
    );
    task.abort();
}

async fn mcp_roundtrip(version: rmcp::model::ProtocolVersion) {
    let app = app(true);
    let id = insert(&app, now_ms(), "degraded", "failed");
    app.event("warn", "CHECK_STEP", Some(id), "http-request", None);
    let before = app
        .db
        .lock()
        .unwrap()
        .query_row("SELECT COUNT(*) FROM runs", [], |r| r.get::<_, i64>(0))
        .unwrap();
    let (uri, task) = serve(app.clone()).await;
    let transport = StreamableHttpClientTransport::from_config(
        StreamableHttpClientTransportConfig::with_uri(uri).auth_header(TOKEN),
    );
    let client = tokio::time::timeout(
        Duration::from_secs(10),
        ClientConfig::default()
            .with_protocol_version(version)
            .serve(transport),
    )
    .await
    .unwrap()
    .unwrap();
    let tools = client.list_all_tools().await.unwrap();
    assert_eq!(tools.len(), 4);
    for tool in &tools {
        assert_eq!(
            tool.annotations.as_ref().unwrap().read_only_hint,
            Some(true)
        );
        assert!(tool.output_schema.is_some());
    }
    for (name, args) in [
        ("get_status", json!({})),
        (
            "list_checks",
            json!({"step":"media","outcome":"failed","limit":1}),
        ),
        ("get_check", json!({"run_id":id})),
        ("query_logs", json!({"run_id":id,"level":"warn"})),
    ] {
        let result = client
            .call_tool(
                CallToolRequestParams::new(name).with_arguments(args.as_object().unwrap().clone()),
            )
            .await
            .unwrap();
        assert!(!result.is_error.unwrap_or(false), "{name}: {result:?}");
        let content = result.structured_content.unwrap();
        assert!(!content.to_string().contains("secret.invalid"));
        match name {
            "get_status" => assert_eq!(content["overall"], "no_data"),
            "list_checks" => assert_eq!(content["items"][0]["run_id"], id),
            "get_check" => assert_eq!(content["run_id"], id),
            "query_logs" => assert_eq!(content["items"][0]["request_id"], "http-request"),
            _ => unreachable!(),
        }
    }
    let invalid = client
        .call_tool(
            CallToolRequestParams::new("list_checks")
                .with_arguments(json!({"limit":201}).as_object().unwrap().clone()),
        )
        .await;
    assert!(invalid.is_err() || invalid.unwrap().is_error == Some(true));
    let after = app
        .db
        .lock()
        .unwrap()
        .query_row("SELECT COUNT(*) FROM runs", [], |r| r.get::<_, i64>(0))
        .unwrap();
    assert_eq!(before, after);
    client.cancel().await.unwrap();
    task.abort();
}

#[tokio::test]
async fn official_client_queries_all_tools_over_http() {
    mcp_roundtrip(ProtocolVersion::LATEST).await;
    mcp_roundtrip(ProtocolVersion::V_2025_11_25).await;
}

#[test]
fn check_and_step_events_commit_atomically() {
    let app = app(false);
    let at = now_ms();
    let id = insert(&app, at, "running", "skipped");
    {
        let db = app.db.lock().unwrap();
        db.execute("UPDATE runs SET completed=0 WHERE id=?1", [id])
            .unwrap();
        db.execute_batch("CREATE TRIGGER fail_event BEFORE INSERT ON events BEGIN SELECT RAISE(ABORT,'fixture disk failure'); END;").unwrap();
    }
    let mut report = json!({"runId":id,"generatedAt":at,"overall":"degraded","steps":[{"id":"media","outcome":"failed","latencyMs":99,"httpStatus":503,"errorCode":"MEDIA_TRANSPORT","detail":"secret-token"}]});
    assert!(evidence::complete_run(&app, id, &mut report, "atomic-request").is_err());
    assert!(!evidence::get_check(&app, id).unwrap().completed);
    app.db
        .lock()
        .unwrap()
        .execute_batch("DROP TRIGGER fail_event")
        .unwrap();
    evidence::complete_run(&app, id, &mut report, "atomic-request").unwrap();
    assert!(evidence::get_check(&app, id).unwrap().completed);
    let logs = evidence::query_logs(&app, &window(10), Some("warn"), Some(id)).unwrap();
    assert_eq!(logs.items.len(), 1);
    assert_eq!(logs.items[0].step.as_deref(), Some("media"));
    assert_eq!(logs.items[0].latency_ms, Some(99));
    assert_eq!(logs.items[0].request_id, "atomic-request");
    assert!(
        !serde_json::to_string(&logs)
            .unwrap()
            .contains("secret-token")
    );
}

#[test]
fn capacity_prunes_old_ids_even_with_recent_timestamps() {
    let app = app(false);
    app.event("info", "SERVICE_STARTED", None, "old", None);
    {
        let db = app.db.lock().unwrap();
        db.execute(
            "UPDATE sqlite_sequence SET seq=150001 WHERE name='events'",
            [],
        )
        .unwrap();
    }
    app.event("info", "SERVICE_STARTED", None, "new", None);
    evidence::prune(&app.db.lock().unwrap(), now_ms()).unwrap();
    let logs = evidence::query_logs(&app, &window(10), None, None).unwrap();
    assert_eq!(logs.items.len(), 1);
    assert_eq!(logs.items[0].request_id, "new");
}

fn health_report(outcome: &str) -> Value {
    let steps = health::COMPONENTS
        .iter()
        .map(|component| json!({"id":component,"outcome":outcome,"latencyMs":30}))
        .collect::<Vec<_>>();
    json!({"generatedAt": 1, "steps": steps})
}

fn apply_health(app: &App, at: u64, outcome: &str) -> Vec<health::Transition> {
    let value = health_report(outcome);
    let mut db = app.db.lock().unwrap();
    let tx = db.transaction().unwrap();
    let applied = health::apply_tx(&tx, &value, at, app.config.latency_threshold_ms).unwrap();
    tx.commit().unwrap();
    applied.transitions
}

#[derive(Clone)]
struct HookState {
    requests: Arc<Mutex<Vec<Value>>>,
    status: StatusCode,
}

async fn hook(State(state): State<HookState>, Json(value): Json<Value>) -> StatusCode {
    state.requests.lock().unwrap().push(value);
    state.status
}

async fn webhook(
    status: StatusCode,
) -> (String, Arc<Mutex<Vec<Value>>>, tokio::task::JoinHandle<()>) {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}/hook", listener.local_addr().unwrap());
    let requests = Arc::new(Mutex::new(Vec::new()));
    let state = HookState {
        requests: Arc::clone(&requests),
        status,
    };
    let task = tokio::spawn(async move {
        axum::serve(
            listener,
            Router::new()
                .route("/hook", axum_post(hook))
                .with_state(state),
        )
        .await
        .unwrap();
    });
    (url, requests, task)
}

#[tokio::test]
async fn webhook_alerts_deduplicate_and_delivery_failure_keeps_state() {
    let (url, requests, task) = webhook(StatusCode::OK).await;
    let app = app_with(
        false,
        Some(AlertConfig {
            provider: "webhook".into(),
            webhook_url: url,
        }),
        None,
        None,
    );
    let at = now_ms() - 1_000;
    apply_health(&app, at, "failed");
    let transitions = apply_health(&app, at + 1, "failed");
    assert_eq!(transitions.len(), 6);
    alerts::deliver(&app, &transitions).await;
    assert_eq!(requests.lock().unwrap().len(), 6);
    let first = requests.lock().unwrap()[0].clone();
    assert_eq!(first["event"], "status.transition");
    assert_eq!(first["statusPageUrl"], "https://site.example/status/");
    assert_eq!(first["transition"], "opened");
    assert!(!first.to_string().contains("secret"));
    alerts::deliver(&app, &transitions).await;
    assert_eq!(requests.lock().unwrap().len(), 6);
    task.abort();

    let (bad_url, bad_requests, bad_task) = webhook(StatusCode::INTERNAL_SERVER_ERROR).await;
    let bad = app_with(
        false,
        Some(AlertConfig {
            provider: "webhook".into(),
            webhook_url: bad_url,
        }),
        None,
        None,
    );
    apply_health(&bad, at, "failed");
    let failed = apply_health(&bad, at + 1, "failed");
    alerts::deliver(&bad, &failed).await;
    assert_eq!(bad_requests.lock().unwrap().len(), 6);
    let (state, delivered): (String, i64) = bad
        .db
        .lock()
        .unwrap()
        .query_row(
            "SELECT state, (SELECT COUNT(*) FROM alert_deliveries WHERE delivered=0)
             FROM component_states WHERE component='media'",
            [],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .unwrap();
    assert_eq!(state, "degraded");
    assert_eq!(delivered, 6);
    assert_eq!(
        health::open_incidents(&bad, 20).as_array().unwrap().len(),
        6
    );
    bad_task.abort();
}

#[tokio::test]
async fn etag_cors_and_readiness_follow_the_snapshot_and_heartbeat() {
    let app = app(false);
    let at = now_ms();
    *app.snapshot.lock().unwrap() = Some(Snapshot {
        checked_at_ms: at,
        value: json!({
            "schemaVersion": SCHEMA_VERSION,
            "generatedAt": at,
            "stale": false,
            "overall": "operational",
            "steps": [],
            "components": {},
            "maintenance": false,
        }),
    });
    let (uri, task) = serve(app.clone()).await;
    let http = reqwest::Client::new();
    let status_url = uri.replace("/mcp", "/api/status.json");
    let response = http
        .get(&status_url)
        .header("Origin", "https://site.example")
        .send()
        .await
        .unwrap();
    assert_eq!(response.status(), 200);
    assert_eq!(
        response.headers()["access-control-allow-origin"],
        "https://site.example"
    );
    assert!(
        response.headers()["vary"]
            .to_str()
            .unwrap()
            .to_ascii_lowercase()
            .contains("origin")
    );
    let etag = response.headers()["etag"].clone();
    let cached = http
        .get(&status_url)
        .header("If-None-Match", etag.clone())
        .send()
        .await
        .unwrap();
    assert_eq!(cached.status(), 304);
    assert_eq!(cached.headers()["etag"], etag);
    let ready_url = uri.replace("/mcp", "/readyz");
    assert_eq!(http.get(&ready_url).send().await.unwrap().status(), 200);
    *app.tick.lock().unwrap() = None;
    assert_eq!(http.get(&ready_url).send().await.unwrap().status(), 503);
    task.abort();
}

#[tokio::test]
async fn admin_maintenance_is_token_gated_and_incidents_json_is_bounded() {
    let app = app_with(false, None, Some("admin-secret".into()), None);
    let at = now_ms() - 1_000;
    apply_health(&app, at, "failed");
    apply_health(&app, at + 1, "failed");
    let (uri, task) = serve(app).await;
    let http = reqwest::Client::new();
    let maintenance_url = uri.replace("/mcp", "/api/admin/maintenance");
    assert_eq!(
        http.post(&maintenance_url)
            .json(&json!({"startsAt": at, "endsAt": at + 3_600_000}))
            .send()
            .await
            .unwrap()
            .status(),
        401
    );
    let created = http
        .post(&maintenance_url)
        .bearer_auth("admin-secret")
        .json(&json!({"startsAt": at, "endsAt": at + 3_600_000, "note": "fixture"}))
        .send()
        .await
        .unwrap();
    assert_eq!(created.status(), 201);
    let id = created.json::<Value>().await.unwrap()["id"]
        .as_i64()
        .unwrap();
    let incidents = http
        .get(uri.replace("/mcp", "/api/incidents.json?days=1"))
        .send()
        .await
        .unwrap();
    assert_eq!(incidents.status(), 200);
    let incidents = incidents.json::<Value>().await.unwrap();
    assert_eq!(incidents["items"].as_array().unwrap().len(), 6);
    assert_eq!(incidents["items"][0]["source"], "automatic");
    assert!(
        !incidents["items"][0]["updates"]
            .as_array()
            .unwrap()
            .is_empty()
    );
    assert_eq!(
        http.delete(format!("{maintenance_url}/{id}"))
            .bearer_auth("admin-secret")
            .send()
            .await
            .unwrap()
            .status(),
        204
    );
    assert_eq!(
        http.get(uri.replace("/mcp", "/api/incidents.json?days=0"))
            .send()
            .await
            .unwrap()
            .status(),
        400
    );
    task.abort();
}

#[tokio::test]
async fn a_run_that_arrives_while_another_is_active_is_skipped() {
    let app = app(false);
    let guard = app.run_lock.try_lock().unwrap();
    assert!(!run_once(&app).await);
    drop(guard);
    let logs = evidence::query_logs(&app, &window(10), Some("warn"), None).unwrap();
    assert_eq!(logs.items[0].code, "CHECK_SKIPPED_OVERLAP");
}
