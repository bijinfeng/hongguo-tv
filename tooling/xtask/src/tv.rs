use std::env;
use std::fs;
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

use crate::cli::{PassthroughSuite, Target};
use crate::process::{
    AcceptanceOptions, acceptance_command, capture, env_get, env_set, executable, executable_name,
    home_dir, output_path_in, read_json, root, run_in, runtime_config, rust_environment,
    write_json, write_text,
};
use crate::tools::sha256_file;
use anyhow::{Context, Result, anyhow, bail};
use regex::Regex;
use serde_json::{Value, json};

mod browsing;
mod business;
mod calendar;
mod calendar_remote;
mod rankings_remote;
mod remote;
mod seasons_remote;
mod startup;
mod updates;

const STRICT_VERIFICATION: &str = "--dependency-verification=strict";
const WRITER_PREFIX: &str = "--write-verification-";
const VERIFICATION_PREFIX: &str = "--dependency-verification=";
const DEFAULT_ABI: &str = "arm64-v8a";

pub fn tv_acceptance_profiles(
    selected: &str,
    extra_large: bool,
) -> Result<Vec<(&'static str, &'static str, &'static str)>> {
    let mut profiles = vec![
        ("light", "no", "1.0"),
        ("dark", "yes", "1.0"),
        ("large-text", "yes", "1.3"),
    ];
    if extra_large {
        profiles.push(("extra-large-text", "yes", "2.0"));
    }
    match selected {
        "standard" => Ok(profiles
            .into_iter()
            .filter(|(_, _, font)| *font == "1.0")
            .collect()),
        "all" => Ok(profiles),
        name => profiles
            .into_iter()
            .find(|(profile, _, _)| *profile == name)
            .map(|profile| vec![profile])
            .ok_or_else(|| anyhow!("Unknown TV acceptance profile: {name}")),
    }
}

fn path_with_executable_suffix(directory: &Path, name: &str) -> PathBuf {
    directory.join(executable_name(name))
}

