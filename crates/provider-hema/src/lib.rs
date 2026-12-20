//! Built-in Hema Provider package.
//!
//! The package owns its descriptor, bounded anonymous catalog reads and host-wrapped MP4
//! playback resolution. Only free chapters are playable; charged chapters return an explicit
//! access denial and are never bypassed.

mod client;

pub use client::HemaClient;

use client::MEDIA_DOMAINS;
use futures_util::stream;
use hongguo_core::catalog::SeriesDetail;
use hongguo_core::playback::MediaKind;
use hongguo_provider_runtime::catalog::{CatalogBackend, CatalogError, ProviderSearchPage};
use hongguo_provider_runtime::playback::{
    MediaNetworkPolicy, MediaRepresentation, PlaybackBackend, PlaybackCandidate,
    PlaybackCandidateStream, PlaybackError, PlaybackRequest,
};
use hongguo_provider_runtime::providers::{
    PROVIDER_PROTOCOL_VERSION, ProviderCapabilities, ProviderDescriptor, ProviderError,
    ProviderRouteKind, ProviderTrust, RouteDescriptor,
};
use hongguo_provider_runtime::registration::ProviderRegistration;
use std::{future::Future, pin::Pin, sync::Arc};

type BoxFuture<'a, T> = Pin<Box<dyn Future<Output = T> + Send + 'a>>;

/// Stable Provider namespace implemented by this built-in package.
pub const PROVIDER_ID: &str = "hema";
/// Route used for Hema's public website and search endpoint.
pub const ROUTE_ID: &str = "hema.web";

/// Public descriptor for the built-in Hema Provider.
pub fn descriptor() -> ProviderDescriptor {
    ProviderDescriptor {
        provider_id: PROVIDER_ID.into(),
        display_name: "河马".into(),
        protocol_version: PROVIDER_PROTOCOL_VERSION,
        enabled: true,
        trust: ProviderTrust::Builtin,
        publisher: "Hongguo TV".into(),
        version: env!("CARGO_PKG_VERSION").into(),
        capabilities: ProviderCapabilities {
            detail: true,
            episodes: true,
            playback_resolve: true,
            search: true,
            browse: false,
            suggestions: false,
            seasons: false,
            rankings: false,
            calendar: false,
            account: false,
            share_resolve: false,
        },
        routes: vec![RouteDescriptor {
            route_id: ROUTE_ID.into(),
            kind: ProviderRouteKind::Web,
            priority: 0,
            enabled: true,
        }],
    }
}

/// Assemble the built-in Hema package with the production site origin.
pub fn registration() -> Result<ProviderRegistration, ProviderError> {
    let client = HemaClient::new().map_err(|_| ProviderError::Configuration)?;
    Ok(registration_with_client(client))
}

/// Assemble a package around an explicitly initialized client (used by loopback fixtures).
pub fn registration_with_client(client: HemaClient) -> ProviderRegistration {
    let backend = HemaBackend::new(client);
    ProviderRegistration::new(
        descriptor(),
        Arc::new(backend.clone()) as Arc<dyn CatalogBackend>,
    )
    .with_playback(Arc::new(backend))
}

/// Catalog and playback adapter over one bounded Hema client.
#[derive(Clone)]
pub struct HemaBackend {
    client: HemaClient,
}

impl HemaBackend {
    /// Wrap an initialized client.
    pub fn new(client: HemaClient) -> Self {
        Self { client }
    }
}

impl CatalogBackend for HemaBackend {
    fn valid_series_id(&self, value: &str) -> bool {
        client::parse_series_id(value).is_some()
    }

    fn normalize_actor_id(&self, _value: &str) -> Option<String> {
        None
    }

    fn search<'a>(
        &'a self,
        term: &'a str,
        cursor: Option<&'a str>,
    ) -> BoxFuture<'a, Result<ProviderSearchPage, CatalogError>> {
        Box::pin(async move { self.client.search_page(term, cursor).await })
    }

    fn detail<'a>(
        &'a self,
        series_id: &'a str,
        content_type: Option<&'a str>,
    ) -> BoxFuture<'a, Result<SeriesDetail, CatalogError>> {
        Box::pin(async move {
            if !content_type_supported(content_type) {
                return Err(CatalogError::UnsupportedContent);
            }
            self.client
                .detail(series_id)
                .await
                .map(|detail| detail.series)
                .map_err(client::DetailError::into_catalog)
        })
    }
}

impl PlaybackBackend for HemaBackend {
    fn resolve<'a>(&'a self, request: &'a PlaybackRequest) -> PlaybackCandidateStream<'a> {
        let client = self.client.clone();
        let request = request.clone();
        Box::pin(stream::once(async move {
            resolve_playback(&client, &request).await
        }))
    }

    fn media_policy(&self) -> MediaNetworkPolicy {
        MediaNetworkPolicy::allowlisted(MEDIA_DOMAINS, self.client.is_loopback())
    }
}

async fn resolve_playback(
    client: &HemaClient,
    request: &PlaybackRequest,
) -> Result<PlaybackCandidate, PlaybackError> {
    if request.provider_id() != PROVIDER_ID {
        return Err(PlaybackError::UnsupportedProvider);
    }
    if !content_type_supported(Some(request.content_type())) {
        return Err(PlaybackError::UnsupportedContent);
    }
    if client::parse_series_id(request.series_id()).is_none() {
        return Err(PlaybackError::InvalidInput);
    }
    if client::parse_episode_id(request.series_id(), request.vid()).is_none() {
        return Err(PlaybackError::IdentityMismatch);
    }
    let detail = client
        .detail(request.series_id())
        .await
        .map_err(client::DetailError::into_playback)?;
    let episode = detail
        .series
        .drama
        .episodes
        .as_ref()
        .and_then(|episodes| {
            episodes
                .iter()
                .find(|episode| episode.video_id == request.vid())
        })
        .ok_or(PlaybackError::IdentityMismatch)?;
    if episode.locked {
        return Err(PlaybackError::AccessDenied);
    }
    let media = detail
        .media
        .get(request.vid())
        .ok_or(PlaybackError::InvalidModel)?;
    let quality = if media.height == 0 {
        String::new()
    } else {
        format!("{}P", media.height)
    };
    if !request.quality().is_empty() && request.quality() != quality {
        return Err(PlaybackError::QualityUnavailable);
    }
    let qualities = if quality.is_empty() {
        Vec::new()
    } else {
        vec![quality]
    };
    Ok(PlaybackCandidate::new(
        PROVIDER_ID.into(),
        request.series_id().into(),
        request.vid().into(),
        ROUTE_ID.into(),
        MediaKind::Mp4,
        MediaRepresentation::new(media.url.clone(), None, String::new(), media.height),
        qualities,
    ))
}

fn content_type_supported(value: Option<&str>) -> bool {
    matches!(value.map(str::trim), None | Some("") | Some("1004"))
}
