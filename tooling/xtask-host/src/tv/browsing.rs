use std::fs;
use std::time::Duration;

use anyhow::{Result, anyhow, bail};
use serde_json::Value;

use super::{
    default_android_emulator, package_tv_for_acceptance, read_json, root, run_tv_gradle,
    tv_acceptance_profiles, tv_api_level_with, tv_host_environment, write_json, write_text,
};
use crate::fixtures::{
    BrowsingFixture, BrowsingOptions, FixtureRequest, PlayerFixture, browsing_fixture,
    player_fixture,
};

struct BrowsingArgs {
    suite: String,
    profile: Option<String>,
}

fn parse_args(args: &[String]) -> Result<BrowsingArgs> {
    let mut suite = "browsing".to_string();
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
                if ![
                    "standard",
                    "all",
                    "light",
                    "dark",
                    "large-text",
                    "extra-large-text",
                ]
                .contains(&value.as_str())
                {
                    bail!("Expected --profile standard|all|light|dark|large-text|extra-large-text");
                }
                profile = Some(value.clone());
                index += 2;
            }
            value if value.starts_with('-') => bail!("Unknown option {value}"),
            value => {
                if suite_set {
                    bail!("Expected browsing|player|suggestions|category");
                }
                if !["browsing", "player", "suggestions", "category"].contains(&value) {
                    bail!("Expected browsing|player|suggestions|category");
                }
                suite = value.to_string();
                suite_set = true;
                index += 1;
            }
        }
    }
    Ok(BrowsingArgs { suite, profile })
}

enum ActiveFixture {
    Browsing(BrowsingFixture),
    Player(PlayerFixture),
}

impl ActiveFixture {
    fn origin(&self) -> &str {
        match self {
            Self::Browsing(fixture) => &fixture.origin,
            Self::Player(fixture) => &fixture.origin,
        }
    }

    fn port(&self) -> u16 {
        match self {
            Self::Browsing(fixture) => fixture.port,
            Self::Player(fixture) => fixture.port,
        }
    }

    fn requests(&self) -> Vec<FixtureRequest> {
        match self {
            Self::Browsing(fixture) => fixture.requests(),
            Self::Player(fixture) => fixture.requests(),
        }
    }

    fn writes_json(&self) -> Value {
        match self {
            Self::Browsing(fixture) => {
                serde_json::to_value(fixture.writes()).unwrap_or(Value::Null)
            }
            Self::Player(fixture) => Value::Array(fixture.writes()),
        }
    }

    fn close(&mut self) {
        match self {
            Self::Browsing(fixture) => fixture.close(),
            Self::Player(fixture) => fixture.close(),
        }
    }
}

fn expected_report(suite: &str) -> &'static str {
    match suite {
        "category" => "TV category acceptance: 25 checks passed",
        "player" => "TV player acceptance: 32 checks passed",
        "suggestions" => "TV suggestions acceptance: 25 checks passed",
        _ => "TV browsing acceptance: 76 checks passed",
    }
}

fn screens(suite: &str) -> &'static [&'static str] {
    match suite {
        "category" => &[
            "category",
            "category-return",
            "category-error",
            "category-empty",
        ],
        "player" => &["paused", "preview", "settings"],
        "suggestions" => &[
            "typed-suggestions",
            "actor",
            "actor-return",
            "typed-validation",
            "typed-dismissed",
        ],
        _ => &[
            "home",
            "search",
            "detail",
            "pagination-error",
            "pagination-append",
            "pagination-return",
            "pagination-terminal",
            "recent-populated",
            "recent-error",
            "recent-empty",
            "discovery",
            "discovery-return",
            "discovery-keyword",
            "history",
            "typed-suggestions",
            "actor",
            "actor-return",
            "typed-validation",
            "typed-dismissed",
        ],
    }
}

