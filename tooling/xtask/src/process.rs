#![allow(clippy::disallowed_methods)]

use std::collections::BTreeMap;
use std::env;
use std::ffi::OsStr;
use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Output, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Once, OnceLock};
use std::thread;
use std::time::{Duration, Instant};

use anyhow::{Context, Result, anyhow, bail};
use serde_json::{Value, json};

use crate::cli::Target;

static ROOT: OnceLock<PathBuf> = OnceLock::new();
static CRYPTO_PROVIDER: Once = Once::new();

pub fn init_crypto_provider() {
    CRYPTO_PROVIDER.call_once(|| {
        let _ = rustls::crypto::ring::default_provider().install_default();
    });
}

pub fn root() -> &'static Path {
    ROOT.get_or_init(|| {
        let manifest = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
        manifest
            .parent()
            .and_then(Path::parent)
            .expect("xtask lives under tooling/xtask")
            .to_path_buf()
    })
}

// A parallel test thread can fork while another test writes an executable script; the forked
// child keeps the write descriptor briefly open and the following exec fails with ETXTBSY.
fn retry_text_file_busy<T>(mut action: impl FnMut() -> std::io::Result<T>) -> std::io::Result<T> {
    let mut attempts = 0;
    loop {
        match action() {
            Err(error) if is_text_file_busy(&error) && attempts < 40 => {
                attempts += 1;
                thread::sleep(Duration::from_millis(5));
            }
            other => return other,
        }
    }
}

fn is_text_file_busy(error: &std::io::Error) -> bool {
    #[cfg(unix)]
    {
        error.raw_os_error() == Some(26)
    }
    #[cfg(not(unix))]
    {
        let _ = error;
        false
    }
}

pub fn read_text(path: &Path) -> Result<String> {
    fs::read_to_string(path).with_context(|| format!("cannot read {}", path.display()))
}

pub fn read_json(path: &Path) -> Result<Value> {
    serde_json::from_str(&read_text(path)?)
        .with_context(|| format!("cannot parse JSON {}", path.display()))
}

pub fn write_text(path: &Path, text: &str) -> Result<()> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .with_context(|| format!("cannot create {}", parent.display()))?;
    }
    fs::write(path, text).with_context(|| format!("cannot write {}", path.display()))
}

pub fn write_json(path: &Path, value: &Value) -> Result<()> {
    let mut text = serde_json::to_string_pretty(value)?;
    text.push('\n');
    write_text(path, &text)
}

pub fn nsh_version() -> Result<String> {
    Ok(read_text(&root().join(".nsh-version"))?.trim().to_string())
}

pub fn rust_version() -> Result<String> {
    let text = read_text(&root().join("rust-toolchain.toml"))?;
    let parsed: toml::Value = toml::from_str(&text)?;
    parsed
        .get("toolchain")
        .and_then(|value| value.get("channel"))
        .and_then(toml::Value::as_str)
        .map(str::to_string)
        .ok_or_else(|| anyhow!("rust-toolchain.toml is missing toolchain.channel"))
}

fn env_value(name: &str) -> Option<String> {
    env::vars_os().find_map(|(key, value)| {
        if key.to_string_lossy().eq_ignore_ascii_case(name) {
            Some(value.to_string_lossy().into_owned())
        } else {
            None
        }
    })
}

pub fn env_get<'a>(environment: &'a [(String, String)], name: &str) -> Option<&'a str> {
    environment
        .iter()
        .find(|(key, _)| key.eq_ignore_ascii_case(name))
        .map(|(_, value)| value.as_str())
}

pub fn env_set(environment: &mut Vec<(String, String)>, name: &str, value: impl Into<String>) {
    environment.retain(|(key, _)| !key.eq_ignore_ascii_case(name));
    environment.push((name.to_string(), value.into()));
}

fn path_separator() -> char {
    if cfg!(windows) { ';' } else { ':' }
}

pub fn home_dir() -> Option<PathBuf> {
    env_value("HOME")
        .or_else(|| env_value("USERPROFILE"))
        .map(PathBuf::from)
}

pub fn tool_dir() -> PathBuf {
    env_value("XTASK_TOOL_DIR")
        .map(PathBuf::from)
        .or_else(|| home_dir().map(|home| home.join(".local/bin")))
        .unwrap_or_else(|| PathBuf::from(".local/bin"))
}

pub fn executable_name(name: &str) -> String {
    if cfg!(windows) && !name.ends_with(".exe") {
        format!("{name}.exe")
    } else {
        name.to_string()
    }
}

fn is_executable(path: &Path) -> bool {
    path.is_file()
}

pub fn find_on_path(name: &str) -> Option<PathBuf> {
    if name == "nsh"
        && let Some(value) = env_value("NSH_BIN")
    {
        let path = PathBuf::from(value);
        if path.components().count() > 1 || path.is_absolute() {
            return is_executable(&path).then_some(path);
        }
        let path_env = env_value("PATH").unwrap_or_default();
        if let Some(found) = env::split_paths(OsStr::new(&path_env))
            .map(|directory| directory.join(path.as_os_str()))
            .find(|candidate| is_executable(candidate))
        {
            return Some(found);
        }
    }
    let filename = executable_name(name);
    if name == "nsh"
        && let Some(home) = home_dir()
    {
        for candidate in [
            home.join(".local/bin").join(&filename),
            home.join(".nsh/bin").join(&filename),
        ] {
            if is_executable(&candidate) {
                return Some(candidate);
            }
        }
    }
    let tool = tool_dir().join(&filename);
    if is_executable(&tool) {
        return Some(tool);
    }
    if let Some(home) = home_dir() {
        let cargo = home.join(".cargo/bin").join(&filename);
        if is_executable(&cargo) {
            return Some(cargo);
        }
    }
    let path = env_value("PATH")?;
    env::split_paths(OsStr::new(&path))
        .map(|directory| directory.join(&filename))
        .find(|candidate| is_executable(candidate))
}

pub fn executable(name: &str) -> PathBuf {
    find_on_path(name).unwrap_or_else(|| PathBuf::from(executable_name(name)))
}

