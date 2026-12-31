use std::collections::BTreeSet;
use std::fs;
use std::path::{Path, PathBuf};

use anyhow::{Context, Result, bail};
use regex::Regex;
use serde_json::Value;

use crate::cli::WorkflowsArgs;
use crate::process::root;
use crate::tool_manifest::tools_manifest;

pub const REQUIRED_CI_JOBS: [&str; 9] = [
    "checks",
    "rust",
    "workspace",
    "entry",
    "macos-queue",
    "android",
    "ui",
    "mobile",
    "status-web",
];

fn yaml_files(directory: &Path) -> Result<Vec<PathBuf>> {
    let mut files = Vec::new();
    if !directory.exists() {
        return Ok(files);
    }
    for entry in
        fs::read_dir(directory).with_context(|| format!("cannot read {}", directory.display()))?
    {
        let path = entry?.path();
        if path.is_file()
            && matches!(
                path.extension().and_then(|value| value.to_str()),
                Some("yml" | "yaml")
            )
        {
            files.push(path);
        }
    }
    files.sort();
    Ok(files)
}

fn parse_yaml(path: &Path) -> Result<Value> {
    let text =
        fs::read_to_string(path).with_context(|| format!("cannot read {}", path.display()))?;
    serde_saphyr::from_str(&text).with_context(|| format!("cannot parse YAML {}", path.display()))
}

fn collect_uses<'a>(value: &'a Value, output: &mut Vec<&'a str>) {
    match value {
        Value::Object(mapping) => {
            for (key, value) in mapping {
                if key == "uses"
                    && let Some(uses) = value.as_str()
                {
                    output.push(uses);
                }
                collect_uses(value, output);
            }
        }
        Value::Array(sequence) => {
            for value in sequence {
                collect_uses(value, output);
            }
        }
        _ => {}
    }
}

fn is_pinned_uses(value: &str) -> bool {
    if value.starts_with("./") {
        return true;
    }
    let Some((_, reference)) = value.rsplit_once('@') else {
        return false;
    };
    reference.len() == 40
        && reference
            .chars()
            .all(|character| character.is_ascii_hexdigit())
}

fn contains_node_command(value: &str) -> bool {
    let pattern = Regex::new(r"(?i)\b(node|npm|pnpm|npx)\b").expect("node regex");
    pattern.is_match(value)
}

fn scan_node_references(value: &Value, path: &str, failures: &mut Vec<String>) {
    match value {
        Value::Object(mapping) => {
            for (key, value) in mapping {
                let key_name = key.as_str();
                if matches!(
                    key_name,
                    "node-version" | "node-version-file" | "package-manager-cache"
                ) {
                    failures.push(format!(
                        "{path}: product job uses Node setting `{key_name}`"
                    ));
                }
                if key_name == "uses"
                    && let Some(uses) = value.as_str()
                    && (uses.contains("setup-node") || uses.contains("setup-pnpm"))
                {
                    failures.push(format!("{path}: product job uses `{uses}`"));
                }
                if matches!(key_name, "run" | "with" | "uses") {
                    scan_node_strings(value, path, failures);
                }
                scan_node_references(value, path, failures);
            }
        }
        Value::Array(sequence) => {
            for value in sequence {
                scan_node_references(value, path, failures);
            }
        }
        _ => {}
    }
}

fn scan_node_strings(value: &Value, path: &str, failures: &mut Vec<String>) {
    match value {
        Value::String(text) => {
            if contains_node_command(text) {
                failures.push(format!(
                    "{path}: product job references Node/pnpm in `{}`",
                    text.lines().next().unwrap_or(text)
                ));
            }
        }
        Value::Array(sequence) => {
            for value in sequence {
                scan_node_strings(value, path, failures);
            }
        }
        Value::Object(mapping) => {
            for value in mapping.values() {
                scan_node_strings(value, path, failures);
            }
        }
        _ => {}
    }
}

fn permissions_valid(value: &Value) -> bool {
    match value {
        Value::String(permission) => permission != "write-all",
        Value::Object(mapping) => mapping
            .values()
            .all(|value| value.as_str() != Some("write-all")),
        _ => false,
    }
}

fn check_permissions(path: &Path, document: &Value, failures: &mut Vec<String>) {
    let Some(mapping) = document.as_object() else {
        failures.push(format!(
            "{}: workflow must be a YAML mapping",
            path.display()
        ));
        return;
    };
    match mapping.get("permissions") {
        Some(permissions) if permissions_valid(permissions) => {}
        Some(_) => failures.push(format!(
            "{}: workflow permissions must not use write-all",
            path.display()
        )),
        None => failures.push(format!(
            "{}: workflow must declare default permissions",
            path.display()
        )),
    }
}

fn check_action_pins(path: &Path, document: &Value, failures: &mut Vec<String>) {
    let mut uses = Vec::new();
    collect_uses(document, &mut uses);
    for value in uses {
        if !is_pinned_uses(value) {
            failures.push(format!(
                "{}: remote action `{value}` must be pinned to a 40-character commit SHA",
                path.display()
            ));
        }
    }
}

