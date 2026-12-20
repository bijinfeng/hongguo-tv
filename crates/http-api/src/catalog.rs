use crate::{ApiError, failure};
use axum::{
    Json,
    body::Bytes,
    extract::{
        Path, Query, RawQuery, State,
        rejection::{JsonRejection, QueryRejection},
    },
    http::StatusCode,
    response::Response,
};
use hongguo_core::catalog::{
    ActorWorksResult, CategoryParams, CategoryResult, SearchDiscovery, SearchResult,
    SearchSuggestions, SeriesDetail,
};
use hongguo_provider_host::ProviderService;
use hongguo_provider_runtime::catalog::{
    CalendarQuery, CatalogError, CategoryQuery, FeedQuery, NewSeriesQuery, ProviderCalendarParams,
    ProviderCategoryParams, ProviderFeedParams, ProviderNewSeriesParams, ProviderRankParams,
    ProviderSeriesParams, RankQuery,
};
use hongguo_provider_runtime::providers::{
    AggregateSearchGroup, AggregateSearchResult, ProviderError, ProviderList, ProviderPluginChange,
    ProviderPluginChangeResult, ProviderPluginInfo, ProviderSelection,
};
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

/// Enabled and installed Content Providers, including disabled capability truth.
#[derive(Serialize, ToSchema)]
pub struct ProvidersResponse {
    /// Always true.
    pub ok: bool,
    /// Provider metadata in stable display order.
    pub data: ProviderList,
}

#[utoipa::path(get, path = "/api/v1/providers",
    responses((status = 200, body = ProvidersResponse), (status = 502, body = ApiError)))]
pub(crate) async fn providers(
    State(service): State<ProviderService>,
) -> Result<Json<ProvidersResponse>, Response> {
    let data = service.list().map_err(provider_failure)?;
    Ok(Json(ProvidersResponse { ok: true, data }))
}

/// One Provider's local, non-secret settings detail.
#[derive(Serialize, ToSchema)]
pub struct ProviderInfoResponse {
    /// Always true.
    pub ok: bool,
    /// Provider metadata plus plugin permission facts.
    pub data: ProviderPluginInfo,
}

#[utoipa::path(get, path = "/api/v1/providers/{provider_id}",
    params(("provider_id" = String, Path, description = "Stable Provider ID")),
    responses((status = 200, body = ProviderInfoResponse),
        (status = 400, body = ApiError),
        (status = 403, body = ApiError),
        (status = 409, body = ApiError),
        (status = 502, body = ApiError)))]
pub(crate) async fn provider_info(
    Path(provider_id): Path<String>,
    State(service): State<ProviderService>,
) -> Result<Json<ProviderInfoResponse>, Response> {
    let data = service
        .plugin_info(&provider_id)
        .map_err(provider_failure)?;
    Ok(Json(ProviderInfoResponse { ok: true, data }))
}

/// Successful local plugin lifecycle result.
#[derive(Serialize, ToSchema)]
pub struct ProviderChangeResponse {
    /// Always true.
    pub ok: bool,
    /// Provider identity and the new local state.
    pub data: ProviderPluginChangeResult,
}

#[utoipa::path(post, path = "/api/v1/providers/change",
    request_body = ProviderPluginChange,
    responses((status = 200, body = ProviderChangeResponse),
        (status = 400, body = ApiError),
        (status = 403, body = ApiError),
        (status = 409, body = ApiError),
        (status = 413, body = ApiError),
        (status = 502, body = ApiError)))]
pub(crate) async fn change_provider(
    State(service): State<ProviderService>,
    payload: Result<Json<ProviderPluginChange>, JsonRejection>,
) -> Result<Json<ProviderChangeResponse>, Response> {
    let Json(change) = payload.map_err(|_| {
        failure(
            StatusCode::BAD_REQUEST,
            "PROVIDER_REQUEST_INVALID",
            "内容源请求无效",
        )
    })?;
    let data = service.change_plugin(change).map_err(provider_failure)?;
    Ok(Json(ProviderChangeResponse { ok: true, data }))
}

/// Aggregated Provider search with independent states and continuation.
#[derive(Serialize, ToSchema)]
pub struct AggregateSearchResponse {
    /// Always true; inspect `data.state` for Provider failures.
    pub ok: bool,
    /// Provider-local groups.
    pub data: AggregateSearchResult,
}

