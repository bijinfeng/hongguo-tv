//! Loopback development transport. Public deployment requires session isolation first.
mod account;
mod catalog;
mod library;
mod playback;
mod radar;
mod search_history;
mod watch_statistics;

use axum::{
    Json, Router,
    extract::{FromRef, Request, State},
    http::{HeaderValue, Method, StatusCode, header},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::get,
};
use hongguo_core::CoreStatus;
use hongguo_library::LibraryStore;
use hongguo_playback_host::PlaybackService;
use hongguo_provider_hongguo::{
    AccountService, CatalogClient, registration as hongguo_registration,
};
use hongguo_provider_host::ProviderService;
use hongguo_provider_runtime::{catalog::CatalogError, status::default_status};
use hongguo_radar::RadarService;
use serde::Serialize;
use utoipa::{OpenApi, ToSchema};

/// Exact listener authority and allowed browser origin. No wildcard CORS.
#[derive(Clone)]
pub struct DevPolicy {
    authority: String,
    origin: Option<HeaderValue>,
    loopback_origins: bool,
}
impl DevPolicy {
    /// Construct a policy for the bound loopback port.
    pub fn new(port: u16, origin: Option<HeaderValue>) -> Self {
        Self {
            authority: format!("127.0.0.1:{port}"),
            origin,
            loopback_origins: false,
        }
    }
    /// Accept any `http://127.0.0.1:<port>` browser origin. Test hosts bind an ephemeral port
    /// that is only known after the API starts; previews still use [`Self::new`].
    pub fn new_loopback(port: u16) -> Self {
        Self {
            authority: format!("127.0.0.1:{port}"),
            origin: None,
            loopback_origins: true,
        }
    }
    fn allows_origin(&self, value: &HeaderValue) -> bool {
        if self.origin.as_ref() == Some(value) {
            return true;
        }
        self.loopback_origins
            && value
                .to_str()
                .ok()
                .and_then(|value| value.strip_prefix("http://127.0.0.1:"))
                .and_then(|port| port.parse::<u16>().ok())
                .is_some_and(|port| port != 0)
    }
}

/// Successful status result using the shared response envelope.
#[derive(Serialize, ToSchema)]
#[non_exhaustive]
pub struct StatusResponse {
    /// Successful request.
    pub ok: bool,
    /// Core state.
    pub data: CoreStatus,
}
impl Default for StatusResponse {
    fn default() -> Self {
        Self {
            ok: true,
            data: default_status(),
        }
    }
}

/// Machine-readable errors keep human copy independent of client branching.
#[derive(Default, Serialize, ToSchema)]
#[non_exhaustive]
pub struct ApiError {
    /// Always false.
    pub ok: bool,
    /// Stable error code.
    pub code: String,
    /// Human-readable description.
    pub error: String,
}
fn failure(status: StatusCode, code: &str, message: &str) -> Response {
    let mut response = (
        status,
        Json(ApiError {
            ok: false,
            code: code.into(),
            error: message.into(),
        }),
    )
        .into_response();
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    response
}

#[utoipa::path(get, path = "/api/v1/status", responses((status = 200, body = StatusResponse), (status = 403, body = ApiError)))]
async fn status(State(state): State<ApiState>) -> Json<StatusResponse> {
    let mut result = StatusResponse::default();
    result.data.capabilities.history = state.library.is_some();
    result.data.capabilities.search = state.providers.search_available().unwrap_or(false);
    result.data.capabilities.playback =
        state.playback.is_some() && state.providers.playback_available().unwrap_or(false);
    result.data.capabilities.account = state.account.is_some();
    if let Ok(list) = state.providers.list() {
        result.data.providers = list.providers;
    }
    Json(result)
}
#[utoipa::path(get, path = "/healthz", responses((status = 200, description = "Process is ready")))]
async fn health() -> StatusCode {
    StatusCode::OK
}
async fn unavailable() -> Response {
    failure(
        StatusCode::NOT_IMPLEMENTED,
        "CORE_NOT_IMPLEMENTED",
        "此功能尚未开放",
    )
}
async fn not_found() -> Response {
    failure(StatusCode::NOT_FOUND, "NOT_FOUND", "Unknown route")
}

