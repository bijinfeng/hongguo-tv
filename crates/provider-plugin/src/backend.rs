use crate::{LoadedPlugin, xml};
use futures_util::{StreamExt, stream};
use hongguo_core::{
    catalog::{Drama, Episode, SeriesDetail},
    playback::MediaKind,
    providers::plugin::{
        DeclarativeDetail, DeclarativeEpisode, DeclarativeMapping, DeclarativePlayback,
        DeclarativePlaybackMapping, DeclarativeSearch, HttpMethod, HttpTemplate,
        PLUGIN_REMOTE_PROTOCOL_VERSION, PluginDetailPayload, PluginEpisodesPayload,
        PluginEpisodesReply, PluginFormat, PluginManifest, PluginPlaybackCandidate,
        PluginPlaybackPayload, PluginPlaybackReply, PluginRemoteEnvelope, PluginRemoteOperation,
        PluginRemoteRequest, PluginRoute, PluginSearchPage, PluginSearchPayload,
    },
};
use hongguo_network::{NetworkGuard, NetworkMethod, NetworkRequest};
use hongguo_provider_runtime::{
    catalog::{CatalogBackend, CatalogError, ProviderSearchPage},
    playback::{
        MediaNetworkPolicy, MediaRepresentation, PlaybackBackend, PlaybackCandidate,
        PlaybackCandidateStream, PlaybackError, PlaybackRequest, normalize_quality,
    },
    providers::{ProviderError, valid_native_id},
};
use reqwest::Url;
use serde::Deserialize;
use serde_json::Value;
use std::{future::Future, pin::Pin, time::Duration};

type BoxFuture<'a, T> = Pin<Box<dyn Future<Output = T> + Send + 'a>>;
const SEARCH_LIMIT: usize = 4 * 1024 * 1024;
const DETAIL_LIMIT: usize = 12 * 1024 * 1024;
const PLAYBACK_LIMIT: usize = 512 * 1024;
const MAX_PLAYBACK_CANDIDATES: usize = 16;
const REQUEST_TIMEOUT: Duration = Duration::from_secs(12);

#[derive(Clone)]
/// Concrete remote-service or declarative Provider adapter.
pub struct PluginBackend {
    provider_id: String,
    search_routes: Vec<SearchRoute>,
    detail_routes: Vec<DetailRoute>,
    playback_routes: Vec<PlaybackRoute>,
    media_policy: MediaNetworkPolicy,
}

#[derive(Clone)]
enum SearchRoute {
    Remote(RemoteRoute),
    Declarative {
        route_id: String,
        guard: NetworkGuard,
        spec: DeclarativeSearch,
    },
}

#[derive(Clone)]
enum DetailRoute {
    Remote(RemoteRoute),
    Declarative {
        route_id: String,
        guard: NetworkGuard,
        spec: Box<DeclarativeDetail>,
    },
}

#[derive(Clone)]
enum PlaybackRoute {
    Remote(RemoteRoute),
    Declarative {
        route_id: String,
        guard: NetworkGuard,
        spec: Box<DeclarativePlayback>,
    },
}

#[derive(Clone)]
struct RemoteRoute {
    route_id: String,
    provider_id: String,
    base_url: Url,
    guard: NetworkGuard,
}

impl PluginBackend {
    /// Build validated routes for an already verified and approved plugin.
    pub fn build(loaded: &LoadedPlugin, allow_loopback: bool) -> Result<Self, ProviderError> {
        Self::from_manifest(&loaded.manifest, allow_loopback)
    }

    fn from_manifest(
        manifest: &PluginManifest,
        allow_loopback: bool,
    ) -> Result<Self, ProviderError> {
        let guard = NetworkGuard::new(
            manifest.permissions.network_domains.iter().cloned(),
            allow_loopback,
        )?;
        let mut routes = manifest.routes.iter().collect::<Vec<_>>();
        routes.sort_by_key(|route| route_priority(route));
        let mut search_routes = Vec::new();
        let mut detail_routes = Vec::new();
        let mut playback_routes = Vec::new();
        for route in routes {
            match route {
                PluginRoute::Remote {
                    route_id, base_url, ..
                } => {
                    let remote = RemoteRoute {
                        route_id: route_id.clone(),
                        provider_id: manifest.provider.provider_id.clone(),
                        base_url: Url::parse(base_url).map_err(|_| ProviderError::PluginInvalid)?,
                        guard: guard.clone(),
                    };
                    search_routes.push(SearchRoute::Remote(remote.clone()));
                    detail_routes.push(DetailRoute::Remote(remote.clone()));
                    if manifest.provider.capabilities.playback_resolve {
                        playback_routes.push(PlaybackRoute::Remote(remote));
                    }
                }
                PluginRoute::Declarative {
                    route_id,
                    operations,
                    ..
                } => {
                    if let Some(spec) = &operations.search {
                        search_routes.push(SearchRoute::Declarative {
                            route_id: route_id.clone(),
                            guard: guard.clone(),
                            spec: spec.clone(),
                        });
                    }
                    if let Some(spec) = &operations.detail {
                        detail_routes.push(DetailRoute::Declarative {
                            route_id: route_id.clone(),
                            guard: guard.clone(),
                            spec: Box::new(spec.clone()),
                        });
                    }
                    if let Some(spec) = &operations.playback {
                        playback_routes.push(PlaybackRoute::Declarative {
                            route_id: route_id.clone(),
                            guard: guard.clone(),
                            spec: Box::new(spec.clone()),
                        });
                    }
                }
            }
        }
        if search_routes.is_empty() && detail_routes.is_empty() && playback_routes.is_empty() {
            return Err(ProviderError::PluginInvalid);
        }
        Ok(Self {
            provider_id: manifest.provider.provider_id.clone(),
            search_routes,
            detail_routes,
            playback_routes,
            media_policy: MediaNetworkPolicy::allowlisted(
                manifest.permissions.network_domains.clone(),
                allow_loopback,
            ),
        })
    }

    async fn search_page(
        &self,
        term: &str,
        cursor: Option<&str>,
    ) -> Result<ProviderSearchPage, CatalogError> {
        let mut last = CatalogError::UnsupportedSource;
        for route in &self.search_routes {
            let result = match route {
                SearchRoute::Remote(route) => {
                    remote_search(route, &self.provider_id, term, cursor).await
                }
                SearchRoute::Declarative {
                    route_id,
                    guard,
                    spec,
                } => {
                    declarative_search(guard, &self.provider_id, route_id, spec, term, cursor).await
                }
            };
            match result {
                Ok(page) => return Ok(page),
                Err(error) if retry_route(&error) => last = error,
                Err(error) => return Err(error),
            }
        }
        Err(last)
    }

    async fn detail_page(
        &self,
        series_id: &str,
        content_type: Option<&str>,
    ) -> Result<SeriesDetail, CatalogError> {
        let mut last = CatalogError::UnsupportedSource;
        for route in &self.detail_routes {
            let result = match route {
                DetailRoute::Remote(route) => {
                    remote_detail(route, &self.provider_id, series_id, content_type).await
                }
                DetailRoute::Declarative {
                    route_id,
                    guard,
                    spec,
                } => declarative_detail(guard, &self.provider_id, route_id, spec, series_id).await,
            };
            match result {
                Ok(detail) => return Ok(detail),
                Err(error) if retry_route(&error) => last = error,
                Err(error) => return Err(error),
            }
        }
        Err(last)
    }
}

impl CatalogBackend for PluginBackend {
    fn search<'a>(
        &'a self,
        term: &'a str,
        cursor: Option<&'a str>,
    ) -> BoxFuture<'a, Result<ProviderSearchPage, CatalogError>> {
        Box::pin(async move { self.search_page(term, cursor).await })
    }

    fn detail<'a>(
        &'a self,
        series_id: &'a str,
        content_type: Option<&'a str>,
    ) -> BoxFuture<'a, Result<SeriesDetail, CatalogError>> {
        Box::pin(async move { self.detail_page(series_id, content_type).await })
    }
}

