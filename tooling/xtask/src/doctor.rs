use std::env;
use std::fs;
use std::path::{Path, PathBuf};

use anyhow::{Context, Result, anyhow, bail};
use serde::Serialize;
use serde_json::Value;

use crate::cli::{DoctorArgs, Target};
use crate::process::{
    executable, find_on_path, home_dir, nsh_version, output, read_json, root, rust_version,
};
use crate::tools::{ToolSpec, host_triple, probe_tool, tool_supported, tools_manifest};

#[derive(Clone, Debug, Serialize)]
pub struct Check {
    pub name: String,
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub actual: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub expected: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub hint: Option<String>,
}

impl Check {
    fn ok(name: &str, actual: impl Into<String>) -> Self {
        Self {
            name: name.to_string(),
            ok: true,
            actual: Some(actual.into()),
            expected: None,
            error: None,
            hint: None,
        }
    }

    fn failed(
        name: &str,
        expected: impl Into<String>,
        actual: Option<String>,
        error: impl Into<String>,
        hint: impl Into<String>,
    ) -> Self {
        Self {
            name: name.to_string(),
            ok: false,
            actual,
            expected: Some(expected.into()),
            error: Some(error.into()),
            hint: Some(hint.into()),
        }
    }
}

fn command_version(path: &Path, args: &[&str]) -> Result<String> {
    output(path.to_string_lossy().as_ref(), args)
}

fn check_executable(name: &str, args: &[&str], expected: Option<&str>) -> Check {
    let path = find_on_path(name);
    let Some(path) = path else {
        return Check::failed(
            name,
            expected.unwrap_or("installed"),
            None,
            format!("{name} was not found on PATH"),
            format!("install {name} and ensure it is available on PATH"),
        );
    };
    match command_version(&path, args) {
        Ok(actual) => {
            let first_line = actual.lines().next().unwrap_or(&actual).trim().to_string();
            if let Some(expected) = expected
                && !actual.contains(expected)
            {
                return Check::failed(
                    name,
                    expected,
                    Some(first_line),
                    format!("expected {expected}"),
                    format!("install the pinned {name} version {expected}"),
                );
            }
            Check::ok(name, first_line)
        }
        Err(error) => Check::failed(
            name,
            expected.unwrap_or("working executable"),
            None,
            format!("{error:#}"),
            format!("repair the {name} installation"),
        ),
    }
}

fn check_pinned_executable(name: &str, args: &[&str], expected: &str) -> Check {
    let Some(path) = find_on_path(name) else {
        return Check::failed(
            name,
            expected,
            None,
            format!("{name} was not found"),
            format!("run `cargo xtask tools install --tool {name}` or install {name} {expected}"),
        );
    };
    match command_version(&path, args) {
        Ok(actual) => {
            let version = crate::tools::version_from_output(&actual);
            if version
                .as_deref()
                .is_some_and(|version| crate::tools::versions_match(version, expected))
            {
                Check::ok(name, actual.lines().next().unwrap_or(&actual).trim())
            } else {
                Check::failed(
                    name,
                    expected,
                    Some(actual.lines().next().unwrap_or(&actual).trim().to_string()),
                    format!("version does not match {expected}"),
                    format!("run `cargo xtask tools install --tool {name}`"),
                )
            }
        }
        Err(error) => Check::failed(
            name,
            expected,
            None,
            format!("{error:#}"),
            format!("run `cargo xtask tools install --tool {name}`"),
        ),
    }
}

fn check_tool(name: &str, spec: &ToolSpec, optional: bool) -> Option<Check> {
    let triple = match host_triple() {
        Ok(triple) => triple,
        Err(error) => {
            return Some(Check::failed(
                name,
                &spec.version,
                None,
                error.to_string(),
                "run on a supported host",
            ));
        }
    };
    if !tool_supported(spec, &triple) {
        return if optional {
            None
        } else {
            Some(Check::failed(
                name,
                &spec.version,
                Some(triple),
                "unsupported on this host",
                "install the tool on a supported host or pass --target for another target",
            ))
        };
    }
    match probe_tool(name, spec) {
        Ok(actual) if crate::tools::versions_match(&actual, &spec.version) => {
            Some(Check::ok(name, actual))
        }
        Ok(actual) => Some(Check::failed(
            name,
            &spec.version,
            Some(actual),
            format!("version does not match pinned {}", spec.version),
            format!("run `cargo xtask tools install --tool {name}`"),
        )),
        Err(error) => Some(Check::failed(
            name,
            &spec.version,
            None,
            format!("{error:#}"),
            format!("run `cargo xtask tools install --tool {name}`"),
        )),
    }
}

