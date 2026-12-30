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
        if source.contains(forbidden) {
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
