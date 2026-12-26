use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

use anyhow::{Context, Result, bail};
use regex::Regex;

use crate::cli::{I18nArgs, I18nCommand};
use crate::process::root;

pub const CATALOG_SOURCE: &str = "packages/app/locales";
pub const CATALOG_TARGETS: [&str; 4] = [
    "apps/desktop/locales",
    "apps/tv/locales",
    "apps/harness/locales",
    "apps/mobile/locales",
];
const LANGUAGES: [&str; 2] = ["zh", "en"];
const SCAN_DIRECTORIES: [&str; 2] = ["packages/app/src", "packages/ui/src"];
const CJK: &str = "\u{4e00}-\u{9fff}";
const WATCH_STATISTICS_TOKENS: [&str; 2] = ["'漫'", "'真人'"];

/// One validated translation entry: both languages, placeholder lists already checked.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Translation {
    pub zh: String,
    pub en: String,
}

pub type Catalog = BTreeMap<String, Translation>;

fn posix(path: &Path) -> String {
    path.to_string_lossy().replace('\\', "/")
}

fn read_tree(directory: &Path) -> Result<BTreeMap<String, Vec<u8>>> {
    let mut files = BTreeMap::new();
    visit(directory, directory, &mut files)?;
    Ok(files)
}

fn visit(base: &Path, current: &Path, files: &mut BTreeMap<String, Vec<u8>>) -> Result<()> {
    let entries =
        fs::read_dir(current).with_context(|| format!("cannot read {}", current.display()))?;
    for entry in entries {
        let entry = entry?;
        let path = entry.path();
        let metadata = fs::metadata(&path)?;
        if metadata.is_dir() {
            visit(base, &path, files)?;
        } else if metadata.is_file() {
            let relative = path
                .strip_prefix(base)
                .with_context(|| format!("{} is outside {}", path.display(), base.display()))?;
            files.insert(posix(relative), fs::read(&path)?);
        } else {
            bail!("Unexpected non-file in locale catalog: {}", path.display());
        }
    }
    Ok(())
}

fn placeholders(value: &str) -> Vec<String> {
    let pattern = Regex::new(r"%\{([A-Za-z0-9_]+)\}").expect("placeholder regex");
    let mut names = pattern
        .captures_iter(value)
        .map(|capture| capture[1].to_string())
        .collect::<Vec<_>>();
    names.sort();
    names
}

fn finish_key(
    file: &str,
    key: &str,
    values: &mut BTreeMap<String, String>,
    entries: &mut Catalog,
) -> Result<()> {
    for language in LANGUAGES {
        if !values.contains_key(language) {
            bail!("{file}: {key} is missing its {language} translation");
        }
    }
    let zh = placeholders(&values["zh"]);
    let en = placeholders(&values["en"]);
    if zh.join(",") != en.join(",") {
        bail!(
            "{file}: {key} placeholder mismatch: zh=[{}] en=[{}]",
            zh.join(","),
            en.join(",")
        );
    }
    let zh = values.remove("zh").expect("checked zh value");
    let en = values.remove("en").expect("checked en value");
    entries.insert(key.to_string(), Translation { zh, en });
    Ok(())
}

