//! Media preparation, MP4 validation and opaque local playback leases.

mod mp4;
mod playback;
mod range;
mod store;

pub use store::{
    HlsLease, HlsResource, MediaLease, MediaStore, PlaybackCacheClearResult, PlaybackCacheUsage,
    PreparedMedia,
};

pub use hongguo_network as http;
pub use playback::*;
pub use range::{ByteRange, InvalidRange};
