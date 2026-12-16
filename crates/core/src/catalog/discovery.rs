//! Public anonymous search-discovery contracts.

use super::Drama;
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

/// A display summary or an explicitly nonplayable keyword-only suggestion.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
pub struct DiscoveryItem {
    /// Summary fields; series ID is empty for a keyword-only suggestion.
    #[serde(flatten)]
    pub drama: Drama,
    /// Search term only, never an inferred playable ID from a tag.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub query: Option<String>,
    /// Original one-based position before filtering and deduplication.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub position: Option<u32>,
    /// Bounded official popularity display text.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub search_score: Option<String>,
}

/// The only accepted public video-board families.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum DiscoveryBoardKind {
    /// Ordinary short dramas.
    Short,
    /// Comic dramas.
    Comic,
}

/// One nonempty public board.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
pub struct DiscoveryBoard {
    /// Stable content family.
    pub id: DiscoveryBoardKind,
    /// At most six unique playable summaries.
    pub items: Vec<DiscoveryItem>,
}

/// Public search-page snapshot; empty arrays are a valid optional result.
#[derive(Debug, Default, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
pub struct SearchDiscovery {
    /// At most four public suggestions; keyword-only rows have query and no series identity.
    pub guesses: Vec<DiscoveryItem>,
    /// Nonempty boards in short, comic order.
    pub boards: Vec<DiscoveryBoard>,
}
