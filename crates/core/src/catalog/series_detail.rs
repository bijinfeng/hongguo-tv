//! Public series-detail contracts.

use super::Drama;
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

/// Displayable cast member; a missing or conflicting identity never becomes a works link.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
pub struct SeriesActor {
    /// Stable Provider namespace for this actor identity.
    #[serde(default)]
    pub provider_id: String,
    /// Exact actor identity, only when every supplied alias is valid and agrees.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(
        nullable = false,
        min_length = 1,
        max_length = 32,
        pattern = "^[0-9]*[1-9][0-9]*$"
    )]
    pub actor_id: Option<String>,
    /// Nonempty bounded public name.
    #[schema(min_length = 1, max_length = 100)]
    pub name: String,
    /// Approved public HTTPS avatar, or an empty string for the neutral fallback.
    #[schema(max_length = 2048)]
    pub avatar: String,
}

/// Full anonymous detail. Extensions are separate from summaries and persistent history.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
pub struct SeriesDetail {
    /// Compatible flat drama fields and ordered episodes.
    #[serde(flatten)]
    pub drama: Drama,
    /// Cast in source order; an empty list means no supported public cast was supplied.
    #[schema(max_items = 2048)]
    pub actors: Vec<SeriesActor>,
    /// Unique source-ordered summaries, excluding the requested drama and episode payloads.
    #[schema(max_items = 2048)]
    pub related: Vec<Drama>,
}