pub fn nsh_distribution() -> Result<PathBuf> {
    let command = executable("nsh");
    let selected = if command.is_absolute() || command.components().count() > 1 {
        let candidate = if command.is_absolute() {
            command
        } else {
            root().join(command)
        };
        if candidate.exists() {
            candidate
        } else {
            bail!("NSH executable not found: {}", candidate.display());
        }
    } else {
        let path = env_value("PATH")
            .or_else(|| env_value("Path"))
            .unwrap_or_default();
        env::split_paths(OsStr::new(&path))
            .map(|directory| directory.join(&command))
            .find(|candidate| candidate.exists())
            .ok_or_else(|| anyhow!("NSH executable not found: {}", command.display()))?
    };
    let real = fs::canonicalize(&selected)
        .with_context(|| format!("cannot resolve {}", selected.display()))?;
    let bin = real
        .parent()
        .ok_or_else(|| anyhow!("NSH path has no parent: {}", real.display()))?;
    let distribution = bin
        .parent()
        .ok_or_else(|| anyhow!("NSH path has no distribution directory: {}", real.display()))?;
    if bin.file_name().and_then(OsStr::to_str) != Some("bin")
        || !distribution.join("runtime").exists()
    {
        bail!(
            "NSH is not an installed distribution: {}",
            selected.display()
        );
    }
    Ok(distribution.to_path_buf())
}

fn wasm_candidates(env: &[(String, String)]) -> Vec<(PathBuf, PathBuf)> {
    let value = |name: &str| {
        env.iter()
            .find(|(key, _)| key.eq_ignore_ascii_case(name))
            .map(|(_, value)| value.clone())
    };
    let sdk = value("ANDROID_HOME")
        .or_else(|| value("ANDROID_SDK_ROOT"))
        .map(PathBuf::from)
        .or_else(|| {
            home_dir().map(|home| {
                if cfg!(target_os = "macos") {
                    home.join("Library/Android/sdk")
                } else {
                    home.join("Android/Sdk")
                }
            })
        });
    let host = match env::consts::OS {
        "macos" => Some("darwin-x86_64"),
        "linux" => Some("linux-x86_64"),
        "windows" => Some("windows-x86_64"),
        _ => None,
    };
    let suffix = if cfg!(windows) { ".exe" } else { "" };
    let ndk = read_json(&root().join("tooling/tv-toolchain.json"))
        .ok()
        .and_then(|value| {
            value
                .pointer("/android/ndk")
                .and_then(Value::as_str)
                .map(str::to_string)
        })
        .unwrap_or_else(|| "27.2.12479018".to_string());
    let mut candidates = vec![(
        PathBuf::from(format!("clang{suffix}")),
        PathBuf::from(format!("llvm-ar{suffix}")),
    )];
    let mut directories = vec![
        PathBuf::from("/opt/homebrew/opt/llvm/bin"),
        PathBuf::from("/usr/local/opt/llvm/bin"),
    ];
    if let (Some(sdk), Some(host)) = (sdk, host) {
        directories.push(
            sdk.join("ndk")
                .join(ndk)
                .join("toolchains/llvm/prebuilt")
                .join(host)
                .join("bin"),
        );
    }
    for directory in directories {
        candidates.push((
            directory.join(format!("clang{suffix}")),
            directory.join(format!("llvm-ar{suffix}")),
        ));
    }
    candidates
}

pub fn find_wasm_environment(
    env: &[(String, String)],
    candidates: Option<Vec<(PathBuf, PathBuf)>>,
) -> Option<Vec<(String, String)>> {
    let get = |name: &str| {
        env.iter()
            .find(|(key, _)| key.eq_ignore_ascii_case(name))
            .map(|(_, value)| value.clone())
    };
    let mut cc = get("CC_wasm32-unknown-unknown").or_else(|| get("CC_wasm32_unknown_unknown"));
    let mut ar = get("AR_wasm32-unknown-unknown").or_else(|| get("AR_wasm32_unknown_unknown"));
    if cc.is_some() && ar.is_some() {
        return Some(env.to_vec());
    }
    let candidates = candidates.unwrap_or_else(|| wasm_candidates(env));
    for (compiler, archiver) in candidates {
        if cc.is_none() {
            let probe = Command::new(&compiler)
                .arg("--print-targets")
                .env_clear()
                .envs(env.iter().map(|(key, value)| (key, value)))
                .output();
            if !probe.is_ok_and(|output| {
                output.status.success()
                    && String::from_utf8_lossy(&output.stdout).contains("wasm32")
            }) {
                continue;
            }
        }
        if ar.is_none() {
            let probe = Command::new(&archiver).arg("--version").output();
            if !probe.is_ok_and(|output| output.status.success()) {
                continue;
            }
        }
        let mut selected = env.to_vec();
        if cc.is_none() {
            cc = Some(compiler.to_string_lossy().into_owned());
            selected.retain(|(key, _)| !key.eq_ignore_ascii_case("CC_wasm32_unknown_unknown"));
            selected.push(("CC_wasm32_unknown_unknown".to_string(), cc.clone().unwrap()));
        }
        if ar.is_none() {
            ar = Some(archiver.to_string_lossy().into_owned());
            selected.retain(|(key, _)| !key.eq_ignore_ascii_case("AR_wasm32_unknown_unknown"));
            selected.push(("AR_wasm32_unknown_unknown".to_string(), ar.clone().unwrap()));
        }
        return Some(selected);
    }
    None
}

pub fn wasm_environment(env: &[(String, String)]) -> Result<Vec<(String, String)>> {
    wasm_environment_with(env, None)
}

fn wasm_environment_with(
    env: &[(String, String)],
    candidates: Option<Vec<(PathBuf, PathBuf)>>,
) -> Result<Vec<(String, String)>> {
    find_wasm_environment(env, candidates).ok_or_else(|| {
        anyhow!(
            "NSH Web requires clang with the wasm32 backend and llvm-ar. Install LLVM (macOS: brew install llvm), or set CC_wasm32_unknown_unknown and AR_wasm32_unknown_unknown. Apple clang does not support this target."
        )
    })
}

