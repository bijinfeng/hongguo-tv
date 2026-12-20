//! Manifest signature, permission and route validation.
use base64::{
    Engine,
    engine::general_purpose::{STANDARD, URL_SAFE_NO_PAD},
};
use hongguo_core::providers::{
    PROVIDER_PROTOCOL_VERSION, ProviderDescriptor, ProviderRouteKind, ProviderTrust,
    RouteDescriptor,
    plugin::{DeclarativePlaybackMapping, PluginManifest},
};
use hongguo_provider_runtime::providers::{
    ProviderDescriptorExt, ProviderError, valid_provider_id,
};
use reqwest::Url;
use ring::{
    digest::{SHA256, digest},
    signature::{ED25519, UnparsedPublicKey},
};
use std::collections::BTreeSet;

const MAX_MANIFEST: usize = 512 * 1024;
const MAX_KEY: usize = 32;
const MAX_SIGNATURE: usize = 64;
const MAX_DOMAINS: usize = 16;
const RESERVED_BUILTIN_PROVIDER_IDS: &[&str] = &["hongguo"];

/// Manifest operations that require host-owned signature and permission policy.
pub trait PluginManifestExt {
    /// Convert the validated manifest into public Provider metadata.
    fn descriptor(&self, enabled: bool, trust: ProviderTrust) -> ProviderDescriptor;

    /// Hash the permission set shown before enabling or updating a plugin.
    fn permission_hash(&self) -> Result<String, ProviderError>;

    /// Validate protocol, identity, routes, domains and permission bounds.
    fn validate(&self) -> Result<(), ProviderError>;
}

impl PluginManifestExt for PluginManifest {
    fn descriptor(&self, enabled: bool, trust: ProviderTrust) -> ProviderDescriptor {
        ProviderDescriptor {
            provider_id: self.provider.provider_id.clone(),
            display_name: self.provider.display_name.clone(),
            protocol_version: PROVIDER_PROTOCOL_VERSION,
            enabled,
            trust,
            publisher: self.plugin.publisher.clone(),
            version: self.plugin.version.clone(),
            capabilities: self.provider.capabilities,
            routes: self
                .routes
                .iter()
                .map(|route| match route {
                    hongguo_core::providers::plugin::PluginRoute::Remote {
                        route_id,
                        priority,
                        ..
                    } => RouteDescriptor {
                        route_id: route_id.clone(),
                        kind: ProviderRouteKind::Remote,
                        priority: *priority,
                        enabled: true,
                    },
                    hongguo_core::providers::plugin::PluginRoute::Declarative {
                        route_id,
                        priority,
                        ..
                    } => RouteDescriptor {
                        route_id: route_id.clone(),
                        kind: ProviderRouteKind::Declarative,
                        priority: *priority,
                        enabled: true,
                    },
                })
                .collect(),
        }
    }

    fn permission_hash(&self) -> Result<String, ProviderError> {
        let value = serde_json::to_vec(&(
            &self.permissions.network_domains,
            self.provider.capabilities,
            &self.routes,
        ))
        .map_err(|_| ProviderError::PluginInvalid)?;
        Ok(hex(digest(&SHA256, &value).as_ref()))
    }