/// Parses the strict `_version: 2` subset our catalogs use and validates key/placeholder parity.
pub fn parse_catalog(files: &BTreeMap<String, Vec<u8>>) -> Result<Catalog> {
    let key_line = Regex::new(r"^[A-Za-z0-9_.-]+:$").expect("key line regex");
    let key_shape = Regex::new(r"^[a-z][A-Za-z0-9_.-]*$").expect("key shape regex");
    let value_line = Regex::new(r#"^([a-z]{2}):\s*(".*")$"#).expect("value line regex");
    let mut entries = BTreeMap::new();
    for (file, contents) in files {
        if !file.ends_with(".yml") {
            bail!("Unsupported locale file: {file}");
        }
        let text = String::from_utf8_lossy(contents);
        let lines = text.lines().collect::<Vec<_>>();
        let mut index = 0usize;
        let mut next = || {
            while index < lines.len() {
                let line = lines[index].trim();
                index += 1;
                if line.is_empty() || line.starts_with('#') {
                    continue;
                }
                return Some(line.to_string());
            }
            None
        };
        let header = next();
        if header.as_deref() != Some("_version: 2") {
            bail!("{file}: expected `_version: 2` on the first line");
        }
        let mut key: Option<String> = None;
        let mut values: BTreeMap<String, String> = BTreeMap::new();
        loop {
            let Some(line) = next() else {
                if let Some(open) = key.take() {
                    finish_key(file, &open, &mut values, &mut entries)?;
                }
                break;
            };
            if key.is_none() && key_line.is_match(&line) {
                let candidate = &line[..line.len() - 1];
                if !key_shape.is_match(candidate) {
                    bail!("{file}: key must start with a lowercase domain ({candidate})");
                }
                if entries.contains_key(candidate) {
                    bail!("{file}: duplicate translation key {candidate}");
                }
                key = Some(candidate.to_string());
                values.clear();
                continue;
            }
            let Some(open) = key.clone() else {
                bail!("{file}: unexpected line: {line}");
            };
            let Some(capture) = value_line.captures(&line) else {
                bail!("{file}: expected a quoted zh/en value under {open}: {line}");
            };
            let language = capture[1].to_string();
            if !LANGUAGES.contains(&language.as_str()) {
                bail!("{file}: unsupported language {language} under {open}");
            }
            if values.contains_key(&language) {
                bail!("{file}: duplicate {language} value under {open}");
            }
            let quoted = &capture[2];
            let value = serde_json::from_str::<String>(quoted).map_err(|_| {
                anyhow::anyhow!(
                    "{file}: {open}.{language} must be a valid JSON-style quoted string"
                )
            })?;
            if value.trim().is_empty() {
                bail!("{file}: {open}.{language} must be a non-empty string");
            }
            values.insert(language, value);
            if values.len() == LANGUAGES.len() {
                finish_key(file, &open, &mut values, &mut entries)?;
                key = None;
            }
        }
    }
    if entries.is_empty() {
        bail!("Locale catalog is empty");
    }
    Ok(entries)
}

fn read_source(source: &Path) -> Result<BTreeMap<String, Vec<u8>>> {
    read_tree(source).map_err(|error| {
        if source.exists() {
            error
        } else {
            anyhow::anyhow!("Locale source not found: {}", source.display())
        }
    })
}

pub fn sync_i18n(source: &Path, targets: &[PathBuf]) -> Result<()> {
    let files = read_source(source)?;
    parse_catalog(&files)?;
    for target in targets {
        if target.exists() {
            fs::remove_dir_all(target)
                .with_context(|| format!("cannot clear {}", target.display()))?;
        }
        for (file, contents) in &files {
            let path = target.join(file);
            if let Some(parent) = path.parent() {
                fs::create_dir_all(parent)?;
            }
            fs::write(&path, contents)
                .with_context(|| format!("cannot write {}", path.display()))?;
        }
    }
    Ok(())
}

fn compare_trees(
    label: &str,
    expected: &BTreeMap<String, Vec<u8>>,
    actual: &BTreeMap<String, Vec<u8>>,
) -> Result<()> {
    for (file, contents) in expected {
        let Some(found) = actual.get(file) else {
            bail!("{label}/{file} is missing; run cargo xtask i18n sync");
        };
        if found != contents {
            bail!("{label}/{file} drifted from packages/app/locales; run cargo xtask i18n sync");
        }
    }
    for file in actual.keys() {
        if !expected.contains_key(file) {
            bail!("{label}/{file} is extra; run cargo xtask i18n sync");
        }
    }
    Ok(())
}

pub fn check_i18n(source: &Path, targets: &[PathBuf], base: &Path) -> Result<()> {
    let expected = read_source(source)?;
    parse_catalog(&expected)?;
    for target in targets {
        let label = posix(target.strip_prefix(base).unwrap_or(target));
        let actual = match read_tree(target) {
            Ok(actual) => actual,
            Err(_) if !target.exists() => {
                bail!("{label} is missing; run cargo xtask i18n sync");
            }
            Err(error) => return Err(error),
        };
        compare_trees(&label, &expected, &actual)?;
    }
    Ok(())
}

/// Removes JS/TS comments while keeping strings and template literals intact.
pub fn strip_comments(source: &str) -> String {
    let mut output = String::with_capacity(source.len());
    let mut state = "code";
    let mut chars = source.chars().peekable();
    while let Some(character) = chars.next() {
        let next = chars.peek().copied();
        match state {
            "code" => {
                if character == '/' && next == Some('/') {
                    state = "line";
                    output.push_str("  ");
                    chars.next();
                } else if character == '/' && next == Some('*') {
                    state = "block";
                    output.push_str("  ");
                    chars.next();
                } else if character == '\'' {
                    state = "single";
                    output.push(character);
                } else if character == '"' {
                    state = "double";
                    output.push(character);
                } else if character == '`' {
                    state = "template";
                    output.push(character);
                } else {
                    output.push(character);
                }
            }
            "line" => {
                if character == '\n' {
                    state = "code";
                    output.push(character);
                } else {
                    output.push(' ');
                }
            }
            "block" => {
                if character == '*' && next == Some('/') {
                    state = "code";
                    output.push_str("  ");
                    chars.next();
                } else if character == '\n' {
                    output.push('\n');
                } else {
                    output.push(' ');
                }
            }
            _ => {
                output.push(character);
                if character == '\\' {
                    if let Some(escaped) = chars.next() {
                        output.push(escaped);
                    }
                    continue;
                }
                let quote = match state {
                    "single" => '\'',
                    "double" => '"',
                    _ => '`',
                };
                if character == quote {
                    state = "code";
                }
            }
        }
    }
    output
}

/// One untranslated CJK line left in application or shared UI source.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Violation {
    pub file: String,
    pub line: usize,
    pub text: String,
}