impl PlaybackBackend for PluginBackend {
    fn resolve<'a>(&'a self, request: &'a PlaybackRequest) -> PlaybackCandidateStream<'a> {
        let routes = self.playback_routes.clone();
        let provider_id = self.provider_id.clone();
        let request = request.clone();
        let stream = stream::iter(routes)
            .then(move |route| {
                let provider_id = provider_id.clone();
                let request = request.clone();
                async move { playback_route(&route, &provider_id, &request).await }
            })
            .flat_map(|result| -> PlaybackCandidateStream<'static> {
                match result {
                    Ok(candidates) => Box::pin(stream::iter(candidates.into_iter().map(Ok))),
                    Err(error) => Box::pin(stream::once(async move { Err(error) })),
                }
            });
        Box::pin(stream)
    }

    fn media_policy(&self) -> MediaNetworkPolicy {
        self.media_policy.clone()
    }
}

async fn playback_route(
    route: &PlaybackRoute,
    provider_id: &str,
    request: &PlaybackRequest,
) -> Result<Vec<PlaybackCandidate>, PlaybackError> {
    let (route_id, candidates) = match route {
        PlaybackRoute::Remote(route) => remote_playback(route, provider_id, request).await?,
        PlaybackRoute::Declarative {
            route_id,
            guard,
            spec,
        } => {
            let candidates = declarative_playback(guard, provider_id, request, spec).await?;
            (route_id.clone(), candidates)
        }
    };
    normalize_playback_candidates(provider_id, &route_id, request, candidates)
}

fn route_priority(route: &PluginRoute) -> u16 {
    match route {
        PluginRoute::Remote { priority, .. } | PluginRoute::Declarative { priority, .. } => {
            *priority
        }
    }
}

fn retry_route(error: &CatalogError) -> bool {
    matches!(
        error,
        CatalogError::Timeout | CatalogError::Transport | CatalogError::UpstreamStatus(_)
    )
}

async fn remote_search(
    route: &RemoteRoute,
    provider_id: &str,
    term: &str,
    cursor: Option<&str>,
) -> Result<ProviderSearchPage, CatalogError> {
    let reply: PluginRemoteEnvelope<PluginSearchPage> = remote_call(
        route,
        PluginRemoteOperation::Search,
        &PluginSearchPayload {
            query: term.into(),
            cursor: cursor.map(str::to_owned),
        },
        SEARCH_LIMIT,
    )
    .await?;
    let page = reply.data.ok_or(CatalogError::InvalidData)?;
    validate_items(provider_id, &page.items)?;
    Ok(ProviderSearchPage {
        items: page.items,
        has_more: page.has_more,
        route_id: route.route_id.clone(),
        next_cursor: page.next_cursor.filter(|value| !value.is_empty()),
    })
}

#[derive(Deserialize)]
struct RemoteSeriesDetail {
    #[serde(flatten)]
    drama: Drama,
    #[serde(default)]
    actors: Vec<hongguo_core::catalog::SeriesActor>,
    #[serde(default)]
    related: Vec<Drama>,
}

impl From<RemoteSeriesDetail> for SeriesDetail {
    fn from(value: RemoteSeriesDetail) -> Self {
        Self {
            drama: value.drama,
            actors: value.actors,
            related: value.related,
        }
    }
}

async fn remote_detail(
    route: &RemoteRoute,
    provider_id: &str,
    series_id: &str,
    content_type: Option<&str>,
) -> Result<SeriesDetail, CatalogError> {
    let reply: PluginRemoteEnvelope<RemoteSeriesDetail> = remote_call(
        route,
        PluginRemoteOperation::Detail,
        &PluginDetailPayload {
            series_id: series_id.into(),
            content_type: content_type.map(str::to_owned),
        },
        DETAIL_LIMIT,
    )
    .await?;
    let mut detail: SeriesDetail = reply.data.ok_or(CatalogError::InvalidData)?.into();
    if detail.drama.episodes.is_none() {
        let episodes: PluginRemoteEnvelope<PluginEpisodesReply> = remote_call(
            route,
            PluginRemoteOperation::Episodes,
            &PluginEpisodesPayload {
                series_id: series_id.into(),
            },
            DETAIL_LIMIT,
        )
        .await?;
        let episodes = episodes.data.ok_or(CatalogError::InvalidData)?;
        detail.drama.episodes = Some(episodes.items);
    }
    validate_detail(provider_id, series_id, &detail)?;
    Ok(detail)
}

async fn remote_playback(
    route: &RemoteRoute,
    provider_id: &str,
    request: &PlaybackRequest,
) -> Result<(String, Vec<PluginPlaybackCandidate>), PlaybackError> {
    let reply: PluginRemoteEnvelope<PluginPlaybackReply> = remote_playback_call(
        route,
        &PluginPlaybackPayload {
            series_id: request.series_id().into(),
            video_id: request.vid().into(),
            content_type: request.content_type().into(),
            quality: request.quality().into(),
            codec_mode: request.codec(),
        },
        PLAYBACK_LIMIT,
    )
    .await?;
    let reply = reply.data.ok_or(PlaybackError::InvalidModel)?;
    if reply.provider_id != provider_id
        || reply.series_id != request.series_id()
        || reply.video_id != request.vid()
    {
        return Err(PlaybackError::IdentityMismatch);
    }
    Ok((route.route_id.clone(), reply.candidates))
}

fn normalize_playback_candidates(
    provider_id: &str,
    route_id: &str,
    request: &PlaybackRequest,
    candidates: Vec<PluginPlaybackCandidate>,
) -> Result<Vec<PlaybackCandidate>, PlaybackError> {
    if candidates.is_empty() {
        return Err(PlaybackError::EmptySource);
    }
    if candidates.len() > MAX_PLAYBACK_CANDIDATES {
        return Err(PlaybackError::InvalidModel);
    }
    let mut validated = Vec::with_capacity(candidates.len());
    let mut saw_unsupported = false;
    for candidate in candidates {
        validate_remote_media_url(&candidate.url)?;
        let quality = match candidate.quality.as_deref() {
            Some(value) => {
                let value = normalize_quality(value).map_err(|_| PlaybackError::InvalidModel)?;
                if value.is_empty() {
                    return Err(PlaybackError::InvalidModel);
                }
                Some((
                    value.clone(),
                    value
                        .strip_suffix('P')
                        .and_then(|height| height.parse::<u32>().ok())
                        .ok_or(PlaybackError::InvalidModel)?,
                ))
            }
            None => None,
        };
        let codec = plugin_codec(candidate.codec.as_deref());
        if codec.is_none() && candidate.kind == MediaKind::Mp4 {
            saw_unsupported = true;
            continue;
        }
        validated.push((candidate, quality, codec.unwrap_or_default()));
    }
    let mut heights = std::collections::BTreeSet::new();
    for (_, quality, _) in &validated {
        if let Some((_, height)) = quality {
            heights.insert(*height);
        }
    }
    let qualities = heights
        .into_iter()
        .map(|height| format!("{height}P"))
        .collect::<Vec<_>>();
    let mut candidates = Vec::new();
    for (candidate, quality, codec) in validated {
        if !request.quality().is_empty()
            && quality.as_ref().map(|(label, _)| label.as_str()) != Some(request.quality())
        {
            continue;
        }
        let height = quality.as_ref().map(|(_, height)| *height).unwrap_or(0);
        let representation = MediaRepresentation::new(candidate.url, None, codec, height);
        candidates.push(PlaybackCandidate::new(
            provider_id.into(),
            request.series_id().into(),
            request.vid().into(),
            route_id.into(),
            candidate.kind,
            representation,
            qualities.clone(),
        ));
    }
    if candidates.is_empty() {
        return Err(if !request.quality().is_empty() {
            PlaybackError::QualityUnavailable
        } else if saw_unsupported {
            PlaybackError::UnsupportedMedia
        } else {
            PlaybackError::EmptySource
        });
    }
    Ok(candidates)
}

