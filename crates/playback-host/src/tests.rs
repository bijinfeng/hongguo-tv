use super::*;
use futures_util::stream;
use hongguo_core::playback::MediaKind;
use hongguo_provider_runtime::playback::{
    MediaNetworkPolicy, MediaRepresentation, PlaybackBackend, PlaybackCandidate,
    PlaybackCandidateStream, PlaybackRequest,
};
use std::{
    path::PathBuf,
    sync::{
        Arc,
        atomic::{AtomicU64, AtomicUsize, Ordering},
    },
};
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::TcpListener,
    sync::Notify,
};

struct Temp(PathBuf);

/// Keeps concurrent tests apart even when the host clock reports the same nanosecond.
static NEXT_TEMP: AtomicU64 = AtomicU64::new(0);

impl Temp {
    fn new() -> Self {
        let path = std::env::temp_dir().join(format!(
            "hongguo-playback-host-{}-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos(),
            NEXT_TEMP.fetch_add(1, Ordering::Relaxed)
        ));
        std::fs::create_dir_all(&path).unwrap();
        Self(path)
    }
}

impl Drop for Temp {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

#[derive(Clone)]
struct ScriptedPlayback {
    items: Vec<Result<PlaybackCandidate, PlaybackError>>,
    policy: MediaNetworkPolicy,
}

impl PlaybackBackend for ScriptedPlayback {
    fn resolve<'a>(&'a self, _request: &'a PlaybackRequest) -> PlaybackCandidateStream<'a> {
        Box::pin(stream::iter(self.items.clone()))
    }

    fn media_policy(&self) -> MediaNetworkPolicy {
        self.policy.clone()
    }
}

#[derive(Clone)]
struct RevisionBackend {
    calls: Arc<AtomicUsize>,
    started: Arc<Notify>,
}

impl PlaybackBackend for RevisionBackend {
    fn resolve<'a>(&'a self, _request: &'a PlaybackRequest) -> PlaybackCandidateStream<'a> {
        let call = self.calls.fetch_add(1, Ordering::SeqCst);
        let started = self.started.clone();
        Box::pin(stream::once(async move {
            if call == 0 {
                started.notify_one();
                std::future::pending::<()>().await;
            }
            Err(PlaybackError::InvalidModel)
        }))
    }
}

#[derive(Clone)]
struct RevisionRouter {
    revision: Arc<AtomicU64>,
    backend: Arc<dyn PlaybackBackend>,
}

impl PlaybackRouter for RevisionRouter {
    fn select(&self, _request: &PlaybackRequest) -> Result<PlaybackSelection, PlaybackError> {
        Ok(PlaybackSelection::new(
            self.revision.load(Ordering::SeqCst),
            self.backend.clone(),
        ))
    }

    fn revoked(&self, _revision: u64) -> Pin<Box<dyn Future<Output = ()> + Send + 'static>> {
        Box::pin(std::future::pending())
    }

    fn is_current(&self, selection: &PlaybackSelection) -> bool {
        self.revision.load(Ordering::SeqCst) == selection.revision()
    }
}

fn request() -> PlaybackRequest {
    PlaybackRequest::with_provider("alpha", "s-1", "v-1", "1004", "", "default").unwrap()
}

fn candidate(kind: MediaKind, url: &str) -> PlaybackCandidate {
    PlaybackCandidate::new(
        "alpha".into(),
        "s-1".into(),
        "v-1".into(),
        "alpha.remote".into(),
        kind,
        MediaRepresentation::new(url.into(), None, "hevc".into(), 720),
        vec!["720P".into()],
    )
}

fn service(
    items: Vec<Result<PlaybackCandidate, PlaybackError>>,
    domains: &[&str],
) -> (Temp, PlaybackService) {
    let temp = Temp::new();
    let media = MediaStore::new(&temp.0).unwrap();
    let backend: Arc<dyn PlaybackBackend> = Arc::new(ScriptedPlayback {
        items,
        policy: MediaNetworkPolicy::allowlisted(
            domains.iter().map(|domain| (*domain).to_owned()),
            false,
        ),
    });
    (temp, PlaybackService::with_backend(backend, media))
}

