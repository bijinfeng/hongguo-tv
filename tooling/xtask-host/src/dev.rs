use std::collections::BTreeMap;
use std::env;
use std::io::{BufRead, BufReader};
use std::process::{Child, Stdio};
use std::sync::mpsc;
use std::thread;
use std::time::{Duration, Instant};

use anyhow::{Context, Result, anyhow, bail};
use serde_json::Value;
use url::Url;

use crate::cli::{ApiArgs, DevArgs, Target};
use crate::process::{
    SpawnOptions, executable, executable_name, free_port, root, run, run_cargo, runtime_config,
    runtime_mode, rust_environment, spawn_in, terminate_child,
};

const API_START_TIMEOUT: Duration = Duration::from_secs(15);
const STOP_GRACE: Duration = Duration::from_secs(3);

pub struct CoreApi {
    pub origin: String,
    pub child: Child,
}

impl CoreApi {
    pub fn close(&mut self) -> Result<()> {
        terminate_child(&mut self.child, false, STOP_GRACE)
    }
}

impl Drop for CoreApi {
    fn drop(&mut self) {
        if let Ok(None) = self.child.try_wait() {
            let _ = terminate_child(&mut self.child, false, Duration::from_millis(500));
        }
    }
}

pub(crate) fn valid_api_origin(origin: &str) -> Result<String> {
    let parsed = Url::parse(origin).with_context(|| format!("invalid API origin: {origin}"))?;
    let port = parsed
        .port()
        .ok_or_else(|| anyhow!("API origin has no explicit port: {origin}"))?;
    if parsed.scheme() != "http"
        || parsed.host_str() != Some("127.0.0.1")
        || parsed.path() != "/"
        || parsed.query().is_some()
        || parsed.fragment().is_some()
        || !parsed.username().is_empty()
        || parsed.password().is_some()
        || origin != format!("http://127.0.0.1:{port}")
    {
        bail!("Invalid API readiness origin: {origin}");
    }
    Ok(origin.to_string())
}

pub fn start_core_api(
    ui_origin: &str,
    data_dir: &std::path::Path,
    loopback_origins: bool,
) -> Result<CoreApi> {
    run_cargo(&["build", "--locked", "-p", "hongguo-core-api"])?;
    let binary = root()
        .join("target/debug")
        .join(executable_name("hongguo-core-api"));
    let mut args = if loopback_origins {
        vec!["--allow-loopback-origins".to_string()]
    } else {
        vec!["--allow-origin".to_string(), ui_origin.to_string()]
    };
    args.push("--data-dir".to_string());
    args.push(data_dir.display().to_string());
    let args_refs = args.iter().map(String::as_str).collect::<Vec<_>>();
    let mut child = spawn_in(
        &binary,
        &args_refs,
        root(),
        &rust_environment()?,
        SpawnOptions::new(Stdio::null(), Stdio::piped(), Stdio::inherit(), false),
    )
    .with_context(|| format!("cannot start Rust API {}", binary.display()))?;
    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| anyhow!("Rust API stdout was not captured"))?;
    let (sender, receiver) = mpsc::channel::<std::io::Result<String>>();
    thread::spawn(move || {
        for line in BufReader::new(stdout).lines() {
            if sender.send(line).is_err() {
                break;
            }
        }
    });
    let started = Instant::now();
    let origin = loop {
        if started.elapsed() >= API_START_TIMEOUT {
            let _ = terminate_child(&mut child, false, STOP_GRACE);
            bail!("Rust API startup timed out");
        }
        let remaining = API_START_TIMEOUT.saturating_sub(started.elapsed());
        match receiver.recv_timeout(remaining) {
            Ok(Ok(line)) => {
                let Ok(event) = serde_json::from_str::<Value>(&line) else {
                    continue;
                };
                if event.get("event").and_then(Value::as_str) != Some("ready") {
                    continue;
                }
                let Some(origin) = event.get("origin").and_then(Value::as_str) else {
                    let _ = terminate_child(&mut child, false, STOP_GRACE);
                    bail!("Rust API readiness event has no origin");
                };
                match valid_api_origin(origin) {
                    Ok(origin) => break origin,
                    Err(error) => {
                        let _ = terminate_child(&mut child, false, STOP_GRACE);
                        return Err(error);
                    }
                }
            }
            Ok(Err(error)) => {
                let _ = terminate_child(&mut child, false, STOP_GRACE);
                return Err(error.into());
            }
            Err(mpsc::RecvTimeoutError::Timeout) => {
                let _ = terminate_child(&mut child, false, STOP_GRACE);
                bail!("Rust API startup timed out");
            }
            Err(mpsc::RecvTimeoutError::Disconnected) => {
                let status = child.try_wait()?;
                let _ = terminate_child(&mut child, false, STOP_GRACE);
                bail!("Rust API exited before readiness ({status:?})");
            }
        }
    };
    Ok(CoreApi { origin, child })
}

fn env_map() -> BTreeMap<String, String> {
    env::vars().collect()
}

