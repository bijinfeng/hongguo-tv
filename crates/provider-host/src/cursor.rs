use hongguo_provider_runtime::providers::{AggregateSearchGroup, ProviderError};
use ring::rand::{SecureRandom, SystemRandom};
use std::{
    collections::{HashMap, VecDeque},
    time::{Duration, Instant},
};

const CAPACITY: usize = 2048;
const TTL: Duration = Duration::from_secs(15 * 60);
const MAX_CURSOR_BYTES: usize = 64 * 1024;

#[derive(Default)]
pub(crate) struct SearchCursorStore {
    entries: HashMap<String, Entry>,
    order: VecDeque<String>,
}
struct Entry {
    provider_id: String,
    term: String,
    route_cursor: String,
    created: Instant,
}

impl SearchCursorStore {
    pub(crate) fn issue(
        &mut self,
        provider_id: &str,
        term: &str,
        route_cursor: &str,
    ) -> Result<String, ProviderError> {
        self.purge();
        if route_cursor.is_empty() || route_cursor.len() > MAX_CURSOR_BYTES {
            return Err(ProviderError::InvalidData);
        }
        while self.entries.len() >= CAPACITY {
            let Some(oldest) = self.order.pop_front() else {
                break;
            };
            self.entries.remove(&oldest);
        }
        let mut nonce = [0_u8; 16];
        let token = loop {
            SystemRandom::new()
                .fill(&mut nonce)
                .map_err(|_| ProviderError::Configuration)?;
            let token: String = nonce.iter().map(|byte| format!("{byte:02x}")).collect();
            if !self.entries.contains_key(&token) {
                break token;
            }
        };
        self.entries.insert(
            token.clone(),
            Entry {
                provider_id: provider_id.into(),
                term: term.into(),
                route_cursor: route_cursor.into(),
                created: Instant::now(),
            },
        );
        self.order.push_back(token.clone());
        Ok(token)
    }

    pub(crate) fn resolve(
        &mut self,
        token: &str,
        provider_id: &str,
        term: &str,
    ) -> Result<String, ProviderError> {
        self.purge();
        let entry = self
            .entries
            .get(token)
            .ok_or(ProviderError::InvalidCursor)?;
        if entry.provider_id != provider_id || entry.term != term {
            return Err(ProviderError::InvalidCursor);
        }
        Ok(entry.route_cursor.clone())
    }

    pub(crate) fn discard(&mut self, token: &str) {
        self.entries.remove(token);
    }

    fn purge(&mut self) {
        let now = Instant::now();
        while let Some(token) = self.order.front() {
            let expired = self
                .entries
                .get(token)
                .is_none_or(|entry| now.duration_since(entry.created) >= TTL);
            if !expired {
                break;
            }
            let token = self.order.pop_front().expect("front token exists");
            self.entries.remove(&token);
        }
        self.entries
            .retain(|_, entry| now.duration_since(entry.created) < TTL);
    }
}

pub(crate) fn group_state(
    ok: usize,
    failed: usize,
) -> hongguo_core::providers::AggregateSearchState {
    match (ok, failed) {
        (0, _) => hongguo_core::providers::AggregateSearchState::Failed,
        (_, 0) => hongguo_core::providers::AggregateSearchState::Ok,
        _ => hongguo_core::providers::AggregateSearchState::Partial,
    }
}

pub(crate) fn failed_group(
    provider_id: &str,
    display_name: &str,
    error: ProviderError,
    unsupported: bool,
) -> AggregateSearchGroup {
    AggregateSearchGroup {
        provider_id: provider_id.into(),
        display_name: display_name.into(),
        route_id: None,
        items: Vec::new(),
        has_more: false,
        next_cursor: None,
        state: if unsupported {
            hongguo_core::providers::ProviderGroupState::Unsupported
        } else {
            hongguo_core::providers::ProviderGroupState::Failed
        },
        error: Some(error.failure()),
    }
}