/// One continued Provider group.
#[derive(Serialize, ToSchema)]
pub struct AggregateGroupResponse {
    /// Always true; inspect `data.state` for this group's failure.
    pub ok: bool,
    /// Only the requested Provider group.
    pub data: AggregateSearchGroup,
}

/// Successful public same-IP season selector.
#[derive(Serialize, ToSchema)]
pub struct SeriesSeasonsResponse {
    /// Always true.
    pub ok: bool,
    /// Ordered public seasons with explicit readiness and eligibility only.
    pub data: hongguo_core::catalog::SeriesSeasonsResult,
}
/// Successful verified next-season result, without navigating or preparing media.
#[derive(Serialize, ToSchema)]
pub struct NextSeasonResponse {
    /// Always true.
    pub ok: bool,
    /// Confirmed current season and optional nearest playable successor.
    pub data: hongguo_core::catalog::NextSeasonResult,
}
#[utoipa::path(get, path = "/api/v1/series/seasons",
    params(("provider_id" = Option<String>, Query, description = "Stable Provider ID; omitted uses the default Provider"),
        ("series_id" = String, Query, description = "Exact Provider-native series ID")),
    responses((status=200, body=SeriesSeasonsResponse),(status=400, body=ApiError),(status=405, body=ApiError),(status=413, body=ApiError),(status=502, body=ApiError),(status=504, body=ApiError)))]
pub(crate) async fn series_seasons(
    State(service): State<ProviderService>,
    RawQuery(raw): RawQuery,
    params: Result<Query<ProviderSeriesParams>, QueryRejection>,
    body: Bytes,
) -> Result<Json<SeriesSeasonsResponse>, Response> {
    if raw
        .as_ref()
        .is_some_and(|q| "/api/v1/series/seasons".len() + 1 + q.len() > 8192)
    {
        return Err(failure(
            StatusCode::PAYLOAD_TOO_LARGE,
            "BODY_TOO_LARGE",
            "Request exceeds limit",
        ));
    }
    if !body.is_empty() {
        return Err(catalog_failure(CatalogError::InvalidInput));
    }
    let Query(params) = params.map_err(|_| catalog_failure(CatalogError::InvalidInput))?;
    let provider_id =
        provider(&service, params.provider_id.as_deref()).map_err(provider_failure)?;
    let data = service
        .series_seasons(&provider_id, &params.series_id)
        .await
        .map_err(provider_failure)?;
    Ok(Json(SeriesSeasonsResponse { ok: true, data }))
}
#[utoipa::path(get, path = "/api/v1/series/next-season",
    params(("provider_id" = Option<String>, Query, description = "Stable Provider ID; omitted uses the default Provider"),
        ("series_id" = String, Query, description = "Exact Provider-native series ID")),
    responses((status=200, body=NextSeasonResponse),(status=400, body=ApiError),(status=405, body=ApiError),(status=413, body=ApiError),(status=502, body=ApiError),(status=504, body=ApiError)))]
pub(crate) async fn next_season(
    State(service): State<ProviderService>,
    RawQuery(raw): RawQuery,
    params: Result<Query<ProviderSeriesParams>, QueryRejection>,
    body: Bytes,
) -> Result<Json<NextSeasonResponse>, Response> {
    if raw
        .as_ref()
        .is_some_and(|q| "/api/v1/series/next-season".len() + 1 + q.len() > 8192)
    {
        return Err(failure(
            StatusCode::PAYLOAD_TOO_LARGE,
            "BODY_TOO_LARGE",
            "Request exceeds limit",
        ));
    }
    if !body.is_empty() {
        return Err(catalog_failure(CatalogError::InvalidInput));
    }
    let Query(params) = params.map_err(|_| catalog_failure(CatalogError::InvalidInput))?;
    let provider_id =
        provider(&service, params.provider_id.as_deref()).map_err(provider_failure)?;
    let data = service
        .next_season(&provider_id, &params.series_id)
        .await
        .map_err(provider_failure)?;
    Ok(Json(NextSeasonResponse { ok: true, data }))
}

