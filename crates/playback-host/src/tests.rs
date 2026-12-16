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
use tokio::sync::Notify;

struct Temp(PathBuf);

impl Temp {
    fn new() -> Self {
        let path = std::env::temp_dir().join(format!(
            "hongguo-playback-host-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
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
async fn hls_is_explicitly_unsupported_and_recoverable_for_a_later_candidate() {
    let (_temp, service) = service(
        vec![
            Err(PlaybackError::Transport),
            Ok(candidate(
                MediaKind::Hls,
                "https://media.example.com/master.m3u8",
            )),
        ],
        &["media.example.com"],
    );
    assert_eq!(
        service.resolve(&request()).await.unwrap_err(),
        PlaybackError::UnsupportedMediaKind
    );
    service.close();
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
