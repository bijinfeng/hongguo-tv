//! Offline loopback coverage for the built-in Hema package.

use axum::body::Bytes;
use axum::{
    Json, Router,
    extract::{Path, State},
    http::{HeaderMap, StatusCode},
    response::{Html, IntoResponse, Response},
    routing::{get, post},
};
use futures_util::StreamExt;
use hongguo_provider_hema::{
    HemaBackend, HemaClient, PROVIDER_ID, ROUTE_ID, descriptor, registration_with_client,
};
use hongguo_provider_runtime::catalog::CatalogError;
use hongguo_provider_runtime::playback::{
    MediaNetworkPolicy, PlaybackBackend, PlaybackCandidate, PlaybackError, PlaybackRequest,
};
use serde_json::{Value, json};
use std::sync::{Arc, Mutex};

#[derive(Clone)]
struct Seen(Arc<Mutex<SeenData>>);

#[derive(Default)]
struct SeenData {
    searches: Vec<Recorded>,
    details: Vec<Recorded>,
}

struct Recorded {
    headers: HeaderMap,
    body: String,
}

async fn search(State(seen): State<Seen>, headers: HeaderMap, body: Bytes) -> Response {
    let body_text = String::from_utf8_lossy(&body).to_string();
    let parsed: Value = match serde_json::from_slice(&body) {
        Ok(value) => value,
        Err(_) => return (StatusCode::BAD_REQUEST, "json").into_response(),
    };
    seen.0.lock().unwrap().searches.push(Recorded {
        headers,
        body: body_text,
    });
    if parsed["keyword"].as_str() == Some("失败") {
        return Json(json!({"retCode": 1, "data": null})).into_response();
    }
    let page = parsed["index"].as_u64().unwrap_or(0);
    let (book_id, title, is_more) = match page {
        1 => ("9001", "河马<tag>剧场</tag>", 1),
        2 => ("9002", "第二页", 0),
        _ => return (StatusCode::BAD_REQUEST, "page").into_response(),
    };
    Json(json!({
        "retCode": 0,
        "data": {
            "isMore": is_more,
            "totalSize": 2,
            "bookList": [{
                "bookId": book_id,
                "bookName": title,
                "coverWap": "https://seoali.zqkanshu.com/cover.jpg",
                "introduction": "简介\n更多",
                "totalChapterNum": "2",
                "statusDesc": "完本",
                "bookTypeThree": [{"id": 1, "name": "都市"}, {"id": 2, "name": "都市"}]
            }]
        }
    }))
    .into_response()
}

async fn detail(
    State(seen): State<Seen>,
    Path(book_id): Path<String>,
    headers: HeaderMap,
) -> Response {
    seen.0.lock().unwrap().details.push(Recorded {
        headers,
        body: book_id.clone(),
    });
    if book_id == "404" {
        return (StatusCode::NOT_FOUND, "missing").into_response();
    }
    let payload = if book_id == "9002" {
        json!({
            "props": {"pageProps": {
                "bookInfoVo": {"bookId": "9999", "bookName": "错配"},
                "chapterList": [{"chapterId": "1", "chapterIndex": 1, "isCharge": "0"}]
            }}
        })
    } else {
        json!({
            "props": {"pageProps": {
                "bookInfoVo": {
                    "bookId": "9001",
                    "bookName": "河马<tag>剧场</tag>",
                    "coverWap": "https://seoali.zqkanshu.com/cover.jpg",
                    "introduction": "简介",
                    "totalChapterNum": "2",
                    "statusDesc": "完本",
                    "bookTypeThree": [{"id": 1, "name": "都市"}]
                },
                "chapterList": [
                    {"chapterId": "200", "chapterIndex": 2, "chapterName": "第二集",
                     "bookId": "9001", "isCharge": "1",
                     "chapterVideoVo": {"mp4": "https://dzzt-video.cbread.cn/locked.mp4"}},
                    {"chapterId": "100", "chapterIndex": 1, "chapterName": "第一集",
                     "bookId": "9001", "isCharge": "0",
                     "chapterVideoVo": {"mp4720p": "https://dzzt-video.cbread.cn/free.mp4"}}
                ]
            }}
        })
    };
    Html(format!(
        "<html><head><script src=\"/bundle.js\"></script><script id=\"__NEXT_DATA__\" type=\"application/json\">{}</script></head><body></body></html>",
        payload
    ))
    .into_response()
}

