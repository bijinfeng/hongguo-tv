use std::fs;
use std::path::Path;
use std::thread;
use std::time::Instant;

use anyhow::{Result, anyhow, bail};

use crate::cli::{
    CodegenArgs, CoverageArgs, CoverageSuite, FormatArgs, Target, TargetArgs, TestArgs, UiArgs,
    UiCommand, UiTarget, UiTestArgs, VerifyArgs,
};
use crate::process::{
    executable, find_on_path, nsh_spec, prepare_nsh, read_text, root, run_cargo, run_in,
    rust_environment, validate_nsh,
};
use crate::scheduler::{ResourceClass, ScheduleBudget, batches};
use crate::verify_plan::{VerifyStage, stages as verify_stages};

fn run_task(name: &str, task: &dyn Fn() -> Result<()>) -> (String, Result<()>, f64) {
    let started = Instant::now();
    let result = task();
    (name.to_string(), result, started.elapsed().as_secs_f64())
}

type ParallelTask = Box<dyn Fn() -> Result<()> + Send + Sync>;

struct ScheduledTask {
    name: &'static str,
    task: ParallelTask,
    resource: ResourceClass,
}

impl ScheduledTask {
    fn new(name: &'static str, task: ParallelTask, resource: ResourceClass) -> Self {
        Self {
            name,
            task,
            resource,
        }
    }
}

fn parallel_tasks(tasks: Vec<ScheduledTask>) -> Result<()> {
    if tasks.is_empty() {
        return Ok(());
    }
    let mut results = Vec::with_capacity(tasks.len());
    let budget = ScheduleBudget::from_environment(tasks.len());
    for batch in batches(&tasks, budget, |task| task.resource.weight()) {
        let batch_results = thread::scope(|scope| {
            let handles = batch
                .iter()
                .map(|index| {
                    let task = &tasks[*index];
                    scope.spawn(move || run_task(task.name, &*task.task))
                })
                .collect::<Vec<_>>();
            handles
                .into_iter()
                .map(|handle| handle.join().expect("parallel task panicked"))
                .collect::<Vec<_>>()
        });
        results.extend(batch_results);
    }
    for (name, result, seconds) in &results {
        println!(
            "{} {name} {seconds:.1}s",
            if result.is_ok() { "ok" } else { "FAILED" }
        );
    }
    let failures = results
        .iter()
        .filter_map(|(name, result, _)| {
            result
                .as_ref()
                .err()
                .map(|error| format!("{name}: {error:#}"))
        })
        .collect::<Vec<_>>();
    if failures.is_empty() {
        Ok(())
    } else {
        bail!("failed tasks:\n{}", failures.join("\n"))
    }
}

fn validate_selected_nsh(selected: &[Target]) -> Result<()> {
    if !selected.is_empty() {
        validate_nsh()?;
    }
    Ok(())
}

pub fn check(args: TargetArgs) -> Result<()> {
    let selected = args.selected();
    validate_selected_nsh(&selected)?;
    let mut cargo_args = scoped_rust_args("clippy", args.target);
    cargo_args.extend(["--all-targets", "--", "-D", "warnings"].map(str::to_string));
    run_cargo(&cargo_args.iter().map(String::as_str).collect::<Vec<_>>())?;
    for target in &selected {
        prepare_nsh(*target)?;
    }
    let jobs = selected
        .iter()
        .map(|target| nsh_spec("check", *target, &[], &[]))
        .collect::<Result<Vec<_>>>()?;
    crate::process::parallel(&jobs, true)
}

pub fn build(args: TargetArgs) -> Result<()> {
    let selected = args.selected();
    validate_selected_nsh(&selected)?;
    let cargo_args = scoped_rust_args("build", args.target);
    run_cargo(&cargo_args.iter().map(String::as_str).collect::<Vec<_>>())?;
    for target in &selected {
        prepare_nsh(*target)?;
    }
    let jobs = selected
        .iter()
        .map(|target| nsh_spec("build", *target, &[], &[]))
        .collect::<Result<Vec<_>>>()?;
    crate::process::parallel(&jobs, true)
}

fn scoped_rust_args(command: &str, target: Option<Target>) -> Vec<String> {
    let mut args = vec![command.to_string(), "--locked".to_string()];
    match target {
        Some(target) => {
            args.push("--package".to_string());
            args.push(format!("hongguo-{}-native", target.as_str()));
        }
        None => args.push("--workspace".to_string()),
    }
    args
}