pub fn rust_environment() -> Result<Vec<(String, String)>> {
    let mut environment = env::vars().collect::<Vec<_>>();
    let cargo = find_on_path("cargo").unwrap_or_else(|| PathBuf::from(executable_name("cargo")));
    let cargo = if cargo.components().count() == 1 {
        find_on_path("rustup")
            .and_then(|rustup| output_path(&rustup, &["which", "cargo"]).ok())
            .map(PathBuf::from)
            .unwrap_or(cargo)
    } else {
        cargo
    };
    let bin = cargo
        .parent()
        .filter(|parent| !parent.as_os_str().is_empty())
        .map(Path::to_path_buf);
    if let Some(bin) = bin {
        let current = environment
            .iter()
            .find(|(key, _)| key.eq_ignore_ascii_case("PATH"))
            .map(|(_, value)| value.clone())
            .unwrap_or_default();
        let mut entries = vec![bin.clone()];
        entries.extend(env::split_paths(OsStr::new(&current)).filter(|entry| entry != &bin));
        let joined = entries
            .iter()
            .map(|entry| entry.to_string_lossy().into_owned())
            .collect::<Vec<_>>()
            .join(&path_separator().to_string());
        environment.retain(|(key, _)| !key.eq_ignore_ascii_case("PATH"));
        let key = if cfg!(windows) { "Path" } else { "PATH" }.to_string();
        environment.push((key, joined));
    }
    Ok(find_wasm_environment(&environment, None).unwrap_or(environment))
}

pub fn output_path(command: &Path, args: &[&str]) -> Result<String> {
    output_path_in(command, args, root(), &[])
}

pub fn output_path_in(
    command: &Path,
    args: &[&str],
    cwd: &Path,
    environment: &[(String, String)],
) -> Result<String> {
    let mut process = Command::new(command);
    process.args(args).current_dir(cwd);
    for (key, value) in environment {
        process.env(key, value);
    }
    let output = retry_text_file_busy(|| process.output())
        .with_context(|| format!("cannot start {}", command.display()))?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        bail!(
            "{} {} failed ({}): {}",
            command.display(),
            args.join(" "),
            output.status,
            stderr.trim()
        );
    }
    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if stdout.is_empty() {
        Ok(String::from_utf8_lossy(&output.stderr).trim().to_string())
    } else {
        Ok(stdout)
    }
}

pub fn output(command: &str, args: &[&str]) -> Result<String> {
    output_path(&executable(command), args)
}

pub fn run_in(
    command: impl AsRef<OsStr>,
    args: &[impl AsRef<OsStr>],
    cwd: &Path,
    environment: &[(String, String)],
) -> Result<()> {
    let command = command.as_ref();
    let mut process = Command::new(command);
    process
        .args(args)
        .current_dir(cwd)
        .stdin(Stdio::inherit())
        .stdout(Stdio::inherit())
        .stderr(Stdio::inherit());
    for (key, value) in environment {
        process.env(key, value);
    }
    let status = retry_text_file_busy(|| process.status())
        .with_context(|| format!("cannot start {}", Path::new(command).display()))?;
    if !status.success() {
        bail!("{} exited with {status}", Path::new(command).display());
    }
    Ok(())
}

pub fn run(command: &str, args: &[&str]) -> Result<()> {
    run_in(executable(command), args, root(), &[])
}

pub fn run_cargo(args: &[&str]) -> Result<()> {
    let environment = rust_environment()?;
    run_in(executable("cargo"), args, root(), &environment)
}

pub struct SpawnOptions {
    pub stdin: Stdio,
    pub stdout: Stdio,
    pub stderr: Stdio,
    #[cfg_attr(not(unix), allow(dead_code))]
    pub process_group: bool,
}

impl SpawnOptions {
    pub fn new(stdin: Stdio, stdout: Stdio, stderr: Stdio, process_group: bool) -> Self {
        Self {
            stdin,
            stdout,
            stderr,
            process_group,
        }
    }

    pub fn inherit(process_group: bool) -> Self {
        Self::new(
            Stdio::inherit(),
            Stdio::inherit(),
            Stdio::inherit(),
            process_group,
        )
    }
}

pub fn spawn_in(
    command: impl AsRef<OsStr>,
    args: &[impl AsRef<OsStr>],
    cwd: &Path,
    environment: &[(String, String)],
    options: SpawnOptions,
) -> Result<Child> {
    let command = command.as_ref();
    let mut process = Command::new(command);
    process
        .args(args)
        .current_dir(cwd)
        .stdin(options.stdin)
        .stdout(options.stdout)
        .stderr(options.stderr);
    for (key, value) in environment {
        process.env(key, value);
    }
    #[cfg(unix)]
    if options.process_group {
        use std::os::unix::process::CommandExt;
        process.process_group(0);
    }
    retry_text_file_busy(|| process.spawn())
        .with_context(|| format!("cannot start {}", Path::new(command).display()))
}

pub fn terminate_child(child: &mut Child, group: bool, grace: Duration) -> Result<()> {
    if child.try_wait()?.is_some() {
        return Ok(());
    }
    let pid = child.id();
    #[cfg(windows)]
    let _ = grace;
    #[cfg(unix)]
    {
        use rustix::process::{Pid, Signal, kill_process, kill_process_group};
        let Some(pid) = Pid::from_raw(pid as i32) else {
            return Ok(());
        };
        let signal = |force: bool| -> Result<()> {
            let signal = if force { Signal::KILL } else { Signal::TERM };
            let result = if group {
                kill_process_group(pid, signal)
            } else {
                kill_process(pid, signal)
            };
            match result {
                Ok(()) => Ok(()),
                Err(error) if error == rustix::io::Errno::SRCH => Ok(()),
                Err(error) => Err(error.into()),
            }
        };
        let _ = signal(false);
        let started = Instant::now();
        while started.elapsed() < grace {
            if child.try_wait()?.is_some() {
                return Ok(());
            }
            thread::sleep(Duration::from_millis(25));
        }
        let _ = signal(true);
    }
    #[cfg(windows)]
    {
        let _ = group;
        let status = Command::new("taskkill")
            .args(["/pid", &pid.to_string(), "/T", "/F"])
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status()?;
        if !status.success() {
            let _ = child.kill();
        }
    }
    let _ = child.wait();
    Ok(())
}

