use std::fs;
use std::io::Read;
use std::net::{SocketAddr, TcpStream};
use std::path::Path;
use std::sync::Arc;
use std::time::Duration;

use anyhow::{Context, Result, anyhow, bail};
use rusqlite::{Connection, OpenFlags};
use serde_json::{Value, json};

use super::{
    Emulator, android_sdk, executable_name, font_scale_restore_args, package_tv_for_acceptance,
    parse_night_mode, read_json, root, sha256_file, tv_acceptance_profiles, tv_api_level_with,
    tv_host_environment, write_json,
};
use crate::process::{AcceptanceOptions, acceptance_command, capture};

const APP_ID: &str = "dev.hongguo.tv";

struct BusinessArgs {
    suite: String,
    profile: String,
}

fn parse_args(args: &[String]) -> Result<BusinessArgs> {
    let mut suite = "playback".to_string();
    let mut suite_set = false;
    let mut profile = None;
    let mut index = 0;
    while index < args.len() {
        match args[index].as_str() {
            "--profile" => {
                let value = args
                    .get(index + 1)
                    .filter(|value| !value.starts_with("--"))
                    .ok_or_else(|| anyhow!("Expected a value after --profile"))?;
                if !["standard", "all", "light", "dark", "large-text"].contains(&value.as_str()) {
                    bail!(
                        "Expected business [playback|settings] [--profile standard|all|light|dark|large-text]"
                    );
                }
                profile = Some(value.clone());
                index += 2;
            }
            value if value.starts_with('-') => bail!("Unknown option {value}"),
            value => {
                if suite_set {
                    bail!("Expected business [playback|settings]");
                }
                if !["playback", "settings"].contains(&value) {
                    bail!("Expected business [playback|settings]");
                }
                suite = value.to_string();
                suite_set = true;
                index += 1;
            }
        }
    }
    let profile = profile.unwrap_or_else(|| {
        if suite == "playback" {
            "light".to_string()
        } else {
            "standard".to_string()
        }
    });
    Ok(BusinessArgs { suite, profile })
}

fn independent(emulator: &Emulator) -> Result<()> {
    if !emulator.device(&["reverse", "--list"])?.is_empty() {
        bail!("Native acceptance requires an empty adb reverse list; preserve existing rules.");
    }
    let address = SocketAddr::from(([127, 0, 0, 1], 18997));
    match TcpStream::connect_timeout(&address, Duration::from_millis(1500)) {
        Ok(_) => bail!("Stop the computer API on port 18997."),
        Err(error) if error.kind() == std::io::ErrorKind::ConnectionRefused => Ok(()),
        Err(_) => bail!("Cannot verify that computer API is stopped."),
    }
}

fn instrument(
    emulator: &Emulator,
    environment: &[(String, String)],
    artifacts: &Path,
    phase: &str,
    appearance: &str,
) -> Result<()> {
    independent(emulator)?;
    let external = format!("/sdcard/Android/data/{APP_ID}/files");
    emulator.device(&["shell", "mkdir", "-p", &external])?;
    let settings = matches!(phase, "settings" | "settings-accessibility");
    let screens: &[&str] = if settings {
        &[
            "about-top",
            "about-end",
            "playback",
            "appearance",
            "return",
            "failure",
        ]
    } else if phase == "watch" {
        &[
            "search",
            "detail",
            "paused",
            "next",
            "return",
            "history",
            "failure",
            "playback-error-1",
            "playback-error-2",
        ]
    } else {
        &[
            "home",
            "detail",
            "paused",
            "failure",
            "playback-error-1",
            "playback-error-2",
        ]
    };
    let expected = screens
        .iter()
        .flat_map(|screen| {
            ["png", "json"]
                .map(move |extension| format!("native-{phase}-{screen}-{appearance}.{extension}"))
        })
        .collect::<Vec<_>>();
    let old = emulator
        .device(&["shell", "ls", &external])?
        .split_whitespace()
        .filter(|file| expected.iter().any(|item| item == file))
        .map(str::to_string)
        .collect::<Vec<_>>();
    for file in old {
        emulator.device_run(&["shell", "rm", &format!("{external}/{file}")])?;
    }
    let component = format!("{APP_ID}.test/{APP_ID}.T0Acceptance");
    let args = [
        "-s",
        emulator.serial(),
        "shell",
        "am",
        "instrument",
        "-w",
        "-e",
        "suite",
        "native-business",
        "-e",
        "phase",
        phase,
        "-e",
        "appearance",
        appearance,
        &component,
    ];
    let report = acceptance_command(
        emulator.adb(),
        &args,
        AcceptanceOptions {
            cwd: Some(root().to_path_buf()),
            env: environment.to_vec(),
            timeout: Some(Duration::from_secs(180)),
            on_output: Some(Arc::new(|chunk: &[u8]| {
                use std::io::Write;
                let _ = std::io::stdout().write_all(chunk);
            })),
        },
        None,
    )?;
    write_json(
        &artifacts.join(format!("{phase}-{appearance}.log")),
        &Value::String(report.clone() + "\n"),
    )
    .ok();
    let files = emulator
        .device(&["shell", "ls", &external])?
        .split_whitespace()
        .filter(|file| expected.iter().any(|item| item == file))
        .map(str::to_string)
        .collect::<Vec<_>>();
    for file in files {
        emulator.device_run(&[
            "pull",
            &format!("{external}/{file}"),
            artifacts.join(&file).to_string_lossy().as_ref(),
        ])?;
    }
    if !native_report_ok(phase, &report) {
        bail!("{appearance} native {phase} acceptance failed");
    }
    Ok(())
}