fn android_sdk(environment: &[(String, String)]) -> PathBuf {
    env_get(environment, "ANDROID_HOME")
        .or_else(|| env_get(environment, "ANDROID_SDK_ROOT"))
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

fn java_home_candidates(environment: &[(String, String)]) -> Vec<PathBuf> {
    let mut candidates = Vec::new();
    if let Some(value) = env_get(environment, "TV_JAVA_HOME").filter(|value| !value.is_empty()) {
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
    if let Some(home) = home_dir() {
        let local = home.join(".local/share/jvm");
        if let Ok(entries) = fs::read_dir(local) {
            let mut discovered = entries
                .filter_map(Result::ok)
                .map(|entry| entry.path())
                .filter(|path| {
                    path.file_name()
                        .and_then(|name| name.to_str())
                        .is_some_and(|name| name.starts_with("jdk-17"))
                })
                .collect::<Vec<_>>();
            discovered.sort();
            candidates.extend(discovered);
        }
    }
    if let Some(value) = env_get(environment, "JAVA_HOME").filter(|value| !value.is_empty()) {
        candidates.push(PathBuf::from(value));
    }
    candidates
}

fn java_version(java: &Path, environment: &[(String, String)]) -> Result<String> {
    let output = capture(java, &["-version"], root(), environment)
        .with_context(|| format!("cannot run {}", java.display()))?;
    if !output.status.success() {
        bail!("{} -version exited with {}", java.display(), output.status);
    }
    let mut text = String::from_utf8_lossy(&output.stdout).into_owned();
    text.push_str(&String::from_utf8_lossy(&output.stderr));
    Ok(text)
}

/// Resolve the Android SDK and JDK 17 used by every Gradle host invocation.
pub fn tv_host_environment() -> Result<Vec<(String, String)>> {
    let mut environment = env::vars().collect::<Vec<_>>();
    let sdk = android_sdk(&environment);
    let selected_home = java_home_candidates(&environment)
        .into_iter()
        .find(|candidate| {
            let java = path_with_executable_suffix(&candidate.join("bin"), "java");
            java.is_file()
                && java_version(&java, &environment).is_ok_and(|version| version.contains("\"17."))
        });
    if selected_home.is_none() {
        let java = executable("java");
        let version = java_version(&java, &environment)
            .with_context(|| "The TV Gradle host requires JDK 17; set TV_JAVA_HOME.")?;
        if !version.contains("\"17.") {
            bail!("The TV Gradle host requires JDK 17; set TV_JAVA_HOME.");
        }
    }
    env_set(
        &mut environment,
        "ANDROID_HOME",
        sdk.to_string_lossy().into_owned(),
    );
    if let Some(home) = selected_home {
        env_set(
            &mut environment,
            "JAVA_HOME",
            home.to_string_lossy().into_owned(),
        );
    }
    Ok(environment)
}

/// Add strict Gradle dependency verification and reject metadata-writing arguments.
pub fn tv_gradle_args(args: &[String]) -> Result<Vec<String>> {
    let mut passthrough = Vec::new();
    let mut index = 0;
    while index < args.len() {
        let arg = &args[index];
        if arg.starts_with(WRITER_PREFIX) {
            bail!("TV Gradle builds cannot modify dependency verification metadata");
        }
        if arg == "--dependency-verification" {
            if args.get(index + 1).map(String::as_str) != Some("strict") {
                bail!("TV Gradle builds require strict dependency verification");
            }
            index += 2;
            continue;
        }
        if arg.starts_with(VERIFICATION_PREFIX) {
            if arg != STRICT_VERIFICATION {
                bail!("TV Gradle builds require strict dependency verification");
            }
            index += 1;
            continue;
        }
        passthrough.push(arg.clone());
        index += 1;
    }
    let mut result = vec![STRICT_VERIFICATION.to_string()];
    result.extend(passthrough);
    Ok(result)
}

fn run_tv_gradle(
    args: &[String],
    cwd: &Path,
    environment: &[(String, String)],
    timeout: Option<Duration>,
) -> Result<String> {
    let values = tv_gradle_args(args)?;
    let refs = values.iter().map(String::as_str).collect::<Vec<_>>();
    let command = if cfg!(windows) {
        cwd.join("gradlew.bat")
    } else {
        cwd.join("gradlew")
    };
    acceptance_command(
        &command,
        &refs,
        AcceptanceOptions {
            cwd: Some(cwd.to_path_buf()),
            env: environment.to_vec(),
            timeout,
            on_output: Some(Arc::new(|chunk: &[u8]| {
                let _ = io::stdout().write_all(chunk);
            })),
        },
        None,
    )
}

fn android_build_type_with(environment: &[(String, String)], key: &str) -> Result<String> {
    let build_type = env_get(environment, key)
        .filter(|value| !value.is_empty())
        .unwrap_or("debug");
    if !matches!(build_type, "debug" | "release") {
        bail!("{key} must be debug or release");
    }
    Ok(build_type.to_string())
}

fn android_abi_with(
    environment: &[(String, String)],
    key: &str,
    allowed: &[&str],
) -> Result<String> {
    let abi = env_get(environment, key).unwrap_or("");
    if abi.is_empty() {
        let toolchain = read_json(&root().join("tooling/tv-toolchain.json"))?;
        return toolchain
            .pointer("/android/abis/0")
            .and_then(Value::as_str)
            .map(str::to_string)
            .ok_or_else(|| anyhow!("tooling/tv-toolchain.json is missing android.abis[0]"));
    }
    if !allowed.contains(&abi) {
        bail!("{key} must be one of {}", allowed.join(", "));
    }
    Ok(abi.to_string())
}

#[cfg(test)]
fn tv_build_type_with(environment: &[(String, String)]) -> Result<String> {
    android_build_type_with(environment, "HONGGUO_TV_BUILD_TYPE")
}

fn tv_abi_with(environment: &[(String, String)]) -> Result<String> {
    android_abi_with(environment, "HONGGUO_TV_ABI", &[DEFAULT_ABI, "x86_64"])
}

pub fn tv_abi() -> Result<String> {
    tv_abi_with(&env::vars().collect::<Vec<_>>())
}

fn tv_api_level_with(environment: &[(String, String)]) -> Result<String> {
    let api = env_get(environment, "HONGGUO_TV_API").unwrap_or("");
    if api.is_empty() {
        return Ok(if tv_abi_with(environment)? == "x86_64" {
            "36".to_string()
        } else {
            "34".to_string()
        });
    }
    if !matches!(api, "34" | "36") {
        bail!("HONGGUO_TV_API must be 34 or 36");
    }
    Ok(api.to_string())
}

pub(crate) fn tv_rust_environment() -> Result<Vec<(String, String)>> {
    let mut environment = rust_environment()?;
    for (key, value) in tv_host_environment()? {
        env_set(&mut environment, &key, value);
    }
    Ok(environment)
}

pub(crate) fn package_tv_for_acceptance(mode: &str, origin: Option<&str>) -> Result<()> {
    runtime_config(Target::Tv, origin, Some(mode), root())?;
    let environment = tv_rust_environment()?;
    let cwd = root().join("apps/tv");
    let nsh = executable("nsh");
    run_in(&nsh, &["check"], &cwd, &environment)?;
    let out = cwd.join(".nsh/out");
    if out.exists() {
        fs::remove_dir_all(&out)?;
    }
    run_in(&nsh, &["build"], &cwd, &environment)?;
    let abi = tv_abi()?;
    run_in(
        &nsh,
        &["package", "--target", "android", "--abi", &abi],
        &cwd,
        &environment,
    )?;
    package_tv_host()
}

pub fn font_scale_restore_args(value: &str) -> Vec<String> {
    let mut args = vec![
        "shell".to_string(),
        "settings".to_string(),
        if value == "null" { "delete" } else { "put" }.to_string(),
        "system".to_string(),
        "font_scale".to_string(),
    ];
    if value != "null" {
        args.push(value.to_string());
    }
    args
}

#[derive(Clone, Debug)]
pub struct Emulator {
    adb: PathBuf,
    serial: String,
    environment: Vec<(String, String)>,
}

impl Emulator {
    pub fn serial(&self) -> &str {
        &self.serial
    }

    pub fn adb(&self) -> &Path {
        &self.adb
    }

    pub fn device(&self, args: &[&str]) -> Result<String> {
        let mut values = vec!["-s".to_string(), self.serial.clone()];
        values.extend(args.iter().map(|value| (*value).to_string()));
        let refs = values.iter().map(String::as_str).collect::<Vec<_>>();
        output_path_in(&self.adb, &refs, root(), &self.environment)
    }

    pub fn device_run(&self, args: &[&str]) -> Result<()> {
        let mut values = vec!["-s".to_string(), self.serial.clone()];
        values.extend(args.iter().map(|value| (*value).to_string()));
        let refs = values.iter().map(String::as_str).collect::<Vec<_>>();
        run_in(&self.adb, &refs, root(), &self.environment)
    }

    pub fn instrument(&self, args: &[&str], timeout: Option<Duration>) -> Result<String> {
        let mut values = vec!["-s".to_string(), self.serial.clone()];
        values.extend(args.iter().map(|value| (*value).to_string()));
        let refs = values.iter().map(String::as_str).collect::<Vec<_>>();
        acceptance_command(
            &self.adb,
            &refs,
            AcceptanceOptions {
                cwd: Some(root().to_path_buf()),
                env: self.environment.clone(),
                timeout,
                on_output: Some(Arc::new(|chunk: &[u8]| {
                    let _ = io::stdout().write_all(chunk);
                })),
            },
            None,
        )
    }
}

pub fn tv_emulator(
    adb: &Path,
    message: &str,
    environment: &[(String, String)],
    avd: Option<&str>,
) -> Result<Emulator> {
    let devices = output_path_in(adb, &["devices"], root(), environment)?;
    let targets = devices
        .lines()
        .skip(1)
        .map(str::trim)
        .filter(|line| !line.is_empty())
        .collect::<Vec<_>>();
    let ready = Regex::new(r"^emulator-\d+\s+device$")?;
    if targets.len() != 1 || !ready.is_match(targets[0]) {
        bail!("{message}");
    }
    let serial = targets[0]
        .split_whitespace()
        .next()
        .ok_or_else(|| anyhow!("{message}"))?
        .to_string();
    let emulator = Emulator {
        adb: adb.to_path_buf(),
        serial,
        environment: environment.to_vec(),
    };
    if let Some(expected) = avd {
        let actual = emulator
            .device(&["emu", "avd", "name"])?
            .lines()
            .next()
            .unwrap_or("")
            .trim()
            .to_string();
        if actual != expected {
            bail!("Requires the pinned {expected} test AVD, got {actual}.");
        }
    }
    Ok(emulator)
}

pub fn default_android_emulator(
    environment: &[(String, String)],
    message: &str,
) -> Result<Emulator> {
    let sdk = android_sdk(environment);
    let adb = path_with_executable_suffix(&sdk.join("platform-tools"), "adb");
    tv_emulator(&adb, message, environment, None)
}

fn copy_file(source: &Path, destination: &Path) -> Result<()> {
    if let Some(parent) = destination.parent() {
        fs::create_dir_all(parent)
            .with_context(|| format!("cannot create {}", parent.display()))?;
    }
    fs::copy(source, destination).with_context(|| {
        format!(
            "cannot copy {} to {}",
            source.display(),
            destination.display()
        )
    })?;
    Ok(())
}

fn copy_dir(source: &Path, destination: &Path) -> Result<()> {
    if !source.exists() {
        return Ok(());
    }
    fs::create_dir_all(destination)?;
    for entry in walkdir::WalkDir::new(source) {
        let entry = entry?;
        let relative = entry.path().strip_prefix(source)?;
        if relative.as_os_str().is_empty() {
            continue;
        }
        let target = destination.join(relative);
        if entry.file_type().is_dir() {
            fs::create_dir_all(&target)?;
        } else if entry.file_type().is_file() {
            copy_file(entry.path(), &target)?;
        }
    }
    Ok(())
}

fn extract_zip_entries(
    archive: &Path,
    destination: &Path,
    include: impl Fn(&str) -> bool,
) -> Result<Vec<String>> {
    let file =
        fs::File::open(archive).with_context(|| format!("cannot open {}", archive.display()))?;
    let mut zip = zip::ZipArchive::new(file)
        .with_context(|| format!("invalid ZIP archive {}", archive.display()))?;
    let mut extracted = Vec::new();
    for index in 0..zip.len() {
        let mut entry = zip.by_index(index)?;
        let name = entry
            .name()
            .with_context(|| format!("invalid ZIP entry name at index {index}"))?
            .into_owned();
        if entry.encrypted() {
            bail!("encrypted archive entry: {name}");
        }
        if !include(&name) {
            continue;
        }
        let relative = entry
            .enclosed_name()
            .ok_or_else(|| anyhow!("archive entry escapes destination: {name}"))?
            .to_path_buf();
        let target = destination.join(&relative);
        if entry.is_dir() {
            fs::create_dir_all(&target)?;
            continue;
        }
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent)?;
        }
        let mut output = fs::File::create(&target)?;
        io::copy(&mut entry, &mut output)?;
        extracted.push(name);
    }
    Ok(extracted)
}

