//! Versioned external Provider manifest wire protocol.
mod manifest;
mod playback;

pub use manifest::{
    DeclarativeDetail, DeclarativeEpisode, DeclarativeMapping, DeclarativeOperations,
    DeclarativeSearch, HttpMethod, HttpTemplate, PluginFormat, PluginIdentity, PluginManifest,
    PluginPermissions, PluginProvider, PluginRoute,
};
pub use playback::{PluginPlaybackCandidate, PluginPlaybackReply};
