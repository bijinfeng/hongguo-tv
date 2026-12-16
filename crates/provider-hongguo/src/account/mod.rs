//! Built-in hongguo account adapter.
//!
//! Wire DTOs come from `hongguo_core::account`; this package owns Passport transport,
//! credential persistence and online synchronization.
pub(crate) mod passport;
mod persistence;
mod service;

pub use hongguo_core::account::*;
pub use hongguo_provider_runtime::account::*;
pub use service::AccountService;

/// Hongguo reservation identities are canonical positive signed-64-bit decimal strings.
pub(crate) fn valid_reservation_id(id: &str) -> bool {
    id.parse::<i64>()
        .is_ok_and(|value| value > 0 && value.to_string() == id)
}
