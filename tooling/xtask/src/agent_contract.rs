use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::path::Path;

use anyhow::{Context, Result, bail};
use regex::Regex;
use serde_json::Value;

use crate::process::nsh_version;

pub const AGENTS_MAX_BYTES: usize = 3072;

pub const CURRENT_DOCS: [&str; 20] = [
    "AGENTS.md",
    "packages/ui/AGENTS.md",
    "README.md",
    "DESIGN.md",
    "docs/README.md",
    "docs/PRODUCT.md",
    "docs/ARCHITECTURE.md",
    "docs/ENGINEERING.md",
    "docs/feature-ledger.md",
    "docs/development.md",
    "docs/FEATURES.md",
    "docs/RELEASE.md",
    "docs/design/tv-redesign.md",
    "packages/ui/README.md",
    "packages/app/README.md",
    "packages/core-client/README.md",
    "contracts/README.md",
    "services/status/README.md",
    "crates/provider-hongguo/src/playback/README.md",
    "crates/native-bridge/README.md",
];

pub fn nsh_requirement(version: &str) -> Result<String> {
    let pattern = Regex::new(r"^(\d+)\.(\d+)\.")?;
    let captures = pattern
        .captures(version)
        .ok_or_else(|| anyhow::anyhow!("Unsupported NSH version: {version}"))?;
    let major = &captures[1];
    let minor = captures[2].parse::<u64>()?;
    Ok(format!(">={major}.{minor}, <{major}.{}", minor + 1))
}

pub fn markdown_links(text: &str) -> Vec<String> {
    let fence = Regex::new(r"(?s)```.*?```").expect("fence regex");
    let without_fences = fence.replace_all(text, |captures: &regex::Captures<'_>| {
        captures[0]
            .chars()
            .map(|character| if character == '\n' { '\n' } else { ' ' })
            .collect::<String>()
    });
    let link = Regex::new(r#"\]\(([^)\s]+)(?:\s+"[^"]*")?\)"#).expect("link regex");
    let external = Regex::new(r"(?i)^(?:[a-z][a-z0-9+.-]*:|//)").expect("external regex");
    link.captures_iter(&without_fences)
        .filter_map(|capture| capture.get(1))
        .map(|value| {
            value
                .as_str()
                .trim_matches(|character| character == '<' || character == '>')
        })
        .filter(|target| {
            !target.is_empty() && !target.starts_with('#') && !external.is_match(target)
        })
        .map(str::to_string)
        .collect()
}

pub fn heading_slugs(text: &str) -> BTreeSet<String> {
    let fence = Regex::new(r"(?s)```.*?```").expect("fence regex");
    let without_fences = fence.replace_all(text, "");
    let heading = Regex::new(r"(?m)^(#{1,6})\s+(.*)$").expect("heading regex");
    let tags = Regex::new(r"<[^>]+>").expect("tag regex");
    let punctuation = Regex::new(r"[^\p{L}\p{N}\s_-]").expect("unicode punctuation regex");
    let whitespace = Regex::new(r"\s").expect("whitespace regex");
    let mut seen = BTreeMap::<String, usize>::new();
    let mut slugs = BTreeSet::new();
    for capture in heading.captures_iter(&without_fences) {
        let raw = capture.get(2).map(|value| value.as_str()).unwrap_or("");
        let lower = raw.trim().to_lowercase();
        let without_tags = tags.replace_all(&lower, "");
        let without_punctuation = punctuation.replace_all(&without_tags, "");
        let base = whitespace
            .replace_all(&without_punctuation, "-")
            .to_string();
        let count = seen.entry(base.clone()).or_default();
        let slug = if *count == 0 {
            base.clone()
        } else {
            format!("{base}-{count}")
        };
        *count += 1;
        slugs.insert(slug);
    }
    slugs
}

fn tracked_files(base: &Path) -> Result<Vec<String>> {
    let output = crate::process::capture(
        "git",
        &[
            "ls-files",
            "--cached",
            "--others",
            "--exclude-standard",
            "-z",
        ],
        base,
        &[],
    )
    .context("cannot run git ls-files")?;
    if !output.status.success() {
        bail!(
            "git ls-files failed: {}",
            String::from_utf8_lossy(&output.stderr).trim()
        );
    }
    Ok(output
        .stdout
        .split(|byte| *byte == 0)
        .filter(|entry| !entry.is_empty())
        .map(|entry| String::from_utf8_lossy(entry).replace('\\', "/"))
        .collect())
}

