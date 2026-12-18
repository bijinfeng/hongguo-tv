//! Foreground account notification contracts.
use crate::catalog::Drama;
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

/// Stable notification category derived from a real upstream transition.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum NotificationKind {
    /// The complete follow card reports a changed episode count/update time tuple.
    FollowUpdate,
    /// The same reservation identity moved from upcoming to online.
    ReservationOnline,
}

/// One bounded local notification. It never contains a VID, episode list, URL or credential.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct NotificationItem {
    /// Stable event identity used by mark-read and deduplication.
    pub id: String,
    /// Source transition category.
    pub kind: NotificationKind,
    /// Real series identity when supplied by the source.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub series_id: Option<String>,
    /// Real reservation item identity when supplied by the source.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub reservation_id: Option<String>,
    /// Bounded display title.
    pub title: String,
    /// Real episode count when the follow source supplied one.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub episode: Option<u32>,
    /// Legacy diagnostic text; clients derive display copy from kind and episode.
    pub message: String,
    /// Unix seconds when the event was observed.
    pub created_at: u64,
    /// Explicit local read flag.
    pub read: bool,
    /// Optional card summary with detail-only fields removed.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub drama: Option<Drama>,
}

/// Owner precondition for a foreground refresh.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct NotificationQuery {
    /// Exact active account UID.
    pub owner_id: String,
    /// Exact current account generation.
    pub owner_epoch: String,
}

/// Explicit single/all read command. Exactly one of `id` and `all=true` is accepted.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct NotificationMarkReadRequest {
    /// Exact active account UID.
    pub owner_id: String,
    /// Exact current account generation.
    pub owner_epoch: String,
    /// One stable item ID to mark read.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub id: Option<String>,
    /// Mark every current item read when true.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub all: Option<bool>,
}

/// Complete local notification snapshot returned by every query/mutation.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
pub struct NotificationSnapshot {
    /// Active owner UID.
    pub owner_id: String,
    /// Current owner generation.
    pub owner_epoch: String,
    /// Newest first, capped at 200 rows.
    pub items: Vec<NotificationItem>,
    /// Count from committed local rows only.
    pub unread_count: u32,
    /// Unix seconds of the last successful complete source read.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub checked_at: Option<u64>,
    /// True when the last explicit refresh failed and old rows are being served.
    pub stale: bool,
    /// Safe retry copy; never raw upstream data.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub error: Option<String>,
}