fn rust_test_args(all_packages: bool, excluded: &[&str]) -> Vec<String> {
    let mut args = vec![
        "test".to_string(),
        "--locked".to_string(),
        "--workspace".to_string(),
        "--all-targets".to_string(),
    ];
    if !all_packages {
        for package in excluded {
            args.push("--exclude".to_string());
            args.push((*package).to_string());
        }
    }
    args
}

fn run_rust_suites(all_packages: bool, excluded: &[&str]) -> Result<()> {
    let args = rust_test_args(all_packages, excluded);
    let refs = args.iter().map(String::as_str).collect::<Vec<_>>();
    run_cargo(&refs)?;
    run_cargo(&["test", "--locked", "--workspace", "--doc"])
}

fn nsh_test_args(args: &TestArgs, junit: Option<&Path>) -> Vec<String> {
    let mut values = Vec::new();
    if args.coverage {
        values.push("--coverage".to_string());
    }
    if let Some(path) = junit {
        values.push("--junit".to_string());
        values.push(path.display().to_string());
    }
    if let Some(filter) = &args.filter {
        values.push("--filter".to_string());
        values.push(filter.clone());
    }
    if let Some(jobs) = args.jobs {
        values.push("--jobs".to_string());
        values.push(jobs.to_string());
    }
    if args.release {
        values.push("--release".to_string());
    }
    values
}

fn run_nsh_tests(args: &TestArgs, selected: &[Target]) -> Result<()> {
    if let Some(junit) = &args.junit {
        if selected.len() != 1 {
            bail!("--junit requires exactly one --target");
        }
        if let Some(parent) = junit.parent() {
            fs::create_dir_all(parent)?;
        }
    }
    for target in selected {
        prepare_nsh(*target)?;
    }
    let mut jobs = Vec::new();
    for target in selected {
        let junit = if selected.len() == 1 {
            args.junit.as_deref()
        } else {
            None
        };
        let values = nsh_test_args(args, junit);
        let refs = values.iter().map(String::as_str).collect::<Vec<_>>();
        jobs.push(nsh_spec("test", *target, &refs, &[])?);
    }
    crate::process::parallel(&jobs, true)
}

pub fn test(args: TestArgs) -> Result<()> {
    let selected = args
        .target
        .map_or_else(|| Target::ALL.to_vec(), |target| vec![target]);
    if args.rust {
        if args.junit.is_some() || args.coverage || args.filter.is_some() || args.jobs.is_some() {
            bail!("--rust cannot be combined with TSX test options");
        }
        return run_rust_suites(true, &[]);
    }

    // The Rust-only form is intentionally independent of NSH. Every mixed/TSX test
    // validates NSH before the workspace Cargo suites so a version mismatch cannot
    // spend time compiling work that will be discarded.
    validate_selected_nsh(&selected)?;
    if args.target.is_none() {
        run_rust_suites(true, &[])?;
    }
    run_nsh_tests(&args, &selected)
}

pub fn coverage(args: CoverageArgs) -> Result<()> {
    match args.suite {
        CoverageSuite::Ui => crate::ui::coverage(args.target),
        CoverageSuite::Rust => {
            fs::create_dir_all(root().join("coverage"))?;
            run_cargo(&[
                "llvm-cov",
                "--locked",
                "--workspace",
                "--all-targets",
                "--fail-under-lines",
                "75",
                "--lcov",
                "--output-path",
                "coverage/lcov.info",
            ])
        }
    }
}

fn verify_read_only(include_xtask_tests: bool) -> Result<()> {
    let mut tasks = vec![
        ScheduledTask::new(
            "format",
            Box::new(|| crate::format::run(FormatArgs { check: true })),
            ResourceClass::Light,
        ),
        ScheduledTask::new("lint", Box::new(crate::lint::run), ResourceClass::Light),
        ScheduledTask::new(
            "codegen",
            Box::new(|| crate::codegen::run(CodegenArgs { check: true })),
            ResourceClass::Light,
        ),
        ScheduledTask::new(
            "deps",
            Box::new(|| crate::deps::check_all(root())),
            ResourceClass::Light,
        ),
        ScheduledTask::new(
            "i18n",
            Box::new(|| crate::i18n::check(root())),
            ResourceClass::Light,
        ),
        ScheduledTask::new(
            "release",
            Box::new(crate::release::check_version),
            ResourceClass::Light,
        ),
        ScheduledTask::new(
            "workflows",
            Box::new(|| crate::workflows::check(crate::process::root())),
            ResourceClass::Light,
        ),
    ];
    if include_xtask_tests {
        tasks.push(ScheduledTask::new(
            "xtask tests",
            Box::new(|| run_cargo(&["test", "--locked", "-p", "xtask"])),
            ResourceClass::Compile,
        ));
    }
    parallel_tasks(tasks)
}