#[tokio::test]
async fn hls_candidates_are_prepared_and_published_without_exposing_upstream_urls() {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let origin = format!("http://{}/", listener.local_addr().unwrap());
    let source = tokio::spawn(async move {
        let (mut socket, _) = listener.accept().await.unwrap();
        let mut request = Vec::new();
        let mut byte = [0];
        while !request.ends_with(b"\r\n\r\n") {
            if socket.read(&mut byte).await.unwrap_or(0) == 0 {
                return;
            }
            request.push(byte[0]);
        }
        let playlist = b"#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=900000\nmedia.m3u8\n";
        let header = format!(
            "HTTP/1.1 200 OK\r\nConnection: close\r\nContent-Length: {}\r\n\r\n",
            playlist.len()
        );
        let _ = socket.write_all(header.as_bytes()).await;
        let _ = socket.write_all(playlist).await;
    });
    let temp = Temp::new();
    let backend: Arc<dyn PlaybackBackend> = Arc::new(ScriptedPlayback {
        items: vec![Ok(candidate(
            MediaKind::Hls,
            "https://media.example.com/master.m3u8?token=secret",
        ))],
        policy: MediaNetworkPolicy::allowlisted(["media.example.com"], true),
    });
    let service = PlaybackService::with_backend(
        backend,
        MediaStore::for_loopback_tests(&temp.0, &origin).unwrap(),
    );
    let info = service.resolve(&request()).await.unwrap();
    assert_eq!(info.provider_id, "alpha");
    assert_eq!(info.video_codec, "hevc");
    assert_eq!(info.quality, "720P");
    assert!(info.path.starts_with("/minireel-proxy/media/"));
    assert!(info.path.ends_with(".m3u8"));
    assert_eq!(info.content_length_bytes, None);
    assert!(!info.path.contains("secret"));
    assert!(service.cache_usage().used_bytes > 0);
    let token = info.path.strip_prefix("/minireel-proxy/media/").unwrap();
    let token = token.strip_suffix(".m3u8").unwrap();
    service.release(token).unwrap();
    assert_eq!(service.cache_usage(), Default::default());
    service.close();
    source.abort();
}

async fn mp4_server(bytes: Vec<u8>) -> (String, tokio::task::JoinHandle<()>) {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let origin = format!("http://{}/", listener.local_addr().unwrap());
    let bytes = Arc::new(bytes);
    let task = tokio::spawn(async move {
        loop {
            let Ok((mut socket, _)) = listener.accept().await else {
                break;
            };
            let bytes = bytes.clone();
            tokio::spawn(async move {
                let mut request = Vec::new();
                let mut byte = [0];
                while request.len() < 32768 && !request.ends_with(b"\r\n\r\n") {
                    if socket.read(&mut byte).await.unwrap_or(0) == 0 {
                        return;
                    }
                    request.push(byte[0]);
                }
                let header = format!(
                    "HTTP/1.1 200 OK\r\nConnection: close\r\nContent-Length: {}\r\n\r\n",
                    bytes.len()
                );
                let _ = socket.write_all(header.as_bytes()).await;
                let _ = socket.write_all(&bytes).await;
            });
        }
    });
    (origin, task)
}