pub fn capture(
    command: impl AsRef<OsStr>,
    args: &[impl AsRef<OsStr>],
    cwd: &Path,
    environment: &[(String, String)],
) -> Result<Output> {
    let command = command.as_ref();
    let mut process = Command::new(command);
    process.args(args).current_dir(cwd);
    for (key, value) in environment {
        process.env(key, value);
    }
    retry_text_file_busy(|| process.output())
        .with_context(|| format!("cannot start {}", Path::new(command).display()))
}

pub fn capture_input(
    command: impl AsRef<OsStr>,
    args: &[impl AsRef<OsStr>],
    cwd: &Path,
    environment: &[(String, String)],
    input: &[u8],
) -> Result<Output> {
    let command = command.as_ref();
    let mut process = Command::new(command);
    process
        .args(args)
        .current_dir(cwd)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    for (key, value) in environment {
        process.env(key, value);
    }
    let mut child = retry_text_file_busy(|| process.spawn())
        .with_context(|| format!("cannot start {}", Path::new(command).display()))?;
    let mut stdin = child.stdin.take();
    let input = input.to_vec();
    let writer = thread::spawn(move || {
        if let Some(stdin) = stdin.as_mut() {
            let _ = stdin.write_all(&input);
        }
    });
    let output = child
        .wait_with_output()
        .with_context(|| format!("cannot wait for {}", Path::new(command).display()))?;
    let _ = writer.join();
    Ok(output)
}

#[cfg(test)]
pub fn capture_fixture_git(args: &[&str], cwd: &Path) -> Result<Output> {
    let mut process = Command::new("git");
    process.args(["-c", "maintenance.auto=false", "-c", "gc.auto=0"]);
    process.args(args).current_dir(cwd);
    isolate_fixture_git_environment(&mut process);
    process.output().context("cannot start fixture git")
}

#[cfg(test)]
fn isolate_fixture_git_environment(process: &mut Command) {
    for name in [
        "GIT_ALTERNATE_OBJECT_DIRECTORIES",
        "GIT_CONFIG",
        "GIT_CONFIG_PARAMETERS",
        "GIT_CONFIG_COUNT",
        "GIT_OBJECT_DIRECTORY",
        "GIT_DIR",
        "GIT_WORK_TREE",
        "GIT_IMPLICIT_WORK_TREE",
        "GIT_GRAFT_FILE",
        "GIT_INDEX_FILE",
        "GIT_NO_REPLACE_OBJECTS",
        "GIT_REPLACE_REF_BASE",
        "GIT_PREFIX",
        "GIT_SHALLOW_FILE",
        "GIT_COMMON_DIR",
    ] {
        process.env_remove(name);
    }
    for (name, _) in env::vars_os() {
        if name.to_str().is_some_and(|name| {
            name.starts_with("GIT_CONFIG_KEY_") || name.starts_with("GIT_CONFIG_VALUE_")
        }) {
            process.env_remove(name);
        }
    }
}

pub fn nsh(args: &[&str], target: Option<Target>) -> Result<()> {
    if let Some(target) = target {
        prepare_nsh(target)?;
    }
    let environment = rust_environment()?;
    let cwd = target.map_or_else(
        || root().to_path_buf(),
        |target| root().join("apps").join(target.as_str()),
    );
    run_in(executable("nsh"), args, &cwd, &environment)
}

pub fn prepare_nsh(target: Target) -> Result<()> {
    let cli = executable("nsh");
    let version = output_path(&cli, &["--version"])?;
    let actual = version.split_whitespace().nth(1).unwrap_or(&version);
    let expected = nsh_version()?;
    if actual != expected {
        bail!("Expected NSH {expected}: {version}");
    }
    runtime_config(target, None, None, root())?;
    Ok(())
}

pub fn nsh_spec(
    command: &str,
    target: Target,
    args: &[&str],
    env: &[(String, String)],
) -> Result<Job> {
    let mut environment = rust_environment()?;
    environment.extend(env.iter().cloned());
    let mut command_args = Vec::with_capacity(args.len() + 1);
    command_args.push(command);
    command_args.extend_from_slice(args);
    let mut job = Job::new(
        format!("nsh {command} {}", target.as_str()),
        executable("nsh"),
        &command_args,
    )
    .cwd(root().join("apps").join(target.as_str()));
    for (key, value) in environment {
        job = job.env(key, value);
    }
    Ok(job)
}

pub fn package_cargo_env(target: Target) -> Vec<(String, String)> {
    if target == Target::Desktop && cfg!(target_os = "macos") {
        vec![("CARGO_PROFILE_RUNNER_STRIP".to_string(), "none".to_string())]
    } else {
        Vec::new()
    }
}

pub fn package_sign_args(target: Target) -> Vec<String> {
    if target == Target::Desktop && cfg!(target_os = "macos") {
        vec!["--sign".to_string(), "-".to_string()]
    } else {
        Vec::new()
    }
}

#[derive(Clone, Default)]
pub struct AcceptanceOptions {
    pub cwd: Option<PathBuf>,
    pub env: Vec<(String, String)>,
    pub timeout: Option<Duration>,
    pub on_output: Option<OutputCallback>,
}

pub type OutputCallback = Arc<dyn Fn(&[u8]) + Send + Sync>;

impl std::fmt::Debug for AcceptanceOptions {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter
            .debug_struct("AcceptanceOptions")
            .field("cwd", &self.cwd)
            .field("env", &self.env)
            .field("timeout", &self.timeout)
            .field("on_output", &self.on_output.as_ref().map(|_| "<callback>"))
            .finish()
    }
}

#[cfg(unix)]
fn signal_group(pid: u32, force: bool) -> Result<()> {
    use rustix::process::{Pid, Signal, kill_process_group};
    let Some(pid) = Pid::from_raw(pid as i32) else {
        return Ok(());
    };
    let signal = if force { Signal::KILL } else { Signal::TERM };
    match kill_process_group(pid, signal) {
        Ok(()) => Ok(()),
        Err(error) if error == rustix::io::Errno::SRCH => Ok(()),
        Err(error) => Err(error.into()),
    }
}

