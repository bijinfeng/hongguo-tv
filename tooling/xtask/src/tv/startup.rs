use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::Path;
use std::thread;
use std::time::{Duration, Instant};

use anyhow::{Result, anyhow, bail};
use regex::Regex;
use serde_json::Value;

use super::{
    Emulator, android_sdk, executable, font_scale_restore_args, package_tv_host, parse_night_mode,
    read_json, root, run_in, tv_abi_with, tv_api_level_with, tv_host_environment,
    tv_rust_environment, write_text,
};
use crate::cli::Target;
use crate::process::{env_set, executable_name};

const APP_ID: &str = "dev.hongguo.tv";
const ENTRY: &str = "NativeStartupRemote.generated.tsx";

fn parse_mode(args: &[String]) -> Result<String> {
    let mode = args.first().map(String::as_str).unwrap_or("host");
    if args.len() > 1 || !["host", "remote"].contains(&mode) {
        bail!("Expected startup [host|remote]");
    }
    Ok(mode.to_string())
}

fn native_startup_host() -> Result<()> {
    let environment = tv_host_environment()?;
    let adb = android_sdk(&environment)
        .join("platform-tools")
        .join(executable_name("adb"));
    let emulator = super::tv_emulator(
        &adb,
        "Start exactly one Android TV emulator.",
        &environment,
        None,
    )?;
    let previous = emulator.device(&["shell", "settings", "get", "system", "font_scale"])?;
    let app = root().join("apps/tv");
    let artifacts = root().join("artifacts/playback/native-startup-android");
    fs::create_dir_all(&artifacts)?;
    let mut nsh_environment = tv_rust_environment()?;
    env_set(&mut nsh_environment, "CARGO_PROFILE_DEV_STRIP", "debuginfo");
    let mut errors = Vec::new();
    for scale in ["1.0", "1.3"] {
        let step: Result<()> = (|| {
            emulator.device_run(&["shell", "settings", "put", "system", "font_scale", scale])?;
            let file = app.join(".nsh/NativeStartupHost.test.tsx");
            let source = HOST_TEST
                .replace("__SCALE__", scale)
                .replace(
                    "__LOADING_LIGHT__",
                    &serde_json::to_string(
                        &artifacts
                            .join(format!("loading-light-{scale}.png"))
                            .to_string_lossy()
                            .to_string(),
                    )?,
                )
                .replace(
                    "__LOADING_DARK__",
                    &serde_json::to_string(
                        &artifacts
                            .join(format!("loading-dark-{scale}.png"))
                            .to_string_lossy()
                            .to_string(),
                    )?,
                )
                .replace(
                    "__FAILURE_LIGHT__",
                    &serde_json::to_string(
                        &artifacts
                            .join(format!("failure-light-{scale}.png"))
                            .to_string_lossy()
                            .to_string(),
                    )?,
                )
                .replace(
                    "__FAILURE_DARK__",
                    &serde_json::to_string(
                        &artifacts
                            .join(format!("failure-dark-{scale}.png"))
                            .to_string_lossy()
                            .to_string(),
                    )?,
                )
                .replace(
                    "__READY_DARK__",
                    &serde_json::to_string(
                        &artifacts
                            .join(format!("ready-dark-{scale}.png"))
                            .to_string_lossy()
                            .to_string(),
                    )?,
                );
            write_text(&file, &source)?;
            let file = file.to_string_lossy().into_owned();
            run_in(
                executable("nsh"),
                &["test", &file, "--target", "android"],
                &app,
                &nsh_environment,
            )
        })();
        if let Err(error) = step {
            errors.push(format!("{error:#}"));
            break;
        }
    }
    let restore = font_scale_restore_args(&previous);
    let refs = restore.iter().map(String::as_str).collect::<Vec<_>>();
    if let Err(error) = emulator.device_run(&refs) {
        errors.push(error.to_string());
    }
    if errors.len() == 1 {
        bail!("{}", errors[0]);
    }
    if !errors.is_empty() {
        bail!(
            "Native startup host acceptance failed:\n{}",
            errors.join("\n")
        );
    }
    Ok(())
}

fn snapshot(emulator: &Emulator, xml_path: &str) -> Result<String> {
    emulator.device(&["shell", "uiautomator", "dump", xml_path])?;
    emulator.device(&["shell", "cat", xml_path])
}

fn wait_for(emulator: &Emulator, xml_path: &str, text: &str) -> Result<String> {
    let deadline = Instant::now() + Duration::from_secs(15);
    loop {
        let xml = snapshot(emulator, xml_path)?;
        if xml.contains(text) {
            return Ok(xml);
        }
        if Instant::now() >= deadline {
            bail!("Startup did not show {text}");
        }
        thread::sleep(Duration::from_millis(200));
    }
}