fn native_report_ok(phase: &str, report: &str) -> bool {
    let count = match phase {
        "settings" | "settings-accessibility" | "watch" => 18,
        _ => 7,
    };
    let expected = format!("TV native business {phase}: {count} checks passed");
    report.contains(&expected) && !report.contains("FAIL ")
}

fn durable(
    emulator: &Emulator,
    environment: &[(String, String)],
    artifacts: &Path,
    appearance: &str,
    phase: &str,
) -> Result<()> {
    let external = format!("/sdcard/Android/data/{APP_ID}/files");
    if emulator
        .device(&["shell", "ps", "-A", "-o", "NAME"])?
        .split_whitespace()
        .any(|name| name == APP_ID)
    {
        bail!("Native process still running before snapshot");
    }
    let state: Value = serde_json::from_str(&emulator.device(&[
        "shell",
        "cat",
        &format!("{external}/native-state-{appearance}.json"),
    ])?)
    .context("Native viewing state is invalid")?;
    let state_episode = state.get("episode").and_then(Value::as_u64);
    let state_position = state.get("position").and_then(Value::as_f64);
    if state_episode != Some(2)
        || state_position.is_none_or(|position| position < 20.0 || position.fract() != 0.0)
    {
        bail!("Native viewing state is invalid");
    }
    let state_position = state_position.unwrap_or(0.0);
    let directory = tempfile::Builder::new()
        .prefix(&format!("sqlite-{appearance}-{phase}-"))
        .tempdir_in(artifacts)?;
    let private_dir = format!("files/nsh/{APP_ID}");
    let files = emulator
        .device(&["shell", "run-as", APP_ID, "ls", &private_dir])?
        .split_whitespace()
        .map(str::to_string)
        .collect::<Vec<_>>();
    if !files.iter().any(|name| name == "guest.sqlite3") {
        bail!("Native database is missing");
    }
    for name in ["guest.sqlite3", "guest.sqlite3-wal", "guest.sqlite3-shm"] {
        if !files.iter().any(|file| file == name) {
            continue;
        }
        let output = capture(
            emulator.adb(),
            &[
                "-s",
                emulator.serial(),
                "exec-out",
                "run-as",
                APP_ID,
                "cat",
                &format!("{private_dir}/{name}"),
            ],
            root(),
            environment,
        )?;
        if !output.status.success() {
            bail!("Cannot copy native {name}");
        }
        fs::write(directory.path().join(name), output.stdout)?;
    }
    let connection = Connection::open_with_flags(
        directory.path().join("guest.sqlite3"),
        OpenFlags::SQLITE_OPEN_READ_ONLY,
    )?;
    let mut statement =
        connection.prepare("SELECT entry_json FROM history ORDER BY last_played_at DESC")?;
    let rows = statement.query_map([], |row| row.get::<_, String>(0))?;
    let mut entries = Vec::new();
    for row in rows {
        entries.push(serde_json::from_str::<Value>(&row?)?);
    }
    let title = state.get("title").and_then(Value::as_str).unwrap_or("");
    let saved = entries.into_iter().find(|entry| {
        entry.pointer("/drama/title").and_then(Value::as_str) == Some(title)
            && entry.get("episode").and_then(Value::as_u64) == Some(2)
    });
    let saved = saved
        .ok_or_else(|| anyhow!("SQLite does not retain the observed second-episode checkpoint"))?;
    let saved_position = saved
        .get("position")
        .and_then(Value::as_f64)
        .unwrap_or(-1.0);
    if saved
        .get("completed")
        .and_then(Value::as_bool)
        .unwrap_or(false)
        || saved_position < state_position
        || (phase == "watch" && saved_position >= state_position + 2.0)
    {
        bail!("SQLite does not retain the observed second-episode checkpoint");
    }
    write_json(
        &artifacts.join(format!("checkpoint-{appearance}-{phase}.json")),
        &json!({ "observed": state, "stored": saved }),
    )?;
    println!("PASS native SQLite {appearance}/{phase}: episode 2, position {saved_position}");
    Ok(())
}

