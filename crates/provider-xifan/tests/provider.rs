//! Offline loopback coverage for the built-in Xifan package.

use axum::{
    Json, Router,
    extract::{Query, State},
    http::StatusCode,
    response::{IntoResponse, Response},
    routing::get,
};
use futures_util::StreamExt;
use hongguo_provider_runtime::catalog::CatalogError;
use hongguo_provider_runtime::playback::{
    MediaNetworkPolicy, PlaybackBackend, PlaybackCandidate, PlaybackError, PlaybackRequest,
};
use hongguo_provider_xifan::{
    PROVIDER_ID, ROUTE_ID, XifanBackend, XifanClient, descriptor, registration_with_client,
};
use serde_json::json;
use std::{
    collections::HashMap,
    sync::{Arc, Mutex},
};

#[derive(Clone, Default)]
struct Seen(Arc<Mutex<Vec<HashMap<String, String>>>>);

async fn search(
    State(seen): State<Seen>,
    Query(query): Query<HashMap<String, String>>,
) -> Response {
    seen.0.lock().unwrap().push(query.clone());
    if query.get("keyword").map(String::as_str) == Some("失败") {
        return (StatusCode::SERVICE_UNAVAILABLE, "busy").into_response();
    }
    let page = query
        .get("pageIndex")
        .and_then(|value| value.parse::<u32>().ok())
        .unwrap_or(0);
    let (duanju_id, title, has_more) = match page {
        1 => ("7", "云<tag>上</tag>", true),
        2 => ("8", "第二页", false),
        _ => return (StatusCode::BAD_REQUEST, "page").into_response(),
    };
    Json(json!({
        "ret": 0,
        "result": {
            "hasMore": has_more,
            "elements": [{"contents": [{"duanjuVo": {
                "source": "src",
                "duanjuId": duanju_id,
                "title": title,
                "coverImageUrl": "https://img.example/cover.jpg",
                "desc": "第一行\n第二行",
                "total": 2,
                "updateStatus": "over",
                "categories": ["都市", "都市", "悬疑"]
            }}]}]
        }
    }))
    .into_response()
}

async fn detail(
    State(seen): State<Seen>,
    Query(query): Query<HashMap<String, String>>,
) -> Response {
    seen.0.lock().unwrap().push(query.clone());
    if query.get("source").map(String::as_str) != Some("src") {
        return (StatusCode::BAD_REQUEST, "source").into_response();
    }
    match query.get("duanjuId").map(String::as_str) {
        Some("7") => Json(json!({
            "ret": 0,
            "result": {
                "source": "src",
                "duanjuId": "7",
                "title": "云端",
                "coverImageUrl": "https://img.example/cover.jpg",
                "desc": "简介",
                "total": 2,
                "updateStatus": "over",
                "categories": ["都市"],
                "episodeList": [
                    {"episodeId": "20", "index": 2, "title": "第二集", "unlock": true,
                     "playUrl": "https://dj.youlishipin.com/duanju/video302?ep=20",
                     "videoHeight": 1280},
                    {"episodeId": "10", "index": 1, "title": "第一集", "unlock": false,
                     "playUrl": "https://dj.youlishipin.com/duanju/video302?ep=10",
                     "videoHeight": 1920}
                ]
            }
        }))
        .into_response(),
        Some("8") => Json(json!({
            "ret": 0,
            "result": {
                "source": "other",
                "duanjuId": "8",
                "title": "错配",
                "episodeList": [{"episodeId": "1", "index": 1, "unlock": true}]
            }
        }))
        .into_response(),
        _ => (StatusCode::NOT_FOUND, "missing").into_response(),
    }
}

async fn serve() -> (String, Seen, tokio::task::JoinHandle<()>) {
    let seen = Seen::default();
    let app = Router::new()
        .route("/xifan/search/getSearchList", get(search))
        .route("/xifan/drama/getDuanjuInfo", get(detail))
        .with_state(seen.clone());
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = listener.local_addr().unwrap();
    let handle = tokio::spawn(async move {
        let _ = axum::serve(listener, app).await;
    });
    (format!("http://{address}"), seen, handle)
}

