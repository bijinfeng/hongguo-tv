//! Playback request validation, provider candidate SPI and classified failures.

use futures_util::stream::BoxStream;
use hongguo_core::playback::{CodecMode, MediaKind};
use std::{error::Error, fmt};

/// Validated selection; constructing this is required before any upstream work.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct PlaybackRequest {
    provider_id: String,
    series_id: String,
    vid: String,
    content_type: String,
    quality: String,
    codec: CodecMode,
}

impl PlaybackRequest {
    /// Validate a provider-qualified selection without applying provider-specific policy.
    pub fn with_provider(
        provider_id: &str,
        series_id: &str,
        vid: &str,
        content_type: &str,
        quality: &str,
        codec: &str,
    ) -> Result<Self, PlaybackError> {
        if !super::providers::valid_provider_id(provider_id) {
            return Err(PlaybackError::InvalidInput);
        }
        if !super::providers::valid_native_id(series_id) || !super::providers::valid_native_id(vid)
        {
            return Err(PlaybackError::InvalidInput);
        }
        if quality.len() > 32 || codec.len() > 32 || content_type.len() > 32 {
            return Err(PlaybackError::InvalidInput);
        }
        let quality = normalize_quality(quality)?;
        let codec = match codec.trim().to_ascii_lowercase().as_str() {
            "" | "default" | "standard" => CodecMode::Default,
            "auto" | "mpv_auto" => CodecMode::Auto,
            "software" | "mpv_software" => CodecMode::Software,
            _ => return Err(PlaybackError::InvalidInput),
        };
        Ok(Self {
            provider_id: provider_id.into(),
            series_id: series_id.into(),
            vid: vid.into(),
            content_type: content_type.trim().into(),
            quality,
            codec,
        })
    }

    /// Exact selected Provider namespace.
    pub fn provider_id(&self) -> &str {
        &self.provider_id
    }

    /// Exact selected drama ID.
    pub fn series_id(&self) -> &str {
        &self.series_id
    }

    /// Exact selected video ID.
    pub fn vid(&self) -> &str {
        &self.vid
    }

    /// Content family supplied by the caller; the provider decides which families are supported.
    pub fn content_type(&self) -> &str {
        &self.content_type
    }

    /// Uppercase requested resolution, or empty for automatic selection.
    pub fn quality(&self) -> &str {
        &self.quality
    }

    /// Normalized decoder capability profile.
    pub fn codec(&self) -> CodecMode {
        self.codec
    }
}

/// Normalize an explicit quality label while preserving automatic selection.
pub fn normalize_quality(value: &str) -> Result<String, PlaybackError> {
    let value = value.trim().to_ascii_uppercase();
    if value.is_empty() || value == "AUTO" {
        return Ok(String::new());
    }
    let digits = value.strip_suffix('P').ok_or(PlaybackError::InvalidInput)?;
    if !(3..=4).contains(&digits.len())
        || digits.starts_with('0')
        || !digits.bytes().all(|b| b.is_ascii_digit())
    {
        return Err(PlaybackError::InvalidInput);
    }
    Ok(value)
}

/// One provider-selected media candidate. Signed addresses and keys stay inside Rust hosts.
#[derive(Clone, PartialEq, Eq)]
pub struct MediaRepresentation {
    url: String,
    key: Option<[u8; 16]>,
    codec: String,
    height: u32,
}

impl MediaRepresentation {
    /// Construct a candidate after provider-specific parsing has validated its fields.
    pub fn new(url: String, key: Option<[u8; 16]>, codec: String, height: u32) -> Self {
        Self {
            url,
            key,
            codec,
            height,
        }
    }

    /// Private absolute media address.
    pub fn url(&self) -> &str {
        &self.url
    }

    /// Optional CENC key for media preparation.
    pub fn key(&self) -> Option<[u8; 16]> {
        self.key
    }

    /// Ordinary AVC or HEVC codec.
    pub fn codec(&self) -> &str {
        &self.codec
    }

    /// Actual normalized resolution, or empty when omitted.
    pub fn quality(&self) -> String {
        if self.height == 0 {
            String::new()
        } else {
            format!("{}P", self.height)
        }
    }

    /// Actual resolution height, or zero when omitted.
    pub fn height(&self) -> u32 {
        self.height
    }
}