#[tokio::test]
async fn service_reports_exact_mp4_length_and_forwards_cache_maintenance() {
    let fixture = include_str!("../../../contracts/fixtures/playback/media.json");
    let hex = fixture
        .split_once("\"hex\": \"")
        .unwrap()
        .1
        .split_once('"')
        .unwrap()
        .0;
    let bytes = hex
        .as_bytes()
        .chunks_exact(2)
        .map(|pair| u8::from_str_radix(std::str::from_utf8(pair).unwrap(), 16).unwrap())
        .collect::<Vec<_>>();
    let length = bytes.len() as u64;
    let (origin, source) = mp4_server(bytes).await;
    let temp = Temp::new();
    let backend: Arc<dyn PlaybackBackend> = Arc::new(ScriptedPlayback {
        items: vec![Ok(candidate(
            MediaKind::Mp4,
            "https://media.example.com/video.mp4?token=secret",
        ))],
        policy: MediaNetworkPolicy::allowlisted(["media.example.com"], true),
    });
    let service = PlaybackService::with_backend(
        backend,
        MediaStore::for_loopback_tests(&temp.0, &origin).unwrap(),
    );
    let info = service.resolve(&request()).await.unwrap();
    assert_eq!(info.content_length_bytes, Some(length));
    assert!(!format!("{info:?}").contains("secret"));

    let live = service.cache_usage();
    assert!(live.used_bytes > 0);
    assert_eq!(live.reclaimable_entries, 0);
    let first = service.clear_idle_cache();
    assert_eq!(first.removed_entries, 0);
    let second = service.clear_idle_cache();
    assert_eq!(second.removed_entries, 0);
    assert_eq!(second.usage, service.cache_usage());

    let token = info.path.strip_prefix("/minireel-proxy/media/").unwrap();
    service.release(token).unwrap();
    assert_eq!(service.cache_usage().used_bytes, 0);
    assert_eq!(service.clear_idle_cache().usage.used_bytes, 0);
    service.close();
    source.abort();
}

#[tokio::test]
async fn candidate_identity_and_private_media_are_rejected_before_success() {
    let (_temp, mismatch_service) = service(
        vec![Ok(PlaybackCandidate::new(
            "other".into(),
            "s-1".into(),
            "v-1".into(),
            "other.remote".into(),
            MediaKind::Mp4,
            MediaRepresentation::new(
                "https://media.example.com/video.mp4".into(),
                None,
                "hevc".into(),
                720,
            ),
            Vec::new(),
        ))],
        &["media.example.com"],
    );
    assert_eq!(
        mismatch_service.resolve(&request()).await.unwrap_err(),
        PlaybackError::IdentityMismatch
    );
    mismatch_service.close();

    let (_temp, private_service) = service(
        vec![Ok(candidate(
            MediaKind::Mp4,
            "https://127.0.0.1/private.mp4",
        ))],
        &["media.example.com"],
    );
    assert_eq!(
        private_service.resolve(&request()).await.unwrap_err(),
        PlaybackError::NetworkDenied
    );
    private_service.close();
}

#[tokio::test]
async fn newer_registry_revision_replaces_an_obsolete_pending_job() {
    let temp = Temp::new();
    let calls = Arc::new(AtomicUsize::new(0));
    let started = Arc::new(Notify::new());
    let backend: Arc<dyn PlaybackBackend> = Arc::new(RevisionBackend {
        calls: calls.clone(),
        started: started.clone(),
    });
    let router = RevisionRouter {
        revision: Arc::new(AtomicU64::new(0)),
        backend,
    };
    let service = PlaybackService::new(router.clone(), MediaStore::new(&temp.0).unwrap());
    let first_service = service.clone();
    let first = tokio::spawn(async move { first_service.resolve(&request()).await });
    started.notified().await;

    router.revision.store(1, Ordering::SeqCst);
    let second = tokio::time::timeout(
        std::time::Duration::from_secs(1),
        service.resolve(&request()),
    )
    .await
    .unwrap();
    assert_eq!(second.unwrap_err(), PlaybackError::InvalidModel);
    assert_eq!(
        tokio::time::timeout(std::time::Duration::from_secs(1), first)
            .await
            .unwrap()
            .unwrap()
            .unwrap_err(),
        PlaybackError::Expired
    );
    assert_eq!(calls.load(Ordering::SeqCst), 2);
    service.close();
}
