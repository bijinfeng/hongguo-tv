//! Provider-agnostic playback sessions, cancellation and host-owned media preparation.

use futures_util::StreamExt;
use hongguo_core::playback::PlayInfo;
use hongguo_media::{
    MediaLease, MediaStore, PlaybackCacheClearResult, PlaybackCacheUsage, PreparedMedia,
};
use hongguo_provider_runtime::playback::{PlaybackBackend, PlaybackError, PlaybackRequest};
use std::{
    collections::HashMap,
    future::Future,
    pin::Pin,
    sync::{Arc, Mutex, Weak},
    time::Duration,
};
use tokio::{sync::watch, task::AbortHandle, time::timeout};

const JOB_BUDGET: Duration = Duration::from_secs(95);
const MAX_JOBS: usize = 2;

/// Current immutable Provider backend selected for one playback request.
#[derive(Clone)]
pub struct PlaybackSelection {
    revision: u64,
    backend: Arc<dyn PlaybackBackend>,
}

impl PlaybackSelection {
    /// Bind a Provider backend to the registry revision that exposed it.
    pub fn new(revision: u64, backend: Arc<dyn PlaybackBackend>) -> Self {
        Self { revision, backend }
    }

    /// Registry revision used to revoke obsolete work.
    pub fn revision(&self) -> u64 {
        self.revision
    }

    /// Concrete Provider resolver.
    pub fn backend(&self) -> &Arc<dyn PlaybackBackend> {
        &self.backend
    }
}

/// Host registry boundary used by the generic playback service.
pub trait PlaybackRouter: Send + Sync {
    /// Select one enabled and playback-capable Provider without consulting any other Provider.
    fn select(&self, request: &PlaybackRequest) -> Result<PlaybackSelection, PlaybackError>;

    /// Complete when a newer registry snapshot revokes the supplied revision.
    fn revoked(&self, revision: u64) -> Pin<Box<dyn Future<Output = ()> + Send + 'static>>;

    /// Confirm that a selected backend is still current before media is published.
    fn is_current(&self, selection: &PlaybackSelection) -> bool;
}

/// Generic bounded playback session manager shared by HTTP and native hosts.
#[derive(Clone)]
pub struct PlaybackService {
    inner: Arc<Service>,
}

struct Service {
    router: Arc<dyn PlaybackRouter>,
    media: MediaStore,
    jobs: Mutex<Jobs>,
}

#[derive(Default)]
struct Jobs {
    closed: bool,
    revision: u64,
    pending: HashMap<PlaybackRequest, Job>,
}

struct Job {
    revision: u64,
    selection_revision: u64,
    owners: usize,
    abort: AbortHandle,
    result: watch::Receiver<Option<Result<Resolved, PlaybackError>>>,
}

#[derive(Clone)]
struct Resolved {
    media: PreparedMedia,
    quality: String,
    qualities: Vec<String>,
}

struct Owner {
    service: Weak<Service>,
    request: PlaybackRequest,
    revision: u64,
    selection: PlaybackSelection,
}

impl Drop for Owner {
    fn drop(&mut self) {
        if let Some(service) = self.service.upgrade()
            && let Ok(mut jobs) = service.jobs.lock()
            && let Some(job) = jobs.pending.get_mut(&self.request)
            && job.revision == self.revision
        {
            job.owners -= 1;
            if job.owners == 0 {
                job.abort.abort();
                jobs.pending.remove(&self.request);
            }
        }
    }
}

impl Drop for Service {
    fn drop(&mut self) {
        if let Ok(jobs) = self.jobs.get_mut() {
            for job in jobs.pending.values() {
                job.abort.abort();
            }
        }
        self.media.close();
    }
}

impl PlaybackService {
    /// Assemble one registry-bound playback service and its host media store.
    pub fn new(router: impl PlaybackRouter + 'static, media: MediaStore) -> Self {
        Self {
            inner: Arc::new(Service {
                router: Arc::new(router),
                media,
                jobs: Mutex::new(Jobs::default()),
            }),
        }
    }