async fn declarative_playback(
    guard: &NetworkGuard,
    provider_id: &str,
    request: &PlaybackRequest,
    spec: &DeclarativePlayback,
) -> Result<Vec<PluginPlaybackCandidate>, PlaybackError> {
    let variables = [
        ("query", ""),
        ("cursor", ""),
        ("series_id", request.series_id()),
        ("video_id", request.vid()),
        ("provider_id", provider_id),
    ];
    let url =
        render(&spec.request.url, &variables, RenderMode::Url).map_err(|error| match error {
            CatalogError::Configuration => PlaybackError::Configuration,
            _ => PlaybackError::InvalidInput,
        })?;
    let body = spec
        .request
        .body
        .as_deref()
        .map(|template| {
            render(template, &variables, RenderMode::Json)
                .map(String::into_bytes)
                .map_err(|error| match error {
                    CatalogError::Configuration => PlaybackError::Configuration,
                    _ => PlaybackError::InvalidInput,
                })
        })
        .transpose()?;
    let mut headers = spec
        .request
        .headers
        .iter()
        .map(|(name, value)| (name.clone(), value.clone()))
        .collect::<Vec<_>>();
    let expected = match spec.response.format {
        PluginFormat::Json => "application/json",
        PluginFormat::Xml => "application/xml",
    };
    if !headers
        .iter()
        .any(|(name, _)| name.eq_ignore_ascii_case("accept"))
    {
        headers.push(("accept".into(), expected.into()));
    }
    if body.is_some()
        && !headers
            .iter()
            .any(|(name, _)| name.eq_ignore_ascii_case("content-type"))
    {
        headers.push(("content-type".into(), expected.into()));
    }
    let response = guard
        .execute(NetworkRequest {
            url,
            method: match spec.request.method {
                HttpMethod::Get => NetworkMethod::Get,
                HttpMethod::Post => NetworkMethod::Post,
            },
            headers,
            body,
            max_body: PLAYBACK_LIMIT,
            timeout: REQUEST_TIMEOUT,
        })
        .await
        .map_err(network_playback_error)?;
    playback_status_error(response.status)?;
    let value = match spec.response.format {
        PluginFormat::Json => {
            serde_json::from_slice(&response.body).map_err(|_| PlaybackError::InvalidModel)?
        }
        PluginFormat::Xml => xml::parse(&response.body).map_err(|_| PlaybackError::InvalidModel)?,
    };
    mapping_playback(value, &spec.response, request)
}

fn mapping_playback(
    value: Value,
    mapping: &DeclarativePlaybackMapping,
    request: &PlaybackRequest,
) -> Result<Vec<PluginPlaybackCandidate>, PlaybackError> {
    let series_id = required_playback_scalar(&value, &mapping.series_id, 1024)?;
    if series_id != request.series_id() {
        return Err(PlaybackError::IdentityMismatch);
    }
    let video_id = required_playback_scalar(&value, &mapping.video_id, 1024)?;
    if video_id != request.vid() {
        return Err(PlaybackError::IdentityMismatch);
    }
    let items = match lookup(&value, &mapping.items) {
        Value::Array(items) if items.len() <= MAX_PLAYBACK_CANDIDATES => {
            items.iter().collect::<Vec<_>>()
        }
        Value::Object(_) => vec![lookup(&value, &mapping.items)],
        Value::Null => Vec::new(),
        _ => return Err(PlaybackError::InvalidModel),
    };
    if items.is_empty() {
        return Err(PlaybackError::EmptySource);
    }
    let mut candidates = Vec::with_capacity(items.len());
    for item in items {
        let url = required_playback_scalar(item, &mapping.url, 16 * 1024)?;
        let kind = match mapping.media_kind.as_deref() {
            Some(path) => match required_playback_scalar(item, path, 32)?
                .to_ascii_lowercase()
                .as_str()
            {
                "mp4" => MediaKind::Mp4,
                "hls" => MediaKind::Hls,
                _ => return Err(PlaybackError::InvalidModel),
            },
            None => MediaKind::Mp4,
        };
        let quality = mapping
            .quality
            .as_deref()
            .map(|path| optional_playback_scalar(item, path, 32))
            .transpose()?
            .flatten();
        let codec = mapping
            .codec
            .as_deref()
            .map(|path| optional_playback_scalar(item, path, 32))
            .transpose()?
            .flatten();
        candidates.push(PluginPlaybackCandidate {
            kind,
            url,
            quality,
            codec,
        });
    }
    Ok(candidates)
}

fn required_playback_scalar(
    value: &Value,
    path: &str,
    max_len: usize,
) -> Result<String, PlaybackError> {
    let scalar = match lookup(value, path) {
        Value::String(value) if value.len() <= max_len && !value.chars().any(char::is_control) => {
            value.clone()
        }
        Value::Number(value) => value.to_string(),
        Value::Bool(value) => value.to_string(),
        _ => return Err(PlaybackError::InvalidModel),
    };
    if scalar.is_empty() || scalar.len() > max_len {
        return Err(PlaybackError::InvalidModel);
    }
    Ok(scalar)
}

fn optional_playback_scalar(
    value: &Value,
    path: &str,
    max_len: usize,
) -> Result<Option<String>, PlaybackError> {
    if lookup(value, path).is_null() {
        return Ok(None);
    }
    required_playback_scalar(value, path, max_len).map(Some)
}

fn validate_remote_media_url(value: &str) -> Result<(), PlaybackError> {
    if value.is_empty() || value.len() > 16 * 1024 || value.chars().any(char::is_control) {
        return Err(PlaybackError::InvalidModel);
    }
    let url = Url::parse(value).map_err(|_| PlaybackError::InvalidModel)?;
    if url.scheme() != "https"
        || !url.username().is_empty()
        || url.password().is_some()
        || url.fragment().is_some()
        || url.host_str().is_none()
        || url.port_or_known_default().is_none()
    {
        return Err(PlaybackError::InvalidModel);
    }
    Ok(())
}

fn plugin_codec(value: Option<&str>) -> Option<String> {
    let value = value?.trim().to_ascii_lowercase();
    match value.as_str() {
        "" => Some(String::new()),
        "h264" | "avc" | "avc1" => Some("h264".into()),
        "h265" | "hevc" | "hvc1" | "hev1" => Some("hevc".into()),
        _ if value.len() <= 32
            && value
                .bytes()
                .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_')) =>
        {
            None
        }
        _ => None,
    }
}

async fn remote_playback_call<P: serde::Serialize>(
    route: &RemoteRoute,
    payload: &P,
    limit: usize,
) -> Result<PluginRemoteEnvelope<PluginPlaybackReply>, PlaybackError> {
    let body = serde_json::to_vec(&PluginRemoteRequest {
        protocol_version: PLUGIN_REMOTE_PROTOCOL_VERSION,
        provider_id: route.provider_id.clone(),
        operation: PluginRemoteOperation::PlaybackResolve,
        payload,
    })
    .map_err(|_| PlaybackError::Configuration)?;
    let response = route
        .guard
        .execute(NetworkRequest {
            url: route.base_url.as_str().to_owned(),
            method: NetworkMethod::Post,
            headers: vec![
                ("accept".into(), "application/json".into()),
                ("content-type".into(), "application/json".into()),
            ],
            body: Some(body),
            max_body: limit,
            timeout: REQUEST_TIMEOUT,
        })
        .await
        .map_err(network_playback_error)?;
    playback_status_error(response.status)?;
    let envelope: PluginRemoteEnvelope<PluginPlaybackReply> =
        serde_json::from_slice(&response.body).map_err(|_| PlaybackError::InvalidModel)?;
    if envelope.ok {
        return Ok(envelope);
    }
    let error = envelope.error.ok_or(PlaybackError::InvalidModel)?;
    Err(remote_playback_error(&error))
}

fn playback_status_error(status: u16) -> Result<(), PlaybackError> {
    match status {
        200..=299 => Ok(()),
        401 | 403 => Err(PlaybackError::AccessDenied),
        404 => Err(PlaybackError::EmptySource),
        408 => Err(PlaybackError::Timeout),
        429 | 500..=599 => Err(PlaybackError::Transport),
        _ => Err(PlaybackError::Transport),
    }
}

fn remote_playback_error(
    error: &hongguo_core::providers::plugin::PluginRemoteError,
) -> PlaybackError {
    match error.code.as_str() {
        "invalid_request" => PlaybackError::InvalidInput,
        "unsupported" => PlaybackError::UnsupportedContent,
        "unsupported_media" => PlaybackError::UnsupportedMedia,
        "quality_unavailable" => PlaybackError::QualityUnavailable,
        "denied" | "access_denied" | "verification_required" => PlaybackError::AccessDenied,
        "not_found" | "empty" => PlaybackError::EmptySource,
        "timeout" => PlaybackError::Timeout,
        "rate_limited" | "unavailable" | "transport" => PlaybackError::Transport,
        "invalid_response" | "plugin_error" => PlaybackError::InvalidModel,
        _ if error.retryable => PlaybackError::Transport,
        _ => PlaybackError::InvalidModel,
    }
}