fn job_entries(document: &Value) -> Result<Vec<(String, &Value)>> {
    let jobs = document
        .get("jobs")
        .and_then(Value::as_object)
        .ok_or_else(|| anyhow::anyhow!("workflow has no jobs mapping"))?;
    Ok(jobs
        .iter()
        .map(|(name, value)| (name.clone(), value))
        .collect())
}

fn check_node_free_jobs(path: &Path, document: &Value, failures: &mut Vec<String>) -> Result<()> {
    let file = path
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or("");
    for (name, job) in job_entries(document)? {
        let allowed = (file == "ci.yml" && name == "status-web") || file == "site.yml";
        if allowed {
            continue;
        }
        let location = format!("{file}:{name}");
        scan_node_references(job, &location, failures);
    }
    Ok(())
}

fn job_run_text(job: &Value) -> String {
    let mut runs = Vec::new();
    fn collect(value: &Value, runs: &mut Vec<String>) {
        match value {
            Value::Object(mapping) => {
                for (key, value) in mapping {
                    if key == "run"
                        && let Some(run) = value.as_str()
                    {
                        runs.push(run.to_string());
                    }
                    collect(value, runs);
                }
            }
            Value::Array(sequence) => {
                for value in sequence {
                    collect(value, runs);
                }
            }
            _ => {}
        }
    }
    collect(job, &mut runs);
    runs.join("\n")
}

fn check_ci_contract(path: &Path, document: &Value, failures: &mut Vec<String>) -> Result<()> {
    let jobs = job_entries(document)?;
    let names = jobs
        .iter()
        .map(|(name, _)| name.clone())
        .collect::<BTreeSet<_>>();
    for required in REQUIRED_CI_JOBS.iter().chain(["required"].iter()) {
        if !names.contains(*required) {
            failures.push(format!(
                "{}: required CI job `{required}` is missing",
                path.display()
            ));
        }
    }
    let Some((_, required_job)) = jobs.iter().find(|(name, _)| name == "required") else {
        return Ok(());
    };
    let run = job_run_text(required_job);
    if !run.contains("cargo xtask ci gate") {
        failures.push(format!(
            "{}: required job must run `cargo xtask ci gate`",
            path.display()
        ));
    }
    if run.to_ascii_lowercase().contains("python") {
        failures.push(format!(
            "{}: required job must not contain inline Python",
            path.display()
        ));
    }
    let needs = required_job.get("needs");
    let needs_values = match needs {
        Some(Value::String(value)) => vec![value.as_str()],
        Some(Value::Array(values)) => values.iter().filter_map(Value::as_str).collect(),
        _ => Vec::new(),
    };
    for job in REQUIRED_CI_JOBS {
        if !needs_values.contains(&job) {
            failures.push(format!(
                "{}: required job must depend on `{job}`",
                path.display()
            ));
        }
    }
    let Some((_, checks_job)) = jobs.iter().find(|(name, _)| name == "checks") else {
        return Ok(());
    };
    let checks = job_run_text(checks_job);
    for command in [
        "cargo xtask fmt --check",
        "cargo xtask lint",
        "cargo xtask codegen --check",
        "cargo xtask deps check",
        "cargo xtask release check",
        "cargo xtask workflows --check",
    ] {
        if !checks.contains(command) {
            failures.push(format!(
                "{}: checks job must run `{command}`",
                path.display()
            ));
        }
    }
    let Some((_, status_web)) = jobs.iter().find(|(name, _)| name == "status-web") else {
        return Ok(());
    };
    let status_run = job_run_text(status_web);
    if !status_run.contains("services/status/web/.node-version") {
        failures.push(format!(
            "{}: status-web must read services/status/web/.node-version",
            path.display()
        ));
    }
    if !status_run.contains("node --test services/status/web/test/*.test.mjs") {
        failures.push(format!(
            "{}: status-web must run `node --test services/status/web/test/*.test.mjs`",
            path.display()
        ));
    }
    Ok(())
}

fn check_site_contract(path: &Path, document: &Value, failures: &mut Vec<String>) -> Result<()> {
    let mut text = String::new();
    fn collect_runs(value: &Value, output: &mut Vec<String>) {
        match value {
            Value::Object(mapping) => {
                for (key, value) in mapping {
                    if key == "run"
                        && let Some(run) = value.as_str()
                    {
                        output.push(run.to_string());
                    }
                    collect_runs(value, output);
                }
            }
            Value::Array(sequence) => {
                for value in sequence {
                    collect_runs(value, output);
                }
            }
            _ => {}
        }
    }
    let mut runs = Vec::new();
    collect_runs(document, &mut runs);
    text.push_str(&runs.join("\n"));
    let source = fs::read_to_string(path)?;
    for forbidden in ["pnpm-workspace.yaml", "pnpm-lock.yaml"] {
        // Site-local cache inputs are allowed; bare/root references must still be rejected,
        // including when the workflow also contains a valid site-local reference.
        let without_site_paths = source.replace(&format!("apps/site/{forbidden}"), "");
        if without_site_paths.contains(forbidden) {
            failures.push(format!(
                "{}: site workflow must not depend on root `{forbidden}`",
                path.display()
            ));
        }
    }
    for required in ["apps/site", "fetch:releases", "check", "test", "build"] {
        if !text.contains(required) {
            failures.push(format!(
                "{}: site workflow must run `{required}` inside apps/site",
                path.display()
            ));
        }
    }
    let has_working_directory =
        source.contains("working-directory: apps/site") || source.contains("cd apps/site");
    if !has_working_directory {
        failures.push(format!(
            "{}: site workflow must run from apps/site",
            path.display()
        ));
    }
    Ok(())
}

