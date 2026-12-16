//! Static guard: `hongguo-core` contains wire contracts, never runtime implementations.
use std::{
    collections::BTreeSet,
    fs,
    path::{Path, PathBuf},
};

const FORBIDDEN_DEPENDENCIES: &[&str] = &[
    "reqwest",
    "rusqlite",
    "ring",
    "rustls",
    "tokio",
    "axum",
    "hongguo-library",
    "hongguo-media",
    "hongguo-network",
    "hongguo-provider-hongguo",
    "hongguo-provider-host",
    "hongguo-provider-plugin",
    "hongguo-provider-runtime",
    "hongguo-radar",
    "hongguo-watch-statistics",
];

const ALLOWED_DEPENDENCIES: &[&str] = &["serde", "serde_json", "utoipa"];
const ALLOWED_CORE_FUNCTIONS: &[&str] =
    &["fn seconds<'de, D: serde::Deserializer<'de>>(de: D) -> Result<f64, D::Error>"];
const FORBIDDEN_SOURCE_MARKERS: &[&str] = &[
    "fqnovel",
    "hongguoduanju",
    "api5-",
    "\"cell_id\"",
    "\"tab_type\"",
    "\"filter_ids\"",
    "\"selected_items\"",
    "\"1003\"",
    "DEFAULT_CELL",
    "FeedChannel",
    "validate_detail",
    "valid_reservation_id",
    "hongguo",
    "ByteRange",
    "normalize_keyword",
    "compact_drama",
    "validate_drama",
    "valid_time",
    "LibraryError",
    "default_provider_id",
    "normalize_provider_id",
    "DEFAULT_PROVIDER_ID",
    "LEGACY_PROVIDER_ID",
    "CatalogBackend",
    "CatalogError",
    "PlaybackRequest",
    "PlaybackError",
    "AccountError",
    "ProviderError",
    "ProviderSelection",
    "valid_provider_id",
    "valid_native_id",
];

#[test]
fn core_manifest_contains_only_contract_dependencies() {
    let manifest = fs::read_to_string(Path::new(env!("CARGO_MANIFEST_DIR")).join("Cargo.toml"))
        .expect("core manifest");
    let dependencies = manifest
        .split("[dependencies]")
        .nth(1)
        .and_then(|rest| rest.split("\n[").next())
        .expect("core dependencies");
    let names = dependencies
        .lines()
        .map(str::trim)
        .filter(|line| !line.is_empty() && !line.starts_with('#'))
        .map(|line| line.split(['.', ' ', '=']).next().expect("dependency name"))
        .collect::<BTreeSet<_>>();
    let allowed = ALLOWED_DEPENDENCIES
        .iter()
        .copied()
        .collect::<BTreeSet<_>>();
    assert_eq!(names, allowed);
    for forbidden in FORBIDDEN_DEPENDENCIES {
        assert!(
            !names.contains(forbidden),
            "core must not depend on implementation crate {forbidden}"
        );
    }
}

#[test]
fn core_has_no_implementation_modules_or_upstream_hosts() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("src");
    for relative in [
        "http.rs",
        "diagnostic.rs",
        "radar",
        "media.rs",
        "watch_statistics.rs",
        "media/mp4.rs",
        "media/store.rs",
        "account/passport",
        "account/service.rs",
        "account/persistence.rs",
        "account/sync.rs",
        "catalog/client.rs",
        "catalog/parse.rs",
        "catalog/directory.rs",
        "library/store.rs",
        "library/sync.rs",
        "library/migration.rs",
        "library/favorites.rs",
        "library/guest_import.rs",
        "playback/identity.rs",
        "playback/provider.rs",
        "playback/service.rs",
        "playback/sign.rs",
        "providers/network.rs",
    ] {
        assert!(
            !root.join(relative).exists(),
            "implementation path must live outside core: src/{relative}"
        );
    }

    for file in rust_files(&root) {
        let source = fs::read_to_string(&file).expect("core source");
        assert!(
            !source.contains("http://") && !source.contains("https://"),
            "core must not contain upstream URLs: {}",
            file.display()
        );
        assert!(
            !source.contains("impl "),
            "core must not contain inherent or trait implementations: {}",
            file.display()
        );
        assert!(
            !source.contains("pub fn "),
            "core must not export executable helpers: {}",
            file.display()
        );
        assert!(
            !source.contains("trait "),
            "core must not declare a runtime SPI trait: {}",
            file.display()
        );
        let function_count = source.matches("fn ").count();
        let allowed_count = ALLOWED_CORE_FUNCTIONS
            .iter()
            .filter(|signature| source.contains(**signature))
            .count();
        assert_eq!(
            function_count,
            allowed_count,
            "core functions must be reviewed wire deserializers: {}",
            file.display()
        );
        for marker in FORBIDDEN_SOURCE_MARKERS {
            assert!(
                !source.contains(marker),
                "core must not contain provider implementation marker {marker}: {}",
                file.display()
            );
        }
    }
}

fn rust_files(root: &Path) -> Vec<PathBuf> {
    let mut files = Vec::new();
    let mut pending = vec![root.to_owned()];
    while let Some(directory) = pending.pop() {
        for entry in fs::read_dir(directory).expect("core source directory") {
            let path = entry.expect("core source entry").path();
            if path.is_dir() {
                pending.push(path);
            } else if path.extension().is_some_and(|extension| extension == "rs") {
                files.push(path);
            }
        }
    }
    files
}
