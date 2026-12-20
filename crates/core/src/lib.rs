//! Provider protocol and domain wire contracts.
//!
//! Concrete HTTP clients, parsers, persistence, media I/O, validation and platform adapters
//! live in implementation crates. This crate must remain data-only.
pub mod account;
pub mod catalog;
pub mod library;
pub mod playback;
pub mod providers;

use providers::ProviderDescriptor;
use serde::Serialize;
use utoipa::ToSchema;

/// Implemented capabilities, shared by every transport.
#[derive(Debug, Serialize, ToSchema)]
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

/// Runtime readiness is separate from content migration progress.
#[derive(Debug, Serialize, ToSchema)]
pub struct CoreStatus {
    /// Version of the wire contract.
    pub api_version: String,
    /// Build version.
    pub version: String,
    /// Available product functions.
    pub capabilities: Capabilities,
    /// Provider facts from the attached registry; empty before one is assembled.
    #[serde(default)]
    pub providers: Vec<ProviderDescriptor>,
}
