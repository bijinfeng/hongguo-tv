use std::fs;

use anyhow::{Result, anyhow, bail};
use regex::Regex;
use serde_json::{Value, json};

use super::{
    Emulator, android_sdk, copy_file, executable, font_scale_restore_args, parse_night_mode,
    read_json, root, run_in, sha256_file, tv_api_level_with, tv_emulator, tv_rust_environment,
    write_json, write_text,
};
use crate::fixtures::{CalendarOptions, calendar_fixture};
use crate::process::{env_set, executable_name};

const LOGO: &str = "hongguo-logo.png";
const HOST_PACKAGE: &str = "com.longbridge.nsh.host";
const PRODUCT_PACKAGE: &str = "dev.hongguo.tv";

fn parse_suite(args: &[String]) -> Result<String> {
    let suite = args.first().map(String::as_str).unwrap_or("all");
    if args.len() > 1 || !["all", "live", "focus"].contains(&suite) {
        bail!("Expected calendar [all|live|focus]");
    }
    Ok(suite.to_string())
}

fn apk_digests(emulator: &Emulator, package: &str) -> Result<Vec<Value>> {
    let output = emulator.device(&["shell", "pm", "path", package])?;
    let path_re = Regex::new(r"^/[A-Za-z0-9/_+~=.-]+\.apk$")?;
    let digest_re = Regex::new(r"^[a-f0-9]{64}$")?;
    let mut digests = Vec::new();
    for line in output.lines().filter(|line| !line.is_empty()) {
        let path = line
            .strip_prefix("package:")
            .ok_or_else(|| anyhow!("Unexpected APK path"))?;
        if !path_re.is_match(path) {
            bail!("Unexpected APK path");
        }
        let digest = emulator.device(&["shell", "sha256sum", path])?;
        let sha256 = digest.split_whitespace().next().unwrap_or("").to_string();
        if !digest_re.is_match(&sha256) {
            bail!("Cannot read installed APK digest");
        }
        digests.push(json!({ "path": path, "sha256": sha256 }));
    }
    Ok(digests)
}

fn resumed_activity(emulator: &Emulator) -> Result<Option<String>> {
    let output = emulator.device(&["shell", "dumpsys", "activity", "activities"])?;
    let regex = Regex::new(
        r"(?:topResumedActivity|mResumedActivity)=.*?\bu0\s+([A-Za-z0-9_.]+\/[A-Za-z0-9_.$]+)",
    )?;
    Ok(regex
        .captures(&output)
        .and_then(|capture| capture.get(1))
        .map(|value| value.as_str().to_string()))
}

fn host_stopped(emulator: &Emulator) -> Result<bool> {
    let output = emulator.device(&["shell", "dumpsys", "package", HOST_PACKAGE])?;
    Ok(Regex::new(r"User 0:.*\bstopped=true\b")?.is_match(&output))
}

fn read_font_scale(emulator: &Emulator) -> Result<String> {
    emulator.device(&["shell", "settings", "get", "system", "font_scale"])
}

fn attempt(
    errors: &mut Vec<String>,
    cleanup: &mut Vec<Value>,
    name: &str,
    action: impl FnOnce() -> Result<()>,
) {
    match action() {
        Ok(()) => cleanup.push(json!({ "name": name, "ok": true })),
        Err(error) => {
            cleanup.push(json!({ "name": name, "ok": false, "error": error.to_string() }));
            errors.push(format!("{name}: {error:#}"));
        }
    }
}

