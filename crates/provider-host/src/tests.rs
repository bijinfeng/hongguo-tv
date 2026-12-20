use crate::ProviderService;
use base64::{Engine, engine::general_purpose::STANDARD};
use hongguo_core::{
    catalog::{Drama, SearchResult},
    providers::{
        AggregateSearchState, ContentKind, ContentRef, PROVIDER_PROTOCOL_VERSION,
        ProviderCapabilities, ProviderDescriptor, ProviderGroupState, ProviderPluginAction,
        ProviderPluginChange, ProviderRouteKind, ProviderTrust, RouteDescriptor,
        plugin::{PluginIdentity, PluginManifest, PluginPermissions, PluginProvider, PluginRoute},
    },
};
use hongguo_playback_host::PlaybackRouter;
use hongguo_provider_runtime::{
    catalog::{CatalogBackend, CatalogError, ProviderSearchPage, SearchQuery},
    playback::{PlaybackBackend, PlaybackCandidateStream, PlaybackError, PlaybackRequest},
    providers::{ContentRefExt, ProviderError, ProviderSelection},
    registration::ProviderRegistration,
};
use ring::signature::{Ed25519KeyPair, KeyPair};
use std::{
    collections::VecDeque,
    fs,
    future::Future,
    path::PathBuf,
    pin::Pin,
    sync::{
        Arc, Mutex,
        atomic::{AtomicU64, Ordering},
    },
};

type Reply = Result<ProviderSearchPage, CatalogError>;
type LegacyCall = (u32, Option<String>, Option<String>);

#[derive(Clone, Default)]
struct ScriptedBackend {
    pages: Arc<Mutex<VecDeque<Reply>>>,
    cursors: Arc<Mutex<Vec<Option<String>>>>,
}
impl ScriptedBackend {
    fn with_pages(pages: Vec<Reply>) -> Self {
        Self {
            pages: Arc::new(Mutex::new(pages.into())),
            cursors: Arc::default(),
        }
    }
}
impl CatalogBackend for ScriptedBackend {
    fn search<'a>(
        &'a self,
        _term: &'a str,
        cursor: Option<&'a str>,
    ) -> Pin<Box<dyn Future<Output = Reply> + Send + 'a>> {
        self.cursors.lock().unwrap().push(cursor.map(str::to_owned));
        let reply = self
            .pages
            .lock()
            .unwrap()
            .pop_front()
            .unwrap_or(Err(CatalogError::InvalidData));
        Box::pin(async move { reply })
    }
}

struct ScriptedPlayback;

impl PlaybackBackend for ScriptedPlayback {
    fn resolve<'a>(&'a self, _request: &'a PlaybackRequest) -> PlaybackCandidateStream<'a> {
        Box::pin(futures_util::stream::empty())
    }
}

#[derive(Clone, Default)]
struct LegacyBackend {
    calls: Arc<Mutex<Vec<LegacyCall>>>,
}

impl CatalogBackend for LegacyBackend {
    fn supports_legacy_search(&self) -> bool {
        true
    }

    fn valid_series_id(&self, value: &str) -> bool {
        value.starts_with("legacy-")
    }

    fn legacy_search<'a>(
        &'a self,
        query: &'a SearchQuery,
    ) -> Pin<Box<dyn Future<Output = Result<SearchResult, CatalogError>> + Send + 'a>> {
        self.calls.lock().unwrap().push((
            query.offset(),
            query.source().map(str::to_owned),
            query.cursor().map(str::to_owned),
        ));
        let source = query.source().map(str::to_owned);
        Box::pin(async move {
            Ok(SearchResult {
                provider_id: "vendor".into(),
                items: vec![drama("vendor", "legacy-1", "Legacy")],
                has_more: false,
                next_offset: query.offset(),
                source,
                cursor: None,
            })
        })
    }
}

fn descriptor(provider_id: &str, display_name: &str) -> ProviderDescriptor {
    ProviderDescriptor {
        provider_id: provider_id.into(),
        display_name: display_name.into(),
        protocol_version: PROVIDER_PROTOCOL_VERSION,
        enabled: true,
        trust: ProviderTrust::Verified,
        publisher: "Synthetic".into(),
        version: "1".into(),
        capabilities: ProviderCapabilities {
            detail: true,
            episodes: true,
            playback_resolve: true,
            search: true,
            ..Default::default()
        },
        routes: vec![RouteDescriptor {
            route_id: format!("{provider_id}.app"),
            kind: ProviderRouteKind::App,
            priority: 0,
            enabled: true,
        }],
    }
}

