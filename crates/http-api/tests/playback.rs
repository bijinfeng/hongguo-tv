//! Prepared resources, real Range bytes and disconnect ownership; no external media.
use axum::{
    Router,
    body::{Body, to_bytes},
    extract::{Json, Request, State},
    http::{StatusCode, header},
    response::Response,
    routing::{get, post},
};
use futures_util::stream;
use hongguo_core::{
    playback::MediaKind,
    providers::{
        PROVIDER_PROTOCOL_VERSION, ProviderCapabilities, ProviderDescriptor, ProviderRouteKind,
        ProviderTrust, RouteDescriptor,
        plugin::{
            DeclarativeDetail, DeclarativeMapping, DeclarativeOperations, DeclarativePlayback,
            DeclarativePlaybackMapping, HttpMethod, HttpTemplate, PluginFormat, PluginIdentity,
            PluginManifest, PluginPermissions, PluginProvider, PluginRoute,
        },
    },
};
use hongguo_http_api::{DevPolicy, router_with_playback, router_with_provider_service};
use hongguo_media::MediaStore;
use hongguo_playback_host::PlaybackService;
use hongguo_provider_hongguo::{CatalogClient, HongguoPlaybackBackend, PlaybackClient};
use hongguo_provider_host::ProviderService;
use hongguo_provider_plugin::{LoadedPlugin, PluginBackend, PluginManifestExt};
use hongguo_provider_runtime::{
    catalog::CatalogBackend,
    playback::{
        MediaNetworkPolicy, MediaRepresentation, PlaybackBackend, PlaybackCandidate,
        PlaybackCandidateStream, PlaybackRequest,
    },
    registration::ProviderRegistration,
};
use serde_json::{Value, json};
use std::{
    collections::BTreeMap,
    path::PathBuf,
    sync::{
        Arc, Mutex,
        atomic::{AtomicUsize, Ordering},
    },
    time::Duration,
};
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::{TcpListener, TcpStream},
    sync::Notify,
    time::timeout,
};
use tower::ServiceExt;

#[derive(Clone, Copy)]
enum SourceMode {
    Ready,
    SlowRead,
    SlowPrepare,
}
struct Fixture {
    app: Router,
    service: PlaybackService,
    dir: PathBuf,
    source: tokio::task::JoinHandle<()>,
    count: Arc<AtomicUsize>,
    started: Arc<Notify>,
    stopped: Arc<Notify>,
}
impl Drop for Fixture {
    fn drop(&mut self) {
        self.service.close();
        self.source.abort();
        let _ = std::fs::remove_dir_all(&self.dir);
    }
}
fn media_bytes() -> Vec<u8> {
    let v: Value = serde_json::from_str(include_str!(
        "../../../contracts/fixtures/playback/media.json"
    ))
    .unwrap();
    v["hex"]
        .as_str()
        .unwrap()
        .as_bytes()
        .chunks_exact(2)
        .map(|p| u8::from_str_radix(std::str::from_utf8(p).unwrap(), 16).unwrap())
        .collect()
}
impl Fixture {
    async fn new(mode: SourceMode) -> Self {
        static NEXT: AtomicUsize = AtomicUsize::new(0);
        let dir = std::env::temp_dir().join(format!(
            "hongguo-play-api-{}-{}",
            std::process::id(),
            NEXT.fetch_add(1, Ordering::SeqCst)
        ));
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let origin = format!("http://{}/", listener.local_addr().unwrap());
        let count = Arc::new(AtomicUsize::new(0));
        let started = Arc::new(Notify::new());
        let stopped = Arc::new(Notify::new());
        let (c, s, d) = (count.clone(), started.clone(), stopped.clone());
        let source = tokio::spawn(async move {
            let mut tasks = tokio::task::JoinSet::new();
            loop {
                tokio::select! {
                    socket=listener.accept()=>{let(mut socket,_)=socket.unwrap();let(c,s,d)=(c.clone(),s.clone(),d.clone());tasks.spawn(async move{
                        let mut head=Vec::new();let mut b=[0];while !head.ends_with(b"\r\n\r\n")&&head.len()<32768{if socket.read(&mut b).await.unwrap_or(0)==0{return}head.push(b[0]);}
                        let head=String::from_utf8(head).unwrap();let lower=head.to_ascii_lowercase();let path=head.split_whitespace().nth(1).unwrap();
                        let len=lower.lines().find_map(|l|l.strip_prefix("content-length: ")?.parse::<usize>().ok()).unwrap_or(0);let mut body=vec![0;len];let _=socket.read_exact(&mut body).await;c.fetch_add(1,Ordering::SeqCst);
                        if matches!(mode,SourceMode::SlowPrepare)&& !path.starts_with("/service/") {
                    s.notify_one();let _=socket.read(&mut b).await;d.notify_one();return;
                }
                let(media,body)=if path.starts_with("/service/"){(false,br#"{"device_id_str":"111","install_id_str":"222"}"#.to_vec())}else if path.starts_with("/media") {(true,media_bytes())}else{let vid=path.split('?').nth(1).unwrap().split('&').find_map(|q|q.strip_prefix("video_id=")).unwrap();(false,serde_json::to_vec(&json!({"data":{"video_model":{"vid":vid,"video_list":[{"codec_type":"hevc","vheight":720,"main_url":"https://media.example.invalid/media?signed=secret"}]}}})).unwrap())};
                        let range=lower.lines().find_map(|l|l.strip_prefix("range: bytes="));
                        let(start,end)=range.and_then(|r|r.split_once('-')).map(|(s,e)|(s.parse::<usize>().unwrap(),e.parse::<usize>().unwrap().min(body.len()-1))).unwrap_or((0,body.len()-1));
                        if media&&matches!(mode,SourceMode::SlowRead)&&lower.contains("if-range:") {s.notify_one();let _=socket.read(&mut b).await;d.notify_one();return;}
                        let partial=media&&range.is_some();let bytes=if partial{&body[start..=end]}else{&body};
                        let range=if partial{format!("Content-Range: bytes {start}-{end}/{}\r\nETag: \"v1\"\r\n",body.len())}else{String::new()};
                        let header=format!("HTTP/1.1 {} Test\r\nContent-Length: {}\r\nConnection: close\r\n{range}\r\n",if partial{206}else{200},bytes.len());let _=socket.write_all(header.as_bytes()).await;let _=socket.write_all(bytes).await;
                    });}
                    _=tasks.join_next(),if !tasks.is_empty()=>{}
                }
            }
        });
        let service = PlaybackService::with_backend(
            Arc::new(HongguoPlaybackBackend::new(
                PlaybackClient::for_loopback_tests(&origin).unwrap(),
            )),
            MediaStore::for_loopback_tests(&dir, &origin).unwrap(),
        );
        let app = router_with_playback(
            DevPolicy::new(8080, Some("http://127.0.0.1:8790".parse().unwrap())),
            CatalogClient::new().unwrap(),
            None,
            Some(service.clone()),
        );
        Self {
            app,
            service,
            dir,
            source,
            count,
            started,
            stopped,
        }
    }
    async fn call(
        &self,
        method: &str,
        path: &str,
        headers: &[(&str, &str)],
        body: &str,
    ) -> Response {
        let mut req = Request::builder()
            .method(method)
            .uri(path)
            .header("host", "127.0.0.1:8080");
        for (k, v) in headers {
            req = req.header(*k, *v);
        }
        self.app
            .clone()
            .oneshot(req.body(Body::from(body.to_string())).unwrap())
            .await
            .unwrap()
    }
    async fn resolve(&self) -> String {
        let response = self
            .call(
                "GET",
                "/api/v1/play/info?series_id=11&vid=22&mode=range",
                &[],
                "",
            )
            .await;
        assert_eq!(response.status(), StatusCode::OK);
        assert_eq!(response.headers()["cache-control"], "no-store");
        let value = json_body(response).await;
        assert_eq!(value["data"]["vid"], "22");
        assert_eq!(value["data"]["quality"], "720P");
        assert_eq!(
            value["data"]["content_length_bytes"],
            media_bytes().len() as u64
        );
        assert!(!value.to_string().contains("secret"));
        value["data"]["path"].as_str().unwrap().into()
    }
}
async fn json_body(response: Response) -> Value {
    serde_json::from_slice(&to_bytes(response.into_body(), 32768).await.unwrap()).unwrap()
}

#[derive(Clone)]
struct FixtureMedia(Arc<Vec<u8>>);

async fn serve_fixture_media(State(media): State<FixtureMedia>) -> Response {
    Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, "video/mp4")
        .header(header::CONTENT_LENGTH, media.0.len().to_string())
        .body(Body::from((*media.0).clone()))
        .unwrap()
}

async fn serve_declarative_playback() -> Response {
    Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, "application/json")
        .body(Body::from(
            json!({
                "data": {
                    "series_id": "s-1",
                    "video_id": "v-1",
                    "videos": [{
                        "url": "https://media.example.invalid/media?signed=secret",
                        "kind": "mp4",
                        "quality": "720P",
                        "codec": "hevc"
                    }]
                }
            })
            .to_string(),
        ))
        .unwrap()
}

