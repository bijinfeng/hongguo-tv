use std::collections::BTreeMap;
use std::env;
use std::fs::OpenOptions;
use std::io::Write;
use std::path::Path;

use anyhow::{Context, Result, anyhow, bail};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::boundaries::{normalize_path, target_root_for_path};
use crate::cli::{CiArgs, CiCommand, CiJobsArgs};
use crate::process::root;

#[cfg(test)]
use crate::process::capture_fixture_git as repository_git;

#[cfg(not(test))]
fn repository_git(args: &[&str], cwd: &Path) -> Result<std::process::Output> {
    crate::process::capture("git", args, cwd, &[])
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
pub struct Selection {
    pub rust: bool,
    pub desktop: bool,
    pub titlebar: bool,
    pub tv: bool,
    pub mobile: bool,
    pub android: bool,
    pub security: bool,
    pub ui: bool,
    pub status_web: bool,
}

impl Selection {
    pub const ALL: Self = Self {
        rust: true,
        desktop: true,
        titlebar: true,
        tv: true,
        mobile: true,
        android: true,
        security: true,
        ui: true,
        status_web: true,
    };
    pub const NONE: Self = Self {
        rust: false,
        desktop: false,
        titlebar: false,
        tv: false,
        mobile: false,
        android: false,
        security: false,
        ui: false,
        status_web: false,
    };

    pub fn merge(self, other: Self) -> Self {
        Self {
            rust: self.rust || other.rust,
            desktop: self.desktop || other.desktop,
            titlebar: self.titlebar || other.titlebar,
            tv: self.tv || other.tv,
            mobile: self.mobile || other.mobile,
            android: self.android || other.android,
            security: self.security || other.security,
            ui: self.ui || other.ui,
            status_web: self.status_web || other.status_web,
        }
    }
}

#[derive(Clone, Debug, Serialize)]
pub struct Reason {
    pub path: String,
    pub category: String,
    pub reason: String,
}

fn matches_any(path: &str, patterns: &[&str]) -> bool {
    patterns.iter().any(|pattern| {
        if let Some(prefix) = pattern.strip_suffix('/') {
            path.starts_with(&format!("{prefix}/"))
        } else {
            path == *pattern
        }
    })
}

fn is_doc(path: &str) -> bool {
    path.starts_with("docs/")
        || path.starts_with("design/")
        || path.starts_with("openspec/")
        || matches_any(
            path,
            &[
                "README.md",
                "LICENSE",
                "THIRD_PARTY_NOTICES.md",
                "AGENTS.md",
                "DESIGN.md",
            ],
        )
        || path
            .rsplit('/')
            .next()
            .is_some_and(|name| matches!(name, "README.md" | "LICENSE" | "AGENTS.md"))
}

fn is_vcs_config(path: &str) -> bool {
    matches!(path, ".editorconfig" | ".gitattributes" | ".gitignore")
}

fn is_format_lint_config(path: &str) -> bool {
    matches!(path, "dprint.json" | "clippy.toml" | "rustfmt.toml")
}

fn is_bot_config(path: &str) -> bool {
    matches!(path, "renovate.json" | "skills-lock.json")
}

fn is_ide_config(path: &str) -> bool {
    [
        ".agents/",
        ".codex/",
        ".config/",
        ".impeccable/",
        ".vscode/",
    ]
    .iter()
    .any(|prefix| path.starts_with(prefix))
}

fn is_github_aux(path: &str) -> bool {
    path.starts_with(".github/actions/")
        || path.starts_with(".github/hooks/")
        || path == ".github/workflows/extended.yml"
}

fn is_fast_process(path: &str) -> bool {
    matches!(
        path,
        ".github/pull_request_template.md"
            | ".github/workflows/release-publish.yml"
            | ".github/workflows/release-validation.yml"
            | ".github/workflows/release-preview.yml"
            | ".github/workflows/tv-release-candidate.yml"
            | ".github/workflows/site.yml"
            | ".cliff.toml"
            | "tooling/xtask/src/release.rs"
    )
}

fn is_tv_android_host(path: &str) -> bool {
    path.starts_with("apps/tv/android/")
}

fn is_tv_manifest(path: &str) -> bool {
    path == "apps/tv/nsh.json"
}

fn is_shared_ci_action(path: &str) -> bool {
    path.starts_with(".github/actions/setup-nsh")
        || path.starts_with(".github/actions/setup-desktop")
}

fn is_tv_android_action(path: &str) -> bool {
    path.starts_with(".github/actions/setup-tv")
}

fn is_rust_service_source(path: &str) -> bool {
    path.starts_with("services/core-api/src/")
        || path.starts_with("services/core-api/tests/")
        || path.starts_with("services/core-api/web/")
        || path == "services/core-api/Cargo.toml"
        || path.starts_with("services/status/src/")
        || path.starts_with("services/status/tests/")
        || path.starts_with("services/status/web/")
        || path == "services/status/Cargo.toml"
}

fn is_status_web_test(path: &str) -> bool {
    path.starts_with("services/status/web/test/")
}

fn is_shared_ui(path: &str) -> bool {
    path.starts_with("packages/ui/src/")
        || path.starts_with("packages/ui/dev/")
        || path.starts_with("packages/ui/test/")
        || path.starts_with("packages/ui/assets/")
        || path == "packages/ui/theme.json"
        || path == "packages/ui/theme.tv.json"
        || path == "packages/ui/tokens.generated.ts"
}

fn is_titlebar_input(path: &str) -> bool {
    matches_any(
        path,
        &[
            "apps/desktop/App.test.tsx",
            "apps/desktop/App.tsx",
            "apps/desktop/Preview.tsx",
            "apps/desktop/assets/",
            "apps/desktop/nsh.json",
            "apps/desktop/nsh.lock",
            "packages/app/src/desktop/App.tsx",
            "packages/app/src/desktop/DesktopShell.tsx",
            "packages/app/src/desktop/TitleBar.tsx",
            "packages/app/src/desktop/Topbar.tsx",
            "packages/app/src/desktop/index.ts",
            "packages/app/src/desktop/title-bar-metrics.ts",
            "packages/app/src/desktop/ContentColumn.tsx",
            "packages/app/src/desktop/SearchForm.tsx",
            "packages/app/test/title-bar.tsx",
            "packages/ui/src/branding.tsx",
            "packages/ui/src/foundation.ts",
            "packages/ui/src/index.tsx",
            "packages/ui/src/typography.ts",
            "packages/ui/theme.json",
            "packages/ui/tokens.generated.ts",
        ],
    )
}

pub fn classify(path: &str) -> Option<Selection> {
    let normalized = normalize_path(path);
    if normalized.is_empty() {
        return None;
    }
    if is_doc(&normalized)
        || is_vcs_config(&normalized)
        || is_format_lint_config(&normalized)
        || is_bot_config(&normalized)
        || is_ide_config(&normalized)
    {
        return Some(Selection::NONE);
    }
    if is_tv_android_host(&normalized) || is_tv_manifest(&normalized) {
        return Some(Selection {
            tv: true,
            android: true,
            ui: true,
            ..Selection::NONE
        });
    }
    if is_tv_android_action(&normalized) {
        return Some(Selection {
            android: true,
            ..Selection::NONE
        });
    }
    if is_shared_ci_action(&normalized) {
        return None;
    }
    if is_status_web_test(&normalized) {
        return Some(Selection {
            status_web: true,
            ..Selection::NONE
        });
    }
    if is_github_aux(&normalized)
        || is_fast_process(&normalized)
        || normalized == "product-version.json"
        || normalized.starts_with("apps/site/")
        || normalized.starts_with("fuzz/")
    {
        return Some(Selection::NONE);
    }
    if normalized.starts_with("contracts/fixtures/")
        || normalized.starts_with("apps/desktop/native/")
        || normalized.starts_with("apps/tv/native/")
        || is_rust_service_source(&normalized)
    {
        return Some(Selection {
            rust: true,
            security: true,
            status_web: normalized.starts_with("services/status/"),
            ..Selection::NONE
        });
    }
    if normalized.starts_with("services/status/") {
        return Some(Selection {
            status_web: true,
            ..Selection::NONE
        });
    }
    if normalized.starts_with("apps/mobile/")
        || normalized.starts_with("packages/ui/src/mobile/")
        || matches!(
            normalized.as_str(),
            "packages/ui/theme.mobile.json"
                | "packages/app/test/mobile.tsx"
                | "packages/app/test/mobile-navigation.ts"
        )
    {
        return Some(Selection {
            mobile: true,
            ..Selection::NONE
        });
    }
    if is_shared_ui(&normalized) {
        return Some(Selection {
            desktop: true,
            titlebar: is_titlebar_input(&normalized),
            tv: true,
            mobile: true,
            ui: true,
            ..Selection::NONE
        });
    }
    if normalized.starts_with("apps/harness/") {
        return Some(Selection {
            desktop: true,
            tv: true,
            mobile: true,
            ui: true,
            ..Selection::NONE
        });
    }
    if let Some(owner) = target_root_for_path(&normalized) {
        return match owner {
            "desktop" => Some(Selection {
                desktop: true,
                titlebar: is_titlebar_input(&normalized),
                ui: true,
                ..Selection::NONE
            }),
            "tv" => Some(Selection {
                tv: true,
                ui: true,
                ..Selection::NONE
            }),
            "mobile" => Some(Selection {
                mobile: true,
                ..Selection::NONE
            }),
            _ => None,
        };
    }
    if normalized.starts_with("apps/desktop/") {
        return Some(Selection {
            desktop: true,
            titlebar: is_titlebar_input(&normalized),
            ui: true,
            ..Selection::NONE
        });
    }
    if normalized.starts_with("apps/tv/") {
        return Some(Selection {
            tv: true,
            ui: true,
            ..Selection::NONE
        });
    }
    None
}

pub fn combine(verdicts: &[Option<Selection>]) -> Selection {
    let mut merged = Selection::NONE;
    for verdict in verdicts {
        let Some(verdict) = verdict else {
            return Selection::ALL;
        };
        merged = merged.merge(*verdict);
    }
    merged
}

#[cfg(test)]
pub fn select(paths: &[String]) -> Selection {
    if paths.is_empty() {
        Selection::ALL
    } else {
        combine(&paths.iter().map(|path| classify(path)).collect::<Vec<_>>())
    }
}

pub fn classify_reason(path: &str) -> Reason {
    let normalized = normalize_path(path);
    let reason = |category: &str, reason: &str| Reason {
        path: normalized.clone(),
        category: category.to_string(),
        reason: reason.to_string(),
    };
    if normalized.is_empty() {
        return reason("undecidable", "empty path");
    }
    if is_doc(&normalized) {
        return reason("checks-only", "documentation or reference");
    }
    if is_vcs_config(&normalized) {
        return reason("checks-only", "git or editor configuration");
    }
    if is_format_lint_config(&normalized) {
        return reason("checks-only", "formatter or linter configuration");
    }
    if is_bot_config(&normalized) {
        return reason("checks-only", "dependency-bot or non-build lock file");
    }
    if is_ide_config(&normalized) {
        return reason("checks-only", "IDE or agent configuration");
    }
    if is_tv_android_action(&normalized) {
        return reason("android", "Android TV CI toolchain setup");
    }
    if is_shared_ci_action(&normalized) {
        return reason("shared", "shared CI toolchain setup");
    }
    if is_github_aux(&normalized) {
        return reason("checks-only", "GitHub configuration outside the CI matrix");
    }
    if is_fast_process(&normalized) {
        return reason("checks-only", "release process input");
    }
    if normalized == "product-version.json" {
        return reason("checks-only", "version metadata only");
    }
    if is_tv_android_host(&normalized) {
        return reason("android", "Android TV host and Gradle inputs");
    }
    if is_tv_manifest(&normalized) {
        return reason("tv", "TV manifest also selects the Android gate");
    }
    if normalized.starts_with("apps/site/") {
        return reason("checks-only", "static site, covered by site.yml");
    }
    if normalized.starts_with("fuzz/") {
        return reason("checks-only", "fuzz targets, covered by extended.yml");
    }
    if normalized.starts_with("contracts/fixtures/") {
        return reason("rust", "contract fixture consumed by Rust tests");
    }
    if normalized.starts_with("apps/desktop/native/") || normalized.starts_with("apps/tv/native/") {
        return reason("shared", "Rust workspace member");
    }
    if is_status_web_test(&normalized) {
        return reason("status-web", "isolated status Web test");
    }
    if is_rust_service_source(&normalized) {
        return reason("rust", "standalone Rust service");
    }
    if normalized.starts_with("services/status/") {
        return reason("status-web", "status service or Web input");
    }
    if normalized.starts_with("apps/mobile/")
        || normalized.starts_with("packages/ui/src/mobile/")
        || matches!(
            normalized.as_str(),
            "packages/ui/theme.mobile.json"
                | "packages/app/test/mobile.tsx"
                | "packages/app/test/mobile-navigation.ts"
        )
    {
        return reason("mobile", "mobile entry, theme or target tests");
    }
    if is_shared_ui(&normalized) {
        return reason("ui", "shared UI components consumed by every target");
    }
    if normalized.starts_with("apps/harness/") {
        return reason("ui", "Web UI host inputs");
    }
    if let Some(owner) = target_root_for_path(&normalized) {
        if owner == "desktop" || owner == "tv" || owner == "mobile" {
            return reason(owner, &format!("target composition root: {owner}"));
        }
        return reason("shared", "shared composition root");
    }
    if normalized.starts_with("apps/desktop/") {
        return reason("desktop", "target app entry: desktop");
    }
    if normalized.starts_with("apps/tv/") {
        return reason("tv", "target app entry: tv");
    }
    reason("shared", "unclassified path; safe full-matrix fallback")
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize)]
pub struct EntryRow {
    pub target: String,
    pub os: String,
}