#[cfg(windows)]
fn signal_group(pid: u32, _force: bool) -> Result<()> {
    let status = Command::new("taskkill")
        .args(["/pid", &pid.to_string(), "/T", "/F"])
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()?;
    if status.success() {
        Ok(())
    } else {
        bail!("taskkill exited with {status}")
    }
}

pub fn acceptance_command(
    command: impl AsRef<OsStr>,
    args: &[impl AsRef<OsStr>],
    options: AcceptanceOptions,
    cancelled: Option<Arc<AtomicBool>>,
) -> Result<String> {
    let mut process = Command::new(command.as_ref());
    process
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    if let Some(cwd) = &options.cwd {
        process.current_dir(cwd);
    }
    for (key, value) in &options.env {
        process.env(key, value);
    }
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        process.process_group(0);
    }
    let mut child = process
        .spawn()
        .with_context(|| format!("cannot start {}", Path::new(command.as_ref()).display()))?;
    let pid = child.id();
    let stdout = child.stdout.take().expect("piped stdout");
    let stderr = child.stderr.take().expect("piped stderr");
    let collect = Arc::new(std::sync::Mutex::new(Vec::<u8>::new()));
    let on_output = options.on_output.clone();
    let reader = |mut stream: Box<dyn std::io::Read + Send>,
                  buffer: Arc<std::sync::Mutex<Vec<u8>>>,
                  callback: Option<OutputCallback>| {
        thread::spawn(move || {
            let mut chunk = [0_u8; 4096];
            loop {
                match stream.read(&mut chunk) {
                    Ok(0) | Err(_) => break,
                    Ok(read) => {
                        buffer
                            .lock()
                            .expect("output lock")
                            .extend_from_slice(&chunk[..read]);
                        if let Some(callback) = &callback {
                            callback(&chunk[..read]);
                        }
                    }
                }
            }
        })
    };
    let out_reader = reader(Box::new(stdout), collect.clone(), on_output.clone());
    let err_reader = reader(Box::new(stderr), collect.clone(), on_output);
    let started = Instant::now();
    let mut timed_out = false;
    let mut signalled_at: Option<Instant> = None;
    let status = loop {
        if let Some(status) = child.try_wait()? {
            break status;
        }
        let cancelled_now = cancelled
            .as_ref()
            .is_some_and(|flag| flag.load(Ordering::SeqCst));
        let timeout_now = options
            .timeout
            .is_some_and(|timeout| started.elapsed() >= timeout);
        if (cancelled_now || timeout_now) && signalled_at.is_none() {
            timed_out = timeout_now;
            let _ = signal_group(pid, false);
            signalled_at = Some(Instant::now());
        }
        if signalled_at.is_some_and(|at| at.elapsed() >= Duration::from_millis(500)) {
            let _ = signal_group(pid, true);
            break child.wait()?;
        }
        thread::sleep(Duration::from_millis(10));
    };
    let _ = out_reader.join();
    let _ = err_reader.join();
    let report = String::from_utf8_lossy(&collect.lock().expect("output lock")).into_owned();
    if cancelled
        .as_ref()
        .is_some_and(|flag| flag.load(Ordering::SeqCst))
    {
        bail!("acceptance cancelled\n{report}");
    }
    if timed_out {
        bail!(
            "{} timed out\n{report}",
            Path::new(command.as_ref()).display()
        );
    }
    if !status.success() {
        bail!(
            "{} exited {}\n{report}",
            Path::new(command.as_ref()).display(),
            status
        );
    }
    Ok(report)
}

#[derive(Clone, Debug)]
pub struct Job {
    pub name: String,
    pub command: PathBuf,
    pub args: Vec<String>,
    pub cwd: PathBuf,
    pub env: Vec<(String, String)>,
}

impl Job {
    pub fn new(name: impl Into<String>, command: impl Into<PathBuf>, args: &[&str]) -> Self {
        Self {
            name: name.into(),
            command: command.into(),
            args: args.iter().map(|value| (*value).to_string()).collect(),
            cwd: root().to_path_buf(),
            env: Vec::new(),
        }
    }

    pub fn cwd(mut self, cwd: impl Into<PathBuf>) -> Self {
        self.cwd = cwd.into();
        self
    }

    pub fn env(mut self, key: impl Into<String>, value: impl Into<String>) -> Self {
        self.env.push((key.into(), value.into()));
        self
    }
}

fn run_job(job: &Job) -> (String, Result<()>, f64) {
    let started = Instant::now();
    let mut process = Command::new(&job.command);
    process
        .args(&job.args)
        .current_dir(&job.cwd)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    for (key, value) in &job.env {
        process.env(key, value);
    }
    let result = match process.output() {
        Ok(output) => {
            let _ = std::io::stdout().write_all(&output.stdout);
            let _ = std::io::stderr().write_all(&output.stderr);
            if output.status.success() {
                Ok(())
            } else {
                Err(anyhow!(
                    "{} exited with {}",
                    job.command.display(),
                    output.status
                ))
            }
        }
        Err(error) => Err(anyhow!("cannot start {}: {error}", job.command.display())),
    };
    (job.name.clone(), result, started.elapsed().as_secs_f64())
}

pub fn parallel(jobs: &[Job], serial_first: bool) -> Result<()> {
    if jobs.is_empty() {
        return Ok(());
    }
    let mut results = Vec::new();
    if serial_first {
        results.push(run_job(&jobs[0]));
    }
    let rest = if serial_first { &jobs[1..] } else { jobs };
    let rest_results = thread::scope(|scope| {
        let handles = rest
            .iter()
            .map(|job| scope.spawn(move || run_job(job)))
            .collect::<Vec<_>>();
        handles
            .into_iter()
            .map(|handle| handle.join().expect("parallel job thread panicked"))
            .collect::<Vec<_>>()
    });
    results.extend(rest_results);
    for (name, result, seconds) in &results {
        println!(
            "{} {name} {seconds:.1}s",
            if result.is_ok() { "ok" } else { "FAILED" }
        );
    }
    let failures = results
        .iter()
        .filter_map(|(name, result, _)| {
            result
                .as_ref()
                .err()
                .map(|error| format!("{name}: {error:#}"))
        })
        .collect::<Vec<_>>();
    if failures.is_empty() {
        Ok(())
    } else {
        bail!("failed tasks:\n{}", failures.join("\n"))
    }
}

