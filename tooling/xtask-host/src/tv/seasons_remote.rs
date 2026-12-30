use std::fs;
use std::time::Duration;

use anyhow::{Result, anyhow, bail, ensure};
use regex::Regex;
use serde_json::{Value, json};
use url::Url;

use super::remote::{
    InstallState, RemoteLayout, RemoteProjectSpec, RestorationReport, RestoreOptions,
    apply_profile, build_and_install, capture_device, finish_errors, hash_inputs, open_emulator,
    prepare_isolated_project, prepare_tsx_project, require_build_space,
    require_no_acceptance_packages, restore_device, validate_toolchain, write_restoration,
};
use crate::fixtures::{
    FixtureQueue, FixtureRequest, SeasonsFixture, seasons_fixture, seasons_fixture_on,
};
use crate::process::write_json;

const APP_ID: &str = "dev.hongguo.seasonsacceptance";
const PROJECT_NAME: &str = "seasons-remote-host";
const SUITES: [&str; 3] = ["details", "mismatch", "player-browse"];

#[derive(Clone, Debug, Eq, PartialEq)]
struct Options {
    mode: String,
    suite: String,
    profile: String,
}

fn parse_options(args: &[String]) -> Result<Options> {
    let message = "Expected prepare|run [--suite all|details|mismatch|player-browse] [--profile standard|all|light|dark|large-text|extra-large-text]";
    let mode = args
        .first()
        .map(String::as_str)
        .ok_or_else(|| anyhow!("{message}"))?;
    if !matches!(mode, "prepare" | "run") {
        bail!("{message}");
    }
    let mut suite = None;
    let mut profile = None;
    let mut index = 1;
    while index < args.len() {
        let flag = args[index].as_str();
        let value = args
            .get(index + 1)
            .filter(|value| !value.starts_with("--"))
            .ok_or_else(|| anyhow!("{message}"))?;
        match flag {
            "--suite" if suite.is_none() => suite = Some(value.clone()),
            "--profile" if profile.is_none() => profile = Some(value.clone()),
            _ => bail!("{message}"),
        }
        index += 2;
    }
    let suite = suite.unwrap_or_else(|| "all".to_string());
    let profile = profile.unwrap_or_else(|| "standard".to_string());
    if !["all", "details", "mismatch", "player-browse"].contains(&suite.as_str()) {
        bail!("Unknown seasons suite");
    }
    if ![
        "standard",
        "all",
        "light",
        "dark",
        "large-text",
        "extra-large-text",
    ]
    .contains(&profile.as_str())
    {
        bail!("Unknown seasons profile");
    }
    Ok(Options {
        mode: mode.to_string(),
        suite,
        profile,
    })
}

fn parse_url(value: &str) -> Result<Url> {
    Url::parse(&format!("http://fixture{value}"))
        .map_err(|error| anyhow!("invalid fixture URL {value}: {error}"))
}

fn query_get(url: &Url, name: &str) -> Option<String> {
    url.query_pairs().find_map(|(key, value)| {
        if key == name {
            Some(value.into_owned())
        } else {
            None
        }
    })
}

fn query_has(url: &Url, name: &str) -> bool {
    url.query_pairs().any(|(key, _)| key == name)
}

fn reads(requests: &[FixtureRequest], path: &str, id: Option<&str>) -> Vec<FixtureRequest> {
    requests
        .iter()
        .filter(|entry| {
            parse_url(&entry.url).is_ok_and(|url| {
                url.path() == path
                    && id.is_none_or(|id| query_get(&url, "series_id").as_deref() == Some(id))
            })
        })
        .cloned()
        .collect()
}

fn details(requests: &[FixtureRequest], id: &str) -> Vec<FixtureRequest> {
    reads(requests, "/api/v1/series/detail", Some(id))
}

fn write_path(entry: &FixtureRequest) -> Option<String> {
    parse_url(&entry.url).ok().map(|url| url.path().to_string())
}

