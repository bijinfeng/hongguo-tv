use std::fs;
use std::path::{Path, PathBuf};

use anyhow::{Context, Result, anyhow, bail};
use regex::Regex;
use tempfile::tempdir;

use crate::cli::{HooksArgs, HooksCommand};
use crate::process::{capture, capture_input, executable, root, run_cargo, rust_environment};

#[cfg(test)]
use crate::process::capture_fixture_git as repository_git;

#[cfg(not(test))]
fn repository_git(args: &[&str], base: &Path) -> Result<std::process::Output> {
    capture("git", args, base, &[])
}

const HOOKS: [(&str, &str); 3] = [
    (
        "pre-commit",
        "#!/bin/sh\nset -eu\nexec cargo xtask hooks run pre-commit \"$@\"\n",
    ),
    (
        "commit-msg",
        "#!/bin/sh\nset -eu\nexec cargo xtask hooks run commit-msg \"$@\"\n",
    ),
    (
        "pre-push",
        "#!/bin/sh\nset -eu\nexec cargo xtask hooks run pre-push \"$@\"\n",
    ),
];

fn hooks_dir(base: &Path) -> Result<PathBuf> {
    let output = repository_git(&["rev-parse", "--git-path", "hooks"], base)?;
    if !output.status.success() {
        bail!(
            "cannot locate Git hooks directory: {}",
            String::from_utf8_lossy(&output.stderr).trim()
        );
    }
    let value = String::from_utf8(output.stdout)?.trim().to_string();
    let path = PathBuf::from(value);
    Ok(if path.is_absolute() {
        path
    } else {
        base.join(path)
    })
}

fn write_hook(path: &Path, content: &str) -> Result<()> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .with_context(|| format!("cannot create {}", parent.display()))?;
    }
    fs::write(path, content).with_context(|| format!("cannot write {}", path.display()))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(path, fs::Permissions::from_mode(0o755))
            .with_context(|| format!("cannot mark {} executable", path.display()))?;
    }
    Ok(())
}

pub fn install(base: &Path) -> Result<()> {
    let directory = hooks_dir(base)?;
    for (name, content) in HOOKS {
        write_hook(&directory.join(name), content)?;
    }
    println!("Installed Git hooks in {}", directory.display());
    Ok(())
}

pub fn check(base: &Path) -> Result<()> {
    let directory = hooks_dir(base)?;
    let mut failures = Vec::new();
    for (name, expected) in HOOKS {
        let path = directory.join(name);
        match fs::read_to_string(&path) {
            Ok(actual) if actual == expected => {
                #[cfg(unix)]
                {
                    use std::os::unix::fs::PermissionsExt;
                    let executable = fs::metadata(&path)
                        .map(|metadata| metadata.permissions().mode() & 0o111 != 0)
                        .unwrap_or(false);
                    if !executable {
                        failures.push(format!(
                            "{}: hook is not executable; run `cargo xtask hooks install`",
                            path.display()
                        ));
                    }
                }
            }
            Ok(_) => failures.push(format!(
                "{}: hook content differs from the managed version; run `cargo xtask hooks install`",
                path.display()
            )),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => failures.push(format!(
                "{}: hook is missing; run `cargo xtask hooks install`",
                path.display()
            )),
            Err(error) => failures.push(format!("{}: {error}", path.display())),
        }
    }
    if failures.is_empty() {
        Ok(())
    } else {
        bail!("Git hooks check failed:\n{}", failures.join("\n"))
    }
}

fn staged_paths(base: &Path) -> Result<Vec<String>> {
    let output = repository_git(
        &[
            "diff",
            "--cached",
            "--name-only",
            "-z",
            "--diff-filter=ACMR",
        ],
        base,
    )?;
    if !output.status.success() {
        bail!(
            "git diff --cached failed: {}",
            String::from_utf8_lossy(&output.stderr).trim()
        );
    }
    Ok(output
        .stdout
        .split(|byte| *byte == 0)
        .filter(|entry| !entry.is_empty())
        .map(|entry| String::from_utf8_lossy(entry).into_owned())
        .collect())
}

fn staged_blob(base: &Path, path: &str) -> Result<Vec<u8>> {
    let output = repository_git(&["show", &format!(":{path}")], base)?;
    if !output.status.success() {
        bail!(
            "cannot read staged file {path}: {}",
            String::from_utf8_lossy(&output.stderr).trim()
        );
    }
    Ok(output.stdout)
}

fn extension(path: &str) -> Option<&str> {
    Path::new(path).extension().and_then(|value| value.to_str())
}

fn is_dprint_file(path: &str) -> bool {
    matches!(
        extension(path),
        Some("ts" | "tsx" | "js" | "jsx" | "mjs" | "cjs" | "json" | "toml" | "md" | "mdx")
    )
}