pub fn entry_matrix(selection: Selection, event: Option<&str>) -> Vec<EntryRow> {
    if !selection.desktop {
        return Vec::new();
    }
    // No Linux row: `workspace` runs `cargo xtask check`/`build` (which covers `nsh check` and
    // `nsh build` for desktop) on Ubuntu, and a UI-only run repeats the same two commands in the
    // `ui` job, so an Ubuntu entry row only re-ran a gate that had already passed. macOS is the
    // native behavior host and stays on every event; Windows proves the same target on a host
    // `workspace` never runs on, so it stays for non-PR runs.
    let pull_request = event == Some("pull_request");
    ["macos-15", "windows-2025"]
        .into_iter()
        .filter(|os| !pull_request || *os == "macos-15")
        .map(|os| EntryRow {
            target: "desktop".to_string(),
            os: os.to_string(),
        })
        .collect()
}

pub fn entry_matrix_output(selection: Selection, event: Option<&str>) -> String {
    let rows = entry_matrix(selection, event);
    if rows.is_empty() {
        String::new()
    } else {
        serde_json::to_string(&json!({ "include": rows })).expect("entry matrix serializes")
    }
}

fn git_capture(cwd: &Path, args: &[&str]) -> Result<String> {
    let output =
        repository_git(args, cwd).with_context(|| format!("cannot run git {}", args.join(" ")))?;
    if !output.status.success() {
        bail!(
            "git {} failed: {}",
            args.join(" "),
            String::from_utf8_lossy(&output.stderr).trim()
        );
    }
    Ok(String::from_utf8_lossy(&output.stdout).into_owned())
}