async fn serve_hls_master() -> Response {
    Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, "application/vnd.apple.mpegurl")
        .body(Body::from(
            "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=900000\n/media.m3u8\n",
        ))
        .unwrap()
}

async fn serve_hls_media() -> Response {
    Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, "application/vnd.apple.mpegurl")
        .body(Body::from(
            "#EXTM3U\n#EXTINF:4,\n/segment.ts\n#EXT-X-ENDLIST\n",
        ))
        .unwrap()
}

async fn serve_hls_segment() -> Response {
    Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, "video/mp2t")
        .body(Body::from("0123456789"))
        .unwrap()
}

#[derive(Clone)]
struct HlsPlayback;

impl PlaybackBackend for HlsPlayback {
    fn resolve<'a>(&'a self, request: &'a PlaybackRequest) -> PlaybackCandidateStream<'a> {
        let candidate = PlaybackCandidate::new(
            request.provider_id().into(),
            request.series_id().into(),
            request.vid().into(),
            "fixture.hls".into(),
            MediaKind::Hls,
            MediaRepresentation::new(
                "https://media.example.invalid/master.m3u8?signed=secret".into(),
                None,
                "hevc".into(),
                720,
            ),
            vec!["720P".into()],
        );
        Box::pin(stream::once(async move { Ok(candidate) }))
    }

    fn media_policy(&self) -> MediaNetworkPolicy {
        MediaNetworkPolicy::allowlisted(["media.example.invalid"], true)
    }
}