impl fmt::Debug for MediaRepresentation {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("MediaRepresentation")
            .field("codec", &self.codec)
            .field("height", &self.height)
            .field("scheme", &self.url.split(':').next().unwrap_or(""))
            .finish_non_exhaustive()
    }
}

/// Host-only media access policy attached to a Provider's candidates.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum MediaNetworkPolicy {
    /// Host-owned resolver with fixed endpoints; the existing host media transport applies.
    HostManaged,
    /// External resolver whose media URLs and redirects must stay inside approved domains.
    Allowlisted {
        /// Exact or wildcard manifest domains.
        domains: Vec<String>,
        /// Explicit loopback permission used only by tests.
        allow_loopback: bool,
    },
}

impl MediaNetworkPolicy {
    /// Restrict media preparation to the Provider's approved network domains.
    pub fn allowlisted<S: Into<String>>(
        domains: impl IntoIterator<Item = S>,
        allow_loopback: bool,
    ) -> Self {
        Self::Allowlisted {
            domains: domains.into_iter().map(Into::into).collect(),
            allow_loopback,
        }
    }
}

/// One provider-selected candidate bound to the exact requested identity.
#[derive(Clone, PartialEq, Eq)]
pub struct PlaybackCandidate {
    provider_id: String,
    series_id: String,
    vid: String,
    route_id: String,
    kind: MediaKind,
    representation: MediaRepresentation,
    qualities: Vec<String>,
}

impl PlaybackCandidate {
    /// Bind one normalized candidate to its request and winning Provider route.
    #[allow(clippy::too_many_arguments)]
    pub fn new(
        provider_id: String,
        series_id: String,
        vid: String,
        route_id: String,
        kind: MediaKind,
        representation: MediaRepresentation,
        qualities: Vec<String>,
    ) -> Self {
        Self {
            provider_id,
            series_id,
            vid,
            route_id,
            kind,
            representation,
            qualities,
        }
    }

    /// Provider that owns the candidate.
    pub fn provider_id(&self) -> &str {
        &self.provider_id
    }

    /// Series identity claimed by the candidate.
    pub fn series_id(&self) -> &str {
        &self.series_id
    }

    /// Episode identity claimed by the candidate.
    pub fn vid(&self) -> &str {
        &self.vid
    }

    /// Route that produced the candidate.
    pub fn route_id(&self) -> &str {
        &self.route_id
    }

    /// Media container.
    pub fn kind(&self) -> MediaKind {
        self.kind
    }

    /// Host-private address, codec and content key.
    pub fn representation(&self) -> &MediaRepresentation {
        &self.representation
    }

    /// Resolutions advertised by the accepted route model.
    pub fn qualities(&self) -> &[String] {
        &self.qualities
    }
}

impl fmt::Debug for PlaybackCandidate {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("PlaybackCandidate")
            .field("provider_id", &self.provider_id)
            .field("series_id", &self.series_id)
            .field("vid", &self.vid)
            .field("route_id", &self.route_id)
            .field("kind", &self.kind)
            .field("representation", &self.representation)
            .finish_non_exhaustive()
    }
}

/// Ordered, lazy candidate stream for one Provider and one exact selection.
pub type PlaybackCandidateStream<'a> = BoxStream<'a, Result<PlaybackCandidate, PlaybackError>>;

/// Provider implementation capable of resolving playback without exposing media to clients.
pub trait PlaybackBackend: Send + Sync {
    /// Resolve candidates lazily so the host controls media preparation and route fallback.
    fn resolve<'a>(&'a self, request: &'a PlaybackRequest) -> PlaybackCandidateStream<'a>;

    /// Network policy the host must apply to every returned media candidate.
    fn media_policy(&self) -> MediaNetworkPolicy {
        MediaNetworkPolicy::HostManaged
    }
}