pub fn changed_paths(base: Option<&str>, head: &str, cwd: &Path) -> Result<Vec<String>> {
    let usable = base.is_some_and(|value| {
        value.len() >= 7
            && value.len() <= 40
            && value.chars().all(|character| character.is_ascii_hexdigit())
            && !value.chars().all(|character| character == '0')
    });
    let output = if usable {
        git_capture(
            cwd,
            &[
                "diff",
                "--name-only",
                &format!("{}...{head}", base.unwrap()),
            ],
        )?
    } else {
        git_capture(
            cwd,
            &[
                "diff-tree",
                "--no-commit-id",
                "--name-only",
                "--root",
                "-r",
                head,
            ],
        )?
    };
    Ok(output
        .lines()
        .map(str::trim)
        .filter(|line| !line.is_empty())
        .map(str::to_string)
        .collect())
}

fn git_show(ref_name: &str, path: &str, cwd: &Path) -> Option<String> {
    let output = repository_git(&["show", &format!("{ref_name}:{path}")], cwd).ok()?;
    output
        .status
        .success()
        .then(|| String::from_utf8_lossy(&output.stdout).into_owned())
}

fn version_only_manifest(base: &str, head: &str, path: &str, cwd: &Path) -> bool {
    let Some(old_raw) = git_show(base, path, cwd) else {
        return false;
    };
    let Some(new_raw) = git_show(head, path, cwd) else {
        return false;
    };
    let (Ok(mut old), Ok(mut new)) = (
        serde_json::from_str::<Value>(&old_raw),
        serde_json::from_str::<Value>(&new_raw),
    ) else {
        return false;
    };
    for value in [&mut old, &mut new] {
        if let Some(object) = value.as_object_mut() {
            object.remove("version");
            object.remove("build");
        } else {
            return false;
        }
    }
    old == new
}

