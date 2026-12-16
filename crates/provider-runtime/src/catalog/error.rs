//! Sanitized catalog failures independent of HTTP or native transport.

use std::{error::Error, fmt};

/// Sanitized catalog failures independent of HTTP or native transport.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CatalogError {
    /// Invalid term, offset or series identifier.
    InvalidInput,
    /// Only the registered search source is supported.
    UnsupportedSource,
    /// Creator album detail needs a separate account-aware implementation.
    UnsupportedContent,
    /// Missing, malformed or mismatched upstream data.
    InvalidData,
    /// A Provider request left its declared network boundary.
    NetworkDenied,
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
            Self::NetworkDenied => "PROVIDER_NETWORK_DENIED",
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
            Self::InvalidData => "内容源返回的数据无效，请稍后重试",
            Self::NetworkDenied => "内容源网络请求超出允许范围",
            Self::TooLarge => "内容源响应超过大小限制",
            Self::Timeout => "内容源连接超时，请重试",
            Self::Transport => "内容源连接失败，请重试",
            Self::VerificationRequired => "内容源需要验证，请稍后重试",
            Self::UpstreamStatus(_) => "内容源服务暂时不可用，请稍后重试",
            Self::Configuration => "目录服务初始化失败",
        })
    }
}

impl Error for CatalogError {}
