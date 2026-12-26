use std::collections::BTreeSet;
use std::fs;
use std::path::{Component, Path, PathBuf};

use anyhow::{Context, Result, bail};
use regex::Regex;

pub const TARGET_ROOTS: [&str; 4] = ["shared", "desktop", "tv", "mobile"];

pub fn normalize_path(path: &str) -> String {
    let normalized = path.replace('\\', "/");
    normalized
        .strip_prefix("./")
        .unwrap_or(&normalized)
        .to_string()
}

pub fn target_root_for_path(path: &str) -> Option<&'static str> {
    let normalized = normalize_path(path);
    for package in ["app", "ui"] {
        if let Some(relative) = normalized.strip_prefix(&format!("packages/{package}/src/")) {
            return Some(
                TARGET_ROOTS
                    .iter()
                    .copied()
                    .find(|owner| relative == *owner || relative.starts_with(&format!("{owner}/")))
                    .unwrap_or("shared"),
            );
        }
    }
    TARGET_ROOTS
        .iter()
        .copied()
        .find(|owner| *owner != "shared" && normalized.starts_with(&format!("apps/{owner}/")))
}

fn source_files(directory: &Path) -> Result<Vec<PathBuf>> {
    if !directory.exists() {
        return Ok(Vec::new());
    }
    let mut files = Vec::new();
    for entry in walkdir::WalkDir::new(directory)
        .follow_links(false)
        .into_iter()
        .filter_entry(|entry| {
            !matches!(
                entry.file_name().to_str(),
                Some(".nsh" | "node_modules" | "target" | "dist")
            )
        })
    {
        let entry = entry?;
        if entry.file_type().is_file()
            && matches!(
                entry.path().extension().and_then(|value| value.to_str()),
                Some("ts" | "tsx")
            )
        {
            files.push(entry.into_path());
        }
    }
    files.sort();
    Ok(files)
}

pub fn import_specifiers(text: &str) -> Vec<String> {
    let pattern = Regex::new(
        r#"(?:\bfrom\s*|\bimport\s*(?:\(\s*)?|\bexport\s+\*\s+from\s*)['"]([^'"]+)['"]"#,
    )
    .expect("valid import regex");
    let mut result = pattern
        .captures_iter(text)
        .filter_map(|capture| capture.get(1).map(|value| value.as_str().to_string()))
        .collect::<Vec<_>>();
    // Bare side-effect imports: `import './style'`.
    let bare = Regex::new(r#"(?m)^\s*import\s+['"]([^'"]+)['"]"#).expect("valid side-effect regex");
    for capture in bare.captures_iter(text) {
        if let Some(value) = capture.get(1) {
            let value = value.as_str().to_string();
            if !result.contains(&value) {
                result.push(value);
            }
        }
    }
    result
}

fn lexical_normalize(path: &Path) -> PathBuf {
    let mut result = PathBuf::new();
    for component in path.components() {
        match component {
            Component::CurDir => {}
            Component::ParentDir => {
                if !result.pop() {
                    result.push("..");
                }
            }
            other => result.push(other.as_os_str()),
        }
    }
    result
}

fn relative_slash(base: &Path, path: &Path) -> String {
    path.strip_prefix(base)
        .unwrap_or(path)
        .to_string_lossy()
        .replace('\\', "/")
}

fn owning_package(base: &Path, path: &Path) -> Option<String> {
    let packages = base.join("packages");
    let relative = path.strip_prefix(&packages).ok()?;
    relative
        .components()
        .next()
        .and_then(|component| component.as_os_str().to_str())
        .map(str::to_string)
}

fn allowed_dependencies(package: &str) -> &'static [&'static str] {
    match package {
        "contracts" => &[],
        "core-client" => &["contracts"],
        "ui" => &[],
        "app" => &["ui", "core-client"],
        _ => &[],
    }
}

fn forbidden_runtime(specifier: &str) -> bool {
    specifier.starts_with("node:")
        || specifier == "react"
        || specifier.starts_with("react/")
        || specifier == "react-dom"
        || specifier.starts_with("react-dom/")
        || specifier.starts_with("@hongguo/")
        || specifier.starts_with("pnpm")
        || specifier.starts_with("npm:")
}

