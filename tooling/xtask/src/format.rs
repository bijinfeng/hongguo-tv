use std::path::Path;

use anyhow::{Context, Result, anyhow, bail};

use crate::cli::FormatArgs;
use crate::process::{Job, executable, read_json, root, run_in, rust_environment};

pub fn dprint_job(check: bool) -> Job {
    Job::new(
        if check { "dprint check" } else { "dprint fmt" },
        executable("dprint"),
        &[if check { "check" } else { "fmt" }],
    )
}

pub fn rustfmt_job(check: bool) -> Job {
    let mut job = Job::new(
        "rustfmt",
        executable("cargo"),
        if check {
            &["fmt", "--all", "--", "--check"]
        } else {
            &["fmt", "--all"]
        },
    );
    for (key, value) in rust_environment().unwrap_or_default() {
        job = job.env(key, value);
    }
    job
}

fn verify_config(base: &Path) -> Result<()> {
    let path = base.join("dprint.json");
    let text = std::fs::read_to_string(&path)
        .with_context(|| format!("cannot read {}", path.display()))?;
    if text.contains("node_modules") {
        bail!("dprint.json must not reference node_modules");
    }
    let config = read_json(&path)?;
    let includes = config
        .get("includes")
        .and_then(serde_json::Value::as_array)
        .ok_or_else(|| anyhow!("dprint.json must declare includes"))?;
    let joined = includes
        .iter()
        .filter_map(serde_json::Value::as_str)
        .collect::<Vec<_>>()
        .join("\n");
    for required in ["tsx", "json", "toml", "md"] {
        if !joined.contains(required) {
            bail!("dprint.json includes do not cover {required}");
        }
    }
    if joined.contains("apps/site") || joined.contains("openspec") {
        bail!("dprint.json must exclude isolated or historical trees");
    }
    let excludes = config
        .get("excludes")
        .and_then(serde_json::Value::as_array)
        .ok_or_else(|| anyhow!("dprint.json must declare excludes"))?;
    let excludes = excludes
        .iter()
        .filter_map(serde_json::Value::as_str)
        .collect::<Vec<_>>()
        .join("\n");
    for required in [
        "**/.nsh/**",
        "packages/contracts/src/generated.ts",
        "contracts/openapi.json",
        "openspec/**",
        "runtime.generated.json",
    ] {
        if !excludes.contains(required) {
            bail!("dprint.json excludes are missing {required}");
        }
    }
    let plugins = config
        .get("plugins")
        .and_then(serde_json::Value::as_array)
        .ok_or_else(|| anyhow!("dprint.json must declare pinned plugin URLs"))?;
    if plugins.is_empty()
        || plugins
            .iter()
            .filter_map(serde_json::Value::as_str)
            .any(|plugin| !plugin.starts_with("https://plugins.dprint.dev/"))
    {
        bail!("dprint.json plugins must be pinned HTTPS WASM URLs");
    }
    Ok(())
}

pub fn run(args: FormatArgs) -> Result<()> {
    verify_config(root())?;
    let environment = rust_environment()?;
    let dprint = dprint_job(args.check);
    let rustfmt = rustfmt_job(args.check);
    let mut failures = Vec::new();
    let dprint_result = run_in(&dprint.command, &dprint.args, &dprint.cwd, &dprint.env);
    if let Err(error) = dprint_result {
        failures.push(format!("dprint: {error:#}"));
    }
    let rustfmt_result = run_in(&rustfmt.command, &rustfmt.args, &rustfmt.cwd, &environment);
    if let Err(error) = rustfmt_result {
        failures.push(format!("rustfmt: {error:#}"));
    }
    if failures.is_empty() {
        Ok(())
    } else {
        bail!("formatting failed:\n{}", failures.join("\n"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn checked_in_dprint_config_covers_product_files_without_node() {
        verify_config(root()).unwrap();
        let config = read_json(&root().join("dprint.json")).unwrap();
        let text = serde_json::to_string(&config).unwrap();
        assert!(!text.contains("node_modules"));
        assert!(!text.contains("apps/site"));
    }

    #[test]
    fn check_commands_are_read_only() {
        assert_eq!(dprint_job(true).args, vec!["check"]);
        assert_eq!(dprint_job(false).args, vec!["fmt"]);
        assert!(rustfmt_job(true).args.contains(&"--check".to_string()));
        assert!(!rustfmt_job(false).args.contains(&"--check".to_string()));
    }
}