fn backend(origin: &str) -> hongguo_provider_runtime::registration::ProviderRegistration {
    registration_with_client(XifanClient::for_loopback_tests(origin).unwrap())
}

async fn resolve(
    backend: Arc<dyn PlaybackBackend>,
    request: PlaybackRequest,
) -> Result<PlaybackCandidate, PlaybackError> {
    backend.resolve(&request).next().await.unwrap()
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn descriptor_and_catalog_contract_use_xifan_identity_and_paging() {
    let (origin, seen, handle) = serve().await;
    let registration = backend(&origin);
    let descriptor = descriptor();
    assert_eq!(registration.descriptor(), &descriptor);
    assert_eq!(descriptor.provider_id, PROVIDER_ID);
    assert_eq!(descriptor.display_name, "西饭");
    assert_eq!(descriptor.routes[0].route_id, ROUTE_ID);
    assert!(descriptor.capabilities.search);
    assert!(!descriptor.capabilities.browse);
    assert!(!registration.is_default_provider());
    assert!(registration.playback().is_some());

    let catalog = registration.catalog();
    assert!(catalog.valid_series_id("xifan:src:7"));
    assert!(!catalog.valid_series_id("xifan:src"));
    assert!(!catalog.valid_series_id("7"));
    assert_eq!(catalog.normalize_actor_id("xifan:actor"), None);

    let page = catalog.search("测试", None).await.unwrap();
    assert_eq!(page.route_id, ROUTE_ID);
    assert!(page.has_more);
    assert_eq!(page.next_cursor.as_deref(), Some("2"));
    assert_eq!(page.items.len(), 1);
    assert_eq!(page.items[0].provider_id, PROVIDER_ID);
    assert_eq!(page.items[0].series_id, "xifan:src:7");
    assert_eq!(page.items[0].title, "云上");
    assert_eq!(page.items[0].intro, "第一行 第二行");
    assert_eq!(page.items[0].episode_count, Some(2));
    assert_eq!(page.items[0].tags, Some(vec!["都市".into(), "悬疑".into()]));
    {
        let calls = seen.0.lock().unwrap();
        let first = calls.last().unwrap();
        assert_eq!(first["keyword"], "测试");
        assert_eq!(first["pageIndex"], "1");
        assert_eq!(first["version"], "2001001");
        assert_eq!(first["androidVersionCode"], "28");
    }

    let next = catalog.search("测试", Some("2")).await.unwrap();
    assert!(!next.has_more);
    assert_eq!(next.next_cursor, None);
    assert_eq!(next.items[0].series_id, "xifan:src:8");
    assert_eq!(
        catalog.search("测试", Some("1")).await.unwrap_err(),
        CatalogError::InvalidInput
    );
    assert_eq!(
        catalog.search("  ", None).await.unwrap_err(),
        CatalogError::InvalidInput
    );
    assert_eq!(
        catalog.search("失败", None).await.unwrap_err(),
        CatalogError::UpstreamStatus(503)
    );

    let detail = catalog.detail("xifan:src:7", None).await.unwrap();
    assert_eq!(detail.drama.series_id, "xifan:src:7");
    assert_eq!(detail.drama.title, "云端");
    let episodes = detail.drama.episodes.unwrap();
    assert_eq!(episodes.len(), 2);
    assert_eq!(episodes[0].index, 1);
    assert_eq!(episodes[0].video_id, "xifan:src:7:10");
    assert!(episodes[0].locked);
    assert_eq!(episodes[1].index, 2);
    assert_eq!(episodes[1].video_id, "xifan:src:7:20");
    assert!(!episodes[1].locked);
    assert_eq!(
        catalog.detail("xifan:src:8", None).await.unwrap_err(),
        CatalogError::InvalidData
    );
    assert_eq!(
        catalog
            .detail("xifan:src:7", Some("1003"))
            .await
            .unwrap_err(),
        CatalogError::UnsupportedContent
    );
    assert_eq!(
        catalog.detail("bad", None).await.unwrap_err(),
        CatalogError::InvalidInput
    );
    assert_eq!(
        catalog.suggestions("测试").await.unwrap_err(),
        CatalogError::UnsupportedSource
    );
    handle.abort();
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn playback_resolves_only_unlocked_episodes_and_keeps_media_policy_closed() {
    let (origin, _seen, handle) = serve().await;
    let registration = backend(&origin);
    let playback = registration.playback().unwrap();

    let unlocked = resolve(
        playback.clone(),
        PlaybackRequest::with_provider(PROVIDER_ID, "xifan:src:7", "xifan:src:7:20", "", "", "")
            .unwrap(),
    )
    .await
    .unwrap();
    assert_eq!(unlocked.route_id(), ROUTE_ID);
    assert_eq!(
        unlocked.representation().url(),
        "https://dj.youlishipin.com/duanju/video302?ep=20"
    );
    assert_eq!(unlocked.representation().quality(), "1280P");
    assert_eq!(unlocked.qualities(), &["1280P".to_string()]);

    let selected = resolve(
        playback.clone(),
        PlaybackRequest::with_provider(
            PROVIDER_ID,
            "xifan:src:7",
            "xifan:src:7:20",
            "",
            "1280P",
            "",
        )
        .unwrap(),
    )
    .await
    .unwrap();
    assert_eq!(selected.representation().quality(), "1280P");

    assert_eq!(
        resolve(
            playback.clone(),
            PlaybackRequest::with_provider(
                PROVIDER_ID,
                "xifan:src:7",
                "xifan:src:7:20",
                "",
                "720P",
                "",
            )
            .unwrap(),
        )
        .await
        .unwrap_err(),
        PlaybackError::QualityUnavailable
    );
    assert_eq!(
        resolve(
            playback.clone(),
            PlaybackRequest::with_provider(
                PROVIDER_ID,
                "xifan:src:7",
                "xifan:src:7:10",
                "",
                "",
                "",
            )
            .unwrap(),
        )
        .await
        .unwrap_err(),
        PlaybackError::AccessDenied
    );
    assert_eq!(
        resolve(
            playback.clone(),
            PlaybackRequest::with_provider(
                PROVIDER_ID,
                "xifan:src:7",
                "xifan:src:7:99",
                "",
                "",
                "",
            )
            .unwrap(),
        )
        .await
        .unwrap_err(),
        PlaybackError::IdentityMismatch
    );
    assert_eq!(
        resolve(
            playback.clone(),
            PlaybackRequest::with_provider(
                PROVIDER_ID,
                "xifan:src:8",
                "xifan:src:8:1",
                "",
                "",
                "",
            )
            .unwrap(),
        )
        .await
        .unwrap_err(),
        PlaybackError::IdentityMismatch
    );
    assert_eq!(
        resolve(
            playback.clone(),
            PlaybackRequest::with_provider(
                PROVIDER_ID,
                "xifan:src:7",
                "xifan:src:7:20",
                "1003",
                "",
                "",
            )
            .unwrap(),
        )
        .await
        .unwrap_err(),
        PlaybackError::UnsupportedContent
    );
    assert_eq!(
        resolve(
            playback,
            PlaybackRequest::with_provider(
                PROVIDER_ID,
                "xifan:src:7",
                "xifan:src:7:20",
                "",
                "",
                "software",
            )
            .unwrap(),
        )
        .await
        .unwrap()
        .route_id(),
        ROUTE_ID
    );

    let production = XifanBackend::new(XifanClient::new().unwrap());
    match production.media_policy() {
        MediaNetworkPolicy::Allowlisted {
            domains,
            allow_loopback,
        } => {
            assert!(!allow_loopback);
            assert!(domains.iter().any(|domain| domain == "dj.youlishipin.com"));
            assert!(
                domains
                    .iter()
                    .any(|domain| domain == "*.heytapdownload.com")
            );
        }
        _ => panic!("Xifan media must stay on an allowlisted policy"),
    }
    handle.abort();
}