    fn validate(&self) -> Result<(), ProviderError> {
        if !(self.plugin.host_protocol_min..=self.plugin.host_protocol_max)
            .contains(&PROVIDER_PROTOCOL_VERSION)
        {
            return Err(ProviderError::IncompatibleProtocol);
        }
        if !matches!(self.manifest_version, 1 | 2)
            || !valid_provider_id(&self.provider.provider_id)
            || RESERVED_BUILTIN_PROVIDER_IDS.contains(&self.provider.provider_id.as_str())
            || self.provider.display_name.trim().is_empty()
            || self.provider.display_name.chars().count() > 80
            || self.plugin.version.trim().is_empty()
            || self.plugin.version.chars().count() > 64
            || self.plugin.publisher.trim().is_empty()
            || self.plugin.publisher.chars().count() > 120
            || self.plugin.public_key.len() > 128
            || self.permissions.network_domains.len() > MAX_DOMAINS
            || self.routes.is_empty()
            || self.routes.len() > 16
        {
            return Err(ProviderError::PluginInvalid);
        }
        let mut domains = BTreeSet::new();
        for domain in &self.permissions.network_domains {
            if !valid_domain(domain) || !domains.insert(domain.as_str()) {
                return Err(ProviderError::PluginInvalid);
            }
        }
        let mut routes = BTreeSet::new();
        for route in &self.routes {
            let (route_id, priority) = match route {
                hongguo_core::providers::plugin::PluginRoute::Remote {
                    route_id,
                    priority,
                    base_url,
                } => {
                    validate_remote_url(base_url, &domains)?;
                    (route_id, priority)
                }
                hongguo_core::providers::plugin::PluginRoute::Declarative {
                    route_id,
                    priority,
                    operations,
                } => {
                    if operations.playback.is_some() && self.manifest_version < 2 {
                        return Err(ProviderError::PluginInvalid);
                    }
                    if operations.search.is_none()
                        && operations.detail.is_none()
                        && operations.playback.is_none()
                    {
                        return Err(ProviderError::PluginInvalid);
                    }
                    if let Some(search) = &operations.search {
                        validate_template(&search.request, &domains)?;
                    }
                    if let Some(detail) = &operations.detail {
                        validate_template(&detail.request, &domains)?;
                        if detail.episodes.is_none() {
                            return Err(ProviderError::PluginInvalid);
                        }
                    }
                    if let Some(playback) = &operations.playback {
                        validate_template(&playback.request, &domains)?;
                        validate_playback_mapping(&playback.response)?;
                    }
                    (route_id, priority)
                }
            };
            if *priority > 1024
                || route_id.len() > 96
                || !route_id
                    .bytes()
                    .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'.' | b'_' | b'-'))
                || !route_id.starts_with(&format!("{}.", self.provider.provider_id))
                || !routes.insert(route_id.as_str())
            {
                return Err(ProviderError::PluginInvalid);
            }
        }
        let descriptor = self.descriptor(false, ProviderTrust::Verified);
        descriptor.validate()?;
        let capabilities = self.provider.capabilities;
        if capabilities.search && !has_search(self) {
            return Err(ProviderError::PluginInvalid);
        }
        if (capabilities.detail || capabilities.episodes) && !has_detail(self) {
            return Err(ProviderError::PluginInvalid);
        }
        if capabilities.playback_resolve && !has_playback(self) {
            return Err(ProviderError::PluginInvalid);
        }
        if capabilities.browse
            || capabilities.suggestions
            || capabilities.seasons
            || capabilities.rankings
            || capabilities.calendar
            || capabilities.account
            || capabilities.share_resolve
        {
            return Err(ProviderError::PluginInvalid);
        }
        Ok(())
    }
}

fn has_search(manifest: &PluginManifest) -> bool {
    manifest.routes.iter().any(|route| match route {
        hongguo_core::providers::plugin::PluginRoute::Remote { .. } => true,
        hongguo_core::providers::plugin::PluginRoute::Declarative { operations, .. } => {
            operations.search.is_some()
        }
    })
}

fn has_detail(manifest: &PluginManifest) -> bool {
    manifest.routes.iter().any(|route| match route {
        hongguo_core::providers::plugin::PluginRoute::Remote { .. } => true,
        hongguo_core::providers::plugin::PluginRoute::Declarative { operations, .. } => {
            operations.detail.is_some()
        }
    })
}

fn has_playback(manifest: &PluginManifest) -> bool {
    manifest.routes.iter().any(|route| match route {
        hongguo_core::providers::plugin::PluginRoute::Remote { .. } => true,
        hongguo_core::providers::plugin::PluginRoute::Declarative { operations, .. } => {
            operations.playback.is_some()
        }
    })
}

