use std::collections::BTreeSet;
use std::fs;
use std::io::Write;
use std::path::Path;
use std::sync::Arc;

use anyhow::{Context, Result, anyhow, bail};
use axum::Router;
use axum::extract::State;
use axum::http::Method;
use axum::response::Response;
use regex::Regex;
use serde_json::{Value, json};

use crate::cli::PassthroughSuite;
use crate::fixtures::{
    FixtureQueue, FixtureRequest, RankingsOptions, Reply, SeasonsFixture, detail_extras_fixture,
    incoming, media_reply, media_samples, rankings_fixture, render_reply, seasons_fixture,
    spawn_router, verify_detail_extras_requests,
};
use crate::process::{
    AcceptanceOptions, acceptance_command, executable, root, run_in, rust_environment, write_json,
    write_text,
};

const LOGO: &str = "hongguo-logo.png";
const TITLEBAR_HOST_NAME: &str = "TitleBarControls";
const SEASONS_SUITES: [&str; 10] = [
    "details",
    "mismatch",
    "late-detail",
    "player-browse",
    "auto-next",
    "next-retry",
    "late-next",
    "pause-next",
    "next-season-off",
    "next-episode-off",
];

#[derive(Clone, Debug, Eq, PartialEq)]
struct HostOptions {
    host: String,
    foreground: bool,
    filter: Option<String>,
}

fn parse_host_options(hosts: &[&str], args: &[String], message: &str) -> Result<HostOptions> {
    let mut host = None;
    let mut foreground = false;
    let mut filter = None;
    let mut index = 0;
    while index < args.len() {
        let arg = &args[index];
        if arg == "--foreground" {
            foreground = true;
            index += 1;
        } else if arg == "--filter" {
            let value = args
                .get(index + 1)
                .ok_or_else(|| anyhow!("--filter requires a value"))?;
            if value.starts_with("--") {
                bail!("--filter requires a value");
            }
            filter = Some(value.clone());
            index += 2;
        } else if arg.starts_with("--") {
            bail!("Unknown option {arg}");
        } else if host.is_none() {
            host = Some(arg.clone());
            index += 1;
        } else {
            bail!("{message}");
        }
    }
    let host = host.ok_or_else(|| anyhow!("Expected {}", hosts.join("|")))?;
    if !hosts.contains(&host.as_str()) {
        bail!("Expected {}", hosts.join("|"));
    }
    if foreground && host != "macos" {
        bail!("--foreground is available only on macos");
    }
    Ok(HostOptions {
        host,
        foreground,
        filter,
    })
}

fn parse_target(args: &[String], allowed: &[&str]) -> Result<String> {
    if args.len() != 1 || !allowed.contains(&args[0].as_str()) {
        bail!("Expected {}", allowed.join("|"));
    }
    Ok(args[0].clone())
}

fn host_suite_args(
    name: &str,
    host: &str,
    headless: bool,
    foreground: bool,
    filter: Option<&str>,
) -> Vec<String> {
    let mut args = vec!["test".to_string(), format!(".nsh/{name}.test.tsx")];
    if !headless {
        args.extend(["--target".to_string(), host.to_string()]);
    }
    if foreground {
        args.push("--foreground".to_string());
    }
    if let Some(filter) = filter {
        args.extend(["--filter".to_string(), filter.to_string()]);
    }
    args
}

fn mount_entry(origin: &str) -> String {
    let origin = serde_json::to_string(origin).expect("origin JSON string");
    format!(
        "import {{mount}} from 'nsh';\nimport {{App}} from '../../../packages/app/src/desktop/index';\nimport {{configureClient}} from '../../../packages/core-client/src/index';\nimport logoMark from '../assets/{LOGO}';\nconfigureClient({origin});\nmount(() => <App logoMark={{logoMark}} />);\n"
    )
}

fn test_entry(register: &str, module: &str, name: &str, artifacts: &Path, host: &str) -> String {
    let artifacts =
        serde_json::to_string(&artifacts.display().to_string()).expect("artifacts JSON string");
    format!(
        "import {{{register}}} from '../../../packages/app/test/{module}';\n{register}('./{name}.tsx', {artifacts}, '{host}');\n"
    )
}

fn ensure_dir(path: &Path) -> Result<()> {
    fs::create_dir_all(path).with_context(|| format!("cannot create {}", path.display()))
}

fn run_nsh_test(app: &Path, args: &[String], environment: &[(String, String)]) -> Result<()> {
    let refs = args.iter().map(String::as_str).collect::<Vec<_>>();
    run_in(executable("nsh"), &refs, app, environment)
}

fn timestamp() -> String {
    chrono::Utc::now()
        .format("%Y-%m-%dT%H-%M-%S-%3fZ")
        .to_string()
}

struct HostSuite<'a> {
    name: &'a str,
    register: &'a str,
    module: &'a str,
    host: &'a str,
    origin: &'a str,
    artifacts: &'a Path,
    foreground: bool,
    filter: Option<&'a str>,
    headless: bool,
}

