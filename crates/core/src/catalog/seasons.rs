//! Provider-neutral season selector and next-season contracts.

use super::Drama;
use serde::{Deserialize, Serialize};
use utoipa::{IntoParams, ToSchema};

/// Shared strict input for both public season endpoints.
#[derive(Debug, Deserialize, IntoParams)]
#[serde(deny_unknown_fields)]
#[into_params(parameter_in = Query)]
pub struct SeriesParams {
    /// Exact Provider-native series identity; no title inference.
    pub series_id: String,
}

/// Public season metadata, separate from detail episodes and account reservation state.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
pub struct SeriesSeason {
    /// Existing supported drama summary; never includes episode details.
    pub drama: Drama,
    /// Explicit numeric season or parsed official `第N季` label, never inferred from title.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub season_index: Option<u32>,
    /// Official bounded public season label.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub label: Option<String>,
    /// Bounded public subtitle, without remote styling or navigation.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub subtitle: Option<String>,
    /// True only for a released row with a valid video/count and no disable flag.
    pub playable: bool,
    /// True for subscription/trailer rows or missing released video/count.
    pub upcoming: bool,
    /// First released video only when playable; a trailer never exposes this field.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub first_video_id: Option<String>,
    /// Eligible season series ID, never the nested reservation item ID; not a write result.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub reservation_id: Option<String>,
}

/// Complete supported selector in official response order, not guessed season order.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
pub struct SeriesSeasonsResult {
    /// Unique ordered public seasons, including unavailable and upcoming entries.
    pub items: Vec<SeriesSeason>,
}

/// Verified successor selection without automatic navigation or media preparation.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
pub struct NextSeasonResult {
    /// Confirmed current season; `0` only when no playable sibling exists to verify it.
    pub current_season: u32,
    /// Nearest confirmed higher playable season, or null when none is available.
    pub next: Option<SeriesSeason>,
}