pub(crate) fn run_until_exit(
    mut host: Child,
    mut api: Option<CoreApi>,
    cleanup: impl FnOnce() -> Result<()>,
    label: &str,
) -> Result<()> {
    let runtime = tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .context("cannot initialize async runtime for dev host")?;
    let result = runtime.block_on(async {
        let mut closing = false;
        let status = loop {
            if let Some(status) = host.try_wait()? {
                break Some(status);
            }
            if let Some(api) = api.as_mut()
                && let Some(status) = api.child.try_wait()?
            {
                if !closing {
                    terminate_child(&mut host, true, STOP_GRACE)?;
                    bail!("Rust API stopped unexpectedly ({status})");
                }
                break None;
            }
            tokio::select! {
                signal = tokio::signal::ctrl_c() => {
                    signal?;
                    closing = true;
                    terminate_child(&mut host, true, STOP_GRACE)?;
                    if let Some(api) = api.as_mut() {
                        api.close()?;
                    }
                    break None;
                }
                _ = tokio::time::sleep(Duration::from_millis(50)) => {}
            }
        };
        if let Some(api) = api.as_mut() {
            api.close()?;
        }
        if let Some(status) = status
            && !status.success()
            && !closing
        {
            bail!("{label} exited with {status}");
        }
        Ok(())
    });
    let cleanup_result = cleanup();
    result.and(cleanup_result)
}

fn native_dev(target: Target, mode: &str, entry: Option<&str>) -> Result<()> {
    runtime_config(target, None, Some(mode), root())?;
    let module = entry.or_else(|| (mode == "t0").then_some("T0Probe.tsx"));
    let mut args = vec!["run".to_string()];
    if let Some(module) = module {
        args.push(module.to_string());
    }
    args.push("--target".to_string());
    args.push(target.native_target().to_string());
    let refs = args.iter().map(String::as_str).collect::<Vec<_>>();
    let host = spawn_in(
        executable("nsh"),
        &refs,
        &root().join("apps").join(target.as_str()),
        &rust_environment()?,
        SpawnOptions::inherit(true),
    )?;
    println!(
        "Native {}: {}; no computer API or adb reverse.",
        target.as_str(),
        mode
    );
    run_until_exit(host, None, || Ok(()), "native host")
}

fn http_preview_dev(target: Target, entry: Option<&str>) -> Result<()> {
    let ui_port = free_port()?;
    let ui_origin = format!("http://127.0.0.1:{ui_port}");
    let data_dir = root().join(".local/data/rust");
    let mut api = start_core_api(&ui_origin, &data_dir, false)?;
    let api_origin = api.origin.clone();
    if let Err(error) = runtime_config(target, Some(&api_origin), None, root()) {
        let _ = api.close();
        return Err(error);
    }
    let mut reverse_port = None;
    if target == Target::Tv {
        // The host page runs on the UI port; adb reverse makes the loopback UI reachable
        // from the Android TV device. The API origin is reached directly from the host.
        let reverse = format!("tcp:{ui_port}");
        if let Err(error) = run("adb", &["reverse", &reverse, &reverse]) {
            let _ = api.close();
            return Err(error);
        }
        reverse_port = Some(ui_port);
    }
    let mut args = vec!["run".to_string()];
    if let Some(entry) = entry {
        args.push(entry.to_string());
    }
    args.extend([
        "--target".to_string(),
        target.native_target().to_string(),
        "--port".to_string(),
        ui_port.to_string(),
    ]);
    let refs = args.iter().map(String::as_str).collect::<Vec<_>>();
    let host = match spawn_in(
        executable("nsh"),
        &refs,
        &root().join("apps").join(target.as_str()),
        &rust_environment()?,
        SpawnOptions::inherit(true),
    ) {
        Ok(host) => host,
        Err(error) => {
            let _ = api.close();
            if reverse_port.is_some() {
                let _ = run("adb", &["reverse", "--remove", &format!("tcp:{ui_port}")]);
            }
            return Err(error);
        }
    };
    println!(
        "Rust API {api_origin}; UI {ui_origin}. Anonymous catalog, guest history and playback services ready; account migration pending."
    );
    let cleanup_port = reverse_port;

    run_until_exit(
        host,
        Some(api),
        || {
            if let Some(port) = cleanup_port {
                let _ = run("adb", &["reverse", "--remove", &format!("tcp:{port}")]);
            }
            Ok(())
        },
        "http-preview host",
    )
}

pub fn dev(args: DevArgs) -> Result<()> {
    let target = args.target;
    if !target.is_product() {
        bail!(
            "dev needs a product target (desktop|tv), not {}",
            target.as_str()
        );
    }
    let mode = runtime_mode(target, &env_map())?;
    if mode != "http-preview" {
        return native_dev(target, &mode, args.entry.as_deref());
    }
    http_preview_dev(target, args.entry.as_deref())
}

pub fn api(args: ApiArgs) -> Result<()> {
    let data_dir = args
        .data_dir
        .unwrap_or_else(|| root().join(".local/data/rust"));
    let data_dir = data_dir.display().to_string();
    run_cargo(&[
        "run",
        "--locked",
        "-p",
        "hongguo-core-api",
        "--",
        "--data-dir",
        &data_dir,
    ])
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn readiness_origin_must_be_loopback_http_with_port() {
        assert_eq!(
            valid_api_origin("http://127.0.0.1:18997").unwrap(),
            "http://127.0.0.1:18997"
        );
        assert!(valid_api_origin("http://localhost:18997").is_err());
        assert!(valid_api_origin("https://127.0.0.1:18997").is_err());
        assert!(valid_api_origin("http://127.0.0.1:18997/path").is_err());
    }
}