fn bundled_registration(
    provider_id: &str,
    display_name: &str,
    backend: ScriptedBackend,
) -> ProviderRegistration {
    let mut descriptor = descriptor(provider_id, display_name);
    descriptor.trust = ProviderTrust::Builtin;
    ProviderRegistration::new(descriptor, Arc::new(backend) as Arc<dyn CatalogBackend>)
}

fn drama(provider_id: &str, native_id: &str, title: &str) -> Drama {
    Drama {
        provider_id: provider_id.into(),
        series_id: native_id.into(),
        title: title.into(),
        cover: "https://example.invalid/cover.jpg".into(),
        intro: Default::default(),
        cover_fallback: None,
        episode_count: Some(1),
        series_status: None,
        content_type: Some("1004".into()),
        episodes: None,
        tags: None,
    }
}

fn page(
    provider_id: &str,
    native_id: &str,
    has_more: bool,
    next: Option<&str>,
) -> ProviderSearchPage {
    ProviderSearchPage {
        items: vec![drama(provider_id, native_id, native_id)],
        has_more,
        route_id: format!("{provider_id}.app"),
        next_cursor: next.map(str::to_owned),
    }
}

fn build_service(
    providers: Vec<(&str, &str, ScriptedBackend)>,
) -> (ProviderService, Vec<ScriptedBackend>) {
    let mut descriptors = Vec::new();
    let mut backends = Vec::new();
    for (id, name, backend) in providers {
        descriptors.push((
            descriptor(id, name),
            Arc::new(backend.clone()) as Arc<dyn CatalogBackend>,
        ));
        backends.push(backend);
    }
    (
        ProviderService::with_providers(descriptors).unwrap(),
        backends,
    )
}

