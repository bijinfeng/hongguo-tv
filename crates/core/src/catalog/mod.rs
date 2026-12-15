//! Anonymous website catalog with bounded, cancellable requests and stable wire DTOs.
mod actor_works;
pub(crate) use actor_works::summary as card_summary;
pub(crate) mod calendar;
mod category;
pub use calendar::{
    CalendarEntry, CalendarItem, CalendarParams, CalendarQuery, CalendarResult, CalendarSchema,
    NewSeriesParams, NewSeriesQuery, NewSeriesResult, parse_calendar, parse_new_series,
};
mod client;
mod directory;
mod discovery;
mod feed;
mod parse;
pub(crate) mod rankings;
pub(crate) mod seasons;
mod series_detail;
mod suggestions;
pub use discovery::{
    DiscoveryBoard, DiscoveryBoardKind, DiscoveryItem, SearchDiscovery, parse_discovery,
};
pub use seasons::{
    NextSeasonResult, SeriesParams, SeriesQuery, SeriesSeason, SeriesSeasonsResult,
    parse_series_seasons,
};
pub use suggestions::{
    SearchSuggestion, SearchSuggestions, SuggestionKind, SuggestionQuery, parse_suggestions,
};

pub use actor_works::{ActorQuery, ActorSummary, ActorWorksResult, parse_actor_works};
pub use category::{
    CategoryFilterOption, CategoryFilterRow, CategoryParams, CategoryQuery, CategoryResult,
    parse_category,
};
pub use client::CatalogClient;
pub use feed::{FeedChannel, FeedDiagnostics, FeedParams, FeedQuery, FeedResult, parse_feed};

pub use rankings::{
    RankEntry, RankItem, RankOption, RankPanel, RankParams, RankQuery, RankResult, parse_rankings,
};

use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
pub(crate) use parse::{cover_fallback, public_cover, series_status};
pub use parse::{parse_app_search, parse_detail, parse_search};
use serde::{Deserialize, Serialize};
pub use series_detail::{SeriesActor, SeriesDetail, parse_series_detail};
use std::{error::Error, fmt};
use utoipa::ToSchema;

