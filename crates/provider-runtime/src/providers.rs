//! Provider identity validation, selection and sanitized failures.

use super::catalog::CatalogError;
use std::{collections::BTreeSet, error::Error, fmt};

pub use hongguo_core::providers::{
    AggregateSearchGroup, AggregateSearchResult, AggregateSearchState, ContentKind, ContentRef,
    PROVIDER_PROTOCOL_VERSION, ProviderCapabilities, ProviderDescriptor, ProviderFailure,
    ProviderGroupState, ProviderList, ProviderPluginAction, ProviderPluginChange,
    ProviderPluginChangeResult, ProviderPluginInfo, ProviderRouteKind, ProviderTrust,
    RouteDescriptor, plugin,
};

const MAX_PROVIDER_ID: usize = 64;
const MAX_NATIVE_ID_CHARS: usize = 256;

/// Stable lowercase Provider namespace. Surrounding whitespace and uppercase are rejected.
pub fn valid_provider_id(value: &str) -> bool {
    let mut bytes = value.bytes();
    value.len() <= MAX_PROVIDER_ID
        && bytes
            .next()
            .is_some_and(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit())
        && bytes.all(|byte| {
            byte.is_ascii_lowercase() || byte.is_ascii_digit() || matches!(byte, b'.' | b'_' | b'-')
        })
}

/// Native IDs are opaque UTF-8, bounded by character count and free of controls.
pub fn valid_native_id(value: &str) -> bool {
    let length = value.chars().count();
    length > 0
        && length <= MAX_NATIVE_ID_CHARS
        && value.trim() == value
        && !value.chars().any(char::is_control)
}

/// Constructor for a provider-qualified opaque identity.
pub trait ContentRefExt: Sized {
    /// Validate all three identity components without guessing a legacy Provider.
    fn new(provider_id: &str, kind: ContentKind, native_id: &str) -> Result<Self, ProviderError>;
}

impl ContentRefExt for ContentRef {
    fn new(provider_id: &str, kind: ContentKind, native_id: &str) -> Result<Self, ProviderError> {
        if !valid_provider_id(provider_id) || !valid_native_id(native_id) {
            return Err(ProviderError::InvalidInput);
        }
        Ok(Self {
            provider_id: provider_id.into(),
            kind,
            native_id: native_id.into(),
        })
    }
}

/// Capability semantics shared by the registry and adapters.
pub trait ProviderCapabilitiesExt {
    /// Stable detail and episode identity are required even for catalog-only providers.
    fn required_present(self) -> bool;
}

impl ProviderCapabilitiesExt for ProviderCapabilities {
    fn required_present(self) -> bool {
        self.detail && self.episodes
    }
}

/// Descriptor validation and route usability.
pub trait ProviderDescriptorExt {
    /// Validate stable IDs, protocol compatibility and required capability truth.
    fn validate(&self) -> Result<(), ProviderError>;

    /// Whether at least one usable route can serve this descriptor.
    fn has_usable_route(&self) -> bool;
}

impl ProviderDescriptorExt for ProviderDescriptor {
    fn validate(&self) -> Result<(), ProviderError> {
        if !valid_provider_id(&self.provider_id)
            || self.display_name.trim().is_empty()
            || self.display_name.chars().count() > 80
            || self.publisher.trim().is_empty()
            || self.publisher.chars().count() > 120
            || self.version.trim().is_empty()
            || self.version.chars().count() > 64
            || self.routes.is_empty()
            || self.routes.len() > 16
            || !self.capabilities.required_present()
        {
            return Err(ProviderError::InvalidDescriptor);
        }
        if self.protocol_version != PROVIDER_PROTOCOL_VERSION {
            return Err(ProviderError::IncompatibleProtocol);
        }
        let mut routes = BTreeSet::new();
        for route in &self.routes {
            if route.route_id.len() > 96
                || !route
                    .route_id
                    .bytes()
                    .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'.' | b'_' | b'-'))
                || !route
                    .route_id
                    .starts_with(&format!("{}.", self.provider_id))
                || !routes.insert(route.route_id.as_str())
            {
                return Err(ProviderError::InvalidDescriptor);
            }
        }
        Ok(())
    }

    fn has_usable_route(&self) -> bool {
        self.enabled && self.routes.iter().any(|route| route.enabled)
    }
}

/// Explicit aggregate provider selection.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ProviderSelection {
    /// Every enabled Provider with the requested capability.
    All,
    /// Caller-ordered Provider namespaces.
    Explicit(Vec<String>),
}

impl ProviderSelection {
    /// Parse `all` or a bounded comma-separated canonical ID list.
    pub fn parse(value: Option<&str>) -> Result<Self, ProviderError> {
        let value = value.map(str::trim).filter(|value| !value.is_empty());
        let Some(value) = value else {
            return Ok(Self::All);
        };
        if value == "all" {
            return Ok(Self::All);
        }
        let mut seen = BTreeSet::new();
        let mut providers = Vec::new();
        for provider in value.split(',') {
            let provider = provider.trim();
            if !valid_provider_id(provider) || !seen.insert(provider) {
                return Err(ProviderError::InvalidInput);
            }
            providers.push(provider.into());
            if providers.len() > 8 {
                return Err(ProviderError::InvalidInput);
            }
        }
        if providers.is_empty() {
            return Err(ProviderError::InvalidInput);
        }
        Ok(Self::Explicit(providers))
    }
}

