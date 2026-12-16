use crate::cursor;
use futures_util::future::join_all;
use hongguo_core::catalog::{
    ActorWorksResult, CalendarResult, CategoryResult, Drama, FeedResult, NewSeriesResult,
    NextSeasonResult, RankResult, SearchDiscovery, SearchResult, SearchSuggestions, SeriesDetail,
    SeriesSeasonsResult,
};
use hongguo_playback_host::{PlaybackRouter, PlaybackSelection};
use hongguo_provider_plugin::{LoadedPlugin, PluginBackend, PluginManifestExt, PluginStore};
use hongguo_provider_runtime::catalog::{
    CalendarQuery, CatalogBackend, CategoryQuery, FeedQuery, NewSeriesQuery, ProviderSearchPage,
    RankQuery, SearchQuery,
};
use hongguo_provider_runtime::playback::{PlaybackBackend, PlaybackError, PlaybackRequest};
use hongguo_provider_runtime::providers::{
    AggregateSearchGroup, AggregateSearchResult, ContentKind, ContentRef, ContentRefExt,
    PROVIDER_PROTOCOL_VERSION, ProviderCapabilities, ProviderDescriptor, ProviderDescriptorExt,
    ProviderError, ProviderFailure, ProviderGroupState, ProviderList, ProviderPluginAction,
    ProviderPluginChange, ProviderPluginChangeResult, ProviderPluginInfo, ProviderRouteKind,
    ProviderSelection, ProviderTrust, RouteDescriptor, plugin::PluginManifest, valid_provider_id,
};
use hongguo_provider_runtime::registration::{ProviderRegistration, ProviderRegistrations};
use std::{
    collections::{BTreeMap, BTreeSet},
    future::Future,
    path::Path,
    pin::Pin,
    sync::atomic::{AtomicU64, Ordering},
    sync::{Arc, Mutex, RwLock},
    time::Duration,
};
use tokio::{sync::watch, time::timeout};

const MAX_PROVIDERS: usize = 33;
const PROVIDER_DEADLINE: Duration = Duration::from_secs(12);

/// Trim and validate a Provider namespace, using the declared default for omitted identity.
pub fn normalize_provider_id(
    value: Option<&str>,
    default_provider_id: Option<&str>,
) -> Result<String, ProviderError> {
    let value = value
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .or_else(|| {
            default_provider_id
                .map(str::trim)
                .filter(|value| !value.is_empty())
        })
        .ok_or(ProviderError::InvalidInput)?;
    if !valid_provider_id(value) {
        return Err(ProviderError::InvalidInput);
    }
    Ok(value.into())
}

/// Immutable assembly of enabled Provider adapters plus host-owned cursor state.
#[derive(Clone)]
pub struct ProviderService {
    snapshot: Arc<RwLock<Arc<Snapshot>>>,
    cursors: Arc<Mutex<cursor::SearchCursorStore>>,
    plugins: Option<Arc<Mutex<PluginState>>>,
    revision: Arc<AtomicU64>,
    changes: Arc<watch::Sender<u64>>,
}

struct Snapshot {
    revision: u64,
    entries: Vec<Arc<Entry>>,
    by_id: BTreeMap<String, Arc<Entry>>,
    default_provider_id: Option<String>,
}

struct Entry {
    descriptor: ProviderDescriptor,
    backend: Arc<dyn CatalogBackend>,
    playback: Option<Arc<dyn PlaybackBackend>>,
}

struct PluginState {
    store: PluginStore,
    debug_unsigned: bool,
    last_errors: BTreeMap<String, ProviderFailure>,
}

impl ProviderService {
    /// Build a registry from compiled Provider packages plus host-owned external plugins.
    pub fn with_plugins(
        providers: ProviderRegistrations,
        data_dir: &Path,
        debug_unsigned: bool,
    ) -> Result<Self, ProviderError> {
        let store = PluginStore::open(data_dir)?;
        let mut plugins = PluginState {
            store,
            debug_unsigned,
            last_errors: BTreeMap::new(),
        };
        let mut providers = providers;
        providers.extend(plugin_providers(&mut plugins)?);
        Self::from_registrations(providers, Some(plugins))
    }

    fn from_registrations(
        providers: ProviderRegistrations,
        plugins: Option<PluginState>,
    ) -> Result<Self, ProviderError> {
        let snapshot = Snapshot::new(providers, 0)?;
        let (changes, _) = watch::channel(0);
        Ok(Self {
            snapshot: Arc::new(RwLock::new(Arc::new(snapshot))),
            cursors: Arc::new(Mutex::new(Default::default())),
            plugins: plugins.map(|plugins| Arc::new(Mutex::new(plugins))),
            revision: Arc::new(AtomicU64::new(0)),
            changes: Arc::new(changes),
        })
    }

    /// Complete registration before readiness; duplicate IDs or incompatible descriptors fail.
    pub fn with_providers(
        providers: Vec<(ProviderDescriptor, Arc<dyn CatalogBackend>)>,
    ) -> Result<Self, ProviderError> {
        Self::with_registrations(
            providers
                .into_iter()
                .map(|(descriptor, backend)| ProviderRegistration::new(descriptor, backend))
                .collect(),
        )
    }