pub fn prepare_tv_branding(metadata: &Value, app_directory: &Path, generated: &Path) -> Result<()> {
    let icon = metadata
        .get("icon")
        .and_then(Value::as_str)
        .filter(|value| !value.trim().is_empty())
        .ok_or_else(|| anyhow!("TV app metadata must name its shared PNG icon"))?;
    let drawables = generated.join("res/drawable-nodpi");
    fs::create_dir_all(&drawables)?;
    copy_file(&app_directory.join(icon), &drawables.join("app_icon.png"))
}

fn base_colors(mode: &str) -> Option<&'static [(&'static str, &'static str)]> {
    match mode {
        "light" => Some(&[
            ("background", "#ffffffff"),
            ("foreground", "#0a0a0aff"),
            ("primary", "#171717ff"),
            ("primary-foreground", "#fafafaff"),
        ]),
        "dark" => Some(&[
            ("background", "#0a0a0aff"),
            ("foreground", "#fafafaff"),
            ("primary", "#e5e5e5ff"),
            ("primary-foreground", "#171717ff"),
        ]),
        _ => None,
    }
}

fn theme_token<'a>(tokens: Option<&'a Value>, name: &str) -> Option<&'a Value> {
    tokens
        .and_then(Value::as_object)
        .and_then(|object| object.get(name))
}

fn finite_nonnegative_number(value: &Value, name: &str) -> Result<f64> {
    value
        .as_f64()
        .filter(|value| value.is_finite() && *value >= 0.0)
        .ok_or_else(|| anyhow!("TV theme {name} must be a finite nonnegative number"))
}

/// Project resolved NSH theme tokens into Android colors and dp dimensions.
pub fn write_tv_theme_resources(
    theme: &Value,
    generated: &Path,
    color_names: &[&str],
) -> Result<()> {
    write_android_theme_resources(theme, generated, color_names, "tv", true)
}

pub(crate) fn write_android_theme_resources(
    theme: &Value,
    generated: &Path,
    color_names: &[&str],
    prefix: &str,
    extras: bool,
) -> Result<()> {
    let css_vars = theme
        .get("cssVars")
        .ok_or_else(|| anyhow!("Theme must contain cssVars"))?;
    let theme_tokens = css_vars.get("theme");
    let radius = match theme_token(theme_tokens, "radius") {
        Some(value) => finite_nonnegative_number(value, "radius")?,
        None => 10.0,
    };
    let dimensions = if extras {
        format!("<dimen name=\"{prefix}_radius\">{radius}dp</dimen>")
    } else {
        String::new()
    };
    let mut names = Vec::new();
    for name in color_names {
        if !names.contains(name) {
            names.push(*name);
        }
    }
    if extras && !names.contains(&"foreground") {
        names.push("foreground");
    }
    let color_re = Regex::new(r"^#[a-fA-F0-9]{6}(?:[a-fA-F0-9]{2})?$")?;
    let mut resources = Vec::new();
    for (mode, directory) in [("light", "values"), ("dark", "values-night")] {
        let mode_tokens = css_vars.get(mode);
        let fallback = base_colors(mode).expect("known mode");
        let mut lines = Vec::new();
        for name in &names {
            let value = theme_token(mode_tokens, name)
                .and_then(Value::as_str)
                .or_else(|| {
                    fallback
                        .iter()
                        .find(|(key, _)| *key == *name)
                        .map(|(_, value)| *value)
                })
                .ok_or_else(|| anyhow!("Theme {mode}.{name} must be a resolved hex color"))?;
            if !color_re.is_match(value) {
                bail!("Theme {mode}.{name} must be a resolved hex color");
            }
            let argb = if value.len() == 9 {
                format!("#{}{}", &value[7..9], &value[1..7])
            } else {
                value.to_string()
            };
            lines.push(format!(
                "<color name=\"{prefix}_{}\">{argb}</color>",
                name.replace('-', "_")
            ));
        }
        let body = if dimensions.is_empty() {
            lines.join("\n")
        } else {
            format!("{}\n{dimensions}", lines.join("\n"))
        };
        let xml = format!("<resources>\n{body}\n</resources>\n");
        resources.push((directory, xml));
    }
    for (directory, xml) in resources {
        let target = generated.join("res").join(directory);
        fs::create_dir_all(&target)?;
        write_text(&target.join("colors.xml"), &xml)?;
    }
    Ok(())
}