#[tokio::test]
async fn hls_playlist_children_and_range_bytes_flow_through_http_without_exposing_upstream() {
    static NEXT: AtomicUsize = AtomicUsize::new(0);
    let dir = std::env::temp_dir().join(format!(
        "hongguo-hls-http-{}-{}",
        std::process::id(),
        NEXT.fetch_add(1, Ordering::SeqCst)
    ));
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let origin = format!("http://{}/", listener.local_addr().unwrap());
    let source = tokio::spawn(async move {
        let upstream = Router::new()
            .route("/master.m3u8", get(serve_hls_master))
            .route("/media.m3u8", get(serve_hls_media))
            .route("/segment.ts", get(serve_hls_segment));
        axum::serve(listener, upstream).await.unwrap();
    });
    let service = PlaybackService::with_backend(
        Arc::new(HlsPlayback),
        MediaStore::for_loopback_tests(&dir, &origin).unwrap(),
    );
    let app = router_with_playback(
        DevPolicy::new(8080, None),
        CatalogClient::new().unwrap(),
        None,
        Some(service.clone()),
    );
    let call = |method: &'static str, path: String, range: Option<&'static str>| {
        let app = app.clone();
        async move {
            let mut request = Request::builder()
                .method(method)
                .uri(path)
                .header("host", "127.0.0.1:8080");
            if let Some(range) = range {
                request = request.header("range", range);
            }
            app.oneshot(request.body(Body::empty()).unwrap())
                .await
                .unwrap()
        }
    };

    let response = call(
        "GET",
        "/api/v1/play/info?series_id=s-1&vid=v-1&mode=range".into(),
        None,
    )
    .await;
    assert_eq!(response.status(), StatusCode::OK);
    let value = json_body(response).await;
    assert_eq!(value["data"]["video_codec"], "hevc");
    assert!(value["data"].get("content_length_bytes").is_none());
    assert!(!value.to_string().contains("secret"));
    let root_path = value["data"]["path"].as_str().unwrap().to_owned();
    assert!(root_path.ends_with(".m3u8"));

    let response = call("GET", root_path.clone(), None).await;
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(
        response.headers()[header::CONTENT_TYPE],
        "application/vnd.apple.mpegurl"
    );
    let master =
        String::from_utf8(to_bytes(response.into_body(), 4096).await.unwrap().to_vec()).unwrap();
    assert!(!master.contains("media.example.invalid"));
    assert!(!master.contains("signed=secret"));
    let playlist_path = master
        .lines()
        .find(|line| line.starts_with("/minireel-proxy/media/"))
        .unwrap()
        .to_owned();
    assert!(playlist_path.ends_with(".m3u8"));

    let response = call("GET", playlist_path, None).await;
    assert_eq!(response.status(), StatusCode::OK);
    let playlist =
        String::from_utf8(to_bytes(response.into_body(), 4096).await.unwrap().to_vec()).unwrap();
    let segment_path = playlist
        .lines()
        .find(|line| line.starts_with("/minireel-proxy/media/"))
        .unwrap()
        .to_owned();
    assert!(segment_path.ends_with(".ts"));

    let response = call("GET", segment_path.clone(), Some("bytes=2-5")).await;
    assert_eq!(response.status(), StatusCode::PARTIAL_CONTENT);
    assert_eq!(response.headers()[header::CONTENT_TYPE], "video/mp2t");
    assert_eq!(response.headers()[header::CONTENT_LENGTH], "4");
    assert_eq!(response.headers()[header::CONTENT_RANGE], "bytes 2-5/10");
    assert_eq!(
        to_bytes(response.into_body(), 1024).await.unwrap(),
        b"2345".as_slice()
    );

    let response = call("HEAD", segment_path.clone(), None).await;
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(response.headers()[header::CONTENT_LENGTH], "10");
    assert!(
        to_bytes(response.into_body(), 1024)
            .await
            .unwrap()
            .is_empty()
    );

    let invalid = segment_path.replace("/hls/segment/", "/hls/unknown/");
    let response = call("GET", invalid, None).await;
    assert_eq!(response.status(), StatusCode::BAD_REQUEST);
    assert_eq!(json_body(response).await["code"], "INVALID_PLAYBACK_QUERY");

    let release = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/play/release")
                .header("host", "127.0.0.1:8080")
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(json!({ "path": root_path }).to_string()))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(release.status(), StatusCode::OK);
    let response = call("GET", segment_path, None).await;
    assert_eq!(response.status(), StatusCode::GONE);
    service.close();
    source.abort();
    let _ = source.await;
    let _ = std::fs::remove_dir_all(dir);
}

struct RegisteredCatalog;

impl CatalogBackend for RegisteredCatalog {}

struct RegisteredPlayback;

impl PlaybackBackend for RegisteredPlayback {
    fn resolve<'a>(&'a self, request: &'a PlaybackRequest) -> PlaybackCandidateStream<'a> {
        let candidate = PlaybackCandidate::new(
            request.provider_id().into(),
            request.series_id().into(),
            request.vid().into(),
            "partner.web".into(),
            MediaKind::Mp4,
            MediaRepresentation::new(
                "https://media.example.invalid/media?signed=secret".into(),
                None,
                "hevc".into(),
                720,
            ),
            vec!["720P".into()],
        );
        Box::pin(stream::iter([Ok(candidate)]))
    }

    fn media_policy(&self) -> MediaNetworkPolicy {
        MediaNetworkPolicy::allowlisted(["media.example.invalid"], true)
    }
}

fn registered_provider() -> ProviderDescriptor {
    ProviderDescriptor {
        provider_id: "partner".into(),
        display_name: "Partner".into(),
        protocol_version: PROVIDER_PROTOCOL_VERSION,
        enabled: true,
        trust: ProviderTrust::Verified,
        publisher: "Synthetic".into(),
        version: "1".into(),
        capabilities: ProviderCapabilities {
            detail: true,
            episodes: true,
            playback_resolve: true,
            ..Default::default()
        },
        routes: vec![RouteDescriptor {
            route_id: "partner.web".into(),
            kind: ProviderRouteKind::Web,
            priority: 0,
            enabled: true,
        }],
    }
}

