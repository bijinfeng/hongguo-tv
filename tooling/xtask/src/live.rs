mod discovery;
mod history;

use std::env;
use std::fs::{self, File, OpenOptions};
use std::io::{BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::process::Child;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, mpsc};
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use anyhow::{Context, Result, anyhow, bail};
use serde_json::Value;
use sha2::{Digest, Sha256};

use crate::dev::valid_api_origin;
use crate::process::{executable_name, root, run_cargo, rust_environment, terminate_child};

pub const STOP_GRACE: Duration = Duration::from_secs(3);

pub fn run(args: &crate::cli::PassthroughSuite) -> Result<()> {
    match args.suite.as_str() {
        "live-discovery" => discovery::run(&args.args),
        "live-history" => history::run(&args.args),
        "live-playback" => history::run_playback(&args.args),
        other => bail!("Expected live-discovery|live-history|live-playback, got {other}"),
    }
}

pub fn iso_now() -> String {
    chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
}

pub fn slug_now() -> String {
    iso_now().replace([':', '.'], "-")
}

pub fn sha256_hex(bytes: &[u8]) -> String {
    let digest = Sha256::digest(bytes);
    digest.iter().map(|byte| format!("{byte:02x}")).collect()
}

pub fn sha256_path(path: &Path) -> Result<String> {
    let mut file = File::open(path).with_context(|| format!("cannot open {}", path.display()))?;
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

pub fn api_binary() -> Result<PathBuf> {
    let target = env::var_os("CARGO_TARGET_DIR")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("target"));
    let target = if target.is_absolute() {
        target
    } else {
        root().join(target)
    };
    Ok(target
        .join("debug")
        .join(executable_name("hongguo-core-api")))
}

pub fn wrapper_binary() -> Result<PathBuf> {
    run_cargo(&[
        "build",
        "--locked",
        "-p",
        "xtask",
        "--bin",
        "live-browser-wrapper",
    ])?;
    let target = env::var_os("CARGO_TARGET_DIR")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("target"));
    let target = if target.is_absolute() {
        target
    } else {
        root().join(target)
    };
    let binary = target
        .join("debug")
        .join(executable_name("live-browser-wrapper"));
    if !binary.is_file() {
        bail!("Missing live browser wrapper {}", binary.display());
    }
    Ok(binary)
}

pub fn random_uuid() -> Result<String> {
    let mut bytes = [0_u8; 16];
    File::open("/dev/urandom")
        .context("cannot open /dev/urandom")?
        .read_exact(&mut bytes)
        .context("cannot read /dev/urandom")?;
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    let hex = bytes
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect::<String>();
    Ok(format!(
        "{}-{}-{}-{}-{}",
        &hex[0..8],
        &hex[8..12],
        &hex[12..16],
        &hex[16..20],
        &hex[20..32]
    ))
}

pub fn now_millis() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

pub fn require_macos(message: &str) -> Result<()> {
    if cfg!(target_os = "macos") {
        Ok(())
    } else {
        bail!("{message}")
    }
}

pub fn write_json_file(path: &Path, value: &Value) -> Result<()> {
    let mut text = serde_json::to_string_pretty(value)?;
    text.push('\n');
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    fs::write(path, text).with_context(|| format!("cannot write {}", path.display()))
}

pub fn wait_for_ready_origin(child: &mut Child, timeout: Duration) -> Result<String> {
    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| anyhow!("Rust API stdout was not captured"))?;
    let (sender, receiver) = mpsc::channel::<std::io::Result<String>>();
    thread::spawn(move || {
        for line in BufReader::new(stdout).lines() {
            let _ = sender.send(line);
        }
    });
    let started = Instant::now();
    loop {
        if started.elapsed() >= timeout {
            bail!("Rust API startup timed out");
        }
        let remaining = timeout.saturating_sub(started.elapsed());
        match receiver.recv_timeout(remaining) {
            Ok(Ok(line)) => {
                let Ok(event) = serde_json::from_str::<Value>(&line) else {
                    continue;
                };
                if event.get("event").and_then(Value::as_str) != Some("ready") {
                    continue;
                }
                let origin = event
                    .get("origin")
                    .and_then(Value::as_str)
                    .ok_or_else(|| anyhow!("Rust API readiness event has no origin"))?;
                return valid_api_origin(origin);
            }
            Ok(Err(error)) => return Err(error.into()),
            Err(mpsc::RecvTimeoutError::Timeout) => bail!("Rust API startup timed out"),
            Err(mpsc::RecvTimeoutError::Disconnected) => {
                bail!("Rust API exited before readiness");
            }
        }
    }
}

