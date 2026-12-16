//! Built-in Hongguo packages expose the same complete registration contract as other providers.

use hongguo_provider_hongguo::{CatalogClient, PROVIDER_ID, descriptor, registration};

#[test]
fn package_registration_owns_descriptor_catalog_playback_and_compatibility() {
    let catalog = CatalogClient::for_loopback_tests("http://127.0.0.1:9").unwrap();
    let registration = registration(catalog).unwrap();

    assert_eq!(registration.descriptor(), &descriptor());
    assert_eq!(registration.descriptor().provider_id, PROVIDER_ID);
    assert!(registration.is_default_provider());
    assert!(registration.playback().is_some());
    assert_eq!(
        registration
            .descriptor()
            .routes
            .iter()
            .map(|route| route.route_id.as_str())
            .collect::<Vec<_>>(),
        vec!["hongguo.app", "hongguo.web"]
    );

    let catalog = registration.catalog();
    assert!(catalog.supports_legacy_search());
    assert!(catalog.valid_series_id("12"));
    assert!(!catalog.valid_series_id("12a"));
    assert!(!catalog.valid_series_id("0"));
    assert_eq!(catalog.normalize_actor_id(" 42 "), Some("42".into()));
    assert_eq!(catalog.normalize_actor_id("actor"), None);
}
