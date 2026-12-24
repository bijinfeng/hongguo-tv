use crate::{ApiError, ApiState, MediaState, failure, unavailable};
use axum::{
    Json,
    body::{Body, Bytes},
    extract::{
        Path, Query, State,
        rejection::{JsonRejection, QueryRejection},
    },
    http::{HeaderMap, Method, StatusCode, Uri, header},
    response::{IntoResponse, Response},
};
use hongguo_core::playback::{MediaKind, PlayInfo};
use hongguo_media::{ByteRange, PlaybackCacheClearResult, PlaybackCacheUsage};
use hongguo_provider_runtime::playback::{PlaybackError, PlaybackRequest};
use serde::{
    Deserialize, Deserializer, Serialize,
    de::{IgnoredAny, MapAccess, Visitor},
};
use std::fmt;
use utoipa::ToSchema;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct PlayParams {
    provider_id: Option<String>,
    series_id: String,
    vid: String,
    content_type: Option<String>,
    quality: Option<String>,
    codec_mode: Option<String>,
    mode: Option<String>,
}
/// Media prepared by the core; contains no upstream secrets.
#[derive(Serialize, ToSchema)]
pub struct PlayResponse {
    /// Always true.
    pub ok: bool,
    /// Episode-bound local media resource.
    pub data: PlayInfo,
}
/// Release a previously issued local playback path.
#[derive(Default, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
#[non_exhaustive]
pub struct ReleaseRequest {
    /// Exact local path returned by play/info.
    pub path: String,
}
/// Successful idempotent release.
#[derive(Serialize, ToSchema)]
pub struct ReleaseResponse {
    /// Always true.
    pub ok: bool,
    /// Acknowledgment, including already expired resources.
    pub data: ReleaseResult,
}
/// Release acknowledgment.
#[derive(Default, Serialize, ToSchema)]
#[non_exhaustive]
pub struct ReleaseResult {
    /// Always true after accepting a valid local path.
    pub released: bool,
}
/// Live process-local playback-media budget and idle-entry count.
#[derive(Serialize, ToSchema)]
pub struct PlaybackCacheUsageDto {
    /// Bytes currently accounted by the playback media store.
    pub used_bytes: u64,
    /// Idle unread entries eligible for immediate cleanup.
    pub reclaimable_entries: u64,
}
impl From<PlaybackCacheUsage> for PlaybackCacheUsageDto {
    fn from(value: PlaybackCacheUsage) -> Self {
        Self {
            used_bytes: value.used_bytes,
            reclaimable_entries: value.reclaimable_entries,
        }
    }
}
/// Successful playback-cache usage snapshot.
#[derive(Serialize, ToSchema)]
pub struct PlaybackCacheResponse {
    /// Always true.
    pub ok: bool,
    /// Accounted bytes and reclaimable idle-entry count.
    pub data: PlaybackCacheUsageDto,
}
/// Empty cleanup request; unknown fields are rejected before any state changes.
#[derive(Default, ToSchema)]
#[non_exhaustive]
pub struct PlaybackCacheClearRequest {}
impl<'de> Deserialize<'de> for PlaybackCacheClearRequest {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        struct EmptyObject;
        impl<'de> Visitor<'de> for EmptyObject {
            type Value = PlaybackCacheClearRequest;

            fn expecting(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
                formatter.write_str("an empty JSON object")
            }

            fn visit_map<A: MapAccess<'de>>(self, mut map: A) -> Result<Self::Value, A::Error> {
                if map.next_key::<IgnoredAny>()?.is_some() {
                    return Err(serde::de::Error::custom("unexpected field"));
                }
                Ok(PlaybackCacheClearRequest {})
            }
        }
        deserializer.deserialize_map(EmptyObject)
    }
}
/// Result of one idempotent idle-cache cleanup.
#[derive(Serialize, ToSchema)]
pub struct PlaybackCacheClearResultDto {
    /// Entries removed by this request.
    pub removed_entries: u64,
    /// Immediate snapshot after cleanup.
    pub usage: PlaybackCacheUsageDto,
}
impl From<PlaybackCacheClearResult> for PlaybackCacheClearResultDto {
    fn from(value: PlaybackCacheClearResult) -> Self {
        Self {
            removed_entries: value.removed_entries,
            usage: value.usage.into(),
        }
    }
}
/// Successful idle-cache cleanup.
#[derive(Serialize, ToSchema)]
pub struct PlaybackCacheClearResponse {
    /// Always true.
    pub ok: bool,
    /// Removed count and post-cleanup snapshot.
    pub data: PlaybackCacheClearResultDto,
}