/// Verify a detached signature over the exact manifest bytes.
pub fn verify_manifest(
    raw: &[u8],
    signature: &str,
    debug_unsigned: bool,
) -> Result<(PluginManifest, String, ProviderTrust), ProviderError> {
    if raw.is_empty() || raw.len() > MAX_MANIFEST {
        return Err(ProviderError::PluginInvalid);
    }
    let manifest: PluginManifest =
        serde_json::from_slice(raw).map_err(|_| ProviderError::PluginInvalid)?;
    manifest.validate()?;
    let key = STANDARD
        .decode(manifest.plugin.public_key.as_bytes())
        .or_else(|_| URL_SAFE_NO_PAD.decode(manifest.plugin.public_key.as_bytes()))
        .map_err(|_| ProviderError::PluginSignature)?;
    if key.len() != MAX_KEY {
        return Err(ProviderError::PluginSignature);
    }
    let fingerprint = fingerprint(&key);
    let signature = signature.trim();
    let trust = if signature.is_empty() {
        if !debug_unsigned {
            return Err(ProviderError::PluginSignature);
        }
        ProviderTrust::Unsigned
    } else {
        let signature = STANDARD
            .decode(signature.as_bytes())
            .or_else(|_| URL_SAFE_NO_PAD.decode(signature.as_bytes()))
            .map_err(|_| ProviderError::PluginSignature)?;
        if signature.len() != MAX_SIGNATURE {
            return Err(ProviderError::PluginSignature);
        }
        UnparsedPublicKey::new(&ED25519, key)
            .verify(raw, &signature)
            .map_err(|_| ProviderError::PluginSignature)?;
        ProviderTrust::Verified
    };
    Ok((manifest, fingerprint, trust))
}

/// Stable lowercase SHA-256 fingerprint for a signing key or permission hash.
pub fn fingerprint(key: &[u8]) -> String {
    hex(digest(&SHA256, key).as_ref())
}

fn validate_remote_url(value: &str, domains: &BTreeSet<&str>) -> Result<(), ProviderError> {
    let url = Url::parse(value).map_err(|_| ProviderError::PluginInvalid)?;
    if url.scheme() != "https"
        || !url.username().is_empty()
        || url.password().is_some()
        || url.fragment().is_some()
        || url.query().is_some()
        || !url.path().ends_with('/')
        || !host_allowed(url.host_str(), domains)
    {
        return Err(ProviderError::PluginInvalid);
    }
    Ok(())
}

fn validate_template(
    template: &hongguo_core::providers::plugin::HttpTemplate,
    domains: &BTreeSet<&str>,
) -> Result<(), ProviderError> {
    if template.url.len() > 8192
        || template
            .body
            .as_ref()
            .is_some_and(|body| body.len() > 64 * 1024)
        || template.headers.len() > 8
    {
        return Err(ProviderError::PluginInvalid);
    }
    let substituted = [
        "{query}",
        "{cursor}",
        "{series_id}",
        "{video_id}",
        "{provider_id}",
    ]
    .into_iter()
    .fold(template.url.clone(), |value, marker| {
        value.replace(marker, "x")
    });
    let url = Url::parse(&substituted).map_err(|_| ProviderError::PluginInvalid)?;
    if url.scheme() != "https"
        || !url.username().is_empty()
        || url.password().is_some()
        || url.host_str().is_none()
        || url.port_or_known_default().is_none()
        || url.fragment().is_some()
        || !host_allowed(url.host_str(), domains)
    {
        return Err(ProviderError::PluginInvalid);
    }
    validate_template_placeholders(&template.url, true)?;
    if let Some(body) = &template.body {
        validate_template_placeholders(body, false)?;
    }
    for (name, value) in &template.headers {
        if !matches!(
            name.to_ascii_lowercase().as_str(),
            "accept" | "content-type" | "user-agent"
        ) || value.len() > 2048
            || value.chars().any(char::is_control)
        {
            return Err(ProviderError::PluginInvalid);
        }
    }
    if template.method == hongguo_core::providers::plugin::HttpMethod::Post
        && template.body.is_none()
    {
        return Err(ProviderError::PluginInvalid);
    }
    Ok(())
}

