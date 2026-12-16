//! Account-owned online follow membership contracts.
use crate::catalog::{Drama, SeriesStatus};
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

/// Preconditions for the active authenticated account, never an account selector.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct FollowQuery {
    /// Exact active account UID.
    pub owner_id: String,
    /// Opaque generation from the current account snapshot.
    pub owner_epoch: String,
}

/// Remote membership survives missing or unsupported playable card metadata.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
pub struct FollowItem {
    /// Exact series identity, never a reservation ID or episode VID.
    pub series_id: String,
    /// Supported compact card, without episodes or invented playback progress.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub drama: Option<Drama>,
    /// Actual upstream completion state when known.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub series_status: Option<SeriesStatus>,
    /// Actual remote latest-watched index; not a local resume checkpoint.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub latest_watched_episode: Option<u32>,
    /// Whether the upstream explicitly reports the account caught up.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub has_watched_latest_episode: Option<bool>,
    /// Actual bounded update label, never a generated schedule.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub show_update_frequency: Option<String>,
    /// Exact upstream update timestamp when supplied; no unit inference.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub follow_update_time: Option<u64>,
}

/// Complete validated remote membership for one current owner and epoch.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
pub struct FollowSnapshot {
    /// Active authenticated UID.
    pub owner_id: String,
    /// Scope under which all pages were read.
    pub owner_epoch: String,
    /// Unique members in upstream order, including unavailable cards.
    pub items: Vec<FollowItem>,
}

/// One explicit online desired state, not a toggle or durable offline operation.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct FollowMutationRequest {
    /// Expected current authenticated UID.
    pub owner_id: String,
    /// Expected current generation.
    pub owner_epoch: String,
    /// Exact decimal series identity.
    pub series_id: String,
    /// True to add, false to cancel.
    pub enabled: bool,
}

/// Returned only after a valid remote ACK; confirmation also requires complete observation.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
pub struct FollowMutationResult {
    /// Account that owned this request.
    pub owner_id: String,
    /// Exact generation that owned this request.
    pub owner_epoch: String,
    /// Exact mutated series identity.
    pub series_id: String,
    /// Desired state sent to the remote service.
    pub enabled: bool,
    /// Always true on this success type; failures use the runtime account error contract.
    pub acknowledged: bool,
    /// True only when a same-scope complete snapshot observes the desired state.
    pub confirmed: bool,
    /// Complete observation when readback succeeded, even if it disagrees with the intent.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub snapshot: Option<FollowSnapshot>,
    /// Stable safe error code for failed readback, never upstream data.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub reconciliation_error: Option<String>,
}
