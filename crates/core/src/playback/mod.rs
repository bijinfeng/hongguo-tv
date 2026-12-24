//! Playback wire contracts.

use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

/// Media container understood by the playback protocol.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum MediaKind {
    /// Progressive MP4 delivered by the host.
    Mp4,
    /// HLS playlist and segments; delivery support is host-dependent.
    Hls,
}

/// Finite capability profiles, never an arbitrary upstream codec parameter.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum CodecMode {
    /// Host's ordinary supported codecs.
    Default,
    /// Host chooses hardware or software decoding.
    Auto,
    /// Host supports software decoding of ordinary AVC/HEVC.
    Software,
}

/// Prepared local resource; never contains upstream addresses, keys or device IDs.
#[derive(Clone, Debug, Default, Serialize, Deserialize, ToSchema)]
pub struct PlayInfo {
    /// Provider namespace retained with the resolved episode.
    pub provider_id: String,
    /// Same-service opaque media route.
    pub path: String,
    /// Selected episode video ID.
    pub vid: String,
    /// Actual media codec; vendor bytevc2 is not supported.
    pub video_codec: String,
    /// Actual selected resolution.
    pub quality: String,
    /// Distinct resolutions available from this accepted source.
    pub qualities: Vec<String>,
    /// Complete representation bytes when the host knows one bounded total length.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub content_length_bytes: Option<u64>,
}
