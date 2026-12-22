use std::collections::BTreeSet;
use std::env;
use std::fs;
use std::path::{Component, Path, PathBuf};

use anyhow::{Context, Result, anyhow, bail};
use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;
use regex::Regex;
use ring::signature::{ED25519, Ed25519KeyPair, UnparsedPublicKey};
use semver::Version;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tempfile::tempdir;
use url::Url;

use crate::cli::{
    ArtifactMetadataArgs, NotesArgs, PackageArgs, RecordArgs, ReleaseArgs, ReleaseCommand,
    ReleaseVersionArgs, ReleaseVersionField, StageInstallerArgs, Target, TvReleaseArgs,
    VerifyArchiveArgs, VerifyRecordArgs,
};
use crate::process::{
    capture, executable, package_cargo_env, package_sign_args, read_json, read_text, root, run_in,
    runtime_config, runtime_mode, rust_environment, write_json, write_text,
};
use crate::tools::sha256_file;

const VERSION_FILE: &str = "product-version.json";
const APP_MANIFESTS: [&str; 3] = [
    "apps/harness/nsh.json",
    "apps/desktop/nsh.json",
    "apps/tv/nsh.json",
];
const MAX_RELEASE_NOTES_BYTES: usize = 16 * 1024;
const MAX_MANIFEST_BYTES: usize = 65_536;
const UPDATE_CONTEXT: &[u8] = b"nsh-updater-manifest\0";
const WINDOWS_INSTALLER_SUFFIX: &str = "-setup.exe";
const INNO_SETUP_VERSION: &str = "7.1.1";
const PREVIEW_APP_ID: &str = "dev.hongguo.desktop.preview";

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ProductVersion {
    pub version: String,
    pub build: u64,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ArtifactMetadata {
    pub schema_version: u32,
    pub target: String,
    pub artifact: String,
    pub size: u64,
    pub sha256: String,
    pub version: String,
    pub build: u64,
    pub source_sha: String,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ReleaseArtifact {
    pub target: String,
    pub artifact: String,
    pub url: String,
    pub size: u64,
    pub sha256: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub kind: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub signing_identity: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ReleaseRecord {
    pub schema_version: u32,
    pub source_repository: String,
    pub source_sha: String,
    pub version: String,
    pub build: u64,
    pub channel: String,
    pub artifacts: Vec<ReleaseArtifact>,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
struct DesktopManifest {
    id: String,
    version: String,
    notes: String,
    platforms: std::collections::BTreeMap<String, DesktopManifestAsset>,
    #[serde(skip_serializing_if = "Option::is_none")]
    package: Option<Value>,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
struct DesktopManifestAsset {
    url: String,
    sha256: String,
    size: u64,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
struct TvManifest {
    schema_version: u32,
    channel: String,
    id: String,
    version: String,
    notes: String,
    platforms: TvPlatforms,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
struct TvPlatforms {
    android: TvAndroid,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
struct TvAndroid {
    url: String,
    sha256: String,
    size: u64,
    version_code: u64,
    package_name: String,
    min_sdk: u32,
    abis: Vec<String>,
    signing_certificate_sha256: String,
}

#[derive(Clone, Debug)]
struct DesktopArchive {
    target: &'static str,
    platform: &'static str,
    name: String,
}

#[derive(Clone, Debug)]
struct ReleasePolicy {
    desktop_id: String,
    desktop_public_key: String,
    tv_id: String,
    android_min_sdk: u32,
    android_abis: Vec<String>,
    tv_public_key: String,
    tv_signing_certificate_sha256: String,
}

fn resolve_version_file(version_file: Option<&Path>) -> PathBuf {
    version_file
        .map(Path::to_path_buf)
        .unwrap_or_else(|| root().join(VERSION_FILE))
}

fn validate_semver(value: &str) -> Result<()> {
    Version::parse(value).with_context(|| {
        format!("product-version.json version must be a SemVer string: {value}")
    })?;
    Ok(())
}

pub fn read_product_version(path: &Path) -> Result<ProductVersion> {
    let text = read_text(path)
        .with_context(|| format!("Cannot read product version {}", path.display()))?;
    let value: Value = serde_json::from_str(&text)
        .with_context(|| format!("Cannot read product version {}", path.display()))?;
    let object = value
        .as_object()
        .ok_or_else(|| anyhow!("product-version.json must contain an object"))?;
    let version = object
        .get("version")
        .and_then(Value::as_str)
        .ok_or_else(|| anyhow!("product-version.json version must be a SemVer string"))?
        .to_string();
    validate_semver(&version)?;
    let build = object
        .get("build")
        .and_then(Value::as_u64)
        .filter(|build| *build >= 1 && *build <= 9_007_199_254_740_991)
        .ok_or_else(|| anyhow!("product-version.json build must be a positive safe integer"))?;
    Ok(ProductVersion { version, build })
}

pub fn check_version_with(
    version_path: &Path,
    manifests: &[PathBuf],
    package_path: Option<&Path>,
) -> Result<ProductVersion> {
    let product = read_product_version(version_path)?;
    let mut mismatches = Vec::new();
    for path in manifests {
        let manifest = read_json(path)?;
        if manifest.get("version").and_then(Value::as_str) != Some(product.version.as_str())
            || manifest.get("build").and_then(Value::as_u64) != Some(product.build)
        {
            mismatches.push(format!(
                "{}: expected {} ({})",
                path.display(),
                product.version,
                product.build
            ));
        }
    }
    if let Some(path) = package_path {
        let manifest = read_json(path)?;
        if manifest.get("version").and_then(Value::as_str) != Some(product.version.as_str()) {
            mismatches.push(format!(
                "{}: expected version {}",
                path.display(),
                product.version
            ));
        }
    }
    if mismatches.is_empty() {
        Ok(product)
    } else {
        bail!("Release version drift:\n{}", mismatches.join("\n"))
    }
}

pub fn check_version() -> Result<()> {
    let base = root();
    let manifests = APP_MANIFESTS
        .iter()
        .map(|path| base.join(path))
        .collect::<Vec<_>>();
    let product = check_version_with(&base.join(VERSION_FILE), &manifests, None)?;
    println!(
        "{}",
        serde_json::to_string_pretty(&json!({
            "ok": true,
            "version": product.version,
            "build": product.build,
        }))?
    );
    Ok(())
}

pub fn sync_version_with(
    version_path: &Path,
    manifests: &[PathBuf],
    package_path: Option<&Path>,
) -> Result<ProductVersion> {
    let product = read_product_version(version_path)?;
    for path in manifests {
        let mut manifest = read_json(path)?;
        let object = manifest
            .as_object_mut()
            .ok_or_else(|| anyhow!("{} must contain an object", path.display()))?;
        object.insert(
            "version".to_string(),
            Value::String(product.version.clone()),
        );
        object.insert("build".to_string(), Value::Number(product.build.into()));
        write_json(path, &manifest)?;
    }
    if let Some(path) = package_path {
        let mut manifest = read_json(path)?;
        let object = manifest
            .as_object_mut()
            .ok_or_else(|| anyhow!("{} must contain an object", path.display()))?;
        object.insert(
            "version".to_string(),
            Value::String(product.version.clone()),
        );
        write_json(path, &manifest)?;
    }
    Ok(product)
}

fn sync_version() -> Result<()> {
    let base = root();
    let manifests = APP_MANIFESTS
        .iter()
        .map(|path| base.join(path))
        .collect::<Vec<_>>();
    let product = sync_version_with(&base.join(VERSION_FILE), &manifests, None)?;
    println!(
        "{}",
        serde_json::to_string_pretty(&json!({
            "ok": true,
            "synced": true,
            "version": product.version,
            "build": product.build,
        }))?
    );
    Ok(())
}

fn git_sha() -> Option<String> {
    let output = capture(executable("git"), &["rev-parse", "HEAD"], root(), &[]).ok()?;
    if !output.status.success() {
        return None;
    }
    let value = String::from_utf8_lossy(&output.stdout).trim().to_string();
    (!value.is_empty()).then_some(value)
}

fn valid_slug(value: &str) -> bool {
    let mut chars = value.chars();
    chars
        .next()
        .is_some_and(|character| character.is_ascii_lowercase() || character.is_ascii_digit())
        && chars.all(|character| {
            character.is_ascii_lowercase() || character.is_ascii_digit() || character == '-'
        })
}

fn validate_source_sha(value: Option<&str>) -> Result<String> {
    let value = value
        .map(str::to_string)
        .or_else(|| {
            env::var("GITHUB_SHA")
                .ok()
                .filter(|value| !value.is_empty())
        })
        .or_else(git_sha)
        .ok_or_else(|| anyhow!("sourceSha is required outside a Git checkout"))?;
    if value.len() != 40 || !value.chars().all(|character| character.is_ascii_hexdigit()) {
        bail!("sourceSha must be a 40-character Git SHA");
    }
    Ok(value)
}

fn validate_repository(value: Option<&str>) -> Result<String> {
    let value = value
        .map(str::to_string)
        .or_else(|| {
            env::var("GITHUB_REPOSITORY")
                .ok()
                .filter(|value| !value.is_empty())
        })
        .ok_or_else(|| anyhow!("sourceRepository is required"))?;
    let mut parts = value.split('/');
    let owner = parts.next().unwrap_or("");
    let repository = parts.next().unwrap_or("");
    if owner.is_empty()
        || repository.is_empty()
        || parts.next().is_some()
        || owner.chars().any(char::is_whitespace)
        || repository.chars().any(char::is_whitespace)
    {
        bail!("sourceRepository must use the owner/repository form");
    }
    Ok(value)
}

fn validate_https_url(value: &str) -> Result<String> {
    let parsed = Url::parse(value).with_context(|| format!("artifact URL is invalid: {value}"))?;
    if parsed.scheme() != "https" || parsed.query().is_some() || parsed.fragment().is_some() {
        bail!("artifact URL must be HTTPS without query or hash: {value}");
    }
    Ok(parsed.to_string())
}

fn resolve_workspace_path(path: &Path) -> PathBuf {
    if path.is_absolute() {
        path.to_path_buf()
    } else {
        root().join(path)
    }
}

fn resolve_input_path(path: &str) -> PathBuf {
    resolve_workspace_path(Path::new(path))
}

pub fn create_artifact_metadata(
    artifact: &Path,
    target: &str,
    source_sha: Option<&str>,
    version_path: &Path,
) -> Result<ArtifactMetadata> {
    let product = read_product_version(version_path)?;
    if !valid_slug(target) {
        bail!("artifact target must use lowercase letters, numbers and hyphens");
    }
    let metadata = fs::metadata(artifact)
        .with_context(|| format!("cannot stat artifact {}", artifact.display()))?;
    if !metadata.is_file() {
        bail!("release artifact is not a file: {}", artifact.display());
    }
    let name = artifact
        .file_name()
        .and_then(|value| value.to_str())
        .ok_or_else(|| anyhow!("artifact has no valid filename: {}", artifact.display()))?
        .to_string();
    let source_sha = source_sha
        .map(str::to_string)
        .or_else(|| {
            env::var("GITHUB_SHA")
                .ok()
                .filter(|value| !value.is_empty())
        })
        .or_else(git_sha)
        .ok_or_else(|| anyhow!("sourceSha is required outside a Git checkout"))?;
    Ok(ArtifactMetadata {
        schema_version: 1,
        target: target.to_string(),
        artifact: name,
        size: metadata.len(),
        sha256: sha256_file(artifact)?,
        version: product.version,
        build: product.build,
        source_sha,
    })
}

pub fn create_release_record(
    input: &Value,
    source_repository: Option<&str>,
    source_sha: Option<&str>,
    version_path: &Path,
) -> Result<ReleaseRecord> {
    let product = read_product_version(version_path)?;
    let repository = validate_repository(source_repository)?;
    let sha = validate_source_sha(source_sha)?;
    let object = input
        .as_object()
        .ok_or_else(|| anyhow!("release record input must contain an object"))?;
    let channel = object
        .get("channel")
        .and_then(Value::as_str)
        .filter(|value| !value.is_empty())
        .unwrap_or("stable");
    if !valid_slug(channel) {
        bail!("release channel must use lowercase letters, numbers and hyphens");
    }
    let descriptors = object
        .get("artifacts")
        .and_then(Value::as_array)
        .filter(|values| !values.is_empty())
        .ok_or_else(|| anyhow!("release record requires at least one artifact"))?;
    let mut seen_targets = BTreeSet::new();
    let mut artifacts = Vec::new();
    for descriptor in descriptors {
        let descriptor = descriptor
            .as_object()
            .ok_or_else(|| anyhow!("release artifact descriptors must be objects"))?;
        let target = descriptor
            .get("target")
            .and_then(Value::as_str)
            .ok_or_else(|| {
                anyhow!("release artifact target must use lowercase letters, numbers and hyphens")
            })?;
        if !valid_slug(target) {
            bail!("release artifact target must use lowercase letters, numbers and hyphens");
        }
        if !seen_targets.insert(target.to_string()) {
            bail!("duplicate release artifact target: {target}");
        }
        let path = descriptor
            .get("path")
            .and_then(Value::as_str)
            .filter(|value| !value.is_empty())
            .ok_or_else(|| anyhow!("release artifact {target} needs a path"))?;
        let url = descriptor
            .get("url")
            .and_then(Value::as_str)
            .filter(|value| !value.is_empty())
            .ok_or_else(|| anyhow!("release artifact {target} needs a URL"))?;
        let file = resolve_input_path(path);
        let metadata = fs::metadata(&file)
            .with_context(|| format!("cannot stat release artifact {}", file.display()))?;
        if !metadata.is_file() {
            bail!("release artifact is not a file: {}", file.display());
        }
        let name = file
            .file_name()
            .and_then(|value| value.to_str())
            .ok_or_else(|| anyhow!("release artifact has no valid filename: {}", file.display()))?
            .to_string();
        let kind = match descriptor.get("kind") {
            None | Some(Value::Null) => None,
            Some(Value::String(value)) if valid_slug(value) => Some(value.clone()),
            Some(_) => bail!("release artifact kind is invalid: {target}"),
        };
        let signing_identity = match descriptor.get("signingIdentity") {
            None | Some(Value::Null) => None,
            Some(Value::String(value)) if !value.trim().is_empty() => Some(value.clone()),
            Some(_) => bail!("release artifact signingIdentity is invalid: {target}"),
        };
        artifacts.push(ReleaseArtifact {
            target: target.to_string(),
            artifact: name,
            url: validate_https_url(url)?,
            size: metadata.len(),
            sha256: sha256_file(&file)?,
            kind,
            signing_identity,
        });
    }
    Ok(ReleaseRecord {
        schema_version: 1,
        source_repository: repository,
        source_sha: sha,
        version: product.version,
        build: product.build,
        channel: channel.to_string(),
        artifacts,
    })
}

pub fn sha256_sums(record: &ReleaseRecord) -> String {
    let mut output = record
        .artifacts
        .iter()
        .map(|artifact| format!("{}  {}", artifact.sha256, artifact.artifact))
        .collect::<Vec<_>>()
        .join("\n");
    output.push('\n');
    output
}

pub fn verify_release_record(
    record: &Value,
    artifact_dir: Option<&Path>,
    source_repository: Option<&str>,
    source_sha: Option<&str>,
    version_path: &Path,
) -> Result<ReleaseRecord> {
    let parsed: ReleaseRecord = serde_json::from_value(record.clone())
        .context("release record must contain an object with valid fields")?;
    let product = read_product_version(version_path)?;
    if parsed.schema_version != 1 {
        bail!("unsupported release record schema");
    }
    let repository = validate_repository(source_repository)?;
    if parsed.source_repository != repository {
        bail!("release record sourceRepository does not match the expected repository");
    }
    let sha = validate_source_sha(source_sha)?;
    if parsed.source_sha != sha {
        bail!("release record sourceSha does not match the expected commit");
    }
    if parsed.version != product.version || parsed.build != product.build {
        bail!(
            "release record version must be {} ({})",
            product.version,
            product.build
        );
    }
    if !valid_slug(&parsed.channel) {
        bail!("release record channel is invalid");
    }
    if parsed.artifacts.is_empty() {
        bail!("release record requires at least one artifact");
    }
    let mut seen_targets = BTreeSet::new();
    let mut seen_names = BTreeSet::new();
    for artifact in &parsed.artifacts {
        if !valid_slug(&artifact.target) {
            bail!("release artifact target is invalid");
        }
        if !seen_targets.insert(artifact.target.clone()) {
            bail!("duplicate release artifact target: {}", artifact.target);
        }
        let path = Path::new(&artifact.artifact);
        if artifact.artifact.is_empty()
            || path.components().count() != 1
            || path.file_name().and_then(|value| value.to_str()) != Some(artifact.artifact.as_str())
        {
            bail!("release artifact name is invalid: {}", artifact.target);
        }
        if !seen_names.insert(artifact.artifact.clone()) {
            bail!("duplicate release artifact name: {}", artifact.artifact);
        }
        validate_https_url(&artifact.url)?;
        if artifact.size < 1 {
            bail!("release artifact size is invalid: {}", artifact.target);
        }
        if artifact.sha256.len() != 64
            || !artifact
                .sha256
                .chars()
                .all(|character| character.is_ascii_hexdigit())
        {
            bail!("release artifact sha256 is invalid: {}", artifact.target);
        }
        if let Some(directory) = artifact_dir {
            let file = directory.join(&artifact.artifact);
            let metadata = fs::metadata(&file)
                .with_context(|| format!("release artifact is not a file: {}", file.display()))?;
            if !metadata.is_file() {
                bail!("release artifact is not a file: {}", file.display());
            }
            if metadata.len() != artifact.size {
                bail!("release artifact size mismatch: {}", artifact.target);
            }
            if !sha256_file(&file)?.eq_ignore_ascii_case(&artifact.sha256) {
                bail!("release artifact sha256 mismatch: {}", artifact.target);
            }
        }
    }
    Ok(parsed)
}

/// Release notes are user-facing Simplified Chinese copy. A Latin-only entry means a raw
/// developer commit subject leaked into the notes instead of an authored `Release-Note:`.
fn is_user_facing_chinese(value: &str) -> bool {
    value.chars().any(|character| {
        matches!(
            character,
            '\u{3400}'..='\u{4dbf}' | '\u{4e00}'..='\u{9fff}' | '\u{f900}'..='\u{faff}'
        )
    })
}

pub fn read_release_notes(path: &Path) -> Result<String> {
    let markdown = read_text(path)?;
    if markdown.len() > MAX_RELEASE_NOTES_BYTES {
        bail!("Release notes exceed {MAX_RELEASE_NOTES_BYTES} bytes");
    }
    let has_group = markdown.lines().any(|line| {
        line.strip_prefix("### ")
            .is_some_and(|value| !value.trim().is_empty())
    });
    let has_item = markdown.lines().any(|line| {
        line.strip_prefix("- ")
            .is_some_and(|value| !value.trim().is_empty())
    });
    if !markdown.starts_with("## 本版更新\n") || !has_group || !has_item {
        bail!("Release notes must contain a generated user-facing group");
    }
    if let Some(item) = markdown
        .lines()
        .filter_map(|line| line.strip_prefix("- "))
        .find(|item| !is_user_facing_chinese(item))
    {
        bail!("Release notes must be written in Chinese: {item}");
    }
    Ok(markdown)
}

fn decode_signing_material(text: &str, length: usize) -> Result<Vec<u8>> {
    let value = text.trim();
    let bytes = STANDARD
        .decode(value)
        .map_err(|_| anyhow!("Invalid base64 signing material"))?;
    if bytes.len() != length || STANDARD.encode(&bytes) != value {
        bail!("Invalid base64 signing material");
    }
    Ok(bytes)
}

pub fn sign_manifest(bytes: &[u8], secret: &str, public_key: &str) -> Result<String> {
    let secret = decode_signing_material(secret, 32)?;
    let public = decode_signing_material(public_key, 32)?;
    let key_pair = Ed25519KeyPair::from_seed_unchecked(&secret)
        .map_err(|_| anyhow!("Invalid Ed25519 signing key"))?;
    let mut message = Vec::with_capacity(UPDATE_CONTEXT.len() + bytes.len());
    message.extend_from_slice(UPDATE_CONTEXT);
    message.extend_from_slice(bytes);
    let signature = key_pair.sign(&message);
    let encoded = STANDARD.encode(signature.as_ref());
    open_manifest(bytes, &encoded, public_key)?;
    let _ = public;
    Ok(format!("{encoded}\n"))
}

pub fn open_manifest(bytes: &[u8], signature: &str, public_key: &str) -> Result<Value> {
    if bytes.is_empty() || bytes.len() > MAX_MANIFEST_BYTES {
        bail!("Update manifest exceeds size limit");
    }
    let public = decode_signing_material(public_key, 32)?;
    let signature = decode_signing_material(signature, 64)?;
    let mut message = Vec::with_capacity(UPDATE_CONTEXT.len() + bytes.len());
    message.extend_from_slice(UPDATE_CONTEXT);
    message.extend_from_slice(bytes);
    UnparsedPublicKey::new(&ED25519, public)
        .verify(&message, &signature)
        .map_err(|_| anyhow!("Update manifest signature mismatch"))?;
    serde_json::from_slice(bytes).context("Update manifest is not valid JSON")
}

fn archive_layout(platform: &str) -> Result<(&'static str, bool)> {
    match platform {
        "macos-aarch64" => Ok(("Contents/Resources/nsh", true)),
        "windows-x86_64" | "linux-x86_64" => Ok(("nsh", false)),
        other => bail!("Unsupported desktop platform: {other}"),
    }
}

fn extract_zip_file(archive: &Path, destination: &Path) -> Result<()> {
    let file =
        fs::File::open(archive).with_context(|| format!("cannot open {}", archive.display()))?;
    let mut zip = zip::ZipArchive::new(file)
        .with_context(|| format!("invalid ZIP archive {}", archive.display()))?;
    for index in 0..zip.len() {
        let mut entry = zip.by_index(index)?;
        let name = entry
            .name()
            .with_context(|| format!("invalid UTF-8 ZIP entry name at index {index}"))?
            .into_owned();
        if entry.encrypted() {
            bail!("Encrypted ZIP entries are not supported: {name}");
        }
        if !matches!(
            entry.compression(),
            zip::CompressionMethod::Stored | zip::CompressionMethod::Deflated
        ) {
            bail!(
                "Unsupported ZIP compression {:?}: {name}",
                entry.compression()
            );
        }
        let relative = entry
            .enclosed_name()
            .ok_or_else(|| anyhow!("ZIP entry escapes the archive: {name}"))?
            .to_path_buf();
        if relative.as_os_str().is_empty() {
            continue;
        }
        let target = destination.join(&relative);
        if entry.is_dir() {
            fs::create_dir_all(&target)?;
            continue;
        }
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent)?;
        }
        let mut output = fs::File::create(&target)?;
        std::io::copy(&mut entry, &mut output)?;
        #[cfg(unix)]
        if let Some(mode) = entry.unix_mode() {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(&target, fs::Permissions::from_mode(mode))?;
        }
    }
    Ok(())
}

fn extract_tar_gz(archive: &Path, destination: &Path) -> Result<()> {
    let file =
        fs::File::open(archive).with_context(|| format!("cannot open {}", archive.display()))?;
    let decoder = flate2::read::GzDecoder::new(file);
    let mut archive = tar::Archive::new(decoder);
    for entry in archive.entries()? {
        let mut entry = entry?;
        let path = entry.path()?.into_owned();
        if path.is_absolute()
            || path
                .components()
                .any(|component| matches!(component, Component::ParentDir | Component::RootDir))
        {
            bail!("TAR entry escapes the archive: {}", path.display());
        }
        if !entry.unpack_in(destination)? {
            bail!("TAR entry escapes the archive: {}", path.display());
        }
    }
    Ok(())
}

fn is_executable_file(path: &Path) -> bool {
    let Ok(metadata) = fs::metadata(path) else {
        return false;
    };
    if !metadata.is_file() {
        return false;
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        metadata.permissions().mode() & 0o111 != 0
    }
    #[cfg(not(unix))]
    {
        true
    }
}

fn desktop_archive_has_executable(app: &Path, platform: &str) -> bool {
    match platform {
        "macos-aarch64" => fs::read_dir(app.join("Contents/MacOS"))
            .map(|entries| {
                entries
                    .filter_map(Result::ok)
                    .any(|entry| is_executable_file(&entry.path()))
            })
            .unwrap_or(false),
        "windows-x86_64" => fs::read_dir(app)
            .map(|entries| {
                entries.filter_map(Result::ok).any(|entry| {
                    entry
                        .file_name()
                        .to_string_lossy()
                        .to_ascii_lowercase()
                        .ends_with(".exe")
                        && entry.path().is_file()
                })
            })
            .unwrap_or(false),
        "linux-x86_64" => is_executable_file(&app.join("App")),
        _ => false,
    }
}

pub fn verify_desktop_archive(archive: &Path, platform: &str, policy_id: &str) -> Result<String> {
    let (resources, app_bundle) = archive_layout(platform)?;
    if !archive.is_file() {
        bail!("Missing desktop archive: {}", archive.display());
    }
    let scratch = tempdir()?;
    let file_name = archive
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or("<archive>");
    if file_name.ends_with(".zip") {
        extract_zip_file(archive, scratch.path())?;
    } else if file_name.ends_with(".tar.gz") {
        extract_tar_gz(archive, scratch.path())?;
    } else {
        bail!("Unsupported desktop archive: {file_name}");
    }
    let entries = fs::read_dir(scratch.path())?.collect::<std::io::Result<Vec<_>>>()?;
    if entries.len() != 1 {
        bail!(
            "{file_name} must hold one top-level entry, found {}",
            entries.len()
        );
    }
    let top = entries[0].path();
    if !top.is_dir() {
        bail!(
            "{file_name}: {} is not a directory",
            entries[0].file_name().to_string_lossy()
        );
    }
    let top_name = entries[0].file_name().to_string_lossy().into_owned();
    if app_bundle && !top_name.ends_with(".app") {
        bail!("{file_name}: {top_name} is not a .app bundle");
    }
    if !desktop_archive_has_executable(&top, platform) {
        bail!("{file_name} has no executable for {platform}");
    }
    let app_json = top.join(resources).join("app.json");
    let manifest: Value =
        read_json(&app_json).with_context(|| format!("{file_name} has no readable bundle"))?;
    let id = manifest
        .get("id")
        .and_then(Value::as_str)
        .ok_or_else(|| anyhow!("{file_name} has no readable bundle"))?;
    if id != policy_id {
        bail!("{file_name} holds {id}, this app is {policy_id}");
    }
    Ok(top_name)
}

pub fn find_windows_installer(out_dir: &Path) -> Result<(PathBuf, PathBuf)> {
    let out_dir = resolve_workspace_path(out_dir);
    let mut installers = fs::read_dir(&out_dir)
        .with_context(|| format!("cannot read {}", out_dir.display()))?
        .filter_map(Result::ok)
        .filter(|entry| {
            entry.file_type().is_ok_and(|kind| kind.is_file())
                && entry
                    .file_name()
                    .to_string_lossy()
                    .to_ascii_lowercase()
                    .ends_with(WINDOWS_INSTALLER_SUFFIX)
        })
        .map(|entry| entry.path())
        .collect::<Vec<_>>();
    installers.sort();
    if installers.is_empty() {
        bail!(
            "NSH did not build a Windows installer in {}. Install Inno Setup {INNO_SETUP_VERSION} and package again.",
            out_dir.display()
        );
    }
    if installers.len() > 1 {
        let names = installers
            .iter()
            .filter_map(|path| path.file_name().and_then(|value| value.to_str()))
            .collect::<Vec<_>>()
            .join(", ");
        bail!(
            "Expected one Windows installer in {}, found: {names}",
            out_dir.display()
        );
    }
    let setup = installers.remove(0);
    let name = setup
        .file_name()
        .and_then(|value| value.to_str())
        .ok_or_else(|| anyhow!("Windows installer has an invalid filename"))?;
    let stem = &name[..name.len() - WINDOWS_INSTALLER_SUFFIX.len()];
    let script = out_dir.join(format!("{stem}.iss"));
    Ok((setup, script))
}

fn windows_installer_compiler_args(
    destination: &Path,
    fragment: &Path,
    script: &Path,
    compiler_args: &[String],
) -> Result<Vec<String>> {
    let destination_parent = destination
        .parent()
        .ok_or_else(|| anyhow!("destination has no parent: {}", destination.display()))?;
    let destination_name = destination
        .file_name()
        .and_then(|value| value.to_str())
        .ok_or_else(|| anyhow!("destination has no filename"))?;
    let destination_stem = destination_name
        .strip_suffix(".exe")
        .unwrap_or(destination_name);
    let mut args = compiler_args.to_vec();
    args.extend([
        "/Q".to_string(),
        format!("/J{}", fragment.display()),
        format!("/O{}", destination_parent.display()),
        format!("/F{destination_stem}"),
        script.display().to_string(),
    ]);
    Ok(args)
}

pub fn verify_windows_installer(
    setup: &Path,
    script: Option<&Path>,
    app_id: Option<&str>,
    version: Option<&str>,
) -> Result<u64> {
    let name = setup
        .file_name()
        .and_then(|value| value.to_str())
        .ok_or_else(|| anyhow!("Windows installer must end with {WINDOWS_INSTALLER_SUFFIX}"))?;
    if !name
        .to_ascii_lowercase()
        .ends_with(WINDOWS_INSTALLER_SUFFIX)
    {
        bail!(
            "Windows installer must end with {WINDOWS_INSTALLER_SUFFIX}: {}",
            setup.display()
        );
    }
    let metadata = fs::metadata(setup)
        .with_context(|| format!("Missing Windows installer: {}", setup.display()))?;
    if !metadata.is_file() || metadata.len() == 0 {
        bail!("Windows installer is empty: {}", setup.display());
    }
    if let Some(script) = script {
        let text = fs::read_to_string(script)
            .with_context(|| format!("Missing Inno Setup script: {}", script.display()))?;
        let lines = text.lines().map(str::trim).collect::<BTreeSet<&str>>();
        let output_base = name.strip_suffix(".exe").unwrap_or(name);
        if !lines.contains(format!("OutputBaseFilename={output_base}").as_str()) {
            bail!("Inno Setup script does not produce {name}");
        }
        if let Some(app_id) = app_id
            && !lines.contains(format!("AppId={app_id}").as_str())
        {
            bail!("Windows installer script does not install {app_id}");
        }
        if let Some(version) = version
            && !lines.contains(format!("AppVersion={version}").as_str())
        {
            bail!("Windows installer script does not carry version {version}");
        }
    }
    Ok(metadata.len())
}

fn env_value(environment: &[(String, String)], name: &str) -> Option<String> {
    environment
        .iter()
        .find_map(|(key, value)| key.eq_ignore_ascii_case(name).then(|| value.clone()))
}

fn path_entries(environment: &[(String, String)]) -> Vec<PathBuf> {
    env_value(environment, "PATH")
        .map(|value| env::split_paths(std::ffi::OsStr::new(&value)).collect())
        .unwrap_or_default()
}

pub fn require_inno_setup(environment: &[(String, String)]) -> Result<PathBuf> {
    let mut candidates = Vec::new();
    for directory in path_entries(environment) {
        for name in ["ISCC.exe", "iscc.exe", "iscc"] {
            candidates.push(directory.join(name));
        }
    }
    for variable in ["PROGRAMFILES(X86)", "PROGRAMFILES", "LOCALAPPDATA"] {
        if let Some(directory) = env_value(environment, variable) {
            let base = PathBuf::from(directory);
            candidates.push(
                base.join(format!("Inno Setup {INNO_SETUP_VERSION}"))
                    .join("ISCC.exe"),
            );
            candidates.push(
                base.join("Programs")
                    .join(format!("Inno Setup {INNO_SETUP_VERSION}"))
                    .join("ISCC.exe"),
            );
        }
    }
    let candidate = candidates
        .into_iter()
        .find(|path| path.is_file())
        .ok_or_else(|| {
            anyhow!(
                "Windows packaging requires Inno Setup {INNO_SETUP_VERSION} (its bundled ChineseSimplified.isl localizes the installer): winget install --id JRSoftware.InnoSetup --exact --version {INNO_SETUP_VERSION}. For a custom installation, add its ISCC.exe directory to PATH."
            )
        })?;
    if cfg!(windows) {
        let parent = candidate
            .parent()
            .ok_or_else(|| anyhow!("ISCC.exe has no parent directory"))?;
        let languages = parent.join("Languages").join("ChineseSimplified.isl");
        if !languages.is_file() {
            bail!("Inno Setup {INNO_SETUP_VERSION} is missing Languages\\ChineseSimplified.isl");
        }
        let version = crate::process::output_path(&candidate, &["--version"])
            .context("cannot read Inno Setup version")?;
        if crate::tools::version_from_output(&version).as_deref() != Some(INNO_SETUP_VERSION) {
            bail!(
                "Expected Inno Setup {INNO_SETUP_VERSION}, found {}",
                version.trim()
            );
        }
    }
    Ok(candidate)
}

pub fn stage_windows_installer(
    out_dir: &Path,
    destination: &Path,
    app_id: &str,
    version: &str,
    compiler: Option<&Path>,
    compiler_args: &[String],
) -> Result<u64> {
    let out_dir = resolve_workspace_path(out_dir);
    let destination = resolve_workspace_path(destination);
    let (setup, script) = find_windows_installer(&out_dir)?;
    verify_windows_installer(&setup, Some(&script), Some(app_id), Some(version))?;
    let fragment = root().join("tooling/inno/languages.iss");
    let text = read_text(&fragment)?;
    if !text.contains("ChineseSimplified.isl") {
        bail!(
            "{} does not declare the Simplified Chinese installer language",
            fragment.display()
        );
    }
    let destination_parent = destination
        .parent()
        .ok_or_else(|| anyhow!("destination has no parent: {}", destination.display()))?;
    fs::create_dir_all(destination_parent)?;
    let compiler = match compiler {
        Some(path) => path.to_path_buf(),
        None => require_inno_setup(&env::vars().collect::<Vec<_>>())?,
    };
    let args = windows_installer_compiler_args(&destination, &fragment, &script, compiler_args)?;
    let cwd = script
        .parent()
        .ok_or_else(|| anyhow!("script has no parent: {}", script.display()))?;
    run_in(&compiler, &args, cwd, &[])?;
    verify_windows_installer(&destination, None, None, None)
}

fn release_policy() -> Result<ReleasePolicy> {
    let base = root();
    let desktop = read_json(&base.join("apps/desktop/nsh.json"))?;
    let tv = read_json(&base.join("apps/tv/nsh.json"))?;
    let toolchain = read_json(&base.join("tooling/tv-toolchain.json"))?;
    let signing = read_json(&base.join("tooling/release-policy.json"))?;
    let desktop_id = desktop
        .get("id")
        .and_then(Value::as_str)
        .ok_or_else(|| anyhow!("apps/desktop/nsh.json is missing id"))?
        .to_string();
    let desktop_public_key = desktop
        .pointer("/updater/publicKey")
        .and_then(Value::as_str)
        .ok_or_else(|| anyhow!("apps/desktop/nsh.json is missing updater.publicKey"))?
        .to_string();
    let tv_id = tv
        .get("id")
        .and_then(Value::as_str)
        .ok_or_else(|| anyhow!("apps/tv/nsh.json is missing id"))?
        .to_string();
    let android_min_sdk = toolchain
        .pointer("/android/minSdk")
        .and_then(Value::as_u64)
        .ok_or_else(|| anyhow!("tooling/tv-toolchain.json is missing android.minSdk"))?
        as u32;
    let android_abis = toolchain
        .pointer("/android/abis")
        .and_then(Value::as_array)
        .ok_or_else(|| anyhow!("tooling/tv-toolchain.json is missing android.abis"))?
        .iter()
        .filter_map(Value::as_str)
        .map(str::to_string)
        .collect::<Vec<_>>();
    let tv_public_key = signing
        .pointer("/tv/publicKey")
        .and_then(Value::as_str)
        .ok_or_else(|| anyhow!("tooling/release-policy.json is missing tv.publicKey"))?
        .to_string();
    let tv_signing_certificate_sha256 = signing
        .pointer("/tv/signingCertificateSha256")
        .and_then(Value::as_str)
        .ok_or_else(|| {
            anyhow!("tooling/release-policy.json is missing tv.signingCertificateSha256")
        })?
        .to_string();
    Ok(ReleasePolicy {
        desktop_id,
        desktop_public_key,
        tv_id,
        android_min_sdk,
        android_abis,
        tv_public_key,
        tv_signing_certificate_sha256,
    })
}

fn desktop_archives(version: &str) -> Vec<DesktopArchive> {
    [
        ("desktop-macos-arm64", "macos-aarch64", "tar.gz"),
        ("desktop-windows-x64", "windows-x86_64", "zip"),
        ("desktop-linux-x64", "linux-x86_64", "tar.gz"),
    ]
    .into_iter()
    .map(|(target, platform, extension)| DesktopArchive {
        target,
        platform,
        name: format!("hongguo-desktop-{version}-{platform}.{extension}"),
    })
    .collect()
}

fn windows_installer_name(version: &str) -> String {
    format!("hongguo-desktop-{version}-windows-x86_64{WINDOWS_INSTALLER_SUFFIX}")
}

fn tv_apk_name(version: &str) -> String {
    format!("hongguo-tv-{version}-android-arm64.apk")
}

fn installer_asset<'a>(
    record: &'a ReleaseRecord,
    target: &str,
    repository: &str,
    name: &str,
) -> Result<&'a ReleaseArtifact> {
    if record.channel != "stable" {
        bail!("Stable release must only contain stable channel assets");
    }
    let asset = record
        .artifacts
        .iter()
        .find(|entry| entry.target == target)
        .ok_or_else(|| anyhow!("Release installer is missing for {target}"))?;
    if asset.size >= 2_147_483_648 {
        bail!("Release installer exceeds GitHub asset size limit");
    }
    let url = format!(
        "https://github.com/{repository}/releases/download/v{}/{name}",
        record.version
    );
    if asset.kind.as_deref() != Some("installer") || asset.artifact != name || asset.url != url {
        bail!("Release installer identity or immutable URL mismatch");
    }
    Ok(asset)
}

fn verify_desktop_manifest(
    manifest: &DesktopManifest,
    record: &ReleaseRecord,
    repository: &str,
    policy: &ReleasePolicy,
    notes: &str,
) -> Result<()> {
    let expected = desktop_archives(&record.version);
    if manifest.id != policy.desktop_id {
        bail!("Desktop update app id mismatch");
    }
    if manifest.version != record.version {
        bail!("Desktop update version mismatch");
    }
    if manifest.notes != notes {
        bail!("Desktop update manifest notes mismatch");
    }
    if manifest.package.is_some() {
        bail!("Desktop update must not offer a package");
    }
    let expected_platforms = expected
        .iter()
        .map(|archive| archive.platform.to_string())
        .collect::<BTreeSet<_>>();
    let actual_platforms = manifest.platforms.keys().cloned().collect::<BTreeSet<_>>();
    if actual_platforms != expected_platforms {
        bail!("Desktop update platform mismatch");
    }
    for archive in expected {
        let asset = installer_asset(record, archive.target, repository, &archive.name)?;
        let offered = manifest
            .platforms
            .get(archive.platform)
            .ok_or_else(|| anyhow!("Desktop update platform mismatch"))?;
        if offered.url != asset.url || offered.sha256 != asset.sha256 || offered.size != asset.size
        {
            bail!(
                "Desktop update manifest metadata mismatch: {}",
                archive.platform
            );
        }
    }
    Ok(())
}

fn write_release_artifacts(
    directory: &Path,
    record: &ReleaseRecord,
    record_name: &str,
    sums_name: &str,
) -> Result<()> {
    write_text(
        &directory.join(record_name),
        &format!("{}\n", serde_json::to_string_pretty(record)?),
    )?;
    write_text(&directory.join(sums_name), &sha256_sums(record))?;
    Ok(())
}

fn run_nsh_update_manifest(
    directory: &Path,
    entry: &Path,
    key: &Path,
    repository: &str,
    version: &str,
    notes: &Path,
    archives: &[PathBuf],
) -> Result<()> {
    let mut args = vec![
        "update-manifest".to_string(),
        "--entry".to_string(),
        entry.display().to_string(),
        "--key".to_string(),
        key.display().to_string(),
        "--base-url".to_string(),
        format!("https://github.com/{repository}/releases/download/v{version}"),
        "--notes".to_string(),
        notes.display().to_string(),
        "--out".to_string(),
        directory.display().to_string(),
    ];
    args.extend(archives.iter().map(|path| path.display().to_string()));
    let refs = args.iter().map(String::as_str).collect::<Vec<_>>();
    run_in(executable("nsh"), &refs, directory, &rust_environment()?)
}

#[allow(clippy::too_many_arguments)]
pub fn create_desktop_release(
    directory: &Path,
    entry: &Path,
    repository: &str,
    source_sha: &str,
    key: &Path,
    notes_path: &Path,
    version_path: &Path,
) -> Result<ReleaseRecord> {
    read_release_notes(notes_path)?;
    let product = read_product_version(version_path)?;
    let policy = release_policy()?;
    let mut artifacts = Vec::new();
    let mut archive_paths = Vec::new();
    for archive in desktop_archives(&product.version) {
        let path = directory.join(&archive.name);
        verify_desktop_archive(&path, archive.platform, &policy.desktop_id)?;
        artifacts.push(json!({
            "target": archive.target,
            "path": path,
            "kind": "installer",
            "url": format!("https://github.com/{repository}/releases/download/v{}/{}", product.version, archive.name),
        }));
        archive_paths.push(path);
    }
    let installer_name = windows_installer_name(&product.version);
    let installer_path = directory.join(&installer_name);
    verify_windows_installer(&installer_path, None, None, None)?;
    artifacts.push(json!({
        "target": "desktop-windows-x64-installer",
        "path": installer_path,
        "kind": "installer",
        "url": format!("https://github.com/{repository}/releases/download/v{}/{installer_name}", product.version),
    }));
    let record = create_release_record(
        &json!({ "channel": "stable", "artifacts": artifacts }),
        Some(repository),
        Some(source_sha),
        version_path,
    )?;
    write_release_artifacts(
        directory,
        &record,
        "desktop-release.json",
        "desktop-SHA256SUMS",
    )?;
    run_nsh_update_manifest(
        directory,
        entry,
        key,
        repository,
        &product.version,
        notes_path,
        &archive_paths,
    )?;
    verify_desktop_update(directory, repository, source_sha, notes_path, version_path)?;
    Ok(record)
}

fn verify_desktop_update(
    directory: &Path,
    repository: &str,
    source_sha: &str,
    notes_path: &Path,
    version_path: &Path,
) -> Result<ReleaseRecord> {
    let notes = read_release_notes(notes_path)?;
    let policy = release_policy()?;
    let record_value = read_json(&directory.join("desktop-release.json"))?;
    let record = verify_release_record(
        &record_value,
        Some(directory),
        Some(repository),
        Some(source_sha),
        version_path,
    )?;
    let sums = read_text(&directory.join("desktop-SHA256SUMS"))?;
    if sums != sha256_sums(&record) {
        bail!("Release checksum file mismatch");
    }
    let installer_name = windows_installer_name(&record.version);
    installer_asset(
        &record,
        "desktop-windows-x64-installer",
        repository,
        &installer_name,
    )?;
    verify_windows_installer(&directory.join(installer_name), None, None, None)?;
    let manifest_bytes = fs::read(directory.join("latest.json"))?;
    let signature = read_text(&directory.join("latest.json.sig"))?;
    let manifest_value = open_manifest(&manifest_bytes, &signature, &policy.desktop_public_key)?;
    let manifest: DesktopManifest =
        serde_json::from_value(manifest_value).context("Desktop update manifest is invalid")?;
    if manifest.id != policy.desktop_id || manifest.version != record.version {
        bail!("Desktop update manifest app or version mismatch");
    }
    verify_desktop_manifest(&manifest, &record, repository, &policy, &notes)?;
    Ok(record)
}

fn verify_apk_identity(
    badging: &str,
    certificates: &str,
    record: &ReleaseRecord,
    policy: &ReleasePolicy,
) -> Result<()> {
    if Regex::new(r"(?m)^application-debuggable\r?$")?.is_match(badging) {
        bail!("Release APK must not be debuggable");
    }
    let package_re = Regex::new(
        r"(?m)^package: name='([^']+)' versionCode='(\d+)' versionName='([^']+)'[^\r\n]*$",
    )?;
    let packages = package_re.captures_iter(badging).collect::<Vec<_>>();
    let sdk_re = Regex::new(r"(?m)^minSdkVersion:'(\d+)'\r?$")?;
    let sdks = sdk_re.captures_iter(badging).collect::<Vec<_>>();
    let abi_re = Regex::new(r"(?m)^native-code: (.+)\r?$")?;
    let abis = abi_re.captures_iter(badging).collect::<Vec<_>>();
    if packages.len() != 1 {
        bail!("APK package or version mismatch");
    }
    let package = &packages[0];
    if package.get(1).map(|value| value.as_str()) != Some(policy.tv_id.as_str())
        || package.get(2).map(|value| value.as_str()) != Some(record.build.to_string().as_str())
        || package.get(3).map(|value| value.as_str()) != Some(record.version.as_str())
    {
        bail!("APK package or version mismatch");
    }
    if sdks.len() != 1
        || sdks[0]
            .get(1)
            .and_then(|value| value.as_str().parse::<u32>().ok())
            != Some(policy.android_min_sdk)
    {
        bail!("APK minSdk mismatch");
    }
    let actual_abis = if abis.len() == 1 {
        abis[0]
            .get(1)
            .map(|value| {
                value
                    .as_str()
                    .split_whitespace()
                    .map(str::to_string)
                    .collect::<Vec<_>>()
            })
            .unwrap_or_default()
    } else {
        Vec::new()
    };
    let expected_abis = policy
        .android_abis
        .iter()
        .map(|abi| format!("'{abi}'"))
        .collect::<Vec<_>>();
    if actual_abis != expected_abis {
        bail!("APK ABI mismatch");
    }
    let signer_re =
        Regex::new(r"(?m)^Signer #\d+ certificate SHA-256 digest: ([a-fA-F0-9]{64})\r?$")?;
    let signers = signer_re.captures_iter(certificates).collect::<Vec<_>>();
    if signers.len() != 1
        || signers[0]
            .get(1)
            .map(|value| value.as_str().to_ascii_lowercase())
            != Some(policy.tv_signing_certificate_sha256.clone())
    {
        bail!("APK signer set mismatch");
    }
    Ok(())
}

fn tv_manifest(
    record: &ReleaseRecord,
    repository: &str,
    policy: &ReleasePolicy,
    notes: &str,
) -> Result<TvManifest> {
    if record.build > 2_100_000_000 {
        bail!("TV versionCode exceeds Android limit");
    }
    let name = tv_apk_name(&record.version);
    let asset = installer_asset(record, "tv-android-arm64", repository, &name)?;
    let expected_identity = format!("sha256:{}", policy.tv_signing_certificate_sha256);
    if asset.signing_identity.as_deref() != Some(expected_identity.as_str()) {
        bail!("TV release signing certificate mismatch");
    }
    Ok(TvManifest {
        schema_version: 1,
        channel: "stable".to_string(),
        id: policy.tv_id.clone(),
        version: record.version.clone(),
        notes: notes.to_string(),
        platforms: TvPlatforms {
            android: TvAndroid {
                url: asset.url.clone(),
                sha256: asset.sha256.clone(),
                size: asset.size,
                version_code: record.build,
                package_name: policy.tv_id.clone(),
                min_sdk: policy.android_min_sdk,
                abis: policy.android_abis.clone(),
                signing_certificate_sha256: policy.tv_signing_certificate_sha256.clone(),
            },
        },
    })
}

fn create_tv_manifest(args: &TvReleaseArgs) -> Result<()> {
    let version_path = resolve_version_file(args.version_file.as_deref());
    let badging = read_text(&args.badging)?;
    let certificates = read_text(&args.certificates)?;
    let key = read_text(&args.key)?;
    let notes = read_release_notes(&args.notes)?;
    let policy = release_policy()?;
    let record_value = read_json(&args.dir.join("tv-release.json"))?;
    let record = verify_release_record(
        &record_value,
        Some(&args.dir),
        Some(&args.repository),
        Some(&args.source_sha),
        &version_path,
    )?;
    verify_apk_identity(&badging, &certificates, &record, &policy)?;
    let manifest = tv_manifest(&record, &args.repository, &policy, &notes)?;
    let bytes = format!("{}\n", serde_json::to_string_pretty(&manifest)?);
    let signature = sign_manifest(bytes.as_bytes(), &key, &policy.tv_public_key)?;
    write_text(&args.dir.join("tv-latest.json"), &bytes)?;
    write_text(&args.dir.join("tv-latest.json.sig"), &signature)?;
    Ok(())
}

fn verify_tv_update(
    directory: &Path,
    repository: &str,
    source_sha: &str,
    notes_path: &Path,
    version_path: &Path,
) -> Result<ReleaseRecord> {
    let notes = read_release_notes(notes_path)?;
    let policy = release_policy()?;
    let record_value = read_json(&directory.join("tv-release.json"))?;
    let record = verify_release_record(
        &record_value,
        Some(directory),
        Some(repository),
        Some(source_sha),
        version_path,
    )?;
    let sums = read_text(&directory.join("tv-SHA256SUMS"))?;
    if sums != sha256_sums(&record) {
        bail!("Release checksum file mismatch");
    }
    let bytes = fs::read(directory.join("tv-latest.json"))?;
    let signature = read_text(&directory.join("tv-latest.json.sig"))?;
    let manifest_value = open_manifest(&bytes, &signature, &policy.tv_public_key)?;
    let expected = serde_json::to_value(tv_manifest(&record, repository, &policy, &notes)?)?;
    if manifest_value != expected {
        bail!("TV update manifest metadata mismatch");
    }
    Ok(record)
}

fn verify_update_assets(
    desktop_dir: Option<&Path>,
    tv_dir: Option<&Path>,
    repository: &str,
    source_sha: &str,
    notes_path: &Path,
    version_path: &Path,
) -> Result<()> {
    if desktop_dir.is_none() && tv_dir.is_none() {
        bail!("verify requires --desktop-dir and/or --tv-dir");
    }
    if let Some(directory) = desktop_dir {
        verify_desktop_update(directory, repository, source_sha, notes_path, version_path)?;
    }
    if let Some(directory) = tv_dir {
        verify_tv_update(directory, repository, source_sha, notes_path, version_path)?;
    }
    Ok(())
}

fn run_nsh(target: Target, args: &[String], extra_env: &[(String, String)]) -> Result<()> {
    let cwd = root().join("apps").join(target.as_str());
    let mut environment = rust_environment()?;
    environment.extend(extra_env.iter().cloned());
    let refs = args.iter().map(String::as_str).collect::<Vec<_>>();
    run_in(executable("nsh"), &refs, &cwd, &environment)
}

fn package_command_plan(
    target: Target,
    mode: &str,
    out: Option<&Path>,
    preview: bool,
) -> Result<Vec<Vec<String>>> {
    let entry = (mode == "t0").then(|| "T0Probe.tsx".to_string());
    let check = vec!["check".to_string()];
    let mut build = vec!["build".to_string()];
    if let Some(entry) = &entry {
        build.push(entry.clone());
    }
    let mut package = vec!["package".to_string()];
    if let Some(entry) = &entry {
        package.push(entry.clone());
    }
    package.extend(["--target".to_string(), target.native_target().to_string()]);
    if target == Target::Tv {
        let abi = env::var("HONGGUO_TV_ABI")
            .ok()
            .filter(|value| !value.is_empty())
            .unwrap_or_else(|| "arm64-v8a".to_string());
        if abi != "arm64-v8a" && abi != "x86_64" {
            bail!("HONGGUO_TV_ABI must be arm64-v8a or x86_64");
        }
        package.extend(["--abi".to_string(), abi]);
    }
    package.extend(package_sign_args(target));
    if preview && target == Target::Desktop && cfg!(target_os = "windows") {
        package.extend([
            "--name".to_string(),
            "红果预览".to_string(),
            "--id".to_string(),
            PREVIEW_APP_ID.to_string(),
        ]);
    }
    if let Some(out) = out {
        package.extend(["--out".to_string(), out.display().to_string()]);
    }
    Ok(vec![check, build, package])
}

pub fn package(args: PackageArgs) -> Result<()> {
    let target = args.target;
    if !target.is_product() {
        bail!(
            "package needs a product target (desktop|tv), not {}",
            target.as_str()
        );
    }
    let mut environment = env::vars().collect::<std::collections::BTreeMap<_, _>>();
    if let Some(mode) = &args.runtime_mode {
        environment.insert("HONGGUO_RUNTIME_MODE".to_string(), mode.clone());
    }
    if let Some(origin) = &args.core_origin {
        environment.insert("HONGGUO_CORE_ORIGIN".to_string(), origin.clone());
    }
    let mode = runtime_mode(target, &environment)?;
    if mode == "http-preview" && args.core_origin.is_none() {
        bail!("HTTP preview packages require explicit HONGGUO_CORE_ORIGIN");
    }
    if target == Target::Desktop && cfg!(target_os = "windows") {
        let compiler = require_inno_setup(&env::vars().collect::<Vec<_>>())?;
        println!("Inno Setup compiler: {}", compiler.display());
    }
    let plan = package_command_plan(target, &mode, args.out.as_deref(), args.preview)?;
    if args.dry_run {
        for command in &plan {
            println!("nsh {}", command.join(" "));
        }
        if target == Target::Tv {
            println!("package TV Android host");
        }
        return Ok(());
    }
    crate::doctor::run(crate::cli::DoctorArgs {
        target: Some(target),
        all: false,
        json: false,
    })?;
    runtime_config(target, args.core_origin.as_deref(), Some(&mode), root())?;
    run_nsh(target, &plan[0], &[])?;
    let out_dir = root().join("apps").join(target.as_str()).join(".nsh/out");
    if out_dir.exists() {
        fs::remove_dir_all(&out_dir)?;
    }
    let package_env = package_cargo_env(target);
    run_nsh(target, &plan[1], &package_env)?;
    println!("Packaging {}: {mode}", target.as_str());
    run_nsh(target, &plan[2], &package_env)?;
    if target == Target::Desktop && cfg!(target_os = "windows") {
        let manifest = read_json(&root().join("apps/desktop/nsh.json"))?;
        let manifest_id = manifest
            .get("id")
            .and_then(Value::as_str)
            .ok_or_else(|| anyhow!("apps/desktop/nsh.json is missing id"))?;
        let app_id = if args.preview {
            PREVIEW_APP_ID
        } else {
            manifest_id
        };
        let product = read_product_version(&root().join(VERSION_FILE))?;
        let (setup, script) = find_windows_installer(&out_dir)?;
        verify_windows_installer(&setup, Some(&script), Some(app_id), Some(&product.version))?;
        println!("Windows installer: {}", setup.display());
    }
    if target == Target::Tv {
        crate::tv::package_tv_host()?;
    }
    Ok(())
}

fn run_metadata(args: ArtifactMetadataArgs) -> Result<()> {
    let version_path = resolve_version_file(args.version_file.as_deref());
    let metadata = create_artifact_metadata(
        &args.artifact,
        &args.target,
        args.source_sha.as_deref(),
        &version_path,
    )?;
    let text = format!("{}\n", serde_json::to_string_pretty(&metadata)?);
    if let Some(out) = args.out {
        write_text(&out, &text)?;
    } else {
        print!("{text}");
    }
    Ok(())
}

fn run_record(args: RecordArgs) -> Result<()> {
    let version_path = resolve_version_file(args.version_file.as_deref());
    let input = read_json(&args.input)?;
    let record = create_release_record(
        &input,
        args.repository.as_deref(),
        args.source_sha.as_deref(),
        &version_path,
    )?;
    let text = format!("{}\n", serde_json::to_string_pretty(&record)?);
    if let Some(out) = args.out {
        write_text(&out, &text)?;
    } else {
        print!("{text}");
    }
    if let Some(checksums) = args.checksums {
        write_text(&checksums, &sha256_sums(&record))?;
    }
    Ok(())
}

fn run_candidate(args: crate::cli::CandidateArgs) -> Result<()> {
    let mut artifacts = Vec::new();
    for spec in &args.artifacts {
        let (target, rest) = spec
            .split_once('=')
            .ok_or_else(|| anyhow!("candidate artifact must be `target=kind=path`: {spec}"))?;
        let (kind, path) = rest
            .split_once('=')
            .ok_or_else(|| anyhow!("candidate artifact must be `target=kind=path`: {spec}"))?;
        let mut descriptor = serde_json::Map::new();
        descriptor.insert("target".into(), json!(target));
        descriptor.insert("path".into(), json!(path));
        descriptor.insert("url".into(), json!(args.url));
        descriptor.insert("kind".into(), json!(kind));
        if let Some(identity) = &args.signing_identity {
            descriptor.insert("signingIdentity".into(), json!(identity));
        }
        artifacts.push(Value::Object(descriptor));
    }
    let candidate = json!({
        "channel": args.channel,
        "artifacts": artifacts,
    });
    write_text(
        &args.out,
        &format!("{}\n", serde_json::to_string_pretty(&candidate)?),
    )?;
    Ok(())
}

fn run_verify_record(args: VerifyRecordArgs) -> Result<()> {
    let version_path = resolve_version_file(args.version_file.as_deref());
    let value = read_json(&args.record)?;
    let record = verify_release_record(
        &value,
        args.artifact_dir.as_deref(),
        args.repository.as_deref(),
        args.source_sha.as_deref(),
        &version_path,
    )?;
    println!(
        "{}",
        serde_json::to_string_pretty(&json!({ "ok": true, "record": record }))?
    );
    Ok(())
}

fn run_version(args: ReleaseVersionArgs) -> Result<()> {
    let product = read_product_version(&resolve_version_file(args.version_file.as_deref()))?;
    match args.field {
        ReleaseVersionField::Version => println!("{}", product.version),
        ReleaseVersionField::Build => println!("{}", product.build),
        ReleaseVersionField::Json => println!("{}", serde_json::to_string(&product)?),
    }
    Ok(())
}

fn run_verify_archive(args: VerifyArchiveArgs) -> Result<()> {
    if args.preview {
        let staged = verify_desktop_archive(&args.archive, &args.platform, PREVIEW_APP_ID)?;
        println!(
            "{}",
            serde_json::to_string_pretty(&json!({
                "ok": true,
                "archive": args.archive.file_name().and_then(|value| value.to_str()).unwrap_or(""),
                "staged": staged,
            }))?
        );
        return Ok(());
    }
    let policy_path = args
        .policy
        .unwrap_or_else(|| root().join("apps/desktop/nsh.json"));
    let policy = read_json(&policy_path)?;
    let id = policy
        .get("id")
        .and_then(Value::as_str)
        .ok_or_else(|| anyhow!("{} is missing id", policy_path.display()))?;
    let staged = verify_desktop_archive(&args.archive, &args.platform, id)?;
    println!(
        "{}",
        serde_json::to_string_pretty(&json!({
            "ok": true,
            "archive": args.archive.file_name().and_then(|value| value.to_str()).unwrap_or(""),
            "staged": staged,
        }))?
    );
    Ok(())
}

fn run_stage_installer(args: StageInstallerArgs) -> Result<()> {
    let entry_path = args
        .entry
        .as_deref()
        .map(resolve_workspace_path)
        .unwrap_or_else(|| root().join("apps/desktop/nsh.json"));
    let entry = read_json(&entry_path)?;
    let manifest_id = entry
        .get("id")
        .and_then(Value::as_str)
        .ok_or_else(|| anyhow!("{} is missing id", entry_path.display()))?;
    let app_id = if args.preview {
        PREVIEW_APP_ID
    } else {
        manifest_id
    };
    let product = read_product_version(&resolve_version_file(args.version_file.as_deref()))?;
    let compiler_args = env::var("INNO_SETUP_ARGS")
        .ok()
        .map(|value| {
            value
                .split_whitespace()
                .map(str::to_string)
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();
    let size = stage_windows_installer(
        &args.out,
        &args.destination,
        app_id,
        &product.version,
        args.compiler.as_deref(),
        &compiler_args,
    )?;
    let destination = resolve_workspace_path(&args.destination);
    println!(
        "{}",
        serde_json::to_string_pretty(&json!({
            "ok": true,
            "destination": destination,
            "size": size,
        }))?
    );
    Ok(())
}

pub fn run(args: ReleaseArgs) -> Result<()> {
    match args.command {
        ReleaseCommand::Check => check_version(),
        ReleaseCommand::Sync => sync_version(),
        ReleaseCommand::Version(args) => run_version(args),
        ReleaseCommand::Metadata(args) => run_metadata(args),
        ReleaseCommand::Record(args) => run_record(args),
        ReleaseCommand::Candidate(args) => run_candidate(args),
        ReleaseCommand::VerifyRecord(args) => run_verify_record(args),
        ReleaseCommand::Notes(NotesArgs { file }) => {
            read_release_notes(&file)?;
            println!("Release notes are valid");
            Ok(())
        }
        ReleaseCommand::Desktop(args) => {
            let version_path = resolve_version_file(args.version_file.as_deref());
            let entry = root().join("apps/desktop");
            let record = create_desktop_release(
                &args.dir,
                &entry,
                &args.repository,
                &args.source_sha,
                &args.key,
                &args.notes,
                &version_path,
            )?;
            println!("{}", serde_json::to_string_pretty(&record)?);
            Ok(())
        }
        ReleaseCommand::Tv(args) => {
            create_tv_manifest(&args)?;
            println!("{}", serde_json::to_string_pretty(&json!({ "ok": true }))?);
            Ok(())
        }
        ReleaseCommand::Verify(args) => {
            let version_path = resolve_version_file(args.version_file.as_deref());
            verify_update_assets(
                args.desktop_dir.as_deref(),
                args.tv_dir.as_deref(),
                &args.repository,
                &args.source_sha,
                &args.notes,
                &version_path,
            )?;
            println!("{}", serde_json::to_string_pretty(&json!({ "ok": true }))?);
            Ok(())
        }
        ReleaseCommand::VerifyArchive(args) => run_verify_archive(args),
        ReleaseCommand::StageInstaller(args) => run_stage_installer(args),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use ring::signature::KeyPair;
    use serde_json::json;
    use tempfile::tempdir;

    fn version_fixture() -> (tempfile::TempDir, PathBuf) {
        let directory = tempdir().unwrap();
        let version = directory.path().join("product-version.json");
        write_text(
            &version,
            "{\n  \"version\": \"1.2.3\",\n  \"build\": 7\n}\n",
        )
        .unwrap();
        (directory, version)
    }

    fn tar_gz_bundle(
        directory: &Path,
        id: Option<&str>,
        executable: Option<(&str, u32)>,
    ) -> PathBuf {
        let bundle = directory.join("staging/红果");
        fs::create_dir_all(bundle.join("nsh")).unwrap();
        if let Some(id) = id {
            write_text(&bundle.join("nsh/app.json"), &format!(r#"{{"id":"{id}"}}"#)).unwrap();
        }
        if let Some((name, mode)) = executable {
            let path = bundle.join(name);
            fs::write(&path, "binary").unwrap();
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                fs::set_permissions(&path, fs::Permissions::from_mode(mode)).unwrap();
            }
            #[cfg(not(unix))]
            let _ = mode;
        }
        let archive = directory.join("红果.tar.gz");
        let file = fs::File::create(&archive).unwrap();
        let encoder = flate2::write::GzEncoder::new(file, flate2::Compression::default());
        let mut builder = tar::Builder::new(encoder);
        builder.append_dir_all("红果", &bundle).unwrap();
        builder.into_inner().unwrap().finish().unwrap();
        archive
    }

    fn tv_record(policy: &ReleasePolicy, version: &str, build: u64) -> ReleaseRecord {
        let name = tv_apk_name(version);
        ReleaseRecord {
            schema_version: 1,
            source_repository: "example/app".to_string(),
            source_sha: "0123456789abcdef0123456789abcdef01234567".to_string(),
            version: version.to_string(),
            build,
            channel: "stable".to_string(),
            artifacts: vec![ReleaseArtifact {
                target: "tv-android-arm64".to_string(),
                artifact: name.clone(),
                url: format!("https://github.com/example/app/releases/download/v{version}/{name}"),
                size: 4,
                sha256: "a".repeat(64),
                kind: Some("installer".to_string()),
                signing_identity: Some(format!("sha256:{}", policy.tv_signing_certificate_sha256)),
            }],
        }
    }

    #[test]
    fn product_version_is_semver_with_positive_safe_build() {
        let (_directory, version) = version_fixture();
        assert_eq!(
            read_product_version(&version).unwrap(),
            ProductVersion {
                version: "1.2.3".to_string(),
                build: 7
            }
        );
        write_text(&version, r#"{"version":"nope","build":1}"#).unwrap();
        assert!(read_product_version(&version).is_err());
        write_text(&version, r#"{"version":"1.2.3","build":0}"#).unwrap();
        assert!(read_product_version(&version).is_err());
    }

    #[test]
    fn release_artifact_names_match_workflow_convention() {
        let archives = desktop_archives("1.2.3");
        assert_eq!(
            archives
                .iter()
                .map(|archive| archive.name.as_str())
                .collect::<Vec<_>>(),
            vec![
                "hongguo-desktop-1.2.3-macos-aarch64.tar.gz",
                "hongguo-desktop-1.2.3-windows-x86_64.zip",
                "hongguo-desktop-1.2.3-linux-x86_64.tar.gz",
            ]
        );
        assert_eq!(
            windows_installer_name("1.2.3"),
            "hongguo-desktop-1.2.3-windows-x86_64-setup.exe"
        );
        assert_eq!(tv_apk_name("1.2.3"), "hongguo-tv-1.2.3-android-arm64.apk");
        for name in archives
            .iter()
            .map(|archive| archive.name.clone())
            .chain([windows_installer_name("1.2.3"), tv_apk_name("1.2.3")])
        {
            assert!(
                !name.contains(['{', '}']),
                "unexpected literal braces in {name}"
            );
        }
    }

    #[test]
    fn release_version_checks_and_syncs_manifests() {
        let (directory, version) = version_fixture();
        let harness = directory.path().join("harness.json");
        let desktop = directory.path().join("desktop.json");
        write_text(&harness, r#"{"version":"1.2.3","build":7}"#).unwrap();
        write_text(&desktop, r#"{"version":"9.9.9","build":8}"#).unwrap();
        assert!(check_version_with(&version, &[harness.clone(), desktop.clone()], None).is_err());
        sync_version_with(&version, std::slice::from_ref(&desktop), None).unwrap();
        assert!(check_version_with(&version, &[harness.clone(), desktop.clone()], None).is_ok());
    }

    #[test]
    fn release_record_is_deterministic_and_binds_downloaded_bytes() {
        let (directory, version) = version_fixture();
        let artifact = directory.path().join("candidate.apk");
        fs::write(&artifact, b"candidate\n").unwrap();
        let input = json!({
            "channel": "stable",
            "artifacts": [{
                "target": "tv-android-arm64",
                "path": artifact,
                "url": "https://github.com/example/app/releases/download/v1.2.3/candidate.apk",
                "kind": "installer",
                "signingIdentity": "sha256:release"
            }]
        });
        let record = create_release_record(
            &input,
            Some("example/app"),
            Some("0123456789abcdef0123456789abcdef01234567"),
            &version,
        )
        .unwrap();
        assert_eq!(record.schema_version, 1);
        assert_eq!(record.artifacts[0].artifact, "candidate.apk");
        assert_eq!(
            sha256_sums(&record),
            format!("{}  candidate.apk\n", record.artifacts[0].sha256)
        );
        let value = serde_json::to_value(&record).unwrap();
        assert!(
            verify_release_record(
                &value,
                Some(directory.path()),
                Some("example/app"),
                Some("0123456789abcdef0123456789abcdef01234567"),
                &version,
            )
            .is_ok()
        );
        fs::write(&artifact, b"tampered").unwrap();
        assert!(
            verify_release_record(
                &value,
                Some(directory.path()),
                Some("example/app"),
                Some("0123456789abcdef0123456789abcdef01234567"),
                &version,
            )
            .is_err()
        );
    }

    #[test]
    fn release_notes_enforce_size_and_generated_shape() {
        let directory = tempdir().unwrap();
        let file = directory.path().join("notes.md");
        write_text(&file, "## 本版更新\n\n### 安装与更新\n\n- 修复更新流程。\n").unwrap();
        assert!(read_release_notes(&file).is_ok());
        // A Latin-only entry means a raw commit subject leaked in place of authored Chinese.
        write_text(
            &file,
            "## 本版更新\n\n### 安装与更新\n\n- 修复更新流程。\n- restore published artifact names\n",
        )
        .unwrap();
        let error = read_release_notes(&file).unwrap_err().to_string();
        assert!(error.contains("Chinese"), "{error}");
        assert!(
            error.contains("restore published artifact names"),
            "{error}"
        );
        write_text(&file, "# altered\n").unwrap();
        assert!(read_release_notes(&file).is_err());
        write_text(
            &file,
            &format!("## 本版更新\n\n### 新功能\n\n- {}\n", "x".repeat(17 * 1024)),
        )
        .unwrap();
        assert!(read_release_notes(&file).is_err());
    }

    #[test]
    fn manifest_signature_uses_nsh_context_and_rejects_raw_signatures() {
        let secret = STANDARD.encode([1_u8; 32]);
        let key_pair = Ed25519KeyPair::from_seed_unchecked(&[1_u8; 32]).unwrap();
        let public = STANDARD.encode(key_pair.public_key().as_ref());
        let bytes = br#"{"id":"dev.hongguo.tv","version":"1.2.3"}"#;
        let signature = sign_manifest(bytes, &secret, &public).unwrap();
        let opened = open_manifest(bytes, &signature, &public).unwrap();
        assert_eq!(opened["version"], "1.2.3");
        let raw = key_pair.sign(bytes);
        assert!(open_manifest(bytes, &STANDARD.encode(raw.as_ref()), &public).is_err());
        assert!(open_manifest(&[], &signature, &public).is_err());
        assert!(open_manifest(bytes, "not-base64", &public).is_err());
    }

    #[test]
    fn zip_extraction_preserves_utf8_names_and_rejects_escape() {
        let directory = tempdir().unwrap();
        let archive = directory.path().join("sample.zip");
        {
            let file = fs::File::create(&archive).unwrap();
            let mut zip = zip::ZipWriter::new(file);
            zip.start_file("红果/红果.exe", zip::write::SimpleFileOptions::default())
                .unwrap();
            std::io::Write::write_all(&mut zip, b"binary").unwrap();
            zip.finish().unwrap();
        }
        let output = directory.path().join("out");
        fs::create_dir_all(&output).unwrap();
        extract_zip_file(&archive, &output).unwrap();
        assert!(output.join("红果/红果.exe").is_file());
    }

    #[test]
    fn desktop_archive_verification_accepts_and_rejects_staged_bundles() {
        let accepted = tempdir().unwrap();
        let archive = tar_gz_bundle(
            accepted.path(),
            Some("dev.hongguo.desktop"),
            Some(("App", 0o755)),
        );
        assert_eq!(
            verify_desktop_archive(&archive, "linux-x86_64", "dev.hongguo.desktop").unwrap(),
            "红果"
        );

        let missing = tempdir().unwrap();
        let archive = tar_gz_bundle(missing.path(), Some("dev.hongguo.desktop"), None);
        let error = verify_desktop_archive(&archive, "linux-x86_64", "dev.hongguo.desktop")
            .unwrap_err()
            .to_string();
        assert!(error.contains("has no executable"), "{error}");

        #[cfg(unix)]
        {
            let plain = tempdir().unwrap();
            let archive = tar_gz_bundle(
                plain.path(),
                Some("dev.hongguo.desktop"),
                Some(("App", 0o644)),
            );
            let error = verify_desktop_archive(&archive, "linux-x86_64", "dev.hongguo.desktop")
                .unwrap_err()
                .to_string();
            assert!(error.contains("has no executable"), "{error}");
        }

        let foreign = tempdir().unwrap();
        let archive = tar_gz_bundle(foreign.path(), Some("other.app"), Some(("App", 0o755)));
        let error = verify_desktop_archive(&archive, "linux-x86_64", "dev.hongguo.desktop")
            .unwrap_err()
            .to_string();
        assert!(error.contains("holds other.app"), "{error}");

        let anonymous = tempdir().unwrap();
        let archive = tar_gz_bundle(anonymous.path(), None, Some(("App", 0o755)));
        let error = verify_desktop_archive(&archive, "linux-x86_64", "dev.hongguo.desktop")
            .unwrap_err()
            .to_string();
        assert!(error.contains("no readable bundle"), "{error}");

        let accepted = tempdir().unwrap();
        let archive = tar_gz_bundle(
            accepted.path(),
            Some("dev.hongguo.desktop"),
            Some(("App", 0o755)),
        );
        let error = verify_desktop_archive(&archive, "android-arm64", "dev.hongguo.desktop")
            .unwrap_err()
            .to_string();
        assert!(error.contains("Unsupported desktop platform"), "{error}");
    }

    #[test]
    fn desktop_archive_verification_preserves_utf8_zip_names() {
        let directory = tempdir().unwrap();
        let archive = directory.path().join("红果.zip");
        {
            let file = fs::File::create(&archive).unwrap();
            let mut zip = zip::ZipWriter::new(file);
            let options = zip::write::SimpleFileOptions::default();
            zip.add_directory("红果/", options).unwrap();
            zip.start_file("红果/红果.exe", options).unwrap();
            std::io::Write::write_all(&mut zip, b"binary").unwrap();
            zip.start_file("红果/nsh/app.json", options).unwrap();
            std::io::Write::write_all(&mut zip, br#"{"id":"dev.hongguo.desktop"}"#).unwrap();
            zip.finish().unwrap();
        }
        assert_eq!(
            verify_desktop_archive(&archive, "windows-x86_64", "dev.hongguo.desktop").unwrap(),
            "红果"
        );
    }

    #[test]
    fn apk_identity_rejects_wrong_package_version_sdk_abi_and_signers() {
        let policy = release_policy().unwrap();
        let record = tv_record(&policy, "1.2.3", 7);
        let abi = policy.android_abis[0].clone();
        let badging = format!(
            "package: name='{}' versionCode='{}' versionName='{}' platformBuildVersionName='15'\nminSdkVersion:'{}'\nnative-code: '{}'\n",
            policy.tv_id, record.build, record.version, policy.android_min_sdk, abi
        );
        let certificates = format!(
            "Signer #1 certificate SHA-256 digest: {}\n",
            policy.tv_signing_certificate_sha256
        );
        verify_apk_identity(&badging, &certificates, &record, &policy).unwrap();

        let debuggable = format!("{badging}application-debuggable\n");
        let error = verify_apk_identity(&debuggable, &certificates, &record, &policy)
            .unwrap_err()
            .to_string();
        assert!(error.contains("must not be debuggable"), "{error}");

        for report in [
            badging.replace(&policy.tv_id, "other.app"),
            badging.replace(
                &format!("versionCode='{}'", record.build),
                &format!("versionCode='{}'", record.build + 1),
            ),
            badging.replace("versionName='1.2.3'", "versionName='1.2.4'"),
            badging.replace(
                &format!("minSdkVersion:'{}'", policy.android_min_sdk),
                &format!("minSdkVersion:'{}'", policy.android_min_sdk + 1),
            ),
            badging.replace(&format!("native-code: '{abi}'"), "native-code: 'mips'"),
            badging.replace(
                &format!("native-code: '{abi}'"),
                &format!("native-code: '{abi}' 'x86_64'"),
            ),
            format!("{badging}{badging}"),
            String::new(),
        ] {
            let error = verify_apk_identity(&report, &certificates, &record, &policy)
                .unwrap_err()
                .to_string();
            assert!(error.contains("APK"), "{error}");
        }

        for report in [
            String::new(),
            certificates.replace(&policy.tv_signing_certificate_sha256, &"b".repeat(64)),
            format!(
                "{certificates}Signer #2 certificate SHA-256 digest: {}\n",
                policy.tv_signing_certificate_sha256
            ),
        ] {
            let error = verify_apk_identity(&badging, &report, &record, &policy)
                .unwrap_err()
                .to_string();
            assert!(error.contains("signer"), "{error}");
        }
    }

    #[test]
    fn tv_manifest_binds_apk_bytes_identity_and_immutable_url() {
        let policy = release_policy().unwrap();
        let record = tv_record(&policy, "1.2.3", 7);
        let notes = "## 本版更新\n\n### 安装与更新\n\n- 修复更新流程。\n";
        let manifest = tv_manifest(&record, "example/app", &policy, notes).unwrap();
        assert_eq!(manifest.schema_version, 1);
        assert_eq!(manifest.channel, "stable");
        assert_eq!(manifest.id, policy.tv_id);
        assert_eq!(manifest.version, "1.2.3");
        assert_eq!(manifest.notes, notes);
        let android = &manifest.platforms.android;
        assert_eq!(android.version_code, 7);
        assert_eq!(android.package_name, policy.tv_id);
        assert_eq!(android.min_sdk, policy.android_min_sdk);
        assert_eq!(android.abis, policy.android_abis);
        assert_eq!(
            android.signing_certificate_sha256,
            policy.tv_signing_certificate_sha256
        );
        assert_eq!(
            android.url,
            format!(
                "https://github.com/example/app/releases/download/v1.2.3/{}",
                tv_apk_name("1.2.3")
            )
        );
        let json = serde_json::to_value(&manifest).unwrap();
        assert_eq!(json["platforms"]["android"]["versionCode"], 7);
        assert_eq!(json["platforms"]["android"]["packageName"], policy.tv_id);
        assert_eq!(
            json["platforms"]["android"]["signingCertificateSha256"],
            policy.tv_signing_certificate_sha256
        );

        let mut wrong_signer = record.clone();
        wrong_signer.artifacts[0].signing_identity = Some(format!("sha256:{}", "b".repeat(64)));
        let error = tv_manifest(&wrong_signer, "example/app", &policy, notes)
            .unwrap_err()
            .to_string();
        assert!(error.contains("signing certificate"), "{error}");

        let mut mutable_url = record.clone();
        mutable_url.artifacts[0].url =
            "https://github.com/example/app/releases/latest/download/tv.apk".to_string();
        assert!(tv_manifest(&mutable_url, "example/app", &policy, notes).is_err());

        let huge = tv_record(&policy, "1.2.3", 2_100_000_001);
        let error = tv_manifest(&huge, "example/app", &policy, notes)
            .unwrap_err()
            .to_string();
        assert!(error.contains("versionCode"), "{error}");
    }

    #[test]
    fn windows_installer_discovery_and_script_identity_are_strict() {
        let directory = tempdir().unwrap();
        let out = directory.path().join("out");
        fs::create_dir_all(&out).unwrap();
        write_text(
            &out.join("红果.iss"),
            "AppId=dev.hongguo.desktop\nAppVersion=1.2.3\nOutputBaseFilename=红果-setup\n",
        )
        .unwrap();
        write_text(&out.join("红果-setup.exe"), "installer\n").unwrap();
        let (setup, script) = find_windows_installer(&out).unwrap();
        verify_windows_installer(
            &setup,
            Some(&script),
            Some("dev.hongguo.desktop"),
            Some("1.2.3"),
        )
        .unwrap();
        assert!(
            verify_windows_installer(&setup, Some(&script), Some("other.app"), Some("1.2.3"))
                .is_err()
        );
    }

    #[test]
    fn windows_installer_paths_resolve_against_the_workspace() {
        let target = root().join("target");
        fs::create_dir_all(&target).unwrap();
        let directory = tempfile::tempdir_in(&target).unwrap();
        let out = directory.path().join("out");
        fs::create_dir_all(&out).unwrap();
        write_text(
            &out.join("红果.iss"),
            "AppId=dev.hongguo.desktop\nAppVersion=1.2.3\nOutputBaseFilename=红果-setup\n",
        )
        .unwrap();
        write_text(&out.join("红果-setup.exe"), "installer\n").unwrap();

        let relative_out = out.strip_prefix(root()).unwrap();
        let (setup, script) = find_windows_installer(relative_out).unwrap();
        assert!(setup.is_absolute());
        assert!(script.is_absolute());
        assert_eq!(setup, out.join("红果-setup.exe"));
        assert_eq!(script, out.join("红果.iss"));

        let destination = resolve_workspace_path(Path::new("target/stage-check/红果-setup.exe"));
        let fragment = root().join("tooling/inno/languages.iss");
        let args = windows_installer_compiler_args(&destination, &fragment, &script, &[]).unwrap();
        assert_eq!(script.parent(), Some(out.as_path()));
        assert_eq!(args.last().map(String::as_str), script.to_str());
        assert!(Path::new(args.last().unwrap()).is_absolute());
        let output = args.iter().find(|arg| arg.starts_with("/O")).unwrap();
        assert_eq!(Path::new(&output[2..]), destination.parent().unwrap());
        assert!(Path::new(&output[2..]).is_absolute());
    }

    #[test]
    fn package_plan_runs_check_build_and_package_for_the_selected_target() {
        let out = Path::new("/tmp/package-out");
        let plan = package_command_plan(Target::Desktop, "native", Some(out), false)
            .expect("desktop package plan");
        assert_eq!(plan.len(), 3);
        assert_eq!(plan[0], vec!["check"]);
        assert_eq!(plan[1], vec!["build"]);
        let package = &plan[2];
        assert_eq!(package.first().map(String::as_str), Some("package"));
        assert!(
            package
                .windows(2)
                .any(|pair| pair == ["--target", Target::Desktop.native_target()])
        );
        assert!(
            package
                .windows(2)
                .any(|pair| pair[0] == "--out" && pair[1] == out.display().to_string())
        );

        let tv = package_command_plan(Target::Tv, "t0", None, false).expect("tv package plan");
        assert_eq!(tv[1], vec!["build", "T0Probe.tsx"]);
        assert_eq!(tv[2][0], "package");
        assert!(tv[2].contains(&"T0Probe.tsx".to_string()));
        assert!(tv[2].windows(2).any(|pair| pair == ["--target", "android"]));
    }
}
