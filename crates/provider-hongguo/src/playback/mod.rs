//! Hongguo playback identity, signing, model parsing and source negotiation.

mod backend;
mod identity;
mod model;
mod protocol;
mod provider;
mod public_catalog;
mod public_category;
mod public_plan;
mod public_search;
mod public_seasons;
mod public_sign;
mod service;
mod sign;
mod sign_v5;

pub use backend::HongguoPlaybackBackend;
pub use hongguo_core::playback::*;
pub use hongguo_provider_runtime::playback::MediaRepresentation as Representation;
pub use hongguo_provider_runtime::playback::*;
pub use identity::PlaybackClient;
pub use model::{PlaybackModel, parse_model};
pub use provider::PlaybackSource;
pub use service::PlaybackService;

fn valid_playback_id(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 32
        && value.bytes().all(|byte| byte.is_ascii_digit())
        && value.bytes().any(|byte| byte != b'0')
}

/// Reject identities or content families the hongguo resolver cannot prove.
pub(crate) fn validate_request(request: &PlaybackRequest) -> Result<(), PlaybackError> {
    if request.provider_id() != crate::PROVIDER_ID {
        return Err(PlaybackError::UnsupportedProvider);
    }
    if !valid_playback_id(request.series_id()) || !valid_playback_id(request.vid()) {
        return Err(PlaybackError::InvalidInput);
    }
    if !matches!(request.content_type(), "" | "1" | "7" | "1004") {
        return Err(PlaybackError::UnsupportedContent);
    }
    Ok(())
}

/// Every supported hongguo content family resolves through the default playback family.
pub(crate) fn playback_content_type(_request: &PlaybackRequest) -> &'static str {
    "1004"
}

#[cfg(test)]
mod tests;