/// Successful official anonymous ranking page with distinct drama/actor entries.
#[derive(Serialize, ToSchema)]
pub struct RankResponse {
    /// Always true.
    pub ok: bool,
    /// Ordered public summaries, selectors and exact continuation.
    pub data: hongguo_core::catalog::RankResult,
}
#[utoipa::path(get, path = "/api/v1/lists/rank",
    params(hongguo_core::catalog::RankParams,
        ("provider_id" = Option<String>, Query, description = "Stable Provider ID; omitted uses the default Provider")),
    responses((status = 200, body = RankResponse), (status = 400, body = ApiError),
        (status = 405, body = ApiError), (status = 413, body = ApiError), (status = 502, body = ApiError), (status = 504, body = ApiError)))]
pub(crate) async fn rankings(
    State(service): State<ProviderService>,
    params: Result<Query<ProviderRankParams>, QueryRejection>,
    RawQuery(raw): RawQuery,
    body: Bytes,
) -> Result<Json<RankResponse>, Response> {
    // Match the native bridge budget before decoding or performing any upstream work.
    if raw
        .as_ref()
        .is_some_and(|q| q.len() + "/api/v1/lists/rank?".len() > 8192)
    {
        return Err(crate::failure(
            StatusCode::PAYLOAD_TOO_LARGE,
            "BODY_TOO_LARGE",
            "Request exceeds limit",
        ));
    }
    if !body.is_empty() {
        return Err(catalog_failure(CatalogError::InvalidInput));
    }
    let Query(params) = params.map_err(|_| catalog_failure(CatalogError::InvalidInput))?;
    let provider_id =
        provider(&service, params.provider_id.as_deref()).map_err(provider_failure)?;
    let query = RankQuery::new(params.into()).map_err(catalog_failure)?;
    let data = service
        .rankings(&provider_id, &query)
        .await
        .map_err(provider_failure)?;
    Ok(Json(RankResponse { ok: true, data }))
}

/// Successful real anonymous channel page, independent of search and category pagination.
#[derive(Serialize, ToSchema)]
pub struct FeedResponse {
    /// Always true.
    pub ok: bool,
    /// Channel summaries with exact continuation context and aggregate diagnostics.
    pub data: hongguo_core::catalog::FeedResult,
}
#[utoipa::path(get, path = "/api/v1/lists/recommend",
    params(hongguo_core::catalog::FeedParams,
        ("provider_id" = Option<String>, Query, description = "Stable Provider ID; omitted uses the default Provider")),
    responses((status = 200, body = FeedResponse), (status = 400, body = ApiError),
        (status = 405, body = ApiError), (status = 502, body = ApiError), (status = 504, body = ApiError)))]
pub(crate) async fn feed(
    State(service): State<ProviderService>,
    params: Result<Query<ProviderFeedParams>, QueryRejection>,
    body: Bytes,
) -> Result<Json<FeedResponse>, Response> {
    if !body.is_empty() {
        return Err(catalog_failure(CatalogError::InvalidInput));
    }
    let Query(params) = params.map_err(|_| catalog_failure(CatalogError::InvalidInput))?;
    let provider_id =
        provider(&service, params.provider_id.as_deref()).map_err(provider_failure)?;
    let query = FeedQuery::new(params.into()).map_err(catalog_failure)?;
    let data = service
        .feed(&provider_id, &query)
        .await
        .map_err(provider_failure)?;
    Ok(Json(FeedResponse { ok: true, data }))
}

/// Successful anonymous category page with faithful cursor and optional selectors.
#[derive(Serialize, ToSchema)]
pub struct CategoryResponse {
    /// Always true.
    pub ok: bool,
    /// Bounded supported summaries and upstream continuation context.
    pub data: CategoryResult,
}
#[utoipa::path(get, path = "/api/v1/category",
    params(CategoryParams,
        ("provider_id" = Option<String>, Query, description = "Stable Provider ID; omitted uses the default Provider")),
    responses((status = 200, body = CategoryResponse), (status = 400, body = ApiError),
        (status = 405, body = ApiError), (status = 502, body = ApiError), (status = 504, body = ApiError)))]