/// Episode identity and access state; indexes are one-based.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
pub struct Episode {
    /// One-based episode number.
    pub index: u32,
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
    /// Exact series identifier.
    pub series_id: String,
    /// Display title.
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

/// Search page result. App continuation is opaque; website continuation is a page offset.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
pub struct SearchResult {
    /// Unique drama summaries, including an empty array for no matches.
    pub items: Vec<Drama>,
    /// Whether a further page is available.
    pub has_more: bool,
    /// Website pages consumed, or the App offset represented by `cursor`.
    pub next_offset: u32,
    /// Search source (`app` or `web`); optional only for legacy fixtures.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub source: Option<String>,
    /// Opaque App continuation. Send it back unchanged as `cursor`; website results omit it.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub cursor: Option<String>,
}

/// Fixed search families; the client cannot choose an arbitrary upstream endpoint.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SearchSource {
    /// Registered anonymous App search.
    App,
    /// Legacy website search, retained for explicit diagnostics.
    Web,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct AppSearchCursor {
    v: u8,
    term: String,
    pub(crate) search_id: String,
    pub(crate) passback: String,
    pub(crate) next_offset: u32,
}
impl AppSearchCursor {
    const VERSION: u8 = 1;
    pub(crate) fn new(
        term: &str,
        search_id: &str,
        passback: &str,
        next_offset: u32,
    ) -> Result<Self, CatalogError> {
        if !valid_cursor_part(search_id) || !valid_cursor_part(passback) {
            return Err(CatalogError::InvalidData);
        }
        if next_offset == 0 || next_offset > 100_000 {
            return Err(CatalogError::InvalidData);
        }
        Ok(Self {
            v: Self::VERSION,
            term: term.into(),
            search_id: search_id.into(),
            passback: passback.into(),
            next_offset,
        })
    }
    pub(crate) fn encode(&self) -> Result<String, CatalogError> {
        let body = serde_json::to_vec(self).map_err(|_| CatalogError::InvalidData)?;
        if body.len() > 2_048 {
            return Err(CatalogError::InvalidData);
        }
        Ok(URL_SAFE_NO_PAD.encode(body))
    }
    fn decode(value: &str) -> Result<Self, CatalogError> {
        if value.is_empty() || value.len() > 4_096 {
            return Err(CatalogError::InvalidInput);
        }
        let body = URL_SAFE_NO_PAD
            .decode(value)
            .map_err(|_| CatalogError::InvalidInput)?;
        let cursor: Self = serde_json::from_slice(&body).map_err(|_| CatalogError::InvalidInput)?;
        if cursor.v != Self::VERSION
            || !valid_cursor_part(&cursor.search_id)
            || !valid_cursor_part(&cursor.passback)
            || cursor.next_offset == 0
            || cursor.next_offset > 100_000
        {
            return Err(CatalogError::InvalidInput);
        }
        Ok(cursor)
    }
}
fn valid_cursor_part(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 128
        && value.bytes().all(|byte| (0x21..=0x7e).contains(&byte))
}

/// Validated search input shared by all transports.
#[derive(Debug, Clone)]
pub struct SearchQuery {
    term: String,
    source: SearchSource,
    page: u32,
    cursor: Option<AppSearchCursor>,
}
impl SearchQuery {
    /// Validate a first-page search. Missing source selects the registered App search.
    pub fn new(term: &str, offset: u32, source: Option<&str>) -> Result<Self, CatalogError> {
        Self::with_cursor(term, offset, source, None)
    }
    /// Validate a first page or continue an App search with its opaque cursor.
    pub fn with_cursor(
        term: &str,
        offset: u32,
        source: Option<&str>,
        cursor: Option<&str>,
    ) -> Result<Self, CatalogError> {
        let term = term.trim();
        if term.is_empty() || term.chars().count() > 80 || offset > 100_000 {
            return Err(CatalogError::InvalidInput);
        }
        let source = match source.map(str::trim).filter(|value| !value.is_empty()) {
            None | Some("app") => SearchSource::App,
            Some("web") => SearchSource::Web,
            Some(_) => return Err(CatalogError::UnsupportedSource),
        };
        let cursor = match (source, cursor.filter(|value| !value.is_empty())) {
            (SearchSource::App, Some(value)) if offset == 0 => {
                Some(AppSearchCursor::decode(value)?)
            }
            (SearchSource::App, Some(_)) => return Err(CatalogError::InvalidInput),
            (SearchSource::App, None) if offset == 0 => None,
            (SearchSource::App, None) => return Err(CatalogError::InvalidInput),
            (SearchSource::Web, Some(_)) => return Err(CatalogError::InvalidInput),
            (SearchSource::Web, None) => None,
        };
        if cursor.as_ref().is_some_and(|cursor| cursor.term != term) {
            return Err(CatalogError::InvalidInput);
        }
        Ok(Self {
            term: term.into(),
            source,
            page: if source == SearchSource::Web {
                offset + 1
            } else {
                1
            },
            cursor,
        })
    }
    /// Trimmed term.
    pub fn term(&self) -> &str {
        &self.term
    }
    /// Fixed source for this page.
    pub fn source(&self) -> SearchSource {
        self.source
    }
    /// One-based website page; App calls use `app_offset`.
    pub fn page(&self) -> u32 {
        self.page
    }
    /// Current App offset, or zero for the first page.
    pub(crate) fn app_offset(&self) -> u32 {
        self.cursor
            .as_ref()
            .map(|cursor| cursor.next_offset)
            .unwrap_or(0)
    }
    /// Validated App continuation fields.
    pub(crate) fn app_cursor(&self) -> Option<&AppSearchCursor> {
        self.cursor.as_ref()
    }
}

/// Validate series identity and reject the reference project's creator-album family.
pub fn validate_detail(series_id: &str, content_type: Option<&str>) -> Result<(), CatalogError> {
    if !valid_id(series_id) {
        return Err(CatalogError::InvalidInput);
    }
    if content_type == Some("1003") {
        return Err(CatalogError::UnsupportedContent);
    }
    Ok(())
}
fn valid_id(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 32
        && value.bytes().all(|c| c.is_ascii_digit())
        && value.bytes().any(|c| c != b'0')
}

/// Sanitized failure categories independent of HTTP or native bridge.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CatalogError {
    /// Invalid term, offset or series identifier.
    InvalidInput,
    /// Only website search is migrated.
    UnsupportedSource,
    /// Creator album detail needs a separate account-aware implementation.
    UnsupportedContent,
    /// Missing, malformed or mismatched upstream data.
    InvalidData,
    /// Response exceeded its hard byte limit.
    TooLarge,
    /// Request deadline expired.
    Timeout,
    /// Network or truncated response failure.
    Transport,
    /// Website requires verification; it must not be bypassed.
    VerificationRequired,
    /// Non-success upstream status, without its body or URL.
    UpstreamStatus(u16),
    /// Invalid origin or TLS initialization failure.
    Configuration,
}
impl CatalogError {
    /// Stable cross-transport machine code.
    pub fn code(self) -> &'static str {
        match self {
            Self::InvalidInput => "INVALID_CATALOG_QUERY",
            Self::UnsupportedSource => "UNSUPPORTED_SEARCH_SOURCE",
            Self::UnsupportedContent => "UNSUPPORTED_CONTENT_TYPE",
            Self::InvalidData => "UPSTREAM_INVALID_DATA",
            Self::TooLarge => "UPSTREAM_BODY_TOO_LARGE",
            Self::Timeout => "UPSTREAM_TIMEOUT",
            Self::Transport => "UPSTREAM_UNAVAILABLE",
            Self::VerificationRequired => "SEARCH_VERIFICATION_REQUIRED",
            Self::UpstreamStatus(_) => "UPSTREAM_HTTP_ERROR",
            Self::Configuration => "CATALOG_CONFIGURATION_ERROR",
        }
    }
}
impl fmt::Display for CatalogError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            Self::InvalidInput => "搜索或剧集参数无效",
            Self::UnsupportedSource => "暂不支持此搜索来源",
            Self::UnsupportedContent => "此内容类型尚未开放",
            Self::InvalidData => "官网返回的数据无效，请稍后重试",
            Self::TooLarge => "官网响应超过大小限制",
            Self::Timeout => "官网连接超时，请重试",
            Self::Transport => "官网连接失败，请重试",
            Self::VerificationRequired => "官网内容需要验证，请稍后重试",
            Self::UpstreamStatus(_) => "官网服务暂时不可用，请稍后重试",
            Self::Configuration => "目录服务初始化失败",
        })
    }
}
impl Error for CatalogError {}
