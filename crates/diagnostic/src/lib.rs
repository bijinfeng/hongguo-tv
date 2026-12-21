//! Read-only production diagnostics over the real provider and media paths.

pub use hongguo_media as media;
pub use hongguo_provider_hongguo::{catalog, playback};

include!("diagnostic_impl.rs");

#[cfg(test)]
mod tests;