fn is_rust_file(path: &str) -> bool {
    extension(path) == Some("rs")
}

fn materialize_staged(base: &Path, paths: &[String]) -> Result<(tempfile::TempDir, Vec<String>)> {
    let scratch = tempdir().context("cannot create temporary directory for staged checks")?;
    let mut materialized = Vec::new();
    for path in paths {
        let target = scratch.path().join(path);
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent)?;
        }
        fs::write(&target, staged_blob(base, path)?)?;
        materialized.push(path.clone());
    }
    Ok((scratch, materialized))
}

fn run_pre_commit(base: &Path) -> Result<()> {
    let staged = staged_paths(base)?;
    if staged.is_empty() {
        return Ok(());
    }
    let environment = rust_environment()?;
    let mut failures = Vec::new();

    // Feed the staged bytes through dprint's stdin mode with the repository path so the checked
    // content is exactly what is staged, while `dprint.json` include/exclude rules still apply.
    let config = base.join("dprint.json").display().to_string();
    for path in staged.iter().filter(|path| is_dprint_file(path)) {
        let content = staged_blob(base, path)?;
        let target = base.join(path).display().to_string();
        let args = [
            "fmt",
            "--stdin",
            target.as_str(),
            "--config",
            config.as_str(),
        ];
        let output = capture_input(executable("dprint"), &args, base, &environment, &content)?;
        if !output.status.success() {
            failures.push(format!(
                "dprint: {path}: {}\nRun `cargo xtask fmt` to format the files before committing.",
                String::from_utf8_lossy(&output.stderr).trim()
            ));
        } else if output.stdout != content {
            failures.push(format!(
                "dprint: {path} is not formatted.\nRun `cargo xtask fmt` to format the files before committing."
            ));
        }
    }

    let rust_files = staged
        .iter()
        .filter(|path| is_rust_file(path))
        .cloned()
        .collect::<Vec<_>>();
    if !rust_files.is_empty() {
        let (scratch, paths) = materialize_staged(base, &rust_files)?;
        let mut args = vec![
            "--edition".to_string(),
            "2024".to_string(),
            "--check".to_string(),
            "--config".to_string(),
            "skip_children=true".to_string(),
        ];
        args.extend(
            paths
                .iter()
                .map(|path| scratch.path().join(path).display().to_string()),
        );
        let refs = args.iter().map(String::as_str).collect::<Vec<_>>();
        let output = capture(executable("rustfmt"), &refs, base, &environment)?;
        if !output.status.success() {
            let scratch_prefix = format!("{}/", scratch.path().display());
            let mut detail = String::from_utf8_lossy(&output.stdout).into_owned();
            detail.push_str(&String::from_utf8_lossy(&output.stderr));
            let detail = detail.replace(&scratch_prefix, "").trim_end().to_string();
            failures.push(format!(
                "rustfmt: {} is not formatted.\n{detail}\nRun `cargo xtask fmt` to format the files before committing.",
                paths.join(", ")
            ));
        }
    }

    if failures.is_empty() {
        Ok(())
    } else {
        bail!("pre-commit checks failed:\n{}", failures.join("\n"))
    }
}

pub fn validate_commit_message(message: &str) -> Result<()> {
    let header = message.lines().next().unwrap_or("").trim();
    if header.is_empty() {
        bail!("commit message is empty");
    }
    if header.starts_with("Merge ")
        || header.starts_with("Revert ")
        || header.starts_with("fixup!")
        || header.starts_with("squash!")
        || header.starts_with("amend!")
    {
        return Ok(());
    }
    if header.chars().count() > 100 {
        bail!("commit header exceeds 100 characters");
    }
    let pattern = Regex::new(
        r"^(build|chore|ci|docs|feat|fix|perf|refactor|revert|style|test)(\([^)\s]+\))?!?: (.+)$",
    )?;
    let captures = pattern
        .captures(header)
        .ok_or_else(|| anyhow!("commit header must be `type(scope): subject`"))?;
    let subject = captures.get(3).map(|value| value.as_str()).unwrap_or("");
    if subject.is_empty() {
        bail!("commit subject is empty");
    }
    if subject.ends_with('.') {
        bail!("commit subject must not end with a period");
    }
    if subject
        .chars()
        .next()
        .is_some_and(|character| character.is_ascii_uppercase())
    {
        bail!("commit subject must not start with an uppercase letter");
    }
    for line in message.lines().skip(1) {
        if line.chars().count() > 100 {
            bail!("commit body or footer line exceeds 100 characters");
        }
    }
    Ok(())
}

fn run_commit_msg(args: &[String]) -> Result<()> {
    let path = args
        .first()
        .ok_or_else(|| anyhow!("commit-msg hook requires the commit message file"))?;
    let message = fs::read_to_string(path)
        .with_context(|| format!("cannot read commit message file {path}"))?;
    validate_commit_message(&message)
}

