use crate::providers::ProviderCapabilities;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
/// Versioned signed description of one external Provider package.
pub struct PluginManifest {
    /// Manifest schema version; `1` is catalog-only and `2` adds declarative playback.
    pub manifest_version: u32,
    /// Public Provider identity and capabilities.
    pub provider: PluginProvider,
    /// Publisher, version, signing key and host compatibility.
    pub plugin: PluginIdentity,
    /// Explicit user-visible authority requested by the plugin.
    pub permissions: PluginPermissions,
    /// Ordered read routes implemented by the plugin.
    pub routes: Vec<PluginRoute>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
/// Public Provider identity declared by a plugin manifest.
pub struct PluginProvider {
    /// Stable lowercase Provider namespace.
    pub provider_id: String,
    /// Human-facing source name.
    pub display_name: String,
    /// Capability truth implemented by this package.
    pub capabilities: ProviderCapabilities,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
/// Publisher continuity and host protocol information.
pub struct PluginIdentity {
    /// Package semantic version.
    pub version: String,
    /// Human-facing publisher name.
    pub publisher: String,
    /// Base64-encoded Ed25519 public key.
    pub public_key: String,
    /// Oldest compatible host protocol version.
    pub host_protocol_min: u32,
    /// Newest compatible host protocol version.
    pub host_protocol_max: u32,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
/// Explicit authority a user must approve before enabling a plugin.
pub struct PluginPermissions {
    /// Exact or wildcard DNS names the host may contact.
    pub network_domains: Vec<String>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
/// One bounded data route executed by the host.
pub enum PluginRoute {
    /// Versioned remote Provider service.
    Remote {
        /// Stable route ID namespaced under the Provider.
        route_id: String,
        /// Lower values are attempted first.
        priority: u16,
        /// Fixed HTTPS service base URL.
        base_url: String,
    },
    /// Host-executed HTTP templates without local executable code.
    Declarative {
        /// Stable route ID namespaced under the Provider.
        route_id: String,
        /// Lower values are attempted first.
        priority: u16,
        /// Catalog and playback mappings implemented by this route.
        operations: Box<DeclarativeOperations>,
    },
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
/// Operations exposed by one declarative route.
pub struct DeclarativeOperations {
    /// Optional bounded search mapping.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub search: Option<DeclarativeSearch>,
    /// Optional bounded detail and episode mapping.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub detail: Option<DeclarativeDetail>,
    /// Optional bounded playback-candidate mapping.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub playback: Option<DeclarativePlayback>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
/// Declarative search request and response mapping.
pub struct DeclarativeSearch {
    /// Allowlisted HTTP request template.
    pub request: HttpTemplate,
    /// JSON or XML field mapping.
    pub response: DeclarativeMapping,
    /// Optional path to a boolean continuation flag.
    pub has_more: Option<String>,
    /// Optional path to the next Provider cursor.
    pub next_cursor: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
/// Declarative detail request and response mapping.
pub struct DeclarativeDetail {
    /// Allowlisted HTTP request template.
    pub request: HttpTemplate,
    /// JSON or XML field mapping.
    pub response: DeclarativeMapping,
    /// Optional episode list mapping.
    pub episodes: Option<DeclarativeEpisode>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
/// Field paths used to normalize one Provider response.
pub struct DeclarativeMapping {
    /// Response format.
    pub format: PluginFormat,
    /// Path to the item array or object.
    pub items: String,
    /// Path to the Provider-native series ID.
    pub series_id: String,
    /// Path to the display title.
    pub title: String,
    /// Optional path to a public cover URL.
    pub cover: Option<String>,
    /// Optional path to a plain description.
    pub intro: Option<String>,
    /// Optional path to an episode count.
    pub episode_count: Option<String>,
    /// Optional path to a content family.
    pub content_type: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
/// Field paths used to normalize ordered episodes.
pub struct DeclarativeEpisode {
    /// Path to the episode array.
    pub items: String,
    /// Path to the Provider-native video ID.
    pub video_id: String,
    /// Optional path to the episode title.
    pub title: Option<String>,
    /// Optional path to the one-based index.
    pub index: Option<String>,
    /// Optional path to the locked state.
    pub locked: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
/// Declarative playback request and candidate-array mapping.
pub struct DeclarativePlayback {
    /// Allowlisted HTTP request template.
    pub request: HttpTemplate,
    /// JSON or XML response paths for identity and media candidates.
    pub response: DeclarativePlaybackMapping,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
/// Response paths used to normalize one provider-owned playback result.
pub struct DeclarativePlaybackMapping {
    /// Response format.
    pub format: PluginFormat,
    /// Path to the candidate array or single candidate object.
    pub items: String,
    /// Root-relative path to the Provider-native series ID.
    pub series_id: String,
    /// Root-relative path to the Provider-native video ID.
    pub video_id: String,
    /// Candidate-relative path to the media URL.
    pub url: String,
    /// Optional candidate-relative path to `mp4` or `hls`; omitted means `mp4`.
    pub media_kind: Option<String>,
    /// Optional candidate-relative path to an exact resolution label.
    pub quality: Option<String>,
    /// Optional candidate-relative path to a codec hint.
    pub codec: Option<String>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
/// Supported declarative response formats.
pub enum PluginFormat {
    /// JSON field mapping.
    Json,
    /// XML converted to the same bounded tree shape.
    Xml,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
/// HTTP methods a declarative route may request.
pub enum HttpMethod {
    /// Read-only request.
    Get,
    /// JSON or XML query request.
    Post,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
/// Bounded request template owned and validated by the host.
pub struct HttpTemplate {
    /// Restricted request method.
    pub method: HttpMethod,
    /// Allowlisted URL template with named placeholders.
    pub url: String,
    /// Restricted request headers.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub headers: BTreeMap<String, String>,
    /// Optional templated request body.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub body: Option<String>,
}