fn capture(
    emulator: &Emulator,
    artifacts: &Path,
    name: &str,
    xml: &str,
    png_path: &str,
) -> Result<()> {
    write_text(&artifacts.join(format!("{name}.xml")), xml)?;
    emulator.device_run(&["shell", "screencap", "-p", png_path])?;
    emulator.device_run(&[
        "pull",
        png_path,
        artifacts
            .join(format!("{name}.png"))
            .to_string_lossy()
            .as_ref(),
    ])
}

fn retry_focused(xml: &str) -> Result<bool> {
    let node_re = Regex::new(r"<node\b[^>]*>")?;
    let label_re = Regex::new(r#"(?:text|content-desc)="重试""#)?;
    Ok(node_re
        .find_iter(xml)
        .any(|node| node.as_str().contains("focused=\"true\"") && label_re.is_match(node.as_str())))
}

fn native_startup_remote() -> Result<()> {
    let environment = tv_host_environment()?;
    let abi = tv_abi_with(&environment)?;
    let api = tv_api_level_with(&environment)?;
    let adb = android_sdk(&environment)
        .join("platform-tools")
        .join(executable_name("adb"));
    let emulator = super::tv_emulator(&adb, "Start one TV emulator", &environment, None)?;
    if emulator.device(&["shell", "getprop", "ro.build.version.sdk"])? != api {
        bail!("Requires the pinned TV API {api} emulator.");
    }
    if !emulator.device(&["reverse", "--list"])?.is_empty() {
        bail!("Remove computer reverse rules before this test");
    }
    let previous_night = parse_night_mode(&emulator.device(&["shell", "cmd", "uimode", "night"])?)?;
    let previous_scale = emulator.device(&["shell", "settings", "get", "system", "font_scale"])?;
    let artifacts = root().join("artifacts/playback/native-startup-remote");
    fs::create_dir_all(&artifacts)?;
    let entry_path = root().join("apps/tv").join(ENTRY);
    let mut file = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&entry_path)
        .map_err(|error| anyhow!("cannot create {}: {error}", entry_path.display()))?;
    file.write_all(REMOTE_ENTRY.as_bytes())?;
    drop(file);
    let xml_path = "/data/local/tmp/hongguo-native-startup.xml";
    let png_path = "/data/local/tmp/hongguo-native-startup.png";
    let mut errors = Vec::new();
    let result: Result<()> = (|| {
        let out = root().join("apps/tv/.nsh/out");
        if out.exists() {
            fs::remove_dir_all(&out)?;
        }
        crate::process::nsh(&["build", ENTRY], Some(Target::Tv))?;
        crate::process::nsh(
            &["package", ENTRY, "--target", "android", "--abi", &abi],
            Some(Target::Tv),
        )?;
        package_tv_host()?;
        let metadata = read_json(&root().join("apps/tv/nsh.json"))?;
        let name = metadata
            .get("name")
            .and_then(Value::as_str)
            .ok_or_else(|| anyhow!("apps/tv/nsh.json is missing name"))?;
        let apk = root().join("apps/tv/.nsh/out").join(format!("{name}.apk"));
        emulator.device_run(&["install", "-r", apk.to_string_lossy().as_ref()])?;
        for (name, night, scale) in [
            ("light", "no", "1.0"),
            ("dark", "yes", "1.0"),
            ("large-text", "yes", "1.3"),
        ] {
            emulator.device_run(&["shell", "cmd", "uimode", "night", night])?;
            emulator.device_run(&["shell", "settings", "put", "system", "font_scale", scale])?;
            emulator.device_run(&["shell", "am", "force-stop", APP_ID])?;
            emulator.device_run(&[
                "shell",
                "am",
                "start",
                "-n",
                &format!("{APP_ID}/.MainActivity"),
            ])?;
            wait_for(
                &emulator,
                xml_path,
                "加载失败：记录暂时无法读写，请检查可用空间和访问权限后重试",
            )?;
            emulator.device_run(&["shell", "input", "keyevent", "20"])?;
            let failed = snapshot(&emulator, xml_path)?;
            if !retry_focused(&failed)? {
                bail!("{name}: retry focus");
            }
            capture(
                &emulator,
                &artifacts,
                &format!("retry-{name}"),
                &failed,
                png_path,
            )?;
            emulator.device_run(&["shell", "input", "keyevent", "23"])?;
            let ready = wait_for(&emulator, xml_path, "去找剧")?;
            capture(
                &emulator,
                &artifacts,
                &format!("ready-{name}"),
                &ready,
                png_path,
            )?;
            println!("PASS {name}: failed open, visible remote focus, DPAD retry into shared App");
        }
        println!("Native startup TV remote: 3 appearance/font cases passed (synthetic core)");
        Ok(())
    })();
    if let Err(error) = result {
        errors.push(format!("{error:#}"));
    }
    let restore = [
        (
            "stop-app",
            emulator.device_run(&["shell", "am", "force-stop", APP_ID]),
        ),
        (
            "night",
            emulator.device_run(&["shell", "cmd", "uimode", "night", &previous_night]),
        ),
        ("font", {
            let args = font_scale_restore_args(&previous_scale);
            let refs = args.iter().map(String::as_str).collect::<Vec<_>>();
            emulator.device_run(&refs)
        }),
        (
            "device-files",
            emulator.device_run(&["shell", "rm", "-f", xml_path, png_path]),
        ),
        (
            "generated-entry",
            fs::remove_file(&entry_path).map_err(Into::into),
        ),
    ];
    for (name, outcome) in restore {
        if let Err(error) = outcome {
            errors.push(format!("{name}: {error:#}"));
        }
    }
    if errors.len() == 1 {
        bail!("{}", errors[0]);
    }
    if !errors.is_empty() {
        bail!(
            "TV startup remote acceptance failed:\n{}",
            errors.join("\n")
        );
    }
    Ok(())
}