pub fn runtime_mode(target: Target, env: &BTreeMap<String, String>) -> Result<String> {
    let mode = env
        .get("HONGGUO_RUNTIME_MODE")
        .cloned()
        .or_else(|| {
            env.get("HONGGUO_CORE_ORIGIN")
                .map(|_| "http-preview".to_string())
        })
        .unwrap_or_else(|| {
            if target == Target::Harness {
                "http-preview".to_string()
            } else {
                "native".to_string()
            }
        });
    if !matches!(mode.as_str(), "native" | "http-preview" | "t0") {
        bail!("unsupported runtime mode {mode} for {}", target.as_str());
    }
    if target == Target::Harness && mode != "http-preview" {
        bail!("harness only supports http-preview runtime mode");
    }
    if mode == "t0" && target != Target::Tv {
        bail!("t0 runtime mode is only supported by tv");
    }
    if mode != "http-preview" && env.contains_key("HONGGUO_CORE_ORIGIN") {
        bail!("HONGGUO_CORE_ORIGIN requires http-preview mode");
    }
    Ok(mode)
}

fn validate_origin(origin: &str) -> Result<String> {
    let rest = origin
        .strip_prefix("http://")
        .or_else(|| origin.strip_prefix("https://"))
        .ok_or_else(|| anyhow!("HONGGUO_CORE_ORIGIN must be an http(s) origin without a path"))?;
    if rest.is_empty()
        || rest.contains('/')
        || rest.contains('?')
        || rest.contains('#')
        || rest.chars().any(char::is_whitespace)
    {
        bail!("HONGGUO_CORE_ORIGIN must be an http(s) origin without a path");
    }
    Ok(origin.to_string())
}

fn checked_runtime(target: Target, config: &Value) -> Result<Value> {
    let object = config
        .as_object()
        .ok_or_else(|| anyhow!("Invalid runtime configuration"))?;
    if object
        .keys()
        .any(|key| !matches!(key.as_str(), "mode" | "coreOrigin"))
    {
        bail!("Invalid runtime configuration");
    }
    let mode = object
        .get("mode")
        .and_then(Value::as_str)
        .map(str::to_string);
    let origin = object
        .get("coreOrigin")
        .and_then(Value::as_str)
        .map(str::to_string);
    if mode.is_none() && origin.is_none() {
        bail!("Invalid runtime configuration");
    }
    let mut environment = BTreeMap::new();
    if let Some(mode) = mode.as_ref() {
        if mode.is_empty() {
            bail!("Invalid runtime configuration");
        }
        environment.insert("HONGGUO_RUNTIME_MODE".to_string(), mode.clone());
    }
    if let Some(origin) = origin.as_ref() {
        environment.insert("HONGGUO_CORE_ORIGIN".to_string(), origin.clone());
    }
    let selected = runtime_mode(target, &environment)?;
    if selected == "http-preview" {
        let origin = origin.ok_or_else(|| anyhow!("Invalid runtime configuration"))?;
        Ok(json!({ "mode": selected, "coreOrigin": validate_origin(&origin)? }))
    } else {
        if origin.is_some() {
            bail!("Native runtime cannot contain an HTTP origin");
        }
        Ok(json!({ "mode": selected }))
    }
}

pub fn runtime_config(
    target: Target,
    origin: Option<&str>,
    mode: Option<&str>,
    base: &Path,
) -> Result<Value> {
    let file = base
        .join("apps")
        .join(target.as_str())
        .join("runtime.generated.json");
    let mut environment = BTreeMap::new();
    if let Some(mode) = mode {
        environment.insert("HONGGUO_RUNTIME_MODE".to_string(), mode.to_string());
    }
    if let Some(origin) = origin {
        environment.insert("HONGGUO_CORE_ORIGIN".to_string(), origin.to_string());
    }
    let config = if origin.is_none() && mode.is_none() {
        match fs::read_to_string(&file) {
            Ok(text) => checked_runtime(target, &serde_json::from_str(&text)?)?,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
                let selected = runtime_mode(target, &environment)?;
                if selected == "http-preview" {
                    json!({
                        "mode": "http-preview",
                        "coreOrigin": if target == Target::Harness {
                            "http://127.0.0.1:18997"
                        } else {
                            bail!("http-preview requires HONGGUO_CORE_ORIGIN")
                        }
                    })
                } else {
                    json!({ "mode": selected })
                }
            }
            Err(error) => return Err(error.into()),
        }
    } else {
        let selected = runtime_mode(target, &environment)?;
        if selected == "http-preview" {
            let origin =
                origin.ok_or_else(|| anyhow!("http-preview requires HONGGUO_CORE_ORIGIN"))?;
            json!({ "mode": selected, "coreOrigin": validate_origin(origin)? })
        } else {
            json!({ "mode": selected })
        }
    };
    write_json(&file, &config)?;
    Ok(config)
}

pub fn prepare_runtime(target: Target) -> Result<()> {
    runtime_config(target, None, None, root())?;
    Ok(())
}

pub fn free_port() -> Result<u16> {
    let listener = std::net::TcpListener::bind(("127.0.0.1", 0))?;
    Ok(listener.local_addr()?.port())
}

#[cfg(test)]
mod tests {
    use super::*;

    use tempfile::tempdir;

    fn repository_bytes(base: &Path, phase: &str) -> Result<BTreeMap<PathBuf, Vec<u8>>> {
        fn collect(
            base: &Path,
            directory: &Path,
            phase: &str,
            files: &mut BTreeMap<PathBuf, Vec<u8>>,
        ) -> Result<()> {
            let relative = directory.strip_prefix(base)?;
            let entries = fs::read_dir(directory)
                .with_context(|| format!("{phase}: read directory {}", relative.display()))?;
            for entry in entries {
                let path = entry
                    .with_context(|| {
                        format!("{phase}: read directory entry {}", relative.display())
                    })?
                    .path();
                let relative = path.strip_prefix(base)?;
                let metadata = fs::metadata(&path)
                    .with_context(|| format!("{phase}: read metadata {}", relative.display()))?;
                if metadata.is_dir() {
                    collect(base, &path, phase, files)?;
                } else {
                    files.insert(
                        relative.to_path_buf(),
                        fs::read(&path).with_context(|| {
                            format!("{phase}: read file {}", relative.display())
                        })?,
                    );
                }
            }
            Ok(())
        }
        let mut files = BTreeMap::new();
        collect(base, base, phase, &mut files)?;
        Ok(files)
    }

