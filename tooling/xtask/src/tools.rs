use std::collections::BTreeMap;
use std::env;
use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};

use anyhow::{Context, Result, anyhow, bail};
use serde::Deserialize;
use sha2::{Digest, Sha256};
use tempfile::tempdir;

use crate::cli::{InstallToolsArgs, TargetArgs, ToolsArgs, ToolsCommand};
use crate::process::{
    executable, executable_name, find_on_path, output, prepare_runtime, root, run_cargo,
    rust_environment, tool_dir,
};

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolsManifest {
    pub schema_version: u32,
    pub tools: BTreeMap<String, ToolSpec>,
}

impl ToolsManifest {
    pub fn tool(&self, name: &str) -> Option<&ToolSpec> {
        self.tools.get(name)
    }
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolSpec {
    pub version: String,
    pub kind: String,
    #[serde(default)]
    pub package: Option<String>,
    pub source: String,
    #[serde(default)]
    pub platforms: Vec<String>,
    #[serde(default)]
    pub checksum: Option<String>,
    #[serde(default)]
    pub assets: BTreeMap<String, ToolAsset>,
    #[serde(default)]
    pub required_for: Vec<String>,
}

#[derive(Clone, Debug, Deserialize)]
pub struct ToolAsset {
    pub url: String,
    pub sha256: String,
    #[serde(default)]
    pub archive: Option<String>,
    #[serde(default)]
    pub binary: Option<String>,
}

pub fn tools_manifest(base: &Path) -> Result<ToolsManifest> {
    let path = base.join("tooling/tools.json");
    let text =
        fs::read_to_string(&path).with_context(|| format!("cannot read {}", path.display()))?;
    let manifest: ToolsManifest =
        serde_json::from_str(&text).with_context(|| format!("cannot parse {}", path.display()))?;
    if manifest.schema_version != 1 {
        bail!(
            "{}: unsupported tools schema {}",
            path.display(),
            manifest.schema_version
        );
    }
    for (name, spec) in &manifest.tools {
        if spec.version.trim().is_empty() {
            bail!("tooling/tools.json: {name} has no pinned version");
        }
        if spec.source.trim().is_empty() {
            bail!("tooling/tools.json: {name} has no installation source");
        }
        if let Some(checksum) = &spec.checksum
            && (checksum.len() != 64
                || !checksum
                    .chars()
                    .all(|character| character.is_ascii_hexdigit()))
        {
            bail!("tooling/tools.json: {name} has an invalid SHA256");
        }
        for (platform, asset) in &spec.assets {
            if asset.sha256.len() != 64
                || !asset
                    .sha256
                    .chars()
                    .all(|character| character.is_ascii_hexdigit())
            {
                bail!("tooling/tools.json: {name} asset for {platform} has an invalid SHA256");
            }
        }
    }
    Ok(manifest)
}

pub fn host_triple() -> Result<String> {
    let arch = match env::consts::ARCH {
        "x86_64" => "x86_64",
        "aarch64" => "aarch64",
        other => bail!("unsupported host architecture: {other}"),
    };
    let os = match env::consts::OS {
        "linux" => "unknown-linux-gnu",
        "macos" => "apple-darwin",
        "windows" => "pc-windows-msvc",
        other => bail!("unsupported host operating system: {other}"),
    };
    Ok(format!("{arch}-{os}"))
}

pub fn tool_supported(spec: &ToolSpec, triple: &str) -> bool {
    spec.platforms.is_empty()
        || spec
            .platforms
            .iter()
            .any(|platform| platform == "*" || platform == triple)
}

pub fn tool_binary(name: &str, spec: &ToolSpec) -> String {
    match spec.kind.as_str() {
        "cargo" => spec.package.clone().unwrap_or_else(|| name.to_string()),
        "inno" => "ISCC".to_string(),
        "chrome" => "chrome".to_string(),
        _ => name.to_string(),
    }
}

pub fn tool_asset<'a>(spec: &'a ToolSpec, triple: &str) -> Result<&'a ToolAsset> {
    spec.assets
        .get(triple)
        .with_context(|| format!("no pinned asset for host {triple}"))
}

fn looks_like_semver(token: &str) -> bool {
    let token = token.trim_matches(|character: char| {
        !(character.is_ascii_alphanumeric() || matches!(character, '.' | '-' | '+'))
    });
    let mut parts = token.split('.');
    let Some(major) = parts.next() else {
        return false;
    };
    let Some(minor) = parts.next() else {
        return false;
    };
    major.parse::<u64>().is_ok() && minor.parse::<u64>().is_ok()
}

