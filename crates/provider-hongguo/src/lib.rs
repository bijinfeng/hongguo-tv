//! Built-in hongguo Provider implementation.

pub mod account;
pub mod catalog;
pub mod playback;

pub use account::AccountService;
pub use catalog::CatalogClient;
pub use hongguo_library as library;
pub use hongguo_media as media;
pub use hongguo_network as http;
pub use hongguo_provider_runtime::providers;
pub use hongguo_watch_statistics as watch_statistics;
pub use playback::{HongguoPlaybackBackend, PlaybackClient, PlaybackService};

use crate::catalog::{
    ActorQuery, ActorWorksResult, CalendarQuery, CalendarResult, CatalogError, CategoryQuery,
    CategoryResult, FeedQuery, FeedResult, NewSeriesQuery, NewSeriesResult, NextSeasonResult,
    RankQuery, RankResult, SearchDiscovery, SearchQuery, SearchResult, SearchSuggestions,
    SeriesDetail, SeriesQuery, SeriesSeasonsResult, SuggestionQuery,
};
use crate::catalog::{CatalogBackend, ProviderSearchPage};
use crate::providers::{
    PROVIDER_PROTOCOL_VERSION, ProviderCapabilities, ProviderDescriptor, ProviderError,
    ProviderRouteKind, ProviderTrust, RouteDescriptor,
};
use hongguo_provider_runtime::registration::ProviderRegistration;
use std::{future::Future, pin::Pin, sync::Arc};

type BoxFuture<'a, T> = Pin<Box<dyn Future<Output = T> + Send + 'a>>;

/// Stable Provider namespace implemented by this built-in package.
pub const PROVIDER_ID: &str = "hongguo";

/// Assemble this package's descriptor, catalog, playback and legacy compatibility policy.
pub fn registration(catalog: CatalogClient) -> Result<ProviderRegistration, ProviderError> {
    let playback = PlaybackClient::new().map_err(|_| ProviderError::Configuration)?;
    Ok(ProviderRegistration::new(
        descriptor(),
        Arc::new(HongguoBackend::new(catalog)) as Arc<dyn CatalogBackend>,
    )
    .with_playback(Arc::new(HongguoPlaybackBackend::new(playback)))
    .with_default_provider())
}

/// Public descriptor for the built-in hongguo Provider.
pub fn descriptor() -> ProviderDescriptor {
    ProviderDescriptor {
        provider_id: PROVIDER_ID.into(),
        display_name: "红果".into(),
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
            browse: true,
            suggestions: true,
            seasons: true,
            rankings: true,
            calendar: true,
            account: true,
            share_resolve: false,
        },
        routes: vec![
            RouteDescriptor {
                route_id: "hongguo.app".into(),
                kind: ProviderRouteKind::App,
                priority: 0,
                enabled: true,
            },
            RouteDescriptor {
                route_id: "hongguo.web".into(),
                kind: ProviderRouteKind::Web,
                priority: 10,
                enabled: true,
            },
        ],
    }
}

/// Existing hongguo parsers wrapped behind one Provider adapter.
#[derive(Clone)]
pub struct HongguoBackend {
    client: CatalogClient,
}

impl HongguoBackend {
    /// Wrap an initialized bounded catalog client.
    pub fn new(client: CatalogClient) -> Self {
        Self { client }
    }
}

impl CatalogBackend for HongguoBackend {
    fn supports_legacy_search(&self) -> bool {
        true
    }

    fn valid_series_id(&self, value: &str) -> bool {
        crate::catalog::valid_id(value)
    }

    fn normalize_actor_id(&self, value: &str) -> Option<String> {
        let value = value.trim();
        crate::catalog::valid_id(value).then(|| value.to_owned())
    }

    fn search<'a>(
        &'a self,
        term: &'a str,
        cursor: Option<&'a str>,
    ) -> BoxFuture<'a, Result<ProviderSearchPage, CatalogError>> {
        Box::pin(async move {
            let query = SearchQuery::with_cursor(term, 0, Some("app"), cursor)?;
            let page = self.client.search(&query).await?;
            Ok(ProviderSearchPage {
                items: page.items,
                has_more: page.has_more,
                route_id: format!("{PROVIDER_ID}.app"),
                next_cursor: page.cursor,
            })
        })
    }

    fn detail<'a>(
        &'a self,
        series_id: &'a str,
        content_type: Option<&'a str>,
    ) -> BoxFuture<'a, Result<SeriesDetail, CatalogError>> {
        Box::pin(async move { self.client.series_detail(series_id, content_type).await })
    }

    fn suggestions<'a>(
        &'a self,
        term: &'a str,
    ) -> BoxFuture<'a, Result<SearchSuggestions, CatalogError>> {
        Box::pin(async move { self.client.suggestions(&SuggestionQuery::new(term)?).await })
    }

    fn actor_works<'a>(
        &'a self,
        actor_id: &'a str,
    ) -> BoxFuture<'a, Result<ActorWorksResult, CatalogError>> {
        Box::pin(async move { self.client.actor_works(&ActorQuery::new(actor_id)?).await })
    }

    fn series_seasons<'a>(
        &'a self,
        series_id: &'a str,
    ) -> BoxFuture<'a, Result<SeriesSeasonsResult, CatalogError>> {
        Box::pin(async move {
            self.client
                .series_seasons(&SeriesQuery::new(series_id)?)
                .await
        })
    }

    fn next_season<'a>(
        &'a self,
        series_id: &'a str,
    ) -> BoxFuture<'a, Result<NextSeasonResult, CatalogError>> {
        Box::pin(async move { self.client.next_season(&SeriesQuery::new(series_id)?).await })
    }

    fn category<'a>(
        &'a self,
        query: &'a CategoryQuery,
    ) -> BoxFuture<'a, Result<CategoryResult, CatalogError>> {
        Box::pin(async move { self.client.category(query).await })
    }

    fn rankings<'a>(
        &'a self,
        query: &'a RankQuery,
    ) -> BoxFuture<'a, Result<RankResult, CatalogError>> {
        Box::pin(async move { self.client.rankings(query).await })
    }

    fn calendar<'a>(
        &'a self,
        query: &'a CalendarQuery,
    ) -> BoxFuture<'a, Result<CalendarResult, CatalogError>> {
        Box::pin(async move { self.client.calendar(query).await })
    }

    fn feed<'a>(&'a self, query: &'a FeedQuery) -> BoxFuture<'a, Result<FeedResult, CatalogError>> {
        Box::pin(async move { self.client.feed(query).await })
    }

    fn new_series<'a>(
        &'a self,
        query: &'a NewSeriesQuery,
    ) -> BoxFuture<'a, Result<NewSeriesResult, CatalogError>> {
        Box::pin(async move { self.client.new_series(query).await })
    }

    fn discovery(&self) -> BoxFuture<'_, Result<SearchDiscovery, CatalogError>> {
        Box::pin(async move { self.client.search_discovery().await })
    }

    fn legacy_search<'a>(
        &'a self,
        query: &'a SearchQuery,
    ) -> BoxFuture<'a, Result<SearchResult, CatalogError>> {
        Box::pin(async move { self.client.search(query).await })
    }
}