fn check_actions(base: &Path, failures: &mut Vec<String>) -> Result<()> {
    let directory = base.join(".github/actions");
    if !directory.exists() {
        return Ok(());
    }
    if directory.join("setup-pnpm").exists() {
        failures
            .push(".github/actions/setup-pnpm: the root pnpm setup action is retired".to_string());
    }
    let mut action_files = Vec::new();
    for entry in fs::read_dir(&directory)? {
        let entry = entry?;
        if entry.file_type()?.is_dir() {
            let action = entry.path().join("action.yml");
            if action.is_file() {
                action_files.push(action);
            }
        }
    }
    action_files.sort();
    for action in action_files {
        let document = parse_yaml(&action)?;
        let name = action
            .parent()
            .and_then(Path::file_name)
            .and_then(|value| value.to_str())
            .unwrap_or("action");
        let mut references = Vec::new();
        scan_node_references(
            &document,
            &format!(".github/actions/{name}"),
            &mut references,
        );
        if name != "setup-nsh" {
            failures.extend(references);
        }
        check_action_pins(&action, &document, failures);
    }
    Ok(())
}

fn check_version_drift(base: &Path, failures: &mut Vec<String>) -> Result<()> {
    let manifest = tools_manifest(base)?;
    let workflow_dir = base.join(".github/workflows");
    for path in yaml_files(&workflow_dir)? {
        let file = path
            .file_name()
            .and_then(|value| value.to_str())
            .unwrap_or("");
        let text = fs::read_to_string(&path)?;
        for (name, spec) in &manifest.tools {
            if name == "git-cliff" && file == "release-publish.yml" {
                continue;
            }
            if text.contains(&spec.version) {
                failures.push(format!(
                    "{file}: hardcodes {name} version {}; read it through xtask/tools.json",
                    spec.version
                ));
            }
        }
    }
    Ok(())
}

pub fn check(base: &Path) -> Result<()> {
    let mut failures = Vec::new();
    let workflow_dir = base.join(".github/workflows");
    let workflows = yaml_files(&workflow_dir)?;
    if workflows.is_empty() {
        bail!("no workflow files found in {}", workflow_dir.display());
    }
    for path in workflows {
        let document = parse_yaml(&path)?;
        check_permissions(&path, &document, &mut failures);
        check_action_pins(&path, &document, &mut failures);
        check_node_free_jobs(&path, &document, &mut failures)?;
        let file = path
            .file_name()
            .and_then(|value| value.to_str())
            .unwrap_or("");
        if file == "ci.yml" {
            check_ci_contract(&path, &document, &mut failures)?;
        }
        if file == "site.yml" {
            check_site_contract(&path, &document, &mut failures)?;
        }
    }
    check_actions(base, &mut failures)?;
    check_version_drift(base, &mut failures)?;

    if failures.is_empty() {
        Ok(())
    } else {
        bail!("Workflow checks failed:\n{}", failures.join("\n"))
    }
}

