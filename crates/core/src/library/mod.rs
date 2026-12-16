//! Owner-scoped history, favorites and durable write contracts.
//!
//! SQLite, migrations, validation and write queues live in the library implementation crate.

mod operations;
mod search;

pub use operations::{
    LibraryOperation, LibraryOperationIdentity, LibraryOperationOutcome, LibraryWriteSession,
    LibraryWriteSessionRequest,
};
pub use search::{SearchHistory, SearchHistoryChange};

use crate::catalog::Drama;
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

/// Compact saved progress, compatible with shared history clients.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, ToSchema)]
pub struct Entry {
    /// Summary without episode arrays.
    pub drama: Drama,
    /// One-based episode number.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub episode: Option<u32>,
    /// Exact current video ID.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub video_id: Option<String>,
    /// Playback position in seconds.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub position: Option<f64>,
    /// Duration in seconds.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub duration: Option<f64>,
    /// Whether this episode finished.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub completed: Option<bool>,
    /// Server-assigned committed viewing time in milliseconds.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub last_played_at: Option<i64>,
}

/// Favorite membership without invented viewing progress.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct FavoriteEntry {
    /// Compact summary without episode arrays.
    pub drama: Drama,
    /// Original favorite time in Unix milliseconds.
    pub favorite_at: i64,
}

/// Snapshot of the owner fixed when the local library was opened.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, ToSchema)]
pub struct Library {
    /// Most recently viewed first.
    pub entries: Vec<Entry>,
    /// Independent favorite membership, empty when none is stored.
    #[serde(default)]
    #[schema(required = true)]
    pub favorites: Vec<FavoriteEntry>,
    /// Empty for guests; optional for compatibility with existing clients.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub owner_id: Option<String>,
}

/// An explicit playback checkpoint. Media resolution alone never writes it.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct Progress {
    /// Expected library owner; absent or empty for guests.
    #[serde(default)]
    pub owner_id: Option<String>,
    /// Drama identity and display summary.
    pub drama: Drama,
    /// One-based episode, 1–10000.
    pub episode: u32,
    /// Exact bounded native video identity.
    pub video_id: String,
    /// Finite seconds, 0–86400.
    #[serde(deserialize_with = "seconds")]
    pub position: f64,
    /// Finite seconds, 0–86400.
    #[serde(deserialize_with = "seconds")]
    pub duration: f64,
    /// Defaults to unfinished.
    #[serde(default)]
    pub completed: bool,
}

fn seconds<'de, D: serde::Deserializer<'de>>(de: D) -> Result<f64, D::Error> {
    serde_json::Number::deserialize(de)?
        .as_f64()
        .filter(|value| value.is_finite())
        .ok_or_else(|| serde::de::Error::custom("invalid seconds"))
}

/// Independent local library categories.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "lowercase")]
pub enum LibraryKind {
    /// Watch history belonging to the opened library owner.
    History,
    /// Favorites, independent of viewing progress.
    Favorites,
}

/// Compatibility name for the same library category contract.
pub type HistoryKind = LibraryKind;

/// Strict mutations shared by registered writes; unknown fields are rejected.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(tag = "action", rename_all = "lowercase", deny_unknown_fields)]
pub enum LibraryChange {
    /// Save a playback checkpoint.
    Progress(Box<Progress>),
    /// Remove one history item; repeating it is harmless.
    Remove {
        /// Expected owner, empty for guests.
        #[serde(default)]
        owner_id: Option<String>,
        /// Category whose one item is removed.
        kind: LibraryKind,
        /// Provider namespace; empty asks the host to resolve its legacy default.
        #[serde(default)]
        provider_id: String,
        /// Exact series ID.
        series_id: String,
    },
    /// Hide one category on this device without bulk remote deletion.
    Clear {
        /// Expected owner, empty for guests.
        #[serde(default)]
        owner_id: Option<String>,
        /// Category to clear locally.
        kind: LibraryKind,
        /// Provider namespace; empty asks the host to resolve its legacy default.
        #[serde(default)]
        provider_id: String,
    },
    /// Set exact favorite membership; does not create history.
    Favorite {
        /// Expected owner, absent or empty only for guests.
        #[serde(default)]
        owner_id: Option<String>,
        /// Summary for this exact series.
        drama: Drama,
        /// Desired membership; never an implicit toggle.
        value: bool,
    },
}

/// Compatibility name, not a second mutation model.
pub type HistoryChange = LibraryChange;