fn cjk_pattern() -> Regex {
    Regex::new(&format!("[{CJK}]")).expect("CJK regex")
}

fn is_exempt_line(line: &str) -> bool {
    let pattern =
        Regex::new(r"console\.|reportFailure\(|new (?:Core)?Error\(|throw new (?:Core)?Error\(")
            .expect("exempt regex");
    pattern.is_match(line)
}

fn previous_lines_open_error(previous: &str) -> bool {
    let pattern = Regex::new(r"new (?:Core)?Error\(").expect("error regex");
    pattern.is_match(previous)
}

/// Finds CJK text left in app/UI source. Only brands, developer diagnostics, raw technical
/// errors thrown internally and content-classification tokens are exempt; anything else is
/// user-visible copy that belongs in a locale catalog behind `t()`.
pub fn find_hardcoded_chinese(source: &str, file: &str) -> Vec<Violation> {
    let normalized = file.replace('\\', "/");
    let stripped = strip_comments(source);
    let lines = stripped.split('\n').collect::<Vec<_>>();
    let raw_lines = source.split('\n').collect::<Vec<_>>();
    let cjk = cjk_pattern();
    let mut violations = Vec::new();
    for (index, line) in lines.iter().enumerate() {
        if !cjk.is_match(line) {
            continue;
        }
        let mut cleaned = (*line).to_string();
        if normalized == "packages/app/src/watch-statistics.ts" {
            for token in WATCH_STATISTICS_TOKENS {
                cleaned = cleaned.replace(token, "");
            }
        }
        cleaned = cleaned.replace("红果短剧", "").replace("红果", "");
        if !cjk.is_match(&cleaned) {
            continue;
        }
        if is_exempt_line(&cleaned) {
            continue;
        }
        let start = index.saturating_sub(2);
        let previous = lines[start..index].join(" ");
        if previous_lines_open_error(&previous) {
            continue;
        }
        violations.push(Violation {
            file: normalized.clone(),
            line: index + 1,
            text: raw_lines.get(index).unwrap_or(&"").trim().to_string(),
        });
    }
    violations
}

pub fn scan_sources(directories: &[PathBuf], base: &Path) -> Result<Vec<Violation>> {
    let mut violations = Vec::new();
    for directory in directories {
        walk_sources(directory, base, &mut violations)?;
    }
    Ok(violations)
}

