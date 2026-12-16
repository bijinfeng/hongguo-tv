//! Account wire contracts.
//!
//! Passport clients, credential persistence, login attempts and online synchronization live in
//! concrete provider implementation crates. Credentials never cross these DTOs.
mod follow;
mod notifications;
mod reservation;

pub use follow::{
    FollowItem, FollowMutationRequest, FollowMutationResult, FollowQuery, FollowSnapshot,
};
pub use notifications::{
    NotificationItem, NotificationKind, NotificationMarkReadRequest, NotificationQuery,
    NotificationSnapshot,
};
pub use reservation::{
    ReservationItem, ReservationMutationRequest, ReservationMutationResult, ReservationQuery,
    ReservationSnapshot, ReservationTarget,
};

use crate::library::Library;
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

/// Public account identity; no session credentials or upstream response objects.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct AccountProfile {
    /// Verified nonzero decimal identity, kept as a string.
    pub uid: String,
    /// Display name, bounded by the core. It comes from the reading API's own account record,
    /// which is the name the account goes by; Passport's placeholder name is only the fallback
    /// for an account whose profile could not be read.
    pub name: String,
    /// Approved public HTTPS avatar, absent while Passport supplies none the core accepts. A
    /// session stored before the field existed decodes with it absent, not invalid.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub avatar: Option<String>,
}

/// Input method for the current attempt.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum LoginMethod {
    /// Official website QR login.
    Qr,
    /// Passport phone and SMS login.
    Phone,
}

/// A bounded user-visible attempt phase, independent of upstream status spelling.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum LoginState {
    /// Waiting for a QR scan or an existing code.
    Pending,
    /// Scanned; the phone must confirm.
    Scanned,
    /// Completing confirmed login.
    Processing,
    /// Upstream confirmed dispatch of the code.
    CodeSent,
    /// Dispatch outcome is unknown; do not resend automatically.
    Uncertain,
    /// Additional user-sent SMS verification is required.
    Mfa,
    /// Attempt deadline passed.
    Expired,
    /// Explicitly cancelled or superseded.
    Cancelled,
    /// Recoverable attempt failure.
    Failed,
}

/// Safe presentation of an attempt. IDs are local and contain no upstream token.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, ToSchema)]
pub struct AccountLogin {
    /// Random local attempt identity.
    pub id: String,
    /// Selected login method.
    pub method: LoginMethod,
    /// Current phase.
    pub state: LoginState,
    /// Fixed expiration in Unix milliseconds.
    pub expires_at: u64,
    /// Validated bounded PNG data URL for QR login.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub image: Option<String>,
    /// Masked phone number, never the submitted number.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub phone: Option<String>,
    /// Remaining resend cooldown in seconds.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub retry_after: Option<u32>,
    /// Upstream destination the user must text during additional verification.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub sms_number: Option<String>,
    /// Upstream SMS content; only present while this challenge is active.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub sms_content: Option<String>,
    /// Optional validated QR image of the user-sent SMS instruction.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub sms_image: Option<String>,
    /// Sanitized recovery copy, without upstream payloads.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub error: Option<String>,
}

/// Authoritative local account state. Local recovery does not assert remote session validity.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, ToSchema)]
pub struct Account {
    /// Whether a verified session is stored locally.
    pub logged_in: bool,
    /// Empty for guests; otherwise the verified profile UID.
    pub owner_id: String,
    /// Opaque scope generation; changes on restart and every committed owner transition.
    pub owner_epoch: String,
    /// Verified display identity.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub profile: Option<AccountProfile>,
    /// Whether the host attached the real QR service.
    pub qr_login_available: bool,
    /// Whether the host attached the real Passport phone service.
    pub phone_login_available: bool,
    /// Cloud synchronization state, independent of local login success.
    #[serde(default)]
    #[schema(required = true)]
    pub sync: AccountSyncStatus,
    /// Eligible guest history counts; absent until successfully computed for this scope.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub guest_history: Option<GuestHistoryStatus>,
    /// Active or terminal attempt, until replaced or cancelled.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub login: Option<AccountLogin>,
    /// Sanitized local recovery failure.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub error: Option<String>,
}

/// One serialized synchronization phase for the current account scope.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum AccountSyncState {
    /// Local-only operation; no cloud success or availability is implied.
    #[default]
    Local,
    /// No work is currently waiting.
    Idle,
    /// Durable work is waiting for synchronization.
    Pending,
    /// A bounded synchronization round is running.
    Syncing,
    /// A round failed; records and pending work remain available.
    Error,
}

/// Safe synchronization summary without credentials or upstream responses.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct AccountSyncStatus {
    /// Current phase.
    pub state: AccountSyncState,
    /// Number of durable pending operations.
    pub pending: u32,
    /// Unix milliseconds of the last fully committed successful round.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub last_sync: Option<i64>,
    /// Safe recovery message; never raw remote or storage diagnostics.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub error: Option<String>,
}

/// Counts read from this application's guest library for the current account scope.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct GuestHistoryStatus {
    /// Total guest history records before eligibility checks.
    pub total: u64,
    /// Valid newer records eligible for explicit import.
    pub available: u64,
}

/// Counts belonging to one confirmed import result, never reconstructed after a lost response.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct GuestHistoryImportResult {
    /// Records committed by this import.
    pub imported: u64,
    /// Eligible records still remaining after that commit.
    pub remaining: u64,
}

/// Explicit user intent; sensitive inputs are never debug formatted or persisted.
#[derive(Clone, Serialize, Deserialize, ToSchema)]
#[serde(tag = "action", rename_all = "snake_case", deny_unknown_fields)]
pub enum AccountCommand {
    /// Obtain a new official login QR.
    QrStart {},
    /// Poll the exact locally issued QR attempt.
    QrPoll {
        /// Local attempt identity.
        id: String,
    },
    /// Cancel an exact attempt; cannot cancel a replacement.
    Cancel {
        /// Local attempt identity.
        id: String,
    },
    /// Prepare a phone attempt, optionally sending a code on explicit user action.
    PhoneStart {
        /// A supported calling code, for example +86.
        country_code: String,
        /// User-entered local phone number.
        phone: String,
        /// True only when the user selected the send-code action.
        send_code: bool,
    },
    /// Submit the entered code to this phone attempt.
    PhoneLogin {
        /// Local attempt identity.
        id: String,
        /// A four-to-eight digit code. Never persisted.
        code: String,
    },
    /// Check whether the user-sent SMS challenge has completed.
    PhoneVerify {
        /// Local attempt identity.
        id: String,
    },
    /// Reliably clear credentials and restore the guest library.
    Logout {},
    /// Wake the account's existing synchronization worker.
    Sync {},
    /// Explicitly import eligible guest viewing history into this account.
    ImportGuestHistory {},
}

/// Owner precondition prevents an old page from changing a different active account.
#[derive(Clone, Serialize, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct AccountCommandRequest {
    /// Expected current owner, empty for guests.
    pub owner_id: String,
    /// Exact scope generation from the current account snapshot.
    pub owner_epoch: String,
    /// Explicit account command.
    pub command: AccountCommand,
}

/// One coherent account/library snapshot, also used after a lost command response.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, ToSchema)]
pub struct AccountCommandResult {
    /// Current durable account.
    pub account: Account,
    /// Committed snapshot of its local library.
    pub library: Library,
    /// Present only for a confirmed import; reconciliation does not invent its counts.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub import_history: Option<GuestHistoryImportResult>,
}