pub(crate) async fn category(
    State(service): State<ProviderService>,
    params: Result<Query<ProviderCategoryParams>, QueryRejection>,
    body: Bytes,
) -> Result<Json<CategoryResponse>, Response> {
    if !body.is_empty() {
        return Err(catalog_failure(CatalogError::InvalidInput));
    }
    let Query(params) = params.map_err(|_| catalog_failure(CatalogError::InvalidInput))?;
    let provider_id =
        provider(&service, params.provider_id.as_deref()).map_err(provider_failure)?;
    let query = CategoryQuery::new(params.into()).map_err(catalog_failure)?;
    let data = service
        .category(&provider_id, &query)
        .await
        .map_err(provider_failure)?;
    Ok(Json(CategoryResponse { ok: true, data }))
}

/// Successful App or legacy website search page.
#[derive(Serialize, ToSchema)]
pub struct SearchResponse {
    /// Always true.
    pub ok: bool,
    /// Normalized page with an opaque App cursor when more results exist.
    pub data: SearchResult,
}
/// Successful ordinary drama detail.
#[derive(Serialize, ToSchema)]
pub struct DetailResponse {
    /// Always true.
    pub ok: bool,
    /// Requested drama, ordered episodes, cast and related summaries.
    pub data: SeriesDetail,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct SearchParams {
    q: String,
    #[serde(default)]
    offset: u32,
    source: Option<String>,
    cursor: Option<String>,
    provider_id: Option<String>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct DetailParams {
    series_id: String,
    content_type: Option<String>,
    provider_id: Option<String>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct SuggestionParams {
    q: String,
    provider_id: Option<String>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct ActorParams {
    actor_id: String,
    provider_id: Option<String>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct DiscoveryParams {
    provider_id: Option<String>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct AggregateParams {
    q: String,
    providers: Option<String>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct ContinueParams {
    q: String,
    provider_id: String,
    cursor: String,
}

/// Successful anonymous actor identity and ordered works.
#[derive(Serialize, ToSchema)]
pub struct ActorWorksResponse {
    /// Always true.
    pub ok: bool,
    /// Identity-bound actor summary and complete supported page works.
    pub data: ActorWorksResult,
}
#[utoipa::path(get, path = "/api/v1/actors/works",
    params(("actor_id" = String, Query, description = "Exact Provider-native actor ID"),
        ("provider_id" = Option<String>, Query, description = "Stable Provider ID; omitted uses the default Provider")),
    responses((status = 200, body = ActorWorksResponse), (status = 400, body = ApiError),
        (status = 405, body = ApiError), (status = 502, body = ApiError), (status = 504, body = ApiError)))]
pub(crate) async fn actor_works(
    State(service): State<ProviderService>,
    params: Result<Query<ActorParams>, QueryRejection>,
    body: Bytes,
) -> Result<Json<ActorWorksResponse>, Response> {
    if !body.is_empty() {
        return Err(catalog_failure(CatalogError::InvalidInput));
    }
    let Query(params) = params.map_err(|_| catalog_failure(CatalogError::InvalidInput))?;
    let provider_id =
        provider(&service, params.provider_id.as_deref()).map_err(provider_failure)?;
    let data = service
        .actor_works(&provider_id, &params.actor_id)
        .await
        .map_err(provider_failure)?;
    Ok(Json(ActorWorksResponse { ok: true, data }))
}

/// Successful anonymous current-term suggestions.
#[derive(Serialize, ToSchema)]
pub struct SuggestionsResponse {
    /// Always true.
    pub ok: bool,
    /// Bounded typed suggestions; empty terms do not access the upstream.
    pub data: SearchSuggestions,
}
#[utoipa::path(get, path = "/api/v1/search/suggestions",
    params(("q" = String, Query, description = "Trimmed current term, 0–100 Unicode characters; no controls"),
        ("provider_id" = Option<String>, Query, description = "Stable Provider ID; omitted uses the default Provider")),
    responses((status = 200, body = SuggestionsResponse), (status = 400, body = ApiError),
        (status = 405, body = ApiError), (status = 502, body = ApiError), (status = 504, body = ApiError)))]
pub(crate) async fn suggestions(
    State(service): State<ProviderService>,
    params: Result<Query<SuggestionParams>, QueryRejection>,
    body: Bytes,
) -> Result<Json<SuggestionsResponse>, Response> {
    if !body.is_empty() {
        return Err(catalog_failure(CatalogError::InvalidInput));
    }
    let Query(params) = params.map_err(|_| catalog_failure(CatalogError::InvalidInput))?;
    let provider_id =
        provider(&service, params.provider_id.as_deref()).map_err(provider_failure)?;
    let data = service
        .suggestions(&provider_id, &params.q)
        .await
        .map_err(provider_failure)?;
    Ok(Json(SuggestionsResponse { ok: true, data }))
}

#[utoipa::path(get, path = "/api/v1/search",
    params(("q" = String, Query, description = "Trimmed term, 1–80 Unicode characters"),
        ("offset" = Option<u32>, Query, description = "Website pages consumed, 0–100000"),
        ("source" = Option<String>, Query, description = "app (default) or web diagnostics"),
        ("cursor" = Option<String>, Query, description = "Opaque App continuation; send unchanged"),
        ("provider_id" = Option<String>, Query, description = "Stable Provider ID; omitted uses the default Provider")),
    responses((status = 200, body = SearchResponse), (status = 400, body = ApiError),
        (status = 403, body = ApiError), (status = 502, body = ApiError), (status = 504, body = ApiError)))]
pub(crate) async fn search(
    State(service): State<ProviderService>,
    params: Result<Query<SearchParams>, QueryRejection>,
) -> Result<Json<SearchResponse>, Response> {
    let Query(params) = params.map_err(|_| catalog_failure(CatalogError::InvalidInput))?;
    let provider_id =
        provider(&service, params.provider_id.as_deref()).map_err(provider_failure)?;
    let data = service
        .legacy_search(
            &provider_id,
            &params.q,
            params.offset,
            params.source.as_deref(),
            params.cursor.as_deref(),
        )
        .await
        .map_err(provider_failure)?;
    Ok(Json(SearchResponse { ok: true, data }))
}

#[utoipa::path(get, path = "/api/v1/series/detail",
    params(("series_id" = String, Query, description = "Exact Provider-native series ID"),
        ("content_type" = Option<String>, Query, description = "Creator albums (1003) are unsupported"),
        ("provider_id" = Option<String>, Query, description = "Stable Provider ID; omitted uses the default Provider")),
    responses((status = 200, body = DetailResponse), (status = 400, body = ApiError),
        (status = 403, body = ApiError), (status = 502, body = ApiError), (status = 504, body = ApiError)))]