fn network_playback_error(error: ProviderError) -> PlaybackError {
    match error {
        ProviderError::NetworkDenied => PlaybackError::NetworkDenied,
        ProviderError::Timeout => PlaybackError::Timeout,
        ProviderError::Transport | ProviderError::UpstreamHttp => PlaybackError::Transport,
        ProviderError::ResponseTooLarge => PlaybackError::InvalidModel,
        ProviderError::InvalidInput => PlaybackError::InvalidInput,
        _ => PlaybackError::Configuration,
    }
}

async fn remote_call<P: serde::Serialize, T: for<'de> Deserialize<'de>>(
    route: &RemoteRoute,
    operation: PluginRemoteOperation,
    payload: &P,
    limit: usize,
) -> Result<PluginRemoteEnvelope<T>, CatalogError> {
    let body = serde_json::to_vec(&PluginRemoteRequest {
        protocol_version: PLUGIN_REMOTE_PROTOCOL_VERSION,
        provider_id: route.provider_id.clone(),
        operation,
        payload,
    })
    .map_err(|_| CatalogError::Configuration)?;
    let response = route
        .guard
        .execute(NetworkRequest {
            url: route.base_url.as_str().to_owned(),
            method: NetworkMethod::Post,
            headers: vec![
                ("accept".into(), "application/json".into()),
                ("content-type".into(), "application/json".into()),
            ],
            body: Some(body),
            max_body: limit,
            timeout: REQUEST_TIMEOUT,
        })
        .await
        .map_err(network_catalog_error)?;
    status_error(response.status)?;
    let envelope: PluginRemoteEnvelope<T> =
        serde_json::from_slice(&response.body).map_err(|_| CatalogError::InvalidData)?;
    if envelope.ok {
        return Ok(envelope);
    }
    let error = envelope.error.ok_or(CatalogError::InvalidData)?;
    Err(remote_error(&error))
}

fn remote_error(error: &hongguo_core::providers::plugin::PluginRemoteError) -> CatalogError {
    match error.code.as_str() {
        "invalid_request" => CatalogError::InvalidInput,
        "unsupported" => CatalogError::UnsupportedContent,
        "denied" | "access_denied" | "verification_required" => CatalogError::VerificationRequired,
        "timeout" => CatalogError::Timeout,
        "rate_limited" => CatalogError::UpstreamStatus(429),
        "unavailable" | "transport" => CatalogError::Transport,
        "too_large" => CatalogError::TooLarge,
        "invalid_response" | "plugin_error" => CatalogError::InvalidData,
        _ if error.retryable => CatalogError::Transport,
        _ => CatalogError::InvalidData,
    }
}

async fn declarative_search(
    guard: &NetworkGuard,
    provider_id: &str,
    route_id: &str,
    spec: &DeclarativeSearch,
    term: &str,
    cursor: Option<&str>,
) -> Result<ProviderSearchPage, CatalogError> {
    let value = fetch_mapping(
        guard,
        &spec.request,
        &spec.response,
        &[
            ("query", term),
            ("cursor", cursor.unwrap_or("")),
            ("series_id", ""),
            ("video_id", ""),
            ("provider_id", provider_id),
        ],
        SEARCH_LIMIT,
    )
    .await?;
    let items = mapping_items(&value, &spec.response)?;
    let mut dramas = Vec::with_capacity(items.len());
    for item in items {
        dramas.push(mapping_drama(item, &spec.response, provider_id)?);
    }
    let has_more = spec
        .has_more
        .as_deref()
        .map(|path| truthy(lookup(&value, path)))
        .transpose()?
        .unwrap_or(false);
    let next_cursor = spec
        .next_cursor
        .as_deref()
        .map(|path| scalar(lookup(&value, path)))
        .transpose()?
        .filter(|value| !value.is_empty());
    Ok(ProviderSearchPage {
        items: dramas,
        has_more,
        route_id: route_id.into(),
        next_cursor,
    })
}

async fn declarative_detail(
    guard: &NetworkGuard,
    provider_id: &str,
    _route_id: &str,
    spec: &DeclarativeDetail,
    series_id: &str,
) -> Result<SeriesDetail, CatalogError> {
    let value = fetch_mapping(
        guard,
        &spec.request,
        &spec.response,
        &[
            ("query", ""),
            ("cursor", ""),
            ("series_id", series_id),
            ("video_id", ""),
            ("provider_id", provider_id),
        ],
        DETAIL_LIMIT,
    )
    .await?;
    let items = mapping_items(&value, &spec.response)?;
    if items.len() != 1 {
        return Err(CatalogError::InvalidData);
    }
    let mut drama = mapping_drama(items[0], &spec.response, provider_id)?;
    if drama.series_id != series_id {
        return Err(CatalogError::InvalidData);
    }
    let episodes = spec.episodes.as_ref().ok_or(CatalogError::InvalidData)?;
    drama.episodes = Some(mapping_episodes(&value, provider_id, episodes)?);
    Ok(SeriesDetail {
        drama,
        actors: Vec::new(),
        related: Vec::new(),
    })
}

async fn fetch_mapping(
    guard: &NetworkGuard,
    request: &HttpTemplate,
    mapping: &DeclarativeMapping,
    variables: &[(&str, &str)],
    max_body: usize,
) -> Result<Value, CatalogError> {
    let url = render(&request.url, variables, RenderMode::Url)?;
    let body = request
        .body
        .as_deref()
        .map(|template| render(template, variables, RenderMode::Json).map(String::into_bytes))
        .transpose()?;
    let mut headers = request
        .headers
        .iter()
        .map(|(name, value)| (name.clone(), value.clone()))
        .collect::<Vec<_>>();
    let expected = match mapping.format {
        PluginFormat::Json => "application/json",
        PluginFormat::Xml => "application/xml",
    };
    if !headers
        .iter()
        .any(|(name, _)| name.eq_ignore_ascii_case("accept"))
    {
        headers.push(("accept".into(), expected.into()));
    }
    if body.is_some()
        && !headers
            .iter()
            .any(|(name, _)| name.eq_ignore_ascii_case("content-type"))
    {
        headers.push(("content-type".into(), expected.into()));
    }
    let response = guard
        .execute(NetworkRequest {
            url,
            method: match request.method {
                HttpMethod::Get => NetworkMethod::Get,
                HttpMethod::Post => NetworkMethod::Post,
            },
            headers,
            body,
            max_body,
            timeout: REQUEST_TIMEOUT,
        })
        .await
        .map_err(network_catalog_error)?;
    status_error(response.status)?;
    match mapping.format {
        PluginFormat::Json => {
            serde_json::from_slice(&response.body).map_err(|_| CatalogError::InvalidData)
        }
        PluginFormat::Xml => xml::parse(&response.body).map_err(|_| CatalogError::InvalidData),
    }
}

#[derive(Clone, Copy)]
enum RenderMode {
    Url,
    Json,
}

fn render(
    template: &str,
    variables: &[(&str, &str)],
    mode: RenderMode,
) -> Result<String, CatalogError> {
    if template.len() > 64 * 1024 {
        return Err(CatalogError::InvalidInput);
    }
    let chars: Vec<char> = template.chars().collect();
    let mut output = String::with_capacity(template.len());
    let mut index = 0;
    while index < chars.len() {
        let current = chars[index];
        if current == '{' {
            let mut end = index + 1;
            while end < chars.len() && (chars[end].is_ascii_alphanumeric() || chars[end] == '_') {
                end += 1;
            }
            let placeholder = end > index + 1 && end < chars.len() && chars[end] == '}';
            if placeholder {
                let name: String = chars[index + 1..end].iter().collect();
                let value = variables
                    .iter()
                    .find(|(candidate, _)| *candidate == name)
                    .map(|(_, value)| *value)
                    .ok_or(CatalogError::InvalidInput)?;
                let replacement = match mode {
                    RenderMode::Url => percent_encode(value),
                    RenderMode::Json => {
                        let encoded = serde_json::to_string(value)
                            .map_err(|_| CatalogError::Configuration)?;
                        encoded[1..encoded.len() - 1].to_owned()
                    }
                };
                output.push_str(&replacement);
                index = end + 1;
                continue;
            }
            if matches!(mode, RenderMode::Url) {
                return Err(CatalogError::InvalidInput);
            }
            output.push(current);
            index += 1;
            continue;
        }
        if current == '}' {
            if matches!(mode, RenderMode::Url) {
                return Err(CatalogError::InvalidInput);
            }
            output.push(current);
            index += 1;
            continue;
        }
        output.push(current);
        index += 1;
    }
    Ok(output)
}

