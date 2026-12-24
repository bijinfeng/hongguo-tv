use axum::{extract::Query, http::Uri};
use hongguo_core::{
    account::{
        AccountCommandRequest, FollowMutationRequest, FollowQuery, NotificationMarkReadRequest,
        NotificationQuery, ReservationMutationRequest, ReservationQuery,
    },
    library::{
        HistoryChange, LibraryOperationIdentity, LibraryWriteSessionRequest, SearchHistoryChange,
    },
    providers::ProviderPluginChange,
};
use hongguo_library::{LibraryError, LibraryStore, SearchHistoryError};
use hongguo_playback_host::PlaybackService;
use hongguo_provider_hongguo::{AccountService, CatalogClient};
use hongguo_provider_host::{ProviderService, normalize_provider_id};
use hongguo_provider_runtime::{
    account::AccountError,
    catalog::{
        CalendarQuery, CatalogError, CategoryQuery, FeedQuery, NewSeriesQuery,
        ProviderCalendarParams, ProviderCategoryParams, ProviderFeedParams,
        ProviderNewSeriesParams, ProviderRankParams, ProviderSeriesParams, RankQuery,
    },
    playback::{PlaybackError, PlaybackRequest},
    providers::{ProviderError, ProviderSelection},
    status::default_status,
};
use hongguo_radar::{RadarError, RadarService};
use hongguo_watch_statistics::{WatchStatisticsBatch, WatchStatisticsError};
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use serde_json::{Value, json};

#[derive(Clone)]
pub(crate) struct Services {
    /// Kept for HTTP/native fixture parity; business reads use the shared registry.
    #[allow(dead_code)]
    pub catalog: CatalogClient,
    pub providers: ProviderService,
    pub library: LibraryStore,
    pub playback: Option<PlaybackService>,
    pub radar: Option<RadarService>,
    pub account: Option<AccountService>,
}

