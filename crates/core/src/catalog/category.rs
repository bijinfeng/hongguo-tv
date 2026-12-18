//! Public category query and result contracts.

use super::Drama;
use serde::{Deserialize, Serialize};
use utoipa::{IntoParams, ToSchema};

/// Identical query decoding for HTTP and native; explicit empty filters mean all.
#[derive(Debug, Clone, Default, Deserialize, IntoParams)]
#[serde(deny_unknown_fields)]
#[into_params(parameter_in = Query)]
pub struct CategoryParams {
    /// Provider-defined category path.
    pub path: Option<String>,
    /// Provider-defined continuation offset, `0–100000`.
    #[serde(default)]
    pub offset: u32,
    /// Opaque continuation session, at most 1024 bytes without controls.
    pub session_id: Option<String>,
    /// Up to 128 comma-separated already-shown native identities.
    pub shown: Option<String>,
    /// Provider-defined selector flag.
    pub selectors: Option<String>,
    /// Provider-defined content-family selector.
    pub genre: Option<String>,
    /// Provider-defined theme selector.
    pub category_dim_theme: Option<String>,
    /// Provider-defined role selector.
    pub category_dim_role: Option<String>,
    /// Provider-defined epoch selector.
    pub category_dim_epoch: Option<String>,
    /// Provider-defined sorting selector.
    pub sort: Option<String>,
    /// Provider-defined audience selector.
    pub gender: Option<String>,
    /// Provider-defined online-time selector.
    pub online_time: Option<String>,
    /// Provider-defined completion-state selector.
    pub creation_status: Option<String>,
}

/// Provider-supplied selector option; an empty selection is represented by the caller's All action.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
pub struct CategoryFilterOption {
    /// Exact allowlisted protocol value.
    pub id: String,
    /// Bounded public display name; empty for fixed options clients localize by id.
    pub label: String,
}

/// One provider-supplied selector dimension, preserving its source order.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
pub struct CategoryFilterRow {
    /// One of the eight supported protocol filter kinds.
    pub r#type: String,
    /// Display label; empty when clients derive it from the stable type.
    pub label: String,
    /// Ordered unique nonempty supported options.
    pub options: Vec<CategoryFilterOption>,
}

/// One bounded category page; its cursor is independent of website search pagination.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
pub struct CategoryResult {
    /// Unique supported summaries, never episode details.
    pub items: Vec<Drama>,
    /// Whether another advancing upstream page exists.
    pub has_more: bool,
    /// Upstream offset, with the fixed reference fallback only when absent/zero.
    pub next_offset: u32,
    /// Opaque continuation context; empty when not supplied.
    pub session_id: String,
    /// Selector rows only when requested.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub filters: Option<Vec<CategoryFilterRow>>,
}