fn manifest_path(path: &str) -> bool {
    matches!(
        path,
        "apps/desktop/nsh.json"
            | "apps/tv/nsh.json"
            | "apps/mobile/nsh.json"
            | "apps/harness/nsh.json"
    )
}

fn verdicts_for_paths(
    paths: &[String],
    base: Option<&str>,
    head: &str,
    cwd: &Path,
) -> Vec<Option<Selection>> {
    paths
        .iter()
        .map(|path| {
            if manifest_path(path) {
                if let Some(base) = base {
                    if version_only_manifest(base, head, path, cwd) {
                        let mut selection = classify(path);
                        if path == "apps/desktop/nsh.json"
                            && let Some(selection) = selection.as_mut()
                        {
                            selection.titlebar = false;
                        }
                        selection
                    } else {
                        None
                    }
                } else {
                    classify(path)
                }
            } else {
                classify(path)
            }
        })
        .collect()
}

pub fn select_jobs(
    base: Option<&str>,
    head: &str,
    cwd: &Path,
) -> (Selection, Vec<String>, Vec<Reason>) {
    match changed_paths(base, head, cwd) {
        Ok(paths) => {
            let verdicts = verdicts_for_paths(&paths, base, head, cwd);
            let selection = combine(&verdicts);
            let reasons = paths.iter().map(|path| classify_reason(path)).collect();
            (selection, paths, reasons)
        }
        Err(error) => (
            Selection::ALL,
            Vec::new(),
            vec![Reason {
                path: String::new(),
                category: "shared".to_string(),
                reason: format!("Git range unavailable; full matrix fallback: {error:#}"),
            }],
        ),
    }
}

pub fn run(args: CiArgs) -> Result<()> {
    match args.command {
        CiCommand::Jobs(args) => jobs(args),
        CiCommand::Gate => gate(),
    }
}

fn jobs(args: CiJobsArgs) -> Result<()> {
    let base = args.base.or_else(|| env::var("CI_BASE_SHA").ok());
    let head = if args.head == "HEAD" {
        env::var("CI_HEAD_SHA").unwrap_or(args.head)
    } else {
        args.head
    };
    let (selection, paths, reasons) = select_jobs(base.as_deref(), &head, root());
    let event = env::var("GITHUB_EVENT_NAME").ok();
    let entry = entry_matrix_output(selection, event.as_deref());
    let outputs = [
        ("rust", selection.rust.to_string()),
        ("desktop", selection.desktop.to_string()),
        ("titlebar", selection.titlebar.to_string()),
        ("tv", selection.tv.to_string()),
        ("mobile", selection.mobile.to_string()),
        ("android", selection.android.to_string()),
        ("security", selection.security.to_string()),
        ("ui", selection.ui.to_string()),
        ("status_web", selection.status_web.to_string()),
        ("entry", entry.clone()),
    ];
    if let Ok(file) = env::var("GITHUB_OUTPUT") {
        let mut output = OpenOptions::new()
            .create(true)
            .append(true)
            .open(&file)
            .with_context(|| format!("cannot open GITHUB_OUTPUT {file}"))?;
        for (name, value) in &outputs {
            writeln!(output, "{name}={value}")?;
        }
    }
    let report = json!({
        "rust": selection.rust,
        "desktop": selection.desktop,
        "titlebar": selection.titlebar,
        "tv": selection.tv,
        "mobile": selection.mobile,
        "android": selection.android,
        "security": selection.security,
        "ui": selection.ui,
        "status_web": selection.status_web,
        "entry": entry_matrix(selection, event.as_deref()),
        "paths": paths,
        "reasons": reasons,
    });
    println!("{}", serde_json::to_string_pretty(&report)?);
    Ok(())
}

#[derive(Clone, Debug)]
pub struct GateInput {
    pub results: BTreeMap<String, String>,
    pub selection: Value,
    pub macos_skipped: bool,
}

pub fn evaluate_gate(input: &GateInput) -> Result<()> {
    let result = |name: &str| -> Result<&str> {
        input
            .results
            .get(name)
            .map(String::as_str)
            .ok_or_else(|| anyhow!("missing required job result: {name}"))
    };
    let selection = input
        .selection
        .as_object()
        .ok_or_else(|| anyhow!("SELECTION must be a JSON object"))?;
    let selected = |name: &str| {
        selection
            .get(name)
            .and_then(Value::as_bool)
            .unwrap_or_else(|| selection.get(name).and_then(Value::as_str) == Some("true"))
    };
    let checks = result("checks")?;
    if checks != "success" {
        bail!("checks must succeed, found {checks}");
    }
    let queue = result("macos-queue")?;
    if !matches!(queue, "success" | "skipped") {
        bail!("macos-queue must succeed or be skipped, found {queue}");
    }
    if input.macos_skipped && queue != "success" {
        bail!("macos-queue reported a skip without succeeding, found {queue}");
    }
    for (scoped, selection_name) in [
        ("rust", "rust"),
        ("workspace", "workspace"),
        ("android", "android"),
        ("ui", "ui"),
        ("mobile", "mobile"),
        ("status-web", "status_web"),
    ] {
        let needed = match scoped {
            // The supply-chain policy runs inside `workspace` now; keep `security` in the
            // condition so a future classifier that selects it without `rust` still runs it.
            "workspace" => selected("rust") || selected("security"),
            _ => selected(selection_name),
        };
        let expected = if needed { "success" } else { "skipped" };
        let actual = result(scoped)?;
        if actual != expected {
            bail!("{scoped} must be {expected} (needed={needed}), found {actual}");
        }
    }
    let entry_needed = match selection.get("entry") {
        None | Some(Value::Null) => false,
        Some(Value::String(value)) if value.is_empty() => false,
        Some(Value::String(value)) => {
            let parsed: Value = serde_json::from_str(value)
                .with_context(|| format!("SELECTION.entry is not valid JSON: {value}"))?;
            parsed
                .get("include")
                .and_then(Value::as_array)
                .is_some_and(|rows| !rows.is_empty())
        }
        Some(Value::Object(_)) => selection
            .get("entry")
            .and_then(|entry| entry.get("include"))
            .and_then(Value::as_array)
            .is_some_and(|rows| !rows.is_empty()),
        Some(other) => bail!("SELECTION.entry has unsupported type: {other}"),
    };
    let actual_entry = result("entry")?;
    if entry_needed {
        let queue_cancelled =
            input.macos_skipped && matches!(actual_entry, "cancelled" | "abandoned");
        if actual_entry != "success" && !queue_cancelled {
            let expected = if input.macos_skipped {
                "success, cancelled, or abandoned"
            } else {
                "success"
            };
            bail!(
                "entry must be {expected} (targets_needed={entry_needed}, macos_skipped={}), found {actual_entry}",
                input.macos_skipped
            );
        }
    } else if actual_entry != "skipped" {
        bail!("entry must be skipped (targets_needed={entry_needed}), found {actual_entry}");
    }
    Ok(())
}

