use super::mp4;
mod hls;

use crate::playback::{MediaNetworkPolicy, MediaRepresentation, PlaybackError};
pub use hls::HlsLease;
use hls::HlsSession;
use hongguo_core::playback::MediaKind;
use hongguo_network::NetworkGuard;
use hongguo_provider_runtime::providers::ProviderError as NetworkError;
use reqwest::{Client, Url, header};
use ring::rand::{SecureRandom, SystemRandom};
use std::{
    collections::HashMap,
    fs,
    net::IpAddr,
    path::{Path, PathBuf},
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering},
    },
    time::{Duration, Instant},
};
use tokio::{
    fs::File,
    io::{AsyncReadExt, AsyncSeekExt, AsyncWriteExt},
    sync::Semaphore,
    time::timeout,
};

const MAX_FILE: u64 = 512 * 1024 * 1024;
const MAX_CACHE: u64 = 512 * 1024 * 1024;
pub(super) const CHUNK: usize = 512 * 1024;
const PROBE: u64 = 64 * 1024;
const MAX_HANDLES: usize = 24;
const IDLE: Duration = Duration::from_secs(15 * 60);
const MEDIA_REQUEST_TIMEOUT: Duration = Duration::from_secs(30);
const MEDIA_REDIRECTS: usize = 4;

// std::fs::File::try_lock is unsupported on Android; keep descriptor-owned locks on Unix.
#[cfg(unix)]
fn try_lock(file: &fs::File) -> std::io::Result<()> {
    rustix::fs::flock(file, rustix::fs::FlockOperation::NonBlockingLockExclusive)
        .map_err(Into::into)
}
#[cfg(not(unix))]
fn try_lock(file: &fs::File) -> std::io::Result<()> {
    file.try_lock().map_err(Into::into)
}

/// Validated media cache. Signed URLs, content keys and physical paths never leave core.
#[derive(Clone)]
pub struct MediaStore {
    inner: Arc<Store>,
}
struct Store {
    http: Client,
    fixture: Option<Url>,
    directory: Arc<Directory>,
    budget: Arc<AtomicU64>,
    preparing: Semaphore,
    entries: Mutex<HashMap<String, Entry>>,
    closed: Arc<AtomicBool>,
    janitor: AtomicBool,
    wake: Arc<tokio::sync::Notify>,
}
struct Directory {
    path: PathBuf,
    lock: Option<fs::File>,
}
impl Drop for Directory {
    fn drop(&mut self) {
        drop(self.lock.take());
        let _ = fs::remove_dir_all(&self.path);
    }
}
struct Entry {
    resource: Arc<Ready>,
    accessed: Instant,
}
struct Budget {
    total: Arc<AtomicU64>,
    bytes: u64,
}
impl Budget {
    fn grow(&mut self, bytes: u64) -> Result<(), PlaybackError> {
        self.total
            .fetch_update(Ordering::AcqRel, Ordering::Acquire, |total| {
                total.checked_add(bytes).filter(|n| *n <= MAX_CACHE)
            })
            .map_err(|_| PlaybackError::Capacity)?;
        self.bytes += bytes;
        Ok(())
    }
}
impl Drop for Budget {
    fn drop(&mut self) {
        self.total.fetch_sub(self.bytes, Ordering::AcqRel);
    }
}
struct LocalFile {
    path: PathBuf,
    _directory: Arc<Directory>,
}
impl Drop for LocalFile {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.path);
    }
}
enum Bytes {
    Range {
        url: Url,
        etag: String,
        prefix: Vec<u8>,
        index: mp4::Index,
        key: Option<[u8; 16]>,
        guard: Option<NetworkGuard>,
    },
    File(LocalFile),
    Hls(Arc<HlsSession>),
}
struct Ready {
    http: Client,
    length: u64,
    kind: MediaKind,
    codec: String,
    bytes: Bytes,
    valid: AtomicBool,
    readers: AtomicUsize,
    closed: Arc<AtomicBool>,
    _budget: Option<Budget>,
}

/// Prepared representation, before a caller owns an opaque playback handle.
#[derive(Clone)]
pub struct PreparedMedia {
    inner: Arc<Ready>,
}
impl PreparedMedia {
    /// Validated representation byte length.
    pub fn length(&self) -> u64 {
        self.inner.length
    }
    /// Codec confirmed from MP4 metadata.
    pub fn codec(&self) -> &str {
        &self.inner.codec
    }
    /// Complete representation length only when it is one known-size resource.
    pub fn content_length_bytes(&self) -> Option<u64> {
        match &self.inner.bytes {
            Bytes::Range { .. } | Bytes::File(_) => Some(self.inner.length),
            Bytes::Hls(_) => None,
        }
    }
}

/// Live playback-media budget and immediately reclaimable idle handles.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct PlaybackCacheUsage {
    /// Bytes accounted by this process's media store.
    pub used_bytes: u64,
    /// Entries currently eligible for idle reclamation.
    pub reclaimable_entries: u64,
}

/// Result of one idempotent idle-cache cleanup.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct PlaybackCacheClearResult {
    /// Entries removed by this call.
    pub removed_entries: u64,
    /// Immediate snapshot after removal.
    pub usage: PlaybackCacheUsage,
}