fn walk_sources(directory: &Path, base: &Path, violations: &mut Vec<Violation>) -> Result<()> {
    let mut entries = fs::read_dir(directory)
        .with_context(|| format!("cannot read {}", directory.display()))?
        .filter_map(Result::ok)
        .map(|entry| entry.path())
        .collect::<Vec<_>>();
    entries.sort();
    for path in entries {
        if path.is_dir() {
            walk_sources(&path, base, violations)?;
        } else if path
            .extension()
            .and_then(|extension| extension.to_str())
            .is_some_and(|extension| extension == "ts" || extension == "tsx")
        {
            let source = fs::read_to_string(&path)?;
            let relative = path.strip_prefix(base).unwrap_or(&path);
            violations.extend(find_hardcoded_chinese(&source, &posix(relative)));
        }
    }
    Ok(())
}

fn default_targets(base: &Path) -> Vec<PathBuf> {
    CATALOG_TARGETS
        .iter()
        .map(|target| base.join(target))
        .collect()
}

pub fn check(base: &Path) -> Result<()> {
    let source = base.join(CATALOG_SOURCE);
    check_i18n(&source, &default_targets(base), base)?;
    let directories = SCAN_DIRECTORIES
        .iter()
        .map(|directory| base.join(directory))
        .collect::<Vec<_>>();
    let violations = scan_sources(&directories, base)?;
    if !violations.is_empty() {
        let report = violations
            .iter()
            .map(|violation| format!("{}:{}: {}", violation.file, violation.line, violation.text))
            .collect::<Vec<_>>()
            .join("\n");
        bail!("Hardcoded Chinese outside locale catalogs:\n{report}");
    }
    Ok(())
}

pub fn sync(base: &Path) -> Result<()> {
    sync_i18n(&base.join(CATALOG_SOURCE), &default_targets(base))
}

