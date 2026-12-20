//! Catalog routes use a real loopback upstream; no live website or account is required.
use axum::{
    Router,
    body::{Body, to_bytes},
    http::{Request, StatusCode},
    response::IntoResponse,
    routing::{get, post},
};
use hongguo_http_api::{DevPolicy, router_with_catalog};
use hongguo_provider_hongguo::{CatalogClient, registration as hongguo_registration};
use hongguo_provider_host::ProviderService;
use serde_json::{Value, json};
use std::sync::{
    Arc,
    atomic::{AtomicUsize, Ordering},
};
use tower::ServiceExt;

struct Fixture {
    app: Router,
    calls: Arc<AtomicUsize>,
    task: tokio::task::JoinHandle<()>,
}
impl Drop for Fixture {
    fn drop(&mut self) {
        self.task.abort();
    }
}
async fn fixture(status: StatusCode, body: &'static str) -> Fixture {
    fixture_pages(status, body, body).await
}
async fn fixture_pages(status: StatusCode, first: &'static str, next: &'static str) -> Fixture {
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let client =
        CatalogClient::for_loopback_tests(&format!("http://{}", listener.local_addr().unwrap()))
            .unwrap();
    let calls = Arc::new(AtomicUsize::new(0));
    let captured = calls.clone();
    let upstream = Router::new()
        .route(
            "/service/2/device_register/",
            post(|| async {
                (
                    StatusCode::OK,
                    r#"{"device_id_str":"90071992547409931234","install_id_str":"90071992547409939999"}"#,
                )
            }),
        )
        .fallback(get(move || {
            let call = captured.fetch_add(1, Ordering::SeqCst);
            let body = if call == 0 { first } else { next };
            async move { (status, body).into_response() }
        }));
    let task = tokio::spawn(async {
        axum::serve(listener, upstream).await.unwrap();
    });
    Fixture {
        app: router_with_catalog(DevPolicy::new(8080, None), client),
        calls,
        task,
    }
}
async fn request(
    app: Router,
    uri: &str,
    host: &str,
    origin: Option<&str>,
) -> (StatusCode, serde_json::Value) {
    let mut req = Request::builder().uri(uri).header("host", host);
    if let Some(origin) = origin {
        req = req.header("origin", origin);
    }
    let response = app.oneshot(req.body(Body::empty()).unwrap()).await.unwrap();
    let status = response.status();
    let body = to_bytes(response.into_body(), 32768).await.unwrap();
    (status, serde_json::from_slice(&body).unwrap())
}

async fn post_json(app: Router, uri: &str, body: Value) -> (StatusCode, Value) {
    let request = Request::builder()
        .uri(uri)
        .header("host", "127.0.0.1:8080")
        .header("content-type", "application/json")
        .method("POST")
        .body(Body::from(body.to_string()))
        .unwrap();
    let response = app.oneshot(request).await.unwrap();
    let status = response.status();
    let body = to_bytes(response.into_body(), 1024 * 1024).await.unwrap();
    (status, serde_json::from_slice(&body).unwrap())
}

fn plugin_manifest() -> String {
    json!({
        "manifest_version": 1,
        "provider": {
            "provider_id": "xifan",
            "display_name": "西饭",
            "capabilities": {
                "detail": true,
                "episodes": true,
                "search": true
            }
        },
        "plugin": {
            "version": "1.0.0",
            "publisher": "Example",
            "public_key": "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
            "host_protocol_min": 1,
            "host_protocol_max": 1
        },
        "permissions": {
            "network_domains": ["127.0.0.1"]
        },
        "routes": [{
            "kind": "remote",
            "route_id": "xifan.remote",
            "priority": 0,
            "base_url": "https://127.0.0.1:9/"
        }]
    })
    .to_string()
}

fn plugin_change(
    action: &str,
    manifest: Option<&str>,
    signature: Option<&str>,
    approve: bool,
) -> Value {
    json!({
        "action": action,
        "provider_id": if action == "install" || action == "update" { Value::Null } else { json!("xifan") },
        "manifest": manifest,
        "signature": signature,
        "approve_permissions": approve,
        "approve_key_change": false
    })
}

