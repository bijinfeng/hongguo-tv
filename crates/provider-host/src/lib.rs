//! Provider registry assembly and lifecycle orchestration.
//!
//! This crate composes concrete adapters without making `hongguo-core` depend on them.

mod cursor;
mod service;

pub use service::{ProviderService, normalize_provider_id};

#[cfg(test)]
mod tests;
