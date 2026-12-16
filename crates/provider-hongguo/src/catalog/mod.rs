//! Built-in hongguo catalog transport, parsers and route adapters.

mod actor_works;
pub(crate) mod calendar;
mod category;
mod client;
mod directory;
mod discovery;
mod feed;
mod parse;
pub(crate) mod rankings;
pub(crate) mod search;
pub(crate) mod seasons;
mod series_detail;
mod suggestions;

pub use hongguo_core::catalog::*;
pub use hongguo_provider_runtime::catalog::*;

pub use client::CatalogClient;
pub(crate) use parse::{cover_fallback, normalize as card_summary, public_cover, series_status};
pub use parse::{parse_app_search, parse_detail, parse_search};
pub use search::{search_page, validate_detail, validate_search};
pub use {
    actor_works::parse_actor_works,
    calendar::{parse_calendar, parse_new_series},
    category::parse_category,
    discovery::parse_discovery,
    feed::parse_feed,
    rankings::parse_rankings,
    series_detail::parse_series_detail,
    suggestions::parse_suggestions,
};

pub(crate) use calendar::{calendar_params, new_series_params};
pub(crate) use category::payload as category_payload;
pub(crate) use feed::request as feed_request;
pub(crate) use rankings::params as rank_params;
pub(crate) use seasons::params as series_params;

pub(super) fn valid_id(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 32
        && value.bytes().all(|b| b.is_ascii_digit())
        && value.bytes().any(|b| b != b'0')
}

pub(crate) use search::{SearchRoute, route as search_route};