#[derive(Debug)]
pub struct StreamLine {
    pub line: String,
}

pub fn stream_child_lines(child: &mut Child) -> Result<mpsc::Receiver<StreamLine>> {
    let (sender, receiver) = mpsc::channel();
    for stream in [
        child
            .stdout
            .take()
            .map(|stream| Box::new(stream) as Box<dyn std::io::Read + Send>),
        child
            .stderr
            .take()
            .map(|stream| Box::new(stream) as Box<dyn std::io::Read + Send>),
    ] {
        let Some(stream) = stream else {
            continue;
        };
        let sender = sender.clone();
        thread::spawn(move || {
            for line in BufReader::new(stream).lines() {
                let Ok(line) = line else {
                    break;
                };
                if sender.send(StreamLine { line }).is_err() {
                    break;
                }
            }
        });
    }
    Ok(receiver)
}

// NSH can compile a cold Web runtime before invoking --browser. Only the ACK, not
// that build, belongs to the short origin-authorization budget. Both remain bounded.
pub fn browser_startup_deadline(stage_deadline: u64, now: u64) -> u64 {
    stage_deadline.min(now.saturating_add(120_000))
}

pub fn browser_ack_deadline(stage_deadline: u64, now: u64) -> u64 {
    stage_deadline.min(now.saturating_add(20_000))
}

pub fn append_host_line(path: &Path, line: &str) -> Result<()> {
    let mut file = OpenOptions::new()
        .create(true)
        .append(true)
        .open(path)
        .with_context(|| format!("cannot open {}", path.display()))?;
    writeln!(file, "{line}").with_context(|| format!("cannot write {}", path.display()))
}

pub fn wait_for_browser_request(
    child: &mut Child,
    receiver: &mpsc::Receiver<StreamLine>,
    request_path: &Path,
    deadline: u64,
    interrupt: &Interrupt,
    log_path: &Path,
) -> Result<Value> {
    let mut exited = None;
    loop {
        if let Ok(event) = receiver.recv_timeout(Duration::from_millis(25)) {
            println!("{}", event.line);
            append_host_line(log_path, &event.line)?;
        }
        for event in receiver.try_iter() {
            println!("{}", event.line);
            append_host_line(log_path, &event.line)?;
        }
        if interrupt.is_set() {
            bail!("Live acceptance interrupted during browser host startup");
        }
        if let Some(status) = exited {
            bail!(
                "Browser host exited before origin handshake ({status}); see {}",
                log_path.display()
            );
        }
        if let Some(status) = child.try_wait()? {
            // Give the pipe readers one more turn to retain the final compiler/launcher error.
            exited = Some(status);
            continue;
        }
        if now_millis() >= deadline {
            bail!(
                "Browser host startup timed out before origin handshake; see {}",
                log_path.display()
            );
        }
        match fs::read_to_string(request_path) {
            Ok(text) => {
                return serde_json::from_str(&text)
                    .context("Browser origin request is not valid JSON");
            }
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
            Err(error) => return Err(error.into()),
        }
    }
}

#[derive(Clone)]
pub struct Interrupt {
    flag: Arc<AtomicBool>,
    pids: Arc<Mutex<Vec<(u32, bool)>>>,
}

impl Interrupt {
    pub fn install() -> Result<Self> {
        let flag = Arc::new(AtomicBool::new(false));
        let pids = Arc::new(Mutex::new(Vec::new()));
        let signal_flag = flag.clone();
        let signal_pids = pids.clone();
        thread::spawn(move || {
            let Ok(runtime) = tokio::runtime::Builder::new_current_thread()
                .enable_all()
                .build()
            else {
                return;
            };
            runtime.block_on(async move {
                #[cfg(unix)]
                {
                    use tokio::signal::unix::{SignalKind, signal};
                    let Ok(mut terminate) = signal(SignalKind::terminate()) else {
                        return;
                    };
                    tokio::select! {
                        _ = tokio::signal::ctrl_c() => {}
                        _ = terminate.recv() => {}
                    }
                }
                #[cfg(not(unix))]
                {
                    let _ = tokio::signal::ctrl_c().await;
                }
                signal_flag.store(true, Ordering::SeqCst);
                let tracked = signal_pids.lock().expect("interrupt pids").clone();
                for (pid, group) in tracked {
                    let _ = if group {
                        signal_group(pid, false)
                    } else {
                        signal_process(pid, false)
                    };
                }
            });
        });
        Ok(Self { flag, pids })
    }

