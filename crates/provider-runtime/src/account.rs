//! Account request validation and sanitized failures.

use hongguo_core::account::{NotificationMarkReadRequest, ReservationItem, ReservationTarget};
use std::{error::Error, fmt};

/// Sanitized transport-independent account failures.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum AccountError {
    /// The command contract exists but its behavior has not been connected.
    NotImplemented,
    /// Request does not meet the account contract.
    InvalidInput,
    /// Attempt was cancelled, replaced or expired.
    AttemptExpired,
    /// Another request is still using this attempt.
    Busy,
    /// A polling or resend cooldown is still active.
    Limited,
    /// Active library owner changed.
    OwnerChanged,
    /// Failed private session persistence.
    Storage,
    /// Existing session is invalid and must be preserved for diagnosis.
    InvalidSession,
    /// Upstream account transport or response failed.
    Upstream,
    /// Credentials or verified identity do not match.
    IdentityMismatch,
    /// Old-owner history could not be committed safely.
    Library,
    /// Explicit import cannot fit any new progress in the durable cloud queue.
    LibrarySyncQueueFull,
    /// Follow reads and writes require the current authenticated account.
    FollowLoginRequired,
    /// A bounded follow pull could not establish complete membership.
    FollowIncomplete,
    /// Upstream definitively rejected the requested follow operation.
    FollowRejected,
    /// Follow transport or a required local step is unavailable.
    FollowUnavailable,
    /// A dispatched mutation has no reliable acknowledgement; read before retrying.
    FollowUncertain,
    /// Another explicit follow mutation is still admitted.
    FollowBusy,
    /// Reservation reads and writes require an authenticated account.
    ReservationLoginRequired,
    /// Complete reservation membership could not be established.
    ReservationIncomplete,
    /// Upstream definitively rejected the reservation operation.
    ReservationRejected,
    /// Reservation transport or local persistence is unavailable.
    ReservationUnavailable,
    /// A dispatched reservation write has no reliable acknowledgement.
    ReservationUncertain,
    /// Another online account mutation is still admitted.
    ReservationBusy,
    /// Update notifications require an authenticated account.
    NotificationLoginRequired,
    /// A complete follow or reservation source could not be read.
    NotificationIncomplete,
    /// Notification storage or its source transport is unavailable.
    NotificationUnavailable,
    /// Notification read request is malformed or names an invalid item.
    NotificationInvalidRead,
}

impl AccountError {
    /// Stable code without upstream response data.
    pub fn code(self) -> &'static str {
        match self {
            Self::NotImplemented => "ACCOUNT_NOT_IMPLEMENTED",
            Self::InvalidInput => "ACCOUNT_REQUEST_INVALID",
            Self::AttemptExpired => "ACCOUNT_ATTEMPT_EXPIRED",
            Self::Busy => "ACCOUNT_ATTEMPT_BUSY",
            Self::Limited => "ACCOUNT_RATE_LIMITED",
            Self::OwnerChanged => "ACCOUNT_OWNER_CHANGED",
            Self::Storage => "ACCOUNT_STORAGE_UNAVAILABLE",
            Self::InvalidSession => "ACCOUNT_SESSION_INVALID",
            Self::Upstream => "ACCOUNT_UPSTREAM_UNAVAILABLE",
            Self::IdentityMismatch => "ACCOUNT_IDENTITY_MISMATCH",
            Self::Library => "ACCOUNT_LIBRARY_UNAVAILABLE",
            Self::LibrarySyncQueueFull => "LIBRARY_SYNC_QUEUE_FULL",
            Self::FollowLoginRequired => "ACCOUNT_FOLLOW_LOGIN_REQUIRED",
            Self::FollowIncomplete => "ACCOUNT_FOLLOW_INCOMPLETE",
            Self::FollowRejected => "ACCOUNT_FOLLOW_REJECTED",
            Self::FollowUnavailable => "ACCOUNT_FOLLOW_UNAVAILABLE",
            Self::FollowUncertain => "ACCOUNT_FOLLOW_UNCERTAIN",
            Self::FollowBusy => "ACCOUNT_FOLLOW_BUSY",
            Self::ReservationLoginRequired => "ACCOUNT_RESERVATION_LOGIN_REQUIRED",
            Self::ReservationIncomplete => "ACCOUNT_RESERVATION_INCOMPLETE",
            Self::ReservationRejected => "ACCOUNT_RESERVATION_REJECTED",
            Self::ReservationUnavailable => "ACCOUNT_RESERVATION_UNAVAILABLE",
            Self::ReservationUncertain => "ACCOUNT_RESERVATION_UNCERTAIN",
            Self::ReservationBusy => "ACCOUNT_RESERVATION_BUSY",
            Self::NotificationLoginRequired => "ACCOUNT_NOTIFICATION_LOGIN_REQUIRED",
            Self::NotificationIncomplete => "ACCOUNT_NOTIFICATION_INCOMPLETE",
            Self::NotificationUnavailable => "ACCOUNT_NOTIFICATION_UNAVAILABLE",
            Self::NotificationInvalidRead => "ACCOUNT_NOTIFICATION_INVALID_READ",
        }
    }
}