/// A read lease keeps its media alive through eviction, release and stream cancellation.
pub struct MediaLease {
    inner: Arc<Ready>,
    token: String,
}
impl Drop for MediaLease {
    fn drop(&mut self) {
        self.inner.readers.fetch_sub(1, Ordering::AcqRel);
    }
}
impl MediaLease {
    /// Total stable representation length.
    pub fn length(&self) -> u64 {
        self.inner.length
    }
    /// Media container represented by this handle.
    pub fn kind(&self) -> MediaKind {
        self.inner.kind
    }
    /// Browser-safe response type; upstream headers are never relayed.
    pub fn content_type(&self) -> &'static str {
        match self.inner.kind {
            MediaKind::Mp4 => "video/mp4",
            MediaKind::Hls => "application/vnd.apple.mpegurl",
        }
    }
    /// Select a child resource only after the matching root handle is leased.
    pub fn into_hls(self, kind: &str, id: &str) -> Result<HlsLease, PlaybackError> {
        let session = match &self.inner.bytes {
            Bytes::Hls(session) => session.clone(),
            _ => return Err(PlaybackError::InvalidInput),
        };
        session.lease(self, kind, id)
    }
    /// Read a single bounded inclusive chunk; dropping the future cancels owned network I/O.
    pub async fn chunk(&self, start: u64, end: u64) -> Result<Vec<u8>, PlaybackError> {
        if !self.inner.valid.load(Ordering::Acquire) || self.inner.closed.load(Ordering::Acquire) {
            return Err(PlaybackError::Expired);
        }
        if start > end || end >= self.length() || end - start >= CHUNK as u64 {
            return Err(PlaybackError::InvalidInput);
        }
        match &self.inner.bytes {
            Bytes::Hls(session) => session.root_chunk(&self.token, start, end),
            Bytes::File(file) => {
                let mut file = File::open(&file.path)
                    .await
                    .map_err(|_| PlaybackError::Storage)?;
                file.seek(std::io::SeekFrom::Start(start))
                    .await
                    .map_err(|_| PlaybackError::Storage)?;
                let mut bytes = vec![0; (end - start + 1) as usize];
                file.read_exact(&mut bytes)
                    .await
                    .map_err(|_| PlaybackError::Storage)?;
                Ok(bytes)
            }
            Bytes::Range {
                url,
                etag,
                prefix,
                index,
                key,
                guard,
            } => {
                if end < prefix.len() as u64 {
                    return Ok(prefix[start as usize..=end as usize].to_vec());
                }
                let transport = MediaTransport {
                    http: &self.inner.http,
                    guard: guard.as_ref(),
                };
                let result =
                    read_range_with_retry(transport, url, start, end, self.inner.length, etag)
                        .await;
                let mut bytes = match result {
                    Ok(bytes) => bytes,
                    Err(error) => {
                        if matches!(
                            error,
                            PlaybackError::MediaChanged | PlaybackError::InvalidMedia
                        ) {
                            self.inner.valid.store(false, Ordering::Release);
                        }
                        return Err(error);
                    }
                };
                if start < prefix.len() as u64 {
                    let count = (prefix.len() as u64 - start).min(bytes.len() as u64) as usize;
                    bytes[..count].copy_from_slice(&prefix[start as usize..start as usize + count]);
                }
                if let Some(key) = key {
                    mp4::transform(&mut bytes, start, &index.samples, key)?;
                }
                Ok(bytes)
            }
        }
    }
}

/// One prepared HLS resource returned through an opaque child handle.
#[derive(Clone)]
pub struct HlsResource {
    bytes: Arc<Vec<u8>>,
    content_type: &'static str,
}

impl HlsResource {
    /// Exact resource bytes, including a playlist rewritten for its root handle.
    pub fn bytes(&self) -> &[u8] {
        &self.bytes
    }
    /// Resource byte length.
    pub fn length(&self) -> u64 {
        self.bytes.len() as u64
    }
    /// Copy one bounded inclusive chunk while the owning resource remains active.
    pub fn chunk(&self, start: u64, end: u64) -> Result<Vec<u8>, PlaybackError> {
        if start > end || end >= self.length() || end - start >= CHUNK as u64 {
            return Err(PlaybackError::InvalidInput);
        }
        Ok(self.bytes[start as usize..=end as usize].to_vec())
    }
    /// Whitelisted response type.
    pub fn content_type(&self) -> &'static str {
        self.content_type
    }
}