pub fn run(args: WorkflowsArgs) -> Result<()> {
    if !args.check {
        bail!("workflows requires --check");
    }
    check(root())?;
    println!("Workflow checks passed");
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn action_pins_require_full_commit_sha() {
        assert!(is_pinned_uses("./.github/actions/setup-nsh"));
        assert!(is_pinned_uses(
            "actions/checkout@1af3b93b6815bc44a9784bd300feb67ff0d1eeb3"
        ));
        assert!(!is_pinned_uses("actions/checkout@v6"));
        assert!(!is_pinned_uses("actions/checkout"));
    }

    fn site_contract_failures(reference: &str) -> Vec<String> {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("site.yml");
        let source = format!(
            "jobs:\n  build:\n    steps:\n      - run: cd apps/site && pnpm fetch:releases && pnpm check && pnpm test && pnpm build\n      - with:\n          cache-dependency-path: {reference}\n"
        );
        fs::write(&path, &source).unwrap();
        let document = serde_saphyr::from_str(&source).unwrap();
        let mut failures = Vec::new();
        check_site_contract(&path, &document, &mut failures).unwrap();
        failures
    }

    #[test]
    fn site_contract_allows_site_scoped_dependency_cache_inputs() {
        for reference in ["apps/site/pnpm-lock.yaml", "apps/site/pnpm-workspace.yaml"] {
            let failures = site_contract_failures(reference);
            assert!(failures.is_empty(), "{reference}: {failures:?}");
        }
    }

    #[test]
    fn site_contract_still_rejects_root_dependency_cache_inputs() {
        for reference in [
            "pnpm-lock.yaml",
            "./pnpm-lock.yaml",
            "$GITHUB_WORKSPACE/pnpm-lock.yaml",
            "pnpm-workspace.yaml",
            "apps/site/pnpm-lock.yaml,pnpm-lock.yaml",
        ] {
            let failures = site_contract_failures(reference);
            assert!(
                failures
                    .iter()
                    .any(|failure| failure.contains("must not depend on root")),
                "{reference}: {failures:?}"
            );
        }
    }

    #[test]
    fn node_command_detection_uses_word_boundaries() {
        assert!(contains_node_command("pnpm install"));
        assert!(contains_node_command("node --test x.mjs"));
        assert!(!contains_node_command("nodes and components"));
    }

    #[test]
    fn permissions_reject_write_all() {
        assert!(permissions_valid(
            &serde_saphyr::from_str("contents: read").unwrap()
        ));
        assert!(!permissions_valid(
            &serde_saphyr::from_str("write-all").unwrap()
        ));
    }

    #[test]
    fn supply_chain_workflows_keep_secret_scan_sbom_and_provenance() {
        let base = crate::process::root();
        let ci = fs::read_to_string(base.join(".github/workflows/ci.yml")).unwrap();
        let job = |name: &str, next: &str| {
            let start = ci
                .find(&format!("\n  {name}:\n"))
                .unwrap_or_else(|| panic!("ci.yml must define `{name}`"));
            let rest = &ci[start..];
            let end = rest
                .find(&format!("\n  {next}:\n"))
                .unwrap_or_else(|| panic!("ci.yml must define `{next}` after `{name}`"));
            &rest[..end]
        };
        // Scope selection, the credential scan and the supply-chain policy ride the existing
        // fast/Ubuntu gates instead of paying for their own runner startups.
        let checks = job("checks", "workspace");
        assert!(checks.contains("run: cargo xtask ci jobs"));
        assert!(checks.contains(
            "gitleaks/gitleaks-action@e0c47f4f8be36e29cdc102c57e68cb5cbf0e8d1e # v3.0.0"
        ));
        assert!(checks.contains("cargo xtask tools version gitleaks"));
        let workspace = job("workspace", "entry");
        assert!(workspace.contains("cargo xtask security"));
        let release =
            fs::read_to_string(base.join(".github/workflows/release-publish.yml")).unwrap();
        assert!(release.contains("\n  sbom:\n"));
        assert!(
            release
                .contains("anchore/sbom-action@dfcb83b97731532d72be422cbc51ee64adb6fd56 # v0.24.4")
        );
        assert!(release.contains(
            "actions/attest-build-provenance@4d101475d8b20a2381f78447822ac1eab6504dd8 # v4.2.2"
        ));
        assert!(release.contains(
            "needs: [desktop-manifest, tv, mobile, status, sbom, secrets, release-notes]"
        ));
        let gitleaks = fs::read_to_string(base.join(".gitleaks.toml")).unwrap();
        assert!(gitleaks.contains("[extend]\nuseDefault = true"));
        assert!(!gitleaks.contains("**"));
        for file in [
            "contracts/fixtures/playback/device-crypto.json",
            "crates/core/src/account/passport/fixtures/passport-device-vector.json",
            "crates/provider-hongguo/src/account/passport/fixtures/passport-device-vector.json",
        ] {
            assert!(
                gitleaks.contains(&file.replace('.', "\\.")),
                "gitleaks allowlist must name {file}"
            );
        }
    }

    #[test]
    fn release_workflow_builds_and_uploads_desktop_deltas() {
        let base = crate::process::root();
        let publish =
            fs::read_to_string(base.join(".github/workflows/release-publish.yml")).unwrap();
        for needle in [
            "id: previous-desktop",
            "gh release view \"$previous\"",
            "gh release download \"$previous\"",
            "--previous-dir \"$PREVIOUS_DESKTOP_DIR\"",
            "desktop_patches=(\"$desktop\"/*.patch)",
            "\"${desktop_patches[@]}\" \\",
        ] {
            assert!(
                publish.contains(needle),
                "release-publish.yml is missing {needle:?}"
            );
        }
    }

    #[test]
    fn ci_ui_and_mobile_jobs_keep_scope_and_cache_contracts() {
        let base = crate::process::root();
        let ci = fs::read_to_string(base.join(".github/workflows/ci.yml")).unwrap();
        assert!(ci.contains("apps/harness/target/describe"));
        assert!(ci.contains("key: ui-nsh-v5-${{ runner.os }}-"));
        assert!(ci.contains("restore-keys: ui-nsh-v5-${{ runner.os }}-"));
        assert!(ci.contains("ui test --target desktop-tv"));
        assert!(ci.contains("ui test --target desktop\n"));
        assert!(ci.contains("ui test --target tv\n"));
        assert!(ci.contains("ui test --target mobile"));
        assert!(ci.contains("if: needs.checks.outputs.rust != 'true'"));
    }

    fn ci_steps(document: &Value, job: &str) -> Vec<Value> {
        document["jobs"][job]["steps"]
            .as_array()
            .unwrap_or_else(|| panic!("{job} steps"))
            .clone()
    }

    fn native_cache(steps: &[Value]) -> &Value {
        let caches = steps
            .iter()
            .filter(|step| {
                step["uses"]
                    .as_str()
                    .is_some_and(|uses| uses.starts_with("Swatinem/rust-cache@"))
            })
            .collect::<Vec<_>>();
        assert_eq!(caches.len(), 1, "one native cache per job");
        caches[0]
    }

    #[test]
    fn ci_workspace_cache_namespaces_and_writers() {
        let document = parse_yaml(&root().join(".github/workflows/ci.yml")).unwrap();
        let master = "${{ github.ref == 'refs/heads/master' }}";
        for (job, key, paths) in [
            (
                "workspace",
                "workspace-v3-ubuntu-24.04",
                vec![
                    "desktop/target",
                    "tv/target",
                    "mobile/target/describe",
                    "harness/target/describe",
                ],
            ),
            ("ui", "v2-ubuntu-24.04", vec!["desktop/target", "tv/target"]),
            (
                "mobile",
                "v2-ubuntu-24.04",
                vec!["mobile/target", "harness/target"],
            ),
        ] {
            let steps = ci_steps(&document, job);
            let cache = native_cache(&steps);
            assert!(cache.get("if").is_none(), "{job} cache must always restore");
            let config = &cache["with"];
            assert_eq!(config["shared-key"], key, "{job} namespace");
            assert_eq!(config["save-if"], master, "{job} writer");
            let actual = config["cache-directories"]
                .as_str()
                .unwrap()
                .lines()
                .collect::<Vec<_>>();
            let expected = paths
                .iter()
                .map(|path| format!("${{{{ github.workspace }}}}/apps/{path}"))
                .collect::<Vec<_>>();
            // Exact paths also reject whole new targets, .nsh, and global directories.
            assert_eq!(actual, expected, "{job} cache directories");
        }
        let ui = ci_steps(&document, "ui");
        let harness = ui
            .iter()
            .find(|step| {
                step["with"]["key"]
                    .as_str()
                    .is_some_and(|key| key.starts_with("ui-nsh-v5-"))
            })
            .expect("UI-specific v5 cache");
        assert_eq!(
            harness["with"]["key"],
            "ui-nsh-v5-${{ runner.os }}-${{ hashFiles('Cargo.lock', '.nsh-version', 'rust-toolchain.toml', 'apps/harness/nsh.lock', 'apps/harness/native/**') }}"
        );
        assert_eq!(
            harness["with"]["restore-keys"],
            "ui-nsh-v5-${{ runner.os }}-"
        );
        assert_eq!(
            harness["with"]["path"]
                .as_str()
                .unwrap()
                .lines()
                .collect::<Vec<_>>(),
            [
                "apps/harness/target/describe",
                "apps/harness/target/debug/deps",
                "apps/harness/target/debug/build",
                "apps/harness/target/debug/.fingerprint",
                "apps/harness/target/debug/nsh-app-*",
            ]
        );
        let entry = ci_steps(&document, "entry");
        let restore = entry
            .iter()
            .find(|step| step["id"] == "desktop-target")
            .unwrap();
        let save = entry
            .iter()
            .find(|step| step["name"] == "Save macOS desktop target cache")
            .unwrap();
        assert_eq!(
            restore["with"]["path"],
            "${{ github.workspace }}/apps/desktop/target"
        );
        assert_eq!(
            restore["if"],
            "matrix.target == 'desktop' && matrix.os == 'macos-15' && steps.desktop-pr-target.outputs.cache-hit != 'true'"
        );
        assert_eq!(
            restore["uses"],
            "actions/cache/restore@0057852bfaa89a56745cba8c7296529d2fc39830"
        );
        assert_eq!(
            restore["with"]["key"],
            "macos-desktop-target-v2-${{ hashFiles('Cargo.lock', 'rust-toolchain.toml', '.nsh-version', 'apps/desktop/native/**', 'apps/desktop/nsh.json', 'apps/desktop/nsh.lock', 'crates/**') }}"
        );
        assert_eq!(
            restore["with"]["restore-keys"],
            "macos-desktop-target-v2-\nmacos-desktop-target-\n"
        );
        assert_eq!(
            save["uses"],
            "actions/cache/save@0057852bfaa89a56745cba8c7296529d2fc39830"
        );
        assert_eq!(save["continue-on-error"], true);
        assert_eq!(
            save["with"],
            serde_json::json!({"path": restore["with"]["path"], "key": restore["with"]["key"]})
        );
        assert_eq!(
            save["if"],
            "matrix.target == 'desktop' && matrix.os == 'macos-15' && github.ref == 'refs/heads/master' && steps.desktop-target.outputs.cache-hit != 'true' && steps.titlebar.outcome == 'success'"
        );
        let host = entry.iter().find(|step| step["id"] == "titlebar").unwrap();
        assert_eq!(
            host["run"],
            "set -euo pipefail\nrm -f apps/desktop/target/debug/nsh-app-*-macos-host*\ntrap 'rm -f apps/desktop/target/debug/nsh-app-*-macos-host*' EXIT\ncargo xtask host titlebar\n"
        );
    }

    #[test]
    fn ci_desktop_pr_target_cache_contract() {
        let document = parse_yaml(&root().join(".github/workflows/ci.yml")).unwrap();
        let steps = ci_steps(&document, "entry");
        let pr_index = steps
            .iter()
            .position(|step| step["id"] == "desktop-pr-target")
            .expect("PR target restore step");
        let base_index = steps
            .iter()
            .position(|step| step["id"] == "desktop-target")
            .unwrap();
        let behavior_index = steps
            .iter()
            .position(|step| step["id"] == "desktop-behavior")
            .expect("stable behavior id");
        let host_index = steps
            .iter()
            .position(|step| step["id"] == "titlebar")
            .unwrap();
        let save_index = steps
            .iter()
            .position(|step| step["name"] == "Save PR macOS desktop target cache")
            .expect("PR target save step");
        assert!(pr_index < base_index && base_index < behavior_index);
        assert!(behavior_index < host_index && host_index < save_index);
        let restore = &steps[pr_index];
        let save = &steps[save_index];
        assert_eq!(
            restore["uses"],
            "actions/cache/restore@0057852bfaa89a56745cba8c7296529d2fc39830"
        );
        // Exact conjunctions protect every atom: forks/other events never restore or write;
        // failed/skipped suites and exact PR hits never write. No always() bypass.
        assert_eq!(
            restore["if"],
            "matrix.target == 'desktop' && matrix.os == 'macos-15' && github.event_name == 'pull_request' && github.event.pull_request.head.repo.full_name == github.repository"
        );
        // Exact config rejects restore-keys, source SHA, .rs/.tsx and broad source globs.
        assert_eq!(
            restore["with"],
            serde_json::json!({
                "path": "${{ github.workspace }}/apps/desktop/target",
                "key": "macos-desktop-pr-v1-${{ github.event.pull_request.number }}-${{ runner.os }}-${{ runner.arch }}-${{ hashFiles('Cargo.lock', 'Cargo.toml', 'rust-toolchain.toml', '.nsh-version', 'apps/desktop/native/Cargo.toml', 'apps/desktop/nsh.json', 'apps/desktop/nsh.lock', 'crates/**/Cargo.toml') }}"
            })
        );
        assert_eq!(
            steps[base_index]["if"],
            "matrix.target == 'desktop' && matrix.os == 'macos-15' && steps.desktop-pr-target.outputs.cache-hit != 'true'"
        );
        assert_eq!(steps[behavior_index]["run"], "nsh test");
        assert_eq!(steps[behavior_index]["if"], "matrix.os == 'macos-15'");
        assert_eq!(
            steps[behavior_index]["working-directory"],
            "apps/${{ matrix.target }}"
        );
        assert_eq!(
            save["uses"],
            "actions/cache/save@0057852bfaa89a56745cba8c7296529d2fc39830"
        );
        assert_eq!(save["continue-on-error"], true);
        assert_eq!(
            save["if"],
            "matrix.target == 'desktop' && matrix.os == 'macos-15' && github.event_name == 'pull_request' && github.event.pull_request.head.repo.full_name == github.repository && steps.desktop-pr-target.outputs.cache-hit != 'true' && steps.desktop-behavior.outcome == 'success' && steps.titlebar.outcome == 'success'"
        );
        assert_eq!(
            save["with"],
            serde_json::json!({
                "path": restore["with"]["path"],
                "key": "${{ steps.desktop-pr-target.outputs.cache-primary-key }}"
            })
        );
        assert!(restore.get("continue-on-error").is_none());
        assert!(steps[behavior_index].get("continue-on-error").is_none());
        assert!(steps[host_index].get("continue-on-error").is_none());
        assert_eq!(
            document["permissions"],
            serde_json::json!({"contents": "read"})
        );
        assert!(document["jobs"]["entry"].get("permissions").is_none());
        assert!(document["on"].get("pull_request_target").is_none());
    }

    #[cfg(unix)]
    #[test]
    fn ci_workspace_cache_assert_executes_real_profile_checks() {
        let document = parse_yaml(&root().join(".github/workflows/ci.yml")).unwrap();
        let steps = ci_steps(&document, "workspace");
        let step = steps
            .iter()
            .find(|step| step["name"] == "Assert the app checks landed in the cached directories")
            .unwrap();
        let shell = step["run"].as_str().unwrap();
        assert!(!shell.contains("${{"), "fixture must run the actual shell");
        // The process wrapper retains stderr on failure; forward the real shell's
        // diagnostics without changing any of its assertions.
        let script = format!("exec 1>&2\n{shell}");
        let fixture = tempfile::tempdir().unwrap();
        for app in ["desktop", "tv", "mobile", "harness"] {
            for profile in ["describe", "debug"] {
                let deps = fixture
                    .path()
                    .join(format!("apps/{app}/target/{profile}/deps"));
                fs::create_dir_all(&deps).unwrap();
                fs::write(deps.join("libnsh_app_fixture.rlib"), b"fixture").unwrap();
                fs::write(deps.join("libnsh_app_fixture.d"), b"dep-info").unwrap();
            }
        }
        fs::create_dir(fixture.path().join(".nsh")).unwrap();
        let execute = || {
            crate::process::output_path_in(
                Path::new("/usr/bin/env"),
                &["-i", "PATH=/usr/bin:/bin", "/bin/bash", "-c", &script],
                fixture.path(),
                &[],
            )
        };
        execute().expect("all four cached profiles pass");
        for app in ["desktop", "tv", "mobile", "harness"] {
            let target = fixture.path().join(format!("apps/{app}/target"));
            // desktop/TV cache every profile; the new apps cache describe only.
            let source = if matches!(app, "desktop" | "tv") {
                target
            } else {
                target.join("describe")
            };
            let detached = fixture.path().join("detached");
            fs::rename(&source, &detached).unwrap();
            let error = execute()
                .expect_err("missing cached artifact must fail")
                .to_string();
            assert!(error.contains(&format!("nsh check for {app}")), "{error}");
            fs::rename(&detached, &source).unwrap();
            execute().expect("restored cached profile passes");
        }
        for app in ["mobile", "harness"] {
            let artifact = fixture.path().join(format!(
                "apps/{app}/target/describe/deps/libnsh_app_fixture.rlib"
            ));
            let detached = fixture.path().join("detached-artifact");
            fs::rename(&artifact, &detached).unwrap();
            let error = execute()
                .expect_err("dep-info and uncached debug artifacts cannot satisfy describe")
                .to_string();
            assert!(error.contains(&format!("nsh check for {app}")), "{error}");
            fs::rename(&detached, &artifact).unwrap();
            execute().expect("restored real describe artifact passes");
        }
    }

    #[test]
    fn ci_contract_parses_mobile_conditions_and_ui_target_dispatch() {
        let base = crate::process::root();
        let document = parse_yaml(&base.join(".github/workflows/ci.yml")).unwrap();
        let jobs = document["jobs"].as_object().expect("jobs mapping");
        let mobile_steps = jobs["mobile"]["steps"].as_array().expect("mobile steps");

        for command in [
            "cargo xtask check --target mobile",
            "cargo xtask build --target mobile",
        ] {
            let step = mobile_steps
                .iter()
                .find(|step| step.get("run").and_then(Value::as_str) == Some(command))
                .unwrap_or_else(|| panic!("mobile must run `{command}`"));
            assert_eq!(
                step.get("if").and_then(Value::as_str),
                Some("needs.checks.outputs.rust != 'true'"),
                "mobile {command} must defer duplicate workspace work"
            );
        }
        let mobile_ui = mobile_steps
            .iter()
            .find(|step| {
                step.get("run")
                    .and_then(Value::as_str)
                    .is_some_and(|run| run.contains("ui test --target mobile"))
            })
            .expect("mobile UI gate must remain");
        assert!(mobile_ui.get("if").is_none(), "mobile UI must always run");

        let workspace_steps = jobs["workspace"]["steps"]
            .as_array()
            .expect("workspace steps");
        for command in ["cargo xtask check", "cargo xtask build"] {
            let step = workspace_steps
                .iter()
                .find(|step| step.get("run").and_then(Value::as_str) == Some(command))
                .unwrap_or_else(|| panic!("workspace must run the unscoped `{command}`"));
            assert!(
                step.get("if").is_none(),
                "workspace gate must not skip {command}"
            );
        }

        let ui_steps = jobs["ui"]["steps"].as_array().expect("UI steps");
        let ui_dispatch = ui_steps
            .iter()
            .find(|step| {
                step.get("run")
                    .and_then(Value::as_str)
                    .is_some_and(|run| run.contains("ui test --target desktop-tv"))
            })
            .and_then(|step| step.get("run"))
            .and_then(Value::as_str)
            .expect("UI dispatch shell");
        assert!(
            ui_steps.iter().any(|step| {
                step.get("run")
                    .and_then(Value::as_str)
                    .is_some_and(|run| run.contains("ui test --target desktop"))
            }),
            "UI dispatch must retain desktop-only branch"
        );
        assert!(
            ui_steps.iter().any(|step| {
                step.get("run")
                    .and_then(Value::as_str)
                    .is_some_and(|run| run.contains("ui test --target tv"))
            }),
            "UI dispatch must retain TV-only branch"
        );
        // Execute the actual workflow branches, replacing only the external command
        // with a shell function. No real Cargo/NSH or inherited BASH_ENV can run.
        #[cfg(unix)]
        for (desktop, tv, expected) in [
            ("true", "true", vec!["ui test --target desktop-tv"]),
            ("true", "false", vec!["ui test --target desktop"]),
            ("false", "true", vec!["ui test --target tv"]),
            ("false", "false", vec![]),
        ] {
            let dispatch = ui_dispatch
                .replace("${{ needs.checks.outputs.desktop }}", desktop)
                .replace("${{ needs.checks.outputs.tv }}", tv)
                .replace("cargo xtask", "fixture_xtask");
            assert!(!dispatch.contains("${{"), "unresolved workflow expression");
            let script = format!("fixture_xtask() {{ printf '%s\\n' \"$*\"; }}\n{dispatch}");
            let directory = tempfile::tempdir().expect("CI dispatch fixture directory");
            let stdout = crate::process::output_path_in(
                Path::new("/usr/bin/env"),
                &["-i", "PATH=/usr/bin:/bin", "/bin/bash", "-c", &script],
                directory.path(),
                &[],
            )
            .expect("execute isolated CI dispatch fixture");
            assert_eq!(
                stdout.lines().collect::<Vec<_>>(),
                expected,
                "wrong command list for desktop={desktop}, tv={tv}"
            );
        }
        assert!(
            !ui_dispatch.contains("mobile"),
            "mobile is not part of desktop/TV UI dispatch"
        );
        assert!(
            ui_steps
                .iter()
                .filter(|step| step
                    .get("run")
                    .and_then(Value::as_str)
                    .is_some_and(|run| run.contains("ui test --target")))
                .all(|step| step.get("if").is_none()),
            "UI dispatch must not have a step-level condition"
        );
    }

    #[test]
    fn ci_watchdog_skips_only_a_queued_pr_macos_runner() {
        let base = crate::process::root();
        let ci = fs::read_to_string(base.join(".github/workflows/ci.yml")).unwrap();
        for needle in [
            "\n  macos-queue:\n",
            "name: macOS runner queue watchdog",
            "if: github.event_name == 'pull_request' && contains(needs.checks.outputs.entry, 'macos-15')",
            "permissions:\n      actions: write",
            "JOB_NAME: desktop (macos-15)",
            "select(.name == \"desktop (macos-15)\")",
            "actions/runs/${RUN_ID}/jobs?per_page=100",
            "actions/jobs/${job_id}/cancel",
            "echo \"skipped=true\" >> \"$GITHUB_OUTPUT\"",
            "needs: [checks, rust, workspace, entry, macos-queue, android, ui, mobile, status-web]",
            "MACOS_QUEUE_RESULT: ${{ needs.macos-queue.result }}",
            "MACOS_QUEUE_SKIPPED: ${{ needs.macos-queue.outputs.skipped }}",
        ] {
            assert!(
                ci.contains(needle),
                "ci.yml macOS queue watchdog is missing {needle:?}"
            );
        }
    }

    #[test]
    fn tv_gradle_builds_never_write_verification_metadata_or_relax_verification() {
        let base = crate::process::root();
        let ci = fs::read_to_string(base.join(".github/workflows/ci.yml")).unwrap();
        assert!(ci.contains("--dependency-verification=strict"));
        for entry in walkdir::WalkDir::new(base.join(".github/workflows"))
            .into_iter()
            .filter_map(Result::ok)
        {
            if !entry.file_type().is_file() {
                continue;
            }
            let text = fs::read_to_string(entry.path()).unwrap();
            let lowered = text.to_lowercase();
            assert!(
                !lowered.contains("write-verification-metadata"),
                "{} writes verification metadata",
                entry.path().display()
            );
            assert!(
                !lowered.contains("dependency-verification=lenient")
                    && !lowered.contains("dependency-verification=off"),
                "{} relaxes dependency verification",
                entry.path().display()
            );
        }
    }

    #[test]
    fn release_workflows_verify_tags_and_reuse_exact_source_ci() {
        let base = crate::process::root();
        let publish =
            fs::read_to_string(base.join(".github/workflows/release-publish.yml")).unwrap();
        assert!(publish.contains("uses: ./.github/workflows/release-quality.yml"));
        assert!(publish.contains("--verify-tag"));
        let tag_step = publish
            .split("      - name: Ensure release tag matches source\n")
            .nth(1)
            .and_then(|rest| rest.split("\n      - name:").next())
            .expect("publish must check or create the exact tag before publishing");
        assert!(tag_step.contains(
            "gh api \"repos/${GITHUB_REPOSITORY}/git/ref/tags/${RELEASE_TAG}\" --silent ||"
        ));
        assert!(tag_step.contains("gh api --method POST \"repos/${GITHUB_REPOSITORY}/git/refs\""));
        assert!(tag_step.contains("ref=refs/tags/${RELEASE_TAG}"));
        assert!(tag_step.contains("sha=${SOURCE_SHA}"));
        assert!(tag_step.contains("commits/${RELEASE_TAG}"));
        assert!(
            !tag_step.contains("PATCH"),
            "existing tags must never be overwritten"
        );

        let quality =
            fs::read_to_string(base.join(".github/workflows/release-quality.yml")).unwrap();
        for needle in [
            "runs-on: ubuntu-24.04",
            "permissions:\n  actions: read\n  contents: read",
            "actions/runs?head_sha=$SOURCE_SHA&per_page=100",
            "actions/runs/$run_id/jobs?per_page=100",
            "if: steps.ci-evidence.outputs.reuse != 'true'",
            "macos-15",
            "cargo xtask verify",
        ] {
            assert!(
                quality.contains(needle),
                "release-quality.yml is missing {needle:?}"
            );
        }
    }
}