#[tokio::test]
async fn registered_provider_mp4_and_range_flow_through_http_without_exposing_upstream() {
    static NEXT: AtomicUsize = AtomicUsize::new(0);
    let dir = std::env::temp_dir().join(format!(
        "hongguo-registered-provider-{}-{}",
        std::process::id(),
        NEXT.fetch_add(1, Ordering::SeqCst)
    ));
    let bytes = media_bytes();
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let origin = format!("http://{}/", listener.local_addr().unwrap());
    let source = tokio::spawn(async move {
        let media = Router::new()
            .route("/media", get(serve_fixture_media))
            .with_state(FixtureMedia(Arc::new(bytes)));
        axum::serve(listener, media).await.unwrap();
    });
    let providers = ProviderService::with_registrations(vec![
        ProviderRegistration::new(
            registered_provider(),
            Arc::new(RegisteredCatalog) as Arc<dyn CatalogBackend>,
        )
        .with_playback(Arc::new(RegisteredPlayback)),
    ])
    .unwrap();
    let service = PlaybackService::new(
        providers.clone(),
        MediaStore::for_loopback_tests(&dir, &origin).unwrap(),
    );
    let app = router_with_provider_service(
        DevPolicy::new(8080, None),
        CatalogClient::new().unwrap(),
        providers,
        None,
        Some(service.clone()),
        None,
        None,
    );
    let call = |method: &str, path: String, range: Option<&str>| {
        let mut request = Request::builder()
            .method(method)
            .uri(path)
            .header("host", "127.0.0.1:8080");
        if let Some(range) = range {
            request = request.header("range", range);
        }
        app.clone().oneshot(request.body(Body::empty()).unwrap())
    };

    let response = call(
        "GET",
        "/api/v1/play/info?provider_id=partner&series_id=s-1&vid=v-1&mode=range".into(),
        None,
    )
    .await
    .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    let value = json_body(response).await;
    assert_eq!(value["data"]["provider_id"], "partner");
    assert_eq!(value["data"]["vid"], "v-1");
    assert_eq!(value["data"]["quality"], "720P");
    assert!(!value.to_string().contains("secret"));
    let path = value["data"]["path"].as_str().unwrap().to_owned();
    assert!(path.starts_with("/minireel-proxy/media/"));

    let response = call("GET", path.clone(), Some("bytes=7-31")).await.unwrap();
    assert_eq!(response.status(), StatusCode::PARTIAL_CONTENT);
    assert_eq!(response.headers()["content-type"], "video/mp4");
    assert_eq!(
        to_bytes(response.into_body(), 1024).await.unwrap(),
        media_bytes()[7..=31]
    );

    let response = call(
        "GET",
        "/api/v1/play/info?provider_id=other&series_id=s-1&vid=v-1".into(),
        None,
    )
    .await
    .unwrap();
    assert_eq!(response.status(), StatusCode::BAD_GATEWAY);
    assert_eq!(json_body(response).await["code"], "UNSUPPORTED_PROVIDER");

    service.close();
    source.abort();
    let _ = source.await;
    let _ = std::fs::remove_dir_all(dir);
}

#[tokio::test]
async fn declarative_plugin_mp4_and_range_flow_through_http_without_exposing_upstream() {
    static NEXT: AtomicUsize = AtomicUsize::new(0);
    let dir = std::env::temp_dir().join(format!(
        "hongguo-declarative-plugin-{}-{}",
        std::process::id(),
        NEXT.fetch_add(1, Ordering::SeqCst)
    ));
    let bytes = media_bytes();
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let origin = format!("http://{}/", listener.local_addr().unwrap());
    let source = tokio::spawn(async move {
        let media = Router::new()
            .route("/media", get(serve_fixture_media))
            .route("/play", get(serve_declarative_playback))
            .with_state(FixtureMedia(Arc::new(bytes)));
        axum::serve(listener, media).await.unwrap();
    });
    let manifest = PluginManifest {
        manifest_version: 2,
        provider: PluginProvider {
            provider_id: "xifan".into(),
            display_name: "Xifan".into(),
            capabilities: ProviderCapabilities {
                detail: true,
                episodes: true,
                playback_resolve: true,
                ..Default::default()
            },
        },
        plugin: PluginIdentity {
            version: "1".into(),
            publisher: "Fixture".into(),
            public_key: "fixture".into(),
            host_protocol_min: 1,
            host_protocol_max: 1,
        },
        permissions: PluginPermissions {
            network_domains: vec!["media.example.invalid".into(), "127.0.0.1".into()],
        },
        routes: vec![PluginRoute::Declarative {
            route_id: "xifan.declarative".into(),
            priority: 0,
            operations: Box::new(DeclarativeOperations {
                search: None,
                detail: Some(DeclarativeDetail {
                    request: HttpTemplate {
                        method: HttpMethod::Get,
                        url: "https://media.example.invalid/detail?id={series_id}".into(),
                        headers: BTreeMap::new(),
                        body: None,
                    },
                    response: DeclarativeMapping {
                        format: PluginFormat::Json,
                        items: "/data".into(),
                        series_id: "/series_id".into(),
                        title: "/title".into(),
                        cover: None,
                        intro: None,
                        episode_count: None,
                        content_type: None,
                    },
                    episodes: None,
                }),
                playback: Some(DeclarativePlayback {
                    request: HttpTemplate {
                        method: HttpMethod::Get,
                        url: format!(
                            "{origin}play?series={{series_id}}&video={{video_id}}&provider={{provider_id}}"
                        ),
                        headers: BTreeMap::new(),
                        body: None,
                    },
                    response: DeclarativePlaybackMapping {
                        format: PluginFormat::Json,
                        items: "/data/videos".into(),
                        series_id: "/data/series_id".into(),
                        video_id: "/data/video_id".into(),
                        url: "/url".into(),
                        media_kind: Some("/kind".into()),
                        quality: Some("/quality".into()),
                        codec: Some("/codec".into()),
                    },
                }),
            }),
        }],
    };
    let loaded = LoadedPlugin {
        manifest: manifest.clone(),
        fingerprint: "fixture".into(),
        trust: ProviderTrust::Unsigned,
        enabled: true,
        approved_permissions: Some("fixture".into()),
    };
    let plugin = Arc::new(PluginBackend::build(&loaded, true).unwrap());
    let catalog: Arc<dyn CatalogBackend> = plugin.clone();
    let playback: Arc<dyn PlaybackBackend> = plugin;
    let providers = ProviderService::with_registrations(vec![
        ProviderRegistration::new(manifest.descriptor(true, ProviderTrust::Unsigned), catalog)
            .with_playback(playback),
    ])
    .unwrap();
    let service = PlaybackService::new(
        providers.clone(),
        MediaStore::for_loopback_tests(&dir, &origin).unwrap(),
    );
    let app = router_with_provider_service(
        DevPolicy::new(8080, None),
        CatalogClient::new().unwrap(),
        providers,
        None,
        Some(service.clone()),
        None,
        None,
    );
    let request = |method: &str, path: String, range: Option<&str>| {
        let mut request = Request::builder()
            .method(method)
            .uri(path)
            .header("host", "127.0.0.1:8080");
        if let Some(range) = range {
            request = request.header("range", range);
        }
        app.clone().oneshot(request.body(Body::empty()).unwrap())
    };

    let response = request(
        "GET",
        "/api/v1/play/info?provider_id=xifan&series_id=s-1&vid=v-1&mode=range".into(),
        None,
    )
    .await
    .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    let value = json_body(response).await;
    assert_eq!(value["data"]["provider_id"], "xifan");
    assert_eq!(value["data"]["quality"], "720P");
    assert!(!value.to_string().contains("secret"));
    let path = value["data"]["path"].as_str().unwrap().to_owned();

    let response = request("GET", path, Some("bytes=11-42")).await.unwrap();
    assert_eq!(response.status(), StatusCode::PARTIAL_CONTENT);
    assert_eq!(
        to_bytes(response.into_body(), 1024).await.unwrap(),
        media_bytes()[11..=42]
    );

    service.close();
    source.abort();
    let _ = source.await;
    let _ = std::fs::remove_dir_all(dir);
}

