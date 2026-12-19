use std::collections::{BTreeMap, BTreeSet};
use std::path::Path;

use anyhow::{Context, Result, anyhow, bail};
use serde_json::Value;

use crate::cli::{DepsArgs, DepsCommand};
use crate::process::{read_json, read_text, root};
use crate::tools::tools_manifest;

const CRATES_IO: &str = "registry+https://github.com/rust-lang/crates.io-index";
const LONG_BRIDGE_REPO: &str = "https://github.com/longbridge/nsh-longbridge";
const LONG_BRIDGE_REV: &str = "abffc0390a413a874eb58b302a2d22a7fa09b2ee";
const INDEPENDENT_NSH: [&str; 2] = ["nsh-icon", "nsh-icon-lucide"];
const CORE_NSH: [&str; 3] = ["nsh-base", "nsh-core", "nsh-engine"];
const APPS: [&str; 3] = ["desktop", "harness", "tv"];

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct CargoPackage {
    pub name: String,
    pub version: String,
    pub source: Option<String>,
    pub checksum: Option<String>,
}

pub fn cargo_packages(lockfile: &str) -> Result<Vec<CargoPackage>> {
    let parsed: toml::Value = toml::from_str(lockfile).context("Cargo.lock is not valid TOML")?;
    let packages = parsed
        .get("package")
        .and_then(toml::Value::as_array)
        .ok_or_else(|| anyhow!("Cargo.lock has no [[package]] records"))?;
    let mut result = Vec::with_capacity(packages.len());
    for package in packages {
        let name = package
            .get("name")
            .and_then(toml::Value::as_str)
            .ok_or_else(|| anyhow!("Cargo.lock package has no name"))?;
        let version = package
            .get("version")
            .and_then(toml::Value::as_str)
            .ok_or_else(|| anyhow!("Cargo.lock package {name} has no version"))?;
        result.push(CargoPackage {
            name: name.to_string(),
            version: version.to_string(),
            source: package
                .get("source")
                .and_then(toml::Value::as_str)
                .map(str::to_string),
            checksum: package
                .get("checksum")
                .and_then(toml::Value::as_str)
                .map(str::to_string),
        });
    }
    Ok(result)
}

pub fn validate_cargo_lock(lockfile: &str, nsh_version: &str) -> Result<Vec<CargoPackage>> {
    let packages = cargo_packages(lockfile)?;
    let nsh = packages
        .iter()
        .filter(|entry| entry.name.starts_with("nsh-"))
        .cloned()
        .collect::<Vec<_>>();
    if nsh.is_empty() {
        return Ok(Vec::new());
    }
    let mut production = BTreeMap::<String, Vec<CargoPackage>>::new();
    for entry in &nsh {
        if entry.name == "nsh-longbridge" {
            let source = entry
                .source
                .as_deref()
                .ok_or_else(|| anyhow!("nsh-longbridge has no source"))?;
            let expected =
                format!("git+{LONG_BRIDGE_REPO}?rev={LONG_BRIDGE_REV}#{LONG_BRIDGE_REV}");
            if source != expected {
                bail!(
                    "nsh-longbridge must use reviewed revision {LONG_BRIDGE_REV}, found {source}"
                );
            }
            continue;
        }
        production
            .entry(entry.name.clone())
            .or_default()
            .push(entry.clone());
    }
    for required in CORE_NSH {
        if !production.contains_key(required) {
            bail!("{required} is missing from the production Cargo graph");
        }
    }
    for (name, records) in &production {
        if records.len() != 1 {
            bail!("{name} resolves {} times instead of once", records.len());
        }
        let entry = &records[0];
        if entry.source.as_deref() != Some(CRATES_IO) {
            bail!(
                "{name} must come from crates.io, found {}",
                entry.source.as_deref().unwrap_or("no source")
            );
        }
        if !INDEPENDENT_NSH.contains(&name.as_str()) && entry.version != nsh_version {
            bail!("{name} {} does not match NSH {nsh_version}", entry.version);
        }
        if entry
            .checksum
            .as_deref()
            .is_none_or(|value| value.len() != 64)
        {
            bail!("{name} has no crates.io checksum");
        }
    }
    Ok(production.into_values().flatten().collect())
}

