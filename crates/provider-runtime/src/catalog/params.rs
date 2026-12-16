//! Provider-scoped HTTP/native query inputs.

use hongguo_core::catalog::{
    CalendarParams, CategoryParams, FeedParams, NewSeriesParams, RankParams,
};
use serde::Deserialize;

/// Provider-scoped series identity for detail-adjacent operations.
#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ProviderSeriesParams {
    /// Exact Provider-native series ID.
    pub series_id: String,
    /// Stable Provider ID; the host resolves an omitted legacy value.
    pub provider_id: Option<String>,
}

/// Provider-scoped ranking query.
#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ProviderRankParams {
    /// Top-level ranking selector.
    pub rank: Option<String>,
    /// Ranking sub-selector.
    pub rank_sub: Option<String>,
    /// Ranking panel selector.
    pub rank_panel: Option<String>,
    /// Consumed upstream offset.
    #[serde(default)]
    pub offset: u32,
    /// Opaque upstream session.
    pub session_id: Option<String>,
    /// Comma-separated already shown identities.
    pub shown: Option<String>,
    /// Stable Provider ID; the host resolves an omitted legacy value.
    pub provider_id: Option<String>,
}

impl From<ProviderRankParams> for RankParams {
    fn from(value: ProviderRankParams) -> Self {
        Self {
            rank: value.rank,
            rank_sub: value.rank_sub,
            rank_panel: value.rank_panel,
            offset: value.offset,
            session_id: value.session_id,
            shown: value.shown,
        }
    }
}

/// Provider-scoped recommendation feed query.
#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ProviderFeedParams {
    /// Recommendation channel.
    pub channel: Option<String>,
    /// Consumed upstream cell offset.
    #[serde(default)]
    pub offset: u32,
    /// Paired feed cell identity.
    pub feed_cell: Option<String>,
    /// Paired feed plan identity.
    pub feed_plan: Option<String>,
    /// Opaque upstream session.
    pub session_id: Option<String>,
    /// Comma-separated already shown identities.
    pub shown: Option<String>,
    /// Stable Provider ID; the host resolves an omitted legacy value.
    pub provider_id: Option<String>,
}

impl From<ProviderFeedParams> for FeedParams {
    fn from(value: ProviderFeedParams) -> Self {
        Self {
            channel: value.channel,
            offset: value.offset,
            feed_cell: value.feed_cell,
            feed_plan: value.feed_plan,
            session_id: value.session_id,
            shown: value.shown,
        }
    }
}

/// Provider-scoped category query with all existing explicit filters.
#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ProviderCategoryParams {
    /// Supported category path.
    pub path: Option<String>,
    /// Consumed upstream offset.
    #[serde(default)]
    pub offset: u32,
    /// Opaque upstream session.
    pub session_id: Option<String>,
    /// Comma-separated already shown identities.
    pub shown: Option<String>,
    /// Whether selector rows are included.
    pub selectors: Option<String>,
    /// Content family selector.
    pub genre: Option<String>,
    /// Theme filter.
    pub category_dim_theme: Option<String>,
    /// Role filter.
    pub category_dim_role: Option<String>,
    /// Epoch filter.
    pub category_dim_epoch: Option<String>,
    /// Sorting selector.
    pub sort: Option<String>,
    /// Audience selector.
    pub gender: Option<String>,
    /// Online-time selector.
    pub online_time: Option<String>,
    /// Completion-state selector.
    pub creation_status: Option<String>,
    /// Stable Provider ID; the host resolves an omitted legacy value.
    pub provider_id: Option<String>,
}

impl From<ProviderCategoryParams> for CategoryParams {
    fn from(value: ProviderCategoryParams) -> Self {
        Self {
            path: value.path,
            offset: value.offset,
            session_id: value.session_id,
            shown: value.shown,
            selectors: value.selectors,
            genre: value.genre,
            category_dim_theme: value.category_dim_theme,
            category_dim_role: value.category_dim_role,
            category_dim_epoch: value.category_dim_epoch,
            sort: value.sort,
            gender: value.gender,
            online_time: value.online_time,
            creation_status: value.creation_status,
        }
    }
}

/// Provider-scoped new-series query.
#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ProviderNewSeriesParams {
    /// Audience selector.
    pub gender: Option<String>,
    /// Consumed upstream offset.
    #[serde(default)]
    pub offset: u32,
    /// Opaque upstream session.
    pub session_id: Option<String>,
    /// Stable Provider ID; the host resolves an omitted legacy value.
    pub provider_id: Option<String>,
}

impl From<ProviderNewSeriesParams> for NewSeriesParams {
    fn from(value: ProviderNewSeriesParams) -> Self {
        Self {
            gender: value.gender,
            offset: value.offset,
            session_id: value.session_id,
        }
    }
}

/// Provider-scoped release-calendar query.
#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ProviderCalendarParams {
    /// Gregorian date in YYYYMMDD form.
    pub date: Option<String>,
    /// Released-section offset.
    #[serde(default)]
    pub offset: u32,
    /// Upcoming-section offset.
    pub subscribe_offset: Option<u32>,
    /// Opaque upstream session.
    pub session_id: Option<String>,
    /// Stable Provider ID; the host resolves an omitted legacy value.
    pub provider_id: Option<String>,
}

impl From<ProviderCalendarParams> for CalendarParams {
    fn from(value: ProviderCalendarParams) -> Self {
        Self {
            date: value.date,
            offset: value.offset,
            subscribe_offset: value.subscribe_offset,
            session_id: value.session_id,
        }
    }
}