#[tokio::test]
async fn search_and_detail_emit_compatible_generated_envelopes() {
    let fixtures = [
        (
            "/api/v1/search?q=test",
            include_str!("../../../contracts/fixtures/catalog/app-search.input.json"),
            include_str!("../../../contracts/fixtures/catalog/app-search.expected.json"),
        ),
        (
            "/api/v1/search?q=test&source=web",
            include_str!("../../../contracts/fixtures/catalog/search.input.json"),
            include_str!("../../../contracts/fixtures/catalog/search.expected.json"),
        ),
        (
            "/api/v1/series/detail?series_id=7690163276214176792&content_type=",
            include_str!("../../../contracts/fixtures/catalog/detail.input.html"),
            include_str!("../../../contracts/fixtures/catalog/detail.expected.json"),
        ),
        (
            "/api/v1/search/suggestions?q=typed",
            include_str!("../../../contracts/fixtures/catalog/suggestions.input.json"),
            include_str!("../../../contracts/fixtures/catalog/suggestions.expected.json"),
        ),
        (
            "/api/v1/actors/works?actor_id=%2099999999999999999999%20",
            include_str!("../../../contracts/fixtures/catalog/actor-works.input.html"),
            include_str!("../../../contracts/fixtures/catalog/actor-works.expected.json"),
        ),
    ];
    for (path, input, expected) in fixtures {
        let fixture = fixture(StatusCode::OK, input).await;
        let (status, result) = request(fixture.app.clone(), path, "127.0.0.1:8080", None).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(result["ok"], true);
        let mut expected = serde_json::from_str::<serde_json::Value>(expected).unwrap();
        let mut actual = result["data"].clone();
        if path.starts_with("/api/v1/series/detail") {
            expected["actors"] = serde_json::json!([]);
            expected["related"] = serde_json::json!([]);
        }
        if path == "/api/v1/search?q=test" {
            assert!(actual["cursor"].as_str().is_some());
            actual.as_object_mut().unwrap().remove("cursor");
        }
        assert_eq!(actual, expected);
        assert_eq!(fixture.calls.load(Ordering::SeqCst), 1);
    }
}