pub(crate) async fn detail(
    State(service): State<ProviderService>,
    params: Result<Query<DetailParams>, QueryRejection>,
) -> Result<Json<DetailResponse>, Response> {
    let Query(params) = params.map_err(|_| catalog_failure(CatalogError::InvalidInput))?;
    let provider_id =
        provider(&service, params.provider_id.as_deref()).map_err(provider_failure)?;
    let data = service
        .detail(
            &provider_id,
            &params.series_id,
            params.content_type.as_deref(),
        )
        .await
        .map_err(provider_failure)?;
    Ok(Json(DetailResponse { ok: true, data }))
}
fn catalog_failure(error: CatalogError) -> Response {
    let status = match error {
        CatalogError::InvalidInput
        | CatalogError::UnsupportedSource
        | CatalogError::UnsupportedContent => StatusCode::BAD_REQUEST,
        CatalogError::NetworkDenied => StatusCode::FORBIDDEN,
        CatalogError::Timeout => StatusCode::GATEWAY_TIMEOUT,
        _ => StatusCode::BAD_GATEWAY,
    };
    failure(status, error.code(), &error.to_string())
}

fn provider(service: &ProviderService, value: Option<&str>) -> Result<String, ProviderError> {
    service.normalize_provider_id(value)
}

fn provider_failure(error: ProviderError) -> Response {
    let status = match error {
        ProviderError::InvalidInput
        | ProviderError::IncompatibleProtocol
        | ProviderError::UnsupportedProvider
        | ProviderError::DisabledProvider
        | ProviderError::UnsupportedCapability
        | ProviderError::InvalidCursor
        | ProviderError::PluginInvalid => StatusCode::BAD_REQUEST,
        ProviderError::PluginSignature | ProviderError::PermissionRequired => StatusCode::CONFLICT,
        ProviderError::NetworkDenied => StatusCode::FORBIDDEN,
        ProviderError::Timeout => StatusCode::GATEWAY_TIMEOUT,
        ProviderError::CursorCapacity => StatusCode::SERVICE_UNAVAILABLE,
        _ => StatusCode::BAD_GATEWAY,
    };
    let code = match error {
        ProviderError::InvalidInput => "INVALID_CATALOG_QUERY",
        ProviderError::Timeout => "UPSTREAM_TIMEOUT",
        ProviderError::InvalidData => "UPSTREAM_INVALID_DATA",
        ProviderError::Transport => "UPSTREAM_UNAVAILABLE",
        ProviderError::Configuration => "CATALOG_CONFIGURATION_ERROR",
        _ => error.code(),
    };
    failure(status, code, &error.to_string())
}

