use std::fs;
use std::time::Duration;

use anyhow::{Result, bail, ensure};
use regex::Regex;
use serde_json::{Value, json};

use super::remote::{
    InstallState, RemoteLayout, RemoteProjectSpec, RestorationReport, RestoreOptions,
    apply_profile, build_and_install, capture_device, finish_errors, hash_inputs, open_emulator,
    prepare_isolated_project, prepare_tsx_project, require_build_space,
    require_no_acceptance_packages, restore_device, validate_toolchain, write_restoration,
};
use crate::fixtures::{CalendarFixture, CalendarOptions, calendar_fixture};
use crate::process::write_json;

const APP_ID: &str = "dev.hongguo.calendaracceptance";
const PROJECT_NAME: &str = "calendar-remote-host";
const PROFILES: [(&str, &str, &str); 3] = [
    ("light", "no", "1.0"),
    ("dark", "yes", "1.0"),
    ("large-text", "yes", "1.3"),
];

fn parse_mode(args: &[String]) -> Result<String> {
    let mode = args.first().map(String::as_str).unwrap_or("prepare");
    if args.len() > 1 || !matches!(mode, "prepare" | "run") {
        bail!("Expected calendar-remote prepare|run");
    }
    Ok(mode.to_string())
}

/// Calendar acceptance is read-only and never touches playback, rankings or announced IDs.
pub fn verify_calendar_requests(fixture: &CalendarFixture) -> Result<Value> {
    ensure!(
        fixture.writes().is_empty(),
        "Calendar acceptance must not write business data"
    );
    ensure!(
        fixture.unknown().is_empty(),
        "Calendar acceptance made an unexpected request"
    );
    let boundary = Regex::new(r"/play/|/lists/rank|series_id=30[12]|series_id=311")?;
    ensure!(
        !fixture.reads().iter().any(|path| boundary.is_match(path)),
        "Calendar request boundary violated"
    );
    Ok(json!({
        "passed": true,
        "reads": fixture.reads().len(),
        "terminalReads": fixture.terminal_reads(),
        "method": "GET-only fixture rejects writes, playback, rankings and announced identities",
    }))
}

fn project_spec() -> RemoteProjectSpec<'static> {
    RemoteProjectSpec {
        project_name: PROJECT_NAME,
        app_id: APP_ID,
        label: "Calendar TV Acceptance",
        test_runner: "dev.hongguo.tv.CalendarAcceptance",
        android_test_sources: &["tooling/fixtures/calendar-tv"],
    }
}

fn pull_acceptance_files(
    emulator: &super::Emulator,
    app_id: &str,
    destination: &std::path::Path,
    name: &str,
) -> Result<()> {
    let external = format!("/sdcard/Android/data/{app_id}/files");
    let files = emulator.device(&["shell", "ls", &external])?;
    for file in files.split_whitespace().filter(|file| {
        file.ends_with(&format!("-{name}.png")) || file.ends_with(&format!("-{name}.json"))
    }) {
        emulator.device_run(&[
            "pull",
            &format!("{external}/{file}"),
            destination.join(file).to_string_lossy().as_ref(),
        ])?;
    }
    Ok(())
}

