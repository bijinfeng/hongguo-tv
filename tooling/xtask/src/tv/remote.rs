use std::fs;
use std::path::{Path, PathBuf};
use std::time::Duration;

use anyhow::{Context, Result, anyhow, bail};
use regex::Regex;
use serde::Serialize;
use serde_json::{Value, json};

use super::{
    Emulator, android_sdk, copy_dir, copy_file, executable, font_scale_restore_args,
    parse_night_mode, prepare_tv_branding, read_json, root, run_in, run_tv_gradle, tv_abi_with,
    tv_api_level_with, write_json, write_text, write_tv_theme_resources,
};
use crate::process::{executable_name, nsh_version};

const PRODUCT_ID: &str = "dev.hongguo.tv";
const LOGO: &str = "hongguo-logo.png";

#[derive(Clone, Debug)]
pub struct RemoteLayout {
    pub project: PathBuf,
    pub app: PathBuf,
    pub tsx: PathBuf,
    pub artifacts: PathBuf,
    pub app_id: String,
    pub abi: String,
    pub port: u16,
}

impl RemoteLayout {
    pub fn new(project_name: &str, app_id: &str, artifact_family: &str) -> Result<Self> {
        let environment = std::env::vars().collect::<Vec<_>>();
        let abi = tv_abi_with(&environment)?;
        let project = root().join("apps/tv/.nsh").join(project_name);
        let artifacts = root()
            .join("artifacts")
            .join(artifact_family)
            .join("android-real-adapter")
            .join(timestamp());
        Ok(Self {
            app: project.join("app"),
            tsx: project.join("tsx"),
            project,
            artifacts,
            app_id: app_id.to_string(),
            abi,
            port: 0,
        })
    }
}

#[derive(Clone, Copy, Debug)]
pub struct RemoteProjectSpec<'a> {
    pub project_name: &'a str,
    pub app_id: &'a str,
    pub label: &'a str,
    pub test_runner: &'a str,
    pub android_test_sources: &'a [&'a str],
}

#[derive(Clone, Debug, Serialize)]
pub struct DeviceSnapshot {
    pub font: String,
    pub night: String,
    pub reverse: String,
    pub foreground: String,
    pub production: Vec<Value>,
}

#[derive(Clone, Copy, Debug, Default)]
pub struct InstallState {
    pub host_installed: bool,
    pub tests_installed: bool,
    pub reversed: bool,
}

pub struct RestoreOptions<'a> {
    pub app_id: &'a str,
    pub state: InstallState,
    pub reverse_port: Option<u16>,
    pub artifacts: &'a Path,
    pub failed: bool,
}

pub struct RestorationReport<'a> {
    pub scope: &'a str,
    pub serial: &'a str,
    pub inputs: &'a Value,
    pub initial: &'a Value,
    pub restored: &'a Value,
    pub runs: &'a Value,
    pub cleanup: &'a [Value],
    pub errors: &'a [String],
}

pub fn timestamp() -> String {
    chrono::Utc::now()
        .format("%Y-%m-%dT%H-%M-%S-%3fZ")
        .to_string()
}

pub fn validate_toolchain() -> Result<()> {
    let toolchain = read_json(&root().join("tooling/tv-toolchain.json"))?;
    let expected = toolchain
        .pointer("/nsh/version")
        .and_then(Value::as_str)
        .ok_or_else(|| anyhow!("tooling/tv-toolchain.json is missing nsh.version"))?;
    let actual = nsh_version()?;
    if expected != actual {
        bail!("TV embedding toolchain version differs");
    }
    Ok(())
}

pub fn require_build_space(path: &Path) -> Result<()> {
    fs::create_dir_all(path)?;
    #[cfg(unix)]
    {
        let stats = rustix::fs::statvfs(path)
            .with_context(|| format!("cannot inspect free space for {}", path.display()))?;
        let available = stats.f_bavail.saturating_mul(stats.f_frsize);
        if available < 1024_u64 * 1024 * 1024 {
            bail!("Java-only packaging requires at least 1GiB free");
        }
    }
    #[cfg(not(unix))]
    let _ = path;
    Ok(())
}