fn run_host_suite(spec: HostSuite<'_>) -> Result<()> {
    let application = root().join("apps/harness");
    ensure_dir(&application.join(".nsh"))?;
    ensure_dir(spec.artifacts)?;
    write_text(
        &application.join(format!(".nsh/{}.tsx", spec.name)),
        &mount_entry(spec.origin),
    )?;
    write_text(
        &application.join(format!(".nsh/{}.test.tsx", spec.name)),
        &test_entry(
            spec.register,
            spec.module,
            spec.name,
            spec.artifacts,
            spec.host,
        ),
    )?;
    let args = host_suite_args(
        spec.name,
        spec.host,
        spec.headless,
        spec.foreground,
        spec.filter,
    );
    run_nsh_test(&application, &args, &rust_environment()?)
}

fn pathname(url: &str) -> &str {
    let without_fragment = url.split('#').next().unwrap_or(url);
    without_fragment
        .split_once('?')
        .map_or(without_fragment, |(path, _)| path)
}

fn finish_with_failures(primary: Result<()>, extra: Vec<Result<()>>) -> Result<()> {
    let mut failures = Vec::new();
    if let Err(error) = primary {
        failures.push(format!("{error:#}"));
    }
    for result in extra {
        if let Err(error) = result {
            failures.push(format!("{error:#}"));
        }
    }
    if failures.is_empty() {
        Ok(())
    } else {
        bail!("Host suite failed:\n{}", failures.join("\n"))
    }
}

fn rankings(args: Vec<String>) -> Result<()> {
    let options = parse_host_options(
        &["headless", "web", "macos"],
        &args,
        "Expected only --foreground and/or --filter text",
    )?;
    let artifacts = root()
        .join("artifacts/rankings-ui")
        .join(&options.host)
        .join("desktop");
    let mut fixture = rankings_fixture(RankingsOptions::default())?;
    let name = format!("RankingsHost-{}", options.host);
    let run_result = run_host_suite(HostSuite {
        name: &name,
        register: "registerRankingsHostTests",
        module: "RankingsHost.tsx",
        host: &options.host,
        origin: &fixture.origin,
        artifacts: &artifacts,
        foreground: options.foreground,
        filter: options.filter.as_deref(),
        headless: options.host == "headless",
    });
    let requests = serde_json::to_value(fixture.requests())?;
    let write_result = write_json(&artifacts.join("requests.json"), &requests);
    fixture.close();
    let read_only_result = fixture.assert_read_only();
    finish_with_failures(run_result, vec![write_result, read_only_result])
}

fn detail_extras(args: Vec<String>) -> Result<()> {
    let options = parse_host_options(
        &["web", "macos"],
        &args,
        "Expected --foreground and/or --filter text",
    )?;
    let artifacts = root()
        .join("artifacts/detail-extras-ui")
        .join(&options.host)
        .join(timestamp());
    println!("Detail extras host artifacts: {}", artifacts.display());
    let mut fixture = detail_extras_fixture()?;
    let name = format!("DetailExtrasHost-{}", options.host);
    let run_result = run_host_suite(HostSuite {
        name: &name,
        register: "registerDetailExtrasHostTests",
        module: "DetailExtrasHost.tsx",
        host: &options.host,
        origin: &fixture.origin,
        artifacts: &artifacts,
        foreground: options.foreground,
        filter: options.filter.as_deref(),
        headless: false,
    });
    let completed = run_result.is_ok();
    let requests = json!({
        "requests": fixture.requests(),
        "writes": fixture.writes(),
        "media": fixture.media(),
        "unknown": fixture.unknown(),
    });
    let write_requests = write_json(&artifacts.join("requests.json"), &requests);
    fixture.close();
    let verify = verify_detail_extras_requests(&fixture, completed);
    let write_assertions = match &verify {
        Ok(evidence) => write_json(
            &artifacts.join("request-assertions.json"),
            &serde_json::to_value(evidence)?,
        ),
        Err(_) => Ok(()),
    };
    let mut extra = vec![write_requests, write_assertions];
    if let Err(error) = verify {
        extra.push(Err(error));
    }
    finish_with_failures(run_result, extra)
}

fn seasons_entry(origin: &str, pause_next: bool) -> String {
    if !pause_next {
        return mount_entry(origin);
    }
    let origin = serde_json::to_string(origin).expect("origin JSON string");
    format!(
        "import {{mount,keymap}} from 'nsh';\nimport {{App}} from '../../../packages/app/src/desktop/index';\nimport {{configureClient}} from '../../../packages/core-client/src/index';\nimport logoMark from '../assets/{LOGO}';\nconfigureClient({origin});\nlet receive: ((command: unknown) => void) | undefined;\nmount(() => {{\n  keymap.bind('mod+shift+p', () => receive?.('pause'), {{when: 'always'}});\n  return <App logoMark={{logoMark}} subscribePlayerCommands={{(handler) => {{\n    receive = handler;\n    return () => {{ receive = undefined; }};\n  }}}} />;\n}});\n"
    )
}