#[tokio::test]
async fn remote_playback_plugin_fetches_episodes_and_proxies_media_over_http() {
    static NEXT: AtomicUsize = AtomicUsize::new(0);
    let dir = std::env::temp_dir().join(format!(
        "hongguo-remote-plugin-{}-{}",
        std::process::id(),
        NEXT.fetch_add(1, Ordering::SeqCst)
    ));
    let bytes = media_bytes();
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let origin = format!("http://{}/", listener.local_addr().unwrap());
    let captured = Arc::new(Mutex::new(Vec::<Value>::new()));
    let recorder = captured.clone();
    let upstream = Router::new()
        .route(
            "/v1/",
            post(move |Json(body): Json<Value>| {
                let recorder = recorder.clone();
                async move {
                    recorder.lock().unwrap().push(body.clone());
                    let reply = match body["operation"].as_str().unwrap_or("") {
                        "search" => json!({
                            "ok": true,
                            "data": {
                                "items": [{
                                    "provider_id": "xifan",
                                    "series_id": "s-42",
                                    "title": "远程短剧",
                                    "cover": "",
                                    "intro": ""
                                }],
                                "has_more": false,
                                "next_cursor": null
                            }
                        }),
                        "detail" => json!({
                            "ok": true,
                            "data": {
                                "provider_id": "xifan",
                                "series_id": "s-42",
                                "title": "远程短剧",
                                "cover": "",
                                "intro": ""
                            }
                        }),
                        "episodes" => json!({
                            "ok": true,
                            "data": {
                                "items": [{
                                    "index": 1,
                                    "provider_id": "xifan",
                                    "video_id": "v-1",
                                    "locked": false
                                }]
                            }
                        }),
                        "playback_resolve" => json!({
                            "ok": true,
                            "data": {
                                "provider_id": "xifan",
                                "series_id": "s-42",
                                "video_id": "v-1",
                                "candidates": [{
                                    "kind": "mp4",
                                    "url": "https://media.example.invalid/media?signed=secret",
                                    "quality": "720P",
                                    "codec": "hevc"
                                }]
                            }
                        }),
                        _ => json!({
                            "ok": false,
                            "error": {"code": "invalid_request", "retryable": false}
                        }),
                    };
                    Json(reply)
                }
            }),
        )
        .route("/media", get(serve_fixture_media))
        .with_state(FixtureMedia(Arc::new(bytes)));
    let source = tokio::spawn(async move {
        axum::serve(listener, upstream).await.unwrap();
    });
    let manifest = PluginManifest {
        manifest_version: 1,
        provider: PluginProvider {
            provider_id: "xifan".into(),
            display_name: "Xifan".into(),
            capabilities: ProviderCapabilities {
                search: true,
                detail: true,
                episodes: true,
                playback_resolve: true,
                ..Default::default()
            },
        },
        plugin: PluginIdentity {
            version: "1".into(),
            publisher: "Fixture".into(),
            public_key: "fixture".into(),
            host_protocol_min: 1,
            host_protocol_max: 1,
        },
        permissions: PluginPermissions {
            network_domains: vec!["127.0.0.1".into(), "media.example.invalid".into()],
        },
        routes: vec![PluginRoute::Remote {
            route_id: "xifan.remote".into(),
            priority: 0,
            base_url: format!("{origin}v1/"),
        }],
    };
    let loaded = LoadedPlugin {
        manifest: manifest.clone(),
        fingerprint: "fixture".into(),
        trust: ProviderTrust::Unsigned,
        enabled: true,
        approved_permissions: Some("fixture".into()),
    };
    let plugin = Arc::new(PluginBackend::build(&loaded, true).unwrap());
    let catalog: Arc<dyn CatalogBackend> = plugin.clone();
    let playback: Arc<dyn PlaybackBackend> = plugin;
    let providers = ProviderService::with_registrations(vec![
        ProviderRegistration::new(manifest.descriptor(true, ProviderTrust::Unsigned), catalog)
            .with_playback(playback),
    ])
    .unwrap();
    let service = PlaybackService::new(
        providers.clone(),
        MediaStore::for_loopback_tests(&dir, &origin).unwrap(),
    );
    let app = router_with_provider_service(
        DevPolicy::new(8080, None),
        CatalogClient::new().unwrap(),
        providers,
        None,
        Some(service.clone()),
        None,
        None,
    );
    let request = |method: &str, path: String, range: Option<&str>| {
        let mut builder = Request::builder()
            .method(method)
            .uri(path)
            .header("host", "127.0.0.1:8080");
        if let Some(range) = range {
            builder = builder.header("range", range);
        }
        app.clone().oneshot(builder.body(Body::empty()).unwrap())
    };

    let response = request(
        "GET",
        "/api/v1/search/aggregate?q=test&providers=xifan".into(),
        None,
    )
    .await
    .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    let value = json_body(response).await;
    assert_eq!(value["data"]["groups"][0]["state"], "ok");
    assert_eq!(value["data"]["groups"][0]["items"][0]["series_id"], "s-42");

    let response = request(
        "GET",
        "/api/v1/series/detail?provider_id=xifan&series_id=s-42".into(),
        None,
    )
    .await
    .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    let value = json_body(response).await;
    assert_eq!(value["data"]["episodes"][0]["video_id"], "v-1");

    let response = request(
        "GET",
        "/api/v1/play/info?provider_id=xifan&series_id=s-42&vid=v-1&mode=range".into(),
        None,
    )
    .await
    .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    let value = json_body(response).await;
    assert_eq!(value["data"]["provider_id"], "xifan");
    assert_eq!(value["data"]["quality"], "720P");
    assert!(!value.to_string().contains("secret"));
    let path = value["data"]["path"].as_str().unwrap().to_owned();
    let response = request("GET", path, Some("bytes=11-42")).await.unwrap();
    assert_eq!(response.status(), StatusCode::PARTIAL_CONTENT);
    assert_eq!(
        to_bytes(response.into_body(), 1024).await.unwrap(),
        media_bytes()[11..=42]
    );

    let requests = captured.lock().unwrap().clone();
    let operations: Vec<&str> = requests
        .iter()
        .filter_map(|value| value["operation"].as_str())
        .collect();
    assert_eq!(
        operations,
        vec!["search", "detail", "episodes", "playback_resolve"]
    );
    for request in &requests {
        assert_eq!(request["protocol_version"], 1);
        assert_eq!(request["provider_id"], "xifan");
        assert!(request.get("history").is_none());
        assert!(request.get("account").is_none());
    }
    assert_eq!(requests[0]["payload"]["query"], "test");
    assert_eq!(requests[1]["payload"]["series_id"], "s-42");
    assert_eq!(requests[2]["payload"]["series_id"], "s-42");
    assert_eq!(requests[3]["payload"]["video_id"], "v-1");

    service.close();
    source.abort();
    let _ = source.await;
    let _ = std::fs::remove_dir_all(dir);
}