fn sentry_dependency() -> Result<String> {
    let text = fs::read_to_string(root().join("apps/tv/android/app/build.gradle"))?;
    let pattern =
        Regex::new(r#"implementation\s+['"](io\.sentry:sentry-android(?:-core)?:[^'"]+)['"]"#)?;
    pattern
        .captures(&text)
        .and_then(|capture| capture.get(1))
        .map(|capture| capture.as_str().to_string())
        .ok_or_else(|| anyhow!("Production host must declare its diagnostics dependency"))
}

fn quoted_path(path: &Path) -> String {
    let value = path
        .to_string_lossy()
        .replace('\\', "\\\\")
        .replace('\'', "\\'");
    format!("'{value}'")
}

fn gradle_dependency_block() -> Result<String> {
    let production = fs::read_to_string(root().join("apps/tv/android/app/build.gradle"))?;
    let sentry = sentry_dependency()?;
    let mut dependencies = [
        format!(
            "implementation files({})",
            quoted_path(&root().join("apps/tv/.nsh/android-host/nsh-classes.jar"))
        ),
        format!("implementation {sentry:?}"),
    ];
    // Keep the production diagnostics dependency spelling, including its version pin.
    let pattern = Regex::new(r#"implementation\s+['"](io\.sentry:[^'"]+)['"]"#)?;
    if let Some(capture) = pattern.captures(&production) {
        let raw = capture.get(0).map(|value| value.as_str()).unwrap_or("");
        if !raw.is_empty() {
            dependencies[1] = raw.to_string();
        }
    }
    Ok(dependencies.join("\n"))
}

/// Generate the isolated Java-only Gradle project used by the real TV adapter suites.
pub fn prepare_isolated_project(spec: RemoteProjectSpec<'_>, layout: &RemoteLayout) -> Result<()> {
    for path in [
        &layout.app,
        &layout.tsx,
        &layout.project.join("res/values"),
        &layout.project.join("res/values-night"),
    ] {
        fs::create_dir_all(path)?;
    }
    let production_host = root().join("apps/tv/android");
    let embedded = root().join("apps/tv/.nsh/android-host");
    let toolchain = read_json(&root().join("tooling/tv-toolchain.json"))?;
    let release = read_json(&root().join("tooling/release-policy.json"))?;
    let product_metadata = read_json(&root().join("apps/tv/nsh.json"))?;
    let compile_sdk = toolchain
        .pointer("/android/platform")
        .and_then(Value::as_str)
        .and_then(|value| value.strip_prefix("android-"))
        .and_then(|value| value.parse::<u32>().ok())
        .ok_or_else(|| anyhow!("tooling/tv-toolchain.json is missing android.platform"))?;
    let build_tools = toolchain
        .pointer("/android/buildTools")
        .and_then(Value::as_str)
        .ok_or_else(|| anyhow!("tooling/tv-toolchain.json is missing android.buildTools"))?;
    let min_sdk = toolchain
        .pointer("/android/minSdk")
        .and_then(Value::as_u64)
        .ok_or_else(|| anyhow!("tooling/tv-toolchain.json is missing android.minSdk"))?;
    let target_sdk = toolchain
        .pointer("/android/targetSdk")
        .and_then(Value::as_u64)
        .ok_or_else(|| anyhow!("tooling/tv-toolchain.json is missing android.targetSdk"))?;
    let certificate = release
        .pointer("/tv/signingCertificateSha256")
        .and_then(Value::as_str)
        .ok_or_else(|| {
            anyhow!("tooling/release-policy.json is missing tv.signingCertificateSha256")
        })?;

    write_text(
        &layout.project.join("settings.gradle"),
        &format!(
            "pluginManagement {{ repositories {{ google(); mavenCentral(); gradlePluginPortal() }} }}\n\
             dependencyResolutionManagement {{ repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS); repositories {{ google(); mavenCentral() }} }}\n\
             rootProject.name = '{}'\ninclude ':app'\n",
            spec.project_name
        ),
    )?;
    write_text(
        &layout.project.join("build.gradle"),
        "plugins { id 'com.android.application' version '8.13.2' apply false }\n",
    )?;
    copy_file(
        &production_host.join("gradle.properties"),
        &layout.project.join("gradle.properties"),
    )?;

    let test_sources = spec
        .android_test_sources
        .iter()
        .map(|source| quoted_path(&root().join(source)))
        .collect::<Vec<_>>()
        .join(", ");
    let build_gradle = format!(
        "plugins {{ id 'com.android.application' }}\n\
         android {{\n\
         namespace 'dev.hongguo.tv'\n\
         compileSdk {compile_sdk}\n\
         buildToolsVersion {}\n\
         buildFeatures {{ buildConfig true }}\n\
         defaultConfig {{\n\
         applicationId {}\n\
         minSdk {min_sdk}\n\
         targetSdk {target_sdk}\n\
         versionCode 1\n\
         versionName '0.0.0-acceptance'\n\
         resValue 'string', 'app_name', {}\n\
         testInstrumentationRunner {}\n\
         buildConfigField 'String', 'UPDATE_CERTIFICATE_SHA256', {}\n\
         buildConfigField 'String', 'SENTRY_DSN', '\"\"'\n\
         ndk {{ abiFilters '{}' }}\n\
         }}\n\
         sourceSets.main {{\n\
         manifest.srcFile {}\n\
         java.srcDirs = [{}]\n\
         res.srcDirs = [{}, {}]\n\
         assets.srcDirs = [{}]\n\
         jniLibs.srcDirs = [{}]\n\
         }}\n\
         sourceSets.androidTest.java.srcDirs = [{test_sources}]\n\
         compileOptions {{ sourceCompatibility JavaVersion.VERSION_17; targetCompatibility JavaVersion.VERSION_17 }}\n\
         packaging {{ jniLibs {{ useLegacyPackaging = false }} }}\n\
         }}\n\
         dependencies {{\n{}\n}}\n",
        quoted_path(Path::new(build_tools)),
        quoted_path(Path::new(&layout.app_id)),
        quoted_path(Path::new(spec.label)),
        quoted_path(Path::new(spec.test_runner)),
        quoted_path(Path::new(&format!("\"{certificate}\""))),
        layout.abi,
        quoted_path(&layout.app.join("AndroidManifest.xml")),
        quoted_path(&production_host.join("app/src/main/java")),
        quoted_path(&production_host.join("app/src/main/res")),
        quoted_path(&layout.project.join("res")),
        quoted_path(&layout.project.join("assets")),
        quoted_path(&embedded.join("jni")),
        gradle_dependency_block()?,
    );
    write_text(&layout.app.join("build.gradle"), &build_gradle)?;

    let manifest = fs::read_to_string(production_host.join("app/src/main/AndroidManifest.xml"))?;
    let manifest = manifest.replace(
        "android:label=\"@string/app_name\"",
        &format!("android:label=\"{}\"", spec.label),
    );
    write_text(&layout.app.join("AndroidManifest.xml"), &manifest)?;

    prepare_tv_branding(&product_metadata, &root().join("apps/tv"), &layout.project)?;
    let theme = read_json(&root().join("packages/ui/theme.tv.json"))?;
    write_tv_theme_resources(
        &theme,
        &layout.project,
        &[
            "background",
            "primary",
            "primary-foreground",
            "cinema-focus",
        ],
    )?;
    Ok(())
}

/// Write the isolated TSX project that shares production UI and client code.
pub fn prepare_tsx_project(
    spec: RemoteProjectSpec<'_>,
    layout: &RemoteLayout,
    origin: &str,
    player_commands: bool,
    include_product_capabilities: bool,
) -> Result<()> {
    let product_metadata = read_json(&root().join("apps/tv/nsh.json"))?;
    let dependencies = product_metadata
        .get("dependencies")
        .cloned()
        .unwrap_or_else(|| json!({}));
    let mut capabilities = if include_product_capabilities {
        product_metadata
            .get("capabilities")
            .cloned()
            .unwrap_or_else(|| json!({}))
    } else {
        json!({})
    };
    if let Some(object) = capabilities.as_object_mut() {
        object.insert("network".to_string(), json!({ "hosts": ["127.0.0.1"] }));
        object.insert("statusBar".to_string(), json!(true));
    }
    write_json(
        &layout.tsx.join("nsh.json"),
        &json!({
            "name": spec.label,
            "id": spec.app_id,
            "version": "0.0.0",
            "build": 1,
            "theme": "../../../../../packages/ui/theme.tv.json",
            "appearance": "system",
            "dependencies": dependencies,
            "capabilities": capabilities,
        }),
    )?;
    copy_file(
        &root().join("apps/tv/nsh.lock"),
        &layout.tsx.join("nsh.lock"),
    )?;
    copy_file(
        &root().join("apps/tv/assets").join(LOGO),
        &layout.tsx.join(LOGO),
    )?;
    copy_dir(&root().join("apps/tv/locales"), &layout.tsx.join("locales"))?;
    write_json(
        &layout.tsx.join("tsconfig.json"),
        &json!({
            "extends": "./.nsh/tsconfig.json",
            "include": [
                "**/*.ts",
                "**/*.tsx",
                "../../../../../packages/*/src/**/*.ts",
                "../../../../../packages/*/src/**/*.tsx",
            ],
        }),
    )?;
    let origin_json = serde_json::to_string(origin)?;
    let app = if player_commands {
        format!(
            "import {{host, mount}} from 'nsh';\n\
             import {{App}} from '../../../../../packages/app/src/tv/index';\n\
             import {{configureClient}} from '../../../../../packages/core-client/src/index';\n\
             import {{subscribeFocus}} from '../../../focus';\n\
             import logoMark from './{LOGO}';\n\
             configureClient({origin_json});\n\
             mount(() => <App logoMark={{logoMark}} subscribeFocus={{subscribeFocus}} subscribePlayerCommands={{(receive) => host.on('player-command', receive)}} />);\n"
        )
    } else {
        format!(
            "import {{mount}} from 'nsh';\n\
             import {{App}} from '../../../../../packages/app/src/tv/index';\n\
             import {{configureClient}} from '../../../../../packages/core-client/src/index';\n\
             import {{subscribeFocus}} from '../../../focus';\n\
             import logoMark from './{LOGO}';\n\
             configureClient({origin_json});\n\
             mount(() => <App logoMark={{logoMark}} subscribeFocus={{subscribeFocus}} />);\n"
        )
    };
    write_text(&layout.tsx.join("App.tsx"), &app)?;
    Ok(())
}

pub fn build_and_install(
    layout: &RemoteLayout,
    emulator: &Emulator,
    environment: &[(String, String)],
    state: &mut InstallState,
) -> Result<()> {
    require_build_space(&layout.project)?;
    run_in(executable("nsh"), &["check"], &layout.tsx, environment)?;
    require_build_space(&layout.project)?;
    run_in(executable("nsh"), &["build"], &layout.tsx, environment)?;
    let output = layout.tsx.join(".nsh/out");
    let assets = layout.project.join("assets/nsh");
    let _ = fs::remove_dir_all(&assets);
    fs::create_dir_all(&assets)?;
    for name in ["bundle.nshc", "app.json", "capabilities.json"] {
        let source = output.join(name);
        if source.is_file() {
            copy_file(&source, &assets.join(name))?;
        }
    }
    copy_dir(&output.join("assets"), &assets.join("assets"))?;
    require_build_space(&layout.project)?;
    run_tv_gradle(
        &[
            "--no-daemon".to_string(),
            "--project-dir".to_string(),
            layout.project.to_string_lossy().into_owned(),
            "assembleDebug".to_string(),
            "assembleDebugAndroidTest".to_string(),
        ],
        &root().join("apps/tv/android"),
        environment,
        Some(Duration::from_secs(1800)),
    )?;
    emulator.device_run(&[
        "install",
        layout
            .app
            .join("build/outputs/apk/debug/app-debug.apk")
            .to_string_lossy()
            .as_ref(),
    ])?;
    state.host_installed = true;
    emulator.device_run(&[
        "shell",
        "cmd",
        "locale",
        "set-app-locales",
        &layout.app_id,
        "--locales",
        "zh-CN",
    ])?;
    emulator.device_run(&[
        "install",
        layout
            .app
            .join("build/outputs/apk/androidTest/debug/app-debug-androidTest.apk")
            .to_string_lossy()
            .as_ref(),
    ])?;
    state.tests_installed = true;
    let mapping = format!("tcp:{}", layout.port);
    emulator.device_run(&["reverse", &mapping, &mapping])?;
    state.reversed = true;
    Ok(())
}

pub fn apk_digests(emulator: &Emulator, package: &str) -> Result<Vec<Value>> {
    let output = emulator.device(&["shell", "pm", "path", package])?;
    let path_re = Regex::new(r"^/[A-Za-z0-9/_+~=.-]+\.apk$")?;
    let digest_re = Regex::new(r"^[a-f0-9]{64}$")?;
    let mut digests = Vec::new();
    for line in output.lines().filter(|line| !line.is_empty()) {
        let path = line
            .strip_prefix("package:")
            .ok_or_else(|| anyhow!("Unexpected production APK path"))?;
        if !path_re.is_match(path) {
            bail!("Unexpected production APK path");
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

pub fn resumed_activity(emulator: &Emulator) -> Result<Option<String>> {
    let output = emulator.device(&["shell", "dumpsys", "activity", "activities"])?;
    let regex = Regex::new(
        r"(?:topResumedActivity|mResumedActivity)=.*?\bu0\s+([A-Za-z0-9_.]+\/[A-Za-z0-9_.$]+)",
    )?;
    Ok(regex
        .captures(&output)
        .and_then(|capture| capture.get(1))
        .map(|value| value.as_str().to_string()))
}

pub fn read_font_scale(emulator: &Emulator) -> Result<String> {
    emulator.device(&["shell", "settings", "get", "system", "font_scale"])
}

pub fn capture_device(emulator: &Emulator) -> Result<DeviceSnapshot> {
    let font = read_font_scale(emulator)?;
    let night = parse_night_mode(&emulator.device(&["shell", "cmd", "uimode", "night"])?)?;
    let reverse = emulator.device(&["reverse", "--list"])?;
    let foreground = resumed_activity(emulator)?
        .ok_or_else(|| anyhow!("Cannot capture restorable device state"))?;
    if !["yes", "no", "auto", "custom"].contains(&night.as_str()) {
        bail!("Cannot capture restorable device state");
    }
    let production = apk_digests(emulator, PRODUCT_ID)?;
    Ok(DeviceSnapshot {
        font,
        night,
        reverse,
        foreground,
        production,
    })
}

pub fn installed_packages(emulator: &Emulator) -> Result<Vec<String>> {
    Ok(emulator
        .device(&["shell", "pm", "list", "packages"])?
        .lines()
        .map(str::to_string)
        .collect())
}

pub fn require_no_acceptance_packages(emulator: &Emulator, app_id: &str) -> Result<()> {
    let packages = installed_packages(emulator)?;
    if packages.iter().any(|line| {
        line == &format!("package:{app_id}") || line == &format!("package:{app_id}.test")
    }) {
        bail!("Isolated acceptance package already exists; preserve its state");
    }
    Ok(())
}

pub fn require_pinned_emulator(
    emulator: &Emulator,
    environment: &[(String, String)],
) -> Result<()> {
    let api = tv_api_level_with(environment)?;
    let sdk = emulator.device(&["shell", "getprop", "ro.build.version.sdk"])?;
    let features = emulator.device(&["shell", "pm", "list", "features"])?;
    if sdk != api || !features.contains("android.software.leanback_only") {
        bail!("Requires pinned Android TV API{api} emulator");
    }
    Ok(())
}

pub fn open_emulator(environment: &[(String, String)]) -> Result<Emulator> {
    let adb = android_sdk(environment)
        .join("platform-tools")
        .join(executable_name("adb"));
    let emulator = super::tv_emulator(
        &adb,
        "Requires one ready Android TV emulator",
        environment,
        None,
    )?;
    require_pinned_emulator(&emulator, environment)?;
    Ok(emulator)
}

pub fn apply_profile(emulator: &Emulator, night: &str, font: &str) -> Result<()> {
    emulator.device_run(&["shell", "cmd", "uimode", "night", night])?;
    emulator.device_run(&["shell", "settings", "put", "system", "font_scale", font])?;
    let actual = read_font_scale(emulator)?;
    if actual.parse::<f64>().ok() != font.parse::<f64>().ok() {
        bail!("Font setting did not apply");
    }
    Ok(())
}

pub fn capture_failure_logcat(emulator: &Emulator, artifacts: &Path, failed: bool) -> Result<()> {
    if !failed {
        return Ok(());
    }
    let logcat = emulator.device(&["logcat", "-d", "-t", "500"])?;
    write_text(&artifacts.join("failure-logcat.txt"), &(logcat + "\n"))
}

/// Restore every device setting and remove only the isolated acceptance packages.
pub fn restore_device(
    emulator: &Emulator,
    initial: &DeviceSnapshot,
    options: RestoreOptions<'_>,
) -> (Vec<Value>, Vec<String>, Value) {
    let RestoreOptions {
        app_id,
        state,
        reverse_port,
        artifacts,
        failed,
    } = options;
    let mut cleanup = Vec::new();
    let mut errors = Vec::new();
    let mut restore = |name: &str, action: &mut dyn FnMut() -> Result<()>| match action() {
        Ok(()) => cleanup.push(json!({ "name": name, "ok": true })),
        Err(error) => {
            cleanup.push(json!({ "name": name, "ok": false, "error": format!("{error:#}") }));
            errors.push(format!("{name}: {error:#}"));
        }
    };
    restore("failure-logcat", &mut || {
        capture_failure_logcat(emulator, artifacts, failed)
    });
    if state.host_installed {
        restore("stop-acceptance-host", &mut || {
            emulator.device_run(&["shell", "am", "force-stop", app_id])
        });
    }
    if state.tests_installed {
        restore("uninstall-acceptance-tests", &mut || {
            emulator.device_run(&["uninstall", &format!("{app_id}.test")])
        });
    }
    if state.host_installed {
        restore("uninstall-acceptance-host", &mut || {
            emulator.device_run(&["uninstall", app_id])
        });
    }
    restore("font", &mut || {
        let args = font_scale_restore_args(&initial.font);
        let refs = args.iter().map(String::as_str).collect::<Vec<_>>();
        emulator.device_run(&refs)
    });
    restore("night", &mut || {
        emulator.device_run(&["shell", "cmd", "uimode", "night", &initial.night])
    });
    if let Some(port) = reverse_port {
        restore("reverse", &mut || {
            let mapping = format!("tcp:{port}");
            emulator.device_run(&["reverse", "--remove", &mapping])
        });
    }
    restore("foreground", &mut || {
        emulator.device_run(&["shell", "am", "start", "-W", "-n", &initial.foreground])
    });
    let mut restored = Value::Null;
    restore("readback", &mut || {
        let readback = json!({
            "font": read_font_scale(emulator)?,
            "night": parse_night_mode(&emulator.device(&["shell", "cmd", "uimode", "night"])?)?,
            "reverse": emulator.device(&["reverse", "--list"])?,
            "foreground": resumed_activity(emulator)?,
            "production": apk_digests(emulator, PRODUCT_ID)?,
            "packages": installed_packages(emulator)?
                .into_iter()
                .filter(|line| {
                    line == &format!("package:{app_id}")
                        || line == &format!("package:{app_id}.test")
                })
                .collect::<Vec<_>>(),
        });
        restored = readback.clone();
        if readback["font"].as_str() != Some(initial.font.as_str())
            || readback["night"].as_str() != Some(initial.night.as_str())
            || readback["reverse"].as_str() != Some(initial.reverse.as_str())
            || readback["foreground"].as_str() != Some(initial.foreground.as_str())
            || readback["production"] != Value::Array(initial.production.clone())
            || readback["packages"]
                .as_array()
                .is_some_and(|packages| !packages.is_empty())
        {
            bail!("Production APK, settings or isolated package cleanup differs");
        }
        Ok(())
    });
    (cleanup, errors, restored)
}

pub fn hash_inputs(paths: &[&str]) -> Result<Value> {
    let mut entries = serde_json::Map::new();
    for path in paths {
        let full = root().join(path);
        let digest = crate::tools::sha256_file(&full)
            .with_context(|| format!("cannot hash acceptance input {}", full.display()))?;
        entries.insert((*path).to_string(), Value::String(digest));
    }
    Ok(Value::Object(entries))
}

pub fn write_restoration(artifacts: &Path, report: RestorationReport<'_>) -> Result<()> {
    write_json(
        &artifacts.join("restoration.json"),
        &json!({
            "scope": report.scope,
            "serial": report.serial,
            "inputs": report.inputs,
            "initial": report.initial,
            "restored": report.restored,
            "runs": report.runs,
            "cleanup": report.cleanup,
            "errors": report.errors,
        }),
    )
}

pub fn finish_errors(errors: Vec<String>, message: &str) -> Result<()> {
    if errors.is_empty() {
        Ok(())
    } else {
        bail!("{message}:\n{}", errors.join("\n"))
    }
}
