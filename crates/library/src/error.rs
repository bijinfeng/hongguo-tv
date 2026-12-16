//! Sanitized library failures and storage error conversion.
use std::{error::Error, fmt};

/// Sanitized failures; database paths, SQL and stored data never cross the transport.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LibraryError {
    /// Contract exists but its durable behavior has not been connected.
    NotImplemented,
    /// A new operation cannot fit in the bounded durable cloud queue.
    SyncQueueFull,
    /// Invalid history mutation.
    InvalidInput,
    /// A request or database refers to another owner.
    OwnerChanged,
    /// Unsupported database identity/version or invalid stored content.
    InvalidDatabase,
    /// Failed I/O, lock, transaction or worker.
    Storage,
    /// A write session was replaced, or was never issued by this store.
    SessionExpired,
    /// An operation identity was reused with a different payload.
    OperationConflict,
    /// Operations must use consecutive IDs and cannot replay older IDs.
    OperationSequence,
    /// The preceding operation has not reached its terminal result.
    OperationPending,
}

impl LibraryError {
    /// Stable transport-independent error code.
    pub fn code(self) -> &'static str {
        match self {
            Self::NotImplemented => "LIBRARY_NOT_IMPLEMENTED",
            Self::SyncQueueFull => "LIBRARY_SYNC_QUEUE_FULL",
            Self::InvalidInput => "LIBRARY_REQUEST_INVALID",
            Self::OwnerChanged => "LIBRARY_OWNER_CHANGED",
            Self::InvalidDatabase => "LIBRARY_DATABASE_INVALID",
            Self::Storage => "LIBRARY_STORAGE_UNAVAILABLE",
            Self::SessionExpired => "LIBRARY_SESSION_EXPIRED",
            Self::OperationConflict => "LIBRARY_OPERATION_CONFLICT",
            Self::OperationSequence => "LIBRARY_OPERATION_SEQUENCE",
            Self::OperationPending => "LIBRARY_OPERATION_PENDING",
        }
    }
}

impl fmt::Display for LibraryError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            Self::NotImplemented => "此记录操作尚未开放",
            Self::SyncQueueFull => "待同步记录已满，请先同步后重试",
            Self::InvalidInput => "观看记录参数无效",
            Self::OwnerChanged => "记录所属账号已变化，请重新加载",
            Self::InvalidDatabase => "记录数据库不兼容或已损坏，请保留数据并检查版本或备份",
            Self::Storage => "观看记录读写失败，请检查磁盘空间与目录权限后重试",
            Self::SessionExpired => "观看记录写入会话已失效，请重新读取",
            Self::OperationConflict => "观看记录操作身份与原请求不一致",
            Self::OperationSequence => "观看记录操作顺序无效，请重新读取",
            Self::OperationPending => "上一项观看记录操作尚未结束，请先确认结果",
        })
    }
}

impl Error for LibraryError {}

impl From<rusqlite::Error> for LibraryError {
    fn from(_: rusqlite::Error) -> Self {
        Self::Storage
    }
}
