use std::fs;
use std::time::Duration;

use anyhow::{Context, Result, anyhow, bail, ensure};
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
    BrowsingFixture, BrowsingOptions, FixtureRequest, PlayerFixture, RankingsFixture,
    RankingsOptions, browsing_fixture, detail_extras_fixture, player_fixture, player_fixture_on,
    rankings_fixture, verify_detail_extras_requests,
};
use crate::process::write_json;

const APP_ID: &str = "dev.hongguo.rankingsacceptance";
const PROJECT_NAME: &str = "rankings-remote-host";
const SUITES: [&str; 8] = [
    "identity",
    "selectors",
    "pagination",
    "newer-selector",
    "newer-focus",
    "later",
    "dense",
    "detail-extras",
];

#[derive(Clone, Debug, Eq, PartialEq)]
struct Options {
    mode: String,
    suite: String,
    profile: String,
}

fn parse_options(args: &[String]) -> Result<Options> {
    let message = "Expected prepare|run [--suite all|identity|selectors|pagination|newer-selector|newer-focus|later|dense|detail-extras|player] [--profile standard|all|light|dark|large-text]";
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
    let profile = profile.unwrap_or_else(|| {
        if suite == "player" {
            "light".to_string()
        } else {
            "standard".to_string()
        }
    });
    if !["all", "player"].contains(&suite.as_str()) && !SUITES.contains(&suite.as_str()) {
        bail!("Unknown rankings suite");
    }
    if !["standard", "all", "light", "dark", "large-text"].contains(&profile.as_str()) {
        bail!("Unknown rankings profile");
    }
    Ok(Options {
        mode: mode.to_string(),
        suite,
        profile,
    })
}

fn parse_url(value: &str) -> Result<Url> {
    Url::parse(&format!("http://fixture{value}"))
        .with_context(|| format!("invalid fixture URL {value}"))
}

