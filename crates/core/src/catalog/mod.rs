//! Provider catalog wire contracts.
//!
//! Concrete HTTP clients, platform parsers, request validation and route-specific request
//! shaping live in implementation crates.
mod actor_works;
mod calendar;
mod category;
mod discovery;
mod feed;
mod rankings;
mod seasons;
mod series_detail;
mod suggestions;

pub use actor_works::{ActorSummary, ActorWorksResult};
pub use calendar::{
    CalendarEntry, CalendarItem, CalendarParams, CalendarResult, CalendarSchema, NewSeriesParams,
    NewSeriesResult,
};
pub use category::{CategoryFilterOption, CategoryFilterRow, CategoryParams, CategoryResult};
pub use discovery::{DiscoveryBoard, DiscoveryBoardKind, DiscoveryItem, SearchDiscovery};
pub use feed::{FeedDiagnostics, FeedParams, FeedResult};
pub use rankings::{RankEntry, RankItem, RankOption, RankPanel, RankParams, RankResult};
pub use seasons::{NextSeasonResult, SeriesParams, SeriesSeason, SeriesSeasonsResult};
pub use series_detail::{SeriesActor, SeriesDetail};
pub use suggestions::{SearchSuggestion, SearchSuggestions, SuggestionKind};

use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

/// Episode identity and access state; indexes are one-based.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
pub struct Episode {
    /// One-based episode number.
    pub index: u32,
    /// Stable Provider namespace for the episode identity.
    #[serde(default)]
    pub provider_id: String,
    /// Exact upstream video identifier, never a floating-point number.
    pub video_id: String,
    /// Optional display title.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub title: Option<String>,
    /// Whether the episode is outside the website's accessible range.
    pub locked: bool,
}

/// Actual upstream completion state; absence remains unknown.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum SeriesStatus {
    /// Explicitly reported as updating.
    Ongoing,
    /// Explicitly reported as completed.
    Ended,
}

/// Shared drama summary; detail adds ordered episodes without leaking upstream payloads.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
pub struct Drama {
    /// Stable Provider namespace for this exact series identity.
    #[serde(default)]
    pub provider_id: String,
    /// Exact series identifier.
    pub series_id: String,
    /// Display title; empty when the source supplied none (clients render a localized fallback).
    pub title: String,
    /// Original cover address.
    pub cover: String,
    /// Website JPEG alternative for supported HEIC covers.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub cover_fallback: Option<String>,
    /// Plain description.
    pub intro: String,
    /// Reported episode count.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub episode_count: Option<u32>,
    /// Actual upstream completion state, never inferred from episode counts.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub series_status: Option<SeriesStatus>,
    /// Content family; creator albums are outside this service.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub content_type: Option<String>,
    /// Ordered detail episodes; absent in search summaries.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub episodes: Option<Vec<Episode>>,
    /// Genre labels.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub tags: Option<Vec<String>>,
}

/// Search page result with a Provider-local opaque continuation.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
pub struct SearchResult {
    /// Stable Provider namespace for this page.
    #[serde(default)]
    pub provider_id: String,
    /// Unique drama summaries, including an empty array for no matches.
    pub items: Vec<Drama>,
    /// Whether a further page is available.
    pub has_more: bool,
    /// Provider-local page/offset represented by `cursor`.
    pub next_offset: u32,
    /// Optional Provider route label, never a caller-selected endpoint.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub source: Option<String>,
    /// Opaque Provider continuation. Send it back unchanged as `cursor`.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub cursor: Option<String>,
}
