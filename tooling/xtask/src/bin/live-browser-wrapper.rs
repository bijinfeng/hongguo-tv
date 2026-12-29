#![allow(clippy::disallowed_methods)]
//! Browser launcher for NSH live acceptance runs; announces the loopback origin before exec.

use std::env;
#[cfg(unix)]
use std::fs;
#[cfg(unix)]
use std::io;
#[cfg(unix)]
use std::path::PathBuf;
#[cfg(unix)]
use std::process::Command;
#[cfg(unix)]
use std::thread;
#[cfg(unix)]
use std::time::Duration;
use std::time::{SystemTime, UNIX_EPOCH};

use anyhow::{Context, Result, anyhow, bail};
#[cfg(unix)]
use serde_json::json;

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

#[cfg_attr(not(unix), allow(dead_code))]
fn ack_deadline(startup_deadline: u64, now: u64) -> u64 {
    startup_deadline.min(now.saturating_add(20_000))
}

#[cfg_attr(not(unix), allow(dead_code))]
fn parse_listeners(output: &str) -> Result<String> {
    let addresses = output
        .lines()
        .filter(|line| line.starts_with('n'))
        .collect::<Vec<_>>();
    if addresses.len() != 1 {
        bail!("Expected one NSH loopback listener");
    }
    let address = addresses[0].strip_prefix('n').unwrap_or("");
    let port = address
        .strip_prefix("127.0.0.1:")
        .filter(|port| {
            !port.is_empty()
                && !port.starts_with('0')
                && port.len() <= 5
                && port.chars().all(|character| character.is_ascii_digit())
        })
        .and_then(|port| port.parse::<u16>().ok())
        .filter(|port| *port > 0)
        .ok_or_else(|| anyhow!("Expected one NSH loopback listener"))?;
    Ok(format!("http://127.0.0.1:{port}"))
}

fn run() -> Result<()> {
    let file =
        env::var("HONGGUO_LIVE_HANDSHAKE").context("Expected the live acceptance handshake")?;
    let nonce = env::var("HONGGUO_LIVE_NONCE").context("Expected the live acceptance handshake")?;
    let browser =
        env::var("HONGGUO_LIVE_BROWSER").context("Expected the live acceptance handshake")?;
    let deadline = env::var("HONGGUO_LIVE_DEADLINE")
        .context("Expected the live acceptance handshake")?
        .parse::<u64>()
        .context("Expected the live browser deadline")?;
    if deadline <= now_ms() {
        bail!("Expected the live browser deadline");
    }
    #[cfg(not(unix))]
    {
        let _ = (file, nonce, browser, deadline);
        bail!("The live browser wrapper requires a Unix host");
    }
    #[cfg(unix)]
    {
        let Some(parent) = rustix::process::getppid().map(rustix::process::Pid::as_raw_pid) else {
            bail!("Expected one NSH loopback listener");
        };
        let output = Command::new("lsof")
            .args([
                "-nP",
                "-a",
                "-p",
                &parent.to_string(),
                "-iTCP",
                "-sTCP:LISTEN",
                "-Fn",
            ])
            .output()
            .context("cannot inspect the NSH listener")?;
        if !output.status.success() {
            bail!("cannot inspect the NSH listener");
        }
        let listeners = String::from_utf8_lossy(&output.stdout);
        let origin = parse_listeners(&listeners)?;
        let request_path = PathBuf::from(format!("{file}.request.json"));
        let temporary = PathBuf::from(format!("{file}.request.tmp"));
        let request = serde_json::to_string(&json!({
            "nonce": nonce,
            "origin": origin,
            "nshPid": parent,
        }))?;
        // The parent bounds NSH's cold build/startup separately. Start the short,
        // fail-closed ACK wait only when the origin is ready to be announced.
        let deadline = ack_deadline(deadline, now_ms());
        fs::write(&temporary, request)
            .with_context(|| format!("cannot write {}", temporary.display()))?;
        fs::rename(&temporary, &request_path)
            .with_context(|| format!("cannot publish {}", request_path.display()))?;

        let ack_path = format!("{file}.ack.json");
        loop {
            if now_ms() >= deadline {
                bail!("Live browser origin handshake timed out");
            }
            match fs::read_to_string(&ack_path) {
                Ok(text) => {
                    let ack: serde_json::Value =
                        serde_json::from_str(&text).context("Origin ACK is not valid JSON")?;
                    if ack.get("nonce").and_then(serde_json::Value::as_str) != Some(nonce.as_str())
                        || ack.get("origin").and_then(serde_json::Value::as_str)
                            != Some(origin.as_str())
                    {
                        bail!("Origin ACK differs");
                    }
                    break;
                }
                Err(error) if error.kind() == io::ErrorKind::NotFound => {
                    thread::sleep(Duration::from_millis(25));
                }
                Err(error) => {
                    return Err(error).with_context(|| format!("cannot read {}", ack_path));
                }
            }
        }

        use std::os::unix::process::CommandExt;
        let error = Command::new(&browser).args(env::args_os().skip(1)).exec();
        Err(anyhow!("cannot exec browser {browser}: {error}"))
    }
}

fn main() {
    if let Err(error) = run() {
        eprintln!("{error:#}");
        std::process::exit(1);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn origin_ack_gets_a_short_budget_after_cold_host_startup() {
        let startup_deadline = 120_000;
        let wrapper_started = 65_000;
        assert_eq!(ack_deadline(startup_deadline, wrapper_started), 85_000);
        assert_eq!(ack_deadline(startup_deadline, 115_000), startup_deadline);
    }

    #[test]
    fn listener_parser_requires_one_exact_loopback_port() {
        assert_eq!(
            parse_listeners("p123\nn127.0.0.1:43210\n").unwrap(),
            "http://127.0.0.1:43210"
        );
        assert!(parse_listeners("").is_err());
        assert!(parse_listeners("n127.0.0.1:0\n").is_err());
        assert!(parse_listeners("n127.0.0.1:65536\n").is_err());
        assert!(parse_listeners("n0.0.0.0:43210\n").is_err());
        assert!(parse_listeners("n127.0.0.1:43210\nn127.0.0.1:43211\n").is_err());
    }
}