pub fn version_from_output(output: &str) -> Option<String> {
    output
        .split(|character: char| character.is_whitespace() || matches!(character, ',' | ';'))
        .map(|token| {
            token
                .trim_start_matches('v')
                .trim_matches(|character: char| {
                    !(character.is_ascii_alphanumeric() || matches!(character, '.' | '-' | '+'))
                })
        })
        .find(|token| looks_like_semver(token))
        .map(str::to_string)
}

pub fn versions_match(actual: &str, expected: &str) -> bool {
    let normalize = |value: &str| {
        value
            .trim()
            .trim_start_matches('v')
            .trim_end_matches(".0")
            .to_string()
    };
    normalize(actual) == normalize(expected)
        || actual.starts_with(&format!("{expected}."))
        || actual == expected
}

pub fn probe_tool(name: &str, spec: &ToolSpec) -> Result<String> {
    let triple = host_triple()?;
    if !tool_supported(spec, &triple) {
        bail!("not supported on {triple}");
    }
    match spec.kind.as_str() {
        "rustup" => {
            let rustup = executable("rustup");
            let installed = output(rustup.to_string_lossy().as_ref(), &["toolchain", "list"])
                .unwrap_or_default();
            let prefix = format!("{}-", spec.version);
            if installed.lines().any(|line| {
                line.split_whitespace().next().is_some_and(|toolchain| {
                    toolchain == spec.version || toolchain.starts_with(&prefix)
                })
            }) {
                Ok(spec.version.clone())
            } else {
                bail!("toolchain {} is not installed", spec.version)
            }
        }
        "inno" => {
            let path = locate_tool(name, spec)?
                .ok_or_else(|| anyhow!("Inno Setup compiler ISCC.exe was not found"))?;
            let version = output(path.to_string_lossy().as_ref(), &["--version"])?;
            Ok(version.trim().to_string())
        }
        "chrome" => {
            let path = locate_tool(name, spec)?
                .ok_or_else(|| anyhow!("Chrome for Testing was not found"))?;
            let version = output(path.to_string_lossy().as_ref(), &["--version"])?;
            version_from_output(&version)
                .ok_or_else(|| anyhow!("cannot parse Chrome version from {version:?}"))
        }
        _ => {
            let binary = executable_name(&tool_binary(name, spec));
            let version = if let Some(subcommand) = name.strip_prefix("cargo-") {
                let cargo = find_on_path(&executable_name("cargo"))
                    .ok_or_else(|| anyhow!("cargo was not found on PATH"))?;
                output(cargo.to_string_lossy().as_ref(), &[subcommand, "--version"])?
            } else {
                let path = find_on_path(&binary).ok_or_else(|| {
                    anyhow!(
                        "{binary} was not found on PATH or in {}",
                        tool_dir().display()
                    )
                })?;
                output(path.to_string_lossy().as_ref(), &["--version"])?
            };
            version_from_output(&version)
                .ok_or_else(|| anyhow!("cannot parse {name} version from {version:?}"))
        }
    }
}

