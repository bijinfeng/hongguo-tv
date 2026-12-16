use super::{HongguoPlaybackBackend, PlaybackClient, PlaybackError, PlaybackRequest};
use hongguo_media::{MediaLease, MediaStore};
use hongguo_provider_runtime::playback::PlaybackBackend;
use std::{path::Path, sync::Arc};

/// Compatibility facade for hosts that only assemble the built-in hongguo Provider.
#[derive(Clone)]
pub struct PlaybackService {
    inner: hongguo_playback_host::PlaybackService,
}

impl PlaybackService {
    /// Initialize an anonymous resolver and its private app-owned media store.
    pub fn new(app_state: &Path) -> Result<Self, PlaybackError> {
        Ok(Self::with_services(
            PlaybackClient::new()?,
            MediaStore::new(app_state)?,
        ))
    }

    /// Assemble already initialized services; tests inject explicit loopback transports.
    pub fn with_services(client: PlaybackClient, media: MediaStore) -> Self {
        let backend: Arc<dyn PlaybackBackend> = Arc::new(HongguoPlaybackBackend::new(client));
        Self {
            inner: hongguo_playback_host::PlaybackService::with_backend(backend, media),
        }
    }

    /// Resolve only a validated selection through the built-in Provider.
    pub async fn resolve(
        &self,
        request: &PlaybackRequest,
    ) -> Result<crate::playback::PlayInfo, PlaybackError> {
        self.inner.resolve(request).await
    }

    /// Borrow only a ready local handle.
    pub fn lease(&self, token: &str) -> Result<MediaLease, PlaybackError> {
        self.inner.lease(token)
    }

    /// Idempotently release one caller's opaque handle.
    pub fn release(&self, token: &str) -> Result<(), PlaybackError> {
        self.inner.release(token)
    }

    /// Cancel every pending job and stop new resolution and media reads.
    pub fn close(&self) {
        self.inner.close();
    }
}

#[cfg(test)]
mod tests;