impl fmt::Display for AccountError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            Self::NotImplemented => "此账号操作尚未开放",
            Self::InvalidInput => "账号参数无效，请检查后重试",
            Self::AttemptExpired => "登录已过期或取消，请重新登录",
            Self::Busy => "登录操作尚未结束，请稍候",
            Self::Limited => "请求过于频繁，请稍后重试",
            Self::OwnerChanged => "账号已变化，请重新读取",
            Self::Storage => "账号保存失败，请检查磁盘与目录权限后重试",
            Self::InvalidSession => "已保存的账号数据不兼容或损坏，原文件已保留",
            Self::Upstream => "登录服务暂不可用，请稍后重试",
            Self::IdentityMismatch => "登录身份未能确认，请重新登录",
            Self::Library => "观看记录尚未准备好，请先重试保存或读取",
            Self::LibrarySyncQueueFull => "待同步记录已满，请先同步后重试",
            Self::FollowLoginRequired => "登录后查看和操作追更",
            Self::FollowIncomplete => "追更列表未能完整读取，请刷新重试",
            Self::FollowRejected => "追更操作未被接受，请刷新状态后重试",
            Self::FollowUnavailable => "追更服务暂不可用，请稍后重试",
            Self::FollowUncertain => "追更结果待确认，请先刷新状态",
            Self::FollowBusy => "追更操作尚未结束，请稍候",
            Self::ReservationLoginRequired => "登录后查看和操作预约",
            Self::ReservationIncomplete => "预约列表未能完整读取，请刷新重试",
            Self::ReservationRejected => "预约操作未被接受，请刷新状态后重试",
            Self::ReservationUnavailable => "预约服务暂不可用，请稍后重试",
            Self::ReservationUncertain => "预约结果待确认，请先刷新状态",
            Self::ReservationBusy => "账号操作尚未结束，请稍候",
            Self::NotificationLoginRequired => "登录后查看更新提醒",
            Self::NotificationIncomplete => "更新提醒来源未能完整读取，请刷新重试",
            Self::NotificationUnavailable => "更新提醒暂不可用，请稍后重试",
            Self::NotificationInvalidRead => "更新提醒操作无效，请刷新后重试",
        })
    }
}

impl Error for AccountError {}

/// Validation for a notification read request.
pub trait NotificationMarkReadRequestExt {
    /// Validate that exactly one bounded read operation was requested.
    fn validate(&self) -> Result<(), AccountError>;
}

impl NotificationMarkReadRequestExt for NotificationMarkReadRequest {
    fn validate(&self) -> Result<(), AccountError> {
        let all = self.all.unwrap_or(false);
        if all == self.id.is_some() || self.owner_id.is_empty() || self.owner_epoch.is_empty() {
            return Err(AccountError::NotificationInvalidRead);
        }
        if self.id.as_deref().is_some_and(|id| {
            id.is_empty() || id.len() > 256 || id.bytes().any(|b| b.is_ascii_control())
        }) {
            return Err(AccountError::NotificationInvalidRead);
        }
        Ok(())
    }
}

/// Identity and observation helpers for reservation targets.
pub trait ReservationTargetExt {
    /// Exact identity string, without its kind.
    fn id(&self) -> &str;

    /// Whether the snapshot explicitly observes this identity as reserved.
    fn observed(&self, item: &ReservationItem) -> Option<bool>;
}

impl ReservationTargetExt for ReservationTarget {
    fn id(&self) -> &str {
        match self {
            Self::Item { id } | Self::Series { id } => id,
        }
    }

    fn observed(&self, item: &ReservationItem) -> Option<bool> {
        match self {
            Self::Item { id } => item.reservation_id.as_ref().map(|value| value == id),
            Self::Series { id } => item.series_id.as_ref().map(|value| value == id),
        }
    }
}