impl MediaStore {
    /// Create an app-owned media directory and reclaim only stale, unlocked media instances.
    /// The parent must be this application's state directory, never a legacy client directory.
    pub fn new(app_state: &Path) -> Result<Self, PlaybackError> {
        Self::build(app_state, None)
    }
    /// Explicit fixture transport. Every media request is rewritten onto this bare loopback origin.
    pub fn for_loopback_tests(app_state: &Path, origin: &str) -> Result<Self, PlaybackError> {
        let url = Url::parse(origin).map_err(|_| PlaybackError::Configuration)?;
        let loopback = url
            .host_str()
            .and_then(|h| h.trim_matches(['[', ']']).parse::<IpAddr>().ok())
            .is_some_and(|ip| ip.is_loopback());
        if url.scheme() != "http"
            || !loopback
            || url.port_or_known_default() == Some(0)
            || !url.username().is_empty()
            || url.password().is_some()
            || url.path() != "/"
            || url.query().is_some()
            || url.fragment().is_some()
        {
            return Err(PlaybackError::Configuration);
        }
        Self::build(app_state, Some(url))
    }
    fn build(app_state: &Path, fixture: Option<Url>) -> Result<Self, PlaybackError> {
        let http = crate::http::client_builder()
            .http1_only()
            .redirect(reqwest::redirect::Policy::none())
            .no_proxy()
            .retry(reqwest::retry::never())
            .connect_timeout(Duration::from_secs(5))
            .timeout(Duration::from_secs(12))
            .build()
            .map_err(|_| PlaybackError::Configuration)?;
        let base = app_state.join("media");
        fs::create_dir_all(&base).map_err(|_| PlaybackError::Storage)?;
        if !fs::symlink_metadata(&base).is_ok_and(|m| m.file_type().is_dir()) {
            return Err(PlaybackError::Storage);
        }
        // Serialize creation with reclamation so a new lease cannot be reclaimed before locking.
        let registry_path = base.join(".instances.lock");
        if fs::symlink_metadata(&registry_path).is_ok_and(|m| !m.file_type().is_file()) {
            return Err(PlaybackError::Storage);
        }
        let registry = fs::OpenOptions::new()
            .create(true)
            .truncate(false)
            .read(true)
            .write(true)
            .open(registry_path)
            .map_err(|_| PlaybackError::Storage)?;
        try_lock(&registry).map_err(|error| {
            if error.kind() == std::io::ErrorKind::WouldBlock {
                PlaybackError::Capacity
            } else {
                PlaybackError::Storage
            }
        })?;
        // Stale cleanup requires the per-instance lock; live service directories are never removed.
        for entry in fs::read_dir(&base).map_err(|_| PlaybackError::Storage)? {
            let entry = entry.map_err(|_| PlaybackError::Storage)?;
            let name = entry.file_name();
            let name = name.to_string_lossy();
            if name.strip_prefix("nsh-").is_some_and(valid_token)
                && entry.file_type().is_ok_and(|t| t.is_dir())
            {
                let lease = entry.path().join("lease");
                if fs::symlink_metadata(&lease).is_ok_and(|m| m.file_type().is_file())
                    && let Ok(lock) = fs::OpenOptions::new().read(true).write(true).open(lease)
                    && try_lock(&lock).is_ok()
                {
                    drop(lock);
                    if let Err(error) = fs::remove_dir_all(entry.path())
                        && error.kind() != std::io::ErrorKind::NotFound
                    {
                        return Err(PlaybackError::Storage);
                    }
                }
            }
        }
        let path = base.join(format!("nsh-{}", token()?));
        let builder = &mut fs::DirBuilder::new();
        #[cfg(unix)]
        {
            use std::os::unix::fs::DirBuilderExt;
            builder.mode(0o700);
        }
        builder.create(&path).map_err(|_| PlaybackError::Storage)?;
        let mut directory = Directory { path, lock: None };
        let lock = fs::OpenOptions::new()
            .create_new(true)
            .read(true)
            .write(true)
            .open(directory.path.join("lease"))
            .map_err(|_| PlaybackError::Storage)?;
        try_lock(&lock).map_err(|_| PlaybackError::Storage)?;
        directory.lock = Some(lock);
        Ok(Self {
            inner: Arc::new(Store {
                http,
                fixture,
                directory: Arc::new(directory),
                budget: Arc::new(AtomicU64::new(0)),
                preparing: Semaphore::new(2),
                entries: Mutex::new(HashMap::new()),
                closed: Arc::new(AtomicBool::new(false)),
                janitor: AtomicBool::new(false),
                wake: Arc::new(tokio::sync::Notify::new()),
            }),
        })
    }

    /// Validate and prepare one authorized model candidate, without publishing a handle.
    pub async fn prepare(
        &self,
        candidate: &MediaRepresentation,
    ) -> Result<PreparedMedia, PlaybackError> {
        self.prepare_with_policy(candidate, &MediaNetworkPolicy::HostManaged)
            .await
    }

    /// Prepare a candidate using the container selected by its Provider route.
    pub async fn prepare_candidate(
        &self,
        candidate: &MediaRepresentation,
        policy: &MediaNetworkPolicy,
        kind: MediaKind,
    ) -> Result<PreparedMedia, PlaybackError> {
        match kind {
            MediaKind::Mp4 => self.prepare_with_policy(candidate, policy).await,
            MediaKind::Hls => self.prepare_hls_with_policy(candidate, policy).await,
        }
    }