/// Sanitized Provider layer failure.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ProviderError {
    /// Invalid Provider/capability identity or input.
    InvalidInput,
    /// Descriptor is malformed.
    InvalidDescriptor,
    /// Protocol version is not supported by the host.
    IncompatibleProtocol,
    /// Duplicate Provider or route registration.
    DuplicateRegistration,
    /// A plugin manifest or package is malformed.
    PluginInvalid,
    /// A plugin signature or signing-key continuity check failed.
    PluginSignature,
    /// A plugin needs explicit permission consent before it may run.
    PermissionRequired,
    /// A plugin request left its declared network boundary.
    NetworkDenied,
    /// Provider is not installed in this snapshot.
    UnsupportedProvider,
    /// Provider is installed but administratively disabled.
    DisabledProvider,
    /// Selected capability has no usable route.
    UnsupportedCapability,
    /// Cursor is missing, expired, or bound to another query/Provider.
    InvalidCursor,
    /// Host cursor capacity is exhausted.
    CursorCapacity,
    /// Provider operation exceeded its deadline.
    Timeout,
    /// Provider returned invalid or identity-inconsistent data.
    InvalidData,
    /// An upstream response exceeded its declared byte or row budget.
    ResponseTooLarge,
    /// The Provider requires interactive verification that the host must not bypass.
    VerificationRequired,
    /// The Provider returned a non-success upstream status.
    UpstreamHttp,
    /// Provider transport failed.
    Transport,
    /// Host assembly failed.
    Configuration,
}

impl ProviderError {
    /// Stable transport-independent error code.
    pub fn code(self) -> &'static str {
        match self {
            Self::InvalidInput => "PROVIDER_REQUEST_INVALID",
            Self::InvalidDescriptor => "PROVIDER_DESCRIPTOR_INVALID",
            Self::IncompatibleProtocol => "PROVIDER_PROTOCOL_UNSUPPORTED",
            Self::DuplicateRegistration => "PROVIDER_DUPLICATE",
            Self::PluginInvalid => "PROVIDER_PLUGIN_INVALID",
            Self::PluginSignature => "PROVIDER_PLUGIN_SIGNATURE_INVALID",
            Self::PermissionRequired => "PROVIDER_PERMISSION_REQUIRED",
            Self::NetworkDenied => "PROVIDER_NETWORK_DENIED",
            Self::UnsupportedProvider => "PROVIDER_UNSUPPORTED",
            Self::DisabledProvider => "PROVIDER_DISABLED",
            Self::UnsupportedCapability => "PROVIDER_CAPABILITY_UNSUPPORTED",
            Self::InvalidCursor => "SEARCH_CURSOR_INVALID",
            Self::CursorCapacity => "SEARCH_CURSOR_CAPACITY",
            Self::Timeout => "PROVIDER_TIMEOUT",
            Self::InvalidData => "PROVIDER_INVALID_DATA",
            Self::ResponseTooLarge => "UPSTREAM_BODY_TOO_LARGE",
            Self::VerificationRequired => "SEARCH_VERIFICATION_REQUIRED",
            Self::UpstreamHttp => "UPSTREAM_HTTP_ERROR",
            Self::Transport => "PROVIDER_UNAVAILABLE",
            Self::Configuration => "PROVIDER_CONFIGURATION_ERROR",
        }
    }

    /// Whether retrying the same Provider operation can be useful.
    pub fn retryable(self) -> bool {
        matches!(
            self,
            Self::Timeout | Self::Transport | Self::UpstreamHttp | Self::CursorCapacity
        )
    }

    /// Convert to a group-level failure without leaking internals.
    pub fn failure(self) -> ProviderFailure {
        ProviderFailure {
            code: self.code().into(),
            message: self.to_string(),
            retryable: self.retryable(),
        }
    }
}

impl From<CatalogError> for ProviderError {
    fn from(error: CatalogError) -> Self {
        match error {
            CatalogError::InvalidInput | CatalogError::UnsupportedSource => Self::InvalidInput,
            CatalogError::UnsupportedContent => Self::UnsupportedCapability,
            CatalogError::NetworkDenied => Self::NetworkDenied,
            CatalogError::Timeout => Self::Timeout,
            CatalogError::Transport => Self::Transport,
            CatalogError::VerificationRequired => Self::VerificationRequired,
            CatalogError::UpstreamStatus(_) => Self::UpstreamHttp,
            CatalogError::InvalidData => Self::InvalidData,
            CatalogError::TooLarge => Self::ResponseTooLarge,
            CatalogError::Configuration => Self::Configuration,
        }
    }
}

impl fmt::Display for ProviderError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            Self::InvalidInput => "内容源参数无效",
            Self::InvalidDescriptor => "内容源描述无效",
            Self::IncompatibleProtocol => "内容源协议版本不兼容",
            Self::DuplicateRegistration => "内容源或线路重复",
            Self::PluginInvalid => "内容源插件包无效",
            Self::PluginSignature => "内容源插件签名无效或签名密钥已变化",
            Self::PermissionRequired => "启用此内容源前需要确认权限",
            Self::NetworkDenied => "内容源网络请求超出允许范围",
            Self::UnsupportedProvider => "此内容源不可用",
            Self::DisabledProvider => "此内容源已停用",
            Self::UnsupportedCapability => "此内容源不提供这项能力",
            Self::InvalidCursor => "搜索结果分页已失效，请重新搜索",
            Self::CursorCapacity => "搜索分页暂时繁忙，请重新搜索",
            Self::Timeout => "内容源响应超时，请稍后重试",
            Self::InvalidData => "内容源返回的数据无效，请稍后重试",
            Self::ResponseTooLarge => "内容源响应超过大小限制",
            Self::VerificationRequired => "内容源需要验证，请稍后重试",
            Self::UpstreamHttp => "内容源服务暂时不可用，请稍后重试",
            Self::Transport => "内容源暂时无法连接，请稍后重试",
            Self::Configuration => "内容源初始化失败",
        })
    }
}

impl Error for ProviderError {}
