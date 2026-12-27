//! Mobile assembly for the shared native business core and phone update transport.

mod updates;

use nsh_core::prelude::*;

#[native_module("hongguo-mobile/native")]
fn native(registry: &mut Registry) {
    hongguo_native_bridge::register(registry);
    registry
        .module::<updates::MobileUpdates>()
        .class::<updates::MobileUpdater>();
}