#[utoipa::path(get,path="/api/v1/play/info",
params(("provider_id"=Option<String>,Query,description="Stable Provider ID; omitted uses the default Provider"),("series_id"=String,Query,description="Exact drama ID"),("vid"=String,Query,description="Exact episode ID"),("content_type"=Option<String>,Query,description="Supported drama family: 1, 7 or 1004 (empty also resolves)"),("quality"=Option<String>,Query,description="Automatic or exact resolution"),("codec_mode"=Option<String>,Query,description="default, auto or software"),("mode"=Option<String>,Query,description="range; unsupported layouts use bounded file preparation")),
responses((status=200,body=PlayResponse),(status=400,body=ApiError),(status=403,body=ApiError),(status=409,body=ApiError),(status=410,body=ApiError),(status=422,body=ApiError),(status=500,body=ApiError),(status=501,body=ApiError),(status=502,body=ApiError),(status=503,body=ApiError),(status=504,body=ApiError)))]
pub(crate) async fn info(
    State(state): State<ApiState>,
    params: Result<Query<PlayParams>, QueryRejection>,
) -> Response {
    let Some(service) = state.playback else {
        return unavailable().await;
    };
    let result = async {
        let Query(params) = params.map_err(|_| PlaybackError::InvalidInput)?;
        if params
            .mode
            .as_deref()
            .is_some_and(|m| m != "range" && !m.is_empty())
        {
            return Err(PlaybackError::InvalidInput);
        }
        let provider_id = state
            .providers
            .normalize_provider_id(params.provider_id.as_deref())
            .map_err(|_| PlaybackError::InvalidInput)?;
        let request = PlaybackRequest::with_provider(
            &provider_id,
            &params.series_id,
            &params.vid,
            params.content_type.as_deref().unwrap_or(""),
            params.quality.as_deref().unwrap_or(""),
            params.codec_mode.as_deref().unwrap_or(""),
        )?;
        service.resolve(&request).await
    }
    .await;
    let mut response = match result {
        Ok(data) => Json(PlayResponse { ok: true, data }).into_response(),
        Err(error) => {
            let response = error_response(error);
            eprintln!(
                "{}",
                serde_json::json!({"event":"playback_failure", "phase":"play_info", "status":response.status().as_u16(), "code":error.code()})
            );
            response
        }
    };
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, "no-store".parse().unwrap());
    response
}
#[utoipa::path(post,path="/api/v1/play/release",request_body=ReleaseRequest,
responses((status=200,body=ReleaseResponse),(status=400,body=ApiError),(status=403,body=ApiError),(status=413,body=ApiError),(status=415,body=ApiError),(status=500,body=ApiError),(status=501,body=ApiError)))]
pub(crate) async fn release(
    State(state): State<ApiState>,
    payload: Result<Json<ReleaseRequest>, JsonRejection>,
) -> Response {
    let Some(service) = state.playback else {
        return unavailable().await;
    };
    let result = (|| {
        let Json(payload) = payload.map_err(|_| PlaybackError::InvalidInput)?;
        let token = root_token(&payload.path).ok_or(PlaybackError::InvalidInput)?;
        service.release(token)
    })();
    match result {
        Ok(()) => Json(ReleaseResponse {
            ok: true,
            data: ReleaseResult { released: true },
        })
        .into_response(),
        Err(error) => error_response(error),
    }
}

#[utoipa::path(get,path="/api/v1/play/cache",
responses((status=200,body=PlaybackCacheResponse),(status=400,body=ApiError),(status=405,body=ApiError),(status=501,body=ApiError),(status=500,body=ApiError)))]
pub(crate) async fn cache(State(state): State<ApiState>, uri: Uri) -> Response {
    let Some(service) = state.playback else {
        return unavailable().await;
    };
    let result = if uri.query().is_some() {
        Err(PlaybackError::InvalidInput)
    } else {
        Ok(service.cache_usage())
    };
    let mut response = match result {
        Ok(usage) => Json(PlaybackCacheResponse {
            ok: true,
            data: usage.into(),
        })
        .into_response(),
        Err(error) => error_response(error),
    };
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, "no-store".parse().unwrap());
    response
}
#[utoipa::path(post,path="/api/v1/play/cache/clear",request_body=PlaybackCacheClearRequest,
responses((status=200,body=PlaybackCacheClearResponse),(status=400,body=ApiError),(status=405,body=ApiError),(status=413,body=ApiError),(status=415,body=ApiError),(status=501,body=ApiError),(status=500,body=ApiError)))]
pub(crate) async fn cache_clear(
    State(state): State<ApiState>,
    uri: Uri,
    payload: Result<Json<PlaybackCacheClearRequest>, JsonRejection>,
) -> Response {
    let Some(service) = state.playback else {
        return unavailable().await;
    };
    let result = (|| {
        if uri.query().is_some() {
            return Err(PlaybackError::InvalidInput);
        }
        let Json(_) = payload.map_err(|_| PlaybackError::InvalidInput)?;
        Ok(service.clear_idle_cache())
    })();
    let mut response = match result {
        Ok(result) => Json(PlaybackCacheClearResponse {
            ok: true,
            data: result.into(),
        })
        .into_response(),
        Err(error) => error_response(error),
    };
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, "no-store".parse().unwrap());
    response
}
fn valid_token(token: &str) -> bool {
    token.len() == 64
        && token
            .bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}
