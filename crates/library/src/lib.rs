//! Owner-scoped history, favorites, search history and durable write receipts.

mod contract;
mod error;
mod favorites;
mod guest_import;
mod migration;
mod operations;
mod search;
mod store;
mod sync;

pub use contract::is_history;
pub use error::LibraryError;
pub use hongguo_core::account;
pub use hongguo_core::catalog;
pub use hongguo_core::library::{
    Entry, FavoriteEntry, HistoryChange, HistoryKind, Library, LibraryChange, LibraryKind,
    LibraryOperation, LibraryOperationIdentity, LibraryOperationOutcome, LibraryWriteSession,
    LibraryWriteSessionRequest, Progress, SearchHistory, SearchHistoryChange,
};
pub use hongguo_core::providers;
pub use search::{SearchHistoryError, normalize_keyword};
pub use store::LibraryStore;
pub use sync::{
    PendingChange, PendingSync, RemoteFavorite, RemoteHistory, RemoteLibrary, SyncMetadata,
};

pub(crate) use contract::{
    compact_drama, progress_into_entry, valid_id, valid_series_id, valid_time, validate_drama,
    validate_progress,
};

/// Provider namespace used by records written before Provider identity was stored.
pub(crate) const LEGACY_PROVIDER_ID: &str = "hongguo";

/// Providers whose records belong to the current account cloud protocol.
const SYNCED_PROVIDER_ID: &str = LEGACY_PROVIDER_ID;

/// Whether the current account cloud protocol can synchronize this provider.
pub fn synced_provider(provider_id: &str) -> bool {
    provider_id == SYNCED_PROVIDER_ID
}