    /// Complete registration with optional playback; duplicate IDs fail before readiness.
    pub fn with_registrations(providers: ProviderRegistrations) -> Result<Self, ProviderError> {
        Self::from_registrations(providers, None)
    }

    /// Resolve omitted legacy identity through the default declared by a Provider package.
    pub fn normalize_provider_id(&self, value: Option<&str>) -> Result<String, ProviderError> {
        let snapshot = self.current()?;
        normalize_provider_id(value, snapshot.default_provider_id.as_deref())
    }

    /// Default Provider declared by the current registry, when one exists.
    pub fn default_provider_id(&self) -> Result<Option<String>, ProviderError> {
        Ok(self.current()?.default_provider_id.clone())
    }

    fn current(&self) -> Result<Arc<Snapshot>, ProviderError> {
        self.snapshot
            .read()
            .map_err(|_| ProviderError::Configuration)
            .map(|snapshot| snapshot.clone())
    }

    fn record_failure(&self, provider_id: &str, error: Option<ProviderError>) {
        let Some(gate) = &self.plugins else {
            return;
        };
        let Ok(mut state) = gate.lock() else {
            return;
        };
        match error {
            Some(error) => {
                state
                    .last_errors
                    .insert(provider_id.to_owned(), error.failure());
            }
            None => {
                state.last_errors.remove(provider_id);
            }
        }
    }

    fn note_result<T>(
        &self,
        provider_id: &str,
        result: Result<T, ProviderError>,
    ) -> Result<T, ProviderError> {
        self.record_failure(provider_id, result.as_ref().err().copied());
        result
    }

    /// Atomically replace enabled flags; stored content outside the registry is untouched.
    pub fn set_enabled(&self, provider_id: &str, enabled: bool) -> Result<(), ProviderError> {
        let mut gate = self
            .snapshot
            .write()
            .map_err(|_| ProviderError::Configuration)?;
        let current = gate.clone();
        let is_builtin = current
            .by_id
            .get(provider_id)
            .ok_or(ProviderError::UnsupportedProvider)?
            .descriptor
            .trust
            == ProviderTrust::Builtin;
        if self.plugins.is_some() && !is_builtin {
            drop(gate);
            self.change_plugin(ProviderPluginChange {
                action: if enabled {
                    ProviderPluginAction::Enable
                } else {
                    ProviderPluginAction::Disable
                },
                provider_id: Some(provider_id.to_owned()),
                manifest: None,
                signature: None,
                approve_permissions: false,
                approve_key_change: false,
            })?;
            return Ok(());
        }
        let entry = current
            .by_id
            .get(provider_id)
            .ok_or(ProviderError::UnsupportedProvider)?;
        if entry.descriptor.enabled == enabled {
            return Ok(());
        }
        let providers = current
            .entries
            .iter()
            .map(|entry| {
                let mut descriptor = entry.descriptor.clone();
                if descriptor.provider_id == provider_id {
                    descriptor.enabled = enabled;
                }
                registration_from_entry(descriptor, entry, current.default_provider_id.as_deref())
            })
            .collect::<Vec<_>>();
        self.publish_locked(&mut gate, providers)
    }

    /// Public Provider metadata in deterministic display order.
    pub fn list(&self) -> Result<ProviderList, ProviderError> {
        Ok(ProviderList {
            providers: self
                .current()?
                .entries
                .iter()
                .map(|entry| entry.descriptor.clone())
                .collect(),
        })
    }

    /// One descriptor without route secrets.
    pub fn descriptor(&self, provider_id: &str) -> Result<ProviderDescriptor, ProviderError> {
        self.current()?
            .by_id
            .get(provider_id)
            .map(|entry| entry.descriptor.clone())
            .ok_or(ProviderError::UnsupportedProvider)
    }

    /// Local settings detail; never exposes manifest bytes, signatures or secrets.
    pub fn plugin_info(&self, provider_id: &str) -> Result<ProviderPluginInfo, ProviderError> {
        let provider = self.descriptor(provider_id)?;
        if provider.trust == ProviderTrust::Builtin {
            let last_error = match &self.plugins {
                Some(gate) => gate
                    .lock()
                    .map_err(|_| ProviderError::Configuration)?
                    .last_errors
                    .get(provider_id)
                    .cloned(),
                None => None,
            };
            return Ok(ProviderPluginInfo {
                provider,
                builtin: true,
                installed: true,
                pending_consent: false,
                fingerprint: None,
                network_domains: Vec::new(),
                permissions: Vec::new(),
                last_error,
            });
        }
        let gate = self
            .plugins
            .as_ref()
            .ok_or(ProviderError::UnsupportedProvider)?;
        let state = gate.lock().map_err(|_| ProviderError::Configuration)?;
        let loaded = state
            .store
            .get(provider_id, state.debug_unsigned)
            .ok_or(ProviderError::UnsupportedProvider)?;
        plugin_info(
            &provider,
            &loaded,
            state.last_errors.get(provider_id).cloned(),
            true,
        )
    }

