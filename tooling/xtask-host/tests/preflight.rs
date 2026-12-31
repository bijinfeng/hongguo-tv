//! Integration coverage for tool preflight boundaries.

#![cfg(unix)]
#![allow(clippy::disallowed_methods)] // The integration boundary must spawn the real host binary.

use std::fs;
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::process::Command;

use tempfile::tempdir;

fn write_executable(path: &Path, body: &str) {
    fs::write(path, body).expect("fixture script");
    let mut permissions = fs::metadata(path).expect("fixture metadata").permissions();
    permissions.set_mode(0o755);
    fs::set_permissions(path, permissions).expect("fixture permissions");
}

fn run_xtask(tool_dir: &Path, log: &Path, args: &[&str]) -> std::process::Output {
    Command::new(env!("CARGO_BIN_EXE_xtask-host"))
        .args(args)
        .env("XTASK_TOOL_DIR", tool_dir)
        .env("HOME", tool_dir)
        .env("NSH_BIN", tool_dir.join("nsh"))
        .env("PATH", tool_dir)
        .env("XTASK_PREFLIGHT_CARGO_LOG", log)
        .env_remove("CARGO_HOME")
        .env_remove("RUSTUP_HOME")
        .env("XTASK_PREFLIGHT_NSH_LOG", log.with_extension("nsh"))
        .output()
        .expect("run xtask-host")
}

fn fixture_tools() -> (tempfile::TempDir, PathBuf) {
    let directory = tempdir().expect("fixture directory");
    let tool_dir = directory.path().join("bin");
    fs::create_dir(&tool_dir).expect("tool directory");
    write_executable(
        &tool_dir.join("nsh"),
        "#!/bin/sh\nprintf '%s\\n' \"$*\" >> \"$XTASK_PREFLIGHT_NSH_LOG\"\nprintf 'nsh 0.0.0\\n'\n",
    );
    write_executable(
        &tool_dir.join("cargo"),
        "#!/bin/sh\nprintf '%s\\n' \"$*\" >> \"$XTASK_PREFLIGHT_CARGO_LOG\"\nexit 0\n",
    );
    (directory, tool_dir)
}

#[test]
fn wrong_nsh_version_prevents_check_build_and_mixed_test_from_running_cargo() {
    let (directory, tool_dir) = fixture_tools();
    let log = directory.path().join("cargo.log");
    let expected_version =
        fs::read_to_string(Path::new(env!("CARGO_MANIFEST_DIR")).join("../../.nsh-version"))
            .expect("repository NSH version");
    let expected_error = format!("Expected NSH {}", expected_version.trim());
    for args in [
        ["check", "--target", "desktop"].as_slice(),
        ["build", "--target", "desktop"].as_slice(),
        ["test"].as_slice(),
    ] {
        let output = run_xtask(&tool_dir, &log, args);
        assert!(!output.status.success(), "{args:?} unexpectedly passed");
        let stderr = String::from_utf8_lossy(&output.stderr);
        assert!(
            stderr.contains(&expected_error),
            "{args:?} failed for the wrong reason: {stderr}"
        );
        assert!(
            !log.exists() || fs::read_to_string(&log).expect("cargo log").is_empty(),
            "{args:?} invoked cargo before NSH preflight"
        );
    }
}

#[test]
fn rust_only_test_skips_nsh_and_enters_both_rust_suites() {
    let (directory, tool_dir) = fixture_tools();
    let log = directory.path().join("cargo.log");
    let output = run_xtask(&tool_dir, &log, &["test", "--rust"]);
    assert!(
        output.status.success(),
        "test --rust failed: {}",
        String::from_utf8_lossy(&output.stderr)
    );
    assert!(!directory.path().join("nsh.log").exists());
    let commands = fs::read_to_string(&log).expect("cargo log");
    assert_eq!(commands.lines().count(), 2);
    assert!(
        commands
            .lines()
            .any(|line| line.contains("test --locked --workspace --all-targets"))
    );
    assert!(
        commands
            .lines()
            .any(|line| line.contains("test --locked --workspace --doc"))
    );
}