async fn serve() -> (String, Seen, tokio::task::JoinHandle<()>) {
    let seen = Seen(Arc::new(Mutex::new(SeenData::default())));
    let app = Router::new()
        .route("/seo/video/6007", post(search))
        .route("/drama/{book_id}", get(detail))
        .with_state(seen.clone());
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = listener.local_addr().unwrap();
    let handle = tokio::spawn(async move {
        let _ = axum::serve(listener, app).await;
    });
    (format!("http://{address}"), seen, handle)
}

fn registration(origin: &str) -> hongguo_provider_runtime::registration::ProviderRegistration {
    registration_with_client(HemaClient::for_loopback_tests(origin).unwrap())
}

async fn resolve(
    backend: Arc<dyn PlaybackBackend>,
    request: PlaybackRequest,
) -> Result<PlaybackCandidate, PlaybackError> {
    backend.resolve(&request).next().await.unwrap()
}

fn header<'a>(headers: &'a HeaderMap, name: &str) -> &'a str {
    headers
        .get(name)
        .and_then(|value| value.to_str().ok())
        .unwrap_or("")
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn descriptor_and_catalog_contract_send_required_headers_and_parse_next_data() {
    let (origin, seen, handle) = serve().await;
    let registration = registration(&origin);
    let descriptor = descriptor();
    assert_eq!(registration.descriptor(), &descriptor);
    assert_eq!(descriptor.provider_id, PROVIDER_ID);
    assert_eq!(descriptor.display_name, "河马");
    assert_eq!(descriptor.routes[0].route_id, ROUTE_ID);
    assert!(descriptor.capabilities.search);
    assert!(!descriptor.capabilities.browse);
    assert!(!registration.is_default_provider());
    assert!(registration.playback().is_some());

    let catalog = registration.catalog();
    assert!(catalog.valid_series_id("hema:9001"));
    assert!(!catalog.valid_series_id("hema:"));
    assert!(!catalog.valid_series_id("9001"));
    assert_eq!(catalog.normalize_actor_id("hema:actor"), None);

    let page = catalog.search("测试", None).await.unwrap();
    assert_eq!(page.route_id, ROUTE_ID);
    assert!(page.has_more);
    assert_eq!(page.next_cursor.as_deref(), Some("2"));
    assert_eq!(page.items.len(), 1);
    assert_eq!(page.items[0].provider_id, PROVIDER_ID);
    assert_eq!(page.items[0].series_id, "hema:9001");
    assert_eq!(page.items[0].title, "河马剧场");
    assert_eq!(page.items[0].intro, "简介 更多");
    assert_eq!(page.items[0].episode_count, Some(2));
    assert_eq!(page.items[0].tags, Some(vec!["都市".into()]));
    {
        let calls = seen.0.lock().unwrap();
        let recorded = calls.searches.last().unwrap();
        assert_eq!(header(&recorded.headers, "user-agent"), "Mozilla/5.0");
        assert_eq!(header(&recorded.headers, "accept"), "application/json");
        assert_eq!(
            header(&recorded.headers, "content-type"),
            "application/json"
        );
        assert_eq!(header(&recorded.headers, "pname"), "www.kuaikaw.cn");
        assert_eq!(
            header(&recorded.headers, "origin"),
            "https://www.kuaikaw.cn"
        );
        assert_eq!(
            header(&recorded.headers, "referer"),
            "https://www.kuaikaw.cn/"
        );
        let body: Value = serde_json::from_str(&recorded.body).unwrap();
        assert_eq!(
            body,
            json!({"sourceType": 1, "keyword": "测试", "index": 1})
        );
    }

    let next = catalog.search("测试", Some("2")).await.unwrap();
    assert!(!next.has_more);
    assert_eq!(next.next_cursor, None);
    assert_eq!(next.items[0].series_id, "hema:9002");
    assert_eq!(
        catalog.search("测试", Some("1")).await.unwrap_err(),
        CatalogError::InvalidInput
    );
    assert_eq!(
        catalog.search("失败", None).await.unwrap_err(),
        CatalogError::InvalidData
    );

    let detail = catalog.detail("hema:9001", Some("1004")).await.unwrap();
    assert_eq!(detail.drama.series_id, "hema:9001");
    assert_eq!(detail.drama.title, "河马剧场");
    let episodes = detail.drama.episodes.unwrap();
    assert_eq!(episodes.len(), 2);
    assert_eq!(episodes[0].index, 1);
    assert_eq!(episodes[0].video_id, "hema:9001:100");
    assert!(!episodes[0].locked);
    assert_eq!(episodes[1].index, 2);
    assert_eq!(episodes[1].video_id, "hema:9001:200");
    assert!(episodes[1].locked);
    {
        let calls = seen.0.lock().unwrap();
        let recorded = calls.details.last().unwrap();
        assert_eq!(recorded.body, "9001");
        assert_eq!(header(&recorded.headers, "user-agent"), "Mozilla/5.0");
        assert_eq!(header(&recorded.headers, "accept"), "text/html");
        assert_eq!(header(&recorded.headers, "pname"), "www.kuaikaw.cn");
        assert_eq!(
            header(&recorded.headers, "origin"),
            "https://www.kuaikaw.cn"
        );
        assert_eq!(
            header(&recorded.headers, "referer"),
            "https://www.kuaikaw.cn/"
        );
    }
    assert_eq!(
        catalog.detail("hema:9002", None).await.unwrap_err(),
        CatalogError::InvalidData
    );
    assert_eq!(
        catalog.detail("hema:404", None).await.unwrap_err(),
        CatalogError::UpstreamStatus(404)
    );
    assert_eq!(
        catalog.detail("hema:9001", Some("1003")).await.unwrap_err(),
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
async fn playback_resolves_only_free_chapters_and_keeps_media_policy_closed() {
    let (origin, _seen, handle) = serve().await;
    let registration = registration(&origin);
    let playback = registration.playback().unwrap();

    let free = resolve(
        playback.clone(),
        PlaybackRequest::with_provider(PROVIDER_ID, "hema:9001", "hema:9001:100", "", "", "")
            .unwrap(),
    )
    .await
    .unwrap();
    assert_eq!(free.route_id(), ROUTE_ID);
    assert_eq!(
        free.representation().url(),
        "https://dzzt-video.cbread.cn/free.mp4"
    );
    assert_eq!(free.representation().quality(), "720P");
    assert_eq!(free.qualities(), &["720P".to_string()]);

    assert_eq!(
        resolve(
            playback.clone(),
            PlaybackRequest::with_provider(
                PROVIDER_ID,
                "hema:9001",
                "hema:9001:100",
                "",
                "1080P",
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
            PlaybackRequest::with_provider(PROVIDER_ID, "hema:9001", "hema:9001:200", "", "", "")
                .unwrap(),
        )
        .await
        .unwrap_err(),
        PlaybackError::AccessDenied
    );
    assert_eq!(
        resolve(
            playback.clone(),
            PlaybackRequest::with_provider(PROVIDER_ID, "hema:9001", "hema:9001:999", "", "", "")
                .unwrap(),
        )
        .await
        .unwrap_err(),
        PlaybackError::IdentityMismatch
    );
    assert_eq!(
        resolve(
            playback.clone(),
            PlaybackRequest::with_provider(PROVIDER_ID, "hema:9002", "hema:9002:1", "", "", "")
                .unwrap(),
        )
        .await
        .unwrap_err(),
        PlaybackError::IdentityMismatch
    );
    assert_eq!(
        resolve(
            playback.clone(),
            PlaybackRequest::with_provider(PROVIDER_ID, "hema:404", "hema:404:1", "", "", "")
                .unwrap(),
        )
        .await
        .unwrap_err(),
        PlaybackError::Transport
    );
    assert_eq!(
        resolve(
            playback,
            PlaybackRequest::with_provider(
                PROVIDER_ID,
                "hema:9001",
                "hema:9001:100",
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

    let production = HemaBackend::new(HemaClient::new().unwrap());
    match production.media_policy() {
        MediaNetworkPolicy::Allowlisted {
            domains,
            allow_loopback,
        } => {
            assert!(!allow_loopback);
            assert!(domains.iter().any(|domain| domain == "cbread.cn"));
            assert!(domains.iter().any(|domain| domain == "*.cbread.cn"));
        }
        _ => panic!("Hema media must stay on an allowlisted policy"),
    }
    handle.abort();
}