    /// Build a fixed single-Provider service for built-in compatibility and tests.
    pub fn with_backend(backend: Arc<dyn PlaybackBackend>, media: MediaStore) -> Self {
        Self::new(SingleRouter { backend }, media)
    }

    /// Resolve only the selected Provider; dropping every owner cancels preparation.
    pub async fn resolve(&self, request: &PlaybackRequest) -> Result<PlayInfo, PlaybackError> {
        let selection = self.inner.router.select(request)?;
        let (mut result, owner) = {
            let mut jobs = self
                .inner
                .jobs
                .lock()
                .map_err(|_| PlaybackError::Configuration)?;
            if jobs.closed {
                return Err(PlaybackError::Expired);
            }
            if jobs
                .pending
                .get(request)
                .is_some_and(|job| job.selection_revision != selection.revision())
                && let Some(previous) = jobs.pending.remove(request)
            {
                previous.abort.abort();
            }
            if !jobs.pending.contains_key(request) {
                if jobs.pending.len() >= MAX_JOBS {
                    return Err(PlaybackError::Capacity);
                }
                jobs.revision = jobs
                    .revision
                    .checked_add(1)
                    .ok_or(PlaybackError::Capacity)?;
                let revision = jobs.revision;
                let (tx, rx) = watch::channel(None);
                let weak = Arc::downgrade(&self.inner);
                let (router, media, selected, task_request) = (
                    self.inner.router.clone(),
                    self.inner.media.clone(),
                    selection.clone(),
                    request.clone(),
                );
                let task = tokio::spawn(async move {
                    let result = timeout(
                        JOB_BUDGET,
                        prepare_selected(&router, &media, &selected, &task_request),
                    )
                    .await
                    .unwrap_or(Err(PlaybackError::Timeout));
                    if let Some(service) = weak.upgrade()
                        && let Ok(jobs) = service.jobs.lock()
                        && !jobs.closed
                        && jobs
                            .pending
                            .get(&task_request)
                            .is_some_and(|job| job.revision == revision && job.owners > 0)
                    {
                        tx.send_replace(Some(result));
                    }
                });
                jobs.pending.insert(
                    request.clone(),
                    Job {
                        revision,
                        selection_revision: selection.revision(),
                        owners: 0,
                        abort: task.abort_handle(),
                        result: rx,
                    },
                );
            }
            let job = jobs
                .pending
                .get_mut(request)
                .ok_or(PlaybackError::Configuration)?;
            job.owners += 1;
            (
                job.result.clone(),
                Owner {
                    service: Arc::downgrade(&self.inner),
                    request: request.clone(),
                    revision: job.revision,
                    selection,
                },
            )
        };
        let prepared = loop {
            if let Some(result) = result.borrow().clone() {
                break result?;
            }
            result.changed().await.map_err(|_| PlaybackError::Expired)?;
        };
        if !self.inner.router.is_current(&owner.selection) {
            return Err(PlaybackError::Expired);
        }
        let path = {
            let jobs = self
                .inner
                .jobs
                .lock()
                .map_err(|_| PlaybackError::Configuration)?;
            if jobs.closed
                || !jobs
                    .pending
                    .get(request)
                    .is_some_and(|job| job.revision == owner.revision)
            {
                return Err(PlaybackError::Expired);
            }
            self.inner.media.publish(prepared.media.clone())?
        };
        Ok(PlayInfo {
            provider_id: request.provider_id().into(),
            path,
            vid: request.vid().into(),
            video_codec: prepared.media.codec().into(),
            quality: prepared.quality,
            qualities: prepared.qualities,
            content_length_bytes: prepared.media.content_length_bytes(),
        })
    }