fn validate_nsh_lock(lock: &Value, nsh_version: &str) -> Result<()> {
    let object = lock
        .as_object()
        .ok_or_else(|| anyhow!("nsh.lock must contain an object"))?;
    if object.get("version").and_then(Value::as_u64) != Some(2) {
        bail!("nsh.lock must use schema version 2");
    }
    let packages = object
        .get("packages")
        .and_then(Value::as_array)
        .ok_or_else(|| anyhow!("nsh.lock must contain packages"))?;
    let mut names = BTreeSet::new();
    for package in packages {
        let name = package
            .get("name")
            .and_then(Value::as_str)
            .ok_or_else(|| anyhow!("nsh.lock package has no name"))?;
        if !names.insert(name.to_string()) {
            bail!("nsh.lock resolves {name} more than once");
        }
        let version = package
            .get("version")
            .and_then(Value::as_str)
            .ok_or_else(|| anyhow!("nsh.lock package {name} has no version"))?;
        let source = package
            .get("source")
            .and_then(Value::as_str)
            .ok_or_else(|| anyhow!("nsh.lock package {name} has no source"))?;
        match name {
            "nsh-icon" | "nsh-icon-lucide" => {
                if source != "crates.io" {
                    bail!("{name} must come from crates.io, found {source}");
                }
                if version != "0.2.3" {
                    bail!("{name} must stay on reviewed version 0.2.3, found {version}");
                }
                let checksum = package
                    .get("checksum")
                    .and_then(Value::as_str)
                    .ok_or_else(|| anyhow!("{name} has no checksum"))?;
                if !checksum.starts_with("sha256-") || checksum.len() != 71 {
                    bail!("{name} has an invalid checksum");
                }
            }
            "nsh-longbridge" => {
                if version != "0.1.0" {
                    bail!("nsh-longbridge must stay on version 0.1.0, found {version}");
                }
                let expected = format!("git+{LONG_BRIDGE_REPO}?rev={LONG_BRIDGE_REV}");
                if source != expected {
                    bail!("nsh-longbridge must use reviewed revision {LONG_BRIDGE_REV}");
                }
                if package.get("commit").and_then(Value::as_str) != Some(LONG_BRIDGE_REV) {
                    bail!("nsh-longbridge commit must be {LONG_BRIDGE_REV}");
                }
            }
            other => bail!("unexpected NSH module {other} in nsh.lock"),
        }
    }
    for required in ["nsh-icon", "nsh-icon-lucide", "nsh-longbridge"] {
        if !names.contains(required) {
            bail!("nsh.lock is missing {required}");
        }
    }
    let _ = nsh_version;
    Ok(())
}

pub fn check_all(base: &Path) -> Result<()> {
    let nsh_version = read_text(&base.join(".nsh-version"))?.trim().to_string();
    let mut expected_lock: Option<Value> = None;
    for app in APPS {
        let path = base.join("apps").join(app).join("nsh.lock");
        let lock = read_json(&path).with_context(|| format!("cannot read {}", path.display()))?;
        validate_nsh_lock(&lock, &nsh_version)?;
        if let Some(expected) = &expected_lock {
            if expected != &lock {
                bail!("apps/{app}/nsh.lock differs from the other applications");
            }
        } else {
            expected_lock = Some(lock);
        }
    }
    for file in ["Cargo.lock", "fuzz/Cargo.lock"] {
        let path = base.join(file);
        let lock = read_text(&path)?;
        let packages = validate_cargo_lock(&lock, &nsh_version)?;
        if file == "Cargo.lock" && !packages.iter().any(|entry| entry.name == "nsh-dev") {
            bail!("the native test host needs nsh-dev pinned in its application lock seed");
        }
        println!(
            "{file}: {} NSH packages use the standard dependency graph",
            packages.len()
        );
    }
    let tools = tools_manifest(base)?;
    let nightly = tools
        .tool("fuzz-nightly")
        .ok_or_else(|| anyhow!("tooling/tools.json is missing fuzz-nightly"))?;
    let fuzz_toolchain = read_text(&base.join("fuzz/rust-toolchain.toml"))?;
    let parsed: toml::Value = toml::from_str(&fuzz_toolchain)?;
    let channel = parsed
        .get("toolchain")
        .and_then(|value| value.get("channel"))
        .and_then(toml::Value::as_str)
        .ok_or_else(|| anyhow!("fuzz/rust-toolchain.toml is missing toolchain.channel"))?;
    if channel != nightly.version {
        bail!(
            "fuzz/rust-toolchain.toml uses {channel}, tools.json pins {}",
            nightly.version
        );
    }
    println!("NSH and Cargo lockfiles passed");
    Ok(())
}

