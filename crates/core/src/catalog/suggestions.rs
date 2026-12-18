//! Public search-suggestion contracts.

use super::Drama;
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

/// Closed suggestion meanings; unknown upstream kinds become ordinary keyword search.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum SuggestionKind {
    /// A drama name, optionally carrying an explicit supported series summary.
    ShortPlayName,
    /// Actor name; actor identity is never a playable series identity.
    ShortPlayActor,
    /// A keyword that must be submitted as ordinary search.
    CommonQuery,
}

/// One bounded display/action summary, without arbitrary upstream objects or detail episodes.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
pub struct SearchSuggestion {
    /// Stable Provider namespace for optional actor/drama identities.
    #[serde(default)]
    pub provider_id: String,
    /// Distinct action meaning; only a drama-name item can carry drama.
    pub kind: SuggestionKind,
    /// Bounded upstream key, falling back to name; never infer a series ID from this field.
    pub key: String,
    /// Plain display name and the term for ordinary keyword search.
    pub name: String,
    /// Exact nonzero decimal actor ID, if supplied for an actor item.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub actor_id: Option<String>,
    /// Bounded upstream categories and heat label, without invented popularity.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub meta: Option<String>,
    /// Episode count for a drama suggestion when known; the UI formats its own label.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub episode_count: Option<u32>,
    /// Present only for a supported, explicitly identified drama-name result.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub drama: Option<Drama>,
}

/// At most ten unique suggestions, preserving upstream order.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
pub struct SearchSuggestions {
    /// Empty when the current term is empty or the upstream has no valid suggestions.
    pub items: Vec<SearchSuggestion>,
}