    /// Apply one local plugin lifecycle operation and atomically publish the new snapshot.
    pub fn change_plugin(
        &self,
        change: ProviderPluginChange,
    ) -> Result<ProviderPluginChangeResult, ProviderError> {
        if matches!(
            change.action,
            ProviderPluginAction::Enable | ProviderPluginAction::Disable
        ) {
            let provider_id = self.normalize_provider_id(change.provider_id.as_deref())?;
            let is_builtin = self
                .current()?
                .by_id
                .get(&provider_id)
                .is_some_and(|entry| entry.descriptor.trust == ProviderTrust::Builtin);
            if is_builtin {
                self.set_enabled(&provider_id, change.action == ProviderPluginAction::Enable)?;
                return Ok(ProviderPluginChangeResult {
                    provider_id: provider_id.clone(),
                    removed: false,
                    provider: Some(self.plugin_info(&provider_id)?),
                });
            }
        }
        let gate = self
            .plugins
            .as_ref()
            .ok_or(ProviderError::UnsupportedProvider)?;
        let mut state = gate.lock().map_err(|_| ProviderError::Configuration)?;
        let provider_id = match change.action {
            ProviderPluginAction::Install | ProviderPluginAction::Update => {
                let manifest = change
                    .manifest
                    .as_deref()
                    .ok_or(ProviderError::InvalidInput)?;
                let signature = change.signature.as_deref().unwrap_or("");
                let parsed: PluginManifest =
                    serde_json::from_str(manifest).map_err(|_| ProviderError::PluginInvalid)?;
                parsed.validate()?;
                let provider_id = parsed.provider.provider_id.as_str();
                if change
                    .provider_id
                    .as_deref()
                    .is_some_and(|requested| requested != provider_id)
                {
                    return Err(ProviderError::InvalidInput);
                }
                if self
                    .current()?
                    .by_id
                    .get(provider_id)
                    .is_some_and(|entry| entry.descriptor.trust == ProviderTrust::Builtin)
                {
                    return Err(ProviderError::DuplicateRegistration);
                }
                let loaded = if change.action == ProviderPluginAction::Install {
                    let debug_unsigned = state.debug_unsigned;
                    state.store.install(manifest, signature, debug_unsigned)?
                } else {
                    let debug_unsigned = state.debug_unsigned;
                    state.store.update(
                        manifest,
                        signature,
                        debug_unsigned,
                        change.approve_key_change,
                    )?
                };
                loaded.manifest.provider.provider_id
            }
            ProviderPluginAction::Enable => {
                let provider_id = self.normalize_provider_id(change.provider_id.as_deref())?;
                state
                    .store
                    .get(&provider_id, state.debug_unsigned)
                    .ok_or(ProviderError::PluginSignature)?;
                let debug_unsigned = state.debug_unsigned;
                state
                    .store
                    .enable(&provider_id, change.approve_permissions, debug_unsigned)?;
                provider_id
            }
            ProviderPluginAction::Disable => {
                let provider_id = self.normalize_provider_id(change.provider_id.as_deref())?;
                state.store.disable(&provider_id)?;
                provider_id
            }
            ProviderPluginAction::Remove => {
                let provider_id = self.normalize_provider_id(change.provider_id.as_deref())?;
                let removed = state.store.remove(&provider_id)?;
                self.rebuild_plugins(&mut state)?;
                drop(state);
                let provider = plugin_info(
                    &removed.manifest.descriptor(false, removed.trust),
                    &removed,
                    None,
                    false,
                )?;
                return Ok(ProviderPluginChangeResult {
                    provider_id,
                    removed: true,
                    provider: Some(provider),
                });
            }
        };
        if change
            .provider_id
            .as_deref()
            .is_some_and(|requested| requested != provider_id)
        {
            return Err(ProviderError::InvalidInput);
        }
        self.rebuild_plugins(&mut state)?;
        drop(state);
        Ok(ProviderPluginChangeResult {
            provider_id: provider_id.clone(),
            removed: false,
            provider: Some(self.plugin_info(&provider_id)?),
        })
    }

    fn rebuild_plugins(&self, state: &mut PluginState) -> Result<(), ProviderError> {
        let mut gate = self
            .snapshot
            .write()
            .map_err(|_| ProviderError::Configuration)?;
        let current = gate.clone();
        let mut providers = current
            .entries
            .iter()
            .filter(|entry| entry.descriptor.trust == ProviderTrust::Builtin)
            .map(|entry| {
                registration_from_entry(
                    entry.descriptor.clone(),
                    entry,
                    current.default_provider_id.as_deref(),
                )
            })
            .collect::<Vec<_>>();
        providers.extend(plugin_providers(state)?);
        self.publish_locked(&mut gate, providers)
    }

    fn publish_locked(
        &self,
        gate: &mut Arc<Snapshot>,
        providers: ProviderRegistrations,
    ) -> Result<(), ProviderError> {
        let revision = self
            .revision
            .fetch_update(Ordering::AcqRel, Ordering::Acquire, |revision| {
                revision.checked_add(1)
            })
            .map_err(|_| ProviderError::Configuration)?
            + 1;
        let next = Snapshot::new(providers, revision)?;
        *gate = Arc::new(next);
        self.changes.send_replace(revision);
        Ok(())
    }

