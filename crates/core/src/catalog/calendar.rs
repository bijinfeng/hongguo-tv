//! Provider-neutral new-release and calendar query/result contracts.

use super::Drama;
use serde::{Deserialize, Serialize};
use utoipa::{IntoParams, ToSchema};

/// Strict HTTP/native new-release inputs, independent of category/feed cursors.
#[derive(Debug, Default, Deserialize, IntoParams)]
#[serde(deny_unknown_fields)]
#[into_params(parameter_in = Query)]
pub struct NewSeriesParams {
    /// Provider-defined audience selector.
    pub gender: Option<String>,
    /// Provider-defined continuation offset `0–100000`.
    #[serde(default)]
    pub offset: u32,
    /// Opaque continuation session, at most 1024 control-free bytes.
    pub session_id: Option<String>,
}

/// Strict HTTP/native calendar inputs; omitted and explicit zero subscription cursors differ.
#[derive(Debug, Default, Deserialize, IntoParams)]
#[serde(deny_unknown_fields)]
#[into_params(parameter_in = Query)]
pub struct CalendarParams {
    /// Provider-defined date selector.
    pub date: Option<String>,
    /// Primary-section continuation offset `0–100000`.
    #[serde(default)]
    pub offset: u32,
    /// Secondary-section offset `0–100000`, when the provider exposes one.
    pub subscribe_offset: Option<u32>,
    /// Opaque continuation session, at most 1024 control-free bytes.
    pub session_id: Option<String>,
}

/// One new-release page with raw service continuation, not a visible-card offset.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
pub struct NewSeriesResult {
    /// Ordered unique supported drama summaries; no episode lists.
    pub items: Vec<Drama>,
    /// Whether an advancing continuation exists.
    pub has_more: bool,
    /// Exact upstream next offset.
    pub next_offset: u32,
    /// Opaque session, retaining the request value if omitted in the response.
    pub session_id: String,
}

/// Upstream public dates, without generated local clock assumptions.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
pub struct CalendarSchema {
    /// Ordered unique real dates in `YYYYMMDD` format.
    pub dates: Vec<String>,
    /// Upstream default date.
    pub default_date: String,
    /// Upstream current date.
    pub current_date: String,
}

/// Mutually exclusive released media summary and nonplayable upcoming announcement.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum CalendarEntry {
    /// A genuinely released supported drama; use existing detail/play flows.
    Released {
        /// Public drama summary without episodes.
        drama: Drama,
    },
    /// Announcement metadata; its reservation identity is not a playable series ID.
    Upcoming {
        /// Bounded announcement title.
        title: String,
        /// Public image under the existing catalog image policy, or empty.
        cover: String,
        /// JPEG alternative when applicable.
        #[serde(skip_serializing_if = "Option::is_none")]
        #[schema(nullable = false)]
        cover_fallback: Option<String>,
        /// Bounded announcement description.
        intro: String,
        /// Explicit nested series identity when supplied, never inferred from item ID.
        #[serde(skip_serializing_if = "Option::is_none")]
        #[schema(nullable = false)]
        series_id: Option<String>,
    },
}

/// Public release metadata with media and reservation identities kept separate.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
pub struct CalendarItem {
    /// Released drama or upcoming announcement.
    pub entry: CalendarEntry,
    /// Exact public reservation item ID when nonzero; never use as a playable series ID.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub reservation_id: Option<String>,
    /// Positive Unix seconds, if supplied; no fabricated local scheduling.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub publish_time: Option<u64>,
    /// Bounded upstream release label, if supplied.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub publish_text: Option<String>,
    /// At most eight public category labels.
    pub tags: Vec<String>,
}

/// A full-day page spanning released and upcoming sections independently.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
pub struct CalendarResult {
    /// Ordered unique public entries, without account subscription state or episodes.
    pub items: Vec<CalendarItem>,
    /// True while either released or upcoming section continues with progress.
    pub has_more: bool,
    /// Exact released-section offset; can move backward at the subscription phase transition.
    pub next_offset: u32,
    /// Upcoming offset, absent until introduced; retains the requested value when not repeated.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub next_subscribe_offset: Option<u32>,
    /// Opaque session, retaining the request value if not repeated.
    pub session_id: String,
    /// Optional upstream date schema; continuation may omit it.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub calendar: Option<CalendarSchema>,
}