async fn boundary(State(policy): State<DevPolicy>, req: Request, next: Next) -> Response {
    let headers = req.headers();
    let origin = headers.get(header::ORIGIN);
    let allowed = headers.get(header::HOST).and_then(|h| h.to_str().ok())
        == Some(&policy.authority)
        && headers.get_all(header::HOST).iter().count() == 1
        && headers.get_all(header::ORIGIN).iter().count() <= 1
        && origin.is_none_or(|h| policy.allows_origin(h))
        && headers
            .get("sec-fetch-site")
            .is_none_or(|h| h != "cross-site");
    if !allowed {
        return failure(
            StatusCode::FORBIDDEN,
            "FORBIDDEN_ORIGIN",
            "Request origin is not allowed",
        );
    }
    if req.method() == Method::POST
        && headers
            .get(header::CONTENT_TYPE)
            .and_then(|v| v.to_str().ok())
            .is_none_or(|v| v.split(';').next().unwrap_or("").trim() != "application/json")
    {
        return failure(
            StatusCode::UNSUPPORTED_MEDIA_TYPE,
            "JSON_REQUIRED",
            "Expected application/json",
        );
    }
    let cors = origin.cloned();
    let body_limit = if req.uri().path() == "/api/v1/providers/change" {
        1024 * 1024
    } else {
        32 * 1024
    };
    let (parts, body) = req.into_parts();
    let bytes = match axum::body::to_bytes(body, body_limit).await {
        Ok(bytes) => bytes,
        Err(_) => {
            return failure(
                StatusCode::PAYLOAD_TOO_LARGE,
                "BODY_TOO_LARGE",
                "Request exceeds the route body limit",
            );
        }
    };
    let req = Request::from_parts(parts, axum::body::Body::from(bytes));
    let mut response = if req.method() == Method::OPTIONS && cors.is_some() {
        StatusCode::NO_CONTENT.into_response()
    } else {
        next.run(req).await
    };
    if let Some(origin) = cors.clone() {
        response
            .headers_mut()
            .insert(header::ACCESS_CONTROL_ALLOW_ORIGIN, origin);
        response
            .headers_mut()
            .insert(header::VARY, HeaderValue::from_static("Origin"));
        response.headers_mut().insert(
            header::ACCESS_CONTROL_ALLOW_METHODS,
            HeaderValue::from_static("GET, HEAD, POST, DELETE, OPTIONS"),
        );
        response.headers_mut().insert(
            header::ACCESS_CONTROL_ALLOW_HEADERS,
            HeaderValue::from_static("Content-Type, Range"),
        );
    }
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    if cors.is_some() {
        response.headers_mut().insert(
            header::ACCESS_CONTROL_EXPOSE_HEADERS,
            HeaderValue::from_static("Content-Range, Accept-Ranges, Content-Length"),
        );
    }
    response
}

/// Build the API with bounded JSON and explicit content migration failures.
pub fn router(policy: DevPolicy) -> Result<Router, CatalogError> {
    Ok(router_with_catalog(policy, CatalogClient::new()?))
}

/// Build with an explicitly initialized catalog; fixture tests can inject a loopback client.
pub fn router_with_catalog(policy: DevPolicy, catalog: CatalogClient) -> Router {
    router_with_services(policy, catalog, None)
}

#[derive(Clone)]
pub(crate) struct ApiState {
    catalog: CatalogClient,
    providers: ProviderService,
    library: Option<LibraryStore>,
    playback: Option<PlaybackService>,
    radar: Option<RadarService>,
    account: Option<AccountService>,
}
impl FromRef<ApiState> for CatalogClient {
    fn from_ref(state: &ApiState) -> Self {
        state.catalog.clone()
    }
}
impl FromRef<ApiState> for ProviderService {
    fn from_ref(state: &ApiState) -> Self {
        state.providers.clone()
    }
}

#[derive(Clone)]
pub(crate) struct MediaState {
    playback: Option<PlaybackService>,
}
impl FromRef<ApiState> for MediaState {
    fn from_ref(state: &ApiState) -> Self {
        Self {
            playback: state.playback.clone(),
        }
    }
}