fn next_retry_items(fixture: &SeasonsFixture) -> Vec<Value> {
    fixture
        .dramas()
        .iter()
        .enumerate()
        .map(|(index, (id, value))| {
            let mut drama = value.clone();
            drama
                .as_object_mut()
                .expect("season drama object")
                .remove("episodes");
            let mut item = json!({
                "drama": drama,
                "label": format!("第{}季", index + 1),
                "playable": id == "101" || id == "201",
                "upcoming": id == "301",
            });
            let object = item.as_object_mut().expect("season item object");
            if id != "101" {
                object.insert("season_index".to_string(), json!(index + 1));
            }
            if id == "101" {
                object.insert("first_video_id".to_string(), json!("1001"));
            } else if id == "201" {
                object.insert("first_video_id".to_string(), json!("2001"));
            }
            if id == "301" {
                object.insert("reservation_id".to_string(), json!(id));
            }
            item
        })
        .collect()
}

struct SeasonsCase {
    fixture: SeasonsFixture,
    suite: &'static str,
    suffix: String,
}

fn validate_seasons_writes(suffix: &str, writes: &[FixtureRequest]) -> Vec<String> {
    let mut failures = Vec::new();
    for write in writes {
        let path = pathname(&write.url);
        if ![
            "/api/v1/library/session",
            "/api/v1/library/operation",
            "/api/v1/play/release",
            "/api/v1/search/history",
        ]
        .contains(&path)
        {
            failures.push(format!("{suffix}: unexpected write {path}"));
            continue;
        }
        if path == "/api/v1/search/history"
            && write.body.as_ref() != Some(&json!({"action": "add", "query": "春山"}))
        {
            failures.push(format!("{suffix}: unexpected search history write"));
        }
        if path == "/api/v1/library/session"
            && write.body.as_ref() != Some(&json!({"owner_id": ""}))
        {
            failures.push(format!("{suffix}: unexpected library session write"));
        }
        if path == "/api/v1/library/operation" {
            let Some(body) = write.body.as_ref() else {
                failures.push(format!("{suffix}: library operation has no body"));
                continue;
            };
            let series = body
                .pointer("/drama/series_id")
                .and_then(Value::as_str)
                .unwrap_or("");
            let video = body.get("video_id").and_then(Value::as_str).unwrap_or("");
            let owner = body.get("owner_id").and_then(Value::as_str).unwrap_or("");
            if body.get("action").and_then(Value::as_str) != Some("progress")
                || !["101", "201"].contains(&series)
                || !["1001", "1002", "2001", "2002"].contains(&video)
                || !owner.is_empty()
                || body.pointer("/drama/episodes").is_some()
            {
                failures.push(format!("{suffix}: unexpected library operation write"));
            }
        }
    }
    failures
}