pub fn run(args: I18nArgs) -> Result<()> {
    match args.command {
        I18nCommand::Sync => sync(root()),
        I18nCommand::Check => check(root()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::process::write_text;
    use tempfile::tempdir;

    const VALID: &str =
        "_version: 2\n\nhello:\n  zh: \"你好，%{name}\"\n  en: \"Hello, %{name}\"\n";

    fn files(entries: &[(&str, &str)]) -> BTreeMap<String, Vec<u8>> {
        entries
            .iter()
            .map(|(name, contents)| ((*name).to_string(), contents.as_bytes().to_vec()))
            .collect()
    }

    fn workspace() -> (tempfile::TempDir, PathBuf, Vec<PathBuf>) {
        let base = tempdir().unwrap();
        let source = base.path().join("source");
        let targets = vec![
            base.path().join("app-a/locales"),
            base.path().join("app-b/locales"),
        ];
        fs::create_dir_all(&source).unwrap();
        write_text(&source.join("app.yml"), VALID).unwrap();
        (base, source, targets)
    }

    #[test]
    fn sync_copies_the_source_catalog_to_every_app_and_check_accepts_it() {
        let (base, source, targets) = workspace();
        sync_i18n(&source, &targets).unwrap();
        check_i18n(&source, &targets, base.path()).unwrap();
        for target in &targets {
            assert_eq!(fs::read_to_string(target.join("app.yml")).unwrap(), VALID);
        }
        sync_i18n(&source, &targets).unwrap();
        check_i18n(&source, &targets, base.path()).unwrap();
    }

    #[test]
    fn check_rejects_drift_missing_files_and_extra_files_in_app_copies() {
        let (base, source, targets) = workspace();
        sync_i18n(&source, &targets).unwrap();
        write_text(&targets[0].join("app.yml"), &VALID.replace("Hello", "Hi")).unwrap();
        let error = check_i18n(&source, &targets, base.path()).unwrap_err();
        assert!(
            error
                .to_string()
                .contains("drifted from packages/app/locales"),
            "{error}"
        );
        sync_i18n(&source, &targets).unwrap();
        write_text(&targets[1].join("extra.yml"), VALID).unwrap();
        let error = check_i18n(&source, &targets, base.path()).unwrap_err();
        assert!(error.to_string().contains("is extra"), "{error}");
        fs::remove_file(targets[1].join("extra.yml")).unwrap();
        fs::remove_file(targets[1].join("app.yml")).unwrap();
        let error = check_i18n(&source, &targets, base.path()).unwrap_err();
        assert!(error.to_string().contains("is missing"), "{error}");
    }

    #[test]
    fn catalog_parsing_requires_both_languages_and_matching_placeholders() {
        let (_, source, targets) = workspace();
        write_text(
            &source.join("app.yml"),
            &VALID.replace("Hello, %{name}", "Hello"),
        )
        .unwrap();
        let error = sync_i18n(&source, &targets).unwrap_err();
        assert!(
            error.to_string().contains("placeholder mismatch"),
            "{error}"
        );
        write_text(
            &source.join("app.yml"),
            &VALID.replace("  en: \"Hello, %{name}\"\n", ""),
        )
        .unwrap();
        let error = sync_i18n(&source, &targets).unwrap_err();
        assert!(
            error.to_string().contains("missing its en translation"),
            "{error}"
        );
        write_text(
            &source.join("app.yml"),
            &format!("{VALID}hello:\n  zh: \"重复\"\n  en: \"Duplicate\"\n"),
        )
        .unwrap();
        let error = sync_i18n(&source, &targets).unwrap_err();
        assert!(
            error
                .to_string()
                .contains("duplicate translation key hello"),
            "{error}"
        );
    }

    #[test]
    fn the_committed_catalogs_are_complete_and_every_app_copy_is_in_sync() {
        let base = root();
        check_i18n(&base.join(CATALOG_SOURCE), &default_targets(base), base).unwrap();
    }

    #[test]
    fn catalog_parser_rejects_malformed_versions_and_unquoted_values() {
        let missing = files(&[("app.yml", "hello:\n  zh: \"你好\"\n  en: \"Hello\"\n")]);
        let error = parse_catalog(&missing).unwrap_err();
        assert!(error.to_string().contains("_version: 2"), "{error}");
        let unquoted = files(&[(
            "app.yml",
            "_version: 2\n\nhello:\n  zh: 你好\n  en: \"Hello\"\n",
        )]);
        let error = parse_catalog(&unquoted).unwrap_err();
        assert!(error.to_string().contains("quoted zh/en value"), "{error}");
    }

    #[test]
    fn scanner_rejects_visible_chinese_literals_and_jsx_text() {
        let source = r#"
    export function Card() {
      return <Text label="未翻译">未翻译的标题</Text>;
    }
    const episode = `第 ${count} 集`;
  "#;
        let violations = find_hardcoded_chinese(source, "packages/app/src/synthetic.tsx");
        assert_eq!(violations.len(), 2, "{violations:?}");
        assert_eq!(
            violations
                .iter()
                .map(|violation| violation.line)
                .collect::<Vec<_>>(),
            vec![3, 5]
        );
    }

    #[test]
    fn scanner_ignores_comments_brands_diagnostics_and_raw_internal_errors() {
        let source = r#"
    // 中文注释
    /* 中文注释 */
    export const brand = { name: '红果', full: '红果短剧' };
    export function load() {
      console.warn('加载失败', cause);
      reportFailure('catalog', '加载分类', cause);
      if (!ok) throw new Error('原始内部错误');
      return new CoreError(
        '跨行的原始内部错误',
        'INTERNAL',
        500,
      );
    }
  "#;
        assert_eq!(
            find_hardcoded_chinese(source, "packages/app/src/synthetic.ts"),
            Vec::new()
        );
    }

    #[test]
    fn scanner_allows_content_classification_tokens_in_watch_statistics_only() {
        let line = "const comic = normalized.includes('漫') || normalized.includes('真人');";
        assert!(find_hardcoded_chinese(line, "packages/app/src/watch-statistics.ts").is_empty());
        assert_eq!(
            find_hardcoded_chinese(line, "packages/app/src/other.ts").len(),
            1
        );
    }

    #[test]
    fn application_and_shared_ui_sources_keep_user_visible_copy_in_locale_catalogs() {
        let base = root();
        let directories = SCAN_DIRECTORIES
            .iter()
            .map(|directory| base.join(directory))
            .collect::<Vec<_>>();
        let violations = scan_sources(&directories, base).unwrap();
        assert_eq!(
            violations,
            Vec::new(),
            "{}",
            violations
                .iter()
                .map(|violation| format!(
                    "{}:{}: {}",
                    violation.file, violation.line, violation.text
                ))
                .collect::<Vec<_>>()
                .join("\n")
        );
    }
}