fn download_embedding(url: &str, destination: &Path) -> Result<()> {
    crate::process::init_crypto_provider();
    let client = reqwest::blocking::Client::builder()
        .user_agent(format!("hongguo-xtask/{}", env!("CARGO_PKG_VERSION")))
        .redirect(reqwest::redirect::Policy::limited(10))
        .timeout(Duration::from_secs(180))
        .build()?;
    let mut response = client.get(url).send()?.error_for_status()?;
    if let Some(parent) = destination.parent() {
        fs::create_dir_all(parent)?;
    }
    let mut file = fs::File::create(destination)
        .with_context(|| format!("cannot create {}", destination.display()))?;
    io::copy(&mut response, &mut file)?;
    Ok(())
}

/// Build the custom Android TV host around the freshly packaged NSH runtime.
pub fn package_tv_host() -> Result<()> {
    package_embedded_android_host(
        Target::Tv,
        "TV",
        "HONGGUO_TV_BUILD_TYPE",
        "HONGGUO_TV_ABI",
        &[DEFAULT_ABI, "x86_64"],
        &["background", "cinema-focus"],
    )
}

/// Build the custom Android phone host around the freshly packaged NSH runtime.
pub fn package_mobile_host() -> Result<()> {
    package_embedded_android_host(
        Target::Mobile,
        "Mobile",
        "HONGGUO_MOBILE_BUILD_TYPE",
        "HONGGUO_MOBILE_ABI",
        &["arm64-v8a", "x86_64"],
        &["background"],
    )
}

/// Shared embedded Android host packager used by TV and phone targets.
pub(crate) fn package_embedded_android_host(
    target: Target,
    label: &str,
    build_type_env: &str,
    abi_env: &str,
    allowed_abis: &[&str],
    theme_colors: &[&str],
) -> Result<()> {
    let environment = tv_host_environment()?;
    let build_type = android_build_type_with(&environment, build_type_env)?;
    let toolchain = read_json(&root().join("tooling/tv-toolchain.json"))?;
    let archive_hash = toolchain
        .pointer("/nsh/embeddingSha256")
        .and_then(Value::as_str)
        .filter(|value| {
            value.len() == 64 && value.chars().all(|character| character.is_ascii_hexdigit())
        })
        .ok_or_else(|| anyhow!("Missing pinned NSH embedding checksum"))?
        .to_string();
    let nsh_commit = toolchain
        .pointer("/nsh/commit")
        .and_then(Value::as_str)
        .ok_or_else(|| anyhow!("tooling/tv-toolchain.json is missing nsh.commit"))?;
    let build_tools = toolchain
        .pointer("/android/buildTools")
        .and_then(Value::as_str)
        .ok_or_else(|| anyhow!("tooling/tv-toolchain.json is missing android.buildTools"))?;
    let app_dir = root().join("apps").join(target.as_str());
    let metadata = read_json(&app_dir.join("nsh.json"))?;
    let name = metadata
        .get("name")
        .and_then(Value::as_str)
        .ok_or_else(|| anyhow!("{label} nsh.json is missing name"))?;
    let theme_path = metadata
        .get("theme")
        .and_then(Value::as_str)
        .ok_or_else(|| anyhow!("{label} nsh.json is missing theme"))?;
    let generated = app_dir.join(".nsh/android-host");
    prepare_tv_branding(&metadata, &app_dir, &generated)?;
    let cache = root()
        .join(".local/tools")
        .join(format!("nsh-embed-android-{nsh_commit}.zip"));
    fs::create_dir_all(root().join(".local/tools"))?;
    if !cache.is_file() {
        let version = crate::process::nsh_version()?;
        let url = format!(
            "https://github.com/longbridge/nsh/releases/download/v{version}/nsh-embed-android.zip"
        );
        let download = cache.with_extension("zip.download");
        download_embedding(&url, &download)?;
        if !sha256_file(&download)?.eq_ignore_ascii_case(&archive_hash) {
            let _ = fs::remove_file(&download);
            bail!("NSH embedding download checksum mismatch");
        }
        fs::rename(&download, &cache)?;
    }
    if !sha256_file(&cache)?.eq_ignore_ascii_case(&archive_hash) {
        bail!(
            "NSH embedding archive checksum mismatch: {}",
            cache.display()
        );
    }
    fs::create_dir_all(&generated)?;
    extract_zip_entries(&cache, &generated.join("embed"), |_| true)?;
    let aar = generated.join("embed/nsh-embed-android/nsh.aar");
    extract_zip_entries(&aar, &generated, |name| name == "classes.jar")?;
    copy_file(
        &generated.join("classes.jar"),
        &generated.join("nsh-classes.jar"),
    )?;

    let apk = app_dir.join(".nsh/out").join(format!("{name}.apk"));
    let abi = android_abi_with(&environment, abi_env, allowed_abis)?;
    let _ = fs::remove_dir_all(generated.join("assets"));
    let lib_entry = format!("lib/{abi}/libnsh.so");
    let extracted = extract_zip_entries(&apk, &generated, |entry| entry == lib_entry)?;
    if extracted.is_empty() {
        bail!("{label} package did not contain {lib_entry}");
    }
    let fresh = app_dir.join(".nsh/out");
    let assets = generated.join("assets/nsh");
    fs::create_dir_all(&assets)?;
    let mut bundle_files = vec!["bundle.nshc", "app.json"];
    if metadata
        .get("capabilities")
        .is_some_and(|value| !value.is_null())
    {
        bundle_files.push("capabilities.json");
    }
    for file in &bundle_files {
        copy_file(&fresh.join(file), &assets.join(file))?;
    }
    copy_dir(&fresh.join("assets"), &assets.join("assets"))?;
    let jni = generated.join("jni").join(&abi);
    fs::create_dir_all(&jni)?;
    copy_file(
        &generated.join("lib").join(&abi).join("libnsh.so"),
        &jni.join("libnsh.so"),
    )?;
    let theme = read_json(&app_dir.join(theme_path))?;
    let mobile = target == Target::Mobile;
    let color_prefix = if mobile { "mobile" } else { "tv" };
    write_android_theme_resources(&theme, &generated, theme_colors, color_prefix, !mobile)?;
    let host = app_dir.join("android");
    let build_cap = format!(
        "{}{}",
        build_type
            .chars()
            .next()
            .map(|character| character.to_ascii_uppercase())
            .unwrap_or('D'),
        &build_type[1..]
    );
    run_tv_gradle(
        &[
            "--no-daemon".to_string(),
            format!("assemble{build_cap}"),
            format!("lint{build_cap}"),
        ],
        &host,
        &environment,
        Some(Duration::from_secs(1800)),
    )?;
    let built = host.join(format!(
        "app/build/outputs/apk/{build_type}/app-{build_type}.apk"
    ));
    copy_file(&built, &apk)?;
    let packed_bundle = generated.join("packed-bundle");
    let _ = fs::remove_dir_all(&packed_bundle);
    extract_zip_entries(&apk, &packed_bundle, |entry| {
        bundle_files
            .iter()
            .any(|file| entry == format!("assets/nsh/{file}"))
    })?;
    for file in &bundle_files {
        let expected = sha256_file(&assets.join(file))?;
        let actual = sha256_file(&packed_bundle.join("assets/nsh").join(file))?;
        if actual != expected {
            bail!("{label} APK {file} differs from the current NSH build");
        }
    }
    let sdk = android_sdk(&environment);
    let build_tools = sdk.join("build-tools").join(build_tools);
    let apksigner = path_with_executable_suffix(&build_tools, "apksigner");
    let zipalign = path_with_executable_suffix(&build_tools, "zipalign");
    output_path_in(
        &apksigner,
        &["verify", "--verbose", apk.to_string_lossy().as_ref()],
        root(),
        &environment,
    )?;
    output_path_in(
        &zipalign,
        &["-c", "-P", "16", "4", apk.to_string_lossy().as_ref()],
        root(),
        &environment,
    )?;
    let digest = sha256_file(&apk)?;
    println!(
        "{label} {build_type} host APK: {}\nSHA256 {digest}",
        apk.display()
    );
    Ok(())
}

