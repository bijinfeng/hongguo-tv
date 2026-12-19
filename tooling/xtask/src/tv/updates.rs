use std::fs;
use std::time::Duration;

use anyhow::{Result, anyhow, bail};
use regex::Regex;
use serde_json::Value;

use super::{
    default_android_emulator, font_scale_restore_args, package_tv_for_acceptance, parse_night_mode,
    read_json, root, run_tv_gradle, tv_host_environment, write_text,
};

const APP_ID: &str = "dev.hongguo.tv";
const TEST_COMPONENT: &str = "dev.hongguo.tv.test/dev.hongguo.tv.T0Acceptance";

fn parse_args(args: &[String]) -> Result<()> {
    if !args.is_empty() {
        bail!("tv updates takes no arguments");
    }
    Ok(())
}

fn appearance_profiles() -> [(&'static str, &'static str, &'static str); 3] {
    [
        ("light", "no", "1.0"),
        ("dark", "yes", "1.0"),
        ("large", "yes", "1.3"),
    ]
}

fn validate_font_scale(value: &str) -> Result<()> {
    if !Regex::new(r"^(\d+(\.\d+)?|null)$")?.is_match(value) {
        bail!("Cannot read emulator font scale.");
    }
    Ok(())
}

fn validate_report(report: &str) -> Result<()> {
    if !report.contains("PASS update acceptance")
        || report.contains("FAIL")
        || report.contains("INSTRUMENTATION_FAILED")
    {
        bail!("{report}");
    }
    Ok(())
}

pub fn run(args: &[String]) -> Result<()> {
    parse_args(args)?;
    let environment = tv_host_environment()?;
    let emulator =
        default_android_emulator(&environment, "Start exactly one Android TV emulator.")?;
    let artifacts = root().join("artifacts/client-updates/tv");
    fs::create_dir_all(&artifacts)?;

    let previous_mode = parse_night_mode(&emulator.device(&["shell", "cmd", "uimode", "night"])?)?;
    let previous_font = emulator.device(&["shell", "settings", "get", "system", "font_scale"])?;
    validate_font_scale(&previous_font)?;

    let metadata = read_json(&root().join("apps/tv/nsh.json"))?;
    let name = metadata
        .get("name")
        .and_then(Value::as_str)
        .ok_or_else(|| anyhow!("apps/tv/nsh.json is missing name"))?;

    let result: Result<()> = (|| {
        package_tv_for_acceptance("native", None)?;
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
        let apk = root().join("apps/tv/.nsh/out").join(format!("{name}.apk"));
        emulator.device_run(&["install", "-r", apk.to_string_lossy().as_ref()])?;
        let test_apk = root().join(
            "apps/tv/android/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk",
        );
        emulator.device_run(&["install", "-r", test_apk.to_string_lossy().as_ref()])?;

        for (appearance, night, font_scale) in appearance_profiles() {
            emulator.device_run(&["shell", "cmd", "uimode", "night", night])?;
            emulator.device_run(&[
                "shell",
                "settings",
                "put",
                "system",
                "font_scale",
                font_scale,
            ])?;
            let report = emulator.instrument(
                &[
                    "shell",
                    "am",
                    "instrument",
                    "-w",
                    "-e",
                    "suite",
                    "updates",
                    "-e",
                    "appearance",
                    appearance,
                    TEST_COMPONENT,
                ],
                Some(Duration::from_secs(180)),
            )?;
            write_text(&artifacts.join(format!("{appearance}.log")), &report)?;
            validate_report(&report)?;
            let remote = format!("/sdcard/Android/data/{APP_ID}/files/updates/{appearance}.png");
            emulator.device_run(&[
                "pull",
                &remote,
                artifacts
                    .join(format!("{appearance}.png"))
                    .to_string_lossy()
                    .as_ref(),
            ])?;
            println!("{}", report.trim());
        }
        Ok(())
    })();

    let mut errors = Vec::new();
    if let Err(error) = result {
        errors.push(format!("{error:#}"));
    }
    if let Err(error) = emulator.device_run(&["shell", "cmd", "uimode", "night", &previous_mode]) {
        errors.push(format!("night: {error:#}"));
    }
    let restore = font_scale_restore_args(&previous_font);
    let refs = restore.iter().map(String::as_str).collect::<Vec<_>>();
    if let Err(error) = emulator.device_run(&refs) {
        errors.push(format!("font: {error:#}"));
    }
    if errors.len() == 1 {
        bail!("{}", errors[0]);
    }
    if !errors.is_empty() {
        bail!(
            "TV updates acceptance and cleanup failed:\n{}",
            errors.join("\n")
        );
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn updates_arguments_and_profiles_are_strict() {
        assert!(parse_args(&[]).is_ok());
        assert!(parse_args(&["light".to_string()]).is_err());
        assert_eq!(
            appearance_profiles()
                .iter()
                .map(|(appearance, _, _)| *appearance)
                .collect::<Vec<_>>(),
            vec!["light", "dark", "large"]
        );
    }

    #[test]
    fn updates_font_scale_and_report_validation_are_fail_closed() {
        assert!(validate_font_scale("null").is_ok());
        assert!(validate_font_scale("1.0").is_ok());
        assert!(validate_font_scale("1.3").is_ok());
        assert!(validate_font_scale("").is_err());
        assert!(validate_font_scale("1.3x").is_err());
        assert!(validate_report("PASS update acceptance").is_ok());
        assert!(validate_report("FAIL update acceptance").is_err());
        assert!(validate_report("INSTRUMENTATION_FAILED").is_err());
        assert!(validate_report("PASS update").is_err());
    }
}