/// Successful anonymous public discovery snapshot.
#[derive(Serialize, ToSchema)]
pub struct DiscoveryResponse {
    /// Always true.
    pub ok: bool,
    /// Bounded public suggestions and boards.
    pub data: SearchDiscovery,
}
#[utoipa::path(get, path = "/api/v1/search/discovery",
    params(("provider_id" = Option<String>, Query, description = "Stable Provider ID; omitted uses the default Provider")),
    responses((status = 200, body = DiscoveryResponse), (status = 400, body = ApiError),
        (status = 502, body = ApiError), (status = 504, body = ApiError)))]
pub(crate) async fn discovery(
    State(service): State<ProviderService>,
    RawQuery(raw): RawQuery,
    params: Result<Query<DiscoveryParams>, QueryRejection>,
    body: Bytes,
) -> Result<Json<DiscoveryResponse>, Response> {
    if !body.is_empty()
        || raw.as_deref().is_some_and(|query| {
            query.is_empty()
                || query
                    .split('&')
                    .any(|part| part.is_empty() || !part.contains('='))
        })
    {
        return Err(catalog_failure(CatalogError::InvalidInput));
    }
    let Query(params) = params.map_err(|_| catalog_failure(CatalogError::InvalidInput))?;
    let provider_id =
        provider(&service, params.provider_id.as_deref()).map_err(provider_failure)?;
    let data = service
        .discovery(&provider_id)
        .await
        .map_err(provider_failure)?;
    Ok(Json(DiscoveryResponse { ok: true, data }))
}

/// Successful anonymous new series page.
#[derive(Serialize, ToSchema)]
pub struct NewSeriesResponse {
    /// Always true.
    pub ok: bool,
    /// Typed public entries and exact continuation context.
    pub data: hongguo_core::catalog::NewSeriesResult,
}
#[utoipa::path(get, path = "/api/v1/lists/new",
    params(hongguo_core::catalog::NewSeriesParams,
        ("provider_id" = Option<String>, Query, description = "Stable Provider ID; omitted uses the default Provider")),
    responses((status = 200, body = NewSeriesResponse), (status = 413, body = ApiError), (status = 400, body = ApiError),
        (status = 405, body = ApiError), (status = 502, body = ApiError), (status = 504, body = ApiError)))]
pub(crate) async fn new_series(
    State(service): State<ProviderService>,
    RawQuery(raw): RawQuery,
    params: Result<Query<ProviderNewSeriesParams>, QueryRejection>,
    body: Bytes,
) -> Result<Json<NewSeriesResponse>, Response> {
    if raw
        .as_ref()
        .is_some_and(|q| "/api/v1/lists/new".len() + 1 + q.len() > 8192)
    {
        return Err(failure(
            StatusCode::PAYLOAD_TOO_LARGE,
            "BODY_TOO_LARGE",
            "Request exceeds limit",
        ));
    }
    if !body.is_empty() {
        return Err(catalog_failure(CatalogError::InvalidInput));
    }
    let Query(params) = params.map_err(|_| catalog_failure(CatalogError::InvalidInput))?;
    let provider_id =
        provider(&service, params.provider_id.as_deref()).map_err(provider_failure)?;
    let query = NewSeriesQuery::new(params.into()).map_err(catalog_failure)?;
    let data = service
        .new_series(&provider_id, &query)
        .await
        .map_err(provider_failure)?;
    Ok(Json(NewSeriesResponse { ok: true, data }))
}