#[tokio::test]
async fn providers_and_aggregate_search_expose_independent_contracts() {
    let next = r#"{
      "code": 0,
      "search_tabs": [{
        "tab_type": 11,
        "has_more": false,
        "next_offset": 0,
        "data": [{
          "video_data": {
            "series_id": "7700000000000000005",
            "title": "续页短剧",
            "cover": "https://example.invalid/cover-c.jpg",
            "content_type": "1004"
          }
        }]
      }]
    }"#;
    let fixture = fixture_pages(
        StatusCode::OK,
        include_str!("../../../contracts/fixtures/catalog/app-search.input.json"),
        next,
    )
    .await;
    let (status, result) = request(
        fixture.app.clone(),
        "/api/v1/providers",
        "127.0.0.1:8080",
        None,
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    let provider = &result["data"]["providers"][0];
    assert_eq!(provider["provider_id"], "hongguo");
    assert_eq!(provider["display_name"], "红果");
    assert_eq!(provider["trust"], "builtin");
    assert_eq!(provider["capabilities"]["search"], true);
    assert_eq!(fixture.calls.load(Ordering::SeqCst), 0);

    let (status, result) = request(
        fixture.app.clone(),
        "/api/v1/search/aggregate?q=test",
        "127.0.0.1:8080",
        None,
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(result["data"]["state"], "ok");
    let group = &result["data"]["groups"][0];
    assert_eq!(group["provider_id"], "hongguo");
    assert_eq!(group["display_name"], "红果");
    assert_eq!(group["route_id"], "hongguo.app");
    assert_eq!(group["state"], "ok");
    assert_eq!(group["items"].as_array().unwrap().len(), 2);
    assert_eq!(group["items"][0]["provider_id"], "hongguo");
    let cursor = group["next_cursor"].as_str().unwrap().to_owned();
    assert_eq!(fixture.calls.load(Ordering::SeqCst), 1);

    let path =
        format!("/api/v1/search/aggregate/continue?q=test&provider_id=hongguo&cursor={cursor}");
    let (status, result) = request(fixture.app.clone(), &path, "127.0.0.1:8080", None).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(result["data"]["provider_id"], "hongguo");
    assert_eq!(result["data"]["state"], "ok");
    assert_eq!(fixture.calls.load(Ordering::SeqCst), 2);

    let (status, result) = request(fixture.app.clone(), &path, "127.0.0.1:8080", None).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(result["code"], "SEARCH_CURSOR_INVALID");
    assert_eq!(fixture.calls.load(Ordering::SeqCst), 2);
}

#[tokio::test]
async fn plugin_lifecycle_and_sanitized_failures_are_exposed_over_http() {
    static NEXT: AtomicUsize = AtomicUsize::new(0);
    let dir = std::env::temp_dir().join(format!(
        "hongguo-provider-{}-{}",
        std::process::id(),
        NEXT.fetch_add(1, Ordering::Relaxed)
    ));
    std::fs::create_dir_all(&dir).unwrap();
    let catalog = CatalogClient::for_loopback_tests("http://127.0.0.1:9").unwrap();
    let registration = hongguo_registration(catalog.clone()).unwrap();
    let providers = ProviderService::with_plugins(vec![registration], &dir, true).unwrap();
    let app = hongguo_http_api::router_with_provider_service(
        DevPolicy::new(8080, None),
        catalog,
        providers,
        None,
        None,
        None,
        None,
    );
    let manifest = plugin_manifest();
    let mut future: Value = serde_json::from_str(&manifest).unwrap();
    future["plugin"]["host_protocol_min"] = json!(2);
    future["plugin"]["host_protocol_max"] = json!(2);
    let future = future.to_string();

    for (body, status, code) in [
        (
            json!("not-an-object"),
            StatusCode::BAD_REQUEST,
            "PROVIDER_REQUEST_INVALID",
        ),
        (
            plugin_change("install", Some("{not-json"), Some(""), false),
            StatusCode::BAD_REQUEST,
            "PROVIDER_PLUGIN_INVALID",
        ),
        (
            plugin_change("install", Some(&manifest), Some("not-a-signature"), false),
            StatusCode::CONFLICT,
            "PROVIDER_PLUGIN_SIGNATURE_INVALID",
        ),
        (
            plugin_change("install", Some(&future), Some(""), false),
            StatusCode::BAD_REQUEST,
            "PROVIDER_PROTOCOL_UNSUPPORTED",
        ),
    ] {
        let (actual, result) = post_json(app.clone(), "/api/v1/providers/change", body).await;
        assert_eq!(actual, status, "{result}");
        assert_eq!(result["code"], code);
    }

    let (status, result) = post_json(
        app.clone(),
        "/api/v1/providers/change",
        plugin_change("install", Some(&manifest), Some(""), false),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(result["data"]["provider"]["installed"], true);
    assert_eq!(result["data"]["provider"]["pending_consent"], true);
    assert_eq!(result["data"]["provider"]["provider"]["enabled"], false);

    let (status, result) = request(
        app.clone(),
        "/api/v1/providers/xifan",
        "127.0.0.1:8080",
        None,
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(result["data"]["network_domains"], json!(["127.0.0.1"]));
    assert_eq!(result["data"]["provider"]["publisher"], "Example");
    assert!(result["data"].get("manifest").is_none());

    let (status, result) = post_json(
        app.clone(),
        "/api/v1/providers/change",
        plugin_change("enable", None, None, false),
    )
    .await;
    assert_eq!(status, StatusCode::CONFLICT);
    assert_eq!(result["code"], "PROVIDER_PERMISSION_REQUIRED");

    let (status, result) = post_json(
        app.clone(),
        "/api/v1/providers/change",
        plugin_change("enable", None, None, true),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(result["data"]["provider"]["provider"]["enabled"], true);
    assert_eq!(result["data"]["provider"]["pending_consent"], false);

    let (status, result) = request(
        app.clone(),
        "/api/v1/search/aggregate?q=test&providers=xifan",
        "127.0.0.1:8080",
        None,
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(result["data"]["state"], "failed");
    assert_eq!(result["data"]["groups"][0]["state"], "failed");
    assert_eq!(
        result["data"]["groups"][0]["error"]["code"],
        "PROVIDER_NETWORK_DENIED"
    );
    assert!(!result.to_string().contains("127.0.0.1:9"));

    let (status, result) = request(
        app.clone(),
        "/api/v1/providers/xifan",
        "127.0.0.1:8080",
        None,
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(
        result["data"]["last_error"]["code"],
        "PROVIDER_NETWORK_DENIED"
    );
    assert!(
        !result["data"]["last_error"]["message"]
            .as_str()
            .unwrap()
            .contains("127.0.0.1")
    );

    let (status, result) = request(
        app.clone(),
        "/api/v1/series/detail?provider_id=xifan&series_id=s-1",
        "127.0.0.1:8080",
        None,
    )
    .await;
    assert_eq!(status, StatusCode::FORBIDDEN);
    assert_eq!(result["code"], "PROVIDER_NETWORK_DENIED");

    let (status, result) = post_json(
        app.clone(),
        "/api/v1/providers/change",
        plugin_change("disable", None, None, false),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(result["data"]["provider"]["provider"]["enabled"], false);

    let (status, result) = post_json(
        app.clone(),
        "/api/v1/providers/change",
        plugin_change("remove", None, None, false),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(result["data"]["removed"], true);
    let (status, result) = request(
        app.clone(),
        "/api/v1/providers/xifan",
        "127.0.0.1:8080",
        None,
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(result["code"], "PROVIDER_UNSUPPORTED");

    std::fs::remove_dir_all(dir).unwrap();
}

#[tokio::test]
async fn provider_identity_and_aggregate_selection_fail_before_upstream_access() {
    let fixture = fixture(StatusCode::OK, "{}").await;
    for path in [
        "/api/v1/search?q=x&provider_id=other",
        "/api/v1/search?q=x&provider_id=Hongguo",
        "/api/v1/series/detail?series_id=abc&provider_id=other",
        "/api/v1/search/aggregate?q=x&providers=hongguo,hongguo",
        "/api/v1/search/aggregate?q=x&providers=bad/provider",
        "/api/v1/search/aggregate/continue?q=x&provider_id=hongguo&cursor=missing",
    ] {
        let (status, result) = request(fixture.app.clone(), path, "127.0.0.1:8080", None).await;
        assert_eq!(status, StatusCode::BAD_REQUEST, "{path}: {result}");
        assert_eq!(result["ok"], false);
    }
    assert_eq!(fixture.calls.load(Ordering::SeqCst), 0);
}

#[tokio::test]
async fn rejects_queries_and_wrong_origins_before_accessing_upstream() {
    let fixture = fixture(StatusCode::OK, "{}").await;
    for path in [
        "/api/v1/search",
        "/api/v1/search?q=%20",
        "/api/v1/search?q=x&offset=-1",
        "/api/v1/search?q=x&offset=oops",
        "/api/v1/search?q=x&offset=100001",
        "/api/v1/search?q=x&offset=4294967296",
        "/api/v1/search?q=x&q=y",
        "/api/v1/search?q=x&offset=1",
        "/api/v1/search?q=x&source=app&cursor=not-a-cursor",
        "/api/v1/search?q=x&source=web&cursor=not-a-cursor",
        "/api/v1/search?q=x&source=website",
        "/api/v1/search?q=x&url=http://evil.test",
        "/api/v1/series/detail?series_id=0",
        "/api/v1/series/detail?series_id=../1",
        "/api/v1/series/detail?series_id=1&content_type=1003",
    ] {
        let (status, result) = request(fixture.app.clone(), path, "127.0.0.1:8080", None).await;
        assert_eq!(status, StatusCode::BAD_REQUEST, "{path}: {result}");
        assert_eq!(result["ok"], false);
        assert!(
            result["code"].as_str().unwrap().starts_with("INVALID_")
                || result["code"].as_str().unwrap().starts_with("UNSUPPORTED_")
                || result["code"].as_str().unwrap() == "PROVIDER_CAPABILITY_UNSUPPORTED",
            "{path}: {result}"
        );
    }
    for (host, origin) in [
        ("evil.test", None),
        ("127.0.0.1:8080", Some("https://evil.test")),
    ] {
        assert_eq!(
            request(fixture.app.clone(), "/api/v1/search?q=x", host, origin)
                .await
                .0,
            StatusCode::FORBIDDEN
        );
    }
    assert_eq!(fixture.calls.load(Ordering::SeqCst), 0);
}

#[tokio::test]
async fn upstream_failures_stay_structured_and_do_not_leak_payloads() {
    for (upstream, body, code) in [
        (
            StatusCode::FORBIDDEN,
            r#"{"code":"search_verification_required","token":"secret"}"#,
            "SEARCH_VERIFICATION_REQUIRED",
        ),
        (
            StatusCode::OK,
            "secret invalid json",
            "UPSTREAM_INVALID_DATA",
        ),
        (
            StatusCode::SERVICE_UNAVAILABLE,
            "secret",
            "UPSTREAM_HTTP_ERROR",
        ),
    ] {
        let fixture = fixture(upstream, body).await;
        let (status, result) = request(
            fixture.app.clone(),
            "/api/v1/search?q=x",
            "127.0.0.1:8080",
            None,
        )
        .await;
        assert_eq!(status, StatusCode::BAD_GATEWAY);
        assert_eq!(result["code"], code);
        assert!(!result.to_string().contains("secret"));
    }
}

#[test]
fn openapi_has_directory_schemas_parameters_and_error_responses() {
    let schema = serde_json::to_value(hongguo_http_api::openapi()).unwrap();
    for path in ["/api/v1/search", "/api/v1/series/detail"] {
        for status in ["200", "400", "403", "502", "504"] {
            assert!(
                schema["paths"][path]["get"]["responses"]
                    .get(status)
                    .is_some()
            );
        }
    }
    for name in [
        "Drama",
        "Episode",
        "SearchResult",
        "SeriesDetail",
        "SeriesActor",
    ] {
        assert!(schema["components"]["schemas"].get(name).is_some());
    }
    let path = &schema["paths"]["/api/v1/search/suggestions"]["get"];
    for status in ["200", "400", "405", "502", "504"] {
        assert!(path["responses"].get(status).is_some());
    }
    assert_eq!(path["parameters"].as_array().unwrap().len(), 2);
    assert_eq!(path["parameters"][0]["name"], "q");
    assert_eq!(path["parameters"][1]["name"], "provider_id");
    for name in ["SearchSuggestions", "SearchSuggestion", "SuggestionKind"] {
        assert!(schema["components"]["schemas"].get(name).is_some());
    }
}

#[test]
fn provider_lifecycle_openapi_declares_permission_signature_and_network_failures() {
    let schema = serde_json::to_value(hongguo_http_api::openapi()).unwrap();
    let info = &schema["paths"]["/api/v1/providers/{provider_id}"]["get"];
    let change = &schema["paths"]["/api/v1/providers/change"]["post"];
    for status in ["200", "400", "403", "409", "502"] {
        assert!(info["responses"].get(status).is_some(), "info {status}");
        assert!(change["responses"].get(status).is_some(), "change {status}");
    }
    assert!(change["responses"].get("413").is_some());
    assert!(
        schema["components"]["schemas"]
            .get("ProviderPluginInfo")
            .is_some()
    );
    assert!(
        schema["components"]["schemas"]
            .get("ProviderPluginChange")
            .is_some()
    );
}

#[tokio::test]
async fn full_series_detail_returns_flat_extensions_and_keeps_summary_schema_separate() {
    let fixture = fixture(
        StatusCode::OK,
        include_str!("../../../contracts/fixtures/catalog/series-detail.input.html"),
    )
    .await;
    let (status, result) = request(
        fixture.app.clone(),
        "/api/v1/series/detail?series_id=7690163276214176792",
        "127.0.0.1:8080",
        None,
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    let detail: hongguo_core::catalog::SeriesDetail =
        serde_json::from_value(result["data"].clone()).unwrap();
    assert_eq!(detail.actors.len(), 4);
    assert_eq!(detail.related.len(), 1);
    assert_eq!(
        detail.actors[0].actor_id.as_deref(),
        Some("99999999999999999999999999999999")
    );
    assert!(detail.actors[1].actor_id.is_none());
    assert!(detail.related[0].episodes.is_none());
    assert!(result["data"].get("reviews").is_none());
    let schema = serde_json::to_value(hongguo_http_api::openapi()).unwrap();
    for key in ["actors", "related"] {
        assert!(
            schema["components"]["schemas"]["Drama"]["properties"]
                .get(key)
                .is_none()
        );
    }
    assert_eq!(fixture.calls.load(Ordering::SeqCst), 1);
}

#[test]
fn actor_openapi_defines_exact_query_summaries_and_failures() {
    let schema = serde_json::to_value(hongguo_http_api::openapi()).unwrap();
    let path = &schema["paths"]["/api/v1/actors/works"]["get"];
    assert_eq!(path["parameters"].as_array().unwrap().len(), 2);
    assert_eq!(path["parameters"][0]["name"], "actor_id");
    assert_eq!(path["parameters"][1]["name"], "provider_id");
    for status in ["200", "400", "405", "502", "504"] {
        assert!(path["responses"].get(status).is_some());
    }
    for name in ["ActorSummary", "ActorWorksResult", "ActorWorksResponse"] {
        assert!(schema["components"]["schemas"].get(name).is_some());
    }
}

#[test]
fn category_schema_keeps_optional_explicit_all_inputs_and_strict_result_types() {
    let schema = serde_json::to_value(hongguo_http_api::openapi()).unwrap();
    let path = &schema["paths"]["/api/v1/category"]["get"];
    let params = path["parameters"].as_array().unwrap();
    assert_eq!(params.len(), 14);
    for name in [
        "path",
        "offset",
        "session_id",
        "shown",
        "selectors",
        "genre",
        "category_dim_theme",
        "category_dim_role",
        "category_dim_epoch",
        "sort",
        "gender",
        "online_time",
        "creation_status",
        "provider_id",
    ] {
        assert!(params.iter().any(|p| p["name"] == name));
    }
    for name in [
        "CategoryResult",
        "CategoryResponse",
        "CategoryFilterRow",
        "CategoryFilterOption",
    ] {
        assert!(schema["components"]["schemas"].get(name).is_some());
    }
    assert!(path["responses"]["400"].is_object());
    assert!(path["responses"]["504"].is_object());
}

#[test]
fn feed_schema_declares_strict_anonymous_channels_context_and_failures() {
    let schema = serde_json::to_value(hongguo_http_api::openapi()).unwrap();
    let path = &schema["paths"]["/api/v1/lists/recommend"]["get"];
    let params = path["parameters"].as_array().unwrap();
    assert_eq!(params.len(), 7);
    for name in [
        "channel",
        "offset",
        "feed_cell",
        "feed_plan",
        "session_id",
        "shown",
        "provider_id",
    ] {
        assert!(params.iter().any(|p| p["name"] == name));
    }
    for status in ["200", "400", "405", "502", "504"] {
        assert!(path["responses"][status].is_object());
    }
    for name in ["FeedResult", "FeedResponse", "FeedDiagnostics"] {
        assert!(schema["components"]["schemas"][name].is_object());
    }
    assert_eq!(
        schema["components"]["schemas"]["FeedResult"]["properties"]["channel"]["type"],
        "string"
    );
    assert!(schema["components"]["schemas"]["FeedChannel"].is_null());
}

#[test]
fn rankings_schema_exposes_dynamic_selection_and_disjoint_actor_drama_contract() {
    let schema = serde_json::to_value(hongguo_http_api::openapi()).unwrap();
    let path = &schema["paths"]["/api/v1/lists/rank"]["get"];
    let params = path["parameters"].as_array().unwrap();
    assert_eq!(params.len(), 7);
    for name in [
        "rank",
        "rank_sub",
        "rank_panel",
        "offset",
        "session_id",
        "shown",
        "provider_id",
    ] {
        assert!(params.iter().any(|p| p["name"] == name));
    }
    for status in ["200", "400", "405", "413", "502", "504"] {
        assert!(path["responses"][status].is_object());
    }
    for name in [
        "RankResponse",
        "RankResult",
        "RankItem",
        "RankEntry",
        "RankOption",
        "RankPanel",
    ] {
        assert!(schema["components"]["schemas"][name].is_object());
    }
    let entries = schema["components"]["schemas"]["RankEntry"]["oneOf"]
        .as_array()
        .unwrap();
    assert_eq!(entries.len(), 2);
    let drama = entries
        .iter()
        .find(|v| v["properties"]["kind"]["enum"] == serde_json::json!(["drama"]))
        .unwrap();
    let actor = entries
        .iter()
        .find(|v| v["properties"]["kind"]["enum"] == serde_json::json!(["actor"]))
        .unwrap();
    assert!(drama["properties"]["drama"].is_object());
    assert!(drama["properties"].get("actor").is_none());
    assert!(actor["properties"]["actor"].is_object());
    assert!(actor["properties"].get("drama").is_none());
}

#[test]
fn rankings_recursive_selector_schema_keeps_real_refs_without_expanding_forever() {
    let schema = serde_json::to_value(hongguo_http_api::openapi()).unwrap();
    for (kind, field) in [("RankOption", "children"), ("RankPanel", "options")] {
        assert_eq!(
            schema["components"]["schemas"][kind]["properties"][field]["items"]["$ref"],
            "#/components/schemas/RankOption"
        );
    }
}