fn android_sdk() -> PathBuf {
    env::var_os("ANDROID_HOME")
        .or_else(|| env::var_os("ANDROID_SDK_ROOT"))
        .map(PathBuf::from)
        .or_else(|| {
            home_dir().map(|home| {
                if cfg!(target_os = "macos") {
                    home.join("Library/Android/sdk")
                } else {
                    home.join("Android/Sdk")
                }
            })
        })
        .unwrap_or_else(|| PathBuf::from("Android/Sdk"))
}

fn java_home_candidates() -> Vec<PathBuf> {
    let mut candidates = Vec::new();
    if let Some(value) = env::var_os("JAVA_HOME") {
        candidates.push(PathBuf::from(value));
    }
    if cfg!(target_os = "macos") {
        candidates.push(PathBuf::from(
            "/opt/homebrew/opt/openjdk@25/libexec/openjdk.jdk/Contents/Home",
        ));
        candidates.push(PathBuf::from(
            "/opt/homebrew/opt/openjdk/libexec/openjdk.jdk/Contents/Home",
        ));
    }
    candidates
}

fn gradle_java_home_candidates() -> Vec<PathBuf> {
    let mut candidates = Vec::new();
    if let Some(value) = env::var_os("TV_JAVA_HOME") {
        candidates.push(PathBuf::from(value));
    }
    if let Some(value) = env::var_os("JAVA_HOME_17_X64") {
        candidates.push(PathBuf::from(value));
    }
    if cfg!(target_os = "macos") {
        candidates.push(PathBuf::from(
            "/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home",
        ));
        candidates.push(PathBuf::from(
            "/usr/local/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home",
        ));
    }
    if cfg!(target_os = "linux") {
        candidates.push(PathBuf::from("/usr/lib/jvm/java-17-openjdk-amd64"));
        candidates.push(PathBuf::from("/usr/lib/jvm/temurin-17-jdk-amd64"));
    }
    candidates
}

fn java_version_in(home: &Path) -> Result<String> {
    let java = home
        .join("bin")
        .join(crate::process::executable_name("java"));
    if !java.is_file() {
        bail!("{} is missing", java.display());
    }
    let output = crate::process::capture(&java, &["-version"], root(), &[])
        .with_context(|| format!("cannot run {}", java.display()))?;
    if !output.status.success() {
        bail!("{} -version exited with {}", java.display(), output.status);
    }
    let mut text = String::from_utf8_lossy(&output.stdout).into_owned();
    text.push_str(&String::from_utf8_lossy(&output.stderr));
    Ok(text.trim().to_string())
}

fn find_java_home(candidates: &[PathBuf], version: &str, name: &str) -> Check {
    let mut last_actual = None;
    for candidate in candidates {
        if !candidate
            .join("bin")
            .join(crate::process::executable_name("java"))
            .is_file()
        {
            continue;
        }
        match java_version_in(candidate) {
            Ok(actual) => {
                let matches = if version.contains('.') {
                    actual.contains(&format!("\"{version}\""))
                } else {
                    actual.contains(&format!("\"{version}."))
                        || actual.contains(&format!("\"{version}\""))
                        || actual.contains(&format!(" {version}."))
                };
                if matches {
                    return Check::ok(
                        name,
                        format!(
                            "{} ({})",
                            candidate.display(),
                            actual.lines().next().unwrap_or("")
                        ),
                    );
                }
                last_actual = Some(format!(
                    "{}: {}",
                    candidate.display(),
                    actual.lines().next().unwrap_or("")
                ));
            }
            Err(error) => last_actual = Some(error.to_string()),
        }
    }
    Check::failed(
        name,
        version,
        last_actual,
        format!("JDK {version} was not found"),
        if version == "17" {
            "set TV_JAVA_HOME to JDK 17 for Gradle"
        } else {
            "install the pinned JDK and set JAVA_HOME"
        },
    )
}