struct Temp(PathBuf);
impl Temp {
    fn new() -> Self {
        static NEXT: AtomicU64 = AtomicU64::new(0);
        let path = std::env::temp_dir().join(format!(
            "hongguo-provider-{}-{}",
            std::process::id(),
            NEXT.fetch_add(1, Ordering::Relaxed)
        ));
        fs::create_dir(&path).unwrap();
        Self(path)
    }
}
impl Drop for Temp {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

fn signed_manifest(seed: u8, domain: &str) -> (String, String) {
    let pair = Ed25519KeyPair::from_seed_unchecked(&[seed; 32]).unwrap();
    let manifest = PluginManifest {
        manifest_version: 1,
        provider: PluginProvider {
            provider_id: "xifan".into(),
            display_name: "西饭".into(),
            capabilities: ProviderCapabilities {
                detail: true,
                episodes: true,
                search: true,
                ..Default::default()
            },
        },
        plugin: PluginIdentity {
            version: "1.0.0".into(),
            publisher: "Example".into(),
            public_key: STANDARD.encode(pair.public_key().as_ref()),
            host_protocol_min: 1,
            host_protocol_max: 1,
        },
        permissions: PluginPermissions {
            network_domains: vec![domain.into()],
        },
        routes: vec![PluginRoute::Remote {
            route_id: "xifan.remote".into(),
            priority: 0,
            base_url: format!("https://{domain}/v1/"),
        }],
    };
    let raw = serde_json::to_string(&manifest).unwrap();
    let signature = STANDARD.encode(pair.sign(raw.as_bytes()).as_ref());
    (raw, signature)
}

fn plugin_change(
    action: ProviderPluginAction,
    provider_id: Option<&str>,
    manifest: Option<&str>,
    signature: Option<&str>,
    approve_permissions: bool,
) -> ProviderPluginChange {
    ProviderPluginChange {
        action,
        provider_id: provider_id.map(str::to_owned),
        manifest: manifest.map(str::to_owned),
        signature: signature.map(str::to_owned),
        approve_permissions,
        approve_key_change: false,
    }
}

#[test]
fn plugin_lifecycle_is_persisted_and_rebuilds_the_same_registry_snapshot() {
    let temp = Temp::new();
    let service = ProviderService::with_plugins(
        vec![bundled_registration(
            "synthetic",
            "Synthetic",
            ScriptedBackend::default(),
        )],
        &temp.0,
        false,
    )
    .unwrap();
    let disabled_builtin = service
        .change_plugin(plugin_change(
            ProviderPluginAction::Disable,
            Some("synthetic"),
            None,
            None,
            false,
        ))
        .unwrap()
        .provider
        .unwrap();
    assert!(disabled_builtin.builtin);
    assert!(!disabled_builtin.provider.enabled);
    let (manifest, signature) = signed_manifest(11, "api.example.com");
    let installed = service
        .change_plugin(plugin_change(
            ProviderPluginAction::Install,
            None,
            Some(&manifest),
            Some(&signature),
            false,
        ))
        .unwrap();
    assert!(!installed.removed);
    let info = installed.provider.unwrap();
    assert!(!info.builtin);
    assert!(info.installed);
    assert!(info.pending_consent);
    assert!(!info.provider.enabled);
    assert_eq!(
        service.list().unwrap().providers.len(),
        2,
        "installation is disabled but visible in settings"
    );
    assert!(
        !service.descriptor("synthetic").unwrap().enabled,
        "plugin rebuild preserves bundled state"
    );
    assert_eq!(
        service
            .change_plugin(plugin_change(
                ProviderPluginAction::Enable,
                Some("xifan"),
                None,
                None,
                false,
            ))
            .unwrap_err(),
        ProviderError::PermissionRequired
    );
    let enabled = service
        .change_plugin(plugin_change(
            ProviderPluginAction::Enable,
            Some("xifan"),
            None,
            None,
            true,
        ))
        .unwrap()
        .provider
        .unwrap();
    assert!(enabled.provider.enabled);
    assert!(!enabled.pending_consent);

    let (expanded, expanded_signature) = signed_manifest(11, "other.example.com");
    let updated = service
        .change_plugin(plugin_change(
            ProviderPluginAction::Update,
            Some("xifan"),
            Some(&expanded),
            Some(&expanded_signature),
            false,
        ))
        .unwrap()
        .provider
        .unwrap();
    assert!(
        !updated.provider.enabled,
        "expanded permissions require consent"
    );
    assert!(updated.pending_consent);
    assert_eq!(updated.network_domains, vec!["other.example.com"]);

    let removed = service
        .change_plugin(plugin_change(
            ProviderPluginAction::Remove,
            Some("xifan"),
            None,
            None,
            false,
        ))
        .unwrap();
    assert!(removed.removed);
    assert!(!removed.provider.as_ref().unwrap().installed);
    assert_eq!(service.list().unwrap().providers.len(), 1);
    assert_eq!(
        service.list().unwrap().providers[0].provider_id,
        "synthetic"
    );

    let reopened = ProviderService::with_plugins(
        vec![bundled_registration(
            "synthetic",
            "Synthetic",
            ScriptedBackend::default(),
        )],
        &temp.0,
        false,
    )
    .unwrap();
    assert_eq!(reopened.list().unwrap().providers.len(), 1);
}

#[test]
fn bundled_provider_cannot_be_shadowed_by_an_external_plugin() {
    let temp = Temp::new();
    let service = ProviderService::with_plugins(
        vec![bundled_registration(
            "xifan",
            "Bundled Xifan",
            ScriptedBackend::default(),
        )],
        &temp.0,
        false,
    )
    .unwrap();
    let (manifest, signature) = signed_manifest(21, "api.example.com");
    assert_eq!(
        service
            .change_plugin(plugin_change(
                ProviderPluginAction::Install,
                None,
                Some(&manifest),
                Some(&signature),
                false,
            ))
            .unwrap_err(),
        ProviderError::DuplicateRegistration
    );
    assert_eq!(service.list().unwrap().providers.len(), 1);
    let reopened = ProviderService::with_plugins(
        vec![bundled_registration(
            "xifan",
            "Bundled Xifan",
            ScriptedBackend::default(),
        )],
        &temp.0,
        false,
    )
    .unwrap();
    assert_eq!(reopened.list().unwrap().providers.len(), 1);
}

#[test]
fn availability_reports_actual_enabled_providers_and_routes() {
    let service = ProviderService::with_registrations(vec![
        ProviderRegistration::new(
            descriptor("alpha", "Alpha"),
            Arc::new(ScriptedBackend::default()) as Arc<dyn CatalogBackend>,
        )
        .with_playback(Arc::new(ScriptedPlayback)),
    ])
    .unwrap();
    assert!(service.search_available().unwrap());
    assert!(service.detail_available().unwrap());
    assert!(service.playback_available().unwrap());

    service.set_enabled("alpha", false).unwrap();
    assert!(!service.search_available().unwrap());
    assert!(!service.detail_available().unwrap());
    assert!(!service.playback_available().unwrap());

    let capabilities_only = ProviderDescriptor {
        capabilities: ProviderCapabilities {
            detail: true,
            episodes: true,
            playback_resolve: true,
            ..Default::default()
        },
        ..descriptor("beta", "Beta")
    };
    let service = ProviderService::with_providers(vec![(
        capabilities_only,
        Arc::new(ScriptedBackend::default()),
    )])
    .unwrap();
    assert!(!service.search_available().unwrap());
    assert!(service.detail_available().unwrap());
    assert!(!service.playback_available().unwrap());
}

#[test]
fn provider_package_declares_default_identity_and_legacy_search_policy() {
    let backend = LegacyBackend::default();
    let mut descriptor = descriptor("vendor", "Vendor");
    descriptor.trust = ProviderTrust::Builtin;
    let service = ProviderService::with_registrations(vec![
        ProviderRegistration::new(
            descriptor,
            Arc::new(backend.clone()) as Arc<dyn CatalogBackend>,
        )
        .with_default_provider(),
    ])
    .unwrap();
    assert_eq!(service.normalize_provider_id(None).unwrap(), "vendor");
    assert_eq!(service.normalize_provider_id(Some(" ")).unwrap(), "vendor");
    assert_eq!(
        service.normalize_provider_id(Some("other")).unwrap(),
        "other"
    );

    let runtime = tokio::runtime::Runtime::new().unwrap();
    let result = runtime
        .block_on(service.legacy_search("vendor", "term", 2, Some("sdk"), Some("page-2")))
        .unwrap();
    assert_eq!(result.provider_id, "vendor");
    assert_eq!(result.source.as_deref(), Some("sdk"));
    assert_eq!(
        backend.calls.lock().unwrap().as_slice(),
        &[(2, Some("sdk".into()), Some("page-2".into()))]
    );
}

#[test]
fn provider_declared_native_id_policy_is_used_for_catalog_results() {
    #[derive(Clone)]
    struct StrictBackend;
    impl CatalogBackend for StrictBackend {
        fn valid_series_id(&self, value: &str) -> bool {
            value.starts_with("strict-")
        }

        fn search<'a>(
            &'a self,
            _term: &'a str,
            _cursor: Option<&'a str>,
        ) -> Pin<Box<dyn Future<Output = Reply> + Send + 'a>> {
            Box::pin(async { Ok(page("strict", "not-allowed", false, None)) })
        }
    }

    let service = ProviderService::with_registrations(vec![ProviderRegistration::new(
        descriptor("strict", "Strict"),
        Arc::new(StrictBackend) as Arc<dyn CatalogBackend>,
    )])
    .unwrap();
    let runtime = tokio::runtime::Runtime::new().unwrap();
    let result = runtime
        .block_on(service.aggregate_search("term", ProviderSelection::All))
        .unwrap();
    assert_eq!(result.groups[0].state, ProviderGroupState::Failed);
    assert_eq!(
        result.groups[0].error.as_ref().unwrap().code,
        ProviderError::InvalidData.code()
    );
}