    #[test]
    fn git_fixtures_ignore_hook_environment_without_touching_outer_repository() {
        let mut outer = tempdir().unwrap();
        outer.disable_cleanup(true);
        let base = outer.path();
        for args in [
            vec!["init", "--initial-branch=main"],
            vec!["config", "user.name", "Synthetic Outer"],
            vec!["config", "user.email", "outer@example.invalid"],
        ] {
            assert!(capture_fixture_git(&args, base).unwrap().status.success());
        }
        fs::write(base.join("sentinel.txt"), "outer worktree\n").unwrap();
        for args in [
            vec!["add", "sentinel.txt"],
            vec!["commit", "-m", "synthetic baseline"],
        ] {
            assert!(capture_fixture_git(&args, base).unwrap().status.success());
        }
        let before =
            repository_bytes(base, "after synthetic baseline commit").unwrap_or_else(|error| {
                panic!(
                    "{error:#}; retained synthetic repository: {}",
                    base.display()
                )
            });
        for filter in ["hooks::tests::", "ci::tests::"] {
            let mut child = Command::new(env::current_exe().unwrap());
            child.args([filter, "--nocapture"]).current_dir(base);
            isolate_fixture_git_environment(&mut child);
            child
                .env("GIT_DIR", base.join(".git"))
                .env("GIT_COMMON_DIR", base.join(".git"))
                .env("GIT_WORK_TREE", base)
                .env("GIT_INDEX_FILE", base.join(".git/index"))
                .env("GIT_OBJECT_DIRECTORY", base.join(".git/objects"))
                .env("GIT_CONFIG_COUNT", "1")
                .env("GIT_CONFIG_KEY_0", "isolation.injected")
                .env("GIT_CONFIG_VALUE_0", "synthetic")
                .env("GIT_CONFIG_PARAMETERS", "'isolation.parameter'='synthetic'")
                .env("GIT_CONFIG_NOSYSTEM", "1")
                .env(
                    "GIT_CONFIG_GLOBAL",
                    if cfg!(windows) { "NUL" } else { "/dev/null" },
                );
            let output = child.output().unwrap();
            let after =
                repository_bytes(base, &format!("after {filter}")).unwrap_or_else(|error| {
                    panic!(
                        "{error:#}; retained synthetic repository: {}",
                        base.display()
                    )
                });
            assert!(
                after == before,
                "{filter} mutated the sacrificial outer repository; retained at {}",
                base.display()
            );
            assert!(
                output.status.success(),
                "{filter} failed under synthetic hook environment:\n{}\n{}",
                String::from_utf8_lossy(&output.stdout),
                String::from_utf8_lossy(&output.stderr)
            );
        }
        outer.disable_cleanup(false);
    }

    #[test]
    fn runtime_mode_matches_target_policy() {
        assert_eq!(
            runtime_mode(Target::Desktop, &BTreeMap::new()).unwrap(),
            "native"
        );
        assert_eq!(
            runtime_mode(Target::Harness, &BTreeMap::new()).unwrap(),
            "http-preview"
        );
        let mut environment = BTreeMap::new();
        environment.insert("HONGGUO_RUNTIME_MODE".to_string(), "t0".to_string());
        assert_eq!(runtime_mode(Target::Tv, &environment).unwrap(), "t0");
        assert!(runtime_mode(Target::Desktop, &environment).is_err());
    }

    #[test]
    fn runtime_config_preserves_existing_origin_and_validates_input() {
        let dir = tempdir().unwrap();
        let base = dir.path();
        runtime_config(Target::Harness, Some("http://127.0.0.1:18000"), None, base).unwrap();
        let config = runtime_config(Target::Harness, None, None, base).unwrap();
        assert_eq!(config["coreOrigin"], "http://127.0.0.1:18000");
        assert!(runtime_config(Target::Harness, Some("file:///tmp/x"), None, base).is_err());
        assert!(
            runtime_config(
                Target::Harness,
                Some("http://localhost:18000/path"),
                None,
                base
            )
            .is_err()
        );
        runtime_config(Target::Tv, None, Some("native"), base).unwrap();
        assert_eq!(
            read_json(&base.join("apps/tv/runtime.generated.json")).unwrap(),
            json!({ "mode": "native" })
        );
        assert!(runtime_config(Target::Tv, None, Some("http-preview"), base).is_err());
    }

    #[test]
    fn parallel_runs_serial_first_and_collects_failures() {
        let ok = Job::new("ok", "sh", &["-c", "printf ok"]);
        let bad = Job::new("bad", "sh", &["-c", "exit 3"]);
        assert!(parallel(&[ok.clone(), bad.clone()], true).is_err());
        assert!(parallel(&[ok], false).is_ok());
    }

    fn env_pairs(pairs: &[(&str, &str)]) -> Vec<(String, String)> {
        pairs
            .iter()
            .map(|(key, value)| ((*key).to_string(), (*value).to_string()))
            .collect()
    }

    #[test]
    fn acceptance_command_preserves_output_and_rejects_failures() {
        let report = acceptance_command(
            "sh",
            &["-c", "printf ready"],
            AcceptanceOptions::default(),
            None,
        )
        .unwrap();
        assert_eq!(report, "ready");
        let error = acceptance_command(
            "sh",
            &["-c", "printf failure >&2; exit 7"],
            AcceptanceOptions::default(),
            None,
        )
        .unwrap_err()
        .to_string();
        assert!(error.contains("sh exited"), "{error}");
        assert!(
            error.contains("exit status: 7") || error.contains("exit code: 7"),
            "{error}"
        );
        assert!(error.contains("failure"), "{error}");
    }