    /// Legacy top-level booleans derive from actual enabled/usable Providers.
    pub fn search_available(&self) -> Result<bool, ProviderError> {
        Ok(self.current()?.entries.iter().any(|entry| {
            entry.descriptor.has_usable_route() && entry.descriptor.capabilities.search
        }))
    }

    /// Detail availability across the current snapshot.
    pub fn detail_available(&self) -> Result<bool, ProviderError> {
        Ok(self.current()?.entries.iter().any(|entry| {
            entry.descriptor.has_usable_route() && entry.descriptor.capabilities.detail
        }))
    }

    /// Playback availability reported by Provider declarations.
    pub fn playback_available(&self) -> Result<bool, ProviderError> {
        Ok(self.current()?.entries.iter().any(|entry| {
            entry.descriptor.has_usable_route()
                && entry.descriptor.capabilities.playback_resolve
                && entry.playback.is_some()
        }))
    }

    /// Legacy single-Provider search with host cursor support for future Providers.
    pub async fn legacy_search(
        &self,
        provider_id: &str,
        term: &str,
        offset: u32,
        source: Option<&str>,
        client_cursor: Option<&str>,
    ) -> Result<SearchResult, ProviderError> {
        let snapshot = self.current()?;
        let entry = enabled_entry(&snapshot, provider_id, |cap| cap.search)?;
        if entry.backend.supports_legacy_search() {
            let query = SearchQuery::with_cursor(term, offset, source, client_cursor)
                .map_err(ProviderError::from)?;
            let result = timeout(PROVIDER_DEADLINE, entry.backend.legacy_search(&query))
                .await
                .map_err(|_| ProviderError::Timeout)?
                .map_err(ProviderError::from);
            let result = self.note_result(provider_id, result)?;
            if result.provider_id != provider_id
                || result.items.len() > 2048
                || result.items.iter().any(|drama| {
                    drama.provider_id != provider_id
                        || !entry.backend.valid_series_id(&drama.series_id)
                })
            {
                self.record_failure(provider_id, Some(ProviderError::InvalidData));
                return Err(ProviderError::InvalidData);
            }
            return Ok(result);
        }
        if offset != 0 || source.is_some_and(|value| !value.trim().is_empty()) {
            return Err(ProviderError::InvalidInput);
        }
        let term = valid_term(term)?;
        let route_cursor = match client_cursor.filter(|value| !value.is_empty()) {
            Some(token) => Some(self.resolve_cursor(token, provider_id, term)?),
            None => None,
        };
        let page = timeout(
            PROVIDER_DEADLINE,
            entry.backend.search(term, route_cursor.as_deref()),
        )
        .await
        .map_err(|_| ProviderError::Timeout)?
        .map_err(ProviderError::from)?;
        validate_page_identity(provider_id, &entry, &page)?;
        let items = deduplicate_items(provider_id, &entry.backend, page.items)?;
        let next_cursor = match page.has_more {
            true => Some(
                self.issue_cursor(
                    provider_id,
                    term,
                    page.next_cursor
                        .as_deref()
                        .filter(|cursor| route_cursor.as_deref() != Some(*cursor))
                        .ok_or(ProviderError::InvalidData)?,
                )?,
            ),
            false => None,
        };
        Ok(SearchResult {
            provider_id: provider_id.into(),
            items,
            has_more: page.has_more,
            next_offset: 0,
            source: None,
            cursor: next_cursor,
        })
    }

    /// Aggregate enabled search-capable Providers with independent groups and cursors.
    pub async fn aggregate_search(
        &self,
        term: &str,
        selection: ProviderSelection,
    ) -> Result<AggregateSearchResult, ProviderError> {
        let term = valid_term(term)?.to_owned();
        let snapshot = self.current()?;
        let entries = selected_entries(&snapshot, &selection, |cap| cap.search)?;
        if entries.is_empty() {
            return Err(ProviderError::UnsupportedCapability);
        }
        let futures = entries.into_iter().map(|entry| {
            let term = term.clone();
            async move { self.initial_group(entry, &term).await }
        });
        let groups = join_all(futures).await;
        Ok(aggregate(groups))
    }

    /// Continue one group only, reusing the exact Provider cursor and query binding.
    pub async fn continue_search(
        &self,
        provider_id: &str,
        term: &str,
        host_cursor: &str,
    ) -> Result<AggregateSearchGroup, ProviderError> {
        let term = valid_term(term)?;
        let route_cursor = self.resolve_cursor(host_cursor, provider_id, term)?;
        let snapshot = self.current()?;
        let entry = enabled_entry(&snapshot, provider_id, |cap| cap.search)?;
        let group = self
            .group(entry, term, Some(&route_cursor), Some(&route_cursor))
            .await;
        if group.state == ProviderGroupState::Ok {
            self.cursors
                .lock()
                .map_err(|_| ProviderError::Configuration)?
                .discard(host_cursor);
        }
        Ok(group)
    }

