//! Platform-independent domain rules and services. No NSH or host UI state.
pub mod account;
pub mod catalog;
pub mod diagnostic;
mod http;
pub mod library;
pub mod media;
pub mod playback;
pub mod radar;
pub mod watch_statistics;

use serde::Serialize;
use utoipa::ToSchema;

/// Implemented capabilities, shared by every transport.
#[derive(Debug, Serialize, ToSchema)]
#[non_exhaustive]
pub struct Capabilities {
    /// Real content search is available.
    pub search: bool,
    /// Real media resolution and streaming are available.
    pub playback: bool,
    /// Persistent account and history are available.
    pub account: bool,
    /// Persistent guest history is attached by the host.
    pub history: bool,
}

impl Default for Capabilities {
    fn default() -> Self {
        Self {
            search: true,
            playback: false,
            account: false,
            history: false,
        }
    }
}

/// Runtime readiness is separate from content migration progress.
#[derive(Debug, Serialize, ToSchema)]
#[non_exhaustive]
pub struct CoreStatus {
    /// Version of the wire contract.
    pub api_version: String,
    /// Build version.
    pub version: String,
    /// Available product functions.
    pub capabilities: Capabilities,
}

impl Default for CoreStatus {
    fn default() -> Self {
        Self {
            api_version: "v1".into(),
            version: env!("CARGO_PKG_VERSION").into(),
            capabilities: Capabilities::default(),
        }
    }
}
