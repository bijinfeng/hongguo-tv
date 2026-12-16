//! Hongguo-specific search routes, continuation cursor and detail identity policy.
use super::CatalogError;
use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use serde::{Deserialize, Serialize};

/// Search families understood by the hongguo adapter.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum SearchSource {
    /// Registered anonymous App search.
    App,
    /// Legacy website search, retained for explicit diagnostics.
    Web,
}

/// Parsed route policy for one generic protocol search input.
#[derive(Debug, Clone)]
pub(crate) enum SearchRoute {
    /// App search with an optional opaque continuation.
    App {
        /// Offset represented by the cursor, or zero for the first page.
        offset: u32,
        /// Decoded continuation carrying the upstream search context.
        cursor: Option<AppSearchCursor>,
    },
    /// Website search with one-based pagination.
    Web {
        /// One-based website page.
        page: u32,
    },
}

impl SearchRoute {
    /// Current App offset, or zero for a website request.
    pub(crate) fn app_offset(&self) -> u32 {
        match self {
            Self::App { offset, .. } => *offset,
            Self::Web { .. } => 0,
        }
    }

    /// Decoded App continuation, if any.
    pub(crate) fn app_cursor(&self) -> Option<&AppSearchCursor> {
        match self {
            Self::App { cursor, .. } => cursor.as_ref(),
            Self::Web { .. } => None,
        }
    }
}

/// Hongguo App continuation. It is never exposed outside the provider boundary.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub(crate) struct AppSearchCursor {
    v: u8,
    term: String,
    pub(crate) search_id: String,
    pub(crate) passback: String,
    pub(crate) next_offset: u32,
}

impl AppSearchCursor {
    const VERSION: u8 = 1;

    pub(crate) fn new(
        term: &str,
        search_id: &str,
        passback: &str,
        next_offset: u32,
    ) -> Result<Self, CatalogError> {
        if !valid_cursor_part(search_id) || !valid_cursor_part(passback) {
            return Err(CatalogError::InvalidData);
        }
        if next_offset == 0 || next_offset > 100_000 {
            return Err(CatalogError::InvalidData);
        }
        Ok(Self {
            v: Self::VERSION,
            term: term.into(),
            search_id: search_id.into(),
            passback: passback.into(),
            next_offset,
        })
    }

    pub(crate) fn encode(&self) -> Result<String, CatalogError> {
        let body = serde_json::to_vec(self).map_err(|_| CatalogError::InvalidData)?;
        if body.len() > 2_048 {
            return Err(CatalogError::InvalidData);
        }
        Ok(URL_SAFE_NO_PAD.encode(body))
    }

    fn decode(value: &str) -> Result<Self, CatalogError> {
        if value.is_empty() || value.len() > 4_096 {
            return Err(CatalogError::InvalidInput);
        }
        let body = URL_SAFE_NO_PAD
            .decode(value)
            .map_err(|_| CatalogError::InvalidInput)?;
        let cursor: Self = serde_json::from_slice(&body).map_err(|_| CatalogError::InvalidInput)?;
        if cursor.v != Self::VERSION
            || !valid_cursor_part(&cursor.search_id)
            || !valid_cursor_part(&cursor.passback)
            || cursor.next_offset == 0
            || cursor.next_offset > 100_000
        {
            return Err(CatalogError::InvalidInput);
        }
        Ok(cursor)
    }
}

fn valid_cursor_part(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 128
        && value.bytes().all(|byte| (0x21..=0x7e).contains(&byte))
}

/// Convert a generic search contract into hongguo's fixed source and pagination policy.
pub(crate) fn route(
    query: &hongguo_provider_runtime::catalog::SearchQuery,
) -> Result<SearchRoute, CatalogError> {
    let source = match query.source() {
        None | Some("app") => SearchSource::App,
        Some("web") => SearchSource::Web,
        Some(_) => return Err(CatalogError::UnsupportedSource),
    };
    match source {
        SearchSource::App => {
            if query.offset() != 0 {
                return Err(CatalogError::InvalidInput);
            }
            let cursor = query.cursor().map(AppSearchCursor::decode).transpose()?;
            if cursor
                .as_ref()
                .is_some_and(|value| value.term != query.term())
            {
                return Err(CatalogError::InvalidInput);
            }
            Ok(SearchRoute::App {
                offset: cursor.as_ref().map(|value| value.next_offset).unwrap_or(0),
                cursor,
            })
        }
        SearchSource::Web => {
            if query.cursor().is_some() {
                return Err(CatalogError::InvalidInput);
            }
            Ok(SearchRoute::Web {
                page: query.offset() + 1,
            })
        }
    }
}

/// Validate the hongguo route, cursor and pagination policy for a generic search input.
pub fn validate_search(
    query: &hongguo_provider_runtime::catalog::SearchQuery,
) -> Result<(), CatalogError> {
    route(query).map(|_| ())
}

/// Return the one-based website page represented by a validated search input.
///
/// App searches return zero because their cursor carries the provider offset.
pub fn search_page(
    query: &hongguo_provider_runtime::catalog::SearchQuery,
) -> Result<u32, CatalogError> {
    Ok(match route(query)? {
        SearchRoute::App { .. } => 0,
        SearchRoute::Web { page } => page,
    })
}

/// Validate hongguo series identity and reject its creator-album family.
pub fn validate_detail(series_id: &str, content_type: Option<&str>) -> Result<(), CatalogError> {
    if !super::valid_id(series_id) {
        return Err(CatalogError::InvalidInput);
    }
    if content_type == Some("1003") {
        return Err(CatalogError::UnsupportedContent);
    }
    Ok(())
}