    /// Validate and prepare a candidate using its Provider's media network policy.
    pub async fn prepare_with_policy(
        &self,
        candidate: &MediaRepresentation,
        policy: &MediaNetworkPolicy,
    ) -> Result<PreparedMedia, PlaybackError> {
        if self.inner.closed.load(Ordering::Acquire) {
            return Err(PlaybackError::Expired);
        }
        self.start_janitor();
        let _permit = self
            .inner
            .preparing
            .try_acquire()
            .map_err(|_| PlaybackError::Capacity)?;
        let guard = match policy {
            MediaNetworkPolicy::HostManaged => None,
            MediaNetworkPolicy::Allowlisted {
                domains,
                allow_loopback,
            } => Some(
                NetworkGuard::new(domains.clone(), *allow_loopback).map_err(media_network_error)?,
            ),
        };
        let mut url = parse_media_url(candidate.url())?;
        if let Some(guard) = &guard {
            guard.validate_url(&url).map_err(media_network_error)?;
        }
        if let Some(origin) = &self.inner.fixture {
            let mut target = origin.clone();
            target.set_path(url.path());
            target.set_query(url.query());
            url = target;
            if let Some(guard) = &guard {
                guard.validate_url(&url).map_err(media_network_error)?;
            }
        }
        timeout(Duration::from_secs(90), async {
            let prepared = match self
                .incremental(&url, candidate.key(), guard.clone())
                .await?
            {
                Some(ready) => ready,
                None => self.full(&url, candidate.key(), guard).await?,
            };
            if !candidate.codec().is_empty() && prepared.inner.codec != candidate.codec() {
                return Err(PlaybackError::InvalidMedia);
            }
            if self.inner.closed.load(Ordering::Acquire) {
                return Err(PlaybackError::Expired);
            }
            Ok(prepared)
        })
        .await
        .unwrap_or(Err(PlaybackError::Timeout))
    }

    async fn prepare_hls_with_policy(
        &self,
        candidate: &MediaRepresentation,
        policy: &MediaNetworkPolicy,
    ) -> Result<PreparedMedia, PlaybackError> {
        if self.inner.closed.load(Ordering::Acquire) {
            return Err(PlaybackError::Expired);
        }
        if candidate.key().is_some() {
            return Err(PlaybackError::InvalidMedia);
        }
        self.start_janitor();
        let _permit = self
            .inner
            .preparing
            .try_acquire()
            .map_err(|_| PlaybackError::Capacity)?;
        let guard = match policy {
            MediaNetworkPolicy::HostManaged => None,
            MediaNetworkPolicy::Allowlisted {
                domains,
                allow_loopback,
            } => Some(
                NetworkGuard::new(domains.clone(), *allow_loopback).map_err(media_network_error)?,
            ),
        };
        let url = parse_media_url(candidate.url())?;
        if let Some(guard) = &guard {
            guard.validate_url(&url).map_err(media_network_error)?;
        }
        timeout(Duration::from_secs(90), async {
            let session = HlsSession::prepare(
                self.inner.http.clone(),
                self.inner.fixture.clone(),
                guard,
                self.inner.closed.clone(),
                self.inner.budget.clone(),
                url,
            )
            .await?;
            let length = session.root_size()?;
            if self.inner.closed.load(Ordering::Acquire) {
                return Err(PlaybackError::Expired);
            }
            Ok(PreparedMedia {
                inner: Arc::new(Ready {
                    http: self.inner.http.clone(),
                    length,
                    kind: MediaKind::Hls,
                    codec: candidate.codec().into(),
                    bytes: Bytes::Hls(session),
                    valid: AtomicBool::new(true),
                    readers: AtomicUsize::new(0),
                    closed: self.inner.closed.clone(),
                    _budget: None,
                }),
            })
        })
        .await
        .unwrap_or(Err(PlaybackError::Timeout))
    }