    /// Borrow only a ready local handle, preserving its stable representation.
    pub fn lease(&self, token: &str) -> Result<MediaLease, PlaybackError> {
        self.inner.media.lease(token)
    }

    /// Idempotently release one caller's opaque handle.
    pub fn release(&self, token: &str) -> Result<(), PlaybackError> {
        self.inner.media.release(token)
    }

    /// Read the live media budget and reclaimable idle handles without caching a second copy.
    pub fn cache_usage(&self) -> PlaybackCacheUsage {
        self.inner.media.cache_usage()
    }

    /// Reclaim only idle unread handles, preserving live playback and pending preparation.
    pub fn clear_idle_cache(&self) -> PlaybackCacheClearResult {
        self.inner.media.clear_idle()
    }

    /// Cancel every pending job and stop new resolution and media reads.
    pub fn close(&self) {
        if let Ok(mut jobs) = self.inner.jobs.lock() {
            jobs.closed = true;
            for job in jobs.pending.values() {
                job.abort.abort();
            }
            jobs.pending.clear();
        }
        self.inner.media.close();
    }
}

#[derive(Clone)]
struct SingleRouter {
    backend: Arc<dyn PlaybackBackend>,
}

impl PlaybackRouter for SingleRouter {
    fn select(&self, _request: &PlaybackRequest) -> Result<PlaybackSelection, PlaybackError> {
        Ok(PlaybackSelection::new(0, self.backend.clone()))
    }

    fn revoked(&self, _revision: u64) -> Pin<Box<dyn Future<Output = ()> + Send + 'static>> {
        Box::pin(std::future::pending())
    }

    fn is_current(&self, _selection: &PlaybackSelection) -> bool {
        true
    }
}

async fn prepare_selected(
    router: &Arc<dyn PlaybackRouter>,
    media: &MediaStore,
    selection: &PlaybackSelection,
    request: &PlaybackRequest,
) -> Result<Resolved, PlaybackError> {
    tokio::select! {
        result = prepare(selection.backend(), media, request) => result,
        _ = router.revoked(selection.revision) => Err(PlaybackError::Expired),
    }
}

async fn prepare(
    backend: &Arc<dyn PlaybackBackend>,
    media: &MediaStore,
    request: &PlaybackRequest,
) -> Result<Resolved, PlaybackError> {
    let policy = backend.media_policy();
    let mut candidates = backend.resolve(request);
    let mut last = PlaybackError::EmptySource;
    while let Some(candidate) = candidates.next().await {
        let candidate = match candidate {
            Ok(candidate) => candidate,
            Err(error) if stops_recovery(error) => return Err(error),
            Err(error) => {
                last = error;
                continue;
            }
        };
        if candidate.provider_id() != request.provider_id()
            || candidate.series_id() != request.series_id()
            || candidate.vid() != request.vid()
        {
            return Err(PlaybackError::IdentityMismatch);
        }
        match media
            .prepare_candidate(candidate.representation(), &policy, candidate.kind())
            .await
        {
            Ok(prepared) => {
                return Ok(Resolved {
                    media: prepared,
                    quality: candidate.representation().quality(),
                    qualities: candidate.qualities().to_vec(),
                });
            }
            Err(error) if stops_recovery(error) => return Err(error),
            Err(error) => last = error,
        }
    }
    Err(last)
}

fn stops_recovery(error: PlaybackError) -> bool {
    matches!(
        error,
        PlaybackError::InvalidInput
            | PlaybackError::UnsupportedContent
            | PlaybackError::UnsupportedProvider
            | PlaybackError::AccessDenied
            | PlaybackError::IdentityMismatch
            | PlaybackError::QualityUnavailable
            | PlaybackError::NetworkDenied
            | PlaybackError::Configuration
            | PlaybackError::Storage
            | PlaybackError::Capacity
            | PlaybackError::MediaTooLarge
            | PlaybackError::Expired
    )
}

#[cfg(test)]
mod tests;