/// Server evidence is required in addition to the real adapter's native assertions.
pub fn verify_season_requests(fixture: &SeasonsFixture, suite: &str) -> Result<Value> {
    ensure!(
        ["details", "mismatch", "player-browse"].contains(&suite),
        "Unknown series suite"
    );
    ensure!(fixture.unknown().is_empty(), "Unexpected fixture traffic");
    let requests = fixture.requests();
    let writes = fixture.writes();
    ensure!(
        !details(&requests, "101").is_empty(),
        "Original detail must load"
    );
    ensure!(
        details(&requests, "301").is_empty(),
        "Upcoming selection must not read detail"
    );
    ensure!(
        details(&requests, "401").is_empty(),
        "Unavailable selection must not read detail"
    );
    for read in reads(&requests, "/api/v1/series/detail", None) {
        let url = parse_url(&read.url)?;
        ensure!(
            query_has(&url, "content_type"),
            "Detail read must include content_type"
        );
        ensure!(
            query_get(&url, "content_type").as_deref() == Some(""),
            "Detail read content_type must be empty"
        );
    }
    ensure!(
        reads(&requests, "/api/v1/series/next-season", None).is_empty(),
        "Browsing is not an ended event"
    );
    let search_writes = writes
        .iter()
        .filter(|row| write_path(row).as_deref() == Some("/api/v1/search/history"))
        .collect::<Vec<_>>();
    ensure!(
        search_writes.len() == 1,
        "Only the explicit search may change recent search"
    );
    ensure!(
        search_writes[0].body == Some(json!({ "action": "add", "query": "story" })),
        "Search history body must match the explicit search"
    );
    let media = reads(&requests, "/api/v1/play/info", None);
    if suite == "player-browse" {
        let identities = media
            .iter()
            .map(|entry| {
                let url = parse_url(&entry.url)?;
                Ok((
                    query_get(&url, "series_id").unwrap_or_default(),
                    query_get(&url, "vid").unwrap_or_default(),
                ))
            })
            .collect::<Result<Vec<_>>>()?;
        ensure!(
            identities
                == vec![
                    ("101".to_string(), "1001".to_string()),
                    ("201".to_string(), "2001".to_string())
                ],
            "Only two confirmed episodes may prepare media"
        );
        let detail_201 = details(&requests, "201");
        ensure!(
            detail_201.len() == 1,
            "Browsing detail is cached within the player"
        );
        let first_media = media[0].index.unwrap_or(0);
        let detail_index = detail_201[0].index.unwrap_or(0);
        let second_media = media[1].index.unwrap_or(0);
        ensure!(
            first_media < detail_index && detail_index < second_media,
            "Player detail must be cached between media preparations"
        );
        ensure!(
            writes
                .iter()
                .any(|row| write_path(row).as_deref() == Some("/api/v1/library/operation")),
            "Actual playback must checkpoint progress"
        );
    } else {
        let since = search_writes[0].index.unwrap_or(0) + 1;
        fixture.assert_read_only_since(since)?;
        ensure!(
            writes.len() == 1,
            "Browsing may only save the explicit search"
        );
        ensure!(
            !requests
                .iter()
                .any(|row| row.url.contains("/play/") || row.url.contains("/minireel-proxy/")),
            "Browsing must not prepare media"
        );
        ensure!(media.is_empty(), "Browsing must not prepare media");
        let detail_201 = details(&requests, "201");
        ensure!(
            detail_201.len() == 2,
            "Retry repeats one failed or rejected detail"
        );
        ensure!(
            detail_201[0].url == detail_201[1].url,
            "Retry must keep the exact detail URL"
        );
        ensure!(
            detail_201[0].status == Some(if suite == "details" { 503 } else { 200 }),
            "Initial detail response differs from the suite fault"
        );
        ensure!(
            detail_201[1].status == Some(200),
            "Retry detail must succeed"
        );
    }
    for write in &writes {
        let path = write_path(write).unwrap_or_default();
        ensure!(
            [
                "/api/v1/library/session",
                "/api/v1/library/operation",
                "/api/v1/play/release",
                "/api/v1/search/history",
            ]
            .contains(&path.as_str()),
            "Unexpected write path {path}"
        );
        if path == "/api/v1/library/session" {
            ensure!(suite == "player-browse", "Session write is player-only");
            ensure!(
                write.body == Some(json!({ "owner_id": "" })),
                "Session write must use the guest owner"
            );
        }
        if path == "/api/v1/library/operation" {
            ensure!(suite == "player-browse", "Library operation is player-only");
            let body = write
                .body
                .as_ref()
                .ok_or_else(|| anyhow!("Progress write is missing its body"))?;
            ensure!(
                body.get("action").and_then(Value::as_str) == Some("progress"),
                "Library operation must checkpoint progress"
            );
            ensure!(
                body.get("owner_id")
                    .and_then(Value::as_str)
                    .is_none_or(|value| value.is_empty()),
                "Progress owner must be the guest"
            );
            ensure!(
                body.get("completed")
                    .and_then(Value::as_bool)
                    .is_none_or(|value| !value),
                "Paused first episodes must not finish"
            );
            let series = body.pointer("/drama/series_id").and_then(Value::as_str);
            let video = body.get("video_id").and_then(Value::as_str);
            ensure!(
                matches!(
                    (series, video),
                    (Some("101"), Some("1001")) | (Some("201"), Some("2001"))
                ),
                "Progress must match the exact episode identity"
            );
            ensure!(
                body.pointer("/drama/episodes").is_none(),
                "History must remain compact"
            );
        }
    }
    Ok(json!({
        "suite": suite,
        "passed": true,
        "requests": requests.len(),
        "preparations": media.len(),
        "method": "Strict synthetic fixture plus native DPAD, media identity and unchanged browsing-history snapshots",
    }))
}