fn query_has(url: &Url, name: &str) -> bool {
    url.query_pairs().any(|(key, _)| key == name)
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

fn details(requests: &[FixtureRequest], id: &str) -> Vec<FixtureRequest> {
    requests
        .iter()
        .filter(|entry| {
            parse_url(&entry.url).is_ok_and(|url| {
                url.path() == "/api/v1/series/detail"
                    && query_get(&url, "series_id").as_deref() == Some(id)
                    && query_has(&url, "content_type")
                    && query_get(&url, "content_type").as_deref() == Some("")
            })
        })
        .cloned()
        .collect()
}

fn matching(
    rank_reads: &[FixtureRequest],
    predicate: impl Fn(&Url) -> bool,
) -> Vec<FixtureRequest> {
    rank_reads
        .iter()
        .filter(|entry| parse_url(&entry.url).is_ok_and(|url| predicate(&url)))
        .cloned()
        .collect()
}

/// Server-side evidence complements native keyboard assertions: selectors remain opaque IDs.
pub fn verify_requests(requests: &[FixtureRequest], suite: &str) -> Result<Value> {
    if suite == "player" {
        let urls = requests
            .iter()
            .filter_map(|entry| parse_url(&entry.url).ok())
            .collect::<Vec<_>>();
        for vid in ["456", "457"] {
            ensure!(
                urls.iter().any(|url| {
                    url.path() == "/api/v1/play/info"
                        && query_get(url, "vid").as_deref() == Some(vid)
                }),
                "Player must prepare both fixture episodes"
            );
        }
        ensure!(
            !urls.iter().any(|url| url.path() == "/api/v1/lists/rank"),
            "Player suite must not read rankings"
        );
        return Ok(json!({
            "suite": suite,
            "passed": true,
            "method": "Existing synthetic player fixture and production PlayerAcceptance; no real content or account writes",
        }));
    }
    let rank_reads = requests
        .iter()
        .filter(|entry| parse_url(&entry.url).is_ok_and(|url| url.path() == "/api/v1/lists/rank"))
        .cloned()
        .collect::<Vec<_>>();
    ensure!(
        rank_reads.first().map(|entry| entry.url.as_str()) == Some("/api/v1/lists/rank"),
        "First rankings request must omit selectors"
    );
    if suite == "identity" {
        let destinations = requests
            .iter()
            .filter(|entry| {
                entry.url.contains("/actors/works") || entry.url.contains("/series/detail")
            })
            .collect::<Vec<_>>();
        ensure!(
            destinations.first().map(|entry| entry.url.as_str())
                == Some("/api/v1/actors/works?actor_id=101"),
            "Identity suite must open the actor works first"
        );
        ensure!(
            !details(requests, "501").is_empty(),
            "Identity detail 501 missing"
        );
        ensure!(
            !details(requests, "101").is_empty(),
            "Identity detail 101 missing"
        );
    }
    if suite == "selectors" {
        ensure!(
            !matching(&rank_reads, |url| {
                query_get(url, "rank_sub").as_deref() == Some("sub & 2")
                    && query_get(url, "rank").as_deref() == Some("weekly & raw")
            })
            .is_empty(),
            "Nested selector request missing"
        );
        ensure!(
            !matching(&rank_reads, |url| {
                query_get(url, "rank_sub").as_deref() == Some("deep/子榜 & 3")
            })
            .is_empty(),
            "Deep selector request missing"
        );
        ensure!(
            !matching(&rank_reads, |url| {
                query_get(url, "rank_panel").as_deref() == Some("panel/7 & raw")
                    && query_get(url, "rank_sub").as_deref() == Some("deep/子榜 & 3")
            })
            .is_empty(),
            "Panel selector request missing"
        );
        ensure!(
            !matching(&rank_reads, |url| {
                query_has(url, "rank_panel") && query_get(url, "rank_panel").as_deref() == Some("")
            })
            .is_empty(),
            "Default panel selector request missing"
        );
        ensure!(
            !matching(&rank_reads, |url| {
                query_has(url, "rank")
                    && query_get(url, "rank").as_deref() == Some("")
                    && !query_has(url, "rank_sub")
                    && !query_has(url, "rank_panel")
            })
            .is_empty(),
            "Default root selector request missing"
        );
    }
    if ["pagination", "newer-selector", "newer-focus"].contains(&suite) {
        let failed = rank_reads
            .iter()
            .find(|entry| entry.status == Some(503))
            .ok_or_else(|| anyhow!("Pagination must exercise HTTP 503"))?;
        let retry = rank_reads
            .iter()
            .filter(|entry| entry.url == failed.url)
            .collect::<Vec<_>>();
        ensure!(retry.len() == 2, "Retry must repeat the exact URL once");
        ensure!(retry[1].status == Some(200), "Retry must succeed");
        let failed_url = parse_url(&failed.url)?;
        ensure!(
            query_get(&failed_url, "offset").as_deref() == Some("20"),
            "Pagination must fail at offset 20"
        );
        ensure!(
            query_get(&failed_url, "shown").as_deref() == Some("101,102"),
            "Pagination must retain shown identities"
        );
        let terminal = matching(&rank_reads, |url| {
            query_get(url, "offset").as_deref() == Some("45")
        });
        ensure!(
            terminal.len() == 1,
            "Empty continuation advances to the source cursor"
        );
        let terminal_url = parse_url(&terminal[0].url)?;
        ensure!(
            query_get(&terminal_url, "session_id") == query_get(&failed_url, "session_id"),
            "Terminal request must keep the source session"
        );
        ensure!(
            query_get(&terminal_url, "shown").as_deref() == Some("101,102"),
            "Terminal request must keep shown identities"
        );
        if suite == "newer-selector" {
            ensure!(
                !matching(&rank_reads, |url| {
                    query_get(url, "rank").as_deref() == Some("actor/榜 & 9")
                        && !query_has(url, "offset")
                })
                .is_empty(),
                "Newer selector intent was not requested"
            );
        }
    }
    if suite == "later" {
        ensure!(
            !matching(&rank_reads, |url| {
                query_get(url, "rank").as_deref() == Some("later/榜 & 48")
            })
            .is_empty(),
            "Later ranking request missing"
        );
        ensure!(
            details(requests, "540").len() >= 2,
            "Later detail recovery must retry once"
        );
    }
    if suite == "dense" {
        ensure!(
            !matching(&rank_reads, |url| {
                query_get(url, "rank").as_deref() == Some("dense/32 & raw")
                    && query_get(url, "rank_sub").as_deref() == Some("sub/8 & raw")
            })
            .is_empty(),
            "Dense selector request missing"
        );
        ensure!(
            !matching(&rank_reads, |url| {
                query_get(url, "rank").as_deref() == Some("dense/32 & raw")
                    && query_get(url, "rank_sub").as_deref() == Some("sub/8 & raw")
                    && query_get(url, "rank_panel").as_deref() == Some("choice/31 & raw")
            })
            .is_empty(),
            "Dense panel request missing"
        );
    }
    Ok(json!({
        "suite": suite,
        "passed": true,
        "rankingReads": rank_reads.len(),
        "method": "GET-only fixture rejects unknown routes, selectors and continuation contexts",
    }))
}

enum ActiveFixture {
    Rankings(RankingsFixture),
    Player(PlayerFixture),
    DetailExtras(BrowsingFixture),
}

impl ActiveFixture {
    fn origin(&self) -> &str {
        match self {
            Self::Rankings(fixture) => &fixture.origin,
            Self::Player(fixture) => &fixture.origin,
            Self::DetailExtras(fixture) => &fixture.origin,
        }
    }

    fn port(&self) -> u16 {
        match self {
            Self::Rankings(fixture) => fixture.port,
            Self::Player(fixture) => fixture.port,
            Self::DetailExtras(fixture) => fixture.port,
        }
    }

    fn requests(&self) -> Vec<FixtureRequest> {
        match self {
            Self::Rankings(fixture) => fixture.requests(),
            Self::Player(fixture) => fixture.requests(),
            Self::DetailExtras(fixture) => fixture.requests(),
        }
    }

    fn traffic(&self) -> Value {
        match self {
            Self::Rankings(fixture) => json!({
                "requests": fixture.requests(),
                "writes": fixture.writes(),
                "unknown": fixture.unknown(),
            }),
            Self::Player(fixture) => json!({
                "requests": fixture.requests(),
                "writes": fixture.writes(),
                "unknown": [],
            }),
            Self::DetailExtras(fixture) => json!({
                "requests": fixture.requests(),
                "writes": fixture.writes(),
                "media": fixture.media(),
                "unknown": fixture.unknown(),
            }),
        }
    }

    fn close(&mut self) {
        match self {
            Self::Rankings(fixture) => fixture.close(),
            Self::Player(fixture) => fixture.close(),
            Self::DetailExtras(fixture) => fixture.close(),
        }
    }
}

fn fixture_for(suite: &str, port: u16) -> Result<ActiveFixture> {
    match suite {
        "player" => Ok(ActiveFixture::Player(player_fixture_on(port)?)),
        "detail-extras" => Ok(ActiveFixture::DetailExtras(browsing_fixture(
            BrowsingOptions {
                detail_extras: true,
                port,
                ..BrowsingOptions::default()
            },
        )?)),
        _ => Ok(ActiveFixture::Rankings(rankings_fixture(
            RankingsOptions {
                port,
                terminal_delay_ms: 2400,
                ..RankingsOptions::default()
            },
        )?)),
    }
}

fn initial_fixture(suite: &str) -> Result<ActiveFixture> {
    match suite {
        "player" => Ok(ActiveFixture::Player(player_fixture()?)),
        "detail-extras" => Ok(ActiveFixture::DetailExtras(detail_extras_fixture()?)),
        _ => Ok(ActiveFixture::Rankings(rankings_fixture(
            RankingsOptions::default(),
        )?)),
    }
}

fn project_spec() -> RemoteProjectSpec<'static> {
    RemoteProjectSpec {
        project_name: PROJECT_NAME,
        app_id: APP_ID,
        label: "Rankings TV Acceptance",
        test_runner: "dev.hongguo.tv.RankingsAcceptance",
        android_test_sources: &[
            "tooling/fixtures/rankings-tv",
            "apps/tv/android/app/src/androidTest/java",
        ],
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
    super::tv_acceptance_profiles(selected, false)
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
        file.ends_with(&format!("-{name}.png"))
            || file.ends_with(&format!("-{name}.json"))
            || file.ends_with(&format!("-{name}-accessibility.json"))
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
    let mut layout = RemoteLayout::new(PROJECT_NAME, APP_ID, "rankings-ui")?;
    let spec = project_spec();
    prepare_isolated_project(spec, &layout)?;
    let mut initial = initial_fixture(&options.suite)?;
    layout.port = initial.port();
    prepare_tsx_project(spec, &layout, initial.origin(), true, true)?;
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
    let initial_reverse = initial_device.reverse.clone();
    if initial_reverse.lines().any(|line| {
        line.split_whitespace()
            .any(|token| token == format!("tcp:{}", layout.port))
    }) {
        initial.close();
        bail!("Fixture reverse mapping already owned");
    }
    let inputs = hash_inputs(&[
        "packages/app/src/pages/Rankings.tsx",
        "packages/app/src/pages/rankings/RankingsList.tsx",
        "packages/app/src/pages/rankings/RankingsToolbar.tsx",
        "packages/app/src/index.tsx",
        "packages/app/src/tv/Detail.tsx",
        "packages/app/src/tv/PosterCollection.tsx",
        "packages/ui/theme.tv.json",
        "tooling/fixtures/rankings-tv/RankingsAcceptance.java",
        "apps/tv/android/app/src/androidTest/java/dev/hongguo/tv/PlayerAcceptance.java",
        "apps/tv/focus.ts",
        "apps/tv/android/app/src/main/java/dev/hongguo/tv/MainActivity.java",
        "apps/tv/android/app/src/main/java/dev/hongguo/tv/TvRemote.java",
        "tooling/xtask/src/fixtures/rankings.rs",
        "tooling/xtask/src/fixtures/browsing.rs",
        "tooling/xtask/src/fixtures/player.rs",
        "tooling/xtask/src/tv/rankings_remote.rs",
        "tooling/xtask/src/tv/remote.rs",
    ])?;
    let source_sha256 = inputs["packages/app/src/pages/Rankings.tsx"]
        .as_str()
        .unwrap_or("")
        .to_string();
    fs::create_dir_all(&layout.artifacts)?;
    println!(
        "Rankings real TV adapter artifacts: {}",
        layout.artifacts.display()
    );
    let mut fixture = Some(initial);
    let mut state = InstallState::default();
    let mut runs = Vec::new();
    let mut errors = Vec::new();
    let result: Result<()> = (|| {
        require_build_space(&layout.project)?;
        build_and_install(&layout, &emulator, &environment, &mut state)?;
        let pattern = Regex::new(r"Rankings real TV adapter: \d+ checks passed")?;
        for (profile, night, font) in selected_profiles(&options.profile)? {
            for suite in selected_suites(&options.suite) {
                if let Some(mut active) = fixture.take() {
                    active.close();
                }
                let active = fixture_for(suite, layout.port)?;
                fixture = Some(active);
                apply_profile(&emulator, night, font)?;
                emulator.device_run(&["shell", "am", "force-stop", APP_ID])?;
                let name = format!("{profile}-{suite}");
                let directory = layout.artifacts.join(&name);
                fs::create_dir_all(&directory)?;
                let component = format!("{APP_ID}.test/dev.hongguo.tv.RankingsAcceptance");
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
                if suite == "detail-extras" {
                    write_json(&directory.join("traffic.json"), &active_fixture.traffic())?;
                }
                pull_acceptance_files(&emulator, APP_ID, &directory, &name)?;
                let native_passed = if suite == "player" {
                    report.contains("TV player acceptance: 32 checks passed")
                } else {
                    pattern.is_match(&report)
                } && !report.contains("FAIL ");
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
                ensure!(native_passed, "Rankings real TV adapter {name} failed");
                let evidence = if suite == "detail-extras" {
                    let active_fixture = fixture.as_ref().expect("active fixture");
                    let ActiveFixture::DetailExtras(browsing) = active_fixture else {
                        unreachable!("detail-extras fixture");
                    };
                    serde_json::to_value(verify_detail_extras_requests(browsing, true)?)?
                } else {
                    let active_fixture = fixture.as_ref().expect("active fixture");
                    if suite != "player" {
                        let ActiveFixture::Rankings(rankings) = active_fixture else {
                            unreachable!("rankings fixture");
                        };
                        rankings.assert_read_only()?;
                    }
                    verify_requests(&active_fixture.requests(), suite)?
                };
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
        let _ = write_json(
            &layout.artifacts.join("last-traffic.json"),
            &active.traffic(),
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
            scope: "Isolated API34 emulator APK reusing production MainActivity/TvRemote Java and shared rankings TSX; synthetic GET-only HTTP source; no physical TV, older Android runtime, native core or production business claim",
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
        "Rankings real-adapter acceptance or restoration failed",
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn request(url: &str, status: u16) -> FixtureRequest {
        FixtureRequest {
            method: "GET".to_string(),
            url: url.to_string(),
            status: Some(status),
            ..FixtureRequest::default()
        }
    }

    #[test]
    fn parses_remote_suite_and_profile_options_strictly() {
        assert_eq!(
            parse_options(&[
                "run".to_string(),
                "--suite".to_string(),
                "player".to_string(),
                "--profile".to_string(),
                "dark".to_string(),
            ])
            .unwrap(),
            Options {
                mode: "run".to_string(),
                suite: "player".to_string(),
                profile: "dark".to_string(),
            }
        );
        assert!(parse_options(&["prepare".to_string()]).is_ok());
        assert!(
            parse_options(&["run".to_string(), "--suite".to_string(), "bad".to_string()]).is_err()
        );
        assert!(
            parse_options(&[
                "run".to_string(),
                "--suite".to_string(),
                "identity".to_string(),
                "--suite".to_string(),
                "later".to_string()
            ])
            .is_err()
        );
        assert!(parse_options(&["bad".to_string()]).is_err());
    }

    #[test]
    fn request_evidence_rejects_missing_retries_and_wrong_identity() {
        let first = request("/api/v1/lists/rank", 200);
        let failed = request(
            "/api/v1/lists/rank?offset=20&shown=101%2C102&session_id=s1",
            503,
        );
        let retry = request(
            "/api/v1/lists/rank?offset=20&shown=101%2C102&session_id=s1",
            200,
        );
        let terminal = request(
            "/api/v1/lists/rank?offset=45&shown=101%2C102&session_id=s1",
            200,
        );
        let requests = vec![
            first.clone(),
            failed.clone(),
            retry.clone(),
            terminal.clone(),
        ];
        assert!(verify_requests(&requests, "pagination").is_ok());
        assert!(verify_requests(&requests[..3], "pagination").is_err());
        let bad_retry = request(
            "/api/v1/lists/rank?offset=20&shown=101%2C102&session_id=s1",
            503,
        );
        assert!(
            verify_requests(
                &[first.clone(), failed.clone(), bad_retry, terminal],
                "pagination"
            )
            .is_err()
        );
        assert!(
            verify_requests(
                &[request("/api/v1/lists/rank?rank=weekly%20%26%20raw", 200)],
                "identity"
            )
            .is_err()
        );
    }

    #[test]
    fn player_evidence_requires_both_fixture_videos_and_no_ranking_reads() {
        let requests = vec![
            request("/api/v1/play/info?vid=456", 200),
            request("/api/v1/play/info?vid=457", 200),
        ];
        assert!(verify_requests(&requests, "player").is_ok());
        let mut missing = requests.clone();
        missing.pop();
        assert!(verify_requests(&missing, "player").is_err());
        let mut leaked = requests;
        leaked.push(request("/api/v1/lists/rank", 200));
        assert!(verify_requests(&leaked, "player").is_err());
    }
}