#[derive(Clone, Serialize)]
pub(crate) struct Reply {
    pub status: u16,
    pub body: Value,
    #[serde(skip)]
    pub media: Option<String>,
}
impl Reply {
    pub fn failure(status: u16, code: &str, message: &str) -> Self {
        Self {
            status,
            body: json!({"ok":false,"code":code,"error":message}),
            media: None,
        }
    }
    fn success(value: impl Serialize) -> Self {
        Self {
            status: 200,
            body: json!({"ok":true,"data":value}),
            media: None,
        }
    }
    pub fn closed() -> Self {
        Self::failure(410, "CORE_CLOSED", "核心已关闭，请重新打开应用")
    }
    pub fn cancelled() -> Self {
        Self::failure(499, "CORE_CANCELLED", "请求已取消")
    }
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Search {
    q: String,
    #[serde(default)]
    offset: u32,
    source: Option<String>,
    cursor: Option<String>,
    provider_id: Option<String>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Suggestions {
    q: String,
    provider_id: Option<String>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Actor {
    actor_id: String,
    provider_id: Option<String>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Detail {
    series_id: String,
    content_type: Option<String>,
    provider_id: Option<String>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct AggregateSearch {
    q: String,
    providers: Option<String>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ContinueSearch {
    q: String,
    provider_id: String,
    cursor: String,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Discovery {
    provider_id: Option<String>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Play {
    provider_id: Option<String>,
    series_id: String,
    vid: String,
    content_type: Option<String>,
    quality: Option<String>,
    codec_mode: Option<String>,
    mode: Option<String>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Library {
    owner_id: Option<String>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct NoParams {}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Release {
    path: String,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct WatchStatisticsParams {
    owner_id: String,
    owner_epoch: String,
    day: String,
}

pub(crate) enum Request {
    Status,
    Radar,
    Providers,
    ProviderInfo(String),
    ChangeProvider(ProviderPluginChange),
    Search {
        provider_id: String,
        term: String,
        offset: u32,
        source: Option<String>,
        cursor: Option<String>,
    },
    AggregateSearch(String, ProviderSelection),
    ContinueSearch(String, String, String),
    Discovery(String),
    Suggestions(String, String),
    ActorWorks(String, String),
    Category(String, CategoryQuery),
    Feed(String, FeedQuery),
    SeriesSeasons(String, String),
    NextSeason(String, String),
    NewSeries(String, NewSeriesQuery),
    Calendar(String, CalendarQuery),
    Rankings(String, RankQuery),
    Detail(String, String, Option<String>),
    Play(PlaybackRequest),
    PlaybackCache,
    ClearPlaybackCache,
    Library(Option<String>),
    Account,
    AccountState,
    AccountCommand(AccountCommandRequest),
    Follow(FollowQuery),
    SetFollow(FollowMutationRequest),
    Reservations(ReservationQuery),
    SetReservation(ReservationMutationRequest),
    Notifications(NotificationQuery),
    MarkNotificationsRead(NotificationMarkReadRequest),
    Change(HistoryChange),
    LibraryWriteSession(LibraryWriteSessionRequest),
    LibraryOperation(LibraryOperationIdentity, HistoryChange),
    SearchHistory,
    ChangeSearchHistory(SearchHistoryChange),
    Release(String),
    WatchStatistics(WatchStatisticsParams),
    AppendWatchStatistics(WatchStatisticsParams, WatchStatisticsBatch),
    ResetWatchStatistics(WatchStatisticsParams),
    Unavailable,
}
fn query<T: DeserializeOwned>(uri: &Uri) -> Result<T, ()> {
    Query::<T>::try_from_uri(uri).map(|q| q.0).map_err(|_| ())
}
fn statistics_params(uri: &Uri) -> Result<WatchStatisticsParams, Reply> {
    let value = query::<WatchStatisticsParams>(uri)
        .map_err(|_| statistics_error(WatchStatisticsError::InvalidInput))?;
    let owner_valid = (value.owner_id.is_empty()
        || (value.owner_id.len() <= 32
            && value.owner_id.bytes().all(|byte| byte.is_ascii_digit())
            && value.owner_id.bytes().any(|byte| byte != b'0')))
        && !value.owner_epoch.is_empty()
        && value.owner_epoch.len() <= 128
        && value
            .owner_epoch
            .bytes()
            .all(|byte| byte.is_ascii() && !byte.is_ascii_control());
    if owner_valid {
        Ok(value)
    } else {
        Err(statistics_error(WatchStatisticsError::InvalidInput))
    }
}
impl Request {
    #[cfg(test)]
    pub fn parse(path: &str, body: Option<&str>) -> Result<Self, Reply> {
        Self::parse_with_method(path, body, None, None)
    }
    pub fn parse_with_method(
        path: &str,
        body: Option<&str>,
        method: Option<&str>,
        default_provider_id: Option<&str>,
    ) -> Result<Self, Reply> {
        let body_limit = if path.split('?').next() == Some("/api/v1/providers/change") {
            1024 * 1024
        } else {
            32 * 1024
        };
        if path.len() > 8192 || body.is_some_and(|s| s.len() > body_limit) {
            return Err(Reply::failure(
                413,
                "BODY_TOO_LARGE",
                "Request exceeds limit",
            ));
        }
        let uri: Uri = path
            .parse()
            .map_err(|_| Reply::failure(400, "CORE_REQUEST_INVALID", "请求地址无效"))?;
        if uri.scheme().is_some()
            || uri.authority().is_some()
            || !path.starts_with('/')
            || path.starts_with("//")
            || path.contains('#')
        {
            return Err(Reply::failure(400, "CORE_REQUEST_INVALID", "请求地址无效"));
        }
        if let Some(method) = method {
            if method.eq_ignore_ascii_case("DELETE") {
                if body.is_some() {
                    return Err(Reply::failure(
                        400,
                        "STATISTICS_REQUEST_INVALID",
                        "统计请求无效",
                    ));
                }
                if uri.path() != "/api/v1/watch-statistics" {
                    return Err(Reply::failure(
                        405,
                        "METHOD_NOT_ALLOWED",
                        "Method not allowed",
                    ));
                }
                let params = statistics_params(&uri)?;
                return Ok(Self::ResetWatchStatistics(params));
            }
            if !method.eq_ignore_ascii_case(if body.is_some() { "POST" } else { "GET" }) {
                return Err(Reply::failure(
                    405,
                    "METHOD_NOT_ALLOWED",
                    "Method not allowed",
                ));
            }
        }
        match (uri.path(), body) {
            ("/api/v1/watch-statistics", None) => {
                Ok(Self::WatchStatistics(statistics_params(&uri)?))
            }
            ("/api/v1/watch-statistics", Some(body)) => Ok(Self::AppendWatchStatistics(
                statistics_params(&uri)?,
                serde_json::from_str(body)
                    .map_err(|_| statistics_error(WatchStatisticsError::InvalidInput))?,
            )),
            ("/api/v1/radar", None) => {
                if uri.query().is_some_and(|q| !q.is_empty()) {
                    return Err(Reply::failure(400, "RADAR_INVALID_INPUT", "榜单请求无效"));
                }
                Ok(Self::Radar)
            }
            ("/api/v1/providers", None) => {
                if uri.query().is_some_and(|q| !q.is_empty()) {
                    return Err(provider_error(ProviderError::InvalidInput));
                }
                Ok(Self::Providers)
            }
            ("/api/v1/providers/change", Some(body)) => {
                if uri.query().is_some_and(|q| !q.is_empty()) {
                    return Err(provider_error(ProviderError::InvalidInput));
                }
                Ok(Self::ChangeProvider(serde_json::from_str(body).map_err(
                    |_| Reply::failure(400, "PROVIDER_REQUEST_INVALID", "内容源请求无效"),
                )?))
            }
            (path, None)
                if path.starts_with("/api/v1/providers/") && path != "/api/v1/providers/change" =>
            {
                if uri.query().is_some_and(|q| !q.is_empty()) {
                    return Err(provider_error(ProviderError::InvalidInput));
                }
                let provider = path
                    .strip_prefix("/api/v1/providers/")
                    .filter(|value| !value.is_empty() && !value.contains('/'))
                    .ok_or_else(|| provider_error(ProviderError::InvalidInput))?;
                let provider = normalize_provider_id(Some(provider), default_provider_id)
                    .map_err(provider_error)?;
                Ok(Self::ProviderInfo(provider))
            }
            ("/api/v1/providers/change", None) => Err(Reply::failure(
                405,
                "METHOD_NOT_ALLOWED",
                "Method not allowed",
            )),
            (path, Some(_)) if path.starts_with("/api/v1/providers/") => Err(Reply::failure(
                405,
                "METHOD_NOT_ALLOWED",
                "Method not allowed",
            )),
            ("/api/v1/search/aggregate", None) => {
                let p: AggregateSearch =
                    query(&uri).map_err(|_| provider_error(ProviderError::InvalidInput))?;
                let selection =
                    ProviderSelection::parse(p.providers.as_deref()).map_err(provider_error)?;
                Ok(Self::AggregateSearch(p.q, selection))
            }
            ("/api/v1/search/aggregate/continue", None) => {
                let p: ContinueSearch =
                    query(&uri).map_err(|_| provider_error(ProviderError::InvalidInput))?;
                let provider_id = provider_id(Some(&p.provider_id), default_provider_id)?;
                Ok(Self::ContinueSearch(provider_id, p.q, p.cursor))
            }
            ("/api/v1/series/seasons" | "/api/v1/series/next-season", None) => {
                let params = query::<ProviderSeriesParams>(&uri)
                    .map_err(|_| catalog_error(CatalogError::InvalidInput))?;
                let provider_id = provider_id(params.provider_id.as_deref(), default_provider_id)?;
                Ok(if uri.path() == "/api/v1/series/seasons" {
                    Self::SeriesSeasons(provider_id, params.series_id)
                } else {
                    Self::NextSeason(provider_id, params.series_id)
                })
            }
            ("/api/v1/lists/new", None) => {
                let request = query::<ProviderNewSeriesParams>(&uri)
                    .map_err(|_| catalog_error(CatalogError::InvalidInput))?;
                let provider_id = provider_id(request.provider_id.as_deref(), default_provider_id)?;
                Ok(Self::NewSeries(
                    provider_id,
                    NewSeriesQuery::new(request.into()).map_err(catalog_error)?,
                ))
            }
            ("/api/v1/lists/calendar", None) => {
                let request = query::<ProviderCalendarParams>(&uri)
                    .map_err(|_| catalog_error(CatalogError::InvalidInput))?;
                let provider_id = provider_id(request.provider_id.as_deref(), default_provider_id)?;
                Ok(Self::Calendar(
                    provider_id,
                    CalendarQuery::new(request.into()).map_err(catalog_error)?,
                ))
            }
            ("/api/v1/lists/rank", None) => {
                let request = query::<ProviderRankParams>(&uri)
                    .map_err(|_| catalog_error(CatalogError::InvalidInput))?;
                let provider_id = provider_id(request.provider_id.as_deref(), default_provider_id)?;
                Ok(Self::Rankings(
                    provider_id,
                    RankQuery::new(request.into()).map_err(catalog_error)?,
                ))
            }
            ("/api/v1/lists/recommend", None) => {
                let request: ProviderFeedParams =
                    query(&uri).map_err(|_| catalog_error(CatalogError::InvalidInput))?;
                let provider_id = provider_id(request.provider_id.as_deref(), default_provider_id)?;
                Ok(Self::Feed(
                    provider_id,
                    FeedQuery::new(request.into()).map_err(catalog_error)?,
                ))
            }
            ("/api/v1/category", None) => {
                let request: ProviderCategoryParams =
                    query(&uri).map_err(|_| catalog_error(CatalogError::InvalidInput))?;
                let provider_id = provider_id(request.provider_id.as_deref(), default_provider_id)?;
                Ok(Self::Category(
                    provider_id,
                    CategoryQuery::new(request.into()).map_err(catalog_error)?,
                ))
            }
            ("/api/v1/status", None) => Ok(Self::Status),
            ("/api/v1/search/discovery", None) => {
                if uri.query().is_some_and(|query| {
                    query.is_empty()
                        || query
                            .split('&')
                            .any(|part| part.is_empty() || !part.contains('='))
                }) {
                    return Err(catalog_error(CatalogError::InvalidInput));
                }
                let params = query::<Discovery>(&uri)
                    .map_err(|_| catalog_error(CatalogError::InvalidInput))?;
                Ok(Self::Discovery(provider_id(
                    params.provider_id.as_deref(),
                    default_provider_id,
                )?))
            }
            ("/api/v1/search", None) => {
                let p: Search =
                    query(&uri).map_err(|_| catalog_error(CatalogError::InvalidInput))?;
                Ok(Self::Search {
                    provider_id: provider_id(p.provider_id.as_deref(), default_provider_id)?,
                    term: p.q,
                    offset: p.offset,
                    source: p.source,
                    cursor: p.cursor,
                })
            }
            ("/api/v1/search/suggestions", None) => {
                let p: Suggestions =
                    query(&uri).map_err(|_| catalog_error(CatalogError::InvalidInput))?;
                Ok(Self::Suggestions(
                    provider_id(p.provider_id.as_deref(), default_provider_id)?,
                    p.q,
                ))
            }
            ("/api/v1/actors/works", None) => {
                let p: Actor =
                    query(&uri).map_err(|_| catalog_error(CatalogError::InvalidInput))?;
                Ok(Self::ActorWorks(
                    provider_id(p.provider_id.as_deref(), default_provider_id)?,
                    p.actor_id,
                ))
            }
            ("/api/v1/series/detail", None) => {
                let p: Detail =
                    query(&uri).map_err(|_| catalog_error(CatalogError::InvalidInput))?;
                let provider_id = provider_id(p.provider_id.as_deref(), default_provider_id)?;
                Ok(Self::Detail(provider_id, p.series_id, p.content_type))
            }
            ("/api/v1/play/info", None) => {
                let p: Play =
                    query(&uri).map_err(|_| playback_error(PlaybackError::InvalidInput))?;
                if p.mode
                    .as_deref()
                    .is_some_and(|m| !m.is_empty() && m != "range")
                {
                    return Err(playback_error(PlaybackError::InvalidInput));
                }
                Ok(Self::Play(
                    PlaybackRequest::with_provider(
                        &provider_id(p.provider_id.as_deref(), default_provider_id)?,
                        &p.series_id,
                        &p.vid,
                        p.content_type.as_deref().unwrap_or(""),
                        p.quality.as_deref().unwrap_or(""),
                        p.codec_mode.as_deref().unwrap_or(""),
                    )
                    .map_err(playback_error)?,
                ))
            }
            ("/api/v1/play/cache", None) => {
                if uri.query().is_some() {
                    return Err(playback_error(PlaybackError::InvalidInput));
                }
                Ok(Self::PlaybackCache)
            }
            ("/api/v1/play/cache/clear", Some(body)) => {
                if uri.query().is_some() {
                    return Err(playback_error(PlaybackError::InvalidInput));
                }
                let value: Value = serde_json::from_str(body)
                    .map_err(|_| playback_error(PlaybackError::InvalidInput))?;
                if !value.as_object().is_some_and(|object| object.is_empty()) {
                    return Err(playback_error(PlaybackError::InvalidInput));
                }
                Ok(Self::ClearPlaybackCache)
            }
            ("/api/v1/search/history", body) => {
                let _: NoParams = query(&uri)
                    .map_err(|_| search_history_error(SearchHistoryError::invalid_input()))?;
                match body {
                    None => Ok(Self::SearchHistory),
                    Some(body) => Ok(Self::ChangeSearchHistory(
                        serde_json::from_str(body).map_err(|_| {
                            search_history_error(SearchHistoryError::invalid_input())
                        })?,
                    )),
                }
            }
            ("/api/v1/library", None) => {
                let p: Library =
                    query(&uri).map_err(|_| library_error(LibraryError::InvalidInput))?;
                Ok(Self::Library(p.owner_id))
            }
            ("/api/v1/library", Some(body)) => Ok(Self::Change(
                serde_json::from_str(body)
                    .map_err(|_| library_error(LibraryError::InvalidInput))?,
            )),
            ("/api/v1/library/session", Some(body)) => {
                let _: NoParams =
                    query(&uri).map_err(|_| library_error(LibraryError::InvalidInput))?;
                Ok(Self::LibraryWriteSession(
                    serde_json::from_str(body)
                        .map_err(|_| library_error(LibraryError::InvalidInput))?,
                ))
            }
            ("/api/v1/library/operation", Some(body)) => {
                let identity =
                    query(&uri).map_err(|_| library_error(LibraryError::InvalidInput))?;
                let change = serde_json::from_str(body)
                    .map_err(|_| library_error(LibraryError::InvalidInput))?;
                Ok(Self::LibraryOperation(identity, change))
            }
            ("/api/v1/play/release", Some(body)) => {
                let p: Release = serde_json::from_str(body)
                    .map_err(|_| playback_error(PlaybackError::InvalidInput))?;
                Ok(Self::Release(
                    token(&p.path)
                        .ok_or_else(|| playback_error(PlaybackError::InvalidInput))?
                        .to_owned(),
                ))
            }
            ("/api/v1/reservations", None) => Ok(Self::Reservations(
                query(&uri).map_err(|_| account_error(AccountError::InvalidInput))?,
            )),
            ("/api/v1/reservations", Some(body)) => {
                let _: NoParams =
                    query(&uri).map_err(|_| account_error(AccountError::InvalidInput))?;
                Ok(Self::SetReservation(
                    serde_json::from_str(body)
                        .map_err(|_| account_error(AccountError::InvalidInput))?,
                ))
            }
            ("/api/v1/notifications", None) => Ok(Self::Notifications(
                query(&uri).map_err(|_| account_error(AccountError::InvalidInput))?,
            )),
            ("/api/v1/notifications", Some(body)) => {
                let _: NoParams =
                    query(&uri).map_err(|_| account_error(AccountError::InvalidInput))?;
                Ok(Self::MarkNotificationsRead(
                    serde_json::from_str(body)
                        .map_err(|_| account_error(AccountError::InvalidInput))?,
                ))
            }
            ("/api/v1/follow", None) => Ok(Self::Follow(
                query(&uri).map_err(|_| account_error(AccountError::InvalidInput))?,
            )),
            ("/api/v1/follow", Some(body)) => {
                let _: NoParams =
                    query(&uri).map_err(|_| account_error(AccountError::InvalidInput))?;
                Ok(Self::SetFollow(
                    serde_json::from_str(body)
                        .map_err(|_| account_error(AccountError::InvalidInput))?,
                ))
            }
            ("/api/v1/account", None) => {
                let _: NoParams =
                    query(&uri).map_err(|_| account_error(AccountError::InvalidInput))?;
                Ok(Self::Account)
            }
            ("/api/v1/account/state", None) => {
                let _: NoParams =
                    query(&uri).map_err(|_| account_error(AccountError::InvalidInput))?;
                Ok(Self::AccountState)
            }
            ("/api/v1/account/command", Some(body)) => {
                let _: NoParams =
                    query(&uri).map_err(|_| account_error(AccountError::InvalidInput))?;
                Ok(Self::AccountCommand(
                    serde_json::from_str(body)
                        .map_err(|_| account_error(AccountError::InvalidInput))?,
                ))
            }
            (path, _)
                if path
                    .strip_prefix("/api/v1/account/qr/")
                    .is_some_and(|action| !action.is_empty() && !action.contains('/')) =>
            {
                Ok(Self::Unavailable)
            }
            (
                "/api/v1/status"
                | "/api/v1/account/state"
                | "/api/v1/account/command"
                | "/api/v1/radar"
                | "/api/v1/providers"
                | "/api/v1/search"
                | "/api/v1/search/aggregate"
                | "/api/v1/search/aggregate/continue"
                | "/api/v1/search/discovery"
                | "/api/v1/search/suggestions"
                | "/api/v1/actors/works"
                | "/api/v1/series/seasons"
                | "/api/v1/series/next-season"
                | "/api/v1/lists/rank"
                | "/api/v1/lists/recommend"
                | "/api/v1/lists/new"
                | "/api/v1/lists/calendar"
                | "/api/v1/category"
                | "/api/v1/series/detail"
                | "/api/v1/play/info"
                | "/api/v1/play/cache"
                | "/api/v1/play/cache/clear"
                | "/api/v1/play/release"
                | "/api/v1/library/session"
                | "/api/v1/library/operation"
                | "/api/v1/account",
                _,
            ) => Err(Reply::failure(
                405,
                "METHOD_NOT_ALLOWED",
                "Method not allowed",
            )),
            _ => Err(Reply::failure(404, "NOT_FOUND", "Unknown route")),
        }
    }
    pub async fn execute(self, services: &Services) -> Reply {
        let result = match self {
            Self::Radar => match &services.radar {
                Some(radar) => radar
                    .snapshot()
                    .await
                    .map(Reply::success)
                    .map_err(radar_error),
                None => Err(Reply::failure(
                    501,
                    "CORE_NOT_IMPLEMENTED",
                    "此功能尚未开放",
                )),
            },
            Self::Providers => services
                .providers
                .list()
                .map(Reply::success)
                .map_err(provider_error),
            Self::ProviderInfo(provider_id) => services
                .providers
                .plugin_info(&provider_id)
                .map(Reply::success)
                .map_err(provider_error),
            Self::ChangeProvider(change) => services
                .providers
                .change_plugin(change)
                .map(Reply::success)
                .map_err(provider_error),
            Self::AggregateSearch(term, selection) => services
                .providers
                .aggregate_search(&term, selection)
                .await
                .map(Reply::success)
                .map_err(provider_error),
            Self::ContinueSearch(provider_id, term, cursor) => services
                .providers
                .continue_search(&provider_id, &term, &cursor)
                .await
                .map(Reply::success)
                .map_err(provider_error),
            Self::SeriesSeasons(provider_id, series_id) => services
                .providers
                .series_seasons(&provider_id, &series_id)
                .await
                .map(Reply::success)
                .map_err(provider_error),
            Self::NextSeason(provider_id, series_id) => services
                .providers
                .next_season(&provider_id, &series_id)
                .await
                .map(Reply::success)
                .map_err(provider_error),
            Self::NewSeries(provider_id, query) => services
                .providers
                .new_series(&provider_id, &query)
                .await
                .map(Reply::success)
                .map_err(provider_error),
            Self::Calendar(provider_id, query) => services
                .providers
                .calendar(&provider_id, &query)
                .await
                .map(Reply::success)
                .map_err(provider_error),
            Self::Rankings(provider_id, query) => services
                .providers
                .rankings(&provider_id, &query)
                .await
                .map(Reply::success)
                .map_err(provider_error),
            Self::Feed(provider_id, query) => services
                .providers
                .feed(&provider_id, &query)
                .await
                .map(Reply::success)
                .map_err(provider_error),
            Self::Category(provider_id, query) => services
                .providers
                .category(&provider_id, &query)
                .await
                .map(Reply::success)
                .map_err(provider_error),
            Self::Status => {
                let mut status = default_status();
                status.capabilities.history = true;
                status.capabilities.search = services.providers.search_available().unwrap_or(false);
                status.capabilities.playback = services.playback.is_some()
                    && services.providers.playback_available().unwrap_or(false);
                status.capabilities.account = services.account.is_some();
                if let Ok(list) = services.providers.list() {
                    status.providers = list.providers;
                }
                Ok(Reply::success(status))
            }
            Self::Discovery(provider_id) => services
                .providers
                .discovery(&provider_id)
                .await
                .map(Reply::success)
                .map_err(provider_error),
            Self::Suggestions(provider_id, term) => services
                .providers
                .suggestions(&provider_id, &term)
                .await
                .map(Reply::success)
                .map_err(provider_error),
            Self::ActorWorks(provider_id, actor_id) => services
                .providers
                .actor_works(&provider_id, &actor_id)
                .await
                .map(Reply::success)
                .map_err(provider_error),
            Self::Search {
                provider_id,
                term,
                offset,
                source,
                cursor,
            } => services
                .providers
                .legacy_search(
                    &provider_id,
                    &term,
                    offset,
                    source.as_deref(),
                    cursor.as_deref(),
                )
                .await
                .map(Reply::success)
                .map_err(provider_error),
            Self::Detail(provider_id, id, content) => services
                .providers
                .detail(&provider_id, &id, content.as_deref())
                .await
                .map(Reply::success)
                .map_err(provider_error),
            Self::SearchHistory => services
                .library
                .search_history()
                .await
                .map(Reply::success)
                .map_err(search_history_error),
            Self::ChangeSearchHistory(change) => services
                .library
                .change_search_history(change)
                .await
                .map(Reply::success)
                .map_err(search_history_error),
            Self::Library(owner) => match &services.account {
                Some(account) => account.library_snapshot(owner.as_deref()).await,
                None if owner.as_ref().is_some_and(|id| !id.is_empty()) => {
                    Err(LibraryError::OwnerChanged)
                }
                None => services.library.snapshot().await,
            }
            .map(Reply::success)
            .map_err(library_error),
            Self::Change(change) => if !hongguo_library::is_history(&change) {
                Err(LibraryError::InvalidInput)
            } else {
                match &services.account {
                    Some(account) => account.apply_history(change).await,
                    None => services.library.apply(change).await,
                }
            }
            .map(Reply::success)
            .map_err(library_error),
            Self::LibraryWriteSession(request) => match &services.account {
                Some(account) => account.write_session(request).await,
                None => services.library.write_session(request).await,
            }
            .map(Reply::success)
            .map_err(library_error),
            Self::LibraryOperation(identity, change) => match &services.account {
                Some(account) => account.apply_operation(identity, change).await,
                None => services.library.apply_operation(identity, change).await,
            }
            .map(Reply::success)
            .map_err(library_error),
            Self::Account => match &services.account {
                Some(account) => Ok(Reply::success(account.snapshot().await)),
                None => Err(Reply::failure(
                    501,
                    "CORE_NOT_IMPLEMENTED",
                    "此功能尚未开放",
                )),
            },
            Self::Reservations(query) => match &services.account {
                Some(account) => account
                    .reservation_snapshot(query)
                    .await
                    .map(Reply::success)
                    .map_err(account_error),
                None => Err(Reply::failure(
                    501,
                    "CORE_NOT_IMPLEMENTED",
                    "此功能尚未开放",
                )),
            },
            Self::SetReservation(request) => match &services.account {
                Some(account) => account
                    .set_reservation(request)
                    .await
                    .map(Reply::success)
                    .map_err(account_error),
                None => Err(Reply::failure(
                    501,
                    "CORE_NOT_IMPLEMENTED",
                    "此功能尚未开放",
                )),
            },
            Self::Notifications(query) => match &services.account {
                Some(account) => account
                    .notification_snapshot(query)
                    .await
                    .map(Reply::success)
                    .map_err(account_error),
                None => Err(Reply::failure(
                    501,
                    "CORE_NOT_IMPLEMENTED",
                    "此功能尚未开放",
                )),
            },
            Self::MarkNotificationsRead(request) => match &services.account {
                Some(account) => account
                    .mark_notifications_read(request)
                    .await
                    .map(Reply::success)
                    .map_err(account_error),
                None => Err(Reply::failure(
                    501,
                    "CORE_NOT_IMPLEMENTED",
                    "此功能尚未开放",
                )),
            },
            Self::Follow(query) => match &services.account {
                Some(account) => account
                    .follow_snapshot(query)
                    .await
                    .map(Reply::success)
                    .map_err(account_error),
                None => Err(Reply::failure(
                    501,
                    "CORE_NOT_IMPLEMENTED",
                    "此功能尚未开放",
                )),
            },
            Self::SetFollow(request) => match &services.account {
                Some(account) => account
                    .set_follow(request)
                    .await
                    .map(Reply::success)
                    .map_err(account_error),
                None => Err(Reply::failure(
                    501,
                    "CORE_NOT_IMPLEMENTED",
                    "此功能尚未开放",
                )),
            },
            Self::AccountState => match &services.account {
                Some(account) => account
                    .state()
                    .await
                    .map(Reply::success)
                    .map_err(account_error),
                None => Err(Reply::failure(
                    501,
                    "CORE_NOT_IMPLEMENTED",
                    "此功能尚未开放",
                )),
            },
            Self::AccountCommand(request) => match &services.account {
                Some(account) => account
                    .command(request)
                    .await
                    .map(Reply::success)
                    .map_err(account_error),
                None => Err(Reply::failure(
                    501,
                    "CORE_NOT_IMPLEMENTED",
                    "此功能尚未开放",
                )),
            },
            Self::Play(request) => match &services.playback {
                Some(playback) => playback
                    .resolve(&request)
                    .await
                    .map(|info| {
                        let media = Some(info.path.clone());
                        Reply {
                            media,
                            ..Reply::success(info)
                        }
                    })
                    .map_err(playback_error),
                None => Err(Reply::failure(
                    501,
                    "CORE_NOT_IMPLEMENTED",
                    "此功能尚未开放",
                )),
            },
            Self::Release(token) => match &services.playback {
                Some(playback) => playback
                    .release(&token)
                    .map(|()| Reply::success(json!({"released":true})))
                    .map_err(playback_error),
                None => Err(Reply::failure(
                    501,
                    "CORE_NOT_IMPLEMENTED",
                    "此功能尚未开放",
                )),
            },
            Self::PlaybackCache => match &services.playback {
                Some(playback) => {
                    let usage = playback.cache_usage();
                    Ok(Reply::success(json!({
                        "used_bytes": usage.used_bytes,
                        "reclaimable_entries": usage.reclaimable_entries,
                    })))
                }
                None => Err(Reply::failure(
                    501,
                    "CORE_NOT_IMPLEMENTED",
                    "此功能尚未开放",
                )),
            },
            Self::ClearPlaybackCache => match &services.playback {
                Some(playback) => {
                    let result = playback.clear_idle_cache();
                    Ok(Reply::success(json!({
                        "removed_entries": result.removed_entries,
                        "usage": {
                            "used_bytes": result.usage.used_bytes,
                            "reclaimable_entries": result.usage.reclaimable_entries,
                        },
                    })))
                }
                None => Err(Reply::failure(
                    501,
                    "CORE_NOT_IMPLEMENTED",
                    "此功能尚未开放",
                )),
            },
            Self::WatchStatistics(params) => match &services.account {
                Some(account) => account
                    .watch_statistics_snapshot(&params.owner_id, &params.owner_epoch, &params.day)
                    .await
                    .map(Reply::success)
                    .map_err(statistics_error),
                None => Err(Reply::failure(
                    501,
                    "CORE_NOT_IMPLEMENTED",
                    "此功能尚未开放",
                )),
            },
            Self::AppendWatchStatistics(params, batch) => match &services.account {
                Some(account) => {
                    if batch.owner_id != params.owner_id || batch.owner_epoch != params.owner_epoch
                    {
                        Err(statistics_error(WatchStatisticsError::InvalidInput))
                    } else {
                        account
                            .append_watch_statistics(
                                &params.owner_id,
                                &params.owner_epoch,
                                &params.day,
                                batch,
                            )
                            .await
                            .map(Reply::success)
                            .map_err(statistics_error)
                    }
                }
                None => Err(Reply::failure(
                    501,
                    "CORE_NOT_IMPLEMENTED",
                    "此功能尚未开放",
                )),
            },
            Self::ResetWatchStatistics(params) => match &services.account {
                Some(account) => account
                    .reset_watch_statistics(&params.owner_id, &params.owner_epoch, &params.day)
                    .await
                    .map(Reply::success)
                    .map_err(statistics_error),
                None => Err(Reply::failure(
                    501,
                    "CORE_NOT_IMPLEMENTED",
                    "此功能尚未开放",
                )),
            },
            Self::Unavailable => Err(Reply::failure(
                501,
                "CORE_NOT_IMPLEMENTED",
                "此功能尚未开放",
            )),
        };
        result.unwrap_or_else(|reply| reply)
    }
}
pub(crate) fn token(path: &str) -> Option<&str> {
    let value = path.strip_prefix("/minireel-proxy/media/")?;
    let token = value.strip_suffix(".m3u8").unwrap_or(value);
    (token.len() == 64
        && token
            .bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b)))
    .then_some(token)
}
pub(crate) fn catalog_error(error: CatalogError) -> Reply {
    let status = match error {
        CatalogError::InvalidInput
        | CatalogError::UnsupportedSource
        | CatalogError::UnsupportedContent => 400,
        CatalogError::NetworkDenied => 403,
        CatalogError::Timeout => 504,
        _ => 502,
    };
    Reply::failure(status, error.code(), &error.to_string())
}
pub(crate) fn provider_id(
    value: Option<&str>,
    default_provider_id: Option<&str>,
) -> Result<String, Reply> {
    normalize_provider_id(value, default_provider_id).map_err(provider_error)
}
pub(crate) fn provider_error(error: ProviderError) -> Reply {
    let status = match error {
        ProviderError::InvalidInput
        | ProviderError::IncompatibleProtocol
        | ProviderError::UnsupportedProvider
        | ProviderError::DisabledProvider
        | ProviderError::UnsupportedCapability
        | ProviderError::InvalidCursor
        | ProviderError::PluginInvalid => 400,
        ProviderError::PluginSignature | ProviderError::PermissionRequired => 409,
        ProviderError::NetworkDenied => 403,
        ProviderError::Timeout => 504,
        ProviderError::CursorCapacity => 503,
        _ => 502,
    };
    let code = match error {
        ProviderError::InvalidInput => "INVALID_CATALOG_QUERY",
        ProviderError::Timeout => "UPSTREAM_TIMEOUT",
        ProviderError::InvalidData => "UPSTREAM_INVALID_DATA",
        ProviderError::Transport => "UPSTREAM_UNAVAILABLE",
        ProviderError::Configuration => "CATALOG_CONFIGURATION_ERROR",
        _ => error.code(),
    };
    Reply::failure(status, code, &error.to_string())
}
pub(crate) fn library_error(error: LibraryError) -> Reply {
    let status = match error {
        LibraryError::InvalidInput => 400,
        LibraryError::NotImplemented => 501,
        LibraryError::OwnerChanged
        | LibraryError::SyncQueueFull
        | LibraryError::SessionExpired
        | LibraryError::OperationConflict
        | LibraryError::OperationSequence
        | LibraryError::OperationPending => 409,
        _ => 500,
    };
    Reply::failure(status, error.code(), &error.to_string())
}
pub(crate) fn playback_error(error: PlaybackError) -> Reply {
    let status = match error {
        PlaybackError::InvalidInput | PlaybackError::UnsupportedContent => 400,
        PlaybackError::AccessDenied => 403,
        PlaybackError::IdentityMismatch => 409,
        PlaybackError::Expired => 410,
        PlaybackError::QualityUnavailable
        | PlaybackError::UnsupportedMedia
        | PlaybackError::MediaTooLarge => 422,
        PlaybackError::Capacity => 503,
        PlaybackError::Timeout => 504,
        PlaybackError::Configuration | PlaybackError::Storage => 500,
        _ => 502,
    };
    Reply::failure(status, error.code(), &error.to_string())
}

pub(crate) fn search_history_error(error: SearchHistoryError) -> Reply {
    Reply::failure(
        if error.is_invalid_input() { 400 } else { 500 },
        error.code(),
        &error.to_string(),
    )
}

pub(crate) fn radar_error(error: RadarError) -> Reply {
    Reply::failure(error.status(), error.code(), error.message())
}

pub(crate) fn account_error(error: AccountError) -> Reply {
    let status = match error {
        AccountError::InvalidInput => 400,
        AccountError::NotImplemented => 501,
        AccountError::AttemptExpired
        | AccountError::Busy
        | AccountError::OwnerChanged
        | AccountError::LibrarySyncQueueFull
        | AccountError::FollowBusy
        | AccountError::ReservationBusy => 409,
        AccountError::FollowLoginRequired
        | AccountError::ReservationLoginRequired
        | AccountError::NotificationLoginRequired => 401,
        AccountError::Limited => 429,
        AccountError::Storage | AccountError::InvalidSession | AccountError::Library => 500,
        AccountError::Upstream
        | AccountError::IdentityMismatch
        | AccountError::FollowIncomplete
        | AccountError::FollowRejected
        | AccountError::FollowUnavailable
        | AccountError::FollowUncertain
        | AccountError::ReservationIncomplete
        | AccountError::ReservationRejected
        | AccountError::ReservationUnavailable
        | AccountError::ReservationUncertain
        | AccountError::NotificationIncomplete
        | AccountError::NotificationUnavailable => 502,
        AccountError::NotificationInvalidRead => 400,
    };
    Reply::failure(status, error.code(), &error.to_string())
}

pub(crate) fn statistics_error(error: WatchStatisticsError) -> Reply {
    let (status, code) = match error {
        WatchStatisticsError::InvalidInput => (400, "STATISTICS_REQUEST_INVALID"),
        WatchStatisticsError::OwnerChanged => (409, "ACCOUNT_OWNER_CHANGED"),
        WatchStatisticsError::RevisionChanged => (409, "STATISTICS_RESET"),
        WatchStatisticsError::BatchConflict => (409, "STATISTICS_BATCH_CONFLICT"),
        WatchStatisticsError::InvalidDatabase | WatchStatisticsError::Storage => {
            (503, "STATISTICS_STORAGE_UNAVAILABLE")
        }
        WatchStatisticsError::DailyLimit => (400, "STATISTICS_REQUEST_INVALID"),
    };
    Reply::failure(status, code, &error.to_string())
}

#[cfg(test)]
mod tests {
    use super::{Request, token};

    fn rejected(result: Result<Request, super::Reply>) -> super::Reply {
        match result {
            Err(reply) => reply,
            Ok(_) => panic!("request should be rejected"),
        }
    }

    #[test]
    fn media_release_accepts_the_hls_extension_without_loosening_identity() {
        let value = "a".repeat(64);
        assert_eq!(
            token(&format!("/minireel-proxy/media/{value}.m3u8")),
            Some(value.as_str())
        );
        assert!(token(&format!("/minireel-proxy/media/{value}.m3u8?url=secret")).is_none());
    }

    #[test]
    fn notification_routes_share_strict_query_and_body_parsing() {
        assert!(matches!(
            Request::parse("/api/v1/notifications?owner_id=1&owner_epoch=epoch", None),
            Ok(Request::Notifications(_))
        ));
        assert!(matches!(
            Request::parse(
                "/api/v1/notifications",
                Some(r#"{"owner_id":"1","owner_epoch":"epoch","all":true}"#)
            ),
            Ok(Request::MarkNotificationsRead(_))
        ));
        assert!(Request::parse("/api/v1/notifications?unexpected=1", None).is_err());
        assert!(
            Request::parse(
                "/api/v1/notifications?owner_id=1&owner_epoch=epoch",
                Some("{}")
            )
            .is_err()
        );
    }

    #[test]
    fn playback_cache_routes_reject_wrong_methods_queries_and_non_empty_objects() {
        assert!(matches!(
            Request::parse("/api/v1/play/cache", None),
            Ok(Request::PlaybackCache)
        ));
        assert!(matches!(
            Request::parse("/api/v1/play/cache/clear", Some("{}")),
            Ok(Request::ClearPlaybackCache)
        ));
        assert_eq!(
            rejected(Request::parse("/api/v1/play/cache", Some("{}"))).status,
            405
        );
        assert_eq!(
            rejected(Request::parse("/api/v1/play/cache/clear", None)).status,
            405
        );
        for (path, body) in [
            ("/api/v1/play/cache?extra=1", None),
            ("/api/v1/play/cache/clear?extra=1", Some("{}")),
            ("/api/v1/play/cache/clear", Some(r#"{"force":true}"#)),
            ("/api/v1/play/cache/clear", Some("[]")),
            ("/api/v1/play/cache/clear", Some("null")),
        ] {
            assert_eq!(
                rejected(Request::parse(path, body)).status,
                400,
                "{path} {body:?}"
            );
        }
        for method in ["POST", "PUT", "DELETE"] {
            assert_eq!(
                rejected(Request::parse_with_method(
                    "/api/v1/play/cache",
                    None,
                    Some(method),
                    None
                ))
                .status,
                405
            );
        }
        assert_eq!(
            rejected(Request::parse_with_method(
                "/api/v1/play/cache/clear",
                Some("{}"),
                Some("GET"),
                None,
            ))
            .status,
            405
        );
    }
}
