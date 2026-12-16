//! Concrete external Provider adapters and host-owned plugin storage.
//!
//! The versioned manifest, permission and trust protocol remains in `hongguo-core`.

mod backend;
mod manifest;
mod store;
mod xml;

pub use backend::PluginBackend;
pub use manifest::{PluginManifestExt, fingerprint, verify_manifest};
pub use store::{LoadedPlugin, PluginStore};
