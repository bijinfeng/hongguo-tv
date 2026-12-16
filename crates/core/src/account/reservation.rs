//! Account reservation contracts, with calendar item and series identities kept separate.
use crate::catalog::Drama;
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

/// A precise endpoint identity. Identical digits in different kinds are not interchangeable.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum ReservationTarget {
    /// Calendar or account-list raw item identity.
    Item {
        /// Canonical positive signed-64-bit decimal identity.
        id: String,
    },
    /// Eligible season's series identity, never its nested subscribe_item.item_id.
    Series {
        /// Canonical positive signed-64-bit decimal identity.
        id: String,
    },
}

/// Both current-owner and current-epoch are required, never an account selector.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct ReservationQuery {
    /// Active authenticated account UID.
    pub owner_id: String,
    /// Current opaque account generation.
    pub owner_epoch: String,
}

/// One real account-list member; unavailable metadata never removes a valid identity.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
pub struct ReservationItem {
    /// Raw item_id when valid; never inferred from series identity.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub reservation_id: Option<String>,
    /// Actual subscribe_data series identity when present.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub series_id: Option<String>,
    /// Actual released/upcoming account-list group.
    pub online: bool,
    /// Supported released summary only; upcoming trailers do not become playable.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub drama: Option<Drama>,
    /// Actual bounded name, absent when unavailable.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub title: Option<String>,
    /// Approved public image or empty when unavailable.
    pub cover: String,
    /// Approved JPEG alternative or empty when unavailable.
    pub cover_fallback: String,
    /// Actual bounded description, empty when absent.
    pub intro: String,
    /// Upstream publication time in seconds, never inferred from the current date.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub publish_time: Option<u64>,
    /// Actual bounded publication label.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub publish_text: Option<String>,
    /// Actual bounded tags.
    pub tags: Vec<String>,
}

/// Complete bounded membership from both online and upcoming account lists.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
pub struct ReservationSnapshot {
    /// Account that owned all page requests.
    pub owner_id: String,
    /// Generation that owned all page requests.
    pub owner_epoch: String,
    /// Complete validated members, without an atomic-remote-snapshot guarantee.
    pub items: Vec<ReservationItem>,
    /// Actual remote count when supplied consistently, not the visible-card count.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub online_total: Option<u32>,
    /// Actual remote count when supplied consistently, not the visible-card count.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub upcoming_total: Option<u32>,
}

/// Explicit online desired state, never a toggle or offline operation.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct ReservationMutationRequest {
    /// Expected active account UID.
    pub owner_id: String,
    /// Expected account generation.
    pub owner_epoch: String,
    /// Identity selected by its real calendar/list/season source.
    pub target: ReservationTarget,
    /// True to reserve, false to cancel.
    pub enabled: bool,
}

/// A valid ACK plus a separate complete-membership observation result.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
pub struct ReservationMutationResult {
    /// Owning account UID.
    pub owner_id: String,
    /// Owning generation.
    pub owner_epoch: String,
    /// Exact requested identity, including its kind.
    pub target: ReservationTarget,
    /// Explicit requested state.
    pub enabled: bool,
    /// Always true in this successful ACK result; ambiguous writes return an error.
    pub acknowledged: bool,
    /// True only when complete, sufficient same-scope identity evidence matches the goal.
    pub confirmed: bool,
    /// Complete observation when available, even if unknown or inconsistent with the goal.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub snapshot: Option<ReservationSnapshot>,
    /// Safe readback/storage failure code only.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub reconciliation_error: Option<String>,
}