fn target_owner(base: &Path, file: &Path, specifier: &str) -> Option<String> {
    let resolved = lexical_normalize(&file.parent()?.join(specifier));
    target_root_for_path(&relative_slash(base, &resolved)).map(str::to_string)
}

fn check_file(
    base: &Path,
    file: &Path,
    package: Option<&str>,
    failures: &mut Vec<String>,
) -> Result<()> {
    let text =
        fs::read_to_string(file).with_context(|| format!("cannot read {}", file.display()))?;
    let relative_file = relative_slash(base, file);
    let current_target = target_root_for_path(&relative_file);
    for specifier in import_specifiers(&text) {
        if forbidden_runtime(&specifier) {
            let rule = if specifier.starts_with("@hongguo/") {
                "internal imports must use relative paths; @hongguo/* is retired"
            } else if specifier.starts_with("node:")
                || specifier.starts_with("npm:")
                || specifier.starts_with("pnpm")
            {
                "NSH application code cannot import Node or npm APIs"
            } else {
                "NSH application code cannot import React"
            };
            failures.push(format!(
                "{relative_file}: forbidden dependency {specifier} ({rule})"
            ));
            continue;
        }
        if !specifier.starts_with('.') {
            continue;
        }
        let resolved = lexical_normalize(&file.parent().unwrap_or(base).join(&specifier));
        if let Some(package) = package {
            let package_root = base.join("packages").join(package);
            if !resolved.starts_with(&package_root) {
                let dependency = owning_package(base, &resolved);
                let allowed = dependency
                    .as_deref()
                    .is_some_and(|dependency| allowed_dependencies(package).contains(&dependency));
                if !allowed {
                    failures.push(format!(
                        "{relative_file}: forbidden dependency {specifier} (package {package} cannot reach {})",
                        dependency.as_deref().unwrap_or("outside packages/")
                    ));
                }
            }
        } else if relative_file.starts_with("apps/") {
            let packages_root = base.join("packages");
            if resolved.starts_with(&packages_root) {
                let dependency = owning_package(base, &resolved);
                if !matches!(
                    dependency.as_deref(),
                    Some("app" | "ui" | "core-client" | "contracts")
                ) {
                    failures.push(format!(
                        "{relative_file}: forbidden dependency {specifier} (unknown product package)"
                    ));
                }
            }
        }
        if let Some(current) = current_target
            && let Some(other) = target_owner(base, file, &specifier)
        {
            let allowed = other == current || (other == "shared" && current != "shared");
            if !allowed {
                failures.push(format!(
                        "{relative_file}: forbidden target dependency {specifier} ({current} cannot import {other})"
                    ));
            }
        }
    }
    Ok(())
}