fn project_spec() -> RemoteProjectSpec<'static> {
    RemoteProjectSpec {
        project_name: PROJECT_NAME,
        app_id: APP_ID,
        label: "Seasons TV Acceptance",
        test_runner: "dev.hongguo.tv.SeasonsAcceptance",
        android_test_sources: &["tooling/fixtures/seasons-tv"],
    }
}

fn selected_suites(selected: &str) -> Vec<&str> {
    if selected == "all" {
        SUITES.to_vec()
    } else {
        vec![selected]
    }
}

fn selected_profiles(selected: &str) -> Result<Vec<(&'static str, &'static str, &'static str)>> {
    super::tv_acceptance_profiles(selected, true)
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
    let options = parse_options(args)?;
    validate_toolchain()?;
    let mut layout = RemoteLayout::new(PROJECT_NAME, APP_ID, "seasons-ui")?;
    let spec = project_spec();
    prepare_isolated_project(spec, &layout)?;
    let mut initial = seasons_fixture()?;
    layout.port = initial.port;
    prepare_tsx_project(spec, &layout, &initial.origin, true, false)?;
    if options.mode == "prepare" {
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
        "packages/app/src/index.tsx",
        "packages/app/src/tv/Detail.tsx",
        "packages/app/src/tv/Player.tsx",
        "packages/app/src/shared/player/session.ts",
        "packages/app/src/pages/player/PlayerMedia.tsx",
        "packages/app/src/pages/player/media-session.ts",
        "packages/app/src/seasons.ts",
        "packages/app/src/season-detail.ts",
        "packages/app/src/tv/SeasonPicker.tsx",
        "packages/app/src/shared/season-selection.ts",
        "packages/ui/src/tv/season-choice.tsx",
        "packages/ui/src/card-controls.tsx",
        "packages/ui/src/foundation.ts",
        "packages/ui/theme.tv.json",
        "tooling/fixtures/seasons-tv/SeasonsAcceptance.java",
        "apps/tv/focus.ts",
        "apps/tv/android/app/src/main/java/dev/hongguo/tv/MainActivity.java",
        "apps/tv/android/app/src/main/java/dev/hongguo/tv/TvRemote.java",
        "tooling/xtask/src/fixtures/seasons.rs",
        "tooling/xtask/src/tv/seasons_remote.rs",
        "tooling/xtask/src/tv/remote.rs",
    ])?;
    let source_sha256 = inputs["packages/app/src/tv/Detail.tsx"]
        .as_str()
        .unwrap_or("")
        .to_string();
    fs::create_dir_all(&layout.artifacts)?;
    println!(
        "Seasons real TV adapter artifacts: {}",
        layout.artifacts.display()
    );
    let mut fixture = Some(initial);
    let mut state = InstallState::default();
    let mut runs = Vec::new();
    let mut errors = Vec::new();
    let result: Result<()> = (|| {
        require_build_space(&layout.project)?;
        build_and_install(&layout, &emulator, &environment, &mut state)?;
        let pattern = Regex::new(r"Seasons real TV adapter: \d+ checks passed")?;
        for (profile, night, font) in selected_profiles(&options.profile)? {
            for suite in selected_suites(&options.suite) {
                if let Some(mut active) = fixture.take() {
                    active.close();
                }
                let mut active = seasons_fixture_on(layout.port)?;
                if suite == "details" {
                    active.queue(FixtureQueue::new("detail", "201").status(503))?;
                }
                if suite == "mismatch" {
                    let mut wrong = active
                        .dramas()
                        .get("201")
                        .cloned()
                        .ok_or_else(|| anyhow!("Missing season fixture drama 201"))?;
                    wrong
                        .as_object_mut()
                        .ok_or_else(|| anyhow!("Season fixture drama is not an object"))?
                        .insert("series_id".to_string(), json!("999"));
                    active.queue(FixtureQueue::new("detail", "201").data(wrong))?;
                }
                let origin = active.origin.clone();
                fixture = Some(active);
                apply_profile(&emulator, night, font)?;
                emulator.device_run(&["shell", "am", "force-stop", APP_ID])?;
                let name = format!("{profile}-{suite}");
                let directory = layout.artifacts.join(&name);
                fs::create_dir_all(&directory)?;
                let component = format!("{APP_ID}.test/dev.hongguo.tv.SeasonsAcceptance");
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
                        "suite",
                        suite,
                        "-e",
                        "fixtureOrigin",
                        &origin,
                        &component,
                    ],
                    Some(Duration::from_secs(240)),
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
                write_json(
                    &directory.join("traffic.json"),
                    &json!({
                        "requests": active_fixture.requests(),
                        "writes": active_fixture.writes(),
                        "unknown": active_fixture.unknown(),
                    }),
                )?;
                pull_acceptance_files(&emulator, APP_ID, &directory, &name)?;
                let native_passed = pattern.is_match(&report) && !report.contains("FAIL ");
                let mut record = json!({
                    "name": profile,
                    "profile": profile,
                    "night": night,
                    "font": font,
                    "suite": suite,
                    "sourceSha256": source_sha256,
                    "nativePassed": native_passed,
                    "passed": false,
                    "requests": active_fixture.requests().len(),
                });
                runs.push(record.clone());
                ensure!(native_passed, "Seasons real TV adapter {name} failed");
                let evidence = verify_season_requests(active_fixture, suite)?;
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
            &layout.artifacts.join("last-traffic.json"),
            &json!({
                "requests": active.requests(),
                "writes": active.writes(),
                "unknown": active.unknown(),
            }),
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
            scope: "Isolated API34 emulator APK reusing production MainActivity/TvRemote Java and shared App; synthetic series, local original media and process-only guest history; no physical TV, older Android runtime, native Rust core, production business or independent release claim",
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
        "Seasons real-adapter acceptance or restoration failed",
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn get(client: &reqwest::blocking::Client, url: String) {
        let _ = client.get(url).send().unwrap();
    }

    #[test]
    fn request_evidence_requires_exact_retry_and_rejects_browsing_side_effects() {
        for suite in ["details", "mismatch"] {
            let mut fixture = seasons_fixture().unwrap();
            let client = reqwest::blocking::Client::new();
            let origin = fixture.origin.clone();
            let search = client
                .post(format!("{origin}/api/v1/search/history"))
                .json(&json!({ "action": "add", "query": "story" }))
                .send()
                .unwrap();
            assert_eq!(search.status().as_u16(), 200);
            get(
                &client,
                format!("{origin}/api/v1/series/detail?series_id=101&content_type="),
            );
            let plan = if suite == "details" {
                FixtureQueue::new("detail", "201").status(503)
            } else {
                let mut wrong = fixture.dramas()["201"].clone();
                wrong
                    .as_object_mut()
                    .unwrap()
                    .insert("series_id".to_string(), json!("999"));
                FixtureQueue::new("detail", "201").data(wrong)
            };
            fixture.queue(plan).unwrap();
            get(
                &client,
                format!("{origin}/api/v1/series/detail?series_id=201&content_type="),
            );
            get(
                &client,
                format!("{origin}/api/v1/series/detail?series_id=201&content_type="),
            );
            assert_eq!(
                verify_season_requests(&fixture, suite).unwrap()["passed"],
                true
            );
            let _ = client
                .post(format!("{origin}/api/v1/library/session"))
                .json(&json!({ "owner_id": "" }))
                .send()
                .unwrap();
            assert!(verify_season_requests(&fixture, suite).is_err());
            fixture.close();

            let mut fresh = seasons_fixture().unwrap();
            let fresh_origin = fresh.origin.clone();
            get(&client, format!("{fresh_origin}/api/v1/not-a-route"));
            assert!(verify_season_requests(&fresh, suite).is_err());
            fresh.close();
        }
    }

    #[test]
    fn parses_remote_suite_and_profile_options_strictly() {
        assert_eq!(
            parse_options(&[
                "run".to_string(),
                "--suite".to_string(),
                "details".to_string(),
                "--profile".to_string(),
                "extra-large-text".to_string(),
            ])
            .unwrap(),
            Options {
                mode: "run".to_string(),
                suite: "details".to_string(),
                profile: "extra-large-text".to_string(),
            }
        );
        assert!(parse_options(&["prepare".to_string()]).is_ok());
        assert!(
            parse_options(&[
                "run".to_string(),
                "--profile".to_string(),
                "huge".to_string()
            ])
            .is_err()
        );
    }
}