/// Native loopback listener: opaque media only, with no business or health routes.
pub fn media_router(policy: DevPolicy, playback: PlaybackService) -> Router {
    Router::new()
        .route(
            "/minireel-proxy/media/{token}",
            get(playback::media).head(playback::head_media),
        )
        .route(
            "/minireel-proxy/media/{token}/hls/{kind}/{resource}",
            get(playback::hls_media).head(playback::head_hls_media),
        )
        .fallback(not_found)
        .with_state(MediaState {
            playback: Some(playback),
        })
        .layer(middleware::from_fn_with_state(policy, boundary))
}

/// Attach explicitly initialized services; absence of storage keeps library unavailable.
pub fn router_with_services(
    policy: DevPolicy,
    catalog: CatalogClient,
    library: Option<LibraryStore>,
) -> Router {
    router_with_playback(policy, catalog, library, None)
}

/// Attach an initialized playback service; omitted services remain explicitly unavailable.
pub fn router_with_playback(
    policy: DevPolicy,
    catalog: CatalogClient,
    library: Option<LibraryStore>,
    playback: Option<PlaybackService>,
) -> Router {
    router_with_radar(policy, catalog, library, playback, None)
}

/// Attach the independent ranking snapshot service without changing existing fixtures.
pub fn router_with_radar(
    policy: DevPolicy,
    catalog: CatalogClient,
    library: Option<LibraryStore>,
    playback: Option<PlaybackService>,
    radar: Option<RadarService>,
) -> Router {
    router_with_account(policy, catalog, library, playback, radar, None)
}

/// Attach the authenticated local coordinator; public multiuser hosting remains unsupported.
pub fn router_with_account(
    policy: DevPolicy,
    catalog: CatalogClient,
    library: Option<LibraryStore>,
    playback: Option<PlaybackService>,
    radar: Option<RadarService>,
    account: Option<AccountService>,
) -> Router {
    let providers = ProviderService::with_registrations(vec![
        hongguo_registration(catalog.clone()).expect("built-in Provider package must initialize"),
    ])
    .expect("built-in Provider descriptor must validate");
    router_with_provider_service(
        policy, catalog, providers, library, playback, radar, account,
    )
}