    #[test]
    fn acceptance_command_timeout_terminates_the_command() {
        let started = Instant::now();
        let error = acceptance_command(
            "sh",
            &["-c", "sleep 30"],
            AcceptanceOptions {
                timeout: Some(Duration::from_millis(100)),
                ..AcceptanceOptions::default()
            },
            None,
        )
        .unwrap_err()
        .to_string();
        assert!(error.contains("timed out"), "{error}");
        assert!(started.elapsed() < Duration::from_secs(5));
    }

    #[cfg(unix)]
    #[test]
    fn acceptance_command_cancellation_stops_an_owned_descendant() {
        let cancelled = Arc::new(AtomicBool::new(false));
        let flag = cancelled.clone();
        let seen = Arc::new(std::sync::Mutex::new(None::<i32>));
        let seen_pid = seen.clone();
        let error = acceptance_command(
            "sh",
            &["-c", "sleep 30 & echo $!; wait"],
            AcceptanceOptions {
                on_output: Some(Arc::new(move |chunk: &[u8]| {
                    let text = String::from_utf8_lossy(chunk);
                    if let Ok(pid) = text.trim().parse::<i32>() {
                        *seen_pid.lock().expect("pid lock") = Some(pid);
                        flag.store(true, Ordering::SeqCst);
                    }
                })),
                ..AcceptanceOptions::default()
            },
            Some(cancelled),
        )
        .unwrap_err()
        .to_string();
        assert!(error.contains("acceptance cancelled"), "{error}");
        let pid = seen.lock().expect("pid lock").expect("descendant pid");
        let probe = Command::new("kill")
            .args(["-0", &pid.to_string()])
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status()
            .expect("kill probe");
        assert!(!probe.success(), "descendant {pid} survived cancellation");
    }

    #[test]
    fn wasm_environment_preserves_explicit_tools_without_touching_the_caller() {
        for separator in ['_', '-'] {
            let target = format!("wasm32{separator}unknown{separator}unknown");
            let cc = format!("CC_{target}");
            let ar = format!("AR_{target}");
            let env = env_pairs(&[
                ("CC", "native-clang"),
                ("AR", "native-ar"),
                (&cc, "custom-cc"),
                (&ar, "custom-ar"),
            ]);
            let snapshot = env.clone();
            let result = find_wasm_environment(&env, Some(Vec::new())).unwrap();
            assert_eq!(result, env);
            assert_eq!(env, snapshot);
        }
    }

    #[test]
    fn wasm_environment_reports_missing_tools_with_actionable_instructions() {
        assert!(find_wasm_environment(&[], Some(Vec::new())).is_none());
        let error = wasm_environment_with(&[], Some(Vec::new()))
            .unwrap_err()
            .to_string();
        assert!(error.contains("Install LLVM"), "{error}");
        assert!(error.contains("CC_wasm32_unknown_unknown"), "{error}");
    }

    #[cfg(unix)]
    #[test]
    fn wasm_environment_selects_clang_and_llvm_ar() {
        use std::os::unix::fs::PermissionsExt;

        let dir = tempdir().unwrap();
        let script = |name: &str, body: &str| {
            let path = dir.path().join(name);
            fs::write(&path, format!("#!/bin/sh\n{body}\n")).unwrap();
            fs::set_permissions(&path, fs::Permissions::from_mode(0o755)).unwrap();
            path
        };
        let native = script("apple-clang", "echo 'aarch64 - ARM'");
        let compiler = script("clang", "echo 'wasm32 - WebAssembly 32-bit'");
        let archiver = script("llvm-ar", "echo 'LLVM ar'");
        let missing_ar = dir.path().join("missing-ar");
        let env = env_pairs(&[("CC", native.to_str().unwrap()), ("AR", "native-ar")]);
        let snapshot = env.clone();
        let result = find_wasm_environment(
            &env,
            Some(vec![
                (native.clone(), archiver.clone()),
                (compiler.clone(), missing_ar),
                (compiler.clone(), archiver.clone()),
            ]),
        )
        .unwrap();
        let value = |name: &str| {
            result
                .iter()
                .find(|(key, _)| key == name)
                .map(|(_, value)| value.as_str())
        };
        assert_eq!(
            value("CC_wasm32_unknown_unknown"),
            Some(compiler.to_str().unwrap())
        );
        assert_eq!(
            value("AR_wasm32_unknown_unknown"),
            Some(archiver.to_str().unwrap())
        );
        assert_eq!(value("CC"), Some(native.to_str().unwrap()));
        assert_eq!(value("AR"), Some("native-ar"));
        assert_eq!(env, snapshot);

        let explicit_env = env_pairs(&[
            ("CC", native.to_str().unwrap()),
            ("AR", "native-ar"),
            ("CC_wasm32_unknown_unknown", "custom-cc"),
        ]);
        let explicit = find_wasm_environment(
            &explicit_env,
            Some(vec![(native.clone(), archiver.clone())]),
        )
        .unwrap();
        let explicit_value = |name: &str| {
            explicit
                .iter()
                .find(|(key, _)| key == name)
                .map(|(_, value)| value.as_str())
        };
        assert_eq!(
            explicit_value("CC_wasm32_unknown_unknown"),
            Some("custom-cc")
        );
        assert_eq!(
            explicit_value("AR_wasm32_unknown_unknown"),
            Some(archiver.to_str().unwrap())
        );

        let error = wasm_environment_with(&env, Some(vec![(native, archiver)]))
            .unwrap_err()
            .to_string();
        assert!(
            error.contains("requires clang with the wasm32 backend"),
            "{error}"
        );
    }

    #[test]
    fn package_environment_and_signing_follow_the_desktop_macos_target() {
        if cfg!(target_os = "macos") {
            assert_eq!(
                package_cargo_env(Target::Desktop),
                vec![("CARGO_PROFILE_RUNNER_STRIP".to_string(), "none".to_string())]
            );
            assert_eq!(
                package_sign_args(Target::Desktop),
                vec!["--sign".to_string(), "-".to_string()]
            );
        } else {
            assert!(package_cargo_env(Target::Desktop).is_empty());
            assert!(package_sign_args(Target::Desktop).is_empty());
        }
        for target in [Target::Harness, Target::Tv] {
            assert!(package_cargo_env(target).is_empty());
            assert!(package_sign_args(target).is_empty());
        }
    }
}