pub fn run(args: &[String]) -> Result<()> {
    match parse_mode(args)?.as_str() {
        "host" => native_startup_host(),
        "remote" => native_startup_remote(),
        _ => unreachable!(),
    }
}

const HOST_TEST: &str = r#"import { expect, open, test } from 'nsh/test';
test('native startup notice and retry on Android (font __SCALE__)', async () => {
  const loading = await open('../NativeStartupPreview.tsx', { host: { params: { scenario: 'late', target: 'tv', presentation: true } }, colorScheme: 'light', network: {} });
  await loading.waitFor('正在打开…');
  await loading.screenshot(__LOADING_LIGHT__);
  await loading.setColorScheme('dark');
  await loading.screenshot(__LOADING_DARK__);
  loading.dispose();
  const app = await open('../NativeStartupPreview.tsx', { host: { params: { scenario: 'failure', target: 'tv', presentation: true } }, colorScheme: 'light', network: {} });
  await app.waitFor('加载失败：记录暂时无法读写，请检查可用空间和访问权限后重试');
  await app.screenshot(__FAILURE_LIGHT__);
  await app.setColorScheme('dark');
  await app.screenshot(__FAILURE_DARK__);
  await app.press('重试');
  await app.waitFor('id:app-tv');
  expect(app.requests().some((r) => r.url.includes('/api/v1'))).toBe(false);
  await app.screenshot(__READY_DARK__);
  app.dispose();
});
"#;

const REMOTE_ENTRY: &str = r#"import { mount } from 'nsh';
import { NativeApp } from '../../packages/app/src/tv/index';
import logoMark from './assets/hongguo-logo.png';
let attempts = 0;
mount(() => <NativeApp logoMark={logoMark} runtime={{ mode: 'native' }} openCore={async () => {
  if (++attempts === 1) throw new Error(JSON.stringify({ body: { code: 'LIBRARY_STORAGE_UNAVAILABLE', error: '观看记录暂时无法读取，请重试' } }));
  return {
    origin: () => 'http://127.0.0.1:18765', close() {}, dispose() {},
    start(path: string) { return {
      result: async () => JSON.stringify({ status: path === '/api/v1/account' ? 501 : 200, body: path === '/api/v1/account' ? { ok: false, code: 'CORE_NOT_IMPLEMENTED', error: '此功能尚未开放' } : { ok: true, data: { entries: [], favorites: [], owner_id: '' } } }),
      accept() {}, cancel() {}, dispose() {},
    }; },
  };
}} />);
"#;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn startup_mode_is_strict() {
        assert_eq!(parse_mode(&[]).unwrap(), "host");
        assert_eq!(parse_mode(&["remote".to_string()]).unwrap(), "remote");
        assert!(parse_mode(&["bogus".to_string()]).is_err());
        assert!(parse_mode(&["host".to_string(), "extra".to_string()]).is_err());
    }

    #[test]
    fn retry_focus_requires_a_focused_retry_node() {
        assert!(retry_focused(r#"<node text="重试" focused="true"/>"#).unwrap());
        assert!(retry_focused(r#"<node content-desc="重试" focused="true"/>"#).unwrap());
        assert!(!retry_focused(r#"<node text="重试" focused="false"/>"#).unwrap());
        assert!(!retry_focused(r#"<node text="其他" focused="true"/>"#).unwrap());
    }
}