    pub fn is_set(&self) -> bool {
        self.flag.load(Ordering::SeqCst)
    }

    pub fn track(&self, pid: u32, group: bool) {
        self.pids.lock().expect("interrupt pids").push((pid, group));
    }
}

pub fn wait_child(child: &mut Child, interrupt: &Interrupt) -> Result<()> {
    loop {
        if let Some(status) = child.try_wait()? {
            if status.success() {
                return Ok(());
            }
            bail!("process exited with {status}");
        }
        if interrupt.is_set() {
            let _ = terminate_child(child, false, Duration::from_millis(500));
            bail!("Live acceptance interrupted");
        }
        thread::sleep(Duration::from_millis(25));
    }
}

pub fn host_environment(extra: &[(&str, String)]) -> Result<Vec<(String, String)>> {
    let mut environment = rust_environment()?;
    for (key, value) in extra {
        crate::process::env_set(&mut environment, key, value.clone());
    }
    Ok(environment)
}

pub fn encode_uri_component(value: &str) -> String {
    let mut encoded = String::new();
    for byte in value.as_bytes() {
        let character = *byte as char;
        if character.is_ascii_alphanumeric()
            || matches!(
                character,
                '-' | '_' | '.' | '!' | '~' | '*' | '\'' | '(' | ')'
            )
        {
            encoded.push(character);
        } else {
            encoded.push_str(&format!("%{byte:02X}"));
        }
    }
    encoded
}

pub fn consume_host(
    child: &mut Child,
    receiver: &mpsc::Receiver<StreamLine>,
    interrupt: &Interrupt,
    mut check: impl FnMut() -> Result<()>,
    mut on_line: impl FnMut(StreamLine) -> Result<()>,
) -> Result<()> {
    let mut status = None;
    let mut stopping = false;
    loop {
        match receiver.recv_timeout(Duration::from_millis(25)) {
            Ok(line) => on_line(line)?,
            Err(mpsc::RecvTimeoutError::Timeout) => {}
            Err(mpsc::RecvTimeoutError::Disconnected) => break,
        }
        if status.is_none() {
            status = child.try_wait()?;
        }
        check()?;
        if interrupt.is_set() && !stopping && status.is_none() {
            stopping = true;
            let _ = terminate_child(child, false, Duration::from_millis(500));
            status = child.try_wait()?;
        }
    }
    let status = match status {
        Some(status) => status,
        None => child.wait()?,
    };
    if status.success() {
        Ok(())
    } else {
        bail!("host exited with {status}")
    }
}

pub fn stop_live_host(child: &mut Child, group: bool) -> Vec<String> {
    stop_live_host_with(&mut ProcessHost { child, group })
}

trait LiveHost {
    fn is_done(&mut self) -> Result<bool>;
    fn signal_group(&mut self, force: bool) -> Result<()>;
    fn stop_process(&mut self) -> Result<()>;
}

struct ProcessHost<'a> {
    child: &'a mut Child,
    group: bool,
}

impl LiveHost for ProcessHost<'_> {
    fn is_done(&mut self) -> Result<bool> {
        Ok(self.child.try_wait()?.is_some())
    }

    fn signal_group(&mut self, force: bool) -> Result<()> {
        if self.group {
            signal_group(self.child.id(), force)?;
        }
        Ok(())
    }

    fn stop_process(&mut self) -> Result<()> {
        if self.child.try_wait()?.is_some() {
            return Ok(());
        }
        let pid = self.child.id();
        signal_process(pid, false)?;
        let started = Instant::now();
        while started.elapsed() < STOP_GRACE {
            if self.child.try_wait()?.is_some() {
                return Ok(());
            }
            std::thread::sleep(Duration::from_millis(25));
        }
        signal_process(pid, true)?;
        let _ = self.child.wait();
        Ok(())
    }
}

fn stop_live_host_with(host: &mut impl LiveHost) -> Vec<String> {
    let mut errors = Vec::new();
    if host.is_done().unwrap_or(true) {
        return errors;
    }
    let mut attempt = |phase: &str, result: Result<()>| {
        if let Err(error) = result {
            errors.push(format!("{phase}: {error:#}"));
        }
    };
    attempt("host group SIGTERM", host.signal_group(false));
    attempt("host process stop", host.stop_process());
    attempt("host group SIGKILL", host.signal_group(true));
    errors
}

