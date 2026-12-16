use crate::catalog::Drama;
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

/// Version of the Provider descriptor/plugin protocol understood by this host.
pub const PROVIDER_PROTOCOL_VERSION: u32 = 1;

/// Content families that can cross a provider, storage or page boundary.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum ContentKind {
    /// A series or drama.
    Series,
    /// An episode or video belonging to a series.
    Episode,
    /// A public actor.
    Actor,
}

/// Provider-qualified opaque identity. The same native value under two providers differs.
#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct ContentRef {
    /// Stable Provider namespace.
    pub provider_id: String,
    /// Content family.
    pub kind: ContentKind,
    /// Exact Provider-native string, never coerced through a number.
    pub native_id: String,
}

/// Capabilities backed by at least one usable route in the selected snapshot.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(default, deny_unknown_fields)]
pub struct ProviderCapabilities {
    /// Series detail and ordered episodes.
    pub detail: bool,
    /// Ordered episodes are exposed with detail.
    pub episodes: bool,
    /// An episode can be resolved to host-owned media.
    pub playback_resolve: bool,
    /// Provider-scoped search.
    pub search: bool,
    /// Category, feed, ranking or calendar browsing.
    pub browse: bool,
    /// Typed search suggestions.
    pub suggestions: bool,
    /// Season relationships remain inside the Provider.
    pub seasons: bool,
    /// Ranking lists.
    pub rankings: bool,
    /// Release calendar and new-series lists.
    pub calendar: bool,
    /// Provider account capability; never inferred from catalog access.
    pub account: bool,
    /// Explicit share-link resolution.
    pub share_resolve: bool,
}

/// Route family inside one Provider; routes never create another content namespace.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum ProviderRouteKind {
    /// Public website.
    Web,
    /// Public app protocol.
    App,
    /// A trusted SDK-adapter route.
    Sdk,
    /// A remote Provider service.
    Remote,
    /// Declarative HTTP mappings.
    Declarative,
}

/// One ordered data route inside a Provider.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct RouteDescriptor {
    /// Stable route ID such as `vendor.app`.
    pub route_id: String,
    /// Route family.
    pub kind: ProviderRouteKind,
    /// Lower values are attempted first.
    pub priority: u16,
    /// A disabled route is never used for new work.
    pub enabled: bool,
}

/// Signature/trust state shown without exposing credentials.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum ProviderTrust {
    /// Compiled with the host.
    Builtin,
    /// Signature verified and publisher continuity confirmed.
    Verified,
    /// Development plugin admitted only by explicit debug mode.
    Unsigned,
    /// Validation failed or the signing key changed without consent.
    Untrusted,
}

/// Public Provider metadata; secrets and route internals never belong here.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct ProviderDescriptor {
    /// Stable Provider namespace.
    pub provider_id: String,
    /// Human-facing source name, never a route or native ID.
    pub display_name: String,
    /// Host protocol version accepted by this Provider.
    pub protocol_version: u32,
    /// Whether new search, browse and playback work may select it.
    pub enabled: bool,
    /// Signature/trust state.
    pub trust: ProviderTrust,
    /// Plugin or adapter publisher; built-in is the host.
    pub publisher: String,
    /// Provider adapter/package version.
    pub version: String,
    /// Honest capability facts.
    pub capabilities: ProviderCapabilities,
    /// Ordered routes declared under this Provider.
    pub routes: Vec<RouteDescriptor>,
}

/// Successful Provider listing.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
pub struct ProviderList {
    /// Deterministic host order, then stable Provider ID.
    pub providers: Vec<ProviderDescriptor>,
}

/// Local, non-secret information used by the content-source settings panel.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct ProviderPluginInfo {
    /// Public Provider metadata.
    pub provider: ProviderDescriptor,
    /// Whether the Provider is compiled into the host.
    pub builtin: bool,
    /// Whether the Provider has a local install record.
    pub installed: bool,
    /// Whether the user still has to approve the current permission set.
    pub pending_consent: bool,
    /// SHA-256 fingerprint of the plugin signing key.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub fingerprint: Option<String>,
    /// Host-enforced network allowlist, without secrets.
    pub network_domains: Vec<String>,
    /// Stable permission identifiers shown before enablement.
    pub permissions: Vec<String>,
    /// Last sanitized assembly failure, if this Provider has one.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub last_error: Option<ProviderFailure>,
}

/// Explicit plugin lifecycle operation accepted by the local host.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum ProviderPluginAction {
    /// Verify and install a signed manifest; installation never enables it.
    Install,
    /// Replace an installed manifest after signature/key continuity checks.
    Update,
    /// Enable a Provider after permission consent.
    Enable,
    /// Stop all new work for a Provider while retaining its local history.
    Disable,
    /// Remove the install record while retaining provider-labelled history.
    Remove,
}

/// One bounded local plugin lifecycle request.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct ProviderPluginChange {
    /// Operation to perform.
    pub action: ProviderPluginAction,
    /// Target Provider; inferred from the manifest for install/update when omitted.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub provider_id: Option<String>,
    /// Raw signed manifest bytes, encoded as JSON text.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub manifest: Option<String>,
    /// Detached Ed25519 signature, base64 or base64url.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub signature: Option<String>,
    /// Consent to the manifest's current permission hash.
    #[serde(default)]
    pub approve_permissions: bool,
    /// Consent to a changed signing key during an update.
    #[serde(default)]
    pub approve_key_change: bool,
}

/// Result of one local plugin lifecycle operation.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct ProviderPluginChangeResult {
    /// Stable Provider namespace affected by the operation.
    pub provider_id: String,
    /// Whether the install record was removed.
    pub removed: bool,
    /// Current local metadata; omitted after a successful removal.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub provider: Option<ProviderPluginInfo>,
}

/// Stable sanitized group failure.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct ProviderFailure {
    /// Stable machine code.
    pub code: String,
    /// Human-readable recovery message.
    pub message: String,
    /// Whether a retry of the same group/cursor can be useful.
    pub retryable: bool,
}

/// One Provider result group.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct AggregateSearchGroup {
    /// Stable Provider namespace.
    pub provider_id: String,
    /// Human-facing source name.
    pub display_name: String,
    /// Diagnostic route ID; never a user-facing source label.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub route_id: Option<String>,
    /// Provider-local ordered items.
    pub items: Vec<Drama>,
    /// Whether this group can append another page.
    pub has_more: bool,
    /// Host-only continuation token; send back unchanged for this exact group.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub next_cursor: Option<String>,
    /// Honest group state.
    pub state: ProviderGroupState,
    /// Sanitized failure when `state` is not `ok`.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub error: Option<ProviderFailure>,
}

/// Group-level state, independent from peers.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum ProviderGroupState {
    /// Successful, including a legitimate empty page.
    Ok,
    /// The selected Provider does not implement the requested capability.
    Unsupported,
    /// The Provider failed for this request.
    Failed,
}

/// Aggregate outcome; all-provider failure is never an ordinary empty success.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum AggregateSearchState {
    /// Every selected group succeeded.
    Ok,
    /// At least one group succeeded and at least one failed/was unsupported.
    Partial,
    /// No group produced a successful page.
    Failed,
}

/// Aggregated search response with Provider-local continuation.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct AggregateSearchResult {
    /// Provider groups in deterministic selection order.
    pub groups: Vec<AggregateSearchGroup>,
    /// Aggregate state, including the explicit all-failed case.
    pub state: AggregateSearchState,
}
