//! Durable write-session and operation-receipt contracts.

use super::Library;
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

/// Open a local owner-scoped write session; this is not an authentication session.
#[derive(Debug, Clone, Default, Deserialize, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct LibraryWriteSessionRequest {
    /// Must match the opened owner; absent or empty only for guests.
    #[serde(default)]
    pub owner_id: Option<String>,
}

/// Issued only after the previous session is sealed and its registered work has terminated.
#[derive(Debug, Clone, Deserialize, Serialize, ToSchema)]
pub struct LibraryWriteSession {
    /// Opaque 32-character lowercase hexadecimal token, local to this store lifetime.
    pub session_id: String,
}

/// Both query parameters are required; operation IDs start at 1 and are consecutive.
#[derive(Debug, Clone, Deserialize, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct LibraryOperationIdentity {
    /// The server-issued local write session.
    pub session_id: String,
    /// Canonical decimal integer, 1–9007199254740991, represented without number coercion.
    pub operation_id: String,
}

/// A registered operation's terminal outcome, independent of its original response delivery.
#[derive(Debug, Clone, PartialEq, Deserialize, Serialize, ToSchema)]
#[serde(tag = "status", rename_all = "lowercase")]
pub enum LibraryOperationOutcome {
    /// The durable transaction committed before this receipt was produced.
    Committed {
        /// Snapshot returned by that exact transaction, not a later GET.
        library: Library,
    },
    /// Execution ended with a sanitized failure; retry must use a new operation ID.
    Failed {
        /// Stable core failure category.
        code: String,
        /// Sanitized recovery message.
        error: String,
    },
}

/// Only a receipt matching the captured identity proves original execution has terminated.
#[derive(Debug, Clone, Deserialize, Serialize, ToSchema)]
pub struct LibraryOperation {
    /// Captured server-issued session identity.
    pub session_id: String,
    /// Captured exact operation identity.
    pub operation_id: String,
    /// Registered terminal result; transport errors are never converted to this value.
    pub outcome: LibraryOperationOutcome,
}