#[cfg(unix)]
fn signal_process(pid: u32, force: bool) -> Result<()> {
    use rustix::process::{Pid, Signal, kill_process};
    let Some(pid) = Pid::from_raw(pid as i32) else {
        return Ok(());
    };
    let signal = if force { Signal::KILL } else { Signal::TERM };
    match kill_process(pid, signal) {
        Ok(()) => Ok(()),
        Err(error) if error == rustix::io::Errno::SRCH => Ok(()),
        Err(error) => Err(error.into()),
    }
}

#[cfg(windows)]
#[allow(clippy::disallowed_methods)]
fn signal_process(pid: u32, force: bool) -> Result<()> {
    let _ = force;
    let status = std::process::Command::new("taskkill")
        .args(["/pid", &pid.to_string(), "/T", "/F"])
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .status()?;
    if status.success() {
        Ok(())
    } else {
        bail!("taskkill exited with {status}")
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
fn signal_group(pid: u32, force: bool) -> Result<()> {
    signal_process(pid, force)
}

#[cfg(test)]
mod tests {
    #[cfg(unix)]
    use std::process::Stdio;

    use super::*;
    #[cfg(unix)]
    use crate::process::{SpawnOptions, root, spawn_in};

    #[test]
    fn browser_startup_and_origin_ack_have_separate_bounded_budgets() {
        let stage_deadline = 121_000;
        let startup = browser_startup_deadline(stage_deadline, 1_000);
        assert_eq!(startup, stage_deadline);
        assert_eq!(browser_startup_deadline(u64::MAX, 1_000), 121_000);
        // A cold runtime taking longer than the old 20s limit can still announce.
        assert_eq!(browser_ack_deadline(startup, 66_000), 86_000);
        assert_eq!(browser_ack_deadline(startup, 116_000), stage_deadline);
        assert_eq!(browser_startup_deadline(5_000, 1_000), 5_000);
    }

    #[cfg(unix)]
    fn startup_interrupt() -> Interrupt {
        Interrupt {
            flag: Arc::new(AtomicBool::new(false)),
            pids: Arc::new(Mutex::new(Vec::new())),
        }
    }

    #[cfg(unix)]
    #[test]
    fn browser_startup_wait_retains_build_logs_before_the_origin_request() {
        let dir = tempfile::tempdir().unwrap();
        let request_path = dir.path().join("browser.request.json");
        let log_path = dir.path().join("host.log");
        let mut child = spawn_in(
            "/bin/sh",
            &[
                "-c",
                "printf 'building runtime\\n'; sleep 0.075; printf '{\"origin\":\"http://127.0.0.1:43210\"}' > \"$1\"; exec sleep 30",
                "startup-contract",
                request_path.to_str().unwrap(),
            ],
            root(),
            &[],
            SpawnOptions::new(Stdio::null(), Stdio::piped(), Stdio::piped(), true),
        )
        .unwrap();
        let receiver = stream_child_lines(&mut child).unwrap();
        let result = wait_for_browser_request(
            &mut child,
            &receiver,
            &request_path,
            now_millis() + 5_000,
            &startup_interrupt(),
            &log_path,
        );
        let errors = stop_live_host(&mut child, true);
        assert!(errors.is_empty(), "{errors:?}");
        assert_eq!(result.unwrap()["origin"], "http://127.0.0.1:43210");
        assert!(
            fs::read_to_string(log_path)
                .unwrap()
                .contains("building runtime")
        );
    }

    #[cfg(unix)]
    #[test]
    fn browser_host_exit_is_not_reported_as_an_origin_timeout() {
        let dir = tempfile::tempdir().unwrap();
        let log_path = dir.path().join("host.log");
        let mut child = spawn_in(
            "/bin/sh",
            &["-c", "printf 'runtime build failed\\n' >&2; exit 7"],
            root(),
            &[],
            SpawnOptions::new(Stdio::null(), Stdio::piped(), Stdio::piped(), false),
        )
        .unwrap();
        let receiver = stream_child_lines(&mut child).unwrap();
        let result = wait_for_browser_request(
            &mut child,
            &receiver,
            &dir.path().join("missing.request.json"),
            now_millis() + 5_000,
            &startup_interrupt(),
            &log_path,
        );
        let errors = stop_live_host(&mut child, false);
        assert!(errors.is_empty(), "{errors:?}");
        let error = result.unwrap_err().to_string();
        assert!(
            error.contains("Browser host exited before origin handshake"),
            "{error}"
        );
        assert!(error.contains('7'), "{error}");
        assert!(!error.contains("timed out"), "{error}");
        assert!(
            fs::read_to_string(log_path)
                .unwrap()
                .contains("runtime build failed")
        );
    }

    #[cfg(unix)]
    #[test]
    fn browser_startup_timeout_keeps_build_logs() {
        let dir = tempfile::tempdir().unwrap();
        let log_path = dir.path().join("host.log");
        let mut child = spawn_in(
            "/bin/sh",
            &["-c", "printf 'building runtime\\n'; exec sleep 30"],
            root(),
            &[],
            SpawnOptions::new(Stdio::null(), Stdio::piped(), Stdio::piped(), true),
        )
        .unwrap();
        let receiver = stream_child_lines(&mut child).unwrap();
        let result = (|| {
            // Process/pipe-reader scheduling is not part of the timeout contract. Confirm
            // real fixture output, then queue it for the helper before its short deadline.
            let ready = receiver
                .recv_timeout(Duration::from_secs(5))
                .context("startup fixture did not emit its build log")?;
            let (sender, queued) = mpsc::channel();
            sender.send(ready)?;
            let result = wait_for_browser_request(
                &mut child,
                &queued,
                &dir.path().join("missing.request.json"),
                now_millis() + 100,
                &startup_interrupt(),
                &log_path,
            );
            drop(sender);
            result
        })();
        let errors = stop_live_host(&mut child, true);
        assert!(errors.is_empty(), "{errors:?}");
        let error = result.unwrap_err().to_string();
        assert!(error.contains("Browser host startup timed out"), "{error}");
        assert!(!error.contains("host exited"), "{error}");
        assert!(
            fs::read_to_string(log_path)
                .unwrap()
                .contains("building runtime")
        );
    }

    struct FakeHost {
        stopped: bool,
        failure: &'static str,
        group_signals: Vec<&'static str>,
    }

    impl LiveHost for FakeHost {
        fn is_done(&mut self) -> Result<bool> {
            Ok(self.stopped)
        }

        fn signal_group(&mut self, force: bool) -> Result<()> {
            self.group_signals
                .push(if force { "SIGKILL" } else { "SIGTERM" });
            if self.failure == "group" && !force {
                bail!("controlled group EPERM");
            }
            if force {
                self.stopped = true;
            }
            Ok(())
        }

        fn stop_process(&mut self) -> Result<()> {
            if self.failure == "process" {
                bail!("controlled process stop failure");
            }
            self.stopped = true;
            Ok(())
        }
    }

    #[test]
    fn live_host_cleanup_completes_remaining_phases_after_failures() {
        for failure in ["none", "group", "process"] {
            let mut host = FakeHost {
                stopped: false,
                failure,
                group_signals: Vec::new(),
            };
            let errors = stop_live_host_with(&mut host);
            assert_eq!(host.group_signals, ["SIGTERM", "SIGKILL"], "{failure}");
            assert!(host.stopped, "{failure}");
            match failure {
                "none" => assert!(errors.is_empty()),
                "group" => {
                    assert_eq!(errors.len(), 1);
                    assert!(errors[0].contains("SIGTERM"), "{}", errors[0]);
                }
                "process" => {
                    assert_eq!(errors.len(), 1);
                    assert!(errors[0].contains("process stop"), "{}", errors[0]);
                }
                _ => unreachable!(),
            }
            let repeated = stop_live_host_with(&mut host);
            assert!(repeated.is_empty());
            assert_eq!(host.group_signals, ["SIGTERM", "SIGKILL"], "{failure}");
        }
    }

    #[cfg(unix)]
    #[test]
    fn live_host_cleanup_terminates_a_real_process_group() {
        let mut child = spawn_in(
            "/bin/sh",
            &["-c", "sleep 30"],
            root(),
            &[],
            SpawnOptions::new(Stdio::null(), Stdio::null(), Stdio::null(), true),
        )
        .unwrap();
        let errors = stop_live_host(&mut child, true);
        assert!(errors.is_empty(), "{errors:?}");
        assert!(child.try_wait().unwrap().is_some());
        assert!(stop_live_host(&mut child, true).is_empty());
    }
}