#[test]
fn content_refs_treat_native_ids_as_opaque_bounded_values() {
    assert_eq!(
        ContentRef::new("alpha", ContentKind::Series, "剧-42").unwrap(),
        ContentRef {
            provider_id: "alpha".into(),
            kind: ContentKind::Series,
            native_id: "剧-42".into(),
        }
    );
    assert_eq!(
        ContentRef::new("beta", ContentKind::Series, "12a"),
        Ok(ContentRef {
            provider_id: "beta".into(),
            kind: ContentKind::Series,
            native_id: "12a".into(),
        })
    );
    assert_eq!(
        ContentRef::new("beta", ContentKind::Series, "0"),
        Ok(ContentRef {
            provider_id: "beta".into(),
            kind: ContentKind::Series,
            native_id: "0".into(),
        })
    );
    assert_eq!(
        ContentRef::new("alpha", ContentKind::Series, " padded "),
        Err(ProviderError::InvalidInput)
    );
    assert_eq!(
        ContentRef::new("alpha", ContentKind::Series, "line\nbreak"),
        Err(ProviderError::InvalidInput)
    );
}

#[test]
fn registry_rejects_duplicate_provider_route_and_wrong_protocol() {
    let first = descriptor("alpha", "Alpha");
    let mut duplicate = descriptor("alpha", "Again");
    duplicate.routes[0].route_id = "alpha.other".into();
    assert_eq!(
        ProviderService::with_providers(vec![
            (first, Arc::new(ScriptedBackend::default())),
            (duplicate, Arc::new(ScriptedBackend::default())),
        ])
        .err(),
        Some(ProviderError::DuplicateRegistration)
    );

    let mut shared_route = descriptor("beta", "Beta");
    shared_route.routes[0].route_id = "alpha.app".into();
    assert_eq!(
        ProviderService::with_providers(vec![
            (
                descriptor("alpha", "Alpha"),
                Arc::new(ScriptedBackend::default()),
            ),
            (shared_route, Arc::new(ScriptedBackend::default())),
        ])
        .err(),
        Some(ProviderError::InvalidDescriptor)
    );

    let mut future = descriptor("alpha", "Alpha");
    future.protocol_version = PROVIDER_PROTOCOL_VERSION + 1;
    assert_eq!(
        ProviderService::with_providers(vec![(future, Arc::new(ScriptedBackend::default()))]).err(),
        Some(ProviderError::IncompatibleProtocol)
    );

    assert_eq!(
        ProviderService::with_registrations(vec![
            ProviderRegistration::new(
                descriptor("alpha", "Alpha"),
                Arc::new(ScriptedBackend::default()),
            )
            .with_default_provider(),
            ProviderRegistration::new(
                descriptor("beta", "Beta"),
                Arc::new(ScriptedBackend::default()),
            )
            .with_default_provider(),
        ])
        .err(),
        Some(ProviderError::InvalidDescriptor)
    );
}