#[tokio::test]
async fn get_and_head_share_exact_representation_headers_and_range_bytes() {
    let f = Fixture::new(SourceMode::Ready).await;
    let path = f.resolve().await;
    let bytes = media_bytes();
    let length = bytes.len();
    for (range, first, last, status) in [
        (None, 0, length - 1, 200),
        (Some("bytes=3-17"), 3, 17, 206),
        (Some("bytes=20-"), 20, length - 1, 206),
        (Some("bytes=-11"), length - 11, length - 1, 206),
        (Some("bytes=0-99999"), 0, length - 1, 206),
    ] {
        let headers = range.map(|r| vec![("range", r)]).unwrap_or_default();
        let get = f.call("GET", &path, &headers, "").await;
        let head = f.call("HEAD", &path, &headers, "").await;
        assert_eq!(get.status().as_u16(), status);
        assert_eq!(head.status(), get.status());
        for name in [
            "content-length",
            "content-type",
            "content-range",
            "accept-ranges",
            "cache-control",
        ] {
            assert_eq!(get.headers().get(name), head.headers().get(name));
        }
        assert_eq!(
            get.headers()["content-length"],
            (last - first + 1).to_string()
        );
        assert_eq!(get.headers()["content-type"], "video/mp4");
        assert_eq!(get.headers()["accept-ranges"], "bytes");
        assert_eq!(get.headers()["cache-control"], "no-store");
        if status == 206 {
            assert_eq!(
                get.headers()["content-range"],
                format!("bytes {first}-{last}/{length}")
            );
        }
        assert!(to_bytes(head.into_body(), 1024).await.unwrap().is_empty());
        assert_eq!(
            to_bytes(get.into_body(), 512 * 1024).await.unwrap(),
            bytes[first..=last]
        );
    }
}
#[tokio::test]
async fn malformed_ranges_and_expired_tokens_never_read_unrelated_resources() {
    let f = Fixture::new(SourceMode::Ready).await;
    let path = f.resolve().await;
    let before = f.count.load(Ordering::SeqCst);
    for range in [
        "",
        "bytes=1-0",
        "bytes=99999-",
        "bytes=-0",
        "bytes=1-2,4-5",
        "bytes=18446744073709551616-",
    ] {
        for method in ["GET", "HEAD"] {
            let response = f.call(method, &path, &[("range", range)], "").await;
            assert_eq!(response.status(), StatusCode::RANGE_NOT_SATISFIABLE);
            assert_eq!(
                response.headers()["content-range"],
                format!("bytes */{}", media_bytes().len())
            );
            assert!(
                to_bytes(response.into_body(), 1024)
                    .await
                    .unwrap()
                    .is_empty()
            );
        }
    }
    let response = f
        .call(
            "GET",
            &path,
            &[("range", "bytes=0-1"), ("range", "bytes=2-3")],
            "",
        )
        .await;
    assert_eq!(response.status(), StatusCode::RANGE_NOT_SATISFIABLE);
    for token in ["bad", &"0".repeat(64), "..%2Fhistory"] {
        let response = f
            .call("GET", &format!("/minireel-proxy/media/{token}"), &[], "")
            .await;
        assert_eq!(response.status(), StatusCode::GONE);
        assert_eq!(response.headers()["cache-control"], "no-store");
    }
    assert_eq!(f.count.load(Ordering::SeqCst), before);
    let payload = json!({"path":path}).to_string();
    for _ in 0..2 {
        let response = f
            .call(
                "POST",
                "/api/v1/play/release",
                &[("content-type", "application/json")],
                &payload,
            )
            .await;
        assert_eq!(response.status(), StatusCode::OK);
        assert_eq!(json_body(response).await["data"]["released"], true);
    }
    assert_eq!(
        f.call("GET", &path, &[], "").await.status(),
        StatusCode::GONE
    );
}
#[tokio::test]
async fn policy_capabilities_validation_and_contracts_match_actual_assembly() {
    let f = Fixture::new(SourceMode::Ready).await;
    for query in [
        "",
        "?series_id=11&vid=22&owner_id=secret",
        "?series_id=11&vid=22&mode=full",
        "?series_id=11&vid=22&quality=4K",
        "?series_id=11&vid=22&content_type=2",
        "?series_id=11&series_id=12&vid=22",
    ] {
        let response = f
            .call("GET", &format!("/api/v1/play/info{query}"), &[], "")
            .await;
        assert_eq!(response.status(), StatusCode::BAD_REQUEST);
        assert!(
            json_body(response).await["code"]
                .as_str()
                .unwrap()
                .starts_with("INVALID_PLAYBACK")
                || query.contains("content_type")
        );
    }
    assert_eq!(f.count.load(Ordering::SeqCst), 0);
    let status = json_body(f.call("GET", "/api/v1/status", &[], "").await).await;
    assert_eq!(status["data"]["capabilities"]["playback"], true);
    assert_eq!(status["data"]["capabilities"]["account"], false);
    let path = f.resolve().await;
    let before = f.count.load(Ordering::SeqCst);
    let denied = f
        .call("GET", &path, &[("origin", "https://evil.test")], "")
        .await;
    assert_eq!(denied.status(), StatusCode::FORBIDDEN);
    assert_eq!(denied.headers()["cache-control"], "no-store");
    assert_eq!(f.count.load(Ordering::SeqCst), before);
    let allowed = f
        .call("HEAD", &path, &[("origin", "http://127.0.0.1:8790")], "")
        .await;
    assert_eq!(
        allowed.headers()["access-control-allow-origin"],
        "http://127.0.0.1:8790"
    );
    assert_eq!(
        allowed.headers()["access-control-expose-headers"],
        "Content-Range, Accept-Ranges, Content-Length"
    );
    assert!(allowed.headers().get("set-cookie").is_none());
    for path in [
        "https://example.invalid/secret",
        "/minireel-proxy/media/../history",
    ] {
        assert_eq!(
            f.call(
                "POST",
                "/api/v1/play/release",
                &[("content-type", "application/json")],
                &json!({"path":path}).to_string()
            )
            .await
            .status(),
            StatusCode::BAD_REQUEST
        );
    }
    let doc = serde_json::to_value(hongguo_http_api::openapi()).unwrap();
    assert!(doc["paths"]["/api/v1/play/info"]["get"].is_object());
    assert!(doc["paths"]["/api/v1/play/cache"]["get"].is_object());
    assert!(doc["paths"]["/api/v1/play/cache/clear"]["post"].is_object());
    assert!(doc["paths"]["/api/v1/play/release"]["post"].is_object());
    assert!(doc["paths"]["/minireel-proxy/media/{token}"]["head"].is_object());
    assert!(doc["components"]["schemas"]["PlayInfo"]["properties"]["quality"].is_object());
    assert!(
        doc["components"]["schemas"]["PlayInfo"]["properties"]["content_length_bytes"].is_object()
    );
    assert!(doc["components"]["schemas"]["PlaybackCacheResponse"].is_object());
    assert!(doc["components"]["schemas"]["PlaybackCacheClearRequest"].is_object());
}