    /// Provider-scoped series detail; identity is checked before the backend is called.
    pub async fn detail(
        &self,
        provider_id: &str,
        series_id: &str,
        content_type: Option<&str>,
    ) -> Result<SeriesDetail, ProviderError> {
        ContentRef::new(provider_id, ContentKind::Series, series_id)?;
        let snapshot = self.current()?;
        let entry = enabled_entry(&snapshot, provider_id, |cap| cap.detail)?;
        if !entry.backend.valid_series_id(series_id) {
            return Err(ProviderError::InvalidInput);
        }
        let result = timeout(
            PROVIDER_DEADLINE,
            entry.backend.detail(series_id, content_type),
        )
        .await;
        let result = match result {
            Ok(result) => result.map_err(ProviderError::from),
            Err(_) => Err(ProviderError::Timeout),
        };
        let result = self.note_result(provider_id, result)?;
        if result.drama.provider_id != provider_id || result.drama.series_id != series_id {
            self.record_failure(provider_id, Some(ProviderError::InvalidData));
            return Err(ProviderError::InvalidData);
        }
        Ok(result)
    }

    /// Provider-scoped suggestions; an empty term never reaches the network.
    pub async fn suggestions(
        &self,
        provider_id: &str,
        term: &str,
    ) -> Result<SearchSuggestions, ProviderError> {
        let snapshot = self.current()?;
        let entry = enabled_entry(&snapshot, provider_id, |cap| cap.suggestions)?;
        let term = term.trim();
        if term.is_empty() {
            return Ok(SearchSuggestions::default());
        }
        if term.chars().count() > 100 || term.chars().any(char::is_control) {
            return Err(ProviderError::InvalidInput);
        }
        timeout(PROVIDER_DEADLINE, entry.backend.suggestions(term))
            .await
            .map_err(|_| ProviderError::Timeout)?
            .map_err(ProviderError::from)
    }

    /// Provider-scoped actor works.
    pub async fn actor_works(
        &self,
        provider_id: &str,
        actor_id: &str,
    ) -> Result<ActorWorksResult, ProviderError> {
        let snapshot = self.current()?;
        let entry = enabled_entry(&snapshot, provider_id, |cap| cap.browse)?;
        let actor_id = entry
            .backend
            .normalize_actor_id(actor_id)
            .ok_or(ProviderError::InvalidInput)?;
        ContentRef::new(provider_id, ContentKind::Actor, &actor_id)?;
        timeout(PROVIDER_DEADLINE, entry.backend.actor_works(&actor_id))
            .await
            .map_err(|_| ProviderError::Timeout)?
            .map_err(ProviderError::from)
    }

    /// Same-Provider season selector.
    pub async fn series_seasons(
        &self,
        provider_id: &str,
        series_id: &str,
    ) -> Result<SeriesSeasonsResult, ProviderError> {
        ContentRef::new(provider_id, ContentKind::Series, series_id)?;
        let snapshot = self.current()?;
        let entry = enabled_entry(&snapshot, provider_id, |cap| cap.seasons)?;
        if !entry.backend.valid_series_id(series_id) {
            return Err(ProviderError::InvalidInput);
        }
        timeout(PROVIDER_DEADLINE, entry.backend.series_seasons(series_id))
            .await
            .map_err(|_| ProviderError::Timeout)?
            .map_err(ProviderError::from)
    }

    /// Same-Provider next-season confirmation.
    pub async fn next_season(
        &self,
        provider_id: &str,
        series_id: &str,
    ) -> Result<NextSeasonResult, ProviderError> {
        ContentRef::new(provider_id, ContentKind::Series, series_id)?;
        let snapshot = self.current()?;
        let entry = enabled_entry(&snapshot, provider_id, |cap| cap.seasons)?;
        if !entry.backend.valid_series_id(series_id) {
            return Err(ProviderError::InvalidInput);
        }
        timeout(PROVIDER_DEADLINE, entry.backend.next_season(series_id))
            .await
            .map_err(|_| ProviderError::Timeout)?
            .map_err(ProviderError::from)
    }

    /// Provider-scoped category page.
    pub async fn category(
        &self,
        provider_id: &str,
        query: &CategoryQuery,
    ) -> Result<CategoryResult, ProviderError> {
        let snapshot = self.current()?;
        let entry = enabled_entry(&snapshot, provider_id, |cap| cap.browse)?;
        timeout(PROVIDER_DEADLINE, entry.backend.category(query))
            .await
            .map_err(|_| ProviderError::Timeout)?
            .map_err(ProviderError::from)
    }

    /// Provider-scoped ranking page.
    pub async fn rankings(
        &self,
        provider_id: &str,
        query: &RankQuery,
    ) -> Result<RankResult, ProviderError> {
        let snapshot = self.current()?;
        let entry = enabled_entry(&snapshot, provider_id, |cap| cap.rankings)?;
        timeout(PROVIDER_DEADLINE, entry.backend.rankings(query))
            .await
            .map_err(|_| ProviderError::Timeout)?
            .map_err(ProviderError::from)
    }

    /// Provider-scoped calendar page.
    pub async fn calendar(
        &self,
        provider_id: &str,
        query: &CalendarQuery,
    ) -> Result<CalendarResult, ProviderError> {
        let snapshot = self.current()?;
        let entry = enabled_entry(&snapshot, provider_id, |cap| cap.calendar)?;
        timeout(PROVIDER_DEADLINE, entry.backend.calendar(query))
            .await
            .map_err(|_| ProviderError::Timeout)?
            .map_err(ProviderError::from)
    }