pub fn run(args: &[String]) -> Result<()> {
    let suite = parse_suite(args)?;
    let mut environment = tv_rust_environment()?;
    let adb = android_sdk(&environment)
        .join("platform-tools")
        .join(executable_name("adb"));
    let emulator = tv_emulator(
        &adb,
        "Requires exactly one ready Android TV emulator.",
        &environment,
        None,
    )?;
    env_set(
        &mut environment,
        "ANDROID_SERIAL",
        emulator.serial().to_string(),
    );
    let api = tv_api_level_with(&environment)?;
    let features = emulator.device(&["shell", "pm", "list", "features"])?;
    let device_api = emulator.device(&["shell", "getprop", "ro.build.version.sdk"])?;
    if device_api != api || !features.contains("android.software.leanback_only") {
        bail!("Requires the pinned Android TV API {api} emulator.");
    }
    let host_path = emulator.device(&["shell", "pm", "path", HOST_PACKAGE])?;
    if !host_path.starts_with("package:") {
        bail!(
            "Install the pinned NSH development host before this suite; this runner does not cold-build Android runtimes."
        );
    }
    let initial = json!({
        "font": read_font_scale(&emulator)?,
        "night": parse_night_mode(&emulator.device(&["shell", "cmd", "uimode", "night"])?)?,
        "reverse": emulator.device(&["reverse", "--list"])?,
        "foreground": resumed_activity(&emulator)?,
        "hostStopped": host_stopped(&emulator)?,
        "production": apk_digests(&emulator, PRODUCT_PACKAGE)?,
        "host": apk_digests(&emulator, HOST_PACKAGE)?,
    });
    let initial_night = initial["night"].as_str().unwrap_or("");
    if !["yes", "no", "auto", "custom"].contains(&initial_night) || initial["foreground"].is_null()
    {
        bail!("Cannot capture restorable device appearance/foreground");
    }
    let viewport = json!({
        "physical": emulator.device(&["shell", "wm", "size"])?,
        "density": emulator.device(&["shell", "wm", "density"])?,
        "abi": emulator.device(&["shell", "getprop", "ro.product.cpu.abi"])?,
        "api": api,
    });
    let artifacts = root().join("artifacts/calendar-ui").join(format!(
        "android-dev-host{}",
        if suite == "all" {
            String::new()
        } else {
            format!("-{suite}")
        }
    ));
    let project = root().join("apps/tv/.nsh/calendar-tv-host");
    fs::create_dir_all(&project)?;
    fs::create_dir_all(&artifacts)?;
    let product = read_json(&root().join("apps/tv/nsh.json"))?;
    write_json(
        &project.join("nsh.json"),
        &json!({
            "name": "Calendar TSX Host Acceptance",
            "id": "dev.hongguo.calendarhost",
            "version": "0.0.0",
            "build": 1,
            "dependencies": product["dependencies"],
            "theme": "../../../../packages/ui/theme.tv.json",
            "appearance": "system",
            "capabilities": { "network": { "hosts": ["127.0.0.1"] } },
        }),
    )?;
    copy_file(
        &root().join("apps/tv/assets").join(LOGO),
        &project.join(LOGO),
    )?;
    let mut fixture = calendar_fixture(CalendarOptions::default())?;
    let port = fixture.port;
    let origin = fixture.origin.clone();
    let mut errors = Vec::new();
    let mut cleanup = Vec::new();
    let mut runs = Vec::new();
    let mut reversed = false;
    let reverse_owned = initial["reverse"]
        .as_str()
        .unwrap_or("")
        .lines()
        .any(|line| {
            line.split_whitespace()
                .any(|token| token == format!("tcp:{port}"))
        });
    let result: Result<()> = (|| {
        if reverse_owned {
            bail!("Fixture reverse port already belongs to another mapping");
        }
        let mapping = format!("tcp:{port}");
        emulator.device_run(&["reverse", &mapping, &mapping])?;
        reversed = true;
        let origin_json = serde_json::to_string(&origin)?;
        write_text(
            &project.join("App.tsx"),
            &format!(
                "import {{mount}} from 'nsh';\nimport {{App}} from '../../../../packages/app/src/tv/index';\nimport {{configureClient}} from '../../../../packages/core-client/src/index';\nimport logoMark from './{LOGO}';\nconfigureClient({origin_json});\nmount(() => <App logoMark={{logoMark}} />);\n"
            ),
        )?;
        let profiles = [
            ("light", "light", "no", "1.0"),
            ("dark", "dark", "yes", "1.0"),
            ("large-text", "dark", "yes", "1.3"),
        ];
        let selected = if suite == "focus" {
            &profiles[..1]
        } else {
            &profiles[..]
        };
        for (name, theme, night, font) in selected {
            emulator.device_run(&["shell", "cmd", "uimode", "night", night])?;
            emulator.device_run(&["shell", "settings", "put", "system", "font_scale", font])?;
            let actual_font = read_font_scale(&emulator)?;
            if actual_font.parse::<f64>().ok() != font.parse::<f64>().ok() {
                bail!("Android font scale did not apply");
            }
            let directory = artifacts.join(name);
            fs::create_dir_all(&directory)?;
            let directory_json = serde_json::to_string(&directory.to_string_lossy().to_string())?;
            let shared_file = format!("{name}-shared.test.tsx");
            write_text(
                &project.join(&shared_file),
                &format!(
                    "import {{registerCalendarHostTests}} from '../../../../packages/app/test/CalendarHost';\nregisterCalendarHostTests('./App.tsx', {directory_json}, 'android', 'tv');\n"
                ),
            )?;
            let live_file = format!("{name}-live.test.tsx");
            let live = LIVE_TEST
                .replace("__PROFILE__", name)
                .replace("__THEME__", theme)
                .replace(
                    "__CALENDAR_IMAGE__",
                    &serde_json::to_string(
                        &directory
                            .join("images-calendar.png")
                            .to_string_lossy()
                            .to_string(),
                    )?,
                )
                .replace(
                    "__DATE_FOCUS_IMAGE__",
                    &serde_json::to_string(
                        &directory
                            .join("images-date-focus.png")
                            .to_string_lossy()
                            .to_string(),
                    )?,
                )
                .replace(
                    "__ANNOUNCEMENT_IMAGE__",
                    &serde_json::to_string(
                        &directory
                            .join("images-announcement.png")
                            .to_string_lossy()
                            .to_string(),
                    )?,
                )
                .replace(
                    "__NEW_SERIES_IMAGE__",
                    &serde_json::to_string(
                        &directory
                            .join("images-new-series.png")
                            .to_string_lossy()
                            .to_string(),
                    )?,
                );
            write_text(&project.join(&live_file), &live)?;
            let focus_file = format!("{name}-focus.test.tsx");
            let focus = FOCUS_TEST
                .replace("__PROFILE__", name)
                .replace("__THEME__", theme)
                .replace(
                    "__AFTER_CLOSE__",
                    &serde_json::to_string(
                        &directory
                            .join("focus-after-close.png")
                            .to_string_lossy()
                            .to_string(),
                    )?,
                )
                .replace(
                    "__AFTER_ENTER__",
                    &serde_json::to_string(
                        &directory
                            .join("focus-after-enter.png")
                            .to_string_lossy()
                            .to_string(),
                    )?,
                );
            write_text(&project.join(&focus_file), &focus)?;
            let selected_files: Vec<(&str, &str)> = match suite.as_str() {
                "live" => vec![(
                    "live loopback covers and read-only announcements",
                    live_file.as_str(),
                )],
                "focus" => vec![("source keyboard activation evidence", focus_file.as_str())],
                _ => vec![
                    ("shared production calendar suite", shared_file.as_str()),
                    (
                        "live loopback covers and read-only announcements",
                        live_file.as_str(),
                    ),
                    ("source keyboard activation evidence", focus_file.as_str()),
                ],
            };
            for (label, file) in selected_files {
                let mut record = json!({
                    "profile": name,
                    "name": label,
                    "file": file,
                    "requestedFont": font,
                    "actualFont": actual_font,
                    "beforeNight": emulator.device(&["shell", "cmd", "uimode", "night"])?,
                });
                println!("Calendar Android development host: {name}: {label}");
                run_in(
                    executable("nsh"),
                    &["test", file, "--target", "android"],
                    &project,
                    &environment,
                )?;
                record["passed"] = json!(true);
                record["afterNight"] =
                    json!(emulator.device(&["shell", "cmd", "uimode", "night"])?);
                runs.push(record);
            }
        }
        if !fixture.writes().is_empty() || !fixture.unknown().is_empty() {
            bail!("Live fixture received mutations or an unrelated route");
        }
        let boundary =
            Regex::new(r"/play/|/series/seasons|/lists/rank|series_id=30[12]|series_id=311")?;
        if fixture.reads().iter().any(|path| boundary.is_match(path)) {
            bail!("Calendar announced IDs crossed a playable or unrelated boundary");
        }
        Ok(())
    })();
    if let Err(error) = result {
        errors.push(format!("{error:#}"));
    }

    let source_sha256 = sha256_file(&root().join("packages/app/src/tv/CalendarContent.tsx"))?;
    let had_errors = !errors.is_empty();
    attempt(&mut errors, &mut cleanup, "capture-failure", || {
        if !had_errors {
            return Ok(());
        }
        emulator.device_run(&[
            "shell",
            "screencap",
            "-p",
            "/sdcard/calendar-host-failure.png",
        ])?;
        emulator.device_run(&[
            "pull",
            "/sdcard/calendar-host-failure.png",
            artifacts.join("failure.png").to_string_lossy().as_ref(),
        ])?;
        emulator.device_run(&["shell", "rm", "/sdcard/calendar-host-failure.png"])?;
        write_text(
            &artifacts.join("failure-logcat.txt"),
            &emulator.device(&["logcat", "-d", "-t", "250"])?,
        )
    });
    let initial_font = initial["font"].as_str().unwrap_or("").to_string();
    attempt(&mut errors, &mut cleanup, "font", || {
        let args = font_scale_restore_args(&initial_font);
        let refs = args.iter().map(String::as_str).collect::<Vec<_>>();
        emulator.device_run(&refs)
    });
    let initial_night_owned = initial_night.to_string();
    attempt(&mut errors, &mut cleanup, "appearance", || {
        emulator.device_run(&["shell", "cmd", "uimode", "night", &initial_night_owned])
    });
    if reversed {
        attempt(&mut errors, &mut cleanup, "reverse", || {
            let mapping = format!("tcp:{port}");
            emulator.device_run(&["reverse", "--remove", &mapping])
        });
    }
    if initial["hostStopped"].as_bool().unwrap_or(false) {
        attempt(&mut errors, &mut cleanup, "stop-development-host", || {
            emulator.device_run(&["shell", "am", "force-stop", HOST_PACKAGE])
        });
    }
    let initial_foreground = initial["foreground"]
        .as_str()
        .ok_or_else(|| anyhow!("Cannot capture foreground activity"))?
        .to_string();
    attempt(&mut errors, &mut cleanup, "foreground", || {
        emulator.device_run(&["shell", "am", "start", "-W", "-n", &initial_foreground])
    });
    let mut restored = Value::Null;
    attempt(&mut errors, &mut cleanup, "readback", || {
        let readback = json!({
            "font": read_font_scale(&emulator)?,
            "night": parse_night_mode(&emulator.device(&["shell", "cmd", "uimode", "night"])?)?,
            "reverse": emulator.device(&["reverse", "--list"])?,
            "foreground": resumed_activity(&emulator)?,
            "production": apk_digests(&emulator, PRODUCT_PACKAGE)?,
            "host": apk_digests(&emulator, HOST_PACKAGE)?,
            "hostStopped": host_stopped(&emulator)?,
        });
        restored = readback.clone();
        if readback["font"].as_str() != Some(initial_font.as_str())
            || readback["night"].as_str() != Some(initial_night)
            || readback["reverse"].as_str() != initial["reverse"].as_str()
            || readback["foreground"].as_str() != Some(initial_foreground.as_str())
            || readback["production"] != initial["production"]
            || readback["hostStopped"].as_bool() != initial["hostStopped"].as_bool()
        {
            bail!("Android device state or production APK restoration differed");
        }
        Ok(())
    });
    attempt(&mut errors, &mut cleanup, "request-evidence", || {
        write_json(
            &artifacts.join("requests.json"),
            &serde_json::to_value(fixture.requests()).unwrap_or(Value::Null),
        )
    });
    attempt(&mut errors, &mut cleanup, "fixture-close", || {
        fixture.close();
        Ok(())
    });
    let report = json!({
        "scope": "NSH Android development host on TV emulator, shared production TSX only; no production MainActivity/TvRemote, physical remote, native core or standalone install claim",
        "serial": emulator.serial(),
        "viewport": viewport,
        "sourceSha256": source_sha256,
        "initial": initial,
        "restored": restored,
        "runs": runs,
        "cleanup": cleanup,
        "errors": errors,
    });
    if let Err(error) = write_json(&artifacts.join("restoration.json"), &report) {
        errors.push(format!("restoration-report: {error:#}"));
    }
    if errors.len() == 1 {
        bail!("{}", errors[0]);
    }
    if !errors.is_empty() {
        bail!(
            "Calendar Android host acceptance or restoration failed:\n{}",
            errors.join("\n")
        );
    }
    Ok(())
}