/// Share one already assembled Provider registry across every route.
pub fn router_with_provider_service(
    policy: DevPolicy,
    catalog: CatalogClient,
    providers: ProviderService,
    library: Option<LibraryStore>,
    playback: Option<PlaybackService>,
    radar: Option<RadarService>,
    account: Option<AccountService>,
) -> Router {
    Router::new()
        .route("/healthz", get(health))
        .route("/api/v1/status", get(status))
        .route("/api/v1/radar", get(radar::get))
        .route("/api/v1/search", get(catalog::search))
        .route("/api/v1/providers", get(catalog::providers))
        .route(
            "/api/v1/providers/change",
            axum::routing::post(catalog::change_provider),
        )
        .route(
            "/api/v1/providers/{provider_id}",
            get(catalog::provider_info),
        )
        .route("/api/v1/search/aggregate", get(catalog::aggregate_search))
        .route(
            "/api/v1/search/aggregate/continue",
            get(catalog::continue_search),
        )
        .route("/api/v1/search/discovery", get(catalog::discovery))
        .route("/api/v1/search/suggestions", get(catalog::suggestions))
        .route("/api/v1/actors/works", get(catalog::actor_works))
        .route("/api/v1/category", get(catalog::category))
        .route("/api/v1/series/seasons", get(catalog::series_seasons))
        .route("/api/v1/series/next-season", get(catalog::next_season))
        .route("/api/v1/lists/rank", get(catalog::rankings))
        .route("/api/v1/lists/recommend", get(catalog::feed))
        .route("/api/v1/lists/new", get(catalog::new_series))
        .route("/api/v1/lists/calendar", get(catalog::calendar))
        .route(
            "/api/v1/search/history",
            get(search_history::get).post(search_history::change),
        )
        .route("/api/v1/series/detail", get(catalog::detail))
        .route("/api/v1/play/info", get(playback::info))
        .route("/api/v1/play/cache", get(playback::cache))
        .route(
            "/api/v1/play/cache/clear",
            axum::routing::post(playback::cache_clear),
        )
        .route(
            "/api/v1/play/release",
            axum::routing::post(playback::release),
        )
        .route(
            "/minireel-proxy/media/{token}",
            get(playback::media).head(playback::head_media),
        )
        .route(
            "/minireel-proxy/media/{token}/hls/{kind}/{resource}",
            get(playback::hls_media).head(playback::head_hls_media),
        )
        .route("/api/v1/library", get(library::get).post(library::change))
        .route(
            "/api/v1/library/session",
            axum::routing::post(library::session),
        )
        .route(
            "/api/v1/library/operation",
            axum::routing::post(library::operation),
        )
        .route("/api/v1/account", get(account::read_account))
        .route(
            "/api/v1/watch-statistics",
            get(watch_statistics::get)
                .post(watch_statistics::append)
                .delete(watch_statistics::reset),
        )
        .route(
            "/api/v1/follow",
            get(account::read_follow).post(account::set_follow),
        )
        .route(
            "/api/v1/reservations",
            get(account::read_reservations).post(account::set_reservation),
        )
        .route(
            "/api/v1/notifications",
            get(account::read_notifications).post(account::mark_notifications_read),
        )
        .route("/api/v1/account/state", get(account::state))
        .route(
            "/api/v1/account/command",
            axum::routing::post(account::command),
        )
        .route(
            "/api/v1/account/qr/{action}",
            get(unavailable).post(unavailable),
        )
        .fallback(not_found)
        .method_not_allowed_fallback(|| async {
            failure(
                StatusCode::METHOD_NOT_ALLOWED,
                "METHOD_NOT_ALLOWED",
                "Method not allowed",
            )
        })
        .with_state(ApiState {
            catalog,
            providers,
            library,
            playback,
            radar,
            account,
        })
        .layer(middleware::from_fn_with_state(policy, boundary))
}

