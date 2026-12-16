//! Public ranking query and result contracts.

use super::{ActorSummary, Drama};
use serde::{Deserialize, Serialize};
use utoipa::{IntoParams, ToSchema};

/// Identical strict decoding for HTTP and native official-ranking reads.
#[derive(Debug, Default, Deserialize, IntoParams)]
#[serde(deny_unknown_fields)]
#[into_params(parameter_in = Query)]
pub struct RankParams {
    /// Exact dynamic top-level selector, at most 256 control-free bytes.
    pub rank: Option<String>,
    /// Exact dynamic subrank, at most 256 control-free bytes.
    pub rank_sub: Option<String>,
    /// Exact dynamic panel selection, at most 256 control-free bytes.
    pub rank_panel: Option<String>,
    /// Consumed upstream offset, `0–100000`.
    #[serde(default)]
    pub offset: u32,
    /// Opaque session, at most 1024 control-free bytes.
    pub session_id: Option<String>,
    /// Up to 128 comma-separated exact series or actor IDs.
    pub shown: Option<String>,
}

/// One exact server-provided selector, without navigation schemas or styling.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
pub struct RankOption {
    /// Opaque dynamic selector identity; an empty value can represent the upstream default.
    pub id: String,
    /// Bounded public display label.
    pub label: String,
    /// Upstream default selection; page owners keep explicit user selection separately.
    pub selected: bool,
    /// Nested selector options in upstream order.
    #[schema(no_recursion)]
    pub children: Vec<RankOption>,
    /// Additional upstream panel groups.
    pub panels: Vec<RankPanel>,
}

/// A dynamic panel dimension attached to a ranking option.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
pub struct RankPanel {
    /// Exact bounded upstream dimension.
    pub r#type: String,
    /// Public group label.
    pub label: String,
    /// Ordered unique panel choices; no fabricated All option.
    #[schema(no_recursion)]
    pub options: Vec<RankOption>,
}

/// Tagged content prevents actor IDs being passed to drama playback.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum RankEntry {
    /// Supported drama summary, with no episode list.
    Drama {
        /// Existing public drama summary.
        drama: Drama,
    },
    /// Public actor profile; open its existing works endpoint.
    Actor {
        /// Existing public actor summary.
        actor: ActorSummary,
        /// Bounded public actor labels, without navigation or account state.
        tags: Vec<String>,
    },
}

/// A ranked entry with only public, explicitly supplied ranking labels.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
pub struct RankItem {
    /// Mutually exclusive drama or actor data.
    pub entry: RankEntry,
    /// Positive upstream rank, if supplied; never inferred from filtered rows.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub rank: Option<u32>,
    /// Bounded upstream heat/recommendation text, when available.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub heat: Option<String>,
    /// Explicit ranking label only; no heat-only tags or remote styling.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub badge: Option<String>,
}

/// One official ranking page, with service continuation independent of filtered entries.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
pub struct RankResult {
    /// Ordered unique supported summaries.
    pub items: Vec<RankItem>,
    /// Whether an advancing continuation exists.
    pub has_more: bool,
    /// Exact service offset; not computed from visible item count.
    pub next_offset: u32,
    /// Opaque upstream session, or the requested session if not repeated.
    pub session_id: String,
    /// Dynamic selector tree; empty when not supplied on continuation.
    pub ranks: Vec<RankOption>,
}