fn validate_template_placeholders(template: &str, url: bool) -> Result<(), ProviderError> {
    let allowed = ["query", "cursor", "series_id", "video_id", "provider_id"];
    let chars: Vec<char> = template.chars().collect();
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
                if !allowed.contains(&name.as_str()) {
                    return Err(ProviderError::PluginInvalid);
                }
                index = end + 1;
                continue;
            }
            if url {
                return Err(ProviderError::PluginInvalid);
            }
        } else if current == '}' && url {
            return Err(ProviderError::PluginInvalid);
        }
        index += 1;
    }
    Ok(())
}

fn validate_playback_mapping(mapping: &DeclarativePlaybackMapping) -> Result<(), ProviderError> {
    let paths = [
        (mapping.items.as_str(), true),
        (mapping.series_id.as_str(), false),
        (mapping.video_id.as_str(), false),
        (mapping.url.as_str(), false),
    ];
    if paths.iter().any(|(path, allow_empty)| {
        path.len() > 256 || (!allow_empty && path.is_empty()) || path.chars().any(char::is_control)
    }) || [
        mapping.media_kind.as_deref(),
        mapping.quality.as_deref(),
        mapping.codec.as_deref(),
    ]
    .into_iter()
    .flatten()
    .any(|path| path.is_empty() || path.len() > 256 || path.chars().any(char::is_control))
    {
        return Err(ProviderError::PluginInvalid);
    }
    Ok(())
}

fn host_allowed(host: Option<&str>, domains: &BTreeSet<&str>) -> bool {
    host.is_some_and(|host| {
        domains.iter().any(|domain| {
            *domain == host
                || domain
                    .strip_prefix("*.")
                    .is_some_and(|suffix| host.ends_with(&format!(".{suffix}")))
        })
    })
}

fn valid_domain(value: &str) -> bool {
    let host = value.strip_prefix("*.").unwrap_or(value);
    !value.is_empty()
        && value.len() <= 253
        && host.split('.').count() >= 2
        && host.split('.').all(|label| {
            !label.is_empty()
                && label.len() <= 63
                && !label.starts_with('-')
                && !label.ends_with('-')
                && label
                    .bytes()
                    .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'-')
        })
}

fn hex(bytes: &[u8]) -> String {
    const DIGITS: &[u8; 16] = b"0123456789abcdef";
    let mut value = String::with_capacity(bytes.len() * 2);
    for byte in bytes {
        value.push(DIGITS[(byte >> 4) as usize] as char);
        value.push(DIGITS[(byte & 0x0f) as usize] as char);
    }
    value
}

#[cfg(test)]
mod tests {
    use super::*;
    use hongguo_core::providers::ProviderCapabilities;
    use hongguo_core::providers::plugin::{
        DeclarativeMapping, DeclarativeOperations, DeclarativeSearch, HttpMethod, HttpTemplate,
        PluginFormat, PluginIdentity, PluginPermissions, PluginProvider, PluginRoute,
    };
    use std::collections::BTreeMap;

    fn remote_manifest() -> PluginManifest {
        PluginManifest {
            manifest_version: 1,
            provider: PluginProvider {
                provider_id: "sample".into(),
                display_name: "Sample".into(),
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
                public_key: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=".into(),
                host_protocol_min: 1,
                host_protocol_max: 1,
            },
            permissions: PluginPermissions {
                network_domains: vec!["api.example.com".into()],
            },
            routes: vec![PluginRoute::Remote {
                route_id: "sample.remote".into(),
                priority: 0,
                base_url: "https://api.example.com/v1/".into(),
            }],
        }
    }

