//! Device-local search-history contracts.

use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

/// Committed recent keywords, newest first and at most ten.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
pub struct SearchHistory {
    /// Normalized, unique submitted keywords.
    pub items: Vec<String>,
}

/// Explicit device-local keyword mutation.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(tag = "action", rename_all = "snake_case", deny_unknown_fields)]
pub enum SearchHistoryChange {
    /// Save a submitted keyword, moving an existing keyword to the front.
    Add {
        /// Nonempty keyword within the website and UTF-16 limits.
        query: String,
    },
    /// Remove keywords without changing viewing history.
    Clear {},
}