fn percent_encode(value: &str) -> String {
    value
        .bytes()
        .flat_map(|byte| {
            if byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'.' | b'_' | b'~') {
                vec![byte as char]
            } else {
                format!("%{byte:02X}").chars().collect()
            }
        })
        .collect()
}

fn mapping_items<'a>(
    value: &'a Value,
    mapping: &DeclarativeMapping,
) -> Result<Vec<&'a Value>, CatalogError> {
    let value = lookup(value, &mapping.items);
    match value {
        Value::Array(items) if items.len() <= 2048 => Ok(items.iter().collect()),
        Value::Object(_) => Ok(vec![value]),
        _ => Err(CatalogError::InvalidData),
    }
}

fn mapping_drama(
    value: &Value,
    mapping: &DeclarativeMapping,
    provider_id: &str,
) -> Result<Drama, CatalogError> {
    let series_id = required_scalar(value, &mapping.series_id)?;
    if !valid_native_id(&series_id) {
        return Err(CatalogError::InvalidData);
    }
    let title = required_scalar(value, &mapping.title)?;
    if title.trim().is_empty() || title.chars().count() > 100 || title.chars().any(char::is_control)
    {
        return Err(CatalogError::InvalidData);
    }
    let intro = mapping
        .intro
        .as_deref()
        .map(|path| optional_scalar(value, path))
        .transpose()?
        .flatten()
        .unwrap_or_default();
    if intro.chars().count() > 4000 || intro.chars().any(char::is_control) {
        return Err(CatalogError::InvalidData);
    }
    let episode_count = mapping
        .episode_count
        .as_deref()
        .map(|path| optional_scalar(value, path))
        .transpose()?
        .flatten()
        .map(|value| value.parse::<u32>().map_err(|_| CatalogError::InvalidData))
        .transpose()?
        .filter(|value| *value > 0);
    let content_type = mapping
        .content_type
        .as_deref()
        .map(|path| optional_scalar(value, path))
        .transpose()?
        .flatten()
        .filter(|value| value.len() <= 32 && !value.chars().any(char::is_control));
    let cover = mapping
        .cover
        .as_deref()
        .map(|path| optional_scalar(value, path))
        .transpose()?
        .flatten()
        .map(|value| public_cover(&value))
        .unwrap_or_default();
    Ok(Drama {
        provider_id: provider_id.into(),
        series_id,
        title: title.trim().into(),
        cover,
        cover_fallback: None,
        intro: intro.trim().into(),
        episode_count,
        series_status: None,
        content_type,
        episodes: None,
        tags: None,
    })
}

fn mapping_episodes(
    value: &Value,
    provider_id: &str,
    mapping: &DeclarativeEpisode,
) -> Result<Vec<Episode>, CatalogError> {
    let items = lookup(value, &mapping.items);
    let items = items.as_array().ok_or(CatalogError::InvalidData)?;
    if items.is_empty() || items.len() > 2048 {
        return Err(CatalogError::InvalidData);
    }
    let mut episodes = Vec::with_capacity(items.len());
    let mut seen = std::collections::BTreeSet::new();
    for item in items {
        let video_id = required_scalar(item, &mapping.video_id)?;
        if !valid_native_id(&video_id) || !seen.insert(video_id.clone()) {
            return Err(CatalogError::InvalidData);
        }
        let title = mapping
            .title
            .as_deref()
            .map(|path| optional_scalar(item, path))
            .transpose()?
            .flatten()
            .filter(|value| value.chars().count() <= 100 && !value.chars().any(char::is_control));
        let index = mapping
            .index
            .as_deref()
            .map(|path| optional_scalar(item, path))
            .transpose()?
            .flatten()
            .map(|value| value.parse::<u32>().map_err(|_| CatalogError::InvalidData))
            .transpose()?;
        let locked = mapping
            .locked
            .as_deref()
            .map(|path| truthy(lookup(item, path)))
            .transpose()?
            .unwrap_or(false);
        episodes.push((
            index.unwrap_or(episodes.len() as u32 + 1),
            Episode {
                index: 0,
                provider_id: provider_id.into(),
                video_id,
                title,
                locked,
            },
        ));
    }
    episodes.sort_by_key(|(index, _)| *index);
    for (position, (_, episode)) in episodes.iter_mut().enumerate() {
        episode.index = position as u32 + 1;
    }
    Ok(episodes.into_iter().map(|(_, episode)| episode).collect())
}

fn lookup<'a>(value: &'a Value, path: &str) -> &'a Value {
    if path.is_empty() {
        return value;
    }
    if path.starts_with('/') {
        return value.pointer(path).unwrap_or(&Value::Null);
    }
    path.split('.')
        .filter(|part| !part.is_empty())
        .fold(value, |value, part| &value[part])
}

fn required_scalar(value: &Value, path: &str) -> Result<String, CatalogError> {
    optional_scalar(value, path)?.ok_or(CatalogError::InvalidData)
}

fn optional_scalar(value: &Value, path: &str) -> Result<Option<String>, CatalogError> {
    match lookup(value, path) {
        Value::Null => Ok(None),
        Value::String(value) if value.len() <= 4096 && !value.chars().any(char::is_control) => {
            Ok(Some(value.clone()))
        }
        Value::Number(value) => Ok(Some(value.to_string())),
        Value::Bool(value) => Ok(Some(value.to_string())),
        _ => Err(CatalogError::InvalidData),
    }
}

fn scalar(value: &Value) -> Result<String, CatalogError> {
    match value {
        Value::String(value)
            if value.len() <= 64 * 1024 && !value.chars().any(char::is_control) =>
        {
            Ok(value.clone())
        }
        Value::Number(value) => Ok(value.to_string()),
        Value::Null => Ok(String::new()),
        _ => Err(CatalogError::InvalidData),
    }
}

fn truthy(value: &Value) -> Result<bool, CatalogError> {
    match value {
        Value::Bool(value) => Ok(*value),
        Value::Number(value) => Ok(value.as_u64().is_some_and(|value| value != 0)),
        Value::String(value) => match value.trim().to_ascii_lowercase().as_str() {
            "1" | "true" | "yes" => Ok(true),
            "" | "0" | "false" | "no" => Ok(false),
            _ => Err(CatalogError::InvalidData),
        },
        Value::Null => Ok(false),
        _ => Err(CatalogError::InvalidData),
    }
}

fn public_cover(value: &str) -> String {
    let value = value.trim();
    if value.is_empty() || value.len() > 2048 {
        return String::new();
    }
    if Url::parse(value).is_ok_and(|url| {
        url.scheme() == "https"
            && url.username().is_empty()
            && url.password().is_none()
            && url.fragment().is_none()
            && url.host_str().is_some()
    }) {
        value.to_owned()
    } else {
        String::new()
    }
}

fn validate_items(provider_id: &str, items: &[Drama]) -> Result<(), CatalogError> {
    if items.len() > 2048
        || items.iter().any(|item| {
            item.provider_id != provider_id
                || !valid_native_id(&item.series_id)
                || item.title.trim().is_empty()
        })
    {
        return Err(CatalogError::InvalidData);
    }
    Ok(())
}

fn validate_detail(
    provider_id: &str,
    series_id: &str,
    detail: &SeriesDetail,
) -> Result<(), CatalogError> {
    if detail.drama.provider_id != provider_id
        || detail.drama.series_id != series_id
        || detail.drama.episodes.as_ref().is_none_or(|episodes| {
            episodes.is_empty()
                || episodes.len() > 2048
                || episodes.iter().enumerate().any(|(index, episode)| {
                    episode.provider_id != provider_id
                        || episode.index != index as u32 + 1
                        || !valid_native_id(&episode.video_id)
                })
        })
        || detail
            .actors
            .iter()
            .any(|actor| actor.provider_id != provider_id)
        || detail
            .related
            .iter()
            .any(|drama| drama.provider_id != provider_id)
    {
        return Err(CatalogError::InvalidData);
    }
    Ok(())
}