    /// Provider-scoped recommendation feed.
    pub async fn feed(
        &self,
        provider_id: &str,
        query: &FeedQuery,
    ) -> Result<FeedResult, ProviderError> {
        let snapshot = self.current()?;
        let entry = enabled_entry(&snapshot, provider_id, |cap| cap.browse)?;
        timeout(PROVIDER_DEADLINE, entry.backend.feed(query))
            .await
            .map_err(|_| ProviderError::Timeout)?
            .map_err(ProviderError::from)
    }

    /// Provider-scoped new-series page.
    pub async fn new_series(
        &self,
        provider_id: &str,
        query: &NewSeriesQuery,
    ) -> Result<NewSeriesResult, ProviderError> {
        let snapshot = self.current()?;
        let entry = enabled_entry(&snapshot, provider_id, |cap| cap.calendar)?;
        timeout(PROVIDER_DEADLINE, entry.backend.new_series(query))
            .await
            .map_err(|_| ProviderError::Timeout)?
            .map_err(ProviderError::from)
    }

    /// Provider-scoped discovery snapshot.
    pub async fn discovery(&self, provider_id: &str) -> Result<SearchDiscovery, ProviderError> {
        let snapshot = self.current()?;
        let entry = enabled_entry(&snapshot, provider_id, |cap| cap.browse)?;
        timeout(PROVIDER_DEADLINE, entry.backend.discovery())
            .await
            .map_err(|_| ProviderError::Timeout)?
            .map_err(ProviderError::from)
    }

    async fn initial_group(&self, entry: Arc<Entry>, term: &str) -> AggregateSearchGroup {
        self.group(entry, term, None, None).await
    }

    async fn group(
        &self,
        entry: Arc<Entry>,
        term: &str,
        route_cursor: Option<&str>,
        previous_route_cursor: Option<&str>,
    ) -> AggregateSearchGroup {
        let provider_id = &entry.descriptor.provider_id;
        let display_name = &entry.descriptor.display_name;
        if !entry.descriptor.enabled
            || !entry.descriptor.has_usable_route()
            || !entry.descriptor.capabilities.search
        {
            return cursor::failed_group(
                provider_id,
                display_name,
                ProviderError::UnsupportedCapability,
                true,
            );
        }
        match self
            .group_page(entry.clone(), term, route_cursor, previous_route_cursor)
            .await
        {
            Ok(group) => {
                self.record_failure(provider_id, None);
                group
            }
            Err(error) => {
                self.record_failure(
                    provider_id,
                    (error != ProviderError::UnsupportedCapability).then_some(error),
                );
                cursor::failed_group(
                    provider_id,
                    display_name,
                    error,
                    error == ProviderError::UnsupportedCapability,
                )
            }
        }
    }

    async fn group_page(
        &self,
        entry: Arc<Entry>,
        term: &str,
        route_cursor: Option<&str>,
        previous_route_cursor: Option<&str>,
    ) -> Result<AggregateSearchGroup, ProviderError> {
        let provider_id = &entry.descriptor.provider_id;
        let page = timeout(PROVIDER_DEADLINE, entry.backend.search(term, route_cursor))
            .await
            .map_err(|_| ProviderError::Timeout)?
            .map_err(ProviderError::from)?;
        validate_page_identity(provider_id, &entry, &page)?;
        let items = deduplicate_items(provider_id, &entry.backend, page.items)?;
        let route_cursor = page.next_cursor.filter(|value| !value.is_empty());
        if page.has_more
            && (route_cursor.is_none() || route_cursor.as_deref() == previous_route_cursor)
        {
            return Err(ProviderError::InvalidData);
        }
        let next_cursor = if page.has_more {
            let route_cursor = route_cursor.expect("checked above");
            if route_cursor.len() > 64 * 1024 {
                return Err(ProviderError::InvalidData);
            }
            Some(self.issue_cursor(provider_id, term, &route_cursor)?)
        } else {
            None
        };
        Ok(AggregateSearchGroup {
            provider_id: provider_id.clone(),
            display_name: entry.descriptor.display_name.clone(),
            route_id: Some(page.route_id),
            items,
            has_more: page.has_more,
            next_cursor,
            state: ProviderGroupState::Ok,
            error: None,
        })
    }

    fn issue_cursor(
        &self,
        provider_id: &str,
        term: &str,
        route_cursor: &str,
    ) -> Result<String, ProviderError> {
        self.cursors
            .lock()
            .map_err(|_| ProviderError::Configuration)?
            .issue(provider_id, term, route_cursor)
    }

    fn resolve_cursor(
        &self,
        token: &str,
        provider_id: &str,
        term: &str,
    ) -> Result<String, ProviderError> {
        self.cursors
            .lock()
            .map_err(|_| ProviderError::Configuration)?
            .resolve(token, provider_id, term)
    }
}

impl PlaybackRouter for ProviderService {
    fn select(&self, request: &PlaybackRequest) -> Result<PlaybackSelection, PlaybackError> {
        let snapshot = self.current().map_err(|_| PlaybackError::Configuration)?;
        let entry = snapshot
            .by_id
            .get(request.provider_id())
            .filter(|entry| {
                entry.descriptor.enabled
                    && entry.descriptor.has_usable_route()
                    && entry.descriptor.capabilities.playback_resolve
            })
            .ok_or(PlaybackError::UnsupportedProvider)?;
        let backend = entry
            .playback
            .clone()
            .ok_or(PlaybackError::UnsupportedProvider)?;
        Ok(PlaybackSelection::new(snapshot.revision, backend))
    }