fn gate() -> Result<()> {
    let jobs = [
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
    let mut results = BTreeMap::new();
    for job in jobs {
        let key = format!("{}_RESULT", job.replace('-', "_").to_ascii_uppercase());
        let value = env::var(&key).with_context(|| {
            format!("{key} is not set; the required job must pass every job result")
        })?;
        results.insert(job.to_string(), value);
    }
    let selection_text = env::var("SELECTION").unwrap_or_else(|_| "{}".to_string());
    let selection: Value = serde_json::from_str(if selection_text.trim().is_empty() {
        "{}"
    } else {
        &selection_text
    })
    .with_context(|| "SELECTION is not valid JSON")?;
    let macos_skipped = env::var("MACOS_QUEUE_SKIPPED").is_ok_and(|value| value == "true");
    evaluate_gate(&GateInput {
        results,
        selection,
        macos_skipped,
    })?;
    println!("every applicable gate passed");
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use tempfile::tempdir;

    fn full() -> Value {
        json!({
            "rust": "true",
            "desktop": "true",
            "titlebar": "true",
            "tv": "true",
            "mobile": "true",
            "android": "true",
            "security": "true",
            "ui": "true",
            "status_web": "true",
            "entry": "{\"include\":[{\"target\":\"desktop\",\"os\":\"macos-15\"}]}"
        })
    }

    fn docs() -> Value {
        json!({
            "rust": "false",
            "desktop": "false",
            "titlebar": "false",
            "tv": "false",
            "mobile": "false",
            "android": "false",
            "security": "false",
            "ui": "false",
            "status_web": "false",
            "entry": ""
        })
    }

    fn passed() -> BTreeMap<String, String> {
        [
            "checks",
            "rust",
            "workspace",
            "entry",
            "macos-queue",
            "android",
            "ui",
            "mobile",
            "status-web",
        ]
        .into_iter()
        .map(|job| (job.to_string(), "success".to_string()))
        .collect()
    }

    #[test]
    fn documentation_is_the_only_class_that_skips_every_build_job() {
        for path in [
            "docs/FEATURES.md",
            "openspec/specs/playback/spec.md",
            "README.md",
            "LICENSE",
            "AGENTS.md",
            "DESIGN.md",
        ] {
            assert_eq!(classify(path), Some(Selection::NONE), "{path}");
        }
    }

    #[test]
    fn non_build_configuration_skips_the_matrix() {
        for path in [
            ".editorconfig",
            ".gitattributes",
            ".gitignore",
            "dprint.json",
            "rustfmt.toml",
            "clippy.toml",
            "renovate.json",
            "skills-lock.json",
            ".codex/hooks.json",
            ".vscode/settings.json",
            ".github/workflows/extended.yml",
            "product-version.json",
            "apps/site/src/pages/index.astro",
            "fuzz/fuzz_targets/byte_range.rs",
            "apps/tv/android/README.md",
        ] {
            assert_eq!(classify(path), Some(Selection::NONE), "{path}");
        }
        assert_eq!(classify(".github/workflows/ci.yml"), None);
    }

    #[test]
    fn android_and_tv_inputs_select_the_android_gate() {
        let expected = Selection {
            tv: true,
            android: true,
            ui: true,
            ..Selection::NONE
        };
        for path in [
            "apps/tv/android/app/src/main/AndroidManifest.xml",
            "apps/tv/android/app/build.gradle",
            "apps/tv/nsh.json",
        ] {
            assert_eq!(classify(path), Some(expected), "{path}");
        }
        assert_eq!(
            classify(".github/actions/setup-tv/action.yml"),
            Some(Selection {
                android: true,
                ..Selection::NONE
            })
        );
        assert_eq!(classify("tooling/tv-toolchain.json"), None);
    }

    #[test]
    fn shared_ci_actions_force_full_matrix() {
        assert_eq!(classify(".github/actions/setup-nsh/action.yml"), None);
        assert_eq!(classify(".github/actions/setup-desktop/action.yml"), None);
        assert_eq!(
            classify_reason(".github/actions/setup-nsh/action.yml").category,
            "shared"
        );
    }

    #[test]
    fn app_target_and_ui_selection_matches_baseline() {
        assert_eq!(
            classify("apps/desktop/App.test.tsx"),
            Some(Selection {
                desktop: true,
                titlebar: true,
                ui: true,
                ..Selection::NONE
            })
        );
        assert_eq!(
            classify("apps/harness/App.tsx"),
            Some(Selection {
                desktop: true,
                tv: true,
                mobile: true,
                ui: true,
                ..Selection::NONE
            })
        );
        assert_eq!(
            classify("apps/desktop/native/src/lib.rs"),
            Some(Selection {
                rust: true,
                security: true,
                ..Selection::NONE
            })
        );
        assert_eq!(
            classify("contracts/fixtures/playback/manifest.json"),
            Some(Selection {
                rust: true,
                security: true,
                ..Selection::NONE
            })
        );
        assert_eq!(
            classify("services/core-api/src/main.rs"),
            Some(Selection {
                rust: true,
                security: true,
                ..Selection::NONE
            })
        );
        assert_eq!(
            classify("services/status/web/status.js"),
            Some(Selection {
                rust: true,
                security: true,
                status_web: true,
                ..Selection::NONE
            })
        );
        assert_eq!(
            classify("services/status/web/test/index.mjs"),
            Some(Selection {
                status_web: true,
                ..Selection::NONE
            })
        );
        assert_eq!(
            classify("packages/ui/src/player.tsx"),
            Some(Selection {
                desktop: true,
                tv: true,
                mobile: true,
                ui: true,
                ..Selection::NONE
            })
        );
    }

    #[test]
    fn mobile_only_inputs_select_the_mobile_web_job_without_other_products() {
        let expected = Selection {
            mobile: true,
            ..Selection::NONE
        };
        for path in [
            "apps/mobile/App.tsx",
            "apps/mobile/native/src/lib.rs",
            "packages/app/src/mobile/Player.tsx",
            "packages/app/test/mobile.tsx",
            "packages/app/test/mobile-navigation.ts",
            "packages/ui/theme.mobile.json",
            "packages/ui/src/mobile/navigation.tsx",
        ] {
            assert_eq!(classify(path), Some(expected), "{path}");
            assert_eq!(classify_reason(path).category, "mobile", "{path}");
        }
        let combined = combine(&[classify("apps/mobile/App.tsx"), classify("apps/tv/App.tsx")]);
        assert!(combined.mobile && combined.tv && combined.ui);
        assert!(!combined.desktop && !combined.rust && !combined.android);
    }

    #[test]
    fn native_titlebar_host_is_gated_to_titlebar_inputs() {
        for path in [
            "apps/desktop/App.tsx",
            "apps/desktop/Preview.tsx",
            "apps/desktop/nsh.json",
            "apps/desktop/nsh.lock",
            "packages/app/src/desktop/App.tsx",
            "packages/app/src/desktop/DesktopShell.tsx",
            "packages/app/src/desktop/TitleBar.tsx",
            "packages/app/src/desktop/Topbar.tsx",
            "packages/app/src/desktop/index.ts",
            "packages/app/src/desktop/title-bar-metrics.ts",
            "packages/app/src/desktop/ContentColumn.tsx",
            "packages/app/src/desktop/SearchForm.tsx",
            "packages/ui/src/branding.tsx",
            "packages/ui/src/foundation.ts",
            "packages/ui/src/index.tsx",
            "packages/ui/src/typography.ts",
            "packages/ui/theme.json",
        ] {
            let selection = classify(path).unwrap_or_else(|| panic!("{path} must classify"));
            assert!(
                selection.titlebar,
                "{path} must select the native title bar host"
            );
            assert!(
                selection.desktop,
                "{path} must keep the desktop entry that owns the native host"
            );
        }
        for path in [
            "apps/desktop/locales/pages.yml",
            "packages/app/src/desktop/AccountButton.tsx",
            "packages/app/src/desktop/Sidebar.tsx",
            "packages/app/src/desktop/sidebar-metrics.ts",
            "packages/ui/src/player.tsx",
        ] {
            let selection = classify(path).unwrap_or_else(|| panic!("{path} must classify"));
            assert!(
                !selection.titlebar,
                "{path} must not select the native title bar host"
            );
        }
        for path in [
            "packages/ui/src/foundation.ts",
            "packages/ui/src/typography.ts",
        ] {
            let selection = select(&[path.to_string()]);
            assert!(selection.desktop && selection.tv && selection.mobile && selection.ui);
            assert!(
                selection.titlebar,
                "{path} must keep the native title bar host"
            );
            assert!(!selection.rust && !selection.android && !selection.security);
        }
        let selection = select(&["packages/app/test/title-bar.tsx".to_string()]);
        assert_eq!(
            selection,
            Selection::ALL,
            "shared test inputs retain the full matrix"
        );
    }

    #[test]
    fn shared_inputs_stay_on_full_matrix() {
        for path in [
            "packages/app/src/playback.ts",
            "packages/contracts/src/generated.ts",
            "crates/core/src/lib.rs",
            "tooling/xtask/src/main.rs",
            "Cargo.lock",
            ".nsh-version",
            "rust-toolchain.toml",
            ".github/workflows/ci.yml",
            "",
        ] {
            assert_eq!(classify(path), None, "{path}");
        }
    }

    #[test]
    fn composition_roots_and_shared_roots_use_ownership_table() {
        assert_eq!(
            classify("packages/app/src/desktop/pages/Home.tsx"),
            Some(Selection {
                desktop: true,
                ui: true,
                ..Selection::NONE
            })
        );
        assert_eq!(
            classify("packages/app/src/tv/pages/Search.tsx"),
            Some(Selection {
                tv: true,
                ui: true,
                ..Selection::NONE
            })
        );
        assert_eq!(classify("packages/app/src/shared/store.ts"), None);
        assert_eq!(
            classify_reason("packages/app/src/desktop/pages/Home.tsx").category,
            "desktop"
        );
    }

    #[test]
    fn combines_paths_and_undecidable_paths_restore_full_matrix() {
        assert_eq!(
            combine(&[classify("apps/tv/App.tsx"), classify("docs/README.md")]),
            Selection {
                tv: true,
                ui: true,
                ..Selection::NONE
            }
        );
        assert_eq!(
            combine(&[
                classify("apps/tv/App.tsx"),
                classify("crates/core/src/lib.rs")
            ]),
            Selection::ALL
        );
        assert_eq!(select(&[]), Selection::ALL);
    }

    #[test]
    fn entry_matrix_filters_by_target_and_event() {
        let rows = |event| {
            entry_matrix(Selection::ALL, event)
                .into_iter()
                .map(|row| row.os)
                .collect::<Vec<_>>()
        };
        assert_eq!(rows(None), ["macos-15", "windows-2025"]);
        assert_eq!(rows(Some("pull_request")), ["macos-15"]);
        assert_eq!(rows(Some("merge_group")), ["macos-15", "windows-2025"]);
        assert_eq!(
            entry_matrix(
                Selection {
                    tv: true,
                    ..Selection::NONE
                },
                None
            ),
            Vec::new()
        );
        assert_eq!(entry_matrix_output(Selection::NONE, None), "");
        let parsed: Value = serde_json::from_str(&entry_matrix_output(
            Selection {
                desktop: true,
                ..Selection::NONE
            },
            Some("push"),
        ))
        .unwrap();
        assert_eq!(parsed["include"].as_array().unwrap().len(), 2);
    }

    #[test]
    fn desktop_selection_includes_ui_and_security_tracks_rust() {
        let mut classified = 0;
        for path in [
            "docs/FEATURES.md",
            "README.md",
            "dprint.json",
            ".github/workflows/extended.yml",
            "apps/tv/nsh.json",
            "apps/tv/android/app/build.gradle",
            "apps/desktop/App.test.tsx",
            "apps/harness/App.tsx",
            "packages/ui/src/player.tsx",
            "packages/app/src/desktop/pages/Home.tsx",
            "packages/app/src/desktop/TitleBar.tsx",
            "packages/app/src/tv/pages/Search.tsx",
            "apps/desktop/native/src/lib.rs",
            "contracts/fixtures/playback/manifest.json",
            "services/core-api/src/main.rs",
        ] {
            let Some(selection) = classify(path) else {
                continue;
            };
            classified += 1;
            assert!(
                !selection.desktop || selection.ui,
                "{path}: desktop selection must include ui"
            );
            assert!(
                !selection.titlebar || selection.desktop,
                "{path}: titlebar selection must keep the desktop entry"
            );
            assert_eq!(
                selection.security, selection.rust,
                "{path}: security and rust must be selected together"
            );
        }
        assert!(classified >= 10);
        for selection in [Selection::ALL, Selection::NONE] {
            assert!(!selection.desktop || selection.ui);
            assert!(!selection.titlebar || selection.desktop);
            assert_eq!(selection.security, selection.rust);
        }
    }

    fn git(dir: &Path, args: &[&str]) -> String {
        let output = repository_git(args, dir).unwrap();
        assert!(
            output.status.success(),
            "{}",
            String::from_utf8_lossy(&output.stderr)
        );
        String::from_utf8_lossy(&output.stdout).into_owned()
    }

    fn repository() -> tempfile::TempDir {
        let dir = tempdir().unwrap();
        git(dir.path(), &["init", "--initial-branch=main"]);
        git(
            dir.path(),
            &["config", "user.email", "test@example.invalid"],
        );
        git(dir.path(), &["config", "user.name", "Test"]);
        dir
    }

    #[test]
    fn commit_range_reports_paths_and_first_push_describes_own_commits() {
        let dir = repository();
        fs::write(dir.path().join("a.txt"), "a").unwrap();
        git(dir.path(), &["add", "a.txt"]);
        git(dir.path(), &["commit", "-m", "first"]);
        let base = git(dir.path(), &["rev-parse", "HEAD"]).trim().to_string();
        fs::write(dir.path().join("b.txt"), "b").unwrap();
        git(dir.path(), &["add", "b.txt"]);
        git(dir.path(), &["commit", "-m", "second"]);
        assert_eq!(
            changed_paths(Some(&base), "HEAD", dir.path()).unwrap(),
            vec!["b.txt"]
        );
        assert_eq!(
            select_jobs(Some(&"0".repeat(40)), "HEAD", dir.path()).0,
            Selection::ALL
        );
    }

    #[test]
    fn release_manifest_bump_is_version_only_but_identity_change_is_full_matrix() {
        let dir = repository();
        fs::create_dir_all(dir.path().join("apps/desktop")).unwrap();
        fs::write(
            dir.path().join("apps/desktop/nsh.json"),
            r#"{"id":"dev.hongguo.desktop","version":"0.1.6","build":7}"#,
        )
        .unwrap();
        git(dir.path(), &["add", "-A"]);
        git(dir.path(), &["commit", "-m", "base"]);
        let base = git(dir.path(), &["rev-parse", "HEAD"]).trim().to_string();
        fs::write(
            dir.path().join("apps/desktop/nsh.json"),
            r#"{"id":"dev.hongguo.desktop","version":"0.1.7","build":8}"#,
        )
        .unwrap();
        git(dir.path(), &["add", "-A"]);
        git(dir.path(), &["commit", "-m", "bump"]);
        let bump = select_jobs(Some(&base), "HEAD", dir.path()).0;
        assert!(
            !bump.titlebar,
            "a version-only bump cannot change the title bar"
        );
        assert_eq!(
            bump,
            Selection {
                desktop: true,
                ui: true,
                ..Selection::NONE
            }
        );
        fs::write(
            dir.path().join("apps/desktop/nsh.json"),
            r#"{"id":"other.app","version":"0.1.7","build":8}"#,
        )
        .unwrap();
        git(dir.path(), &["add", "-A"]);
        git(dir.path(), &["commit", "-m", "identity"]);
        assert_eq!(
            select_jobs(Some(&base), "HEAD", dir.path()).0,
            Selection::ALL
        );
    }

    #[test]
    fn git_failure_falls_back_to_full_matrix() {
        let dir = tempdir().unwrap();
        let (selection, _, reasons) = select_jobs(Some("not-a-sha"), "HEAD", dir.path());
        assert_eq!(selection, Selection::ALL);
        assert!(reasons[0].reason.contains("full matrix fallback"));
    }

    #[test]
    fn gate_accepts_full_and_documentation_runs() {
        evaluate_gate(&GateInput {
            results: passed(),
            selection: full(),
            macos_skipped: false,
        })
        .unwrap();
        let mut results = passed();
        for job in [
            "rust",
            "workspace",
            "entry",
            "macos-queue",
            "android",
            "ui",
            "mobile",
            "status-web",
        ] {
            results.insert(job.to_string(), "skipped".to_string());
        }
        evaluate_gate(&GateInput {
            results: results.clone(),
            selection: docs(),
            macos_skipped: false,
        })
        .unwrap();
        let mut explicit_empty = docs();
        explicit_empty["entry"] = json!("{\"include\":[]}");
        evaluate_gate(&GateInput {
            results,
            selection: explicit_empty,
            macos_skipped: false,
        })
        .unwrap();
    }

    #[test]
    fn gate_rejects_needed_skipped_failed_missing_and_unexpected_runs() {
        let mut skipped = passed();
        skipped.insert("rust".to_string(), "skipped".to_string());
        assert!(
            evaluate_gate(&GateInput {
                results: skipped,
                selection: full(),
                macos_skipped: false,
            })
            .is_err()
        );

        let mut failed = passed();
        failed.insert("checks".to_string(), "failure".to_string());
        assert!(
            evaluate_gate(&GateInput {
                results: failed,
                selection: full(),
                macos_skipped: false,
            })
            .is_err()
        );

        let mut missing = passed();
        missing.remove("status-web");
        assert!(
            evaluate_gate(&GateInput {
                results: missing,
                selection: full(),
                macos_skipped: false,
            })
            .is_err()
        );

        assert!(
            evaluate_gate(&GateInput {
                results: passed(),
                selection: docs(),
                macos_skipped: false,
            })
            .is_err()
        );
    }

    #[test]
    fn gate_accepts_android_only_and_rejects_its_skip() {
        let selection = json!({
            "rust": "false",
            "desktop": "false",
            "tv": "false",
            "android": "true",
            "security": "false",
            "ui": "false",
            "status_web": "false",
            "entry": ""
        });
        let mut results = passed();
        for job in ["rust", "workspace", "entry", "ui", "mobile", "status-web"] {
            results.insert(job.to_string(), "skipped".to_string());
        }
        evaluate_gate(&GateInput {
            results: results.clone(),
            selection: selection.clone(),
            macos_skipped: false,
        })
        .unwrap();
        results.insert("android".to_string(), "skipped".to_string());
        assert!(
            evaluate_gate(&GateInput {
                results,
                selection,
                macos_skipped: false,
            })
            .is_err()
        );
    }

    #[test]
    fn mobile_gate_requires_its_job_and_rejects_unexpected_other_targets() {
        let mut selection = docs();
        selection["mobile"] = json!("true");
        let mut results = passed();
        for job in ["rust", "workspace", "entry", "android", "ui", "status-web"] {
            results.insert(job.to_string(), "skipped".to_string());
        }
        evaluate_gate(&GateInput {
            results: results.clone(),
            selection: selection.clone(),
            macos_skipped: false,
        })
        .unwrap();
        results.insert("mobile".to_string(), "skipped".to_string());
        assert!(
            evaluate_gate(&GateInput {
                results: results.clone(),
                selection: selection.clone(),
                macos_skipped: false,
            })
            .is_err()
        );
        results.remove("mobile");
        assert!(
            evaluate_gate(&GateInput {
                results,
                selection,
                macos_skipped: false,
            })
            .is_err()
        );
    }

    #[test]
    fn gate_treats_security_as_workspace_work() {
        let selection = json!({
            "rust": "false",
            "desktop": "false",
            "tv": "false",
            "android": "false",
            "security": "true",
            "ui": "false",
            "status_web": "false",
            "entry": ""
        });
        let mut results = passed();
        for job in ["rust", "entry", "android", "ui", "mobile", "status-web"] {
            results.insert(job.to_string(), "skipped".to_string());
        }
        evaluate_gate(&GateInput {
            results: results.clone(),
            selection: selection.clone(),
            macos_skipped: false,
        })
        .unwrap();
        results.insert("workspace".to_string(), "skipped".to_string());
        assert!(
            evaluate_gate(&GateInput {
                results,
                selection,
                macos_skipped: false,
            })
            .is_err()
        );
    }

    #[test]
    fn gate_accepts_abandoned_entry_only_after_a_macos_queue_skip() {
        for status in ["cancelled", "abandoned"] {
            let mut entry_cancelled = passed();
            entry_cancelled.insert("entry".to_string(), status.to_string());
            assert!(
                evaluate_gate(&GateInput {
                    results: entry_cancelled.clone(),
                    selection: full(),
                    macos_skipped: false,
                })
                .is_err()
            );
            evaluate_gate(&GateInput {
                results: entry_cancelled,
                selection: full(),
                macos_skipped: true,
            })
            .unwrap();
        }

        let mut watchdog_skipped = passed();
        watchdog_skipped.insert("macos-queue".to_string(), "skipped".to_string());
        assert!(
            evaluate_gate(&GateInput {
                results: watchdog_skipped,
                selection: full(),
                macos_skipped: true,
            })
            .is_err()
        );
    }
}