fn check_tsconfig(base: &Path, app: &str, failures: &mut Vec<String>) -> Result<()> {
    let path = base.join("apps").join(app).join("tsconfig.json");
    let text =
        fs::read_to_string(&path).with_context(|| format!("cannot read {}", path.display()))?;
    let value: serde_json::Value =
        serde_json::from_str(&text).with_context(|| format!("cannot parse {}", path.display()))?;
    if value.get("extends").and_then(serde_json::Value::as_str) != Some("./.nsh/tsconfig.json") {
        failures.push(format!(
            "apps/{app}/tsconfig.json: must extend ./.nsh/tsconfig.json"
        ));
    }
    if value
        .get("compilerOptions")
        .and_then(serde_json::Value::as_object)
        .is_some_and(|options| options.contains_key("paths") || options.contains_key("baseUrl"))
    {
        failures.push(format!(
            "apps/{app}/tsconfig.json: paths/baseUrl override NSH generated types"
        ));
    }
    for required in ["noUnusedLocals", "noUnusedParameters"] {
        if value
            .pointer(&format!("/compilerOptions/{required}"))
            .and_then(serde_json::Value::as_bool)
            != Some(true)
        {
            failures.push(format!(
                "apps/{app}/tsconfig.json: compilerOptions.{required} must be true"
            ));
        }
    }
    let includes = value
        .get("include")
        .and_then(serde_json::Value::as_array)
        .map(|items| {
            items
                .iter()
                .filter_map(serde_json::Value::as_str)
                .collect::<BTreeSet<_>>()
        })
        .unwrap_or_default();
    for required in [
        "**/*.ts",
        "**/*.tsx",
        "../../packages/*/src/**/*.ts",
        "../../packages/*/src/**/*.tsx",
        "../../packages/*/test/**/*.ts",
        "../../packages/*/test/**/*.tsx",
    ] {
        if !includes.contains(required) {
            failures.push(format!(
                "apps/{app}/tsconfig.json: include is missing {required}"
            ));
        }
    }
    let manifest = base.join("apps").join(app).join("nsh.json");
    let manifest: serde_json::Value = serde_json::from_str(&fs::read_to_string(&manifest)?)?;
    if manifest
        .pointer("/resolve/alias")
        .and_then(serde_json::Value::as_object)
        .is_some()
    {
        failures.push(format!(
            "apps/{app}/nsh.json: resolve.alias must not override NSH generated types"
        ));
    }
    Ok(())
}

