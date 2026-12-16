//! Executable Provider protocol runtime.
//!
//! `hongguo-core` only declares wire data and protocol constants. This crate owns generic request
//! validation, error semantics and the Provider SPI shared by hosts and adapters.

pub mod account;
pub mod catalog;
pub mod playback;
pub mod providers;
pub mod registration;
pub mod status;