#[tokio::test]
async fn disabling_a_provider_revokes_existing_playback_selections() {
    let service = ProviderService::with_registrations(vec![
        ProviderRegistration::new(
            descriptor("alpha", "Alpha"),
            Arc::new(ScriptedBackend::default()) as Arc<dyn CatalogBackend>,
        )
        .with_playback(Arc::new(ScriptedPlayback)),
    ])
    .unwrap();
    let request =
        PlaybackRequest::with_provider("alpha", "series", "video", "1004", "", "default").unwrap();
    let selected = service.select(&request).unwrap();
    assert!(service.is_current(&selected));
    let revoked = service.revoked(selected.revision());

    service.set_enabled("alpha", false).unwrap();

    tokio::time::timeout(std::time::Duration::from_secs(1), revoked)
        .await
        .unwrap();
    assert!(!service.is_current(&selected));
    assert!(matches!(
        service.select(&request),
        Err(PlaybackError::UnsupportedProvider)
    ));
}

#[test]
fn identical_native_ids_remain_distinct_across_provider_groups() {
    let (service, _) = build_service(vec![
        (
            "alpha",
            "Alpha",
            ScriptedBackend::with_pages(vec![Ok(page("alpha", "same-id", false, None))]),
        ),
        (
            "beta",
            "Beta",
            ScriptedBackend::with_pages(vec![Ok(page("beta", "same-id", false, None))]),
        ),
    ]);
    let runtime = tokio::runtime::Runtime::new().unwrap();
    let result = runtime
        .block_on(service.aggregate_search("term", ProviderSelection::All))
        .unwrap();
    assert_eq!(result.state, AggregateSearchState::Ok);
    assert_eq!(result.groups.len(), 2);
    assert_eq!(result.groups[0].items[0].series_id, "same-id");
    assert_eq!(result.groups[1].items[0].series_id, "same-id");
    assert_ne!(
        result.groups[0].items[0].provider_id,
        result.groups[1].items[0].provider_id
    );
}

#[test]
fn one_failed_provider_group_stays_partial_and_keeps_other_groups() {
    let (service, _) = build_service(vec![
        (
            "alpha",
            "Alpha",
            ScriptedBackend::with_pages(vec![Ok(page("alpha", "one", true, Some("route-1")))]),
        ),
        (
            "beta",
            "Beta",
            ScriptedBackend::with_pages(vec![Err(CatalogError::Transport)]),
        ),
    ]);
    let runtime = tokio::runtime::Runtime::new().unwrap();
    let result = runtime
        .block_on(service.aggregate_search("term", ProviderSelection::All))
        .unwrap();
    assert_eq!(result.state, AggregateSearchState::Partial);
    let alpha = result
        .groups
        .iter()
        .find(|group| group.provider_id == "alpha")
        .unwrap();
    assert_eq!(alpha.state, ProviderGroupState::Ok);
    assert!(alpha.next_cursor.is_some());
    let beta = result
        .groups
        .iter()
        .find(|group| group.provider_id == "beta")
        .unwrap();
    assert_eq!(beta.state, ProviderGroupState::Failed);
    assert_eq!(
        beta.error.as_ref().unwrap().code,
        ProviderError::Transport.code()
    );
    assert!(beta.error.as_ref().unwrap().retryable);
}