fn root_token(path: &str) -> Option<&str> {
    let value = path.strip_prefix("/minireel-proxy/media/")?;
    let token = value.strip_suffix(".m3u8").unwrap_or(value);
    valid_token(token).then_some(token)
}

#[utoipa::path(get,path="/minireel-proxy/media/{token}",params(("token"=String,Path,description="Opaque handle; HLS root handles include the .m3u8 extension"),("Range"=Option<String>,Header,description="One byte range")),responses((status=200,description="MP4 bytes or HLS root playlist"),(status=206,description="Partial representation bytes"),(status=403,body=ApiError),(status=410,body=ApiError),(status=416,description="Range unavailable"),(status=501,body=ApiError)))]
pub(crate) async fn media(
    State(state): State<MediaState>,
    Path(token): Path<String>,
    method: Method,
    headers: HeaderMap,
) -> Response {
    let Some(service) = state.playback else {
        return unavailable().await;
    };
    let hls_path = token.ends_with(".m3u8");
    let token_value = token.strip_suffix(".m3u8").unwrap_or(&token);
    let lease = match valid_token(token_value)
        .then_some(token_value)
        .ok_or(PlaybackError::Expired)
        .and_then(|token| service.lease(token))
        .and_then(|lease| {
            if hls_path && lease.kind() != MediaKind::Hls {
                Err(PlaybackError::InvalidInput)
            } else {
                Ok(lease)
            }
        }) {
        Ok(lease) => lease,
        Err(error) => return error_response(error),
    };
    let content_type = lease.content_type();
    let length = lease.length();
    let range = byte_range(&headers, length);
    let Some(range) = range else {
        return Response::builder()
            .status(StatusCode::RANGE_NOT_SATISFIABLE)
            .header(header::CONTENT_RANGE, format!("bytes */{length}"))
            .header(header::CACHE_CONTROL, "no-store")
            .header(header::ACCEPT_RANGES, "bytes")
            .header(header::CONTENT_LENGTH, "0")
            .body(Body::empty())
            .unwrap();
    };
    let size = range.end() - range.start() + 1;
    let body = if method == Method::HEAD {
        Body::empty()
    } else {
        let stream = futures_util::stream::try_unfold(
            (lease, range.start(), range.end()),
            |(lease, start, last)| async move {
                if start > last {
                    return Ok::<_, PlaybackError>(None);
                }
                let end = last.min(start + 512 * 1024 - 1);
                let bytes = lease.chunk(start, end).await?;
                Ok(Some((Bytes::from(bytes), (lease, end + 1, last))))
            },
        );
        Body::from_stream(stream)
    };
    let mut response = Response::builder()
        .status(if range.partial() {
            StatusCode::PARTIAL_CONTENT
        } else {
            StatusCode::OK
        })
        .header(header::CONTENT_TYPE, content_type)
        .header(header::CONTENT_LENGTH, size.to_string())
        .header(header::ACCEPT_RANGES, "bytes")
        .header(header::CACHE_CONTROL, "no-store")
        .header("x-content-type-options", "nosniff");
    if range.partial() {
        response = response.header(
            header::CONTENT_RANGE,
            format!("bytes {}-{}/{length}", range.start(), range.end()),
        );
    }
    response.body(body).unwrap()
}
#[utoipa::path(head,path="/minireel-proxy/media/{token}",params(("token"=String,Path,description="Opaque handle; HLS root handles include the .m3u8 extension"),("Range"=Option<String>,Header,description="One byte range")),responses((status=200,description="Same representation headers as GET; no body"),(status=206,description="Same partial headers as GET; no body"),(status=410,description="Expired handle"),(status=416,description="Range unavailable")))]
pub(crate) async fn head_media(
    state: State<MediaState>,
    token: Path<String>,
    headers: HeaderMap,
) -> Response {
    media(state, token, Method::HEAD, headers).await
}

#[derive(Deserialize)]
pub(crate) struct HlsPath {
    token: String,
    kind: String,
    resource: String,
}