pub fn check(base: &Path) -> Result<()> {
    let mut failures = Vec::new();
    for package in ["contracts", "core-client", "ui", "app"] {
        let directory = base.join("packages").join(package);
        for file in source_files(&directory)? {
            check_file(base, &file, Some(package), &mut failures)?;
        }
    }
    for app in ["desktop", "harness", "tv", "mobile"] {
        let directory = base.join("apps").join(app);
        for file in source_files(&directory)? {
            if file
                .strip_prefix(&directory)
                .is_ok_and(|path| path.starts_with("native") || path.starts_with("android"))
            {
                continue;
            }
            check_file(base, &file, None, &mut failures)?;
        }
        check_tsconfig(base, app, &mut failures)?;
    }
    for file in source_files(&base.join("packages/ui"))? {
        let _ = file;
    }
    if failures.is_empty() {
        Ok(())
    } else {
        bail!("Package boundaries failed:\n{}", failures.join("\n"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    fn resolve_source_import(file: &Path, specifier: &str) -> Option<PathBuf> {
        if !specifier.starts_with('.') {
            return None;
        }
        let candidate = lexical_normalize(&file.parent()?.join(specifier));
        let extension = candidate.extension().and_then(|value| value.to_str());
        match extension {
            Some("ts" | "tsx") => candidate.is_file().then_some(candidate),
            Some("js" | "jsx" | "mjs" | "cjs") => {
                let stem = candidate.with_extension("");
                ["ts", "tsx"]
                    .into_iter()
                    .map(|extension| stem.with_extension(extension))
                    .chain([stem.join("index.ts"), stem.join("index.tsx")])
                    .find(|path| path.is_file())
            }
            Some(_) => None,
            None => ["ts", "tsx"]
                .into_iter()
                .map(|extension| candidate.with_extension(extension))
                .chain([candidate.join("index.ts"), candidate.join("index.tsx")])
                .find(|path| path.is_file()),
        }
    }

    fn source_graph(entry: &Path) -> (BTreeSet<PathBuf>, BTreeSet<String>) {
        let mut files = BTreeSet::new();
        let mut external = BTreeSet::new();
        let mut stack = vec![entry.to_path_buf()];
        while let Some(path) = stack.pop() {
            if !files.insert(path.clone()) {
                continue;
            }
            let text = fs::read_to_string(&path).unwrap();
            for specifier in import_specifiers(&text) {
                if !specifier.starts_with('.') {
                    external.insert(specifier);
                    continue;
                }
                if let Some(source) = resolve_source_import(&path, &specifier) {
                    stack.push(source);
                    continue;
                }
                let asset = specifier.rsplit_once('.').is_some_and(|(_, extension)| {
                    matches!(
                        extension,
                        "json" | "png" | "jpg" | "jpeg" | "svg" | "css" | "webp"
                    )
                });
                assert!(
                    asset,
                    "unresolved relative source import {specifier} from {}",
                    path.display()
                );
            }
        }
        (files, external)
    }

    fn workspace() -> tempfile::TempDir {
        let dir = tempdir().unwrap();
        for package in ["contracts", "core-client", "ui", "app"] {
            fs::create_dir_all(dir.path().join("packages").join(package).join("src")).unwrap();
        }
        for app in ["desktop", "harness", "tv", "mobile"] {
            fs::create_dir_all(dir.path().join("apps").join(app)).unwrap();
            fs::write(
                dir.path().join("apps").join(app).join("tsconfig.json"),
                serde_json::json!({
                    "extends": "./.nsh/tsconfig.json",
                    "compilerOptions": {
                        "noUnusedLocals": true,
                        "noUnusedParameters": true
                    },
                    "include": [
                        "**/*.ts",
                        "**/*.tsx",
                        "../../packages/*/src/**/*.ts",
                        "../../packages/*/src/**/*.tsx",
                        "../../packages/*/test/**/*.ts",
                        "../../packages/*/test/**/*.tsx"
                    ]
                })
                .to_string(),
            )
            .unwrap();
            fs::write(
                dir.path().join("apps").join(app).join("nsh.json"),
                r#"{"name":"fixture","id":"dev.test"}"#,
            )
            .unwrap();
        }
        dir
    }

    #[test]
    fn extracts_imports_without_matching_comments_only() {
        let imports = import_specifiers(
            "import x from './a';\nexport * from '../b';\nconst y = import('./c');\nimport './d';\n",
        );
        assert!(imports.contains(&"./a".to_string()));
        assert!(imports.contains(&"../b".to_string()));
        assert!(imports.contains(&"./c".to_string()));
        assert!(imports.contains(&"./d".to_string()));
    }

    #[test]
    fn rejects_retired_aliases_node_and_react() {
        let dir = workspace();
        let file = dir.path().join("packages/ui/src/index.ts");
        for specifier in ["@hongguo/app", "node:fs", "react", "../../app/src/index"] {
            fs::write(&file, format!("import x from '{specifier}';\n")).unwrap();
            let error = check(dir.path()).unwrap_err().to_string();
            assert!(error.contains("forbidden dependency"), "{error}");
        }
    }

    #[test]
    fn enforces_package_direction() {
        let dir = workspace();
        fs::write(
            dir.path().join("packages/core-client/src/index.ts"),
            "import type { X } from '../../contracts/src/index';\n",
        )
        .unwrap();
        check(dir.path()).unwrap();
        fs::write(
            dir.path().join("packages/contracts/src/index.ts"),
            "import type { X } from '../../core-client/src/index';\n",
        )
        .unwrap();
        assert!(check(dir.path()).is_err());
    }

    #[test]
    fn enforces_target_ownership_roots() {
        let dir = workspace();
        for root in TARGET_ROOTS {
            fs::create_dir_all(dir.path().join("packages/app/src").join(root)).unwrap();
        }
        let shared = dir.path().join("packages/app/src/shared/index.ts");
        let desktop = dir.path().join("packages/app/src/desktop/index.ts");
        fs::write(&desktop, "import x from '../shared/index';\n").unwrap();
        fs::write(&shared, "export const x = 1;\n").unwrap();
        check(dir.path()).unwrap();
        fs::write(&shared, "import x from '../desktop/index';\n").unwrap();
        let error = check(dir.path()).unwrap_err().to_string();
        assert!(error.contains("forbidden target dependency"), "{error}");
    }

    #[test]
    fn mobile_composition_only_depends_on_shared_and_its_own_target() {
        let dir = workspace();
        for owner in TARGET_ROOTS {
            let path = dir.path().join("packages/app/src").join(owner);
            fs::create_dir_all(&path).unwrap();
            fs::write(path.join("index.ts"), "export const view = 1;\n").unwrap();
        }
        let mobile = dir.path().join("packages/app/src/mobile/index.ts");
        fs::write(&mobile, "import { view } from '../shared/index';\n").unwrap();
        check(dir.path()).unwrap();
        for foreign in ["desktop", "tv"] {
            fs::write(
                &mobile,
                format!("import {{ view }} from '../{foreign}/index';\n"),
            )
            .unwrap();
            assert!(
                check(dir.path())
                    .unwrap_err()
                    .to_string()
                    .contains("forbidden target dependency")
            );
        }
        fs::write(&mobile, "export const view = 1;\n").unwrap();
        fs::write(
            dir.path().join("packages/app/src/shared/index.ts"),
            "import { view } from '../mobile/index';\n",
        )
        .unwrap();
        assert!(
            check(dir.path())
                .unwrap_err()
                .to_string()
                .contains("forbidden target dependency")
        );
    }

    #[test]
    fn mobile_boundaries_cover_ui_composition_app_entries_and_unclassified_shared_sources() {
        let dir = workspace();
        for owner in ["mobile", "tv"] {
            fs::create_dir_all(dir.path().join("packages/ui/src").join(owner)).unwrap();
        }
        fs::create_dir_all(dir.path().join("packages/app/src/mobile")).unwrap();
        let mobile = dir.path().join("packages/app/src/mobile/index.ts");
        fs::write(&mobile, "import { Nav } from '../../../ui/src/mobile';\n").unwrap();
        check(dir.path()).unwrap();

        fs::write(&mobile, "import { Nav } from '../../../ui/src/tv';\n").unwrap();
        let error = check(dir.path()).unwrap_err().to_string();
        assert!(error.contains("mobile cannot import tv"), "{error}");
        fs::write(&mobile, "export const mobile = 1;\n").unwrap();

        let shared = dir.path().join("packages/ui/src/surface.ts");
        fs::write(&shared, "import { Nav } from './mobile';\n").unwrap();
        let error = check(dir.path()).unwrap_err().to_string();
        assert!(error.contains("shared cannot import mobile"), "{error}");
        fs::write(&shared, "export const surface = 1;\n").unwrap();

        fs::write(
            dir.path().join("packages/app/src/state.ts"),
            "import { App } from './mobile';\n",
        )
        .unwrap();
        let error = check(dir.path()).unwrap_err().to_string();
        assert!(error.contains("shared cannot import mobile"), "{error}");
        fs::remove_file(dir.path().join("packages/app/src/state.ts")).unwrap();

        fs::write(
            dir.path().join("apps/mobile/App.tsx"),
            "import { App } from '../../packages/app/src/desktop';\n",
        )
        .unwrap();
        let error = check(dir.path()).unwrap_err().to_string();
        assert!(error.contains("mobile cannot import desktop"), "{error}");
    }

    #[test]
    fn rejects_tsconfig_drift() {
        let dir = workspace();
        let path = dir.path().join("apps/desktop/tsconfig.json");
        let mut value: serde_json::Value =
            serde_json::from_str(&fs::read_to_string(&path).unwrap()).unwrap();
        value["compilerOptions"] = serde_json::json!({ "paths": {} });
        fs::write(&path, value.to_string()).unwrap();
        let error = check(dir.path()).unwrap_err().to_string();
        assert!(error.contains("paths/baseUrl"), "{error}");
    }

    #[test]
    fn collection_views_branch_on_scroll_owner_not_product_target() {
        let base = crate::process::root().join("packages/app/src");
        let shared = [
            "pages/collection/model.ts",
            "pages/collection/state.tsx",
            "pages/collection/lane-target.ts",
        ];
        let desktop = [
            "desktop/PosterCollection.tsx",
            "desktop/PosterPage.tsx",
            "desktop/PageScroll.tsx",
        ];
        let tv = [
            "tv/PosterCollection.tsx",
            "tv/PosterPage.tsx",
            "tv/PageFrame.tsx",
        ];
        let mut source = std::collections::BTreeMap::new();
        for path in shared.iter().chain(desktop.iter()).chain(tv.iter()) {
            let text = fs::read_to_string(base.join(path))
                .unwrap_or_else(|error| panic!("{path}: {error}"));
            source.insert(*path, text);
        }
        let target_name = Regex::new(r"\bProductTarget\b|\bprops\.target\b|\btarget=").unwrap();
        let mixed_modules =
            Regex::new(r#"['"]\.\./(?:PosterCollection|pages/PosterPage|shell/PageScroll)['"]"#)
                .unwrap();
        for (path, text) in &source {
            assert!(!target_name.is_match(text), "{path} names no target");
            assert!(
                !mixed_modules.is_match(text),
                "{path} left the mixed modules"
            );
        }
        let product_view =
            Regex::new(r#"['"]\.\.?/(?:[^'"]*/)?(?:desktop|tv)(?:/[^'"]*)?['"]"#).unwrap();
        let product_layout = Regex::new(r#"['"]\.\.?/shell/"#).unwrap();
        for path in shared {
            let text = &source[path];
            assert!(
                !product_view.is_match(text),
                "{path} reaches no product view"
            );
            assert!(
                !product_layout.is_match(text),
                "{path} owns no product layout"
            );
        }
        let viewport_collection = Regex::new(r"<CollectionViewport collection=").unwrap();
        let shared_model = Regex::new(r"createCollectionState\(").unwrap();
        for path in ["desktop/PosterCollection.tsx", "tv/PosterCollection.tsx"] {
            let text = &source[path];
            assert!(
                viewport_collection.is_match(text),
                "{path} keys its viewport by collection"
            );
            assert!(
                shared_model.is_match(text),
                "{path} uses the one shared model"
            );
        }
        assert!(
            source["desktop/PosterCollection.tsx"].contains(r#"viewport="parent""#)
                || source["desktop/PosterCollection.tsx"].contains("viewport='parent'")
        );
        assert!(
            source["tv/PosterCollection.tsx"].contains(r#"viewport={page() ? 'parent' : 'own'}"#)
        );
        assert!(
            source["tv/PosterCollection.tsx"]
                .contains(r#"onScroll={page() ? undefined : state.capture}"#)
        );
        assert!(
            Regex::new(r"measureTarget:\s*\(card, list\)\s*=>\s*measureLaneTarget")
                .unwrap()
                .is_match(&source["tv/PosterCollection.tsx"])
        );
        assert!(
            Regex::new(r"<CollectionRow[\s\S]+onCardFocus=\{onCardFocus\}")
                .unwrap()
                .is_match(&source["tv/PosterCollection.tsx"])
        );
        assert!(
            Regex::new(r"pagination\?\.onCardFocus\(remaining, shelf\(\) \? 3 : rowSize\(\) \* 2, restore\)")
                .unwrap()
                .is_match(&source["tv/PosterCollection.tsx"])
        );
        let model_must_not =
            Regex::new(r"\bBrowsePagination\b|\bcollectionTargetVisible\b|\boptions\.viewport\b")
                .unwrap();
        assert!(!model_must_not.is_match(&source["pages/collection/model.ts"]));
        let desktop_must_not = Regex::new(r"\bmeasureTarget\b|\bonCardFocus\b").unwrap();
        assert!(!desktop_must_not.is_match(&source["desktop/PosterCollection.tsx"]));
        assert!(source["desktop/PosterPage.tsx"].contains("<PosterCollection"));
        assert!(source["desktop/PosterPage.tsx"].contains("resetKey={props.collection}"));
        assert!(source["tv/PosterPage.tsx"].contains("<PosterCollection"));
    }

    #[test]
    fn production_app_entries_reach_every_target_wrapper_and_stay_isolated() {
        let base = crate::process::root().to_path_buf();
        let app_source = base.join("packages/app/src");
        let (desktop, desktop_external) = source_graph(&base.join("apps/desktop/App.tsx"));
        let (tv, tv_external) = source_graph(&base.join("apps/tv/App.tsx"));
        let (mobile, mobile_external) = source_graph(&base.join("apps/mobile/App.tsx"));
        let (fixture, _) = source_graph(&base.join("apps/tv/HttpFixture.tsx"));

        let products = [(&desktop, "desktop"), (&tv, "tv"), (&mobile, "mobile")];
        for (graph, target) in products {
            for (_, other) in products {
                if target == other {
                    continue;
                }
                let forbidden = app_source.join(other);
                let found = graph
                    .iter()
                    .filter(|path| path.starts_with(&forbidden))
                    .collect::<Vec<_>>();
                assert!(
                    found.is_empty(),
                    "{target} must not reach {other} composition: {found:?}"
                );
            }
        }
        for package in ["contracts", "core-client", "ui", "app"] {
            let tests = base.join("packages").join(package).join("test");
            for (graph, label) in products {
                assert!(
                    graph.iter().all(|path| !path.starts_with(&tests)),
                    "{label} must not reach {package} tests"
                );
            }
        }
        assert!(!desktop_external.contains("hongguo-tv/native"));
        assert!(!desktop_external.contains("nsh/mobile"));
        assert!(!tv_external.contains("hongguo-desktop/native"));
        assert!(!tv_external.contains("nsh/desktop"));
        assert!(mobile_external.contains("hongguo-mobile/native"));
        assert!(!mobile_external.contains("hongguo-desktop/native"));
        assert!(!mobile_external.contains("hongguo-tv/native"));
        assert!(!mobile_external.contains("nsh/desktop"));
        for required in [
            "App",
            "Pages",
            "shell",
            "Browse",
            "Home",
            "Discover",
            "Search",
            "Detail",
            "Actor",
            "Player",
            "Settings",
            "Library",
            "Mine",
            "Rankings",
            "Calendar",
            "LoginDialog",
        ] {
            let path = app_source.join("mobile").join(format!("{required}.tsx"));
            assert!(
                mobile.contains(&path),
                "Mobile must reach {}",
                path.display()
            );
        }

        for (graph, target) in [(&desktop, "desktop"), (&tv, "tv")] {
            for required in [
                base.join("apps").join(target).join("updates.ts"),
                app_source.join(target).join("navigation.ts"),
                app_source.join("pages/account/page-state.ts"),
                app_source.join("pages/settings/account.tsx"),
                app_source.join("account-state.ts"),
                app_source.join("settings.ts"),
            ] {
                assert!(
                    graph.contains(&required),
                    "{target} must reach {}",
                    required.display()
                );
            }
            for wrapper in [
                "Detail",
                "Actor",
                "Player",
                "Settings",
                "account/LoginDialog",
                "settings/content",
                "settings/appearance",
                "settings/playback",
                "settings/updates",
                "settings/diagnostics",
            ] {
                let path = app_source.join(target).join(format!("{wrapper}.tsx"));
                assert!(
                    graph.contains(&path),
                    "{target} must reach its {wrapper} wrapper: {}",
                    path.display()
                );
            }
            for retired in [
                "pages/Account.tsx",
                "pages/SettingsPage.tsx",
                "pages/Actor.tsx",
                "pages/PosterPage.tsx",
                "pages/Detail.tsx",
                "PosterCollection.tsx",
                "shell/PageScroll.tsx",
                "pages/account/login-dialog.tsx",
                "pages/settings/appearance.tsx",
                "pages/settings/playback.tsx",
                "pages/settings/updates.tsx",
                "pages/settings/diagnostics.tsx",
            ] {
                assert!(
                    !graph.contains(&app_source.join(retired)),
                    "{target} must not reach retired {retired}"
                );
            }
        }

        assert!(
            fixture.contains(&base.join("apps/tv/focus.ts")),
            "TV HTTP fixture keeps its focus adapter"
        );
        assert!(
            fixture
                .iter()
                .all(|path| !path.starts_with(app_source.join("desktop"))),
            "TV HTTP fixture must not reach desktop composition"
        );

        let (public_api, _) = source_graph(&app_source.join("index.tsx"));
        assert!(
            public_api.iter().all(|path| {
                !path.starts_with(app_source.join("desktop"))
                    && !path.starts_with(app_source.join("tv"))
            }),
            "the root app API must not reach product pages"
        );
    }
}