pub fn locate_tool(name: &str, spec: &ToolSpec) -> Result<Option<PathBuf>> {
    let triple = host_triple()?;
    if !tool_supported(spec, &triple) {
        return Ok(None);
    }
    if spec.kind == "inno" {
        for variable in ["ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA"] {
            let Some(base) = env::var_os(variable) else {
                continue;
            };
            for candidate in [
                PathBuf::from(&base)
                    .join(format!("Inno Setup {}", spec.version))
                    .join("ISCC.exe"),
                PathBuf::from(&base)
                    .join("Programs")
                    .join(format!("Inno Setup {}", spec.version))
                    .join("ISCC.exe"),
            ] {
                if candidate.is_file() {
                    return Ok(Some(candidate));
                }
            }
        }
        let installed = tool_dir()
            .join(format!("inno-setup-{}", spec.version))
            .join("ISCC.exe");
        if installed.is_file() {
            return Ok(Some(installed));
        }
        if let Some(path) = find_on_path("ISCC") {
            return Ok(Some(path));
        }
        return Ok(None);
    }
    if spec.kind == "chrome" {
        if let Some(path) = env::var_os("CFT_BROWSER").map(PathBuf::from)
            && path.is_file()
        {
            return Ok(Some(path));
        }
        let installed = tool_dir().join(format!("chrome-for-testing-{}", spec.version));
        let candidates = if cfg!(target_os = "macos") {
            vec![
                installed
                    .join("Google Chrome for Testing.app")
                    .join("Contents/MacOS/Google Chrome for Testing"),
                installed.join("Google Chrome for Testing"),
            ]
        } else if cfg!(target_os = "windows") {
            vec![installed.join("chrome.exe")]
        } else {
            vec![installed.join("chrome")]
        };
        if let Some(path) = candidates.into_iter().find(|candidate| candidate.is_file()) {
            return Ok(Some(path));
        }
    }
    let binary = executable_name(&tool_binary(name, spec));
    if let Some(path) = find_on_path(&binary) {
        return Ok(Some(path));
    }
    if spec.kind == "chrome" {
        let candidates = if cfg!(target_os = "macos") {
            vec![
                PathBuf::from(
                    "/Applications/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing",
                ),
                PathBuf::from("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"),
            ]
        } else if cfg!(target_os = "windows") {
            vec![
                PathBuf::from(r"C:\Program Files\Google\Chrome\Application\chrome.exe"),
                PathBuf::from(r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe"),
            ]
        } else {
            vec![
                PathBuf::from("/usr/bin/google-chrome"),
                PathBuf::from("/usr/bin/chromium"),
                PathBuf::from("/usr/bin/chromium-browser"),
            ]
        };
        return Ok(candidates.into_iter().find(|candidate| candidate.is_file()));
    }
    Ok(None)
}

pub fn sha256_file(path: &Path) -> Result<String> {
    let mut file =
        fs::File::open(path).with_context(|| format!("cannot open {}", path.display()))?;
    let mut hasher = Sha256::new();
    let mut buffer = [0_u8; 64 * 1024];
    loop {
        let read = file.read(&mut buffer)?;
        if read == 0 {
            break;
        }
        hasher.update(&buffer[..read]);
    }
    Ok(hasher
        .finalize()
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect())
}

pub fn verify_sha256(path: &Path, expected: &str) -> Result<()> {
    let actual = sha256_file(path)?;
    if !actual.eq_ignore_ascii_case(expected) {
        bail!(
            "SHA256 mismatch for {}: expected {expected}, found {actual}",
            path.display()
        );
    }
    Ok(())
}

fn download(url: &str, destination: &Path) -> Result<()> {
    let _ = rustls::crypto::ring::default_provider().install_default();
    let client = reqwest::blocking::Client::builder()
        .user_agent(format!("hongguo-xtask/{}", env!("CARGO_PKG_VERSION")))
        .redirect(reqwest::redirect::Policy::limited(10))
        .build()?;
    let mut response = client
        .get(url)
        .send()
        .with_context(|| format!("cannot download {url}"))?
        .error_for_status()
        .with_context(|| format!("download failed for {url}"))?;
    let mut file = fs::File::create(destination)
        .with_context(|| format!("cannot create {}", destination.display()))?;
    response
        .copy_to(&mut file)
        .with_context(|| format!("cannot write {}", destination.display()))?;
    file.flush()?;
    Ok(())
}

fn extract_archive(archive: &Path, destination: &Path, format: &str) -> Result<()> {
    fs::create_dir_all(destination)?;
    match format {
        "zip" => {
            let file = fs::File::open(archive)?;
            let mut zip = zip::ZipArchive::new(file)?;
            for index in 0..zip.len() {
                let mut entry = zip.by_index(index)?;
                let name = entry
                    .name()
                    .unwrap_or(std::borrow::Cow::Borrowed("<invalid UTF-8>"));
                if entry.encrypted() {
                    bail!("encrypted archive entry: {name}");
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
                std::io::copy(&mut entry, &mut output)?;
                #[cfg(unix)]
                if let Some(mode) = entry.unix_mode() {
                    use std::os::unix::fs::PermissionsExt;
                    fs::set_permissions(&target, fs::Permissions::from_mode(mode))?;
                }
            }
        }
        "tar.gz" | "tgz" => {
            let file = fs::File::open(archive)?;
            let decoder = flate2::read::GzDecoder::new(file);
            let mut archive = tar::Archive::new(decoder);
            archive.unpack(destination)?;
        }
        other => bail!("unsupported archive format {other}"),
    }
    Ok(())
}

fn find_binary(root: &Path, filename: &str) -> Option<PathBuf> {
    walkdir::WalkDir::new(root)
        .follow_links(false)
        .into_iter()
        .filter_map(Result::ok)
        .find(|entry| entry.file_type().is_file() && entry.file_name() == filename)
        .map(|entry| entry.into_path())
}

fn copy_executable(source: &Path, destination: &Path) -> Result<()> {
    if let Some(parent) = destination.parent() {
        fs::create_dir_all(parent)?;
    }
    fs::copy(source, destination)
        .with_context(|| format!("cannot install {}", destination.display()))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(destination, fs::Permissions::from_mode(0o755))?;
    }
    Ok(())
}

fn chrome_download_url(version: &str, triple: &str) -> Result<String> {
    let (platform, folder) = match triple {
        "x86_64-unknown-linux-gnu" => ("linux64", "chrome-linux64"),
        "aarch64-apple-darwin" => ("mac-arm64", "chrome-mac-arm64"),
        "x86_64-apple-darwin" => ("mac-x64", "chrome-mac-x64"),
        "x86_64-pc-windows-msvc" => ("win64", "chrome-win64"),
        other => bail!("Chrome for Testing is unsupported on {other}"),
    };
    Ok(format!(
        "https://storage.googleapis.com/chrome-for-testing-public/{version}/{platform}/{folder}.zip"
    ))
}

fn install_chrome(name: &str, spec: &ToolSpec) -> Result<()> {
    let triple = host_triple()?;
    if let Some(asset) = spec.assets.get(&triple) {
        let scratch = tempdir()?;
        let archive = scratch.path().join("chrome.zip");
        download(&asset.url, &archive)?;
        verify_sha256(&archive, &asset.sha256)?;
        let unpacked = scratch.path().join("unpacked");
        extract_archive(&archive, &unpacked, "zip")?;
        let executable = match triple.as_str() {
            "x86_64-unknown-linux-gnu" => "chrome",
            "x86_64-pc-windows-msvc" => "chrome.exe",
            _ => "Google Chrome for Testing",
        };
        let binary = find_binary(&unpacked, executable)
            .ok_or_else(|| anyhow!("Chrome archive did not contain {executable}"))?;
        let install_dir = tool_dir().join(format!("chrome-for-testing-{}", spec.version));
        let source_root = chrome_source_root(&binary, &unpacked);
        copy_dir_recursive(&source_root, &install_dir)?;
        let relative = binary.strip_prefix(&source_root).unwrap_or(&binary);
        let installed = install_dir.join(relative);
        println!(
            "installed {name} {} at {}",
            spec.version,
            installed.display()
        );
        return Ok(());
    }
    let url = chrome_download_url(&spec.version, &triple)?;
    let scratch = tempdir()?;
    let archive = scratch.path().join("chrome.zip");
    download(&url, &archive)?;
    let unpacked = scratch.path().join("unpacked");
    extract_archive(&archive, &unpacked, "zip")?;
    let executable = if triple == "x86_64-pc-windows-msvc" {
        "chrome.exe"
    } else {
        "chrome"
    };
    let binary = find_binary(&unpacked, executable)
        .or_else(|| find_binary(&unpacked, "Google Chrome for Testing"))
        .ok_or_else(|| anyhow!("Chrome archive did not contain a browser executable"))?;
    let install_dir = tool_dir().join(format!("chrome-for-testing-{}", spec.version));
    let source_root = chrome_source_root(&binary, &unpacked);
    copy_dir_recursive(&source_root, &install_dir)?;
    let installed = install_dir.join(binary.strip_prefix(&source_root).unwrap_or(&binary));
    println!(
        "installed {name} {} at {}",
        spec.version,
        installed.display()
    );
    Ok(())
}

fn chrome_source_root(binary: &Path, unpacked: &Path) -> PathBuf {
    for ancestor in binary.ancestors() {
        if ancestor.extension().and_then(|value| value.to_str()) == Some("app") {
            return ancestor.to_path_buf();
        }
        if ancestor == unpacked {
            break;
        }
    }
    binary.parent().unwrap_or(unpacked).to_path_buf()
}

fn copy_dir_recursive(source: &Path, destination: &Path) -> Result<()> {
    fs::create_dir_all(destination)?;
    for entry in fs::read_dir(source)? {
        let entry = entry?;
        let target = destination.join(entry.file_name());
        if entry.file_type()?.is_dir() {
            copy_dir_recursive(&entry.path(), &target)?;
        } else {
            fs::copy(entry.path(), &target)?;
        }
    }
    Ok(())
}

fn install_inno(name: &str, spec: &ToolSpec) -> Result<()> {
    if !cfg!(windows) {
        bail!("{name} {} is only installable on Windows", spec.version);
    }
    let triple = host_triple()?;
    let asset = tool_asset(spec, &triple)?;
    let scratch = tempdir()?;
    let installer = scratch.path().join("innosetup.exe");
    download(&asset.url, &installer)?;
    verify_sha256(&installer, &asset.sha256)?;
    let destination = tool_dir().join(format!("inno-setup-{}", spec.version));
    fs::create_dir_all(&destination)?;
    let output = crate::process::capture(
        &installer,
        &[
            "/CURRENTUSER",
            "/VERYSILENT",
            "/SUPPRESSMSGBOXES",
            "/NORESTART",
            "/SP-",
            &format!("/DIR={}", destination.display()),
        ],
        root(),
        &[],
    )?;
    if !output.status.success() {
        bail!("Inno Setup installer exited with {}", output.status);
    }
    let iscc = destination.join("ISCC.exe");
    let chinese = destination.join("Languages").join("ChineseSimplified.isl");
    if !iscc.is_file() || !chinese.is_file() {
        bail!(
            "{name} {} installation is missing ISCC.exe or Languages\\ChineseSimplified.isl",
            spec.version
        );
    }
    println!("installed {name} {} at {}", spec.version, iscc.display());
    Ok(())
}

fn install_tool(name: &str, spec: &ToolSpec, dry_run: bool) -> Result<()> {
    let triple = host_triple()?;
    if !tool_supported(spec, &triple) {
        println!("skip {name}: unsupported on {triple}");
        return Ok(());
    }
    if let Ok(actual) = probe_tool(name, spec)
        && versions_match(&actual, &spec.version)
    {
        println!("ok {name} {actual}");
        return Ok(());
    }
    let action = match spec.kind.as_str() {
        "cargo" => format!(
            "cargo install --locked --version {} --force {}",
            spec.version,
            spec.package.as_deref().unwrap_or(name)
        ),
        "rustup" => format!(
            "rustup toolchain install {} --profile minimal",
            spec.version
        ),
        "archive" => format!(
            "download {} and install {}",
            tool_asset(spec, &triple)?.url,
            tool_binary(name, spec)
        ),
        "chrome" => format!("download Chrome for Testing {}", spec.version),
        "inno" => format!("download and install Inno Setup {}", spec.version),
        other => bail!("{name}: unsupported tool kind {other}"),
    };
    if dry_run {
        println!("would install {name} {}: {action}", spec.version);
        return Ok(());
    }
    println!("installing {name} {}: {action}", spec.version);
    match spec.kind.as_str() {
        "cargo" => {
            let package = spec.package.as_deref().unwrap_or(name);
            run_cargo(&[
                "install",
                "--locked",
                "--force",
                "--version",
                &spec.version,
                package,
            ])
        }
        "rustup" => {
            let rustup = executable("rustup");
            let environment = rust_environment()?;
            crate::process::run_in(
                rustup,
                &[
                    "toolchain",
                    "install",
                    &spec.version,
                    "--profile",
                    "minimal",
                ],
                root(),
                &environment,
            )
        }
        "archive" => {
            let asset = tool_asset(spec, &triple)?;
            let scratch = tempdir()?;
            let format = asset.archive.as_deref().unwrap_or_else(|| {
                if asset.url.ends_with(".zip") {
                    "zip"
                } else {
                    "tar.gz"
                }
            });
            let filename = asset.url.rsplit('/').next().unwrap_or("tool-archive");
            let downloaded = scratch.path().join(filename);
            download(&asset.url, &downloaded)?;
            verify_sha256(&downloaded, &asset.sha256)?;
            let unpacked = scratch.path().join("unpacked");
            extract_archive(&downloaded, &unpacked, format)?;
            let archive_name = asset
                .binary
                .clone()
                .unwrap_or_else(|| executable_name(&tool_binary(name, spec)));
            let binary = find_binary(&unpacked, &archive_name)
                .or_else(|| find_binary(&unpacked, &executable_name(&tool_binary(name, spec))))
                .ok_or_else(|| anyhow!("{name} archive did not contain {archive_name}"))?;
            copy_executable(
                &binary,
                &tool_dir().join(executable_name(&tool_binary(name, spec))),
            )?;
            Ok(())
        }
        "chrome" => install_chrome(name, spec),
        "inno" => install_inno(name, spec),
        _ => unreachable!(),
    }
}

pub fn run(args: ToolsArgs) -> Result<()> {
    match args.command {
        ToolsCommand::Install(args) => install(args),
        ToolsCommand::Version { tool } => {
            let manifest = tools_manifest(root())?;
            let spec = manifest
                .tool(&tool)
                .ok_or_else(|| anyhow!("unknown tool: {tool}"))?;
            println!("{}", spec.version);
            Ok(())
        }
        ToolsCommand::Path { tool } => {
            let manifest = tools_manifest(root())?;
            let spec = manifest
                .tool(&tool)
                .ok_or_else(|| anyhow!("unknown tool: {tool}"))?;
            let path =
                locate_tool(&tool, spec)?.ok_or_else(|| anyhow!("{tool} is not installed"))?;
            println!("{}", path.display());
            Ok(())
        }
    }
}

fn install(args: InstallToolsArgs) -> Result<()> {
    let manifest = tools_manifest(root())?;
    let selected = if let Some(name) = &args.tool {
        let spec = manifest
            .tool(name)
            .ok_or_else(|| anyhow!("unknown tool: {name}"))?;
        vec![(name.clone(), spec.clone())]
    } else {
        manifest
            .tools
            .iter()
            .filter(|(name, spec)| {
                let triple = host_triple().unwrap_or_default();
                let core = spec.required_for.iter().any(|scope| scope == "core");
                let release = name.as_str() == "git-cliff"
                    && spec.required_for.iter().any(|scope| scope == "release");
                tool_supported(spec, &triple)
                    && !matches!(spec.kind.as_str(), "chrome" | "inno")
                    && (core || release)
            })
            .map(|(name, spec)| (name.clone(), spec.clone()))
            .collect()
    };
    let mut failures = Vec::new();
    for (name, spec) in selected {
        if let Err(error) = install_tool(&name, &spec, args.dry_run) {
            failures.push(format!("{name}: {error:#}"));
        }
    }
    if !failures.is_empty() {
        bail!("tool installation failed:\n{}", failures.join("\n"));
    }
    Ok(())
}

pub fn setup(args: TargetArgs) -> Result<()> {
    let doctor = crate::cli::DoctorArgs {
        target: args.target,
        all: false,
        json: false,
    };
    crate::doctor::run(doctor)?;
    for target in args.selected() {
        prepare_runtime(target)?;
        crate::process::nsh(&["check"], Some(target))?;
    }
    println!(
        "Workspace ready. Run `cargo xtask tools install` for pinned quality tools and `cargo xtask hooks install` for Git hooks."
    );
    Ok(())
}

pub fn prepare(args: TargetArgs) -> Result<()> {
    for target in args.selected() {
        prepare_runtime(target)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn manifest_has_complete_checksums() {
        let manifest = tools_manifest(root()).unwrap();
        for required in [
            "cargo-deny",
            "cargo-llvm-cov",
            "cargo-fuzz",
            "fuzz-nightly",
            "dprint",
            "git-cliff",
            "gitleaks",
            "syft",
            "chrome-for-testing",
            "inno-setup",
        ] {
            assert!(manifest.tool(required).is_some(), "missing {required}");
        }
    }

    #[test]
    fn parses_versions_from_real_cli_shapes() {
        assert_eq!(
            version_from_output("cargo-deny 0.20.2\n"),
            Some("0.20.2".into())
        );
        assert_eq!(
            version_from_output("git-cliff 2.14.2\n"),
            Some("2.14.2".into())
        );
        assert_eq!(
            version_from_output("Version: 1.93.0\n"),
            Some("1.93.0".into())
        );
        assert_eq!(version_from_output("no version"), None);
    }

    #[test]
    fn compares_pinned_versions_without_accepting_other_majors() {
        assert!(versions_match("0.9.151", "0.9.151"));
        assert!(versions_match("1.93.0", "1.93"));
        assert!(!versions_match("1.94.0", "1.93.0"));
        assert!(!versions_match("6.0.0", "7.1.1"));
    }

    #[test]
    fn sha256_matches_known_vector() {
        let dir = tempdir().unwrap();
        let file = dir.path().join("vector");
        fs::write(&file, b"abc").unwrap();
        assert_eq!(
            sha256_file(&file).unwrap(),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
    }
}
