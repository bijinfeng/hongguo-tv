//! Acceptance host assembly using the application's locked NSH dependencies.

use nsh_core::prelude::*;

#[native_module("hongguo-harness/native")]
fn native(_registry: &mut Registry) {}