fn read_revision(path: &Path) -> String {
    fs::read_to_string(path)
        .ok()
        .and_then(|text| {
            text.lines()
                .find_map(|line| line.strip_prefix("Pkg.Revision=").map(str::trim))
                .map(str::to_string)
        })
        .unwrap_or_else(|| "unknown".to_string())
}

fn tv_checks(checks: &mut Vec<Check>) -> Result<()> {
    let tv = read_json(&root().join("tooling/tv-toolchain.json"))?;
    let jdk_version = tv
        .pointer("/jdk/version")
        .and_then(Value::as_str)
        .unwrap_or("25.0.3");
    let gradle_jdk = tv
        .pointer("/gradleJdk/version")
        .and_then(Value::as_str)
        .unwrap_or("17");
    checks.push(find_java_home(&java_home_candidates(), jdk_version, "jdk"));
    checks.push(find_java_home(
        &gradle_java_home_candidates(),
        gradle_jdk,
        "gradle-jdk",
    ));

    let sdk = android_sdk();
    let platform = tv
        .pointer("/android/platform")
        .and_then(Value::as_str)
        .unwrap_or("android-35");
    let build_tools = tv
        .pointer("/android/buildTools")
        .and_then(Value::as_str)
        .unwrap_or("35.0.1");
    let ndk = tv
        .pointer("/android/ndk")
        .and_then(Value::as_str)
        .unwrap_or("27.2.12479018");

    let platform_dir = sdk.join("platforms").join(platform);
    if platform_dir.join("android.jar").is_file() {
        checks.push(Check::ok(
            "android-platform",
            format!(
                "{} ({})",
                platform_dir.display(),
                read_revision(&platform_dir.join("source.properties"))
            ),
        ));
    } else {
        checks.push(Check::failed(
            "android-platform",
            platform,
            Some(platform_dir.display().to_string()),
            "android.jar is missing",
            format!("install Android SDK platform {platform}"),
        ));
    }

    let build_dir = sdk.join("build-tools").join(build_tools);
    let build_required = ["aapt2", "zipalign", "apksigner"];
    let missing = build_required
        .iter()
        .filter(|name| {
            !build_dir
                .join(crate::process::executable_name(name))
                .is_file()
        })
        .copied()
        .collect::<Vec<_>>();
    if missing.is_empty() {
        checks.push(Check::ok(
            "android-build-tools",
            format!(
                "{} ({})",
                build_dir.display(),
                read_revision(&build_dir.join("source.properties"))
            ),
        ));
    } else {
        checks.push(Check::failed(
            "android-build-tools",
            build_tools,
            Some(build_dir.display().to_string()),
            format!("missing {}", missing.join(", ")),
            format!("install Android build-tools {build_tools}"),
        ));
    }

    let ndk_dir = sdk.join("ndk").join(ndk);
    if ndk_dir.join("source.properties").is_file() {
        checks.push(Check::ok(
            "android-ndk",
            format!(
                "{} ({})",
                ndk_dir.display(),
                read_revision(&ndk_dir.join("source.properties"))
            ),
        ));
    } else {
        checks.push(Check::failed(
            "android-ndk",
            ndk,
            Some(ndk_dir.display().to_string()),
            "NDK source.properties is missing",
            format!("install Android NDK {ndk}"),
        ));
    }

    checks.push(check_executable("adb", &["version"], None));
    let wrapper = root().join("apps/tv/android/gradle/wrapper/gradle-wrapper.properties");
    match fs::read_to_string(&wrapper) {
        Ok(text)
            if text.lines().any(|line| {
                line.strip_prefix("distributionSha256Sum=")
                    .is_some_and(|value| {
                        value.len() == 64
                            && value.chars().all(|character| character.is_ascii_hexdigit())
                    })
            }) =>
        {
            checks.push(Check::ok("gradle-wrapper", wrapper.display().to_string()))
        }
        Ok(_) => checks.push(Check::failed(
            "gradle-wrapper",
            "distributionSha256Sum=<64 hex>",
            None,
            "Gradle distribution checksum is missing",
            "pin the Gradle wrapper checksum",
        )),
        Err(error) => checks.push(Check::failed(
            "gradle-wrapper",
            "readable gradle-wrapper.properties",
            None,
            error.to_string(),
            "restore the TV Gradle wrapper",
        )),
    }

    let targets = tv
        .get("rustTargets")
        .and_then(Value::as_array)
        .map(|items| {
            items
                .iter()
                .filter_map(Value::as_str)
                .map(str::to_string)
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();
    let rustup = executable("rustup");
    match output(
        rustup.to_string_lossy().as_ref(),
        &["target", "list", "--installed"],
    ) {
        Ok(installed) => {
            let installed = installed
                .lines()
                .map(str::trim)
                .collect::<std::collections::BTreeSet<_>>();
            let missing = targets
                .iter()
                .filter(|target| !installed.contains(target.as_str()))
                .cloned()
                .collect::<Vec<_>>();
            if missing.is_empty() {
                checks.push(Check::ok("rust-android-targets", targets.join(", ")));
            } else {
                checks.push(Check::failed(
                    "rust-android-targets",
                    targets.join(", "),
                    Some(installed.into_iter().collect::<Vec<_>>().join(", ")),
                    format!("missing Rust targets: {}", missing.join(", ")),
                    "run `rustup target add` for the missing targets",
                ));
            }
        }
        Err(error) => checks.push(Check::failed(
            "rust-android-targets",
            targets.join(", "),
            None,
            format!("{error:#}"),
            "repair rustup",
        )),
    }

    checks.push(check_nsh_android_runtime(&tv));
    if env::var_os("HONGGUO_TV_REQUIRE_DEVICE").is_some() {
        checks.push(check_single_android_device());
    }
    Ok(())
}

fn check_nsh_android_runtime(tv: &Value) -> Check {
    let version = tv
        .pointer("/nsh/version")
        .and_then(Value::as_str)
        .unwrap_or("");
    let commit = tv
        .pointer("/nsh/commit")
        .and_then(Value::as_str)
        .unwrap_or("");
    let runtime_rel = tv
        .pointer("/nsh/runtime")
        .and_then(Value::as_str)
        .unwrap_or("android/release");
    let distribution = match crate::process::nsh_distribution() {
        Ok(path) => path,
        Err(error) => {
            return Check::failed(
                "nsh-android-runtime",
                format!("NSH {version} ({commit})"),
                None,
                format!("{error:#}"),
                "install the pinned NSH distribution with the android component",
            );
        }
    };
    let metadata_path = distribution.join("components/android.json");
    let metadata = match read_json(&metadata_path) {
        Ok(value) => value,
        Err(error) => {
            return Check::failed(
                "nsh-android-runtime",
                format!("NSH {version} ({commit})"),
                None,
                format!("{error:#}"),
                "run `nsh component add android`",
            );
        }
    };
    let actual_version = metadata
        .get("version")
        .map(|value| value.to_string().trim_matches('"').to_string())
        .unwrap_or_default();
    let actual_commit = metadata.get("commit").and_then(Value::as_str).unwrap_or("");
    if actual_version != version || actual_commit != commit {
        return Check::failed(
            "nsh-android-runtime",
            format!("{version} ({commit})"),
            Some(format!("{actual_version} ({actual_commit})")),
            "NSH Android component does not match tv-toolchain.json",
            "install the NSH version pinned by .nsh-version",
        );
    }
    let runtime = distribution.join("runtime").join(runtime_rel);
    let required = [
        "classes.dex",
        "lib/arm64-v8a/libnsh.so",
        "lib/armeabi-v7a/libnsh.so",
        "lib/x86_64/libnsh.so",
    ];
    let missing = required
        .iter()
        .filter(|path| !runtime.join(path).is_file())
        .copied()
        .collect::<Vec<_>>();
    if missing.is_empty() {
        Check::ok(
            "nsh-android-runtime",
            format!("{} ({actual_version}, {actual_commit})", runtime.display()),
        )
    } else {
        Check::failed(
            "nsh-android-runtime",
            format!("{version} ({commit})"),
            Some(runtime.display().to_string()),
            format!("runtime is missing {}", missing.join(", ")),
            "reinstall the NSH android component",
        )
    }
}

fn check_single_android_device() -> Check {
    let adb = executable("adb");
    match output(adb.to_string_lossy().as_ref(), &["devices", "-l"]) {
        Ok(text) => {
            let ready = text
                .lines()
                .filter(|line| {
                    let mut parts = line.split_whitespace();
                    matches!((parts.next(), parts.next()), (Some(_), Some("device")))
                })
                .collect::<Vec<_>>();
            if ready.len() == 1 {
                Check::ok("android-device", ready[0].trim())
            } else {
                Check::failed(
                    "android-device",
                    "exactly one ready Android device",
                    Some(format!("{} ready device(s)", ready.len())),
                    "expected exactly one ready device",
                    "start or connect the pinned TV emulator",
                )
            }
        }
        Err(error) => Check::failed(
            "android-device",
            "exactly one ready Android device",
            None,
            format!("{error:#}"),
            "ensure adb is installed and the TV emulator is running",
        ),
    }
}

pub fn collect(args: &DoctorArgs) -> Result<Vec<Check>> {
    let mut checks = Vec::new();
    let expected_nsh = nsh_version()?;
    checks.push(check_pinned_executable(
        "nsh",
        &["--version"],
        &expected_nsh,
    ));
    let expected_rust = rust_version()?;
    checks.push(check_pinned_executable(
        "rustc",
        &["--version"],
        &expected_rust,
    ));
    checks.push(check_executable(
        "cargo",
        &["--version"],
        Some(&expected_rust),
    ));
    checks.push(check_executable("rustfmt", &["--version"], None));
    checks.push(check_executable(
        "cargo-clippy",
        &["clippy", "--version"],
        None,
    ));

    if args.all {
        let manifest = tools_manifest(root())?;
        let mut names = manifest.tools.keys().cloned().collect::<Vec<_>>();
        names.sort();
        for name in names {
            let spec = manifest
                .tool(&name)
                .ok_or_else(|| anyhow!("tooling/tools.json is missing {name}"))?;
            if let Some(check) = check_tool(&name, spec, true) {
                checks.push(check);
            }
        }
    }
    if args.target == Some(Target::Tv) || args.all {
        tv_checks(&mut checks)?;
    }
    Ok(checks)
}

pub fn run(args: DoctorArgs) -> Result<()> {
    let checks = collect(&args)?;
    if args.json {
        let report = serde_json::json!({
            "target": args.target.map_or("portable", Target::as_str),
            "checks": checks,
        });
        println!("{}", serde_json::to_string_pretty(&report)?);
    } else {
        for check in &checks {
            if check.ok {
                println!(
                    "ok   {:<24} {}",
                    check.name,
                    check.actual.as_deref().unwrap_or("ready")
                );
            } else {
                eprintln!(
                    "FAIL {:<24} expected {}; actual {}; {}{}",
                    check.name,
                    check.expected.as_deref().unwrap_or("ready"),
                    check.actual.as_deref().unwrap_or("missing"),
                    check.error.as_deref().unwrap_or("failed"),
                    check
                        .hint
                        .as_ref()
                        .map(|hint| format!("; hint: {hint}"))
                        .unwrap_or_default()
                );
            }
        }
    }
    let failures = checks.iter().filter(|check| !check.ok).collect::<Vec<_>>();
    if failures.is_empty() {
        Ok(())
    } else {
        bail!(
            "Toolchain prerequisites failed ({} issue(s)). See docs/ENGINEERING.md.",
            failures.len()
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn failed_check_carries_expected_and_actual() {
        let check = check_pinned_executable("definitely-missing-tool", &["--version"], "1.2.3");
        assert!(!check.ok);
        assert_eq!(check.expected.as_deref(), Some("1.2.3"));
        assert!(check.error.unwrap().contains("not found"));
    }
}