    /// Issue a cryptographically random local token after preparation succeeded.
    pub fn publish(&self, prepared: PreparedMedia) -> Result<String, PlaybackError> {
        if !Arc::ptr_eq(&self.inner.closed, &prepared.inner.closed) {
            return Err(PlaybackError::InvalidInput);
        }
        if self.inner.closed.load(Ordering::Acquire)
            || !prepared.inner.valid.load(Ordering::Acquire)
        {
            return Err(PlaybackError::Expired);
        }
        let mut entries = self
            .inner
            .entries
            .lock()
            .map_err(|_| PlaybackError::Configuration)?;
        if self.inner.closed.load(Ordering::Acquire) {
            return Err(PlaybackError::Expired);
        }
        prune(&mut entries);
        if entries.len() >= MAX_HANDLES {
            let oldest = entries
                .iter()
                .filter(|(_, entry)| entry.resource.readers.load(Ordering::Acquire) == 0)
                .min_by_key(|(_, entry)| entry.accessed)
                .map(|(token, _)| token.clone())
                .ok_or(PlaybackError::Capacity)?;
            entries.remove(&oldest);
        }
        let token = token()?;
        if entries.contains_key(&token) {
            return Err(PlaybackError::Capacity);
        }
        let extension = match prepared.inner.kind {
            MediaKind::Mp4 => "",
            MediaKind::Hls => ".m3u8",
        };
        entries.insert(
            token.clone(),
            Entry {
                resource: prepared.inner,
                accessed: Instant::now(),
            },
        );
        self.inner.wake.notify_one();
        Ok(format!("/minireel-proxy/media/{token}{extension}"))
    }
    /// Resolve only a known opaque token. Invalid input cannot access network or filesystem paths.
    pub fn lease(&self, token: &str) -> Result<MediaLease, PlaybackError> {
        if !valid_token(token) || self.inner.closed.load(Ordering::Acquire) {
            return Err(PlaybackError::Expired);
        }
        let mut entries = self
            .inner
            .entries
            .lock()
            .map_err(|_| PlaybackError::Configuration)?;
        prune(&mut entries);
        let entry = entries.get_mut(token).ok_or(PlaybackError::Expired)?;
        entry.accessed = Instant::now();
        if !entry.resource.valid.load(Ordering::Acquire) {
            return Err(PlaybackError::Expired);
        }
        entry.resource.readers.fetch_add(1, Ordering::AcqRel);
        Ok(MediaLease {
            inner: entry.resource.clone(),
            token: token.into(),
        })
    }
    /// Read the live accounted bytes and currently reclaimable idle entries without mutating state.
    pub fn cache_usage(&self) -> PlaybackCacheUsage {
        let used_bytes = self.inner.budget.load(Ordering::Acquire);
        let Ok(entries) = self.inner.entries.lock() else {
            return PlaybackCacheUsage {
                used_bytes,
                reclaimable_entries: 0,
            };
        };
        PlaybackCacheUsage {
            used_bytes,
            reclaimable_entries: entries.values().filter(|entry| reclaimable(entry)).count() as u64,
        }
    }
    /// Reclaim only entries satisfying the same idle rule as the background janitor.
    pub fn clear_idle(&self) -> PlaybackCacheClearResult {
        let (removed_entries, usage) = match self.inner.entries.lock() {
            Ok(mut entries) => {
                let before = entries.len();
                entries.retain(|_, entry| !reclaimable(entry));
                let removed = (before - entries.len()) as u64;
                let usage = PlaybackCacheUsage {
                    used_bytes: self.inner.budget.load(Ordering::Acquire),
                    reclaimable_entries: entries.values().filter(|entry| reclaimable(entry)).count()
                        as u64,
                };
                (removed, usage)
            }
            Err(_) => (0, self.cache_usage()),
        };
        PlaybackCacheClearResult {
            removed_entries,
            usage,
        }
    }
    /// Idempotent ownership release; active readers retain their current resource until they end.
    pub fn release(&self, token: &str) -> Result<(), PlaybackError> {
        if valid_token(token) {
            self.inner
                .entries
                .lock()
                .map_err(|_| PlaybackError::Configuration)?
                .remove(token);
        }
        Ok(())
    }
    /// Stop new work and discard handles. In-flight owners are canceled by the playback service.
    pub fn close(&self) {
        self.inner.closed.store(true, Ordering::Release);
        self.inner.wake.notify_one();
        if let Ok(mut entries) = self.inner.entries.lock() {
            entries.clear();
        }
    }

    fn start_janitor(&self) {
        if self.inner.janitor.swap(true, Ordering::AcqRel) {
            return;
        }
        let store = Arc::downgrade(&self.inner);
        tokio::spawn(async move {
            loop {
                let Some(inner) = store.upgrade() else { break };
                if inner.closed.load(Ordering::Acquire) {
                    break;
                }
                let next = {
                    let Ok(mut entries) = inner.entries.lock() else {
                        break;
                    };
                    prune(&mut entries);
                    entries
                        .values()
                        .map(|e| IDLE.saturating_sub(e.accessed.elapsed()))
                        .min()
                        .unwrap_or(IDLE)
                        .max(Duration::from_secs(1))
                };
                let wake = inner.wake.clone();
                drop(inner);
                tokio::select! { _=tokio::time::sleep(next)=>{}, _=wake.notified()=>{} }
            }
        });
    }

    async fn incremental(
        &self,
        url: &Url,
        key: Option<[u8; 16]>,
        guard: Option<NetworkGuard>,
    ) -> Result<Option<PreparedMedia>, PlaybackError> {
        let transport = MediaTransport {
            http: &self.inner.http,
            guard: guard.as_ref(),
        };
        let (mut response, resolved_url) =
            request_range(transport, url, 0, PROBE - 1, None).await?;
        if matches!(response.status().as_u16(), 401 | 403) {
            return Err(PlaybackError::AccessDenied);
        }
        if response.status().as_u16() == 200 {
            return Ok(None);
        }
        if response.status().as_u16() != 206 {
            return Err(PlaybackError::Transport);
        }
        let etag = response
            .headers()
            .get(header::ETAG)
            .and_then(|h| h.to_str().ok())
            .filter(|s| strong_etag(s))
            .map(str::to_owned);
        let Some(etag) = etag else { return Ok(None) };
        let (start, end, length) = content_range(
            response
                .headers()
                .get(header::CONTENT_RANGE)
                .and_then(|s| s.to_str().ok())
                .ok_or(PlaybackError::InvalidMedia)?,
        )?;
        if length > MAX_FILE {
            return Err(PlaybackError::MediaTooLarge);
        }
        if start != 0 || end != (PROBE - 1).min(length - 1) {
            return Err(PlaybackError::InvalidMedia);
        }
        let mut prefix = exact_body(&mut response, (end + 1) as usize).await?;
        mp4::validate_ftyp(&prefix)?;
        let Some(init_end) = mp4::prefix_end(&prefix, length)? else {
            return Ok(None);
        };
        while prefix.len() < init_end {
            let start = prefix.len() as u64;
            let end = (init_end as u64 - 1).min(start + CHUNK as u64 - 1);
            prefix.extend_from_slice(
                &read_range(transport, &resolved_url, start, end, length, &etag).await?,
            );
        }
        prefix.truncate(init_end);
        let index = mp4::initialize(&mut prefix, 0, length, key.as_ref())?;
        let mut budget = Budget {
            total: self.inner.budget.clone(),
            bytes: 0,
        };
        budget.grow(
            prefix.len() as u64 + (index.samples.len() * std::mem::size_of::<mp4::Sample>()) as u64,
        )?;
        let codec = index.codec;
        Ok(Some(PreparedMedia {
            inner: Arc::new(Ready {
                http: self.inner.http.clone(),
                length,
                kind: MediaKind::Mp4,
                codec: codec.into(),
                bytes: Bytes::Range {
                    url: resolved_url,
                    etag,
                    prefix,
                    index,
                    key,
                    guard,
                },
                valid: AtomicBool::new(true),
                readers: AtomicUsize::new(0),
                closed: self.inner.closed.clone(),
                _budget: Some(budget),
            }),
        }))
    }