fn status_error(status: u16) -> Result<(), CatalogError> {
    match status {
        200..=299 => Ok(()),
        401 | 403 => Err(CatalogError::VerificationRequired),
        429 => Err(CatalogError::UpstreamStatus(429)),
        500..=599 => Err(CatalogError::UpstreamStatus(status)),
        _ => Err(CatalogError::Transport),
    }
}

fn network_catalog_error(error: ProviderError) -> CatalogError {
    match error {
        ProviderError::NetworkDenied => CatalogError::NetworkDenied,
        ProviderError::ResponseTooLarge => CatalogError::TooLarge,
        ProviderError::Timeout => CatalogError::Timeout,
        ProviderError::Transport => CatalogError::Transport,
        _ => CatalogError::Configuration,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::PluginManifestExt;
    use hongguo_core::providers::{
        ProviderCapabilities,
        plugin::{DeclarativeOperations, PluginIdentity, PluginPermissions, PluginProvider},
    };
    use std::{collections::BTreeMap, net::Ipv4Addr};
    use tokio::{
        io::{AsyncReadExt, AsyncWriteExt},
        net::TcpListener,
    };

    async fn server(
        responses: Vec<&'static str>,
    ) -> (String, tokio::task::JoinHandle<Vec<String>>) {
        let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).await.unwrap();
        let address = listener.local_addr().unwrap();
        let task = tokio::spawn(async move {
            let mut requests = Vec::new();
            for payload in responses {
                let (mut socket, _) = listener.accept().await.unwrap();
                let mut buffer = vec![0_u8; 64 * 1024];
                let read = socket.read(&mut buffer).await.unwrap();
                requests.push(String::from_utf8_lossy(&buffer[..read]).into_owned());
                let response = format!(
                    "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{payload}",
                    payload.len()
                );
                socket.write_all(response.as_bytes()).await.unwrap();
            }
            requests
        });
        (format!("http://{address}/api"), task)
    }

    fn manifest(kind: PluginRoute) -> PluginManifest {
        PluginManifest {
            manifest_version: 1,
            provider: PluginProvider {
                provider_id: "xifan".into(),
                display_name: "西饭".into(),
                capabilities: ProviderCapabilities {
                    search: true,
                    detail: true,
                    episodes: true,
                    ..Default::default()
                },
            },
            plugin: PluginIdentity {
                version: "1".into(),
                publisher: "Example".into(),
                public_key: "".into(),
                host_protocol_min: 1,
                host_protocol_max: 1,
            },
            permissions: PluginPermissions {
                network_domains: vec!["127.0.0.1".into()],
            },
            routes: vec![kind],
        }
    }

    #[tokio::test]
    async fn declarative_json_maps_search_and_detail_without_executable_code() {
        let search = r#"{"data":{"list":[{"id":"剧-42","name":"示例","cover_url":"https://img.example.com/a.jpg","episode_count":"3"}],"more":true,"cursor":"next"}}"#;
        let detail = r#"{"data":{"id":"剧-42","name":"示例","episode_count":"3","playlist":[{"vid":"v-1","name":"第一集"},{"vid":"v-2","name":"第二集","locked":true}]}}"#;
        let (base, server) = server(vec![search, detail]).await;
        let mapping = DeclarativeMapping {
            format: PluginFormat::Json,
            items: "/data/list".into(),
            series_id: "id".into(),
            title: "name".into(),
            cover: Some("cover_url".into()),
            intro: None,
            episode_count: Some("episode_count".into()),
            content_type: None,
        };
        let manifest = manifest(PluginRoute::Declarative {
            route_id: "xifan.declarative".into(),
            priority: 0,
            operations: Box::new(DeclarativeOperations {
                search: Some(DeclarativeSearch {
                    request: HttpTemplate {
                        method: HttpMethod::Get,
                        url: format!("{base}?q={{query}}&cursor={{cursor}}"),
                        headers: BTreeMap::new(),
                        body: None,
                    },
                    response: mapping.clone(),
                    has_more: Some("/data/more".into()),
                    next_cursor: Some("/data/cursor".into()),
                }),
                detail: Some(DeclarativeDetail {
                    request: HttpTemplate {
                        method: HttpMethod::Get,
                        url: format!("{base}?id={{series_id}}"),
                        headers: BTreeMap::new(),
                        body: None,
                    },
                    response: {
                        let mut detail = mapping.clone();
                        detail.items = "/data".into();
                        detail
                    },
                    episodes: Some(DeclarativeEpisode {
                        items: "/data/playlist".into(),
                        video_id: "vid".into(),
                        title: Some("name".into()),
                        index: None,
                        locked: Some("locked".into()),
                    }),
                }),
                playback: None,
            }),
        });
        let backend = PluginBackend::from_manifest(&manifest, true).unwrap();
        let page = backend.search_page("示例", None).await.unwrap();
        assert_eq!(page.items[0].series_id, "剧-42");
        assert_eq!(page.items[0].provider_id, "xifan");
        assert_eq!(page.next_cursor.as_deref(), Some("next"));
        let detail = backend.detail_page("剧-42", None).await.unwrap();
        assert_eq!(detail.drama.episodes.as_ref().unwrap().len(), 2);
        assert!(detail.drama.episodes.as_ref().unwrap()[1].locked);
        let requests = server.await.unwrap();
        assert!(requests[0].contains("%E7%A4%BA%E4%BE%8B"));
        assert!(requests[1].contains("%E5%89%A7-42"));
    }

    #[tokio::test]
    async fn declarative_post_json_body_keeps_literal_braces_and_escapes_values() {
        let search = r#"{"data":{"items":[{"id":"s-1","title":"A"}]}}"#;
        let (base, server) = server(vec![search]).await;
        let mapping = DeclarativeMapping {
            format: PluginFormat::Json,
            items: "/data/items".into(),
            series_id: "id".into(),
            title: "title".into(),
            cover: None,
            intro: None,
            episode_count: None,
            content_type: None,
        };
        let route = PluginRoute::Declarative {
            route_id: "xifan.post".into(),
            priority: 0,
            operations: Box::new(DeclarativeOperations {
                search: Some(DeclarativeSearch {
                    request: HttpTemplate {
                        method: HttpMethod::Post,
                        url: format!("{base}/search?q={{query}}"),
                        headers: BTreeMap::from([(
                            "content-type".into(),
                            "application/json".into(),
                        )]),
                        body: Some(r#"{"q":"{query}","cursor":"{cursor}"}"#.into()),
                    },
                    response: mapping.clone(),
                    has_more: None,
                    next_cursor: None,
                }),
                detail: Some(DeclarativeDetail {
                    request: HttpTemplate {
                        method: HttpMethod::Get,
                        url: format!("{base}/detail?id={{series_id}}"),
                        headers: BTreeMap::new(),
                        body: None,
                    },
                    response: mapping,
                    episodes: Some(DeclarativeEpisode {
                        items: "/episodes".into(),
                        video_id: "id".into(),
                        title: None,
                        index: None,
                        locked: None,
                    }),
                }),
                playback: None,
            }),
        };
        let manifest = manifest(route);
        let backend = PluginBackend::from_manifest(&manifest, true).unwrap();
        backend.search_page("a\"b", Some("c-1")).await.unwrap();
        let requests = server.await.unwrap();
        assert!(requests[0].starts_with("POST /api/search?q=a%22b"));
        assert!(requests[0].contains("{\"q\":\"a\\\"b\",\"cursor\":\"c-1\"}"));
    }

    #[tokio::test]
    async fn declarative_xml_maps_nested_elements_and_attributes() {
        let xml = r#"<rss><list><item id="s-1"><title>A &amp; B</title></item></list></rss>"#;
        let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).await.unwrap();
        let address = listener.local_addr().unwrap();
        let task = tokio::spawn(async move {
            let (mut socket, _) = listener.accept().await.unwrap();
            let mut buffer = [0_u8; 8192];
            let _ = socket.read(&mut buffer).await;
            let response = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: application/xml\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{xml}",
                xml.len()
            );
            socket.write_all(response.as_bytes()).await.unwrap();
        });
        let manifest = manifest(PluginRoute::Declarative {
            route_id: "xifan.xml".into(),
            priority: 0,
            operations: Box::new(DeclarativeOperations {
                search: Some(DeclarativeSearch {
                    request: HttpTemplate {
                        method: HttpMethod::Get,
                        url: format!("http://{address}/search?q={{query}}"),
                        headers: BTreeMap::new(),
                        body: None,
                    },
                    response: DeclarativeMapping {
                        format: PluginFormat::Xml,
                        items: "/list/item".into(),
                        series_id: "@id".into(),
                        title: "title".into(),
                        cover: None,
                        intro: None,
                        episode_count: None,
                        content_type: None,
                    },
                    has_more: None,
                    next_cursor: None,
                }),
                detail: Some(DeclarativeDetail {
                    request: HttpTemplate {
                        method: HttpMethod::Get,
                        url: format!("http://{address}/detail?q={{series_id}}"),
                        headers: BTreeMap::new(),
                        body: None,
                    },
                    response: DeclarativeMapping {
                        format: PluginFormat::Xml,
                        items: "/list/item".into(),
                        series_id: "@id".into(),
                        title: "title".into(),
                        cover: None,
                        intro: None,
                        episode_count: None,
                        content_type: None,
                    },
                    episodes: Some(DeclarativeEpisode {
                        items: "/list/item".into(),
                        video_id: "@id".into(),
                        title: None,
                        index: None,
                        locked: None,
                    }),
                }),
                playback: None,
            }),
        });
        let backend = PluginBackend::from_manifest(&manifest, true).unwrap();
        let page = backend.search_page("A", None).await.unwrap();
        assert_eq!(page.items[0].series_id, "s-1");
        assert_eq!(page.items[0].title, "A & B");
        task.await.unwrap();
    }

    #[tokio::test]
    async fn remote_protocol_requires_exact_identity_and_maps_errors() {
        let reply = r#"{"ok":true,"data":{"items":[{"provider_id":"xifan","series_id":"s-1","title":"A","cover":"","intro":""}],"has_more":false,"next_cursor":null}}"#;
        let (base, server) = server(vec![reply]).await;
        let manifest = manifest(PluginRoute::Remote {
            route_id: "xifan.remote".into(),
            priority: 0,
            base_url: format!("{base}/"),
        });
        let backend = PluginBackend::from_manifest(&manifest, true).unwrap();
        let page = backend.search_page("A", None).await.unwrap();
        assert_eq!(page.items[0].series_id, "s-1");
        let requests = server.await.unwrap();
        assert!(requests[0].contains("\"operation\":\"search\""));
        assert!(requests[0].contains("\"payload\""));
        let lower = requests[0].to_ascii_lowercase();
        for forbidden in ["cookie", "authorization", "history", "token", "password"] {
            assert!(
                !lower.contains(forbidden),
                "remote request leaked {forbidden}"
            );
        }
    }

    #[tokio::test]
    async fn remote_detail_fetches_episodes_when_detail_omits_them_and_sends_bounded_envelope() {
        let detail = r#"{"ok":true,"data":{"provider_id":"xifan","series_id":"s-1","title":"A","cover":"","intro":"","actors":[],"related":[]}}"#;
        let episodes = r#"{"ok":true,"data":{"items":[{"index":1,"provider_id":"xifan","video_id":"v-1","locked":false},{"index":2,"provider_id":"xifan","video_id":"v-2","locked":true}]}}"#;
        let (base, server) = server(vec![detail, episodes]).await;
        let manifest = manifest(PluginRoute::Remote {
            route_id: "xifan.remote".into(),
            priority: 0,
            base_url: format!("{base}/"),
        });
        let backend = PluginBackend::from_manifest(&manifest, true).unwrap();
        let detail = backend.detail_page("s-1", None).await.unwrap();
        let items = detail.drama.episodes.expect("episodes fetched");
        assert_eq!(items.len(), 2);
        assert_eq!(items[1].video_id, "v-2");
        assert!(items[1].locked);
        let requests = server.await.unwrap();
        assert!(requests[0].contains("\"protocol_version\":1"));
        assert!(requests[0].contains("\"provider_id\":\"xifan\""));
        assert!(requests[0].contains("\"operation\":\"detail\""));
        assert!(requests[0].contains("\"series_id\":\"s-1\""));
        assert!(!requests[0].contains("history"));
        assert!(requests[1].contains("\"operation\":\"episodes\""));
        assert!(requests[1].contains("\"series_id\":\"s-1\""));
    }

    #[tokio::test]
    async fn malformed_primary_route_does_not_fall_back_to_a_second_route() {
        let bad = r#"{"ok":true,"data":{"items":[{"provider_id":"other","series_id":"s-1","title":"A","cover":"","intro":""}],"has_more":false,"next_cursor":null}}"#;
        let (base, server) = server(vec![bad]).await;
        let manifest = PluginManifest {
            routes: vec![
                PluginRoute::Remote {
                    route_id: "xifan.primary".into(),
                    priority: 0,
                    base_url: format!("{base}/"),
                },
                PluginRoute::Remote {
                    route_id: "xifan.secondary".into(),
                    priority: 1,
                    base_url: format!("{base}/"),
                },
            ],
            permissions: PluginPermissions {
                network_domains: vec!["127.0.0.1".into()],
            },
            ..manifest(PluginRoute::Remote {
                route_id: "xifan.remote".into(),
                priority: 0,
                base_url: format!("{base}/"),
            })
        };
        let backend = PluginBackend::from_manifest(&manifest, true).unwrap();
        assert_eq!(
            backend.search_page("A", None).await.unwrap_err(),
            CatalogError::InvalidData
        );
        let requests = server.await.unwrap();
        assert_eq!(
            requests.len(),
            1,
            "malformed response must stop route fallback"
        );
    }

    #[tokio::test]
    async fn template_rejects_unknown_placeholders_and_stray_braces() {
        for template in ["{unknown}", "literal } brace", "{series_id"] {
            let rendered = render(template, &[("series_id", "s-1")], RenderMode::Url);
            assert_eq!(rendered, Err(CatalogError::InvalidInput), "{template}");
        }
        assert_eq!(
            render(
                "https://api.example.com/s?q={query}&id={series_id}",
                &[("query", "a&b"), ("series_id", "s-1")],
                RenderMode::Url,
            )
            .unwrap(),
            "https://api.example.com/s?q=a%26b&id=s-1"
        );
    }

    #[tokio::test]
    async fn identity_mismatch_is_not_hidden_as_an_empty_page() {
        let reply = r#"{"ok":true,"data":{"items":[{"provider_id":"other","series_id":"s-1","title":"A","cover":"","intro":""}],"has_more":false,"next_cursor":null}}"#;
        let (base, server) = server(vec![reply]).await;
        let manifest = manifest(PluginRoute::Remote {
            route_id: "xifan.remote".into(),
            priority: 0,
            base_url: format!("{base}/"),
        });
        let backend = PluginBackend::from_manifest(&manifest, true).unwrap();
        assert_eq!(
            backend.search_page("A", None).await.unwrap_err(),
            CatalogError::InvalidData
        );
        server.await.unwrap();
    }

    #[tokio::test]
    async fn remote_playback_validates_identity_and_returns_host_private_candidates() {
        let reply = r#"{"ok":true,"data":{"provider_id":"xifan","series_id":"s-1","video_id":"v-1","candidates":[{"kind":"mp4","url":"https://media.example.com/video?token=secret","quality":"720P","codec":"h265","future_field":true}]}}"#;
        let (base, server) = server(vec![reply]).await;
        let mut manifest = manifest(PluginRoute::Remote {
            route_id: "xifan.remote".into(),
            priority: 0,
            base_url: format!("{base}/"),
        });
        manifest.provider.capabilities.playback_resolve = true;
        let backend = PluginBackend::from_manifest(&manifest, true).unwrap();
        let request =
            PlaybackRequest::with_provider("xifan", "s-1", "v-1", "1004", "", "default").unwrap();
        let mut candidates = backend.resolve(&request);
        let candidate = candidates.next().await.unwrap().unwrap();
        assert_eq!(candidate.kind(), MediaKind::Mp4);
        assert_eq!(candidate.representation().codec(), "hevc");
        assert_eq!(candidate.representation().quality(), "720P");
        assert_eq!(candidate.qualities(), ["720P"]);
        assert!(!format!("{candidate:?}").contains("secret"));
        assert!(candidates.next().await.is_none());
        let requests = server.await.unwrap();
        assert!(requests[0].contains("\"operation\":\"playback_resolve\""));
        assert!(requests[0].contains("\"video_id\":\"v-1\""));
    }

    #[tokio::test]
    async fn remote_playback_rejects_identity_mismatch_and_non_https_sources() {
        let mismatch = r#"{"ok":true,"data":{"provider_id":"xifan","series_id":"s-1","video_id":"other","candidates":[{"kind":"mp4","url":"https://media.example.com/video","quality":"720P","codec":"h264"}]}}"#;
        let (base, handle) = server(vec![mismatch]).await;
        let mut first_manifest = manifest(PluginRoute::Remote {
            route_id: "xifan.remote".into(),
            priority: 0,
            base_url: format!("{base}/"),
        });
        first_manifest.provider.capabilities.playback_resolve = true;
        let backend = PluginBackend::from_manifest(&first_manifest, true).unwrap();
        let request =
            PlaybackRequest::with_provider("xifan", "s-1", "v-1", "1004", "", "default").unwrap();
        assert_eq!(
            backend.resolve(&request).next().await.unwrap().unwrap_err(),
            PlaybackError::IdentityMismatch
        );
        handle.await.unwrap();

        let private = r#"{"ok":true,"data":{"provider_id":"xifan","series_id":"s-1","video_id":"v-1","candidates":[{"kind":"mp4","url":"http://127.0.0.1/private","quality":"720P","codec":"h264"}]}}"#;
        let (base, handle) = server(vec![private]).await;
        let mut manifest = manifest(PluginRoute::Remote {
            route_id: "xifan.remote".into(),
            priority: 0,
            base_url: format!("{base}/"),
        });
        manifest.provider.capabilities.playback_resolve = true;
        let wire = serde_json::to_value(&manifest).unwrap();
        let manifest: PluginManifest = serde_json::from_value(wire).unwrap();
        let backend = PluginBackend::from_manifest(&manifest, true).unwrap();
        assert_eq!(
            backend.resolve(&request).next().await.unwrap().unwrap_err(),
            PlaybackError::InvalidModel
        );
        handle.await.unwrap();
    }

    #[tokio::test]
    async fn declarative_playback_maps_candidates_and_verifies_response_identity() {
        let mismatch = r#"{"data":{"series_id":"s-1","video_id":"other","videos":[]}}"#;
        let reply = r#"{"data":{"series_id":"s-1","video_id":"v-1","videos":[{"url":"https://media.example.com/video.mp4?token=secret","kind":"mp4","quality":"720P","codec":"h265"},{"url":"https://media.example.com/master.m3u8","kind":"hls","quality":null,"codec":null}]}}"#;
        let (base, server) = server(vec![mismatch, reply]).await;
        let mut manifest = manifest(PluginRoute::Declarative {
            route_id: "xifan.declarative".into(),
            priority: 0,
            operations: Box::new(DeclarativeOperations {
                search: None,
                detail: None,
                playback: Some(DeclarativePlayback {
                    request: HttpTemplate {
                        method: HttpMethod::Get,
                        url: format!(
                            "{base}/play?series={{series_id}}&video={{video_id}}&provider={{provider_id}}"
                        ),
                        headers: BTreeMap::new(),
                        body: None,
                    },
                    response: DeclarativePlaybackMapping {
                        format: PluginFormat::Json,
                        items: "/data/videos".into(),
                        series_id: "/data/series_id".into(),
                        video_id: "/data/video_id".into(),
                        url: "/url".into(),
                        media_kind: Some("/kind".into()),
                        quality: Some("/quality".into()),
                        codec: Some("/codec".into()),
                    },
                }),
            }),
        });
        manifest.manifest_version = 2;
        manifest.provider.capabilities.playback_resolve = true;
        let wire = serde_json::to_value(&manifest).unwrap();
        let manifest: PluginManifest = serde_json::from_value(wire).unwrap();
        let backend = PluginBackend::from_manifest(&manifest, true).unwrap();
        let request =
            PlaybackRequest::with_provider("xifan", "s-1", "v-1", "1004", "", "default").unwrap();
        assert_eq!(
            backend.resolve(&request).next().await.unwrap().unwrap_err(),
            PlaybackError::IdentityMismatch
        );

        let mut candidates = backend.resolve(&request);
        let mp4 = candidates.next().await.unwrap().unwrap();
        assert_eq!(mp4.kind(), MediaKind::Mp4);
        assert_eq!(mp4.representation().codec(), "hevc");
        assert_eq!(mp4.representation().quality(), "720P");
        assert!(!format!("{mp4:?}").contains("secret"));
        let hls = candidates.next().await.unwrap().unwrap();
        assert_eq!(hls.kind(), MediaKind::Hls);
        assert_eq!(hls.representation().quality(), "");
        assert!(candidates.next().await.is_none());
        let requests = server.await.unwrap();
        assert!(requests[1].contains("series=s-1"));
        assert!(requests[1].contains("video=v-1"));
        assert!(requests[1].contains("provider=xifan"));
    }

    #[test]
    fn playback_capability_requires_an_implementing_route() {
        let mut remote = manifest(PluginRoute::Remote {
            route_id: "xifan.remote".into(),
            priority: 0,
            base_url: "https://api.example.com/v1/".into(),
        });
        remote.permissions.network_domains = vec!["api.example.com".into()];
        remote.provider.capabilities.playback_resolve = true;
        remote.validate().unwrap();

        let mut declarative = remote;
        let mapping = DeclarativeMapping {
            format: PluginFormat::Json,
            items: "items".into(),
            series_id: "id".into(),
            title: "title".into(),
            cover: None,
            intro: None,
            episode_count: None,
            content_type: None,
        };
        let request = HttpTemplate {
            method: HttpMethod::Get,
            url: "https://api.example.com/search?q={query}".into(),
            headers: BTreeMap::new(),
            body: None,
        };
        declarative.routes = vec![PluginRoute::Declarative {
            route_id: "xifan.declarative".into(),
            priority: 0,
            operations: Box::new(DeclarativeOperations {
                search: Some(DeclarativeSearch {
                    request: request.clone(),
                    response: mapping.clone(),
                    has_more: None,
                    next_cursor: None,
                }),
                detail: Some(DeclarativeDetail {
                    request,
                    response: mapping,
                    episodes: Some(DeclarativeEpisode {
                        items: "/episodes".into(),
                        video_id: "id".into(),
                        title: None,
                        index: None,
                        locked: None,
                    }),
                }),
                playback: None,
            }),
        }];
        assert_eq!(declarative.validate(), Err(ProviderError::PluginInvalid));

        let PluginRoute::Declarative { operations, .. } = &mut declarative.routes[0] else {
            unreachable!()
        };
        operations.playback = Some(DeclarativePlayback {
            request: HttpTemplate {
                method: HttpMethod::Get,
                url: "https://api.example.com/play?series={series_id}&video={video_id}".into(),
                headers: BTreeMap::new(),
                body: None,
            },
            response: DeclarativePlaybackMapping {
                format: PluginFormat::Json,
                items: "/data/items".into(),
                series_id: "/data/series_id".into(),
                video_id: "/data/video_id".into(),
                url: "/url".into(),
                media_kind: Some("/kind".into()),
                quality: Some("/quality".into()),
                codec: Some("/codec".into()),
            },
        });
        assert_eq!(declarative.validate(), Err(ProviderError::PluginInvalid));
        declarative.manifest_version = 2;
        declarative.validate().unwrap();
        let PluginRoute::Declarative { operations, .. } = &mut declarative.routes[0] else {
            unreachable!()
        };
        operations.playback.as_mut().unwrap().response.url.clear();
        assert_eq!(declarative.validate(), Err(ProviderError::PluginInvalid));
    }
}
