//! Shared HTTP transport and external-Provider network boundaries.

/// Shared bounded HTTP client construction.
pub mod http;
/// Allowlisted external-provider request boundary.
pub mod provider;

pub use http::client_builder;
pub use provider::{NetworkGuard, NetworkMethod, NetworkRequest, NetworkResponse};