fn parse_night_mode(text: &str) -> Result<String> {
    Regex::new(r"Night mode: (\S+)")?
        .captures(text)
        .and_then(|capture| capture.get(1))
        .map(|value| value.as_str().to_string())
        .ok_or_else(|| anyhow!("Cannot determine emulator night mode"))
}

fn tv_emulator_acceptance() -> Result<()> {
    let environment = tv_host_environment()?;
    let abi = tv_abi_with(&environment)?;
    let api = tv_api_level_with(&environment)?;
    let emulator = default_android_emulator(
        &environment,
        "Start exactly one Android TV emulator; disconnect other adb targets.",
    )?;
    let features = emulator.device(&["shell", "pm", "list", "features"])?;
    let sdk = emulator.device(&["shell", "getprop", "ro.build.version.sdk"])?;
    let device_abi = emulator.device(&["shell", "getprop", "ro.product.cpu.abi"])?;
    if !features.contains("android.software.leanback_only") || sdk != api || device_abi != abi {
        bail!(
            "This gate requires the pinned Android TV API {api} {abi} emulator (HONGGUO_TV_ABI selects it)."
        );
    }
    let runtime = read_json(&root().join("apps/tv/runtime.generated.json"))?;
    if runtime.get("mode").and_then(Value::as_str) != Some("t0") {
        bail!("T0 acceptance requires an explicitly packaged t0 runtime.");
    }
    let artifacts = root().join("artifacts/tv-emulator");
    fs::create_dir_all(&artifacts)?;
    let junit = artifacts.join("bridge-headless.xml");
    let junit = junit.to_string_lossy().into_owned();
    crate::process::nsh(
        &["test", "--filter", "TV T0", "--junit", &junit],
        Some(Target::Tv),
    )?;
    if !emulator.device(&["reverse", "--list"])?.is_empty() {
        bail!("Remove development adb reverse rules before independent APK acceptance.");
    }
    let host = root().join("apps/tv/android");
    run_tv_gradle(
        &[
            "--no-daemon".to_string(),
            "assembleDebugAndroidTest".to_string(),
            "lintDebug".to_string(),
        ],
        &host,
        &environment,
        Some(Duration::from_secs(1800)),
    )?;
    let metadata = read_json(&root().join("apps/tv/nsh.json"))?;
    let id = metadata
        .get("id")
        .and_then(Value::as_str)
        .ok_or_else(|| anyhow!("apps/tv/nsh.json is missing id"))?;
    let name = metadata
        .get("name")
        .and_then(Value::as_str)
        .ok_or_else(|| anyhow!("apps/tv/nsh.json is missing name"))?;
    let apk = root().join("apps/tv/.nsh/out").join(format!("{name}.apk"));
    let digest = sha256_file(&apk)?;
    let host_apk = host.join("app/build/outputs/apk/debug/app-debug.apk");
    if digest != sha256_file(&host_apk)? {
        bail!(
            "The final APK differs from this host build. Run HONGGUO_RUNTIME_MODE=t0 cargo xtask package --target tv first."
        );
    }
    emulator.device_run(&["install", "-r", apk.to_string_lossy().as_ref()])?;
    let test_apk = host.join("app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk");
    emulator.device_run(&["install", "-r", test_apk.to_string_lossy().as_ref()])?;
    let launcher = emulator.device(&[
        "shell",
        "cmd",
        "package",
        "query-activities",
        "--brief",
        "-a",
        "android.intent.action.MAIN",
        "-c",
        "android.intent.category.LEANBACK_LAUNCHER",
        id,
    ])?;
    if !launcher.contains(&format!("{id}/.MainActivity")) {
        bail!("Missing TV launcher activity");
    }
    let original_mode = parse_night_mode(&emulator.device(&["shell", "cmd", "uimode", "night"])?)?;
    let run = (|| -> Result<()> {
        for (appearance, mode) in [("light", "no"), ("dark", "yes")] {
            emulator.device_run(&["shell", "cmd", "uimode", "night", mode])?;
            emulator.device_run(&["shell", "am", "force-stop", id])?;
            let component = format!("{id}.test/dev.hongguo.tv.T0Acceptance");
            let report = emulator.instrument(
                &[
                    "shell",
                    "am",
                    "instrument",
                    "-w",
                    "-e",
                    "appearance",
                    appearance,
                    &component,
                ],
                Some(Duration::from_secs(180)),
            )?;
            write_text(
                &artifacts.join(format!("{appearance}-acceptance.txt")),
                &report,
            )?;
            println!("{report}");
            if !report.contains("TV T0 emulator acceptance: 13 checks passed")
                || report.contains("FAIL ")
            {
                bail!("{appearance} APK acceptance failed");
            }
            let remote = format!("/sdcard/Android/data/{id}/files/t0-{appearance}.png");
            emulator.device_run(&[
                "pull",
                &remote,
                artifacts
                    .join(format!("t0-{appearance}.png"))
                    .to_string_lossy()
                    .as_ref(),
            ])?;
        }
        Ok(())
    })();
    let restore = emulator.device_run(&["shell", "cmd", "uimode", "night", &original_mode]);
    run?;
    restore?;
    let reverse = emulator.device(&["reverse", "--list"])?;
    let dirty = !crate::process::output("git", &["status", "--porcelain"])?.is_empty();
    let source = crate::process::output("git", &["rev-parse", "HEAD"])?;
    write_json(
        &artifacts.join("apk.json"),
        &json!({
            "source": source,
            "dirty": dirty,
            "apk": apk,
            "sha256": digest,
            "serial": emulator.serial(),
            "api": api,
            "abi": abi,
            "reverseRules": reverse,
            "result": "light 13/13; dark 13/13; bridge headless 1/1",
        }),
    )?;
    println!("TV emulator acceptance passed. APK SHA256 {digest}");
    Ok(())
}