fn zip_entry(archive: &Path, name: &str) -> Result<Vec<u8>> {
    let file = fs::File::open(archive)?;
    let mut zip = zip::ZipArchive::new(file)?;
    let mut entry = zip.by_name(name)?;
    let mut bytes = Vec::new();
    entry.read_to_end(&mut bytes)?;
    Ok(bytes)
}

pub fn run(args: &[String]) -> Result<()> {
    let parsed = parse_args(args)?;
    let suite = parsed.suite;
    let profiles = tv_acceptance_profiles(&parsed.profile, false)?;
    let environment = tv_host_environment()?;
    let api = tv_api_level_with(&environment)?;
    let adb = android_sdk(&environment)
        .join("platform-tools")
        .join(executable_name("adb"));
    let emulator = super::tv_emulator(
        &adb,
        "Start exactly one Android TV emulator.",
        &environment,
        None,
    )?;
    let features = emulator.device(&["shell", "pm", "list", "features"])?;
    let device_api = emulator.device(&["shell", "getprop", "ro.build.version.sdk"])?;
    if !features.contains("android.software.leanback_only") || device_api != api {
        bail!("Requires the pinned TV API {api} emulator.");
    }
    let artifacts = root().join(if suite == "settings" {
        "artifacts/native-settings-tv"
    } else {
        "artifacts/playback/native-business-tv"
    });
    fs::create_dir_all(&artifacts)?;
    let runtime_path = root().join("apps/tv/runtime.generated.json");
    let previous_runtime = fs::read(&runtime_path)?;
    let original_mode = parse_night_mode(&emulator.device(&["shell", "cmd", "uimode", "night"])?)?;
    let original_scale = emulator.device(&["shell", "settings", "get", "system", "font_scale"])?;
    let external = format!("/sdcard/Android/data/{APP_ID}/files");
    let mut errors = Vec::new();
    let mut app_touched = false;
    let mut appearance_touched = false;
    let mut runtime_touched = false;
    let result: Result<()> = (|| {
        independent(&emulator)?;
        runtime_touched = true;
        package_tv_for_acceptance("native", None)?;
        if read_json(&runtime_path)?
            .get("mode")
            .and_then(Value::as_str)
            != Some("native")
        {
            bail!("Expected native runtime");
        }
        super::run_tv_gradle(
            &[
                "--no-daemon".to_string(),
                "assembleDebugAndroidTest".to_string(),
                "lintDebug".to_string(),
            ],
            &root().join("apps/tv/android"),
            &environment,
            Some(Duration::from_secs(1800)),
        )?;
        let metadata = read_json(&root().join("apps/tv/nsh.json"))?;
        let name = metadata
            .get("name")
            .and_then(Value::as_str)
            .ok_or_else(|| anyhow!("apps/tv/nsh.json is missing name"))?;
        let apk = root().join("apps/tv/.nsh/out").join(format!("{name}.apk"));
        app_touched = true;
        emulator.device_run(&["install", "-r", apk.to_string_lossy().as_ref()])?;
        let test_apk = root().join(
            "apps/tv/android/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk",
        );
        emulator.device_run(&["install", "-r", test_apk.to_string_lossy().as_ref()])?;
        let installed = emulator
            .device(&["shell", "pm", "path", APP_ID])?
            .strip_prefix("package:")
            .unwrap_or("")
            .to_string();
        let digest = sha256_file(&apk)?;
        if emulator
            .device(&["shell", "sha256sum", &installed])?
            .split_whitespace()
            .next()
            != Some(digest.as_str())
        {
            bail!("Installed APK does not match current native package");
        }
        let bundle = root().join("apps/tv/.nsh/out/bundle.nshc");
        let packed = zip_entry(&apk, "assets/nsh/bundle.nshc")?;
        if sha256_bytes(&packed) != sha256_file(&bundle)? {
            bail!("Native APK bytecode is stale");
        }
        write_json(
            &artifacts.join("installed-native.json"),
            &json!({
                "serial": emulator.serial(),
                "api": api.parse::<u32>().unwrap_or(0),
                "apkSha256": digest,
                "bundleSha256": sha256_bytes(&packed),
                "runtime": "native",
                "computerApi": "stopped",
                "reverse": emulator.device(&["reverse", "--list"])?,
            }),
        )?;
        for (appearance, night, font_scale) in profiles {
            appearance_touched = true;
            emulator.device_run(&["shell", "cmd", "uimode", "night", night])?;
            emulator.device_run(&[
                "shell",
                "settings",
                "put",
                "system",
                "font_scale",
                font_scale,
            ])?;
            emulator.device_run(&["shell", "am", "force-stop", APP_ID])?;
            let phases = if suite == "settings" {
                vec!["settings", "settings-accessibility"]
            } else {
                vec!["watch", "resume"]
            };
            for phase in phases {
                let phase_result =
                    instrument(&emulator, &environment, &artifacts, phase, appearance);
                if let Err(error) = phase_result {
                    if suite != "settings" {
                        return Err(error);
                    }
                    errors.push(format!("{appearance}/{phase}: {error:#}"));
                }
                let _ = emulator.device_run(&["shell", "am", "force-stop", APP_ID]);
                if suite == "playback" && errors.is_empty() {
                    durable(&emulator, &environment, &artifacts, appearance, phase)?;
                }
            }
        }
        independent(&emulator)?;
        Ok(())
    })();
    if let Err(error) = result {
        errors.push(format!("{error:#}"));
    }
    if app_touched && let Err(error) = emulator.device_run(&["shell", "am", "force-stop", APP_ID]) {
        errors.push(format!("stop-app: {error:#}"));
    }
    if appearance_touched {
        if let Err(error) =
            emulator.device_run(&["shell", "cmd", "uimode", "night", &original_mode])
        {
            errors.push(format!("night: {error:#}"));
        }
        let restore = font_scale_restore_args(&original_scale);
        let refs = restore.iter().map(String::as_str).collect::<Vec<_>>();
        if let Err(error) = emulator.device_run(&refs) {
            errors.push(format!("font: {error:#}"));
        }
    }
    if runtime_touched && let Err(error) = fs::write(&runtime_path, &previous_runtime) {
        errors.push(format!("runtime: {error:#}"));
    }
    let _ = external;
    if errors.len() == 1 {
        bail!("{}", errors[0]);
    }
    if !errors.is_empty() {
        bail!(
            "Native acceptance and cleanup failed:\n{}",
            errors.join("\n")
        );
    }
    Ok(())
}