/// Successful anonymous calendar page.
#[derive(Serialize, ToSchema)]
pub struct CalendarResponse {
    /// Always true.
    pub ok: bool,
    /// Typed public entries and exact continuation context.
    pub data: hongguo_core::catalog::CalendarResult,
}
#[utoipa::path(get, path = "/api/v1/lists/calendar",
    params(hongguo_core::catalog::CalendarParams,
        ("provider_id" = Option<String>, Query, description = "Stable Provider ID; omitted uses the default Provider")),
    responses((status = 200, body = CalendarResponse), (status = 413, body = ApiError), (status = 400, body = ApiError),
        (status = 405, body = ApiError), (status = 502, body = ApiError), (status = 504, body = ApiError)))]
pub(crate) async fn calendar(
    State(service): State<ProviderService>,
    RawQuery(raw): RawQuery,
    params: Result<Query<ProviderCalendarParams>, QueryRejection>,
    body: Bytes,
) -> Result<Json<CalendarResponse>, Response> {
    if raw
        .as_ref()
        .is_some_and(|q| "/api/v1/lists/calendar".len() + 1 + q.len() > 8192)
    {
        return Err(failure(
            StatusCode::PAYLOAD_TOO_LARGE,
            "BODY_TOO_LARGE",
            "Request exceeds limit",
        ));
    }
    if !body.is_empty() {
        return Err(catalog_failure(CatalogError::InvalidInput));
    }
    let Query(params) = params.map_err(|_| catalog_failure(CatalogError::InvalidInput))?;
    let provider_id =
        provider(&service, params.provider_id.as_deref()).map_err(provider_failure)?;
    let query = CalendarQuery::new(params.into()).map_err(catalog_failure)?;
    let data = service
        .calendar(&provider_id, &query)
        .await
        .map_err(provider_failure)?;
    Ok(Json(CalendarResponse { ok: true, data }))
}

#[utoipa::path(get, path = "/api/v1/search/aggregate",
    params(("q" = String, Query, description = "Trimmed term, 1–80 Unicode characters"),
        ("providers" = Option<String>, Query, description = "all (default) or up to 8 comma-separated Provider IDs")),
    responses((status = 200, body = AggregateSearchResponse), (status = 400, body = ApiError),
        (status = 502, body = ApiError), (status = 504, body = ApiError)))]
pub(crate) async fn aggregate_search(
    State(service): State<ProviderService>,
    params: Result<Query<AggregateParams>, QueryRejection>,
    body: Bytes,
) -> Result<Json<AggregateSearchResponse>, Response> {
    if !body.is_empty() {
        return Err(catalog_failure(CatalogError::InvalidInput));
    }
    let Query(params) = params.map_err(|_| catalog_failure(CatalogError::InvalidInput))?;
    let selection =
        ProviderSelection::parse(params.providers.as_deref()).map_err(provider_failure)?;
    let data = service
        .aggregate_search(&params.q, selection)
        .await
        .map_err(provider_failure)?;
    Ok(Json(AggregateSearchResponse { ok: true, data }))
}

#[utoipa::path(get, path = "/api/v1/search/aggregate/continue",
    params(("q" = String, Query, description = "The exact original search term"),
        ("provider_id" = String, Query, description = "The group's Provider ID"),
        ("cursor" = String, Query, description = "That group's next_cursor, unchanged")),
    responses((status = 200, body = AggregateGroupResponse), (status = 400, body = ApiError),
        (status = 502, body = ApiError), (status = 504, body = ApiError)))]
pub(crate) async fn continue_search(
    State(service): State<ProviderService>,
    params: Result<Query<ContinueParams>, QueryRejection>,
    body: Bytes,
) -> Result<Json<AggregateGroupResponse>, Response> {
    if !body.is_empty() {
        return Err(catalog_failure(CatalogError::InvalidInput));
    }
    let Query(params) = params.map_err(|_| catalog_failure(CatalogError::InvalidInput))?;
    let provider_id = service
        .normalize_provider_id(Some(&params.provider_id))
        .map_err(provider_failure)?;
    let data = service
        .continue_search(&provider_id, &params.q, &params.cursor)
        .await
        .map_err(provider_failure)?;
    Ok(Json(AggregateGroupResponse { ok: true, data }))
}