pub fn run(args: PassthroughSuite) -> Result<()> {
    match args.suite.as_str() {
        "env" => tv_env(),
        "emulator" => {
            if !args.args.is_empty() {
                bail!("tv emulator takes no arguments");
            }
            tv_emulator_acceptance()
        }
        "browsing" => browsing::run(&args.args),
        "calendar" => calendar::run(&args.args),
        "calendar-remote" => calendar_remote::run(&args.args),
        "rankings" => rankings_remote::run(&args.args),
        "seasons" => seasons_remote::run(&args.args),
        "startup" => startup::run(&args.args),
        "business" => business::run(&args.args),
        "retry" => {
            if !args.args.is_empty() {
                bail!("tv retry takes no arguments");
            }
            startup::run(&["remote".to_string()])
        }
        "updates" => updates::run(&args.args),
        other => bail!("TV suite {other} is not implemented yet"),
    }
}

fn tv_env() -> Result<()> {
    let manifest = read_json(&root().join("tooling/tv-toolchain.json"))?;
    let field = |pointer: &str| -> Result<String> {
        manifest
            .pointer(pointer)
            .and_then(Value::as_str)
            .map(str::to_string)
            .ok_or_else(|| anyhow!("tooling/tv-toolchain.json is missing {pointer}"))
    };
    let jdk = field("/jdk/version")?;
    let gradle_jdk = field("/gradleJdk/version")?;
    let platform = field("/android/platform")?;
    let build_tools = field("/android/buildTools")?;
    let ndk = field("/android/ndk")?;
    let targets = manifest
        .get("rustTargets")
        .and_then(Value::as_array)
        .map(|values| {
            values
                .iter()
                .filter_map(Value::as_str)
                .collect::<Vec<_>>()
                .join(" ")
        })
        .filter(|value| !value.is_empty())
        .ok_or_else(|| anyhow!("tooling/tv-toolchain.json is missing rustTargets"))?;
    let app_name = read_json(&root().join("apps/tv/nsh.json"))?
        .get("name")
        .and_then(Value::as_str)
        .ok_or_else(|| anyhow!("apps/tv/nsh.json is missing name"))?
        .to_string();
    let apk_name = format!("{app_name}.apk");
    let outputs = [
        ("jdk", jdk),
        ("gradle_jdk", gradle_jdk),
        ("platform", platform),
        ("build_tools", build_tools),
        ("ndk", ndk),
        ("targets", targets),
        ("app_name", app_name),
        ("apk_name", apk_name),
    ];
    if let Ok(file) = env::var("GITHUB_OUTPUT") {
        let mut output = fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(&file)
            .with_context(|| format!("cannot open GITHUB_OUTPUT {file}"))?;
        for (key, value) in &outputs {
            writeln!(output, "{key}={value}")?;
        }
    }
    for (key, value) in &outputs {
        println!("{key}={value}");
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn routine_tv_acceptance_does_not_multiply_device_runs_by_font_extremes() {
        let names = tv_acceptance_profiles("standard", false)
            .unwrap()
            .into_iter()
            .map(|(name, _, _)| name)
            .collect::<Vec<_>>();
        assert_eq!(names, vec!["light", "dark"]);
        assert!(
            tv_acceptance_profiles("standard", false)
                .unwrap()
                .iter()
                .all(|(_, _, font)| *font == "1.0")
        );
        assert_eq!(tv_acceptance_profiles("light", false).unwrap().len(), 1);
    }

    #[test]
    fn tv_font_boundary_profiles_remain_explicit_and_reject_unsupported_selections() {
        assert_eq!(
            tv_acceptance_profiles("large-text", false).unwrap()[0].2,
            "1.3"
        );
        assert_eq!(
            tv_acceptance_profiles("extra-large-text", true).unwrap()[0].2,
            "2.0"
        );
        assert_eq!(tv_acceptance_profiles("all", true).unwrap().len(), 4);
        assert_eq!(tv_acceptance_profiles("all", false).unwrap().len(), 3);
        assert!(
            tv_acceptance_profiles("extra-large-text", false)
                .unwrap_err()
                .to_string()
                .contains("Unknown TV acceptance profile")
        );
        assert!(
            tv_acceptance_profiles("typo", false)
                .unwrap_err()
                .to_string()
                .contains("Unknown TV acceptance profile")
        );
    }

    #[test]
    fn gradle_arguments_force_strict_verification() {
        let args = vec!["--no-daemon".to_string(), "assembleDebug".to_string()];
        assert_eq!(
            tv_gradle_args(&args).unwrap(),
            vec![STRICT_VERIFICATION, "--no-daemon", "assembleDebug"]
        );
        assert_eq!(
            tv_gradle_args(&[
                "--dependency-verification".to_string(),
                "strict".to_string(),
                "lintDebug".to_string(),
            ])
            .unwrap(),
            vec![STRICT_VERIFICATION, "lintDebug"]
        );
        assert!(
            tv_gradle_args(&["--write-verification-metadata".to_string()])
                .unwrap_err()
                .to_string()
                .contains("cannot modify")
        );
        assert!(
            tv_gradle_args(&["--dependency-verification=lenient".to_string()])
                .unwrap_err()
                .to_string()
                .contains("strict")
        );
    }

    #[test]
    fn build_type_abi_and_api_are_fail_closed() {
        let empty = Vec::new();
        assert_eq!(tv_build_type_with(&empty).unwrap(), "debug");
        assert_eq!(
            tv_build_type_with(&[("HONGGUO_TV_BUILD_TYPE".to_string(), "release".to_string())])
                .unwrap(),
            "release"
        );
        assert!(
            tv_build_type_with(&[("HONGGUO_TV_BUILD_TYPE".to_string(), "profile".to_string())])
                .is_err()
        );
        assert_eq!(tv_api_level_with(&empty).unwrap(), "34");
        assert_eq!(
            tv_api_level_with(&[("HONGGUO_TV_ABI".to_string(), "x86_64".to_string())]).unwrap(),
            "36"
        );
        assert!(tv_api_level_with(&[("HONGGUO_TV_ABI".to_string(), "armv7".to_string())]).is_err());
        assert!(
            tv_api_level_with(&[
                ("HONGGUO_TV_ABI".to_string(), "x86_64".to_string()),
                ("HONGGUO_TV_API".to_string(), "35".to_string()),
            ])
            .is_err()
        );
    }

    #[test]
    fn font_scale_restore_args_cover_unset_and_numeric_values() {
        assert_eq!(
            font_scale_restore_args("null"),
            vec!["shell", "settings", "delete", "system", "font_scale"]
        );
        assert_eq!(
            font_scale_restore_args("1.3"),
            vec!["shell", "settings", "put", "system", "font_scale", "1.3"]
        );
    }

    #[test]
    fn theme_resources_convert_rgba_and_preserve_defaults() {
        let directory = tempdir().unwrap();
        let mut theme: Value = serde_json::from_str(
            &fs::read_to_string(root().join("packages/ui/theme.tv.json")).unwrap(),
        )
        .unwrap();
        theme["cssVars"]["light"]["background"] = json!("#123456ab");
        theme["cssVars"]["light"]["foreground"] = json!("#111111ff");
        theme["cssVars"]["dark"]["background"] = json!("#01020304");
        theme["cssVars"]["theme"]["radius"] = json!(12);
        theme["cssVars"]["theme"]["radius-lg"] = json!(16);
        write_tv_theme_resources(&theme, directory.path(), &["background", "cinema-focus"])
            .unwrap();
        let light = fs::read_to_string(directory.path().join("res/values/colors.xml")).unwrap();
        let dark =
            fs::read_to_string(directory.path().join("res/values-night/colors.xml")).unwrap();
        assert!(light.contains("<color name=\"tv_background\">#ab123456</color>"));
        assert!(light.contains("<color name=\"tv_foreground\">#ff111111</color>"));
        assert!(dark.contains("<color name=\"tv_background\">#04010203</color>"));
        assert!(light.contains("<dimen name=\"tv_radius\">12dp</dimen>"));
        assert!(dark.contains("<dimen name=\"tv_radius\">12dp</dimen>"));
        assert!(!light.contains("tv_radius_lg"));
        assert!(!light.contains("tv_primary"));
    }

    #[test]
    fn theme_resources_fill_base_neutral_tokens() {
        let directory = tempdir().unwrap();
        let theme: Value = serde_json::from_str(
            &fs::read_to_string(root().join("packages/ui/theme.tv.json")).unwrap(),
        )
        .unwrap();
        write_tv_theme_resources(
            &theme,
            directory.path(),
            &[
                "background",
                "primary",
                "primary-foreground",
                "cinema-focus",
            ],
        )
        .unwrap();
        let light = fs::read_to_string(directory.path().join("res/values/colors.xml")).unwrap();
        let dark =
            fs::read_to_string(directory.path().join("res/values-night/colors.xml")).unwrap();
        assert!(light.contains("<color name=\"tv_background\">#ffffffff</color>"));
        assert!(light.contains("<color name=\"tv_foreground\">#ff0a0a0a</color>"));
        assert!(light.contains("<color name=\"tv_primary\">#ff171717</color>"));
        assert!(dark.contains("<color name=\"tv_primary\">#ffe5e5e5</color>"));
        assert!(light.contains("<dimen name=\"tv_radius\">10dp</dimen>"));
        assert!(!light.contains("tv_radius_lg"));
    }

    #[test]
    fn theme_resources_reject_invalid_tokens_before_writing() {
        let directory = tempdir().unwrap();
        let mut theme: Value = serde_json::from_str(
            &fs::read_to_string(root().join("packages/ui/theme.tv.json")).unwrap(),
        )
        .unwrap();
        theme["cssVars"]["dark"]["foreground"] = json!("var(--foreground)");
        let error = write_tv_theme_resources(&theme, directory.path(), &["background"])
            .unwrap_err()
            .to_string();
        assert!(error.contains("dark.foreground"));
        assert!(!directory.path().join("res").exists());

        let mut theme: Value = serde_json::from_str(
            &fs::read_to_string(root().join("packages/ui/theme.tv.json")).unwrap(),
        )
        .unwrap();
        theme["cssVars"]["theme"]["radius"] = json!(-1);
        assert!(
            write_tv_theme_resources(&theme, directory.path(), &["background"])
                .unwrap_err()
                .to_string()
                .contains("finite nonnegative")
        );
    }

    #[cfg(unix)]
    #[test]
    fn emulator_requires_exactly_one_ready_target_and_pins_serial() {
        let directory = tempdir().unwrap();
        let adb = directory.path().join("adb");
        let log = directory.path().join("adb.log");
        write_text(
            &adb,
            "#!/bin/sh\nprintf '%s\\n' \"$*\" >> \"$ADB_LOG\"\ncase \" $* \" in\n  *\" devices \"*) printf 'List of devices attached\\nemulator-5554\\tdevice\\n' ;;\n  *\" emu avd name \"*) printf '%s\\n' \"$ADB_AVD\" ;;\n  *) printf 'pixel\\n' ;;\nesac\n",
        )
        .unwrap();
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(&adb, fs::Permissions::from_mode(0o755)).unwrap();
        }
        let environment = vec![
            ("ADB_LOG".to_string(), log.display().to_string()),
            ("ADB_AVD".to_string(), "some-phone".to_string()),
        ];
        let calls = || fs::read_to_string(&log).unwrap_or_default();
        let emulator = tv_emulator(&adb, "one emulator", &environment, None).unwrap();
        assert_eq!(emulator.serial(), "emulator-5554");
        assert_eq!(emulator.device(&["shell", "getprop"]).unwrap(), "pixel");
        assert!(
            calls().contains("-s emulator-5554 shell getprop"),
            "{}",
            calls()
        );
        assert!(
            !calls().lines().any(|line| line.contains(" emu ")),
            "an unpinned suite must not probe the AVD: {}",
            calls()
        );

        fs::write(&log, "").unwrap();
        let mut pinned_environment = environment.clone();
        pinned_environment[1].1 = "hongguo-tv-api34-arm64".to_string();
        let pinned = tv_emulator(
            &adb,
            "one emulator",
            &pinned_environment,
            Some("hongguo-tv-api34-arm64"),
        )
        .unwrap();
        assert_eq!(pinned.serial(), "emulator-5554");
        assert!(
            calls().contains("-s emulator-5554 emu avd name"),
            "{}",
            calls()
        );
        let error = tv_emulator(
            &adb,
            "one emulator",
            &environment,
            Some("hongguo-tv-api34-arm64"),
        )
        .unwrap_err()
        .to_string();
        assert!(
            error.contains("Requires the pinned hongguo-tv-api34-arm64 test AVD, got some-phone"),
            "{error}"
        );

        write_text(
            &adb,
            "#!/bin/sh\nprintf 'List of devices attached\\nemulator-5554\\toffline\\n'\n",
        )
        .unwrap();
        let error = tv_emulator(&adb, "Requires one ready Android TV emulator", &[], None)
            .unwrap_err()
            .to_string();
        assert_eq!(error, "Requires one ready Android TV emulator");
    }

    #[test]
    fn tv_capabilities_stay_on_the_product_allowlist() {
        let manifest = read_json(&root().join("apps/tv/nsh.json")).unwrap();
        let capabilities = manifest
            .get("capabilities")
            .expect("apps/tv/nsh.json declares capabilities");
        let mut hosts = capabilities
            .pointer("/network/hosts")
            .and_then(Value::as_array)
            .expect("network hosts")
            .iter()
            .filter_map(Value::as_str)
            .collect::<Vec<_>>();
        hosts.sort_unstable();
        assert_eq!(
            hosts,
            vec![
                "*.byteacctimg.com",
                "*.byteimg.com",
                "*.fqnovelpic.com",
                "127.0.0.1",
                "img-cdn.youlishipin.com",
                "seoali.zqkanshu.com",
                "xifan.heytapimage.com"
            ]
        );
        assert_eq!(
            capabilities.get("openUrl"),
            Some(&json!({ "schemes": ["https"] }))
        );
        let mut host = capabilities
            .get("host")
            .and_then(Value::as_array)
            .expect("host channels")
            .iter()
            .filter_map(Value::as_str)
            .collect::<Vec<_>>();
        host.sort_unstable();
        assert_eq!(
            host,
            vec![
                "diagnostics.consent",
                "diagnostics.report",
                "update.allocate",
                "update.info",
                "update.install",
                "update.permission"
            ]
        );
        for name in [
            "webview",
            "statusBar",
            "clipboard",
            "picker",
            "speech",
            "notifications",
            "audio",
            "windows",
            "application",
            "homeDir",
        ] {
            assert!(
                capabilities.get(name).is_none(),
                "{name} must stay off the TV manifest"
            );
        }
    }

    #[test]
    fn tv_toolchain_separates_packaging_and_gradle_jdks() {
        let manifest = read_json(&root().join("tooling/tv-toolchain.json")).expect("tv toolchain");
        let jdk = manifest
            .pointer("/jdk/version")
            .and_then(Value::as_str)
            .expect("jdk.version");
        let gradle_jdk = manifest
            .pointer("/gradleJdk/version")
            .and_then(Value::as_str)
            .expect("gradleJdk.version");
        assert!(!jdk.is_empty() && !gradle_jdk.is_empty());
        assert_ne!(
            jdk, gradle_jdk,
            "packaging and Gradle hosts need distinct JDKs"
        );
    }
}