fn seasons(args: Vec<String>) -> Result<()> {
    let options = parse_host_options(
        &["web", "macos"],
        &args,
        "Expected only --foreground and/or --filter text",
    )?;
    let application = root().join("apps/harness");
    let artifacts = root()
        .join("artifacts/seasons-ui")
        .join(&options.host)
        .join("desktop")
        .join(timestamp());
    ensure_dir(&application.join(".nsh"))?;
    ensure_dir(&artifacts)?;
    let name = format!("SeasonsHost-{}", options.host);
    let mut cases = Vec::new();
    let mut fixtures: Vec<SeasonsCase> = Vec::new();
    let setup_result: Result<()> = (|| {
        for suite in SEASONS_SUITES {
            for (width, height) in [(1180_u32, 780_u32), (1440, 1000)] {
                for color_scheme in ["light", "dark"] {
                    let mut fixture = seasons_fixture()?;
                    let suffix = format!("{suite}-{width}-{color_scheme}");
                    match suite {
                        "details" => {
                            fixture.queue(FixtureQueue::new("detail", "201").status(503))?
                        }
                        "mismatch" => {
                            let mut wrong = fixture.dramas()["201"].clone();
                            wrong
                                .as_object_mut()
                                .expect("drama object")
                                .insert("series_id".to_string(), json!("999"));
                            fixture.queue(FixtureQueue::new("detail", "201").data(wrong))?;
                        }
                        "late-detail" => {
                            fixture.queue(FixtureQueue::new("detail", "201").delay_ms(2000))?
                        }
                        "next-retry" | "late-next" => {
                            let items = next_retry_items(&fixture);
                            fixture.queue(
                                FixtureQueue::new("seasons", "101").data(json!({ "items": items })),
                            )?;
                            fixture.queue(
                                FixtureQueue::new("seasons", "101").data(json!({ "items": items })),
                            )?;
                        }
                        _ => {}
                    }
                    if suite == "next-retry" {
                        fixture.queue(FixtureQueue::new("next", "101").status(503))?;
                    }
                    if suite == "late-next" {
                        fixture.queue(FixtureQueue::new("next", "101").delay_ms(2000))?;
                    }
                    if suite == "pause-next" {
                        fixture.queue(FixtureQueue::new("detail", "201").delay_ms(2000))?;
                    }
                    let entry = format!("{name}-{suffix}.tsx");
                    write_text(
                        &application.join(".nsh").join(&entry),
                        &seasons_entry(&fixture.origin, suite == "pause-next"),
                    )?;
                    let settings = match suite {
                        "next-season-off" => {
                            json!({ "autoplayNext": true, "autoplayNextSeason": false })
                        }
                        "next-episode-off" => {
                            json!({ "autoplayNext": false, "autoplayNextSeason": true })
                        }
                        _ => json!({}),
                    };
                    cases.push(json!({
                        "entry": format!("./{entry}"),
                        "suite": suite,
                        "width": width,
                        "height": height,
                        "colorScheme": color_scheme,
                        "settings": settings,
                    }));
                    fixtures.push(SeasonsCase {
                        fixture,
                        suite,
                        suffix,
                    });
                }
            }
        }
        let test_source = format!(
            "import {{registerSeasonsHostTests}} from '../../../packages/app/test/SeasonsHost.tsx';\nregisterSeasonsHostTests({}, {}, '{}');\n",
            serde_json::to_string(&cases)?,
            serde_json::to_string(&artifacts.display().to_string())?,
            options.host
        );
        write_text(
            &application.join(format!(".nsh/{name}.test.tsx")),
            &test_source,
        )?;
        let run_args = host_suite_args(
            &name,
            &options.host,
            false,
            options.foreground,
            options.filter.as_deref(),
        );
        run_nsh_test(&application, &run_args, &rust_environment()?)
    })();

    let mut failures = Vec::new();
    if let Err(error) = setup_result {
        failures.push(format!("{error:#}"));
    }
    for case in &mut fixtures {
        case.fixture.close();
        let requests = case.fixture.requests();
        let writes = case.fixture.writes();
        let unknown = case.fixture.unknown();
        let record = json!({
            "origin": case.fixture.origin,
            "requests": requests,
            "writes": writes,
            "unknown": unknown,
        });
        if let Err(error) = write_json(
            &artifacts.join(format!("{}-requests.json", case.suffix)),
            &record,
        ) {
            failures.push(format!("{}: {error:#}", case.suffix));
        }
        if !unknown.is_empty() {
            failures.push(format!(
                "{}: unexpected HTTP traffic {}",
                case.suffix,
                serde_json::to_string(&unknown).unwrap_or_default()
            ));
        }
        let searched = writes
            .iter()
            .filter(|write| pathname(&write.url) == "/api/v1/search/history")
            .collect::<Vec<_>>();
        if ["details", "mismatch", "late-detail"].contains(&case.suite) {
            let since = searched
                .last()
                .and_then(|write| write.index)
                .map_or(0, |index| index + 1);
            if let Err(error) = case.fixture.assert_read_only_since(since) {
                failures.push(format!("{}: {error:#}", case.suffix));
            }
        }
        failures.extend(validate_seasons_writes(&case.suffix, &writes));
    }
    if failures.is_empty() {
        Ok(())
    } else {
        bail!(
            "Seasons host or fixture traffic assertions failed:\n{}",
            failures.join("\n")
        )
    }
}

fn player_suite(kind: &str, args: Vec<String>) -> Result<()> {
    let target = parse_target(&args, &["web", "macos", "android"])?;
    let application = root()
        .join("apps")
        .join(if target == "android" { "tv" } else { "harness" });
    let artifacts = root().join(format!("artifacts/playback/{kind}-{target}"));
    ensure_dir(&application.join(".nsh"))?;
    ensure_dir(&artifacts)?;
    let (register, module, name, entry) = if kind == "player" {
        (
            "registerPlayerHost",
            "PlayerHost.tsx",
            format!("PlayerHost-{target}"),
            if target == "android" {
                "../HttpFixture.tsx"
            } else {
                "../App.tsx"
            },
        )
    } else {
        (
            "registerPlayerControlsHost",
            "PlayerControlsHost.tsx",
            format!("PlayerControlsHost-{target}"),
            "../PlayerPreview.tsx",
        )
    };
    let artifacts_json = serde_json::to_string(&artifacts.display().to_string())?;
    write_text(
        &application.join(format!(".nsh/{name}.test.tsx")),
        &format!(
            "import {{{register}}} from '../../../packages/app/test/{module}';\n{register}('{entry}', {artifacts_json}, '{target}');\n"
        ),
    )?;
    let mut nsh_args = vec![
        "test".to_string(),
        format!(".nsh/{name}.test.tsx"),
        "--target".to_string(),
        target.clone(),
    ];
    if target == "macos" {
        nsh_args.push("--foreground".to_string());
    }
    let environment = if target == "android" {
        crate::tv::tv_host_environment()?
    } else {
        rust_environment()?
    };
    run_nsh_test(&application, &nsh_args, &environment)
}

