//! Mobile assembly for the shared native business core.

use nsh_core::prelude::*;

#[native_module("hongguo-mobile/native")]
fn native(registry: &mut Registry) {
    hongguo_native_bridge::register(registry);
}