pub fn run(args: &[String]) -> Result<()> {
    let mode = parse_mode(args)?;
    validate_toolchain()?;
    let mut layout = RemoteLayout::new(PROJECT_NAME, APP_ID, "calendar-ui")?;
    let spec = project_spec();
    prepare_isolated_project(spec, &layout)?;
    let mut initial = calendar_fixture(CalendarOptions::default())?;
    layout.port = initial.port;
    prepare_tsx_project(spec, &layout, &initial.origin, false, false)?;
    if mode == "prepare" {
        initial.close();
        println!(
            "Prepared isolated Java-only host configuration: {}; no bundle/build/install performed",
            layout.project.display()
        );
        return Ok(());
    }

    let environment = super::tv_rust_environment()?;
    let emulator = open_emulator(&environment)?;
    require_no_acceptance_packages(&emulator, APP_ID)?;
    let initial_device = capture_device(&emulator)?;
    if initial_device.reverse.lines().any(|line| {
        line.split_whitespace()
            .any(|token| token == format!("tcp:{}", layout.port))
    }) {
        initial.close();
        bail!("Fixture reverse mapping already owned");
    }
    let inputs = hash_inputs(&[
        "packages/app/src/tv/CalendarContent.tsx",
        "packages/ui/theme.tv.json",
        "apps/tv/nsh.json",
        "apps/tv/focus.ts",
        "apps/tv/android/app/src/main/java/dev/hongguo/tv/MainActivity.java",
        "apps/tv/android/app/src/main/java/dev/hongguo/tv/TvRemote.java",
        "tooling/fixtures/calendar-tv/CalendarAcceptance.java",
        "tooling/xtask/src/fixtures/calendar.rs",
        "tooling/xtask/src/tv/calendar_remote.rs",
        "tooling/xtask/src/tv/remote.rs",
    ])?;
    let source_sha256 = inputs["packages/app/src/tv/CalendarContent.tsx"]
        .as_str()
        .unwrap_or("")
        .to_string();
    fs::create_dir_all(&layout.artifacts)?;
    println!(
        "Calendar real TV adapter artifacts: {}",
        layout.artifacts.display()
    );
    let mut fixture = Some(initial);
    let mut state = InstallState::default();
    let mut runs = Vec::new();
    let mut errors = Vec::new();
    let result: Result<()> = (|| {
        require_build_space(&layout.project)?;
        build_and_install(&layout, &emulator, &environment, &mut state)?;
        for (profile, night, font) in PROFILES {
            for long in [false, true] {
                if let Some(mut active) = fixture.take() {
                    active.close();
                }
                let active = calendar_fixture(CalendarOptions {
                    port: layout.port,
                    long_announcement: long,
                    ..CalendarOptions::default()
                })?;
                fixture = Some(active);
                apply_profile(&emulator, night, font)?;
                emulator.device_run(&["shell", "am", "force-stop", APP_ID])?;
                let name = format!("{profile}-{}", if long { "long" } else { "standard" });
                let directory = layout.artifacts.join(&name);
                fs::create_dir_all(&directory)?;
                let component = format!("{APP_ID}.test/dev.hongguo.tv.CalendarAcceptance");
                let report = emulator.instrument(
                    &[
                        "shell",
                        "am",
                        "instrument",
                        "-w",
                        "-e",
                        "appearance",
                        &name,
                        "-e",
                        "long",
                        if long { "true" } else { "false" },
                        &component,
                    ],
                    Some(Duration::from_secs(180)),
                )?;
                crate::process::write_text(
                    &directory.join("instrumentation.log"),
                    &(report.clone() + "\n"),
                )?;
                let active_fixture = fixture.as_ref().expect("active fixture");
                write_json(
                    &directory.join("requests.json"),
                    &json!(active_fixture.requests()),
                )?;
                pull_acceptance_files(&emulator, APP_ID, &directory, &name)?;
                let boundary = verify_calendar_requests(active_fixture);
                let mut record = json!({
                    "name": profile,
                    "profile": profile,
                    "night": night,
                    "font": font,
                    "long": long,
                    "sourceSha256": source_sha256,
                    "passed": report.contains("Calendar real TV adapter:") && !report.contains("FAIL "),
                    "requests": active_fixture.requests().len(),
                });
                runs.push(record.clone());
                let evidence = boundary?;
                ensure!(
                    record["passed"].as_bool() == Some(true),
                    "Calendar real TV adapter {name} failed"
                );
                write_json(&directory.join("request-assertions.json"), &evidence)?;
                record["passed"] = json!(true);
                if let Some(last) = runs.last_mut() {
                    *last = record;
                }
            }
        }
        Ok(())
    })();
    if let Err(error) = result {
        errors.push(format!("{error:#}"));
    }
    if let Some(active) = fixture.as_ref() {
        let _ = write_json(
            &layout.artifacts.join("last-requests.json"),
            &json!(active.requests()),
        );
    }
    if let Some(mut active) = fixture.take() {
        active.close();
    }
    let initial_value = serde_json::to_value(&initial_device)?;
    let reverse_port = state.reversed.then_some(layout.port);
    let (cleanup, restore_errors, restored) = restore_device(
        &emulator,
        &initial_device,
        RestoreOptions {
            app_id: APP_ID,
            state,
            reverse_port,
            artifacts: &layout.artifacts,
            failed: !errors.is_empty(),
        },
    );
    errors.extend(restore_errors);
    let runs_value = json!(runs);
    write_restoration(
        &layout.artifacts,
        RestorationReport {
            scope: "Isolated API34 emulator APK reusing production MainActivity/TvRemote Java and shared TSX; GET fixture; API26-29 opt-in selection uses synthetic accessibility nodes only, no older-API runtime, native core, independent business or physical TV claim",
            serial: emulator.serial(),
            inputs: &inputs,
            initial: &initial_value,
            restored: &restored,
            runs: &runs_value,
            cleanup: &cleanup,
            errors: &errors,
        },
    )?;
    finish_errors(
        errors,
        "Calendar real-adapter acceptance or restoration failed",
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_remote_mode_strictly() {
        assert_eq!(parse_mode(&[]).unwrap(), "prepare");
        assert_eq!(parse_mode(&["run".to_string()]).unwrap(), "run");
        assert!(parse_mode(&["run".to_string(), "extra".to_string()]).is_err());
        assert!(parse_mode(&["invalid".to_string()]).is_err());
    }

    #[test]
    fn request_boundary_rejects_writes_and_playback_reads() {
        let mut fixture = calendar_fixture(CalendarOptions::default()).unwrap();
        let client = reqwest::blocking::Client::new();
        let ok = client
            .get(format!("{}/api/v1/lists/calendar", fixture.origin))
            .send()
            .unwrap();
        assert_eq!(ok.status().as_u16(), 200);
        assert!(verify_calendar_requests(&fixture).is_ok());
        let write = client
            .post(format!("{}/api/v1/library/session", fixture.origin))
            .json(&json!({ "owner_id": "" }))
            .send()
            .unwrap();
        assert_eq!(write.status().as_u16(), 405);
        assert!(verify_calendar_requests(&fixture).is_err());
        fixture.close();
    }
}