#[derive(Clone)]
struct MediaState {
    samples: Arc<Vec<Vec<u8>>>,
}

async fn media_handle(
    State(state): State<MediaState>,
    request: axum::extract::Request,
) -> Response {
    let incoming = match incoming(request).await {
        Ok(value) => value,
        Err(response) => return response,
    };
    let token = incoming.path.rsplit('/').next().unwrap_or("");
    let sample = if token == "a".repeat(64) {
        state.samples.first()
    } else if token == "b".repeat(64) {
        state.samples.get(1)
    } else {
        None
    };
    let reply = match sample {
        Some(sample) => media_reply(&incoming.method, incoming.header("range"), sample),
        None => Reply::Raw {
            status: 404,
            content_type: "text/plain".to_string(),
            bytes: Vec::new(),
            extra_headers: Vec::new(),
            delay_ms: 0,
        },
    };
    render_reply(reply, incoming.method == Method::HEAD).await
}

fn validate_media_trace(trace: &str, target: &str) -> Result<()> {
    let video_re = Regex::new(r"Create \{ id: (\d+), kind: Video \}")?;
    let videos = video_re
        .captures_iter(trace)
        .filter_map(|capture| capture.get(1).map(|value| value.as_str().to_string()))
        .collect::<BTreeSet<_>>();
    if videos.len() != 2 {
        bail!(
            "Only episode changes may recreate Video; found {} video host(s)",
            videos.len()
        );
    }
    let rate_re = Regex::new(r"Video\(VideoProps \{[^\n]*rate: 1\.5,")?;
    if !rate_re.is_match(trace) {
        bail!("trace did not apply playback rate 1.5");
    }
    if target == "web" {
        let volume_re = Regex::new(r"Video\(VideoProps \{[^\n]*volume: 0\.0,")?;
        if !volume_re.is_match(trace) {
            bail!("trace did not apply muted web volume");
        }
    }
    Ok(())
}

fn media(args: Vec<String>) -> Result<()> {
    let target = parse_target(&args, &["web", "macos", "android"])?;
    let application = root()
        .join("apps")
        .join(if target == "android" { "tv" } else { "harness" });
    let artifacts = root().join(format!("artifacts/playback/media-{target}"));
    ensure_dir(&application.join(".nsh"))?;
    ensure_dir(&artifacts)?;
    let samples = Arc::new(media_samples()?);
    let router = Router::new()
        .fallback(media_handle)
        .with_state(MediaState { samples });
    let mut server = spawn_router(router, 0)?;
    let origin = server.origin.clone();
    let port = server.port;
    let entry_name = format!("PlayerMedia-{target}");
    let module = if target == "android" {
        "../../../packages/app/src/tv/index"
    } else {
        "../../../packages/app/src/desktop/index"
    };
    let origin_json = serde_json::to_string(&origin)?;
    write_text(
        &application.join(format!(".nsh/{entry_name}.tsx")),
        &format!(
            "import {{ mount }} from 'nsh';\nimport {{ App }} from '{module}';\nimport {{ configureClient }} from '../../../packages/core-client/src/index';\nimport logoMark from '../assets/{LOGO}';\nconfigureClient({origin_json});\nmount(() => <App logoMark={{logoMark}} />);\n"
        ),
    )?;
    let artifacts_json = serde_json::to_string(&artifacts.display().to_string())?;
    write_text(
        &application.join(format!(".nsh/{entry_name}.test.tsx")),
        &format!(
            "import {{ registerPlayerMediaHost }} from '../../../packages/app/test/PlayerMediaHost.tsx';\nregisterPlayerMediaHost('./{entry_name}.tsx', {artifacts_json}, '{target}');\n"
        ),
    )?;

    let environment = if target == "android" {
        crate::tv::tv_host_environment()?
    } else {
        rust_environment()?
    };
    let mut result = Ok(());
    let mut reverse_added = false;
    if target == "android" {
        let mapping = format!("tcp:{port}");
        if let Err(error) = run_in(
            executable("adb"),
            &["reverse", &mapping, &mapping],
            root(),
            &environment,
        ) {
            result = Err(error);
        } else {
            reverse_added = true;
        }
    }
    if result.is_ok() {
        let mut args = vec![
            "test".to_string(),
            format!(".nsh/{entry_name}.test.tsx"),
            "--target".to_string(),
            target.clone(),
            "--trace".to_string(),
        ];
        if target == "macos" {
            args.push("--foreground".to_string());
        }
        let refs = args.iter().map(String::as_str).collect::<Vec<_>>();
        let options = AcceptanceOptions {
            cwd: Some(application.clone()),
            env: environment.clone(),
            timeout: None,
            on_output: Some(Arc::new(|chunk: &[u8]| {
                let _ = std::io::stdout().write_all(chunk);
            })),
        };
        match acceptance_command(executable("nsh"), &refs, options, None) {
            Ok(trace) => {
                result = validate_media_trace(&trace, &target).map(|()| {
                    println!("Verified two stable video hosts and applied media options");
                });
            }
            Err(error) => result = Err(error),
        }
    }
    let mut cleanup_failures = Vec::new();
    if reverse_added {
        let mapping = format!("tcp:{port}");
        if let Err(error) = run_in(
            executable("adb"),
            &["reverse", "--remove", &mapping],
            root(),
            &environment,
        ) {
            cleanup_failures.push(Err(error));
        }
    }
    server.close();
    finish_with_failures(result, cleanup_failures)
}