    async fn full(
        &self,
        url: &Url,
        key: Option<[u8; 16]>,
        guard: Option<NetworkGuard>,
    ) -> Result<PreparedMedia, PlaybackError> {
        let transport = MediaTransport {
            http: &self.inner.http,
            guard: guard.as_ref(),
        };
        let path = self.inner.directory.path.join(format!("{}.mp4", token()?));
        let owned = LocalFile {
            path: path.clone(),
            _directory: self.inner.directory.clone(),
        };
        let mut options = tokio::fs::OpenOptions::new();
        options.create_new(true).read(true).write(true);
        #[cfg(unix)]
        {
            options.mode(0o600);
        }
        let mut file = options
            .open(&path)
            .await
            .map_err(|_| PlaybackError::Storage)?;
        let (mut response, _) = media_response(transport, url, None, None).await?;
        if matches!(response.status().as_u16(), 401 | 403) {
            return Err(PlaybackError::AccessDenied);
        }
        if response.status().as_u16() != 200 {
            return Err(PlaybackError::Transport);
        }
        if response
            .headers()
            .get(header::CONTENT_ENCODING)
            .is_some_and(|v| v != "identity")
        {
            return Err(PlaybackError::InvalidMedia);
        }
        let declared = response.content_length();
        if declared.is_some_and(|n| n > MAX_FILE) {
            return Err(PlaybackError::MediaTooLarge);
        }
        let mut budget = Budget {
            total: self.inner.budget.clone(),
            bytes: 0,
        };
        let mut length = 0u64;
        while let Some(chunk) = response.chunk().await.map_err(network_error)? {
            if self.inner.closed.load(Ordering::Acquire) {
                return Err(PlaybackError::Expired);
            }
            if chunk.len() > CHUNK {
                return Err(PlaybackError::InvalidMedia);
            }
            if chunk.len() as u64 > MAX_FILE - length {
                return Err(PlaybackError::MediaTooLarge);
            }
            budget.grow(chunk.len() as u64)?;
            file.write_all(&chunk)
                .await
                .map_err(|_| PlaybackError::Storage)?;
            length += chunk.len() as u64;
        }
        if length == 0 || declared.is_some_and(|n| n != length) {
            return Err(PlaybackError::InvalidMedia);
        }
        file.flush().await.map_err(|_| PlaybackError::Storage)?;
        let (mut metadata, base) = read_metadata(&mut file, length).await?;
        let index = mp4::initialize(&mut metadata, base, length, key.as_ref())?;
        let codec = index.codec;
        file.seek(std::io::SeekFrom::Start(base))
            .await
            .map_err(|_| PlaybackError::Storage)?;
        file.write_all(&metadata)
            .await
            .map_err(|_| PlaybackError::Storage)?;
        if let Some(key) = key {
            let mut at = 0u64;
            while at < length {
                let size = (length - at).min(CHUNK as u64) as usize;
                let mut bytes = vec![0; size];
                file.seek(std::io::SeekFrom::Start(at))
                    .await
                    .map_err(|_| PlaybackError::Storage)?;
                file.read_exact(&mut bytes)
                    .await
                    .map_err(|_| PlaybackError::Storage)?;
                mp4::transform(&mut bytes, at, &index.samples, &key)?;
                file.seek(std::io::SeekFrom::Start(at))
                    .await
                    .map_err(|_| PlaybackError::Storage)?;
                file.write_all(&bytes)
                    .await
                    .map_err(|_| PlaybackError::Storage)?;
                at += size as u64;
            }
        }
        file.flush().await.map_err(|_| PlaybackError::Storage)?;
        drop(file);
        Ok(PreparedMedia {
            inner: Arc::new(Ready {
                http: self.inner.http.clone(),
                length,
                kind: MediaKind::Mp4,
                codec: codec.into(),
                bytes: Bytes::File(owned),
                valid: AtomicBool::new(true),
                readers: AtomicUsize::new(0),
                closed: self.inner.closed.clone(),
                _budget: Some(budget),
            }),
        })
    }
}

fn valid_token(token: &str) -> bool {
    token.len() == 64
        && token
            .bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}