pub fn run(args: DepsArgs) -> Result<()> {
    match args.command {
        DepsCommand::Check => check_all(root()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn package(name: &str, version: &str, source: &str) -> String {
        format!(
            "[[package]]\nname = \"{name}\"\nversion = \"{version}\"\nsource = \"{source}\"\nchecksum = \"{}\"\n",
            "a".repeat(64)
        )
    }

    fn production() -> String {
        CORE_NSH
            .iter()
            .map(|name| package(name, "0.10.0", CRATES_IO))
            .collect::<Vec<_>>()
            .join("\n")
    }

    #[test]
    fn reads_package_records_not_dependency_strings() {
        let text = format!(
            "{}\ndependencies = [\n \"nsh-core 0.10.0\",\n]\n",
            production()
        );
        let packages = cargo_packages(&text).unwrap();
        assert_eq!(packages.len(), 3);
        assert_eq!(packages[0].name, "nsh-base");
    }

    #[test]
    fn independent_extensions_keep_their_versions() {
        let lock = [
            production(),
            package("nsh-icon", "0.2.3", CRATES_IO),
            package("nsh-icon-lucide", "0.2.3", CRATES_IO),
            format!(
                "[[package]]\nname = \"nsh-longbridge\"\nversion = \"0.1.0\"\nsource = \"git+{LONG_BRIDGE_REPO}?rev={LONG_BRIDGE_REV}#{LONG_BRIDGE_REV}\"\n"
            ),
        ]
        .join("\n");
        assert_eq!(validate_cargo_lock(&lock, "0.10.0").unwrap().len(), 5);
    }

    #[test]
    fn mixed_release_duplicate_and_git_patch_fail() {
        let mixed = production().replace("version = \"0.10.0\"", "version = \"0.9.0\"");
        assert!(
            validate_cargo_lock(&mixed, "0.10.0")
                .unwrap_err()
                .to_string()
                .contains("does not match NSH")
        );
        let duplicate = format!(
            "{}\n{}",
            production(),
            package("nsh-core", "0.10.0", CRATES_IO)
        );
        assert!(
            validate_cargo_lock(&duplicate, "0.10.0")
                .unwrap_err()
                .to_string()
                .contains("resolves 2 times")
        );
        let patched = production().replace(CRATES_IO, "git+https://github.com/longbridge/nsh#abc");
        assert!(
            validate_cargo_lock(&patched, "0.10.0")
                .unwrap_err()
                .to_string()
                .contains("must come from crates.io")
        );
        let dev = format!(
            "{}\n{}",
            production(),
            package("nsh-dev", "0.10.1", CRATES_IO)
        );
        let error = validate_cargo_lock(&dev, "0.10.0").unwrap_err();
        assert!(
            error
                .to_string()
                .contains("nsh-dev 0.10.1 does not match NSH 0.10.0"),
            "{error}"
        );
    }

    #[test]
    fn application_lock_seed_pins_nsh_dev_for_the_native_test_host() {
        let base = root();
        let lock = read_text(&base.join("Cargo.lock")).unwrap();
        let packages = validate_cargo_lock(&lock, &crate::process::nsh_version().unwrap()).unwrap();
        assert!(
            packages.iter().any(|entry| entry.name == "nsh-dev"),
            "the native test host needs nsh-dev pinned in its application lock seed"
        );
    }

    #[test]
    fn nsh_lock_requires_reviewed_sources_and_versions() {
        let lock = serde_json::json!({
            "version": 2,
            "packages": [
                {"name":"nsh-icon","version":"0.2.3","source":"crates.io","checksum":format!("sha256-{}", "a".repeat(64))},
                {"name":"nsh-icon-lucide","version":"0.2.3","source":"crates.io","checksum":format!("sha256-{}", "b".repeat(64))},
                {"name":"nsh-longbridge","version":"0.1.0","source":format!("git+{LONG_BRIDGE_REPO}?rev={LONG_BRIDGE_REV}"),"commit":LONG_BRIDGE_REV}
            ]
        });
        validate_nsh_lock(&lock, "0.10.0").unwrap();
        let mut bad = lock.clone();
        bad["packages"][2]["commit"] = Value::String("0".repeat(40));
        assert!(validate_nsh_lock(&bad, "0.10.0").is_err());
    }
}