#[tokio::test]
async fn cache_maintenance_is_truthful_strict_and_isolated_from_media_secrets() {
    let f = Fixture::new(SourceMode::Ready).await;
    let empty = f.call("GET", "/api/v1/play/cache", &[], "").await;
    assert_eq!(empty.status(), StatusCode::OK);
    assert_eq!(empty.headers()["cache-control"], "no-store");
    let empty = json_body(empty).await;
    assert_eq!(
        empty["data"],
        json!({"used_bytes": 0, "reclaimable_entries": 0})
    );

    let path = f.resolve().await;
    let response = f.call("GET", "/api/v1/play/cache", &[], "").await;
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(response.headers()["cache-control"], "no-store");
    let live = json_body(response).await;
    assert!(live["data"]["used_bytes"].as_u64().unwrap() > 0);
    assert_eq!(live["data"]["reclaimable_entries"], 0);
    assert!(!live.to_string().contains("secret"));
    assert!(!live.to_string().contains("/minireel-proxy/"));

    for (method, path, headers, body) in [
        (
            "POST",
            "/api/v1/play/cache",
            vec![("content-type", "application/json")],
            "{}",
        ),
        ("GET", "/api/v1/play/cache/clear", vec![], ""),
        ("GET", "/api/v1/play/cache?extra=1", vec![], ""),
        (
            "POST",
            "/api/v1/play/cache/clear?extra=1",
            vec![("content-type", "application/json")],
            "{}",
        ),
        (
            "POST",
            "/api/v1/play/cache/clear",
            vec![("content-type", "application/json")],
            r#"{"force":true}"#,
        ),
        (
            "POST",
            "/api/v1/play/cache/clear",
            vec![("content-type", "application/json")],
            "[]",
        ),
    ] {
        let response = f.call(method, path, &headers, body).await;
        assert!(
            response.status().is_client_error(),
            "{method} {path} body={body} returned {}",
            response.status(),
        );
        assert_eq!(response.headers()["cache-control"], "no-store");
    }
    assert_eq!(
        json_body(f.call("GET", "/api/v1/play/cache", &[], "").await).await["data"],
        live["data"]
    );

    for _ in 0..2 {
        let response = f
            .call(
                "POST",
                "/api/v1/play/cache/clear",
                &[("content-type", "application/json")],
                "{}",
            )
            .await;
        assert_eq!(response.status(), StatusCode::OK);
        assert_eq!(response.headers()["cache-control"], "no-store");
        let cleared = json_body(response).await;
        assert_eq!(cleared["data"]["removed_entries"], 0);
        assert_eq!(cleared["data"]["usage"], live["data"]);
        assert!(!cleared.to_string().contains("secret"));
    }

    let release = f
        .call(
            "POST",
            "/api/v1/play/release",
            &[("content-type", "application/json")],
            &json!({"path": path}).to_string(),
        )
        .await;
    assert_eq!(release.status(), StatusCode::OK);
    let released = json_body(f.call("GET", "/api/v1/play/cache", &[], "").await).await;
    assert_eq!(
        released["data"],
        json!({"used_bytes": 0, "reclaimable_entries": 0})
    );
}
#[tokio::test]
async fn dropping_an_inflight_body_cancels_upstream_and_releases_its_lease() {
    let f = Fixture::new(SourceMode::SlowRead).await;
    let path = f.resolve().await;
    let length = media_bytes().len();
    let response = f
        .call(
            "GET",
            &path,
            &[("range", &format!("bytes={}-", length - 1))],
            "",
        )
        .await;
    let reader = tokio::spawn(async move { to_bytes(response.into_body(), 512 * 1024).await });
    timeout(Duration::from_secs(2), f.started.notified())
        .await
        .unwrap();
    f.service.release(path.rsplit('/').next().unwrap()).unwrap();
    reader.abort();
    let _ = reader.await;
    timeout(Duration::from_secs(2), f.stopped.notified())
        .await
        .unwrap();
    assert!(f.service.lease(path.rsplit('/').next().unwrap()).is_err());
}
#[tokio::test]
async fn actual_tcp_disconnect_stops_the_slow_upstream_read() {
    let f = Fixture::new(SourceMode::SlowRead).await;
    let path = f.resolve().await;
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    let app = router_with_playback(
        DevPolicy::new(addr.port(), None),
        CatalogClient::new().unwrap(),
        None,
        Some(f.service.clone()),
    );
    let server = tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
    let mut client = TcpStream::connect(addr).await.unwrap();
    client.write_all(format!("GET {path} HTTP/1.1\r\nHost: {addr}\r\nRange: bytes={}-\r\nConnection: close\r\n\r\n",media_bytes().len()-1).as_bytes()).await.unwrap();
    timeout(Duration::from_secs(2), f.started.notified())
        .await
        .unwrap();
    drop(client);
    timeout(Duration::from_secs(2), f.stopped.notified())
        .await
        .unwrap();
    server.abort();
    let _ = server.await;
}