fn require_macos(suite: &str) -> Result<()> {
    if !cfg!(target_os = "macos") {
        bail!("{suite} requires the macOS native host");
    }
    Ok(())
}

fn titlebar(args: Vec<String>) -> Result<()> {
    if !args.is_empty() {
        bail!("titlebar takes no arguments");
    }
    require_macos("titlebar host")?;
    let application = root().join("apps/desktop");
    let artifacts = root().join("artifacts/titlebar/macos");
    ensure_dir(&application.join(".nsh"))?;
    ensure_dir(&artifacts)?;
    write_text(
        &application.join(format!(".nsh/{TITLEBAR_HOST_NAME}.test.tsx")),
        &titlebar_test_entry(&artifacts)?,
    )?;
    println!("Title bar host artifacts: {}", artifacts.display());
    let args = titlebar_suite_args()
        .into_iter()
        .map(str::to_string)
        .collect::<Vec<_>>();
    run_nsh_test(&application, &args, &rust_environment()?)
}

fn titlebar_test_entry(artifacts: &Path) -> Result<String> {
    let artifacts_json = serde_json::to_string(&artifacts.display().to_string())?;
    Ok(format!(
        "import {{ registerTitleBarHostTests }} from '../../../packages/app/test/title-bar.tsx';\nregisterTitleBarHostTests('../Preview.tsx', {artifacts_json}, 'native');\n"
    ))
}

fn titlebar_suite_args() -> [&'static str; 5] {
    [
        "test",
        ".nsh/TitleBarControls.test.tsx",
        "--target",
        "macos",
        "--foreground",
    ]
}

fn updates(args: Vec<String>) -> Result<()> {
    if !args.is_empty() {
        bail!("updates takes no arguments");
    }
    require_macos("desktop updates host")?;
    let application = root().join("apps/desktop");
    let artifacts = root().join("artifacts/client-updates/macos");
    ensure_dir(&application.join(".nsh"))?;
    ensure_dir(&artifacts)?;
    let artifacts_json = serde_json::to_string(&artifacts.display().to_string())?;
    write_text(
        &application.join(".nsh/UpdatesHost.test.tsx"),
        &format!(
            r#"import {{ open, test }} from 'nsh/test';
const artifacts = {artifacts_json};
for (const colorScheme of ['light', 'dark'] as const) {{
  test('native update presentation ' + colorScheme, async () => {{
    const app = await open('../UpdatesStatePreview.tsx', {{
      width: 1280, height: 800, colorScheme,
      host: {{ params: {{ presentation: true }} }},
    }});
    await app.waitFor('有新版本 1.1.0');
    await app.wait(250);
    await app.screenshot(artifacts + '/' + colorScheme + '-available.png');
    await app.hover('id:navigation-primary-update');
    await app.screenshot(artifacts + '/' + colorScheme + '-hover.png');
    await app.press('id:navigation-primary-update');
    await app.waitUntil(() => app.texts().some((value) => value.includes('正在下载')));
    await app.screenshot(artifacts + '/' + colorScheme + '-download.png');
    await app.waitFor('更新已下载，可以安装');
    await app.screenshot(artifacts + '/' + colorScheme + '-ready.png');
    await app.press('id:navigation-primary-update');
    await app.waitFor('观看进度未能保存，请重试');
    await app.screenshot(artifacts + '/' + colorScheme + '-save-error.png');
  }});
}}
"#
        ),
    )?;
    run_nsh_test(
        &application,
        &[
            "test".to_string(),
            ".nsh/UpdatesHost.test.tsx".to_string(),
            "--target".to_string(),
            "macos".to_string(),
            "--foreground".to_string(),
        ],
        &rust_environment()?,
    )
}

