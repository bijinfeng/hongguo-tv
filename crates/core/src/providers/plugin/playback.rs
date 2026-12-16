use crate::playback::MediaKind;
use serde::{Deserialize, Serialize};

/// Media candidates returned by a remote `playback_resolve` operation.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct PluginPlaybackReply {
    /// Provider that produced every candidate.
    pub provider_id: String,
    /// Exact selected series identity.
    pub series_id: String,
    /// Exact selected episode identity.
    pub video_id: String,
    /// Ordered host-validated candidates.
    pub candidates: Vec<PluginPlaybackCandidate>,
}

/// One media address returned across the plugin protocol.
///
/// URLs are host-private protocol data and must never be copied into client responses.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct PluginPlaybackCandidate {
    /// Container delivered by the candidate.
    pub kind: MediaKind,
    /// Absolute HTTPS media address.
    pub url: String,
    /// Optional exact resolution label such as `720P`.
    pub quality: Option<String>,
    /// Optional ordinary codec hint (`h264` or `hevc`); preparation verifies the bytes.
    pub codec: Option<String>,
}