#[derive(OpenApi)]
#[openapi(
    paths(
        status,
        health,
        account::read_account,
        account::state,
        account::command,
        account::read_follow,
        account::set_follow,
        account::read_reservations,
        account::set_reservation,
        account::read_notifications,
        account::mark_notifications_read,
        radar::get,
        catalog::search,
        catalog::providers,
        catalog::provider_info,
        catalog::change_provider,
        catalog::aggregate_search,
        catalog::continue_search,
        catalog::discovery,
        catalog::suggestions,
        catalog::actor_works,
        catalog::category,
        catalog::feed,
        catalog::series_seasons,
        catalog::next_season,
        catalog::new_series,
        catalog::calendar,
        catalog::rankings,
        catalog::detail,
        library::get,
        library::change,
        library::session,
        library::operation,
        search_history::get,
        search_history::change,
        playback::info,
        playback::cache,
        playback::cache_clear,
        playback::release,
        playback::media,
        playback::head_media,
        playback::hls_media,
        playback::head_hls_media,
        watch_statistics::get,
        watch_statistics::append,
        watch_statistics::reset
    ),
    components(schemas(
        StatusResponse,
        CoreStatus,
        hongguo_core::Capabilities,
        ApiError,
        account::AccountResponse,
        account::AccountStateResponse,
        account::FollowResponse,
        account::FollowMutationResponse,
        hongguo_core::account::FollowQuery,
        hongguo_core::account::FollowItem,
        hongguo_core::account::FollowSnapshot,
        hongguo_core::account::FollowMutationRequest,
        hongguo_core::account::FollowMutationResult,
        account::ReservationsResponse,
        account::ReservationMutationResponse,
        account::NotificationsResponse,
        hongguo_core::account::ReservationTarget,
        hongguo_core::account::ReservationQuery,
        hongguo_core::account::ReservationItem,
        hongguo_core::account::ReservationSnapshot,
        hongguo_core::account::ReservationMutationRequest,
        hongguo_core::account::ReservationMutationResult,
        hongguo_core::account::NotificationKind,
        hongguo_core::account::NotificationItem,
        hongguo_core::account::NotificationQuery,
        hongguo_core::account::NotificationMarkReadRequest,
        hongguo_core::account::NotificationSnapshot,
        hongguo_core::catalog::SeriesStatus,
        hongguo_core::account::Account,
        hongguo_core::account::AccountProfile,
        hongguo_core::account::AccountLogin,
        hongguo_core::account::LoginMethod,
        hongguo_core::account::LoginState,
        hongguo_core::account::AccountCommand,
        hongguo_core::account::AccountCommandRequest,
        hongguo_core::account::AccountCommandResult,
        hongguo_core::account::AccountSyncStatus,
        hongguo_core::account::AccountSyncState,
        hongguo_core::account::GuestHistoryStatus,
        hongguo_core::account::GuestHistoryImportResult,
        radar::RadarResponse,
        hongguo_radar::RadarSnapshot,
        hongguo_radar::RadarRanks,
        hongguo_radar::RadarRankBucket,
        hongguo_radar::RadarRankItem,
        hongguo_radar::RadarGrowth,
        hongguo_radar::RadarGrowthItem,
        hongguo_radar::RadarKind,
        catalog::SearchResponse,
        catalog::ProvidersResponse,
        catalog::ProviderInfoResponse,
        catalog::ProviderChangeResponse,
        catalog::AggregateSearchResponse,
        catalog::AggregateGroupResponse,
        hongguo_core::providers::ProviderList,
        hongguo_core::providers::ProviderPluginInfo,
        hongguo_core::providers::ProviderPluginAction,
        hongguo_core::providers::ProviderPluginChange,
        hongguo_core::providers::ProviderPluginChangeResult,
        hongguo_core::providers::ProviderDescriptor,
        hongguo_core::providers::ProviderCapabilities,
        hongguo_core::providers::RouteDescriptor,
        hongguo_core::providers::ProviderTrust,
        hongguo_core::providers::ProviderRouteKind,
        hongguo_core::providers::AggregateSearchResult,
        hongguo_core::providers::AggregateSearchGroup,
        hongguo_core::providers::AggregateSearchState,
        hongguo_core::providers::ProviderGroupState,
        hongguo_core::providers::ProviderFailure,
        catalog::DiscoveryResponse,
        catalog::SuggestionsResponse,
        catalog::ActorWorksResponse,
        catalog::CategoryResponse,
        catalog::FeedResponse,
        catalog::SeriesSeasonsResponse,
        catalog::NextSeasonResponse,
        hongguo_core::catalog::SeriesSeason,
        hongguo_core::catalog::SeriesSeasonsResult,
        hongguo_core::catalog::NextSeasonResult,
        catalog::NewSeriesResponse,
        catalog::CalendarResponse,
        hongguo_core::catalog::NewSeriesResult,
        hongguo_core::catalog::CalendarResult,
        hongguo_core::catalog::CalendarSchema,
        hongguo_core::catalog::CalendarEntry,
        hongguo_core::catalog::CalendarItem,
        catalog::RankResponse,
        hongguo_core::catalog::RankResult,
        hongguo_core::catalog::RankItem,
        hongguo_core::catalog::RankEntry,
        hongguo_core::catalog::RankOption,
        hongguo_core::catalog::RankPanel,
        hongguo_core::catalog::FeedResult,
        hongguo_core::catalog::FeedDiagnostics,
        hongguo_core::catalog::CategoryResult,
        hongguo_core::catalog::CategoryFilterRow,
        hongguo_core::catalog::CategoryFilterOption,
        hongguo_core::catalog::ActorSummary,
        hongguo_core::catalog::ActorWorksResult,
        hongguo_core::catalog::SearchSuggestions,
        hongguo_core::catalog::SearchSuggestion,
        hongguo_core::catalog::SuggestionKind,
        hongguo_core::catalog::SearchDiscovery,
        hongguo_core::catalog::DiscoveryItem,
        hongguo_core::catalog::DiscoveryBoard,
        hongguo_core::catalog::DiscoveryBoardKind,
        catalog::DetailResponse,
        hongguo_core::catalog::SeriesDetail,
        hongguo_core::catalog::SeriesActor,
        hongguo_core::catalog::Drama,
        hongguo_core::catalog::Episode,
        hongguo_core::catalog::SearchResult,
        library::LibraryResponse,
        library::LibraryWriteSessionResponse,
        library::LibraryOperationResponse,
        hongguo_core::library::LibraryWriteSessionRequest,
        hongguo_core::library::LibraryWriteSession,
        hongguo_core::library::LibraryOperation,
        hongguo_core::library::LibraryOperationIdentity,
        hongguo_core::library::LibraryOperationOutcome,
        search_history::SearchHistoryResponse,
        hongguo_core::library::SearchHistory,
        hongguo_core::library::SearchHistoryChange,
        playback::PlayResponse,
        playback::ReleaseRequest,
        playback::ReleaseResponse,
        playback::ReleaseResult,
        playback::PlaybackCacheUsageDto,
        playback::PlaybackCacheResponse,
        playback::PlaybackCacheClearRequest,
        playback::PlaybackCacheClearResultDto,
        playback::PlaybackCacheClearResponse,
        hongguo_core::playback::PlayInfo,
        hongguo_core::library::Entry,
        hongguo_core::library::Library,
        hongguo_core::library::LibraryChange,
        hongguo_core::library::LibraryKind,
        hongguo_core::library::FavoriteEntry,
        hongguo_core::library::Progress,
        hongguo_watch_statistics::WatchStatisticsContentType,
        hongguo_watch_statistics::WatchStatisticsSegment,
        hongguo_watch_statistics::WatchStatisticsScope,
        hongguo_watch_statistics::WatchStatisticsBatch,
        hongguo_watch_statistics::WatchStatisticsBucket,
        hongguo_watch_statistics::WatchStatisticsDay,
        hongguo_watch_statistics::WatchStatisticsSnapshot,
        hongguo_watch_statistics::WatchStatisticsAppendResult,
        watch_statistics::WatchStatisticsParams,
        watch_statistics::WatchStatisticsResponse,
        watch_statistics::WatchStatisticsAppendResponse
    ))
)]
struct ApiDoc;