fn require_node() -> Result<()> {
    if find_on_path("node").is_none() {
        bail!("Node is required only for the isolated site and status Web checks");
    }
    Ok(())
}

fn run_site_script(script: &str) -> Result<()> {
    let pnpm =
        find_on_path("pnpm").ok_or_else(|| anyhow!("pnpm is required for the isolated site"))?;
    run_in(
        pnpm,
        &[script],
        &root().join("apps/site"),
        &rust_environment()?,
    )
}

const SITE_DEPENDENCY_MARKER: &str = "node_modules/.xtask-site-dependencies";

fn site_dependency_marker(site: &Path, node: &str, pnpm: &str) -> Result<String> {
    use sha2::{Digest, Sha256};
    // JSON frames each input unambiguously; schema, platform and install flags are part of the key.
    let inputs = serde_json::to_vec(&(
        "site-dependencies-v1",
        "--frozen-lockfile --ignore-scripts",
        std::env::consts::OS,
        std::env::consts::ARCH,
        fs::read(site.join("package.json"))?,
        fs::read(site.join("pnpm-lock.yaml"))?,
        node,
        pnpm,
    ))?;
    Ok(Sha256::digest(inputs)
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect())
}

fn site_dependencies_current(site: &Path, expected: &str) -> bool {
    site.join("node_modules/.pnpm").is_dir()
        && site.join("node_modules/.modules.yaml").is_file()
        && fs::read_to_string(site.join(SITE_DEPENDENCY_MARKER))
            .is_ok_and(|actual| actual == expected)
}

fn ensure_site_dependencies(
    site: &Path,
    marker: &str,
    install: impl FnOnce() -> Result<()>,
) -> Result<()> {
    if site_dependencies_current(site, marker) {
        println!("Site dependencies match the local marker; reusing node_modules");
        return Ok(());
    }
    let path = site.join(SITE_DEPENDENCY_MARKER);
    match fs::remove_file(&path) {
        Ok(()) => {}
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
        Err(error) => return Err(error.into()),
    }
    // Never leave a previously valid marker behind after a failed or interrupted install.
    install()?;
    let mut pending = tempfile::NamedTempFile::new_in(site.join("node_modules"))?;
    std::io::Write::write_all(&mut pending, marker.as_bytes())?;
    pending.persist(&path)?;
    Ok(())
}

fn verify_isolated_node_suites() -> Result<()> {
    require_node()?;
    let pnpm =
        find_on_path("pnpm").ok_or_else(|| anyhow!("pnpm is required for the isolated site"))?;
    let site = root().join("apps/site");
    let environment = rust_environment()?;
    let node_version =
        crate::process::output_path_in(&executable("node"), &["--version"], &site, &environment)?;
    let pnpm_version = crate::process::output_path_in(&pnpm, &["--version"], &site, &environment)?;
    let marker = site_dependency_marker(&site, &node_version, &pnpm_version)?;
    ensure_site_dependencies(&site, &marker, || {
        run_in(
            &pnpm,
            &["install", "--frozen-lockfile", "--ignore-scripts"],
            &site,
            &environment,
        )
    })?;
    run_site_script("fetch:releases")?;
    run_site_script("check")?;
    run_site_script("test")?;
    run_site_script("build")?;

    let node = executable("node");
    let test_dir = root().join("services/status/web/test");
    let mut tests = fs::read_dir(&test_dir)?
        .filter_map(Result::ok)
        .map(|entry| entry.path())
        .filter(|path| path.extension().and_then(|value| value.to_str()) == Some("mjs"))
        .collect::<Vec<_>>();
    tests.sort();
    if tests.is_empty() {
        bail!("no status Web tests found in {}", test_dir.display());
    }
    let mut args = vec!["--test".to_string()];
    args.extend(tests.iter().map(|path| path.display().to_string()));
    let refs = args.iter().map(String::as_str).collect::<Vec<_>>();
    run_in(&node, &refs, root(), &rust_environment()?)
}

