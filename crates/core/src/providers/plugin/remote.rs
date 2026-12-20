//! Versioned remote Provider protocol payloads exchanged over HTTPS.
use crate::{catalog::Drama, playback::CodecMode};
use serde::{Deserialize, Serialize};

/// Version of the remote Provider service protocol accepted by this host.
pub const PLUGIN_REMOTE_PROTOCOL_VERSION: u32 = 1;

/// Operation requested from a remote Provider service.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum PluginRemoteOperation {
    /// Search one bounded page.
    Search,
    /// Read series detail, optionally including ordered episodes.
    Detail,
    /// Read ordered episodes for one series when detail omits them.
    Episodes,
    /// Resolve one episode to media candidates.
    PlaybackResolve,
}

/// Wrapper for one host-to-service protocol request.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct PluginRemoteRequest<P> {
    /// Host protocol version understood by both sides.
    pub protocol_version: u32,
    /// Stable Provider namespace bound to the route.
    pub provider_id: String,
    /// Requested protocol operation.
    pub operation: PluginRemoteOperation,
    /// Operation-specific bounded request payload.
    pub payload: P,
}

/// Catalog search request payload.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct PluginSearchPayload {
    /// Trimmed search term.
    pub query: String,
    /// Provider-issued continuation from a previous page, if any.
    pub cursor: Option<String>,
}

/// Catalog detail request payload.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct PluginDetailPayload {
    /// Exact Provider-native series ID.
    pub series_id: String,
    /// Optional content family supplied by the caller.
    pub content_type: Option<String>,
}

/// Ordered episode request payload.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct PluginEpisodesPayload {
    /// Exact Provider-native series ID.
    pub series_id: String,
}

/// Playback resolution request payload.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct PluginPlaybackPayload {
    /// Exact Provider-native series ID.
    pub series_id: String,
    /// Exact Provider-native episode ID.
    pub video_id: String,
    /// Content family supplied by the caller.
    pub content_type: String,
    /// Normalized requested resolution label, or empty for automatic selection.
    pub quality: String,
    /// Decoder capability profile selected by the host.
    pub codec_mode: CodecMode,
}

/// Successful or failed remote call envelope.
#[derive(Clone, Debug, PartialEq, Eq, Deserialize)]
pub struct PluginRemoteEnvelope<T> {
    /// Whether `data` carries a normalized result.
    pub ok: bool,
    /// Operation-specific normalized result.
    pub data: Option<T>,
    /// Sanitized failure when `ok` is false.
    pub error: Option<PluginRemoteError>,
}

/// Stable service failure without raw upstream payloads.
#[derive(Clone, Debug, PartialEq, Eq, Deserialize)]
pub struct PluginRemoteError {
    /// Stable error category.
    #[serde(default)]
    pub code: String,
    /// Whether retrying the same operation can be useful.
    #[serde(default)]
    pub retryable: bool,
}

/// Normalized catalog search page returned by a remote service.
#[derive(Clone, Debug, PartialEq, Eq, Deserialize)]
pub struct PluginSearchPage {
    /// Ordered Provider-local items.
    pub items: Vec<Drama>,
    /// Whether another page is available.
    pub has_more: bool,
    /// Provider-private continuation for the next page.
    pub next_cursor: Option<String>,
}

/// Ordered episodes returned by the dedicated `episodes` operation.
#[derive(Clone, Debug, PartialEq, Eq, Deserialize)]
pub struct PluginEpisodesReply {
    /// Ordered Provider-local episode identities.
    pub items: Vec<crate::catalog::Episode>,
}