fn smoke(args: Vec<String>) -> Result<()> {
    if !args.is_empty() {
        bail!("smoke takes no arguments");
    }
    require_macos("entry smoke")?;
    if std::env::var("HONGGUO_ENTRY_SMOKE_ALLOW_HOST_PRIVATE")
        .ok()
        .as_deref()
        != Some("1")
    {
        bail!(
            "Set HONGGUO_ENTRY_SMOKE_ALLOW_HOST_PRIVATE=1 only after recording the host-private data/receipt boundary"
        );
    }
    let application = root().join("apps/desktop");
    let runtime = application.join("runtime.generated.json");
    if !runtime.is_file() {
        bail!("missing runtime configuration: {}", runtime.display());
    }
    let artifacts = root().join("artifacts/entry-smoke/macos");
    ensure_dir(&application.join(".nsh"))?;
    ensure_dir(&artifacts)?;
    let artifacts_json = serde_json::to_string(&artifacts.display().to_string())?;
    write_text(
        &application.join(".nsh/EntrySmoke.test.tsx"),
        &format!(
            r#"import {{open,test}} from 'nsh/test';
const artifacts={artifacts_json};
test('production desktop entry opens settings/account/login without submitting', async () => {{
  const app=await open('../App.tsx',{{width:1440,height:1000,colorScheme:'light',reducedMotion:true,network:'live'}});
  try {{
    await app.waitFor('id:app-desktop');
    await app.press('id:nav-settings');
    await app.waitFor('id:settings-page');
    await app.screenshot(artifacts + '/settings.png');
    await app.keyboard.press('escape');
    await app.press('id:nav-account');
    await app.waitFor('id:account-summary');
    await app.press('id:account-login-open');
    await app.waitFor('id:account-login-dialog');
    await app.screenshot(artifacts + '/account-login.png');
    await app.keyboard.press('escape');
  }} finally {{ app.dispose(); }}
}});
"#
        ),
    )?;
    write_json(
        &artifacts.join("manifest.json"),
        &json!({
            "host": "macos",
            "source": "apps/desktop/App.tsx",
            "runtime": runtime.display().to_string(),
            "dataBoundary": "NativeCore uses host-private data_dir; this smoke snapshots runtime only and does not prove DB or updater-receipt isolation.",
            "writes": "No account/SMS/cloud command is submitted; startup receipt consumption remains an explicit limitation.",
        }),
    )?;
    run_nsh_test(
        &application,
        &[
            "test".to_string(),
            ".nsh/EntrySmoke.test.tsx".to_string(),
            "--target".to_string(),
            "macos".to_string(),
            "--foreground".to_string(),
        ],
        &rust_environment()?,
    )
}