pub fn verify(args: VerifyArgs) -> Result<()> {
    let stages = verify_stages(&args)?;
    if args.plan {
        crate::verify_plan::print(&args)?;
        return Ok(());
    }
    for stage in stages {
        match stage {
            VerifyStage::Doctor => crate::doctor::run(crate::cli::DoctorArgs {
                target: args.target,
                all: false,
                json: false,
            })?,
            VerifyStage::ReadOnly => verify_read_only(args.quick)?,
            VerifyStage::Check => check(TargetArgs {
                target: args.target,
            })?,
            VerifyStage::Build => build(TargetArgs {
                target: args.target,
            })?,
            VerifyStage::Test => test(TestArgs {
                rust: false,
                target: args.target,
                junit: None,
                coverage: false,
                filter: None,
                jobs: None,
                release: false,
            })?,
            VerifyStage::UiTest => {
                let target = match args.target {
                    None => None,
                    Some(Target::Desktop) => Some(UiTarget::Desktop),
                    Some(Target::Tv) => Some(UiTarget::Tv),
                    Some(Target::Mobile) => Some(UiTarget::Mobile),
                    Some(Target::Harness) => {
                        unreachable!("harness verify skips the product UI suites")
                    }
                };
                crate::ui::run(UiArgs {
                    command: UiCommand::Test(UiTestArgs {
                        target,
                        filter: None,
                        suites: Vec::new(),
                        jobs: None,
                    }),
                })?;
            }
            VerifyStage::IsolatedNodeSuites => verify_isolated_node_suites()?,
        }
    }
    Ok(())
}

pub fn security() -> Result<()> {
    run_cargo(&["deny", "--locked", "--config", "tooling/deny.toml", "check"])
}

pub fn codegen(args: CodegenArgs) -> Result<()> {
    crate::codegen::run(args)
}

