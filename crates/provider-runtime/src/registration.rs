//! Complete Provider package assembly shared by built-in and external adapters.

use crate::{catalog::CatalogBackend, playback::PlaybackBackend, providers::ProviderDescriptor};
use std::sync::Arc;

/// One validated descriptor with its catalog and optional playback implementations.
#[derive(Clone)]
pub struct ProviderRegistration {
    descriptor: ProviderDescriptor,
    catalog: Arc<dyn CatalogBackend>,
    playback: Option<Arc<dyn PlaybackBackend>>,
    default_provider: bool,
}

impl ProviderRegistration {
    /// Register catalog support without claiming playback.
    pub fn new(descriptor: ProviderDescriptor, catalog: Arc<dyn CatalogBackend>) -> Self {
        Self {
            descriptor,
            catalog,
            playback: None,
            default_provider: false,
        }
    }

    /// Attach playback to the same immutable Provider registration.
    pub fn with_playback(mut self, playback: Arc<dyn PlaybackBackend>) -> Self {
        self.playback = Some(playback);
        self
    }

    /// Resolve omitted legacy Provider identity to this Provider.
    pub fn with_default_provider(mut self) -> Self {
        self.default_provider = true;
        self
    }

    /// Provider metadata and declared capabilities.
    pub fn descriptor(&self) -> &ProviderDescriptor {
        &self.descriptor
    }

    /// Catalog implementation owned by this Provider package.
    pub fn catalog(&self) -> Arc<dyn CatalogBackend> {
        self.catalog.clone()
    }

    /// Playback implementation owned by this Provider package, when declared.
    pub fn playback(&self) -> Option<Arc<dyn PlaybackBackend>> {
        self.playback.clone()
    }

    /// Whether absent Provider identity resolves to this registration.
    pub fn is_default_provider(&self) -> bool {
        self.default_provider
    }
}

/// Complete Provider package set assembled before the host becomes ready.
pub type ProviderRegistrations = Vec<ProviderRegistration>;