pub fn run(args: PassthroughSuite) -> Result<()> {
    match args.suite.as_str() {
        "rankings" => rankings(args.args),
        "detail-extras" => detail_extras(args.args),
        "seasons" => seasons(args.args),
        "player" => player_suite("player", args.args),
        "controls" => player_suite("controls", args.args),
        "media" => media(args.args),
        "titlebar" => titlebar(args.args),
        "updates" => updates(args.args),
        "smoke" => smoke(args.args),
        "live-discovery" | "live-history" | "live-playback" => {
            crate::live::run(&PassthroughSuite {
                suite: args.suite,
                args: args.args,
            })
        }
        other => bail!(
            "Expected host suite rankings|detail-extras|seasons|player|controls|media|titlebar|updates|smoke|live-discovery|live-history|live-playback, got {other}"
        ),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_host_arguments_and_restricts_foreground() {
        let parsed = parse_host_options(
            &["web", "macos"],
            &[
                "macos".to_string(),
                "--foreground".to_string(),
                "--filter".to_string(),
                "focus ring".to_string(),
            ],
            "Expected only --foreground and/or --filter text",
        )
        .unwrap();
        assert_eq!(parsed.host, "macos");
        assert!(parsed.foreground);
        assert_eq!(parsed.filter.as_deref(), Some("focus ring"));
        assert!(
            parse_host_options(
                &["web", "macos"],
                &["web".to_string(), "--foreground".to_string()],
                "message",
            )
            .unwrap_err()
            .to_string()
            .contains("--foreground is available only on macos")
        );
        assert!(
            parse_host_options(&["web", "macos"], &["android".to_string()], "message",)
                .unwrap_err()
                .to_string()
                .contains("Expected web|macos")
        );
        assert!(
            parse_host_options(
                &["web", "macos"],
                &["web".to_string(), "--bogus".to_string()],
                "message",
            )
            .is_err()
        );
        assert!(
            parse_host_options(
                &["web", "macos"],
                &["web".to_string(), "--filter".to_string()],
                "message",
            )
            .is_err()
        );
        assert!(
            parse_host_options(
                &["web", "macos"],
                &[
                    "macos".to_string(),
                    "--filter".to_string(),
                    "--foreground".to_string(),
                ],
                "message",
            )
            .is_err()
        );
    }

    #[test]
    fn mount_and_test_entries_use_relative_imports() {
        let mount = mount_entry("http://127.0.0.1:4010");
        assert!(mount.contains("../../../packages/app/src/desktop/index"));
        assert!(mount.contains("../../../packages/core-client/src/index"));
        assert!(mount.contains(&format!("../assets/{LOGO}")));
        assert!(mount.contains("configureClient(\"http://127.0.0.1:4010\")"));
        assert!(!mount.contains("@hongguo/"));
        let test = test_entry(
            "registerRankingsHostTests",
            "RankingsHost.tsx",
            "RankingsHost-web",
            Path::new("/tmp/artifacts"),
            "web",
        );
        assert!(test.contains("../../../packages/app/test/RankingsHost.tsx"));
        assert!(test.contains(
            "registerRankingsHostTests('./RankingsHost-web.tsx', \"/tmp/artifacts\", 'web')"
        ));
        assert!(!test.contains("@hongguo/"));
    }

    #[test]
    fn host_suite_args_keep_headless_and_flags_separate() {
        assert_eq!(
            host_suite_args("R", "headless", true, false, None),
            vec!["test", ".nsh/R.test.tsx"]
        );
        assert_eq!(
            host_suite_args("R", "macos", false, true, None),
            vec![
                "test",
                ".nsh/R.test.tsx",
                "--target",
                "macos",
                "--foreground"
            ]
        );
        assert_eq!(
            host_suite_args("R", "web", false, false, Some("focus ring")),
            vec![
                "test",
                ".nsh/R.test.tsx",
                "--target",
                "web",
                "--filter",
                "focus ring"
            ]
        );
    }

    #[test]
    fn media_trace_requires_two_stable_hosts_and_applied_options() {
        let trace = "Create { id: 1, kind: Video }\nCreate { id: 2, kind: Video }\nVideo(VideoProps { rate: 1.5, volume: 0.0, muted: false })\n";
        assert!(validate_media_trace(trace, "web").is_ok());
        assert!(validate_media_trace(trace, "macos").is_ok());
        assert!(
            validate_media_trace(
                "Create { id: 1, kind: Video }\nCreate { id: 1, kind: Video }\nVideo(VideoProps { rate: 1.5, volume: 0.0 })",
                "web"
            )
            .is_err()
        );
        assert!(
            validate_media_trace(
                "Create { id: 1, kind: Video }\nCreate { id: 2, kind: Video }\nVideo(VideoProps { rate: 1.0, volume: 0.0 })",
                "web"
            )
            .is_err()
        );
    }

    #[test]
    fn next_retry_items_keep_the_current_season_selector_incomplete() {
        let mut fixture = seasons_fixture().unwrap();
        let items = next_retry_items(&fixture);
        assert_eq!(items.len(), 4);
        assert!(items[0].get("season_index").is_none());
        assert_eq!(items[1]["season_index"], 2);
        assert_eq!(items[1]["first_video_id"], "2001");
        assert_eq!(items[2]["reservation_id"], "301");
        fixture.close();
    }

    #[test]
    fn titlebar_entry_registers_the_native_suite_against_the_desktop_preview() {
        let entry = titlebar_test_entry(Path::new("/tmp/titlebar-artifacts")).unwrap();
        assert!(
            entry.contains(
                "registerTitleBarHostTests('../Preview.tsx', \"/tmp/titlebar-artifacts\", 'native')"
            ),
            "{entry}"
        );
        assert!(
            entry.contains("../../../packages/app/test/title-bar.tsx"),
            "{entry}"
        );
        assert!(!entry.contains("@hongguo/"), "{entry}");
        assert_eq!(
            titlebar_suite_args(),
            [
                "test",
                ".nsh/TitleBarControls.test.tsx",
                "--target",
                "macos",
                "--foreground"
            ]
        );
        assert_eq!(TITLEBAR_HOST_NAME, "TitleBarControls");
    }

    #[test]
    fn tv_preview_does_not_couple_to_desktop_titlebar_apis() {
        let base = crate::process::root();
        for path in ["apps/tv/Preview.tsx", "apps/tv/App.test.tsx"] {
            let source = fs::read_to_string(base.join(path)).unwrap();
            let imports_desktop_module =
                source.contains("from 'nsh/desktop'") || source.contains("from \"nsh/desktop\"");
            let imports_desktop_app = source.contains("@hongguo/app/desktop");
            assert!(
                !(imports_desktop_module && imports_desktop_app),
                "{path} must not couple the TV entry to both desktop modules"
            );
            if path == "apps/tv/Preview.tsx" {
                assert!(!imports_desktop_module, "{path}");
                assert!(!imports_desktop_app, "{path}");
            }
        }
        let preview = fs::read_to_string(base.join("apps/tv/Preview.tsx")).unwrap();
        assert!(
            !preview.contains("TitleBarPreview"),
            "TV preview must not render TitleBarPreview"
        );
        assert!(
            !preview.contains("case 'title-bar'") && !preview.contains("case \"title-bar\""),
            "TV preview must not switch to title-bar"
        );
    }
}
