//! Provider-neutral recommendation feed query and result contracts.

use super::Drama;
use serde::{Deserialize, Serialize};
use utoipa::{IntoParams, ToSchema};

/// Shared strict HTTP/native feed parameters. Values are opaque to the protocol layer.
#[derive(Debug, Default, Deserialize, IntoParams)]
#[serde(deny_unknown_fields)]
#[into_params(parameter_in = Query)]
pub struct FeedParams {
    /// Provider-defined channel label.
    pub channel: Option<String>,
    /// Provider-defined continuation offset, `0–100000`; not a drama count.
    #[serde(default)]
    pub offset: u32,
    /// Provider-native page token, where the provider uses one.
    pub feed_cell: Option<String>,
    /// Provider-native companion token, where the provider uses one.
    pub feed_plan: Option<String>,
    /// Opaque continuation session, at most 1024 control-free bytes.
    pub session_id: Option<String>,
    /// At most 128 comma-separated already-shown native identities.
    pub shown: Option<String>,
}

/// Aggregate parse counts only; never contain titles, identity or account data.
#[derive(Debug, Default, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
pub struct FeedDiagnostics {
    /// Total visited cells, including nonvideo cells.
    pub cells_seen: u32,
    /// Direct and nested video records considered.
    pub records_seen: u32,
    /// Valid playable records before identity deduplication.
    pub parsed: u32,
    /// Disabled, malformed or unsupported records.
    pub filtered: u32,
}

/// One anonymous feed page.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
pub struct FeedResult {
    /// Provider-defined channel label returned for the client's selection.
    pub channel: String,
    /// Unique ordered summaries without episode details.
    pub items: Vec<Drama>,
    /// Whether a valid next phase/page exists.
    pub has_more: bool,
    /// Provider-defined continuation offset.
    pub next_offset: u32,
    /// Opaque continuation session.
    pub session_id: String,
    /// Provider-native page token, or empty when the provider has no token.
    pub feed_cell: String,
    /// Provider-native companion token, or empty when the provider has no token.
    pub feed_plan: String,
    /// Aggregate diagnostics, independent of cursor advancement.
    pub diagnostics: FeedDiagnostics,
}