    fn declared_search(url: &str, with_detail: bool) -> PluginRoute {
        let mapping = DeclarativeMapping {
            format: PluginFormat::Json,
            items: "/data".into(),
            series_id: "id".into(),
            title: "title".into(),
            cover: None,
            intro: None,
            episode_count: None,
            content_type: None,
        };
        PluginRoute::Declarative {
            route_id: "sample.web".into(),
            priority: 0,
            operations: Box::new(DeclarativeOperations {
                search: Some(DeclarativeSearch {
                    request: HttpTemplate {
                        method: HttpMethod::Get,
                        url: url.into(),
                        headers: BTreeMap::new(),
                        body: None,
                    },
                    response: mapping.clone(),
                    has_more: None,
                    next_cursor: None,
                }),
                detail: with_detail.then(|| hongguo_core::providers::plugin::DeclarativeDetail {
                    request: HttpTemplate {
                        method: HttpMethod::Get,
                        url: "https://api.example.com/detail/{series_id}".into(),
                        headers: BTreeMap::new(),
                        body: None,
                    },
                    response: mapping,
                    episodes: Some(hongguo_core::providers::plugin::DeclarativeEpisode {
                        items: "/episodes".into(),
                        video_id: "id".into(),
                        title: None,
                        index: None,
                        locked: None,
                    }),
                }),
                playback: None,
            }),
        }
    }

    #[test]
    fn incompatible_host_protocol_is_reported_as_incompatible() {
        let mut manifest = remote_manifest();
        manifest.plugin.host_protocol_min = 2;
        manifest.plugin.host_protocol_max = 3;
        assert_eq!(
            manifest.validate(),
            Err(ProviderError::IncompatibleProtocol)
        );
    }

    #[test]
    fn declarative_templates_reject_unknown_placeholders_and_non_https_hosts() {
        for url in [
            "https://api.example.com/search?q={query}",
            "https://api.example.com/search?q={secret}",
            "http://api.example.com/search?q={query}",
            "https://evil.example.com/search?q={query}",
            "https://api.example.com/search?q={query}#fragment",
        ] {
            let mut manifest = remote_manifest();
            manifest.routes = vec![declared_search(url, true)];
            let expected = if url == "https://api.example.com/search?q={query}" {
                Ok(())
            } else {
                Err(ProviderError::PluginInvalid)
            };
            assert_eq!(manifest.validate(), expected, "{url}");
        }
    }

    #[test]
    fn post_json_body_template_accepts_literal_braces_and_placeholders() {
        let mut manifest = remote_manifest();
        let mapping = DeclarativeMapping {
            format: PluginFormat::Json,
            items: "/data".into(),
            series_id: "id".into(),
            title: "title".into(),
            cover: None,
            intro: None,
            episode_count: None,
            content_type: None,
        };
        let PluginRoute::Declarative { operations, .. } =
            &mut declared_search("https://api.example.com/search", true)
        else {
            unreachable!()
        };
        let request = &mut operations.search.as_mut().unwrap().request;
        request.method = HttpMethod::Post;
        request.url = "https://api.example.com/search".into();
        request.body = Some(r#"{"q":"{query}","cursor":"{cursor}"}"#.into());
        operations.detail.as_mut().unwrap().response = mapping;
        manifest.routes = vec![PluginRoute::Declarative {
            route_id: "sample.web".into(),
            priority: 0,
            operations: operations.clone(),
        }];
        manifest.validate().unwrap();

        let PluginRoute::Declarative { operations, .. } = &mut manifest.routes[0] else {
            unreachable!()
        };
        operations.search.as_mut().unwrap().request.body = Some(r#"{"q":"{secret}"}"#.into());
        assert_eq!(manifest.validate(), Err(ProviderError::PluginInvalid));
    }

    #[test]
    fn reserved_builtin_id_and_missing_capability_route_are_rejected() {
        let mut duplicate = remote_manifest();
        duplicate.provider.provider_id = "hongguo".into();
        duplicate.routes[0] = PluginRoute::Remote {
            route_id: "hongguo.remote".into(),
            priority: 0,
            base_url: "https://api.example.com/v1/".into(),
        };
        assert_eq!(duplicate.validate(), Err(ProviderError::PluginInvalid));

        let mut missing = remote_manifest();
        missing.routes = vec![declared_search(
            "https://api.example.com/search?q={query}",
            false,
        )];
        missing.provider.capabilities.detail = true;
        assert_eq!(missing.validate(), Err(ProviderError::PluginInvalid));
    }
}
