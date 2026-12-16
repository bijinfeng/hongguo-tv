//! Provider-neutral catalog runtime: validated inputs, failures and the adapter SPI.

mod backend;
mod error;
mod params;
mod query;

pub use backend::{CatalogBackend, ProviderSearchPage};
pub use error::CatalogError;
pub use params::{
    ProviderCalendarParams, ProviderCategoryParams, ProviderFeedParams, ProviderNewSeriesParams,
    ProviderRankParams, ProviderSeriesParams,
};
pub use query::{
    ActorQuery, CalendarQuery, CategoryQuery, FeedQuery, NewSeriesQuery, RankQuery, SearchQuery,
    SeriesQuery, SuggestionQuery,
};

pub use crate::providers::{valid_native_id, valid_provider_id};
