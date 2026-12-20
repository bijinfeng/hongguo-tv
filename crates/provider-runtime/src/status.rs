//! Runtime defaults for the top-level status contract.

use hongguo_core::{Capabilities, CoreStatus};

/// Product defaults before a host applies attached capabilities.
pub fn default_capabilities() -> Capabilities {
    Capabilities {
        search: true,
        playback: false,
        account: false,
        history: false,
    }
}

/// Default status for a transport that has not yet attached implementation capabilities.
pub fn default_status() -> CoreStatus {
    CoreStatus {
        api_version: "v1".into(),
        version: env!("CARGO_PKG_VERSION").into(),
        capabilities: default_capabilities(),
        providers: Vec::new(),
    }
}
