//! Provider SPI used by the host registry.

use super::{
    CalendarQuery, CatalogError, CategoryQuery, FeedQuery, NewSeriesQuery, RankQuery, SearchQuery,
};
use hongguo_core::catalog::{
    ActorWorksResult, CalendarResult, CategoryResult, Drama, FeedResult, NewSeriesResult,
    NextSeasonResult, RankResult, SearchDiscovery, SearchResult, SearchSuggestions, SeriesDetail,
    SeriesSeasonsResult,
};
use std::{future::Future, pin::Pin};

type BoxFuture<'a, T> = Pin<Box<dyn Future<Output = T> + Send + 'a>>;

/// Provider-private search continuation. It is never exposed directly to clients.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ProviderSearchPage {
    /// Ordered Provider-local items.
    pub items: Vec<Drama>,
    /// Whether the Provider has another page.
    pub has_more: bool,
    /// Diagnostic route ID such as `vendor.app`.
    pub route_id: String,
    /// Provider-private continuation for the next page.
    pub next_cursor: Option<String>,
}

/// Operations implemented by a Provider adapter. Unsupported capabilities use honest failures.
pub trait CatalogBackend: Send + Sync {
    /// Read one Provider-private search page; the cursor is never a public offset.
    fn search<'a>(
        &'a self,
        term: &'a str,
        cursor: Option<&'a str>,
    ) -> BoxFuture<'a, Result<ProviderSearchPage, CatalogError>> {
        let _ = (term, cursor);
        Box::pin(async { Err(CatalogError::UnsupportedSource) })
    }

    /// Read one series detail and its ordered episodes.
    fn detail<'a>(
        &'a self,
        series_id: &'a str,
        content_type: Option<&'a str>,
    ) -> BoxFuture<'a, Result<SeriesDetail, CatalogError>> {
        let _ = (series_id, content_type);
        Box::pin(async { Err(CatalogError::UnsupportedSource) })
    }

    /// Read typed suggestions for the current term.
    fn suggestions<'a>(
        &'a self,
        term: &'a str,
    ) -> BoxFuture<'a, Result<SearchSuggestions, CatalogError>> {
        let _ = term;
        Box::pin(async { Err(CatalogError::UnsupportedSource) })
    }

    /// Read one actor and the works visible on the same Provider.
    fn actor_works<'a>(
        &'a self,
        actor_id: &'a str,
    ) -> BoxFuture<'a, Result<ActorWorksResult, CatalogError>> {
        let _ = actor_id;
        Box::pin(async { Err(CatalogError::UnsupportedSource) })
    }

    /// Read the Provider-owned season selector.
    fn series_seasons<'a>(
        &'a self,
        series_id: &'a str,
    ) -> BoxFuture<'a, Result<SeriesSeasonsResult, CatalogError>> {
        let _ = series_id;
        Box::pin(async { Err(CatalogError::UnsupportedSource) })
    }

    /// Confirm the nearest successor season inside the same Provider.
    fn next_season<'a>(
        &'a self,
        series_id: &'a str,
    ) -> BoxFuture<'a, Result<NextSeasonResult, CatalogError>> {
        let _ = series_id;
        Box::pin(async { Err(CatalogError::UnsupportedSource) })
    }

    /// Read one category page.
    fn category<'a>(
        &'a self,
        query: &'a CategoryQuery,
    ) -> BoxFuture<'a, Result<CategoryResult, CatalogError>> {
        let _ = query;
        Box::pin(async { Err(CatalogError::UnsupportedSource) })
    }

    /// Read one ranking page.
    fn rankings<'a>(
        &'a self,
        query: &'a RankQuery,
    ) -> BoxFuture<'a, Result<RankResult, CatalogError>> {
        let _ = query;
        Box::pin(async { Err(CatalogError::UnsupportedSource) })
    }

    /// Read the release calendar.
    fn calendar<'a>(
        &'a self,
        query: &'a CalendarQuery,
    ) -> BoxFuture<'a, Result<CalendarResult, CatalogError>> {
        let _ = query;
        Box::pin(async { Err(CatalogError::UnsupportedSource) })
    }

    /// Read the recommendation feed.
    fn feed<'a>(&'a self, query: &'a FeedQuery) -> BoxFuture<'a, Result<FeedResult, CatalogError>> {
        let _ = query;
        Box::pin(async { Err(CatalogError::UnsupportedSource) })
    }

    /// Read the new-series list.
    fn new_series<'a>(
        &'a self,
        query: &'a NewSeriesQuery,
    ) -> BoxFuture<'a, Result<NewSeriesResult, CatalogError>> {
        let _ = query;
        Box::pin(async { Err(CatalogError::UnsupportedSource) })
    }

    /// Read the anonymous home discovery snapshot.
    fn discovery(&self) -> BoxFuture<'_, Result<SearchDiscovery, CatalogError>> {
        Box::pin(async { Err(CatalogError::UnsupportedSource) })
    }

    /// Read a legacy single-Provider page while retaining its old cursor fields.
    fn legacy_search<'a>(
        &'a self,
        query: &'a SearchQuery,
    ) -> BoxFuture<'a, Result<SearchResult, CatalogError>> {
        let _ = query;
        Box::pin(async { Err(CatalogError::UnsupportedSource) })
    }
}