    fn revoked(&self, revision: u64) -> Pin<Box<dyn Future<Output = ()> + Send + 'static>> {
        let mut changes = self.changes.subscribe();
        Box::pin(async move {
            loop {
                if *changes.borrow() != revision {
                    return;
                }
                if changes.changed().await.is_err() {
                    return;
                }
            }
        })
    }

    fn is_current(&self, selection: &PlaybackSelection) -> bool {
        self.current().is_ok_and(|snapshot| {
            snapshot.revision == selection.revision()
                && snapshot.entries.iter().any(|entry| {
                    entry
                        .playback
                        .as_ref()
                        .is_some_and(|backend| Arc::ptr_eq(backend, selection.backend()))
                })
        })
    }
}

impl Snapshot {
    fn new(providers: ProviderRegistrations, revision: u64) -> Result<Self, ProviderError> {
        if providers.is_empty() || providers.len() > MAX_PROVIDERS {
            return Err(ProviderError::InvalidDescriptor);
        }
        let mut by_id = BTreeMap::new();
        let mut provider_ids = BTreeSet::new();
        let mut routes = BTreeSet::new();
        let mut entries = Vec::with_capacity(providers.len());
        let mut default_provider_id = None;
        for provider in &providers {
            provider.descriptor().validate()?;
            if !provider_ids.insert(provider.descriptor().provider_id.clone()) {
                return Err(ProviderError::DuplicateRegistration);
            }
            for route in &provider.descriptor().routes {
                if !routes.insert(route.route_id.clone()) {
                    return Err(ProviderError::DuplicateRegistration);
                }
            }
            if provider.is_default_provider()
                && default_provider_id
                    .replace(provider.descriptor().provider_id.clone())
                    .is_some()
            {
                return Err(ProviderError::InvalidDescriptor);
            }
        }
        for provider in providers {
            let entry = Arc::new(Entry {
                descriptor: provider.descriptor().clone(),
                backend: provider.catalog(),
                playback: provider.playback(),
            });
            by_id.insert(entry.descriptor.provider_id.clone(), entry.clone());
            entries.push(entry);
        }
        Ok(Self {
            revision,
            entries,
            by_id,
            default_provider_id,
        })
    }
}

fn registration_from_entry(
    descriptor: ProviderDescriptor,
    entry: &Entry,
    default_provider_id: Option<&str>,
) -> ProviderRegistration {
    let mut registration = ProviderRegistration::new(descriptor, entry.backend.clone());
    if let Some(playback) = entry.playback.clone() {
        registration = registration.with_playback(playback);
    }
    if default_provider_id == Some(entry.descriptor.provider_id.as_str()) {
        registration = registration.with_default_provider();
    }
    registration
}

fn valid_series_items(
    provider_id: &str,
    backend: &Arc<dyn CatalogBackend>,
    items: &[Drama],
) -> bool {
    items.len() <= 2048
        && items.iter().all(|drama| {
            drama.provider_id == provider_id && backend.valid_series_id(&drama.series_id)
        })
}

fn plugin_providers(state: &mut PluginState) -> Result<ProviderRegistrations, ProviderError> {
    state.last_errors.clear();
    let mut providers = Vec::new();
    for loaded in state.store.load(state.debug_unsigned) {
        let provider_id = loaded.manifest.provider.provider_id.clone();
        let enabled = loaded.enabled && !loaded.pending_consent()?;
        let mut descriptor = loaded.manifest.descriptor(enabled, loaded.trust);
        if !enabled {
            providers.push(ProviderRegistration::new(
                descriptor,
                Arc::new(MissingBackend) as Arc<dyn CatalogBackend>,
            ));
            continue;
        }
        match PluginBackend::build(&loaded, false) {
            Ok(backend) => {
                let backend = Arc::new(backend);
                let catalog: Arc<dyn CatalogBackend> = backend.clone();
                let playback = descriptor
                    .capabilities
                    .playback_resolve
                    .then_some(backend as Arc<dyn PlaybackBackend>);
                let registration = ProviderRegistration::new(descriptor, catalog);
                providers.push(match playback {
                    Some(playback) => registration.with_playback(playback),
                    None => registration,
                });
            }
            Err(error) => {
                state.last_errors.insert(provider_id, error.failure());
                descriptor.enabled = false;
                for route in &mut descriptor.routes {
                    route.enabled = false;
                }
                providers.push(ProviderRegistration::new(
                    descriptor,
                    Arc::new(MissingBackend) as Arc<dyn CatalogBackend>,
                ));
            }
        }
    }
    providers.sort_by(|left, right| {
        left.descriptor()
            .provider_id
            .cmp(&right.descriptor().provider_id)
    });
    Ok(providers)
}