fn sha256_bytes(bytes: &[u8]) -> String {
    use sha2::{Digest, Sha256};
    Sha256::digest(bytes)
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn native_settings_report_requires_every_remote_traversal_check() {
        for phase in ["settings", "settings-accessibility"] {
            let complete = format!("TV native business {phase}: 18 checks passed");
            assert!(native_report_ok(phase, &complete));
            assert!(!native_report_ok(
                phase,
                &format!("TV native business {phase}: 17 checks passed")
            ));
            assert!(!native_report_ok(
                phase,
                &format!("{complete}\nFAIL category return")
            ));
        }
        assert!(native_report_ok(
            "watch",
            "TV native business watch: 18 checks passed"
        ));
        assert!(native_report_ok(
            "resume",
            "TV native business resume: 7 checks passed"
        ));
    }

    #[test]
    fn business_suite_arguments_are_strict() {
        assert_eq!(parse_args(&[]).unwrap().suite, "playback");
        assert_eq!(parse_args(&[]).unwrap().profile, "light");
        assert_eq!(
            parse_args(&["settings".to_string()]).unwrap().suite,
            "settings"
        );
        assert_eq!(
            parse_args(&["settings".to_string()]).unwrap().profile,
            "standard"
        );
        assert!(
            parse_args(&[
                "playback".to_string(),
                "--profile".to_string(),
                "standard".to_string()
            ])
            .is_ok()
        );
        assert!(parse_args(&["bogus".to_string()]).is_err());
        assert!(parse_args(&["playback".to_string(), "extra".to_string()]).is_err());
        assert!(
            parse_args(&[
                "playback".to_string(),
                "--profile".to_string(),
                "huge".to_string()
            ])
            .is_err()
        );
    }
}