pub fn run(args: &[String]) -> Result<()> {
    let parsed = parse_args(args)?;
    let environment = tv_host_environment()?;
    let api = tv_api_level_with(&environment)?;
    let emulator =
        default_android_emulator(&environment, "Start exactly one Android TV emulator.")?;
    let features = emulator.device(&["shell", "pm", "list", "features"])?;
    let sdk = emulator.device(&["shell", "getprop", "ro.build.version.sdk"])?;
    if !features.contains("android.software.leanback_only") || sdk != api {
        bail!("Requires the pinned TV API {api} emulator.");
    }
    let artifacts = root().join(match parsed.suite.as_str() {
        "category" => "artifacts/category-ui/tv",
        "player" => "artifacts/playback/tv-apk",
        "suggestions" => "artifacts/typed-search-ui/tv",
        _ => "artifacts/browsing/tv",
    });
    fs::create_dir_all(&artifacts)?;
    let runtime_path = root().join("apps/tv/runtime.generated.json");
    let previous_runtime = fs::read(&runtime_path)?;
    let original_mode =
        super::parse_night_mode(&emulator.device(&["shell", "cmd", "uimode", "night"])?)?;
    let original_scale = emulator.device(&["shell", "settings", "get", "system", "font_scale"])?;
    let mut fixture = if parsed.suite == "player" {
        ActiveFixture::Player(player_fixture()?)
    } else {
        ActiveFixture::Browsing(browsing_fixture(BrowsingOptions::default())?)
    };
    let port = fixture.port();
    println!("TV {} fixture: {}", parsed.suite, fixture.origin());
    let metadata = read_json(&root().join("apps/tv/nsh.json"))?;
    let app_id = metadata
        .get("id")
        .and_then(Value::as_str)
        .ok_or_else(|| anyhow!("apps/tv/nsh.json is missing id"))?
        .to_string();
    let app_name = metadata
        .get("name")
        .and_then(Value::as_str)
        .ok_or_else(|| anyhow!("apps/tv/nsh.json is missing name"))?
        .to_string();
    let mut reversed = false;
    let mut errors = Vec::new();
    let result: Result<()> = (|| {
        package_tv_for_acceptance("http-preview", Some(fixture.origin()))?;
        println!("Packaged runtime: {}", fs::read_to_string(&runtime_path)?);
        run_tv_gradle(
            &[
                "--no-daemon".to_string(),
                "assembleDebugAndroidTest".to_string(),
                "lintDebug".to_string(),
            ],
            &root().join("apps/tv/android"),
            &environment,
            Some(Duration::from_secs(1800)),
        )?;
        let apk = root()
            .join("apps/tv/.nsh/out")
            .join(format!("{app_name}.apk"));
        emulator.device_run(&["install", "-r", apk.to_string_lossy().as_ref()])?;
        emulator.device_run(&[
            "shell",
            "cmd",
            "locale",
            "set-app-locales",
            &app_id,
            "--locales",
            "zh-CN",
        ])?;
        let test_apk = root().join(
            "apps/tv/android/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk",
        );
        emulator.device_run(&["install", "-r", test_apk.to_string_lossy().as_ref()])?;
        let mapping = format!("tcp:{port}");
        emulator.device_run(&["reverse", &mapping, &mapping])?;
        reversed = true;
        println!("ADB reverse: {}", emulator.device(&["reverse", "--list"])?);
        let selected_profile = parsed
            .profile
            .as_deref()
            .unwrap_or(if parsed.suite == "player" {
                "light"
            } else {
                "standard"
            });
        let profiles = tv_acceptance_profiles(selected_profile, true)?;
        println!(
            "Acceptance profiles: {}",
            profiles
                .iter()
                .map(|(name, _, _)| *name)
                .collect::<Vec<_>>()
                .join(", ")
        );
        for (appearance, night, font_scale) in profiles {
            emulator.device_run(&["shell", "cmd", "uimode", "night", night])?;
            emulator.device_run(&[
                "shell",
                "settings",
                "put",
                "system",
                "font_scale",
                font_scale,
            ])?;
            emulator.device_run(&["shell", "am", "force-stop", &app_id])?;
            let component = format!("{app_id}.test/dev.hongguo.tv.T0Acceptance");
            let report = emulator.instrument(
                &[
                    "shell",
                    "am",
                    "instrument",
                    "-w",
                    "-e",
                    "suite",
                    &parsed.suite,
                    "-e",
                    "appearance",
                    appearance,
                    &component,
                ],
                Some(Duration::from_secs(240)),
            )?;
            write_text(
                &artifacts.join(format!("{appearance}.txt")),
                &(report.clone() + "\n"),
            )?;
            let expected = expected_report(&parsed.suite);
            if !report.contains(expected) || report.contains("FAIL ") {
                let remote =
                    format!("/sdcard/Android/data/{app_id}/files/failure-{appearance}.png");
                let _ = emulator.device_run(&[
                    "pull",
                    &remote,
                    artifacts
                        .join(format!("failure-{appearance}.png"))
                        .to_string_lossy()
                        .as_ref(),
                ]);
                if parsed.suite != "player" {
                    let remote =
                        format!("/sdcard/Android/data/{app_id}/files/failure-{appearance}.txt");
                    let _ = emulator.device_run(&[
                        "pull",
                        &remote,
                        artifacts
                            .join(format!("failure-{appearance}-tree.txt"))
                            .to_string_lossy()
                            .as_ref(),
                    ]);
                }
                bail!("{appearance} business acceptance failed");
            }
            for screen in screens(&parsed.suite) {
                let remote =
                    format!("/sdcard/Android/data/{app_id}/files/{screen}-{appearance}.png");
                emulator.device_run(&[
                    "pull",
                    &remote,
                    artifacts
                        .join(format!("{screen}-{appearance}.png"))
                        .to_string_lossy()
                        .as_ref(),
                ])?;
            }
        }
        let requests = fixture.requests();
        if parsed.suite != "player"
            && requests
                .iter()
                .any(|request| request.method == "POST" && request.url != "/api/v1/search/history")
        {
            bail!("Browsing submitted progress");
        }
        if parsed.suite == "player" {
            let writes = fixture.writes_json();
            let has_progress = writes.as_array().is_some_and(|rows| {
                rows.iter()
                    .any(|row| row["position"].as_f64().is_some_and(|value| value > 0.0))
            });
            let releases = requests
                .iter()
                .filter(|request| request.url.split('?').next() == Some("/api/v1/play/release"))
                .count();
            if !has_progress || releases < 2 {
                bail!("Player did not checkpoint actual viewing and release both episodes");
            }
        }
        Ok(())
    })();
    if reversed {
        let mapping = format!("tcp:{port}");
        if let Err(error) = emulator.device_run(&["reverse", "--remove", &mapping]) {
            errors.push(error.to_string());
        }
    }
    if let Err(error) = emulator.device_run(&["shell", "cmd", "uimode", "night", &original_mode]) {
        errors.push(error.to_string());
    }
    let restore = super::font_scale_restore_args(&original_scale);
    let restore_refs = restore.iter().map(String::as_str).collect::<Vec<_>>();
    if let Err(error) = emulator.device_run(&restore_refs) {
        errors.push(error.to_string());
    }
    if let Err(error) = emulator.device_run(&["shell", "cmd", "locale", "set-app-locales", &app_id])
    {
        errors.push(error.to_string());
    }
    if let Err(error) = fs::write(&runtime_path, &previous_runtime) {
        errors.push(error.to_string());
    }
    if let Err(error) = write_json(
        &artifacts.join("requests.json"),
        &serde_json::to_value(fixture.requests()).unwrap_or(Value::Null),
    ) {
        errors.push(error.to_string());
    }
    if parsed.suite == "player"
        && let Err(error) = write_json(&artifacts.join("writes.json"), &fixture.writes_json())
    {
        errors.push(error.to_string());
    }
    fixture.close();
    if let Err(error) = result {
        errors.insert(0, format!("{error:#}"));
    }
    if errors.len() == 1 {
        bail!("{}", errors[0]);
    }
    if !errors.is_empty() {
        bail!("TV acceptance and cleanup failed:\n{}", errors.join("\n"));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_suite_and_profile_options() {
        assert_eq!(
            parse_args(&[
                "player".to_string(),
                "--profile".to_string(),
                "dark".to_string()
            ])
            .unwrap()
            .suite,
            "player"
        );
        assert_eq!(
            parse_args(&["--profile".to_string(), "extra-large-text".to_string()])
                .unwrap()
                .profile
                .as_deref(),
            Some("extra-large-text")
        );
        assert_eq!(
            parse_args(&["--profile".to_string(), "standard".to_string()])
                .unwrap()
                .profile
                .as_deref(),
            Some("standard")
        );
        assert!(parse_args(&["unknown".to_string()]).is_err());
        assert!(parse_args(&["--profile".to_string(), "huge".to_string()]).is_err());
        assert!(parse_args(&["browsing".to_string(), "player".to_string()]).is_err());
    }
}