fn plugin_info(
    provider: &ProviderDescriptor,
    loaded: &LoadedPlugin,
    last_error: Option<ProviderFailure>,
    installed: bool,
) -> Result<ProviderPluginInfo, ProviderError> {
    let network_domains = loaded.manifest.permissions.network_domains.clone();
    let mut permissions = network_domains
        .iter()
        .map(|domain| format!("network:{domain}"))
        .collect::<Vec<_>>();
    let capabilities = loaded.manifest.provider.capabilities;
    for (name, enabled) in [
        ("detail", capabilities.detail),
        ("episodes", capabilities.episodes),
        ("playback_resolve", capabilities.playback_resolve),
        ("search", capabilities.search),
        ("browse", capabilities.browse),
        ("suggestions", capabilities.suggestions),
        ("seasons", capabilities.seasons),
        ("rankings", capabilities.rankings),
        ("calendar", capabilities.calendar),
        ("account", capabilities.account),
        ("share_resolve", capabilities.share_resolve),
    ] {
        if enabled {
            permissions.push(format!("capability:{name}"));
        }
    }
    Ok(ProviderPluginInfo {
        provider: provider.clone(),
        builtin: false,
        installed,
        pending_consent: loaded.pending_consent()?,
        fingerprint: Some(loaded.fingerprint.clone()),
        network_domains,
        permissions,
        last_error,
    })
}

fn enabled_entry(
    snapshot: &Snapshot,
    provider_id: &str,
    capability: impl FnOnce(ProviderCapabilities) -> bool,
) -> Result<Arc<Entry>, ProviderError> {
    let entry = snapshot
        .by_id
        .get(provider_id)
        .ok_or(ProviderError::UnsupportedProvider)?;
    if !entry.descriptor.enabled {
        return Err(ProviderError::DisabledProvider);
    }
    if !entry.descriptor.has_usable_route() || !capability(entry.descriptor.capabilities) {
        return Err(ProviderError::UnsupportedCapability);
    }
    Ok(entry.clone())
}

fn selected_entries(
    snapshot: &Snapshot,
    selection: &ProviderSelection,
    capability: impl Fn(ProviderCapabilities) -> bool,
) -> Result<Vec<Arc<Entry>>, ProviderError> {
    match selection {
        ProviderSelection::All => Ok(snapshot
            .entries
            .iter()
            .filter(|entry| {
                entry.descriptor.enabled
                    && entry.descriptor.has_usable_route()
                    && capability(entry.descriptor.capabilities)
            })
            .cloned()
            .collect()),
        ProviderSelection::Explicit(ids) => Ok(ids
            .iter()
            .map(|id| {
                snapshot
                    .by_id
                    .get(id)
                    .filter(|entry| {
                        entry.descriptor.enabled
                            && entry.descriptor.has_usable_route()
                            && capability(entry.descriptor.capabilities)
                    })
                    .cloned()
                    .unwrap_or_else(|| {
                        Arc::new(Entry {
                            descriptor: ProviderDescriptor {
                                provider_id: id.clone(),
                                display_name: id.clone(),
                                protocol_version: PROVIDER_PROTOCOL_VERSION,
                                enabled: false,
                                trust: ProviderTrust::Untrusted,
                                publisher: "unavailable".into(),
                                version: "0".into(),
                                capabilities: ProviderCapabilities::default(),
                                routes: vec![RouteDescriptor {
                                    route_id: format!("{id}.unavailable"),
                                    kind: ProviderRouteKind::Web,
                                    priority: u16::MAX,
                                    enabled: false,
                                }],
                            },
                            backend: Arc::new(MissingBackend),
                            playback: None,
                        })
                    })
            })
            .collect()),
    }
}

struct MissingBackend;
impl CatalogBackend for MissingBackend {}

fn aggregate(groups: Vec<AggregateSearchGroup>) -> AggregateSearchResult {
    let ok = groups
        .iter()
        .filter(|group| group.state == ProviderGroupState::Ok)
        .count();
    let failed = groups.len() - ok;
    AggregateSearchResult {
        state: cursor::group_state(ok, failed),
        groups,
    }
}

fn validate_page_identity(
    provider_id: &str,
    entry: &Entry,
    page: &ProviderSearchPage,
) -> Result<(), ProviderError> {
    if !entry
        .descriptor
        .routes
        .iter()
        .any(|route| route.route_id == page.route_id)
    {
        return Err(ProviderError::InvalidData);
    }
    if !valid_series_items(provider_id, &entry.backend, &page.items) {
        return Err(ProviderError::InvalidData);
    }
    Ok(())
}

fn deduplicate_items(
    provider_id: &str,
    backend: &Arc<dyn CatalogBackend>,
    items: Vec<Drama>,
) -> Result<Vec<Drama>, ProviderError> {
    let mut seen = BTreeSet::new();
    let mut unique = Vec::with_capacity(items.len());
    for drama in items {
        if drama.provider_id != provider_id || !backend.valid_series_id(&drama.series_id) {
            return Err(ProviderError::InvalidData);
        }
        if seen.insert(drama.series_id.clone()) {
            unique.push(drama);
        }
    }
    Ok(unique)
}

fn valid_term(term: &str) -> Result<&str, ProviderError> {
    let term = term.trim();
    if term.is_empty() || term.chars().count() > 80 || term.chars().any(char::is_control) {
        return Err(ProviderError::InvalidInput);
    }
    Ok(term)
}