#[utoipa::path(get,path="/minireel-proxy/media/{token}/hls/{kind}/{resource}",params(("token"=String,Path,description="Root opaque handle"),("kind"=String,Path,description="Opaque HLS resource kind"),("resource"=String,Path,description="Opaque resource handle; child playlists and media include a generic suffix"),("Range"=Option<String>,Header,description="One byte range")),responses((status=200,description="Playlist, segment, initialization mapping or key bytes"),(status=206,description="Partial resource bytes"),(status=403,body=ApiError),(status=410,body=ApiError),(status=416,description="Range unavailable")))]
pub(crate) async fn hls_media(
    State(state): State<MediaState>,
    Path(path): Path<HlsPath>,
    method: Method,
    headers: HeaderMap,
) -> Response {
    let Some(service) = state.playback else {
        return unavailable().await;
    };
    let lease = match service
        .lease(&path.token)
        .and_then(|lease| lease.into_hls(&path.kind, &path.resource))
    {
        Ok(lease) => lease,
        Err(error) => return error_response(error),
    };
    let resource = match lease.read().await {
        Ok(resource) => resource,
        Err(error) => return error_response(error),
    };
    let length = resource.length();
    let content_type = resource.content_type();
    let Some(range) = byte_range(&headers, length) else {
        return range_unavailable(length);
    };
    let body = if method == Method::HEAD {
        Body::empty()
    } else {
        let stream = futures_util::stream::try_unfold(
            (resource, range.start(), range.end()),
            |(resource, start, last)| async move {
                if start > last {
                    return Ok::<_, PlaybackError>(None);
                }
                let end = last.min(start + 512 * 1024 - 1);
                let bytes = resource.chunk(start, end)?;
                Ok(Some((Bytes::from(bytes), (resource, end + 1, last))))
            },
        );
        Body::from_stream(stream)
    };
    let mut response = Response::builder()
        .status(if range.partial() {
            StatusCode::PARTIAL_CONTENT
        } else {
            StatusCode::OK
        })
        .header(header::CONTENT_TYPE, content_type)
        .header(
            header::CONTENT_LENGTH,
            (range.end() - range.start() + 1).to_string(),
        )
        .header(header::ACCEPT_RANGES, "bytes")
        .header(header::CACHE_CONTROL, "no-store")
        .header("x-content-type-options", "nosniff");
    if range.partial() {
        response = response.header(
            header::CONTENT_RANGE,
            format!("bytes {}-{}/{length}", range.start(), range.end()),
        );
    }
    response.body(body).unwrap()
}

#[utoipa::path(head,path="/minireel-proxy/media/{token}/hls/{kind}/{resource}",params(("token"=String,Path,description="Root opaque handle"),("kind"=String,Path,description="Opaque HLS resource kind"),("resource"=String,Path,description="Opaque resource handle"),("Range"=Option<String>,Header,description="One byte range")),responses((status=200,description="Same resource headers as GET; no body"),(status=206,description="Same partial headers as GET; no body"),(status=410,body=ApiError),(status=416,description="Range unavailable")))]
pub(crate) async fn head_hls_media(
    state: State<MediaState>,
    path: Path<HlsPath>,
    headers: HeaderMap,
) -> Response {
    hls_media(state, path, Method::HEAD, headers).await
}

fn byte_range(headers: &HeaderMap, length: u64) -> Option<ByteRange> {
    if headers.get_all(header::RANGE).iter().count() > 1 {
        return None;
    }
    match headers.get(header::RANGE) {
        None => ByteRange::parse("", length).ok(),
        Some(value) => value
            .to_str()
            .ok()
            .filter(|value| !value.is_empty())
            .and_then(|value| ByteRange::parse(value, length).ok()),
    }
}

fn range_unavailable(length: u64) -> Response {
    Response::builder()
        .status(StatusCode::RANGE_NOT_SATISFIABLE)
        .header(header::CONTENT_RANGE, format!("bytes */{length}"))
        .header(header::CACHE_CONTROL, "no-store")
        .header(header::ACCEPT_RANGES, "bytes")
        .header(header::CONTENT_LENGTH, "0")
        .body(Body::empty())
        .unwrap()
}

fn error_response(error: PlaybackError) -> Response {
    let status = match error {
        PlaybackError::InvalidInput | PlaybackError::UnsupportedContent => StatusCode::BAD_REQUEST,
        PlaybackError::AccessDenied | PlaybackError::NetworkDenied => StatusCode::FORBIDDEN,
        PlaybackError::IdentityMismatch => StatusCode::CONFLICT,
        PlaybackError::Expired => StatusCode::GONE,
        PlaybackError::QualityUnavailable
        | PlaybackError::UnsupportedMedia
        | PlaybackError::UnsupportedMediaKind
        | PlaybackError::MediaTooLarge => StatusCode::UNPROCESSABLE_ENTITY,
        PlaybackError::Capacity => StatusCode::SERVICE_UNAVAILABLE,
        PlaybackError::Timeout => StatusCode::GATEWAY_TIMEOUT,
        PlaybackError::Configuration | PlaybackError::Storage => StatusCode::INTERNAL_SERVER_ERROR,
        _ => StatusCode::BAD_GATEWAY,
    };
    failure(status, error.code(), &error.to_string())
}