/// Export the shared generated contract without private account credentials.
pub fn openapi() -> utoipa::openapi::OpenApi {
    use utoipa::openapi::{
        Ref, RefOr,
        schema::{AdditionalProperties, Schema},
    };
    let mut doc = ApiDoc::openapi();
    if let Some(components) = &mut doc.components {
        let progress = components.schemas.get("Progress").cloned();
        if let (
            Some(RefOr::T(Schema::Object(mut progress))),
            Some(RefOr::T(Schema::OneOf(change))),
        ) = (progress, components.schemas.get_mut("LibraryChange"))
        {
            // Utoipa 6 adds the tag via allOf, conflicting with the closed Progress object.
            if let Some(RefOr::T(Schema::AllOf(variant))) = change.items.first()
                && let Some(RefOr::T(Schema::Object(tag))) = variant.items.last()
            {
                progress.properties.extend(tag.properties.clone());
                progress.required.extend(tag.required.clone());
                change.items[0] = Schema::Object(progress).into();
            }
        }
        // Utoipa omits enum-level deny_unknown_fields on inline tagged variants.
        for name in ["LibraryChange", "AccountCommand"] {
            if let Some(RefOr::T(Schema::OneOf(command))) = components.schemas.get_mut(name) {
                for variant in &mut command.items {
                    if let RefOr::T(Schema::Object(object)) = variant {
                        object.additional_properties =
                            Some(Box::new(AdditionalProperties::FreeForm(false)));
                    }
                }
            }
        }
        // Compatibility names reference the canonical contracts instead of duplicating variants.
        for (alias, canonical) in [
            ("HistoryChange", "LibraryChange"),
            ("HistoryKind", "LibraryKind"),
        ] {
            components
                .schemas
                .insert(alias.into(), Ref::from_schema_name(canonical).into());
        }
    }
    doc
}