/// Stable, secret-free failure categories. Do not attach raw upstream errors.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PlaybackError {
    /// Invalid episode or playback option.
    InvalidInput,
    /// Only the ordinary drama family is implemented.
    UnsupportedContent,
    /// The selected Provider has no host resolver in this build.
    UnsupportedProvider,
    /// Explicit business or access rejection; stop fallback.
    AccessDenied,
    /// The source model belongs to another episode.
    IdentityMismatch,
    /// Missing, malformed or oversized model.
    InvalidModel,
    /// Media metadata, sample layout or bytes are malformed.
    InvalidMedia,
    /// The media exceeds the fixed per-file limit.
    MediaTooLarge,
    /// The upstream media representation changed during incremental reading.
    MediaChanged,
    /// Local media storage failed; never expose filesystem paths.
    Storage,
    /// Valid response without a model or video list.
    EmptySource,
    /// Confirmed HTTP 200 with an empty body; eligible for one bounded refresh.
    EmptyResponse,
    /// No supported media codec or protected representation.
    UnsupportedMedia,
    /// The candidate is a media container this host cannot deliver.
    UnsupportedMediaKind,
    /// Requested quality is absent; no implicit fallback.
    QualityUnavailable,
    /// A media address or redirect left the approved network boundary.
    NetworkDenied,
    /// Upstream deadline expired.
    Timeout,
    /// Upstream network or non-success HTTP failure.
    Transport,
    /// Service initialization failed.
    Configuration,
    /// Resource has expired or was released.
    Expired,
    /// Preparation or cache limit reached.
    Capacity,
}

impl PlaybackError {
    /// Stable transport-independent machine code.
    pub fn code(self) -> &'static str {
        match self {
            Self::InvalidInput => "INVALID_PLAYBACK_QUERY",
            Self::UnsupportedContent => "UNSUPPORTED_CONTENT_TYPE",
            Self::UnsupportedProvider => "UNSUPPORTED_PROVIDER",
            Self::AccessDenied => "PLAYBACK_ACCESS_DENIED",
            Self::IdentityMismatch => "PLAYBACK_IDENTITY_MISMATCH",
            Self::InvalidModel => "PLAYBACK_INVALID_MODEL",
            Self::InvalidMedia => "PLAYBACK_INVALID_MEDIA",
            Self::MediaTooLarge => "PLAYBACK_MEDIA_TOO_LARGE",
            Self::MediaChanged => "PLAYBACK_MEDIA_CHANGED",
            Self::Storage => "PLAYBACK_STORAGE_FAILED",
            Self::EmptySource | Self::EmptyResponse => "PLAYBACK_SOURCE_EMPTY",
            Self::UnsupportedMedia => "PLAYBACK_UNSUPPORTED_MEDIA",
            Self::UnsupportedMediaKind => "PLAYBACK_UNSUPPORTED_MEDIA_KIND",
            Self::QualityUnavailable => "PLAYBACK_QUALITY_UNAVAILABLE",
            Self::NetworkDenied => "PLAYBACK_NETWORK_DENIED",
            Self::Timeout => "PLAYBACK_TIMEOUT",
            Self::Transport => "PLAYBACK_UPSTREAM_UNAVAILABLE",
            Self::Configuration => "PLAYBACK_CONFIGURATION_ERROR",
            Self::Expired => "PLAYBACK_RESOURCE_EXPIRED",
            Self::Capacity => "PLAYBACK_CAPACITY_REACHED",
        }
    }
}

impl fmt::Display for PlaybackError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            Self::InvalidInput => "播放参数无效",
            Self::UnsupportedContent => "暂不支持此内容类型",
            Self::UnsupportedProvider => "此内容源暂不支持播放",
            Self::AccessDenied => "本集暂不可观看",
            Self::IdentityMismatch | Self::InvalidModel | Self::InvalidMedia => {
                "视频来源数据无效，请重试"
            }
            Self::MediaChanged => "视频来源已更新，请重新加载",
            Self::Storage => "视频缓存不可用，请重试",
            Self::MediaTooLarge => "本集视频超过播放大小限制",
            Self::EmptySource | Self::EmptyResponse => "本集暂无可用视频源，请重试",
            Self::UnsupportedMedia => "本集暂无兼容的视频格式",
            Self::UnsupportedMediaKind => "当前播放器不支持此视频格式",
            Self::QualityUnavailable => "本集不提供此清晰度，请重新选择",
            Self::NetworkDenied => "视频来源不在允许的网络范围内",
            Self::Timeout => "视频准备超时，请重试",
            Self::Transport => "视频来源连接失败，请重试",
            Self::Configuration => "播放服务初始化失败",
            Self::Expired => "视频资源已失效，请重新加载",
            Self::Capacity => "播放任务已满，请稍后重试",
        })
    }
}

impl Error for PlaybackError {}
