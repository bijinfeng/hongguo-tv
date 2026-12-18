//! Public actor identity and work-list contracts.

use super::Drama;
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

/// Public actor identity and bounded display fields, without account state.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
pub struct ActorSummary {
    /// Stable Provider namespace for this actor identity.
    #[serde(default)]
    pub provider_id: String,
    /// Exact actor identity; never use this as a series ID.
    pub id: String,
    /// Display name; empty when unavailable (clients render a localized fallback).
    pub name: String,
    /// Approved public HTTPS image, when available.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub avatar: Option<String>,
    /// Plain bounded description, when available.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub description: Option<String>,
}

/// Complete supported works from the selected public character page; never silently truncated.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
pub struct ActorWorksResult {
    /// Actor whose identity was checked against the requested ID.
    pub actor: ActorSummary,
    /// Unique ordered drama summaries without episode details.
    pub items: Vec<Drama>,
}