#[test]
fn cursor_is_bound_to_provider_query_and_advances_only_on_success() {
    let (service, backends) = build_service(vec![(
        "alpha",
        "Alpha",
        ScriptedBackend::with_pages(vec![
            Ok(page("alpha", "one", true, Some("route-1"))),
            Err(CatalogError::Transport),
            Ok(page("alpha", "two", false, None)),
        ]),
    )]);
    let runtime = tokio::runtime::Runtime::new().unwrap();
    let first = runtime
        .block_on(service.aggregate_search("term", ProviderSelection::All))
        .unwrap();
    let cursor = first.groups[0].next_cursor.clone().unwrap();
    assert!(
        runtime
            .block_on(service.continue_search("alpha", "changed", &cursor))
            .is_err()
    );
    let failed = runtime
        .block_on(service.continue_search("alpha", "term", &cursor))
        .unwrap();
    assert_eq!(failed.state, ProviderGroupState::Failed);
    assert_eq!(
        backends[0].cursors.lock().unwrap().as_slice(),
        &[None, Some("route-1".into())]
    );
    let succeeded = runtime
        .block_on(service.continue_search("alpha", "term", &cursor))
        .unwrap();
    assert_eq!(succeeded.state, ProviderGroupState::Ok);
    assert_eq!(succeeded.items[0].series_id, "two");
    assert!(
        runtime
            .block_on(service.continue_search("alpha", "term", &cursor))
            .is_err()
    );
}

#[test]
fn cursor_rejects_cross_provider_and_non_advancing_continuation() {
    let (service, _) = build_service(vec![
        (
            "alpha",
            "Alpha",
            ScriptedBackend::with_pages(vec![Ok(page("alpha", "one", true, Some("route-1")))]),
        ),
        (
            "beta",
            "Beta",
            ScriptedBackend::with_pages(vec![Ok(page("beta", "two", false, None))]),
        ),
    ]);
    let runtime = tokio::runtime::Runtime::new().unwrap();
    let result = runtime
        .block_on(service.aggregate_search("term", ProviderSelection::All))
        .unwrap();
    let cursor = result
        .groups
        .iter()
        .find(|group| group.provider_id == "alpha")
        .unwrap()
        .next_cursor
        .clone()
        .unwrap();
    assert_eq!(
        runtime
            .block_on(service.continue_search("beta", "term", &cursor))
            .unwrap_err(),
        ProviderError::InvalidCursor
    );

    let (service, _) = build_service(vec![(
        "alpha",
        "Alpha",
        ScriptedBackend::with_pages(vec![
            Ok(page("alpha", "one", true, Some("route-1"))),
            Ok(page("alpha", "two", true, Some("route-1"))),
        ]),
    )]);
    let first = runtime
        .block_on(service.aggregate_search("term", ProviderSelection::All))
        .unwrap();
    let cursor = first.groups[0].next_cursor.clone().unwrap();
    let failed = runtime
        .block_on(service.continue_search("alpha", "term", &cursor))
        .unwrap();
    assert_eq!(failed.state, ProviderGroupState::Failed);
    assert_eq!(
        failed.error.unwrap().code,
        ProviderError::InvalidData.code()
    );
}

#[test]
fn disable_excludes_new_work_but_preserves_public_metadata() {
    let (service, _) = build_service(vec![(
        "alpha",
        "Alpha",
        ScriptedBackend::with_pages(vec![Ok(page("alpha", "one", false, None))]),
    )]);
    service.set_enabled("alpha", false).unwrap();
    let listed = service.list().unwrap().providers[0].clone();
    assert!(!listed.enabled);
    assert_eq!(listed.provider_id, "alpha");
    let runtime = tokio::runtime::Runtime::new().unwrap();
    assert_eq!(
        runtime
            .block_on(
                service.aggregate_search("term", ProviderSelection::Explicit(vec!["alpha".into()]))
            )
            .unwrap()
            .state,
        AggregateSearchState::Failed
    );
    service.set_enabled("alpha", true).unwrap();
    assert_eq!(
        runtime
            .block_on(service.aggregate_search("term", ProviderSelection::All))
            .unwrap()
            .state,
        AggregateSearchState::Ok
    );
}