fn run_pre_push() -> Result<()> {
    run_cargo(&["xtask", "verify", "--quick"])
}

pub fn run(args: HooksArgs) -> Result<()> {
    match args.command {
        HooksCommand::Install => install(root()),
        HooksCommand::Check => check(root()),
        HooksCommand::Run { hook, args } => match hook.as_str() {
            "pre-commit" => run_pre_commit(root()),
            "commit-msg" => run_commit_msg(&args),
            "pre-push" => run_pre_push(),
            other => bail!("unknown Git hook: {other}"),
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn git(base: &Path, args: &[&str]) -> String {
        let output = repository_git(args, base).expect("git");
        assert!(
            output.status.success(),
            "git {args:?} failed: {}",
            String::from_utf8_lossy(&output.stderr)
        );
        String::from_utf8(output.stdout).expect("utf-8 git output")
    }

    fn repository() -> tempfile::TempDir {
        let dir = tempdir().expect("temporary directory");
        let base = dir.path();
        git(base, &["init", "-q", "."]);
        git(base, &["config", "user.email", "hooks@example.com"]);
        git(base, &["config", "user.name", "Hooks Test"]);
        fs::copy(root().join("dprint.json"), base.join("dprint.json")).expect("dprint config");
        git(base, &["add", "dprint.json"]);
        git(base, &["commit", "-q", "-m", "chore: baseline"]);
        dir
    }

    fn status(base: &Path) -> String {
        git(base, &["status", "--porcelain=v1", "-uall"])
    }

    fn stage_and_edit(base: &Path, path: &str, staged: &str, worktree: &str) {
        let file = base.join(path);
        if let Some(parent) = file.parent() {
            fs::create_dir_all(parent).expect("create staged parent directory");
        }
        fs::write(&file, staged).expect("write staged content");
        git(base, &["add", path]);
        fs::write(&file, worktree).expect("write worktree content");
    }

    fn assert_rejected_without_mutation(base: &Path, path: &str, tool: &str) {
        let before_status = status(base);
        let before_index = staged_blob(base, path).expect("staged blob");
        let before_worktree = fs::read(base.join(path)).expect("worktree bytes");
        let error = run_pre_commit(base).expect_err("unformatted staged content must be rejected");
        let message = format!("{error:#}");
        assert!(message.contains(path), "{message}");
        assert!(message.contains(tool), "{message}");
        assert!(message.contains("cargo xtask fmt"), "{message}");
        assert_eq!(staged_blob(base, path).expect("staged blob"), before_index);
        assert_eq!(
            fs::read(base.join(path)).expect("worktree bytes"),
            before_worktree
        );
        assert_eq!(status(base), before_status);
    }

    #[test]
    fn managed_hooks_are_read_only_wrappers() {
        for (_, content) in HOOKS {
            assert!(content.contains("cargo xtask hooks run"));
            assert!(!content.contains("git add"));
            assert!(!content.contains("stash"));
        }
    }

    #[test]
    fn pre_commit_rejects_unformatted_staged_typescript_without_mutating_anything() {
        let dir = repository();
        let base = dir.path();
        let path = "packages/ui/sample.ts";
        stage_and_edit(
            base,
            path,
            "export   const value=2\n",
            "export const value = 3;\n",
        );
        assert_rejected_without_mutation(base, path, "dprint");
    }

    #[test]
    fn pre_commit_checks_only_staged_bytes_and_leaves_unstaged_edits_alone() {
        let dir = repository();
        let base = dir.path();
        let path = "packages/ui/sample.ts";
        stage_and_edit(
            base,
            path,
            "export const value = 4;\n",
            "export   const value=5\n",
        );
        let before_status = status(base);
        let before_index = staged_blob(base, path).expect("staged blob");
        let before_worktree = fs::read(base.join(path)).expect("worktree bytes");

        run_pre_commit(base).expect("staged bytes are already formatted");

        assert_eq!(staged_blob(base, path).expect("staged blob"), before_index);
        assert_eq!(
            fs::read(base.join(path)).expect("worktree bytes"),
            before_worktree
        );
        assert_eq!(status(base), before_status);
    }

    #[test]
    fn pre_commit_rejects_unformatted_staged_rust_without_mutating_anything() {
        let dir = repository();
        let base = dir.path();
        let path = "packages/ui/sample.rs";
        stage_and_edit(
            base,
            path,
            "fn main( ){let value=1;}\n",
            "fn main() { let value = 2; }\n",
        );
        assert_rejected_without_mutation(base, path, "rustfmt");
    }

    #[test]
    fn pre_commit_accepts_formatted_staged_rust_module_owner_with_unstaged_children() {
        let dir = repository();
        let base = dir.path();
        let directory = base.join("src with spaces");
        fs::create_dir_all(&directory).expect("module directory");
        fs::write(directory.join("child module.rs"), "pub fn child() {}\n").expect("path module");
        fs::write(directory.join("sibling.rs"), "pub fn sibling() {}\n").expect("ordinary module");
        git(base, &["add", "src with spaces"]);
        git(base, &["commit", "-q", "-m", "chore: module baseline"]);
        let path = "src with spaces/owner.rs";
        stage_and_edit(
            base,
            path,
            "#[path = \"child module.rs\"]\nmod child;\nmod sibling;\n\npub fn owner() {}\n",
            "#[path = \"child module.rs\"]\nmod child;\nmod sibling;\npub fn owner( ){}\n",
        );
        let before_status = status(base);
        let before_index = staged_blob(base, path).expect("module owner index");
        let before_worktree = fs::read(base.join(path)).expect("module owner worktree");

        run_pre_commit(base).expect("only the formatted staged owner is checked");

        assert_eq!(
            staged_blob(base, path).expect("module owner index"),
            before_index
        );
        assert_eq!(
            fs::read(base.join(path)).expect("module owner worktree"),
            before_worktree
        );
        assert_eq!(status(base), before_status);
    }

    #[test]
    fn pre_commit_rejects_staged_rust_child_even_when_its_worktree_is_formatted() {
        let dir = repository();
        let base = dir.path();
        stage_and_edit(
            base,
            "src with spaces/owner.rs",
            "#[path = \"child module.rs\"]\nmod child;\n",
            "#[path = \"child module.rs\"]\nmod child;\n",
        );
        let path = "src with spaces/child module.rs";
        stage_and_edit(base, path, "pub fn child( ){}\n", "pub fn child() {}\n");

        assert_rejected_without_mutation(base, path, "rustfmt");
    }

    #[test]
    fn pre_commit_rejects_staged_rust_module_owner_even_when_worktree_is_formatted() {
        let dir = repository();
        let base = dir.path();
        let path = "src with spaces/owner.rs";
        stage_and_edit(
            base,
            path,
            "#[path = \"child module.rs\"]\nmod child;\npub fn owner( ){}\n",
            "#[path = \"child module.rs\"]\nmod child;\n\npub fn owner() {}\n",
        );
        fs::write(
            base.join("src with spaces/child module.rs"),
            "pub fn child() {}\n",
        )
        .expect("unstaged path module");

        assert_rejected_without_mutation(base, path, "rustfmt");
    }

    #[test]
    fn hooks_check_detects_missing_and_drifted_hooks() {
        let dir = repository();
        let base = dir.path();
        let missing = check(base).expect_err("hooks are not installed yet");
        assert!(format!("{missing:#}").contains("missing"), "{missing:#}");

        install(base).expect("install managed hooks");
        check(base).expect("installed hooks match the managed content");

        let directory = hooks_dir(base).expect("hooks directory");
        fs::write(directory.join("pre-commit"), "#!/bin/sh\nexit 0\n").expect("drift hook");
        let drifted = check(base).expect_err("drifted hook must fail");
        let message = format!("{drifted:#}");
        assert!(message.contains("pre-commit"), "{message}");
        assert!(message.contains("differs"), "{message}");

        fs::remove_file(directory.join("commit-msg")).expect("remove hook");
        let missing = check(base).expect_err("missing hook must fail");
        let message = format!("{missing:#}");
        assert!(message.contains("commit-msg"), "{message}");
        assert!(message.contains("missing"), "{message}");
    }

    #[test]
    fn commit_msg_hook_reads_the_message_file() {
        let dir = repository();
        let message = dir.path().join("COMMIT_EDITMSG");
        fs::write(&message, "feat(tooling): migrate hooks\n").expect("valid message");
        run_commit_msg(&[message.display().to_string()]).expect("valid conventional commit");
        fs::write(&message, "not conventional\n").expect("invalid message");
        let error = run_commit_msg(&[message.display().to_string()])
            .expect_err("invalid commit message must fail");
        assert!(format!("{error:#}").contains("type(scope)"), "{error:#}");
    }

    #[test]
    fn conventional_commit_messages_are_validated() {
        assert!(validate_commit_message("feat(tooling): migrate hooks\n").is_ok());
        assert!(validate_commit_message("fix: 处理中文标题\n").is_ok());
        assert!(validate_commit_message("Merge branch 'main'\n").is_ok());
        assert!(validate_commit_message("fixup! feat: hooks\n").is_ok());
        assert!(validate_commit_message("not conventional\n").is_err());
        assert!(validate_commit_message("feat: Subject.\n").is_err());
    }
}