pub fn fuzz() -> Result<()> {
    let text = read_text(&root().join("fuzz/rust-toolchain.toml"))?;
    let parsed: toml::Value = toml::from_str(&text)?;
    let channel = parsed
        .get("toolchain")
        .and_then(|value| value.get("channel"))
        .and_then(toml::Value::as_str)
        .ok_or_else(|| anyhow!("fuzz/rust-toolchain.toml is missing toolchain.channel"))?;
    let environment = rust_environment()?;
    run_in(
        executable("cargo"),
        &[
            format!("+{channel}"),
            "fuzz".to_string(),
            "run".to_string(),
            "byte_range".to_string(),
            "--".to_string(),
            "-max_total_time=30".to_string(),
        ],
        root(),
        &environment,
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn site_fixture() -> tempfile::TempDir {
        let dir = tempfile::tempdir().unwrap();
        fs::write(
            dir.path().join("package.json"),
            r#"{"dependencies":{"astro":"1"}}"#,
        )
        .unwrap();
        fs::write(
            dir.path().join("pnpm-lock.yaml"),
            "lockfileVersion: '9.0'\n",
        )
        .unwrap();
        dir
    }

    #[test]
    fn site_marker_hits_only_with_installed_dependencies_and_matching_marker() {
        let dir = site_fixture();
        let site = dir.path();
        let marker = site_dependency_marker(site, "v26.12.1", "12.28.0").unwrap();
        assert!(!site_dependencies_current(site, &marker));
        fs::create_dir_all(site.join("node_modules/.pnpm")).unwrap();
        fs::write(site.join("node_modules/.modules.yaml"), "layoutVersion: 5").unwrap();
        fs::write(site.join("node_modules/.xtask-site-dependencies"), &marker).unwrap();
        assert!(site_dependencies_current(site, &marker));
        fs::write(
            site.join("node_modules/.xtask-site-dependencies"),
            "corrupt",
        )
        .unwrap();
        assert!(!site_dependencies_current(site, &marker));
        fs::write(site.join("node_modules/.xtask-site-dependencies"), &marker).unwrap();
        fs::remove_file(site.join("node_modules/.modules.yaml")).unwrap();
        assert!(!site_dependencies_current(site, &marker));
    }

    #[test]
    fn site_install_is_strict_on_miss_reused_on_hit_and_invalidated_before_failure() {
        let dir = site_fixture();
        let site = dir.path();
        let marker = "expected";
        ensure_site_dependencies(site, marker, || {
            fs::create_dir_all(site.join("node_modules/.pnpm"))?;
            fs::write(site.join("node_modules/.modules.yaml"), "installed")?;
            Ok(())
        })
        .unwrap();
        assert!(site_dependencies_current(site, marker));
        ensure_site_dependencies(site, marker, || bail!("must not install on hit")).unwrap();
        let error =
            ensure_site_dependencies(site, "changed", || bail!("installation failed")).unwrap_err();
        assert!(error.to_string().contains("installation failed"));
        assert!(!site_dependencies_current(site, marker));
        assert!(!site_dependencies_current(site, "changed"));
    }

    #[test]
    fn site_marker_invalidates_each_dependency_and_toolchain_input() {
        let dir = site_fixture();
        let site = dir.path();
        let initial = site_dependency_marker(site, "node-1", "pnpm-1").unwrap();
        for (node, pnpm) in [("node-2", "pnpm-1"), ("node-1", "pnpm-2")] {
            assert_ne!(initial, site_dependency_marker(site, node, pnpm).unwrap());
        }
        for name in ["package.json", "pnpm-lock.yaml"] {
            let path = site.join(name);
            let original = fs::read(&path).unwrap();
            fs::write(&path, b"changed").unwrap();
            assert_ne!(
                initial,
                site_dependency_marker(site, "node-1", "pnpm-1").unwrap()
            );
            fs::write(&path, original).unwrap();
        }
        fs::remove_file(site.join("pnpm-lock.yaml")).unwrap();
        assert!(site_dependency_marker(site, "node-1", "pnpm-1").is_err());
    }

    fn yaml_file(path: &str) -> serde_json::Value {
        serde_saphyr::from_str(&fs::read_to_string(root().join(path)).unwrap()).unwrap()
    }

    #[test]
    fn site_workflow_caches_pnpm_store_without_skipping_strict_install() {
        let workflow = yaml_file(".github/workflows/site.yml");
        let steps = workflow["jobs"]["build"]["steps"].as_array().unwrap();
        let cache = steps
            .iter()
            .find(|step| step["name"] == "Cache pnpm store")
            .expect("pnpm store cache");
        assert_eq!(
            cache["with"]["path"],
            "${{ steps.pnpm-store.outputs.path }}"
        );
        let key = cache["with"]["key"].as_str().unwrap();
        for input in [
            "runner.os",
            "runner.arch",
            "apps/site/.node-version",
            "apps/site/pnpm-lock.yaml",
            "12.28.0",
        ] {
            assert!(key.contains(input), "missing cache input {input}");
        }
        let install = steps
            .iter()
            .find(|step| step["name"] == "Install site dependencies")
            .unwrap();
        assert!(
            install.get("if").is_none(),
            "cache must not skip frozen install"
        );
        assert_eq!(
            install["run"],
            "pnpm --dir \"$GITHUB_WORKSPACE/apps/site\" install --frozen-lockfile --ignore-scripts"
        );
        for command in ["pnpm check", "pnpm test", "pnpm build"] {
            assert!(steps.iter().any(|step| step["run"] == command));
        }
    }

    #[test]
    fn android_action_caches_gradle_without_caching_project_outputs() {
        let action = yaml_file(".github/actions/setup-tv/action.yml");
        let steps = action["runs"]["steps"].as_array().unwrap();
        let cache = steps
            .iter()
            .find(|step| step["name"] == "Cache Gradle wrapper and dependencies")
            .expect("Gradle cache");
        assert_eq!(
            cache["with"]["path"],
            "~/.gradle/wrapper\n~/.gradle/caches\n"
        );
        let key = cache["with"]["key"].as_str().unwrap();
        for input in [
            "runner.os",
            "runner.arch",
            "gradle_jdk",
            "gradle-wrapper.properties",
            "verification-metadata.xml",
        ] {
            assert!(key.contains(input), "missing cache input {input}");
        }
        let workflow = yaml_file(".github/workflows/ci.yml");
        let android = workflow["jobs"]["android"]["steps"].as_array().unwrap();
        assert!(android.iter().any(|step| {
            step["run"]
                .as_str()
                .is_some_and(|run| run.contains("--dependency-verification=strict"))
        }));
    }

    #[test]
    fn mobile_llvm_cache_keeps_apt_resolution_and_platform_gates() {
        let workflow = yaml_file(".github/workflows/ci.yml");
        let steps = workflow["jobs"]["mobile"]["steps"].as_array().unwrap();
        let cache = steps
            .iter()
            .find(|step| step["name"] == "Cache LLVM apt archives")
            .expect("LLVM apt archive cache");
        assert_eq!(cache["with"]["path"], "${{ runner.temp }}/llvm-apt/*.deb");
        let install = steps
            .iter()
            .find(|step| {
                step["name"] == "Install LLVM and the wasm32 Rust target for WebAssembly builds"
            })
            .unwrap();
        assert!(install.get("if").is_none());
        let run = install["run"].as_str().unwrap();
        assert!(run.contains("apt-get update") && run.contains("clang llvm"));
        assert!(
            run.contains("Dir::Cache::archives=") && run.contains("Keep-Downloaded-Packages=true")
        );
        assert!(run.contains("rustup target add wasm32-unknown-unknown"));
        assert!(steps.iter().any(|step| {
            step["run"]
                .as_str()
                .is_some_and(|run| run.ends_with("ui test --target mobile"))
        }));
    }

    #[test]
    fn wrong_nsh_version_is_rejected_at_preflight_boundary() {
        let error =
            crate::process::validate_nsh_version_output("nsh 0.11.0", "0.11.1").unwrap_err();
        assert!(error.to_string().contains("Expected NSH 0.11.1"));
    }

    #[test]
    fn target_commands_do_not_build_other_product_crates() {
        assert_eq!(
            scoped_rust_args("build", None),
            ["build", "--locked", "--workspace"]
        );
        for target in Target::ALL {
            let args = scoped_rust_args("clippy", Some(target));
            assert_eq!(
                args,
                [
                    "clippy",
                    "--locked",
                    "--package",
                    &format!("hongguo-{}-native", target.as_str())
                ]
            );
            assert!(!args.iter().any(|arg| arg == "--workspace"));
        }
    }

    #[test]
    fn nsh_test_args_are_stable_and_explicit() {
        let args = TestArgs {
            rust: false,
            target: Some(Target::Desktop),
            junit: None,
            coverage: true,
            filter: Some("calendar".to_string()),
            jobs: Some(2),
            release: true,
        };
        assert_eq!(
            nsh_test_args(&args, Some(Path::new("out.xml"))),
            vec![
                "--coverage",
                "--junit",
                "out.xml",
                "--filter",
                "calendar",
                "--jobs",
                "2",
                "--release"
            ]
        );
    }

    #[test]
    fn workspace_tests_exclude_selected_native_crates() {
        let all = rust_test_args(true, &[]);
        assert_eq!(
            all.iter().map(String::as_str).collect::<Vec<_>>(),
            vec!["test", "--locked", "--workspace", "--all-targets"]
        );
        let args = rust_test_args(false, &["hongguo-desktop-native", "hongguo-tv-native"]);
        assert_eq!(
            args.iter().map(String::as_str).collect::<Vec<_>>(),
            vec![
                "test",
                "--locked",
                "--workspace",
                "--all-targets",
                "--exclude",
                "hongguo-desktop-native",
                "--exclude",
                "hongguo-tv-native"
            ]
        );
    }

    #[test]
    fn product_verify_never_schedules_the_isolated_node_suites() {
        let product = VerifyArgs {
            quick: false,
            all: false,
            plan: false,
            target: None,
        };
        assert_eq!(
            verify_stages(&product).expect("product plan"),
            vec![
                VerifyStage::Doctor,
                VerifyStage::ReadOnly,
                VerifyStage::Check,
                VerifyStage::Build,
                VerifyStage::Test,
                VerifyStage::UiTest,
            ]
        );
        assert_eq!(
            verify_stages(&VerifyArgs {
                quick: false,
                all: false,
                plan: false,
                target: Some(Target::Harness),
            })
            .expect("harness plan"),
            vec![
                VerifyStage::Doctor,
                VerifyStage::ReadOnly,
                VerifyStage::Check,
                VerifyStage::Build,
                VerifyStage::Test,
            ]
        );

        let all = VerifyArgs {
            quick: false,
            all: true,
            plan: false,
            target: None,
        };
        assert_eq!(
            verify_stages(&all).expect("full plan").last(),
            Some(&VerifyStage::IsolatedNodeSuites)
        );

        let quick = VerifyArgs {
            quick: true,
            all: false,
            plan: false,
            target: Some(Target::Desktop),
        };
        assert_eq!(
            verify_stages(&quick).expect("quick plan"),
            vec![
                VerifyStage::Doctor,
                VerifyStage::ReadOnly,
                VerifyStage::Check,
            ]
        );
        assert!(
            verify_stages(&VerifyArgs {
                quick: true,
                all: true,
                plan: false,
                target: None,
            })
            .is_err()
        );
    }
}