const LIVE_TEST: &str = r#"import {test,open,expect} from 'nsh/test';
test('calendar live __PROFILE__: loopback covers and read-only announcements', async()=>{
 const app=await open('./App.tsx',{network:'live',colorScheme:'__THEME__'});
 await app.press('id:nav-discover'); await app.press('id:discover-calendar'); await app.waitFor('id:calendar-upcoming-301'); await app.wait(400);
 await app.screenshot(__CALENDAR_IMAGE__);
 await app.press('id:calendar-date-20261114'); await app.keyboard.press('right'); await app.wait(200);
 await app.screenshot(__DATE_FOCUS_IMAGE__);
 await app.press('id:calendar-upcoming-301'); await app.waitFor('id:calendar-reservation'); await app.wait(400);
 await app.screenshot(__ANNOUNCEMENT_IMAGE__);
 await app.press('id:calendar-announcement-close'); await app.press('id:calendar-mode-new'); await app.waitFor('id:calendar-released-201'); await app.wait(400);
 await app.screenshot(__NEW_SERIES_IMAGE__);
 expect(app.requests().every(request=>request.method==='GET')).toBe(true); app.dispose();
}, 90000);
"#;

const FOCUS_TEST: &str = r#"import {test,open,expect} from 'nsh/test';
test('calendar focus __PROFILE__: source keyboard activation evidence', async()=>{
 const app=await open('./App.tsx',{network:'live',colorScheme:'__THEME__'});
 await app.press('id:nav-discover'); await app.press('id:discover-calendar'); await app.waitFor('id:calendar-upcoming-301');
 await app.press('id:calendar-upcoming-301'); await app.waitFor('预约提醒暂未开放');
 await app.press('id:calendar-announcement-close'); await app.wait(250);
 await app.screenshot(__AFTER_CLOSE__);
 console.log('calendar-focus-after-close', JSON.stringify(app.texts()));
 await app.keyboard.press('enter'); await app.wait(500);
 await app.screenshot(__AFTER_ENTER__);
 console.log('calendar-focus-after-enter', JSON.stringify(app.texts()));
 expect(app.shows('id:calendar-announcement-close')).toBe(true); app.dispose();
}, 60000);
"#;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn calendar_suite_arguments_are_strict() {
        assert_eq!(parse_suite(&[]).unwrap(), "all");
        assert_eq!(parse_suite(&["focus".to_string()]).unwrap(), "focus");
        assert!(parse_suite(&["unknown".to_string()]).is_err());
        assert!(parse_suite(&["all".to_string(), "extra".to_string()]).is_err());
    }
}