fn token() -> Result<String, PlaybackError> {
    let mut bytes = [0u8; 32];
    SystemRandom::new()
        .fill(&mut bytes)
        .map_err(|_| PlaybackError::Configuration)?;
    Ok(bytes.iter().map(|b| format!("{b:02x}")).collect())
}
fn prune(entries: &mut HashMap<String, Entry>) {
    entries.retain(|_, entry| !reclaimable(entry));
}
fn reclaimable(entry: &Entry) -> bool {
    entry.resource.readers.load(Ordering::Acquire) == 0 && entry.accessed.elapsed() >= IDLE
}
fn network_error(error: reqwest::Error) -> PlaybackError {
    if error.is_timeout() {
        PlaybackError::Timeout
    } else {
        PlaybackError::Transport
    }
}
fn media_network_error(error: NetworkError) -> PlaybackError {
    match error {
        NetworkError::NetworkDenied => PlaybackError::NetworkDenied,
        NetworkError::Timeout => PlaybackError::Timeout,
        NetworkError::Transport | NetworkError::UpstreamHttp => PlaybackError::Transport,
        NetworkError::ResponseTooLarge => PlaybackError::MediaTooLarge,
        NetworkError::InvalidInput => PlaybackError::InvalidInput,
        _ => PlaybackError::Configuration,
    }
}
fn strong_etag(tag: &str) -> bool {
    tag.len() >= 2
        && tag.len() <= 256
        && tag.starts_with('"')
        && tag.ends_with('"')
        && tag[1..tag.len() - 1]
            .bytes()
            .all(|b| b == 0x21 || (0x23..=0x7e).contains(&b))
}
fn content_range(value: &str) -> Result<(u64, u64, u64), PlaybackError> {
    let invalid = PlaybackError::InvalidMedia;
    let value = value.strip_prefix("bytes ").ok_or(invalid)?;
    let (range, length) = value.split_once('/').ok_or(invalid)?;
    let (start, end) = range.split_once('-').ok_or(invalid)?;
    let number = |s: &str| {
        if s.is_empty() || !s.bytes().all(|b| b.is_ascii_digit()) {
            return Err(invalid);
        }
        s.parse::<u64>().map_err(|_| invalid)
    };
    let (start, end, length) = (number(start)?, number(end)?, number(length)?);
    if length == 0 || start > end || end >= length {
        return Err(invalid);
    }
    Ok((start, end, length))
}

#[derive(Clone, Copy)]
struct MediaTransport<'a> {
    http: &'a Client,
    guard: Option<&'a NetworkGuard>,
}

fn parse_media_url(value: &str) -> Result<Url, PlaybackError> {
    if value.is_empty() || value.len() > 16 * 1024 || value.chars().any(char::is_control) {
        return Err(PlaybackError::InvalidInput);
    }
    let url = Url::parse(value).map_err(|_| PlaybackError::InvalidInput)?;
    if url.scheme() != "https"
        || !url.username().is_empty()
        || url.password().is_some()
        || url.fragment().is_some()
        || url.host_str().is_none()
        || url.port_or_known_default().is_none()
    {
        return Err(PlaybackError::InvalidInput);
    }
    Ok(url)
}

async fn media_response(
    transport: MediaTransport<'_>,
    url: &Url,
    range: Option<(u64, u64)>,
    etag: Option<&str>,
) -> Result<(reqwest::Response, Url), PlaybackError> {
    let Some(guard) = transport.guard else {
        let response = send_media_request(transport.http, url, range, etag).await?;
        if (300..=399).contains(&response.status().as_u16()) {
            return Err(PlaybackError::Transport);
        }
        return Ok((response, url.clone()));
    };
    let deadline = Instant::now() + MEDIA_REQUEST_TIMEOUT;
    let mut current = url.clone();
    for redirect in 0..=MEDIA_REDIRECTS {
        let target = guard
            .resolve_target(&current)
            .await
            .map_err(media_network_error)?;
        let remaining = deadline
            .checked_duration_since(Instant::now())
            .ok_or(PlaybackError::Timeout)?;
        let client = guard
            .pinned_client(&current, target, remaining)
            .map_err(media_network_error)?;
        let response = send_media_request(&client, &current, range, etag).await?;
        let status = response.status().as_u16();
        if matches!(status, 301 | 302 | 303 | 307 | 308) {
            if redirect == MEDIA_REDIRECTS {
                return Err(PlaybackError::NetworkDenied);
            }
            let location = response
                .headers()
                .get(header::LOCATION)
                .and_then(|value| value.to_str().ok())
                .ok_or(PlaybackError::NetworkDenied)?;
            current = current
                .join(location)
                .map_err(|_| PlaybackError::NetworkDenied)?;
            continue;
        }
        if (300..=399).contains(&status) {
            return Err(PlaybackError::Transport);
        }
        return Ok((response, current));
    }
    Err(PlaybackError::NetworkDenied)
}

async fn send_media_request(
    http: &Client,
    url: &Url,
    range: Option<(u64, u64)>,
    etag: Option<&str>,
) -> Result<reqwest::Response, PlaybackError> {
    let mut request = http
        .get(url.clone())
        .header(header::ACCEPT_ENCODING, "identity");
    if let Some((start, end)) = range {
        request = request.header(header::RANGE, format!("bytes={start}-{end}"));
    }
    if let Some(etag) = etag {
        request = request.header(header::IF_RANGE, etag);
    }
    request.send().await.map_err(network_error)
}