#[tokio::test]
async fn actual_tcp_disconnect_cancels_resolution_before_any_response_is_ready() {
    let f = Fixture::new(SourceMode::SlowPrepare).await;
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    let app = router_with_playback(
        DevPolicy::new(addr.port(), None),
        CatalogClient::new().unwrap(),
        None,
        Some(f.service.clone()),
    );
    let server = tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
    let mut client = TcpStream::connect(addr).await.unwrap();
    client.write_all(format!("GET /api/v1/play/info?series_id=11&vid=22 HTTP/1.1\r\nHost: {addr}\r\nConnection: close\r\n\r\n").as_bytes()).await.unwrap();
    timeout(Duration::from_secs(2), f.started.notified())
        .await
        .unwrap();
    drop(client);
    timeout(Duration::from_secs(2), f.stopped.notified())
        .await
        .unwrap();
    // A service close also wakes a live JSON handler and drops its owned upstream work.
    let app = f.app.clone();
    let request = tokio::spawn(async move {
        app.oneshot(
            Request::builder()
                .uri("/api/v1/play/info?series_id=11&vid=23")
                .header("host", "127.0.0.1:8080")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap()
    });
    timeout(Duration::from_secs(2), f.started.notified())
        .await
        .unwrap();
    f.service.close();
    let response = timeout(Duration::from_secs(2), request)
        .await
        .unwrap()
        .unwrap();
    assert_eq!(response.status(), StatusCode::GONE);
    timeout(Duration::from_secs(2), f.stopped.notified())
        .await
        .unwrap();
    server.abort();
    let _ = server.await;
}