fn read_json(path: &Path) -> Result<Value> {
    let text =
        fs::read_to_string(path).with_context(|| format!("cannot read {}", path.display()))?;
    serde_json::from_str(&text).with_context(|| format!("cannot parse {}", path.display()))
}

fn exists(path: &Path) -> bool {
    path.exists()
}

fn product_source(path: &str) -> bool {
    path.starts_with("apps/desktop/")
        || path.starts_with("apps/tv/")
        || path.starts_with("apps/harness/")
        || path.starts_with("packages/app/")
        || path.starts_with("packages/ui/")
        || path.starts_with("packages/core-client/")
        || path.starts_with("packages/contracts/")
}

pub fn check(base: &Path) -> Result<()> {
    let mut failures = Vec::new();
    let agents_path = base.join("AGENTS.md");
    let agents =
        fs::read(&agents_path).with_context(|| format!("cannot read {}", agents_path.display()))?;
    if agents.len() > AGENTS_MAX_BYTES {
        failures.push(format!(
            "AGENTS.md is {} bytes; cap is {AGENTS_MAX_BYTES}. Move checked rules into xtask and keep routing here.",
            agents.len()
        ));
    }

    for file in CURRENT_DOCS {
        let path = base.join(file);
        if !exists(&path) {
            failures.push(format!("{file}: current doc is missing"));
            continue;
        }
        let text = fs::read_to_string(&path)?;
        for link in markdown_links(&text) {
            let (target, fragment) = link
                .split_once('#')
                .map_or((link.as_str(), None), |(target, fragment)| {
                    (target, Some(fragment))
                });
            let resolved = if target.is_empty() {
                path.clone()
            } else {
                path.parent().unwrap_or(base).join(target)
            };
            if !exists(&resolved) {
                failures.push(format!("{file}: link target does not exist: {link}"));
                continue;
            }
            if let Some(fragment) = fragment
                && resolved
                    .extension()
                    .and_then(|extension| extension.to_str())
                    .is_some_and(|extension| extension.eq_ignore_ascii_case("md"))
            {
                let anchors = heading_slugs(&fs::read_to_string(&resolved)?);
                if !anchors.contains(fragment) {
                    failures.push(format!("{file}: anchor does not exist: {link}"));
                }
            }
        }
    }

    let tracked = tracked_files(base)?;
    for file in &tracked {
        let path = base.join(file);
        if !exists(&path) {
            continue;
        }
        if file.starts_with(".local/")
            || file.starts_with("artifacts/")
            || file.starts_with("target/")
            || file.starts_with(".nsh/")
            || file.ends_with("runtime.generated.json")
        {
            failures.push(format!(
                "{file}: generated, local, or credential-adjacent path must stay untracked"
            ));
        }
        if file.to_ascii_lowercase().ends_with(".go") {
            failures.push(format!("{file}: Go is retired; keep behavior in Rust"));
        }
        if product_source(file)
            && (file.to_ascii_lowercase().ends_with(".css")
                || file.to_ascii_lowercase().ends_with(".html"))
        {
            failures.push(format!(
                "{file}: product source has no parallel CSS/HTML implementation"
            ));
        }
        if product_source(file)
            && file.ends_with(".test.tsx")
            && !matches!(
                file.as_str(),
                "apps/desktop/App.test.tsx"
                    | "apps/tv/App.test.tsx"
                    | "apps/mobile/App.test.tsx"
                    | "apps/harness/App.test.tsx"
            )
        {
            failures.push(format!(
                "{file}: only one native test entry per app; mount suites through Preview.tsx"
            ));
        }
    }

    let expected_nsh = nsh_version()?;
    let requirement = nsh_requirement(&expected_nsh)?;
    for app in ["desktop", "tv", "mobile", "harness"] {
        let entry = format!("apps/{app}/App.test.tsx");
        if !tracked.contains(&entry) {
            failures.push(format!("{entry}: native test entry is missing"));
        }
        if app != "harness" && !exists(&base.join(format!("apps/{app}/Preview.tsx"))) {
            failures.push(format!(
                "apps/{app}/Preview.tsx: shared suite entry is missing"
            ));
        }
        let manifest_path = base.join(format!("apps/{app}/nsh.json"));
        let manifest = match read_json(&manifest_path) {
            Ok(value) => value,
            Err(error) => {
                failures.push(format!("apps/{app}/nsh.json: {error:#}"));
                continue;
            }
        };
        if manifest.get("nsh").and_then(Value::as_str) != Some(requirement.as_str()) {
            failures.push(format!(
                "apps/{app}/nsh.json: \"nsh\" must be {:?} for .nsh-version {expected_nsh}",
                requirement
            ));
        }
        // Every app, including the acceptance harness, anchors its NSH test host to the
        // workspace lock through a native crate; the harness crate adds no business API.
        let rust = manifest.get("rust").and_then(Value::as_str);
        if rust != Some("native") {
            failures.push(format!(
                "apps/{app}/nsh.json: apps must declare \"rust\": \"native\""
            ));
        }
        if !base.join(format!("apps/{app}/native/Cargo.toml")).is_file() {
            failures.push(format!(
                "apps/{app}/native/Cargo.toml: native crate is missing"
            ));
        }
        if let Some(dependencies) = manifest.get("dependencies").and_then(Value::as_object) {
            for dependency in dependencies.keys() {
                if !dependency.starts_with("nsh-") {
                    failures.push(format!(
                        "apps/{app}/nsh.json: {dependency} is not an official nsh package"
                    ));
                }
            }
        }
    }

    for package in ["app", "ui", "core-client", "contracts"] {
        let manifest = base.join(format!("packages/{package}/package.json"));
        if manifest.exists() {
            failures.push(format!(
                "packages/{package}/package.json: npm package metadata is retired; use relative imports"
            ));
        }
    }

    if failures.is_empty() {
        Ok(())
    } else {
        bail!("Agent contract failed:\n{}", failures.join("\n"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn heading_slugs_follow_github_for_current_docs() {
        let slugs = heading_slugs(
            "# 红果 · NSH\n## 9. 安全、测试与可观测性\n## 验收宿主矩阵\n## 重复\n## 重复\n",
        );
        assert!(slugs.contains("红果--nsh"));
        assert!(slugs.contains("9-安全测试与可观测性"));
        assert!(slugs.contains("验收宿主矩阵"));
        assert!(slugs.contains("重复"));
        assert!(slugs.contains("重复-1"));
    }

    #[test]
    fn routing_links_skip_external_and_same_page_anchors() {
        let links = markdown_links(
            "[a](./README.md) [b](https://example.com) [c](#local) [d](docs/X.md#part) ![img](a.png)",
        );
        assert_eq!(
            links,
            vec![
                "./README.md".to_string(),
                "docs/X.md#part".to_string(),
                "a.png".to_string()
            ]
        );
    }

    #[test]
    fn nsh_manifest_guard_follows_pinned_minor() {
        assert_eq!(nsh_requirement("0.9.0").unwrap(), ">=0.9, <0.10");
        assert_eq!(nsh_requirement("0.10.3").unwrap(), ">=0.10, <0.11");
        assert_eq!(nsh_requirement("0.11.0").unwrap(), ">=0.11, <0.12");
    }

    #[test]
    fn tooling_readme_names_every_xtask_subcommand() {
        use clap::CommandFactory;

        let readme = fs::read_to_string(crate::process::root().join("tooling/README.md"))
            .expect("tooling/README.md");
        let command = crate::cli::Cli::command();
        let mut missing = Vec::new();
        for subcommand in command.get_subcommands() {
            let name = subcommand.get_name();
            let mentioned = readme.contains(&format!("`cargo xtask {name}"))
                || readme.contains(&format!("`{name}`"))
                || readme.contains(&format!("`{name} "));
            if !mentioned {
                missing.push(name.to_string());
            }
        }
        assert!(
            missing.is_empty(),
            "tooling/README.md: missing xtask commands {missing:?}"
        );
    }
}