async fn request_range(
    transport: MediaTransport<'_>,
    url: &Url,
    start: u64,
    end: u64,
    etag: Option<&str>,
) -> Result<(reqwest::Response, Url), PlaybackError> {
    media_response(transport, url, Some((start, end)), etag).await
}
async fn exact_body(
    response: &mut reqwest::Response,
    count: usize,
) -> Result<Vec<u8>, PlaybackError> {
    if count > CHUNK
        || response.content_length().is_some_and(|n| n != count as u64)
        || response
            .headers()
            .get(header::CONTENT_ENCODING)
            .is_some_and(|v| v != "identity")
    {
        return Err(PlaybackError::InvalidMedia);
    }
    let mut bytes = Vec::with_capacity(count);
    while let Some(chunk) = response.chunk().await.map_err(network_error)? {
        if chunk.len() > count - bytes.len() {
            return Err(PlaybackError::InvalidMedia);
        }
        bytes.extend_from_slice(&chunk);
    }
    if bytes.len() != count {
        return Err(PlaybackError::InvalidMedia);
    }
    Ok(bytes)
}
async fn read_range(
    transport: MediaTransport<'_>,
    url: &Url,
    start: u64,
    end: u64,
    length: u64,
    etag: &str,
) -> Result<Vec<u8>, PlaybackError> {
    let (mut response, _) = request_range(transport, url, start, end, Some(etag)).await?;
    if response.status().as_u16() != 206
        || response
            .headers()
            .get(header::ETAG)
            .and_then(|s| s.to_str().ok())
            != Some(etag)
    {
        return Err(PlaybackError::MediaChanged);
    }
    let range = content_range(
        response
            .headers()
            .get(header::CONTENT_RANGE)
            .and_then(|s| s.to_str().ok())
            .ok_or(PlaybackError::InvalidMedia)?,
    )?;
    if range != (start, end, length) {
        return Err(PlaybackError::MediaChanged);
    }
    exact_body(&mut response, (end - start + 1) as usize).await
}
/// One retry for a transient range failure. A CDN edge can truncate a body or rotate its ETag;
/// retrying once keeps that from surfacing to the player as a truncated media stream.
async fn read_range_with_retry(
    transport: MediaTransport<'_>,
    url: &Url,
    start: u64,
    end: u64,
    length: u64,
    etag: &str,
) -> Result<Vec<u8>, PlaybackError> {
    match read_range(transport, url, start, end, length, etag).await {
        Err(
            PlaybackError::Transport | PlaybackError::InvalidMedia | PlaybackError::MediaChanged,
        ) => {
            tokio::time::sleep(Duration::from_millis(120)).await;
            read_range(transport, url, start, end, length, etag).await
        }
        other => other,
    }
}
async fn read_metadata(file: &mut File, length: u64) -> Result<(Vec<u8>, u64), PlaybackError> {
    file.seek(std::io::SeekFrom::Start(0))
        .await
        .map_err(|_| PlaybackError::Storage)?;
    let mut first = [0; 16];
    file.read_exact(&mut first)
        .await
        .map_err(|_| PlaybackError::InvalidMedia)?;
    mp4::validate_ftyp(&first)?;
    let mut at = 0u64;
    let mut count = 0;
    while length.saturating_sub(at) >= 8 {
        count += 1;
        if count > 1_000_000 {
            return Err(PlaybackError::InvalidMedia);
        }
        file.seek(std::io::SeekFrom::Start(at))
            .await
            .map_err(|_| PlaybackError::Storage)?;
        let mut header = [0; 16];
        file.read_exact(&mut header[..8])
            .await
            .map_err(|_| PlaybackError::InvalidMedia)?;
        let size = u32::from_be_bytes(
            header[..4]
                .try_into()
                .map_err(|_| PlaybackError::InvalidMedia)?,
        );
        let (header_size, size) = match size {
            0 => (8, length - at),
            1 => {
                file.read_exact(&mut header[8..])
                    .await
                    .map_err(|_| PlaybackError::InvalidMedia)?;
                (
                    16,
                    u64::from_be_bytes(
                        header[8..]
                            .try_into()
                            .map_err(|_| PlaybackError::InvalidMedia)?,
                    ),
                )
            }
            n => (8, u64::from(n)),
        };
        if size < header_size || size > length - at {
            return Err(PlaybackError::InvalidMedia);
        }
        if &header[4..8] == b"moov" {
            if size > mp4::INIT_LIMIT as u64 {
                return Err(PlaybackError::InvalidMedia);
            }
            let mut bytes = vec![0; size as usize];
            file.seek(std::io::SeekFrom::Start(at))
                .await
                .map_err(|_| PlaybackError::Storage)?;
            file.read_exact(&mut bytes)
                .await
                .map_err(|_| PlaybackError::InvalidMedia)?;
            return Ok((bytes, at));
        }
        at += size;
    }
    Err(PlaybackError::InvalidMedia)
}

#[cfg(test)]
mod tests;
