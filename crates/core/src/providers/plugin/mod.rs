//! Versioned external Provider manifest wire protocol.
mod manifest;
mod playback;
mod remote;

pub use manifest::{
    DeclarativeDetail, DeclarativeEpisode, DeclarativeMapping, DeclarativeOperations,
    DeclarativePlayback, DeclarativePlaybackMapping, DeclarativeSearch, HttpMethod, HttpTemplate,
    PluginFormat, PluginIdentity, PluginManifest, PluginPermissions, PluginProvider, PluginRoute,
};
pub use playback::{PluginPlaybackCandidate, PluginPlaybackReply};
pub use remote::{
    PLUGIN_REMOTE_PROTOCOL_VERSION, PluginDetailPayload, PluginEpisodesPayload,
    PluginEpisodesReply, PluginPlaybackPayload, PluginRemoteEnvelope, PluginRemoteError,
    PluginRemoteOperation, PluginRemoteRequest, PluginSearchPage, PluginSearchPayload,
};
