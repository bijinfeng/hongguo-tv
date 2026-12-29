use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::sync::LazyLock;

use anyhow::{Context, Result, bail};
use regex::Regex;

pub const TARGET_ROOTS: [&str; 4] = ["shared", "desktop", "tv", "mobile"];

pub fn normalize_path(path: &str) -> String {
    let normalized = path.replace('\\', "/");
    normalized
        .strip_prefix("./")
        .unwrap_or(&normalized)
        .to_string()
}

pub fn target_root_for_path(path: &str) -> Option<&'static str> {
    let normalized = normalize_path(path);
    for package in ["app", "ui"] {
        if let Some(relative) = normalized.strip_prefix(&format!("packages/{package}/src/")) {
            return Some(
                TARGET_ROOTS
                    .iter()
                    .copied()
                    .find(|owner| relative == *owner || relative.starts_with(&format!("{owner}/")))
                    .unwrap_or("shared"),
            );
        }
    }
    TARGET_ROOTS
        .iter()
        .copied()
        .find(|owner| *owner != "shared" && normalized.starts_with(&format!("apps/{owner}/")))
}

fn source_files(directory: &Path) -> Result<Vec<PathBuf>> {
    if !directory.exists() {
        return Ok(Vec::new());
    }
    let mut files = Vec::new();
    for entry in walkdir::WalkDir::new(directory)
        .follow_links(false)
        .into_iter()
        .filter_entry(|entry| {
            !matches!(
                entry.file_name().to_str(),
                Some(".nsh" | "node_modules" | "target" | "dist")
            )
        })
    {
        let entry = entry?;
        if entry.file_type().is_file()
            && matches!(
                entry.path().extension().and_then(|value| value.to_str()),
                Some("ts" | "tsx")
            )
        {
            files.push(entry.into_path());
        }
    }
    files.sort();
    Ok(files)
}

pub fn import_specifiers(text: &str) -> Vec<String> {
    let pattern = Regex::new(
        r#"(?:\bfrom\s*|\bimport\s*(?:\(\s*)?|\bexport\s+\*\s+from\s*)['"]([^'"]+)['"]"#,
    )
    .expect("valid import regex");
    let mut result = pattern
        .captures_iter(text)
        .filter_map(|capture| capture.get(1).map(|value| value.as_str().to_string()))
        .collect::<Vec<_>>();
    // Bare side-effect imports: `import './style'`.
    let bare = Regex::new(r#"(?m)^\s*import\s+['"]([^'"]+)['"]"#).expect("valid side-effect regex");
    for capture in bare.captures_iter(text) {
        if let Some(value) = capture.get(1) {
            let value = value.as_str().to_string();
            if !result.contains(&value) {
                result.push(value);
            }
        }
    }
    result
}

fn lexical_normalize(path: &Path) -> PathBuf {
    let mut result = PathBuf::new();
    for component in path.components() {
        match component {
            Component::CurDir => {}
            Component::ParentDir => {
                if !result.pop() {
                    result.push("..");
                }
            }
            other => result.push(other.as_os_str()),
        }
    }
    result
}

fn relative_slash(base: &Path, path: &Path) -> String {
    path.strip_prefix(base)
        .unwrap_or(path)
        .to_string_lossy()
        .replace('\\', "/")
}

fn owning_package(base: &Path, path: &Path) -> Option<String> {
    let packages = base.join("packages");
    let relative = path.strip_prefix(&packages).ok()?;
    relative
        .components()
        .next()
        .and_then(|component| component.as_os_str().to_str())
        .map(str::to_string)
}

fn allowed_dependencies(package: &str) -> &'static [&'static str] {
    match package {
        "contracts" => &[],
        "core-client" => &["contracts"],
        "ui" => &[],
        "app" => &["ui", "core-client"],
        _ => &[],
    }
}

fn forbidden_runtime(specifier: &str) -> bool {
    specifier.starts_with("node:")
        || specifier == "react"
        || specifier.starts_with("react/")
        || specifier == "react-dom"
        || specifier.starts_with("react-dom/")
        || specifier.starts_with("@hongguo/")
        || specifier.starts_with("pnpm")
        || specifier.starts_with("npm:")
}

fn target_owner(base: &Path, file: &Path, specifier: &str) -> Option<String> {
    let resolved = lexical_normalize(&file.parent()?.join(specifier));
    target_root_for_path(&relative_slash(base, &resolved)).map(str::to_string)
}

// No production shared UI dispatch is grandfathered. New markers have a zero budget.
const LEGACY_UI_DISPATCH: &[(&str, &[(&str, usize)])] = &[];

fn shared_production_source(path: &str) -> bool {
    if target_root_for_path(path) != Some("shared") {
        return false;
    }
    let relative = ["packages/app/src/", "packages/ui/src/"]
        .into_iter()
        .find_map(|prefix| path.strip_prefix(prefix));
    relative.is_some_and(|relative| {
        !relative.split('/').any(|part| {
            matches!(part, "test" | "tests" | "__tests__" | "dev")
                || part.contains(".test.")
                || part.contains(".spec.")
        })
    })
}

// Two lexical views keep comments/copy/import paths out of identifier counts, but
// retain quoted product literals for comparison rules. Template expressions remain
// code. This is a source heuristic, NOT a TypeScript parser/AST or alias analysis.
fn dispatch_source(text: &str) -> (String, String) {
    fn blank(bytes: &mut [u8]) {
        for byte in bytes {
            if !matches!(*byte, b'\n' | b'\r') {
                *byte = b' ';
            }
        }
    }

    fn scan(
        source: &[u8],
        code: &mut [u8],
        literals: &mut [u8],
        mut i: usize,
        expression: bool,
    ) -> usize {
        let mut depth = 0_usize;
        while i < source.len() {
            let start = i;
            match source[i] {
                b'/' if matches!(source.get(i + 1), Some(b'/' | b'*')) => {
                    let line = source[i + 1] == b'/';
                    i += 2;
                    while i < source.len() {
                        if line && source[i] == b'\n' {
                            break;
                        }
                        if !line && source[i..].starts_with(b"*/") {
                            i += 2;
                            break;
                        }
                        i += 1;
                    }
                    blank(&mut code[start..i]);
                    blank(&mut literals[start..i]);
                }
                quote @ (b'\'' | b'"') => {
                    i += 1;
                    while i < source.len() {
                        if source[i] == b'\\' {
                            i = (i + 2).min(source.len());
                        } else {
                            i += 1;
                            if source[i - 1] == quote {
                                break;
                            }
                        }
                    }
                    blank(&mut code[start..i]);
                    if !matches!(
                        &source[start..i],
                        b"'desktop'"
                            | b"\"desktop\""
                            | b"'tv'"
                            | b"\"tv\""
                            | b"'mobile'"
                            | b"\"mobile\""
                    ) {
                        blank(&mut literals[start..i]);
                    }
                }
                b'`' => {
                    i += 1;
                    let mut raw = start;
                    while i < source.len() {
                        if source[i] == b'\\' {
                            i = (i + 2).min(source.len());
                        } else if source[i..].starts_with(b"${") {
                            blank(&mut code[raw..i + 2]);
                            blank(&mut literals[raw..i + 2]);
                            i = scan(source, code, literals, i + 2, true);
                            raw = i;
                        } else if source[i] == b'`' {
                            i += 1;
                            break;
                        } else {
                            i += 1;
                        }
                    }
                    blank(&mut code[raw..i]);
                    blank(&mut literals[raw..i]);
                }
                b'{' => {
                    depth += 1;
                    i += 1;
                }
                b'}' if expression && depth == 0 => return i + 1,
                b'}' => {
                    depth = depth.saturating_sub(1);
                    i += 1;
                }
                _ => i += 1,
            }
        }
        i
    }

    let mut code = text.as_bytes().to_vec();
    let mut literals = code.clone();
    scan(text.as_bytes(), &mut code, &mut literals, 0, false);
    (
        String::from_utf8(code).expect("mask preserves UTF-8"),
        String::from_utf8(literals).expect("mask preserves UTF-8"),
    )
}

static PRODUCT_DISPATCH_RULES: LazyLock<Vec<(&str, Regex)>> = LazyLock::new(|| {
    [
        (
            "product-comparison",
            r#"(?:={2,3}|!={1,2})\s*['"](?P<marker>desktop|tv|mobile)['"]"#,
        ),
        (
            "product-comparison",
            r#"['"](?P<marker>desktop|tv|mobile)['"]\s*(?:={2,3}|!={1,2})"#,
        ),
        (
            "product-case",
            r#"\bcase\s*['"](?P<marker>desktop|tv|mobile)['"]\s*:"#,
        ),
        (
            "product-key",
            r#"(?:^|[,{])\s*['"](?P<marker>desktop|tv|mobile)['"]\s*:"#,
        ),
        (
            "product-literal-type",
            r#"\b(?P<marker>\w*[Tt]arget)\s*\??\s*:\s*['"](?:desktop|tv|mobile)['"]"#,
        ),
    ]
    .into_iter()
    .map(|(category, pattern)| (category, Regex::new(pattern).expect("valid dispatch regex")))
    .collect()
});

type DispatchOccurrences = BTreeMap<String, Vec<usize>>;

fn product_dispatch(text: &str) -> DispatchOccurrences {
    static IDENTIFIER: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"\b[A-Za-z_$][A-Za-z0-9_$]*\b").unwrap());
    static FLAG: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(
            r"^(?:(?:mobile|tv|desktop)(?:Page|Only)?|phonePage|is(?:Mobile|Phone|Tv|TV|Desktop))$",
        )
        .unwrap()
    });
    // Bare `phone`/`phoneAllowed` also name telephone-login data, not a product.
    // Only boolean-typed `phone` is a presentation flag; keep domain state legal.
    static BOOLEAN_PROP: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r"\b(?P<marker>phone|(?:mobile|tv|desktop|isMobile|isPhone|isTv|isTV|isDesktop)(?:[A-Z][A-Za-z0-9_$]*)?)\s*\??\s*:\s*(?:boolean|\(\s*\)\s*=>\s*boolean)\b").unwrap()
    });
    static HOST_CAPABILITY: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"\bplatform\s*(?:\?\.|\.)\s*$").unwrap());
    static DICTIONARY: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r"^(?:[A-Za-z_$][A-Za-z0-9_$]*)?(?:Ui|UI|Components|Renderers|Views)$").unwrap()
    });
    static CONTEXT: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"\b(?P<marker>UiTarget)\s*\(").unwrap());
    static PRODUCT_MAP: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"\bRecord\s*<\s*(?P<marker>ProductTarget)\b").unwrap());
    static DICTIONARY_USE: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r"\b(?P<owner>(?:[A-Za-z_$][A-Za-z0-9_$]*)?(?:Ui|UI|Components|Renderers|Views)|ui|components|renderers|views)\s*(?:\?\.|\.)\s*(?P<member>[A-Za-z_$][A-Za-z0-9_$]*)").unwrap()
    });
    static DICTIONARY_TYPE: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r"\b(?:interface|type)\s+(?P<marker>(?:[A-Za-z_$][A-Za-z0-9_$]*)?(?:Ui|UI|Components|Renderers|Views))\s*(?:=\s*)?\{").unwrap()
    });
    static FIELD: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r"\b(?P<marker>[A-Za-z_$][A-Za-z0-9_$]*)\s*\??\s*(?::|\()").unwrap()
    });

    let (code, literals) = dispatch_source(text);
    let mut found = DispatchOccurrences::new();
    let mut record = |category: &str, marker: &str, offset: usize| {
        found
            .entry(format!("{category}:{marker}"))
            .or_default()
            .push(offset);
    };
    for (category, rule) in PRODUCT_DISPATCH_RULES.iter() {
        for capture in rule.captures_iter(&literals) {
            let marker = capture.name("marker").unwrap();
            record(category, marker.as_str(), marker.start());
        }
    }
    let flags = BOOLEAN_PROP
        .captures_iter(&code)
        .map(|capture| capture["marker"].to_string())
        .collect::<BTreeSet<_>>();
    for token in IDENTIFIER.find_iter(&code) {
        let marker = token.as_str();
        if (FLAG.is_match(marker) || flags.contains(marker))
            && !HOST_CAPABILITY.is_match(&code[..token.start()])
        {
            record("target-flag", marker, token.start());
        }
        if DICTIONARY.is_match(marker) {
            record("ui-dictionary", marker, token.start());
        }
    }
    // ProductTarget types and UiTarget.Provider forwarding in bootstrap/host
    // adapters are legitimate. Reads, identity dispatch and renderer maps are not.
    // NSH signal/effect/resource controllers are intentionally not prohibited.
    for (category, rule) in [
        ("product-context", &*CONTEXT),
        ("product-map", &*PRODUCT_MAP),
    ] {
        for capture in rule.captures_iter(&code) {
            let marker = capture.name("marker").unwrap();
            record(category, marker.as_str(), marker.start());
        }
    }
    for capture in DICTIONARY_USE.captures_iter(&code) {
        record(
            "ui-dictionary-use",
            &format!("{}.{}", &capture["owner"], &capture["member"]),
            capture.get(0).unwrap().start(),
        );
    }
    // Count exact top-level slots as well as dictionary names/uses: adding a
    // component must fail even if an old slot was removed in the same patch.
    for capture in DICTIONARY_TYPE.captures_iter(&code) {
        let start = capture.get(0).unwrap().end();
        let mut depth = 1;
        let mut cursor = start;
        for field in FIELD.captures_iter(&code[start..]) {
            let marker = field.name("marker").unwrap();
            for byte in code.as_bytes()[cursor..start + marker.start()].iter() {
                match byte {
                    b'{' | b'(' | b'[' => depth += 1,
                    b'}' | b')' | b']' => depth -= 1,
                    _ => {}
                }
                if depth == 0 {
                    break;
                }
            }
            if depth == 0 {
                break;
            }
            cursor = start + marker.start();
            if depth == 1 {
                record(
                    "ui-dictionary-slot",
                    &format!("{}.{}", &capture["marker"], marker.as_str()),
                    cursor,
                );
            }
        }
    }
    for offsets in found.values_mut() {
        offsets.sort_unstable();
    }
    found
}

fn check_shared_dispatch(path: &str, text: &str, failures: &mut Vec<String>) {
    if !shared_production_source(path) {
        return;
    }
    let budget = LEGACY_UI_DISPATCH
        .iter()
        .find(|(file, _)| *file == path)
        .map(|(_, entries)| *entries)
        .unwrap_or_default();
    check_dispatch_budget(path, text, budget, failures);
}

fn check_dispatch_budget(
    path: &str,
    text: &str,
    budget: &[(&str, usize)],
    failures: &mut Vec<String>,
) {
    for (marker, offsets) in product_dispatch(text) {
        let allowed = budget
            .iter()
            .find(|(key, _)| *key == marker)
            .map_or(0, |(_, count)| *count);
        if offsets.len() > allowed {
            let line = text[..offsets[allowed]]
                .bytes()
                .filter(|byte| *byte == b'\n')
                .count()
                + 1;
            failures.push(format!(
                "{path}:{line}: shared UI product dispatch {marker}: found {}, migration ceiling {allowed}. Move target view/chrome/input to src/desktop, src/tv or src/mobile; keep one semantic session/controller and inject a semantic render surface or real host capability, not product flags/component dictionaries. Do not add or raise migration budgets (regex source guard, not AST analysis).",
                offsets.len()
            ));
        }
    }
}

// Neutral shared business modules may use NSH reactivity, but not view/input
// ownership. Bootstrap/render contracts (AppRoot, page-contract) are not controllers.
fn check_shared_controller(path: &str, text: &str, failures: &mut Vec<String>) {
    let neutral = ["packages/app/src/shared/", "packages/ui/src/shared/"]
        .into_iter()
        .any(|prefix| path.starts_with(prefix));
    let stem = Path::new(path)
        .file_stem()
        .and_then(|stem| stem.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();
    let domain_owner = matches!(
        path,
        "packages/app/src/store.ts"
            | "packages/app/src/account-state.ts"
            | "packages/app/src/calendar.ts"
            | "packages/app/src/AccountLibrary.tsx"
            | "packages/app/src/browse-pagination.ts"
            | "packages/app/src/pages/account/page-state.ts"
            | "packages/app/src/pages/detail/state.ts"
            | "packages/app/src/pages/actor/state.ts"
            | "packages/app/src/pages/search/model.ts"
            | "packages/app/src/pages/discover/model.ts"
            | "packages/app/src/pages/history/model.ts"
            | "packages/app/src/pages/following/model.ts"
            | "packages/app/src/pages/reservations/model.ts"
            | "packages/app/src/pages/notifications/model.ts"
            | "packages/app/src/pages/settings/providers-controller.ts"
    );
    let neutral_role = neutral
        && ["session", "controller", "model"]
            .into_iter()
            .any(|role| stem.ends_with(role));
    let page_role = path.starts_with("packages/app/src/pages/")
        && ["model", "controller", "state"]
            .into_iter()
            .any(|role| stem == role || stem.ends_with(&format!("-{role}")));
    if !shared_production_source(path) || !(domain_owner || neutral_role || page_role) {
        return;
    }
    static UI_OWNER: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r"\b(?:JSX|View|ViewRef|ViewStyle|Scroll|ScrollRef|Text|TextStyle|Image|ImageRef|Video|VideoRef|InputRef|PanResponder|keymap|windowSize)\b").unwrap()
    });
    let (code, _) = dispatch_source(text);
    for owner in UI_OWNER.find_iter(&code) {
        let line = text[..owner.start()]
            .bytes()
            .filter(|byte| *byte == b'\n')
            .count()
            + 1;
        failures.push(format!(
            "{path}:{line}: neutral shared session/controller/model owns UI via {}. Keep refs, layout, gestures and JSX in the target view; inject a minimal semantic capability (for example {{ seek(seconds): void }}) instead. NSH signals/effects/lifecycle are allowed (regex source guard, not AST analysis).",
            owner.as_str()
        ));
    }
    static VIEW_OPERATION: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r"\.\s*(?:focus|blur|measure|scrollTo|scrollBy|reveal)\s*(?:\?\.)?\s*\(")
            .unwrap()
    });
    if VIEW_OPERATION.is_match(&code) {
        failures.push(format!(
            "{path}: neutral shared session/controller/model invokes a view operation; keep focus, measurement and scrolling in the target owner or a genuinely generic UI primitive (regex source guard, not AST analysis)"
        ));
    }
    if path.starts_with("packages/app/src/pages/") {
        static PRESENTATION_COMMAND: LazyLock<Regex> = LazyLock::new(|| {
            Regex::new(r"\b(?:store|props\s*\.\s*store)\s*\.\s*(?:focusPrimary|restoreFocus|noteFocusIntent|focusGuard|captureSource|rememberSource)\b").unwrap()
        });
        if PRESENTATION_COMMAND.is_match(&code) {
            failures.push(format!(
                "{path}: neutral shared page model owns presentation intent/focus commands; keep reset/query/domain commands shared and input, source and recovery policy target-owned (regex source guard, not AST analysis)"
            ));
        }
    }
    if ["history", "following", "reservations", "notifications"]
        .into_iter()
        .any(|page| path == format!("packages/app/src/pages/{page}/model.ts"))
    {
        static PERSONAL_INTERACTION: LazyLock<Regex> = LazyLock::new(|| {
            Regex::new(r"\b(?:managing|confirmation|dialogJob|retainedSelection|sourceAction|sourceIndex|rowIndex|survivorId|onMutationSettled|HistoryMutationSettled|queueFocus|returnSource|inVisit)\b|\bselected\s*=\s*(?:signal|linkedSignal)\s*(?:<[^;\n]*>)?\s*\(").unwrap()
        });
        if PERSONAL_INTERACTION.is_match(&code) {
            failures.push(format!(
                "{path}: neutral shared personal model owns management, confirmation or source-return state; keep these lifecycles in each concrete target, not in a shared factory behind a target wrapper (regex source guard, not AST analysis)"
            ));
        }
    }
    if matches!(
        path,
        "packages/app/src/calendar.ts" | "packages/app/src/pages/actor/state.ts"
    ) {
        static PRESENTATION_SELECTION: LazyLock<Regex> =
            LazyLock::new(|| Regex::new(r"\bselected\s*[:=]").unwrap());
        if PRESENTATION_SELECTION.is_match(&code) {
            failures.push(format!(
                "{path}: neutral shared controller owns retired presentation selection; announcement visibility and opened-work highlighting belong to their concrete target, not provider snapshots"
            ));
        }
    }
    for specifier in import_specifiers(text) {
        if specifier == "nsh-ui"
            || specifier.starts_with("nsh-ui/")
            || specifier.starts_with("nsh-icon")
            || specifier.starts_with("nsh/desktop")
            || specifier.starts_with("nsh/mobile")
            || specifier.ends_with("/native")
            || (specifier.starts_with('.')
                && lexical_normalize(&Path::new(path).parent().unwrap().join(&specifier))
                    .starts_with("packages/ui"))
        {
            failures.push(format!(
                "{path}: neutral shared session/controller/model cannot import UI/host adapter {specifier}; keep the adapter target-owned and inject domain values/commands"
            ));
        }
    }
}

fn check_file(
    base: &Path,
    file: &Path,
    package: Option<&str>,
    failures: &mut Vec<String>,
) -> Result<()> {
    let text =
        fs::read_to_string(file).with_context(|| format!("cannot read {}", file.display()))?;
    let relative_file = relative_slash(base, file);
    let current_target = target_root_for_path(&relative_file);
    check_shared_dispatch(&relative_file, &text, failures);
    check_shared_controller(&relative_file, &text, failures);
    for specifier in import_specifiers(&text) {
        if forbidden_runtime(&specifier) {
            let rule = if specifier.starts_with("@hongguo/") {
                "internal imports must use relative paths; @hongguo/* is retired"
            } else if specifier.starts_with("node:")
                || specifier.starts_with("npm:")
                || specifier.starts_with("pnpm")
            {
                "NSH application code cannot import Node or npm APIs"
            } else {
                "NSH application code cannot import React"
            };
            failures.push(format!(
                "{relative_file}: forbidden dependency {specifier} ({rule})"
            ));
            continue;
        }
        if !specifier.starts_with('.') {
            continue;
        }
        let resolved = lexical_normalize(&file.parent().unwrap_or(base).join(&specifier));
        if let Some(package) = package {
            let package_root = base.join("packages").join(package);
            if !resolved.starts_with(&package_root) {
                let dependency = owning_package(base, &resolved);
                let allowed = dependency
                    .as_deref()
                    .is_some_and(|dependency| allowed_dependencies(package).contains(&dependency));
                if !allowed {
                    failures.push(format!(
                        "{relative_file}: forbidden dependency {specifier} (package {package} cannot reach {})",
                        dependency.as_deref().unwrap_or("outside packages/")
                    ));
                }
            }
        } else if relative_file.starts_with("apps/") {
            let packages_root = base.join("packages");
            if resolved.starts_with(&packages_root) {
                let dependency = owning_package(base, &resolved);
                if !matches!(
                    dependency.as_deref(),
                    Some("app" | "ui" | "core-client" | "contracts")
                ) {
                    failures.push(format!(
                        "{relative_file}: forbidden dependency {specifier} (unknown product package)"
                    ));
                }
            }
        }
        if let Some(current) = current_target
            && let Some(other) = target_owner(base, file, &specifier)
        {
            let allowed = other == current || (other == "shared" && current != "shared");
            if !allowed {
                failures.push(format!(
                        "{relative_file}: forbidden target dependency {specifier} ({current} cannot import {other})"
                    ));
            }
        }
    }
    Ok(())
}

fn check_tsconfig(base: &Path, app: &str, failures: &mut Vec<String>) -> Result<()> {
    let path = base.join("apps").join(app).join("tsconfig.json");
    let text =
        fs::read_to_string(&path).with_context(|| format!("cannot read {}", path.display()))?;
    let value: serde_json::Value =
        serde_json::from_str(&text).with_context(|| format!("cannot parse {}", path.display()))?;
    if value.get("extends").and_then(serde_json::Value::as_str) != Some("./.nsh/tsconfig.json") {
        failures.push(format!(
            "apps/{app}/tsconfig.json: must extend ./.nsh/tsconfig.json"
        ));
    }
    if value
        .get("compilerOptions")
        .and_then(serde_json::Value::as_object)
        .is_some_and(|options| options.contains_key("paths") || options.contains_key("baseUrl"))
    {
        failures.push(format!(
            "apps/{app}/tsconfig.json: paths/baseUrl override NSH generated types"
        ));
    }
    for required in ["noUnusedLocals", "noUnusedParameters"] {
        if value
            .pointer(&format!("/compilerOptions/{required}"))
            .and_then(serde_json::Value::as_bool)
            != Some(true)
        {
            failures.push(format!(
                "apps/{app}/tsconfig.json: compilerOptions.{required} must be true"
            ));
        }
    }
    let includes = value
        .get("include")
        .and_then(serde_json::Value::as_array)
        .map(|items| {
            items
                .iter()
                .filter_map(serde_json::Value::as_str)
                .collect::<BTreeSet<_>>()
        })
        .unwrap_or_default();
    for required in [
        "**/*.ts",
        "**/*.tsx",
        "../../packages/*/src/**/*.ts",
        "../../packages/*/src/**/*.tsx",
        "../../packages/*/test/**/*.ts",
        "../../packages/*/test/**/*.tsx",
    ] {
        if !includes.contains(required) {
            failures.push(format!(
                "apps/{app}/tsconfig.json: include is missing {required}"
            ));
        }
    }
    let manifest = base.join("apps").join(app).join("nsh.json");
    let manifest: serde_json::Value = serde_json::from_str(&fs::read_to_string(&manifest)?)?;
    if manifest
        .pointer("/resolve/alias")
        .and_then(serde_json::Value::as_object)
        .is_some()
    {
        failures.push(format!(
            "apps/{app}/nsh.json: resolve.alias must not override NSH generated types"
        ));
    }
    Ok(())
}

pub fn check(base: &Path) -> Result<()> {
    let mut failures = Vec::new();
    for package in ["contracts", "core-client", "ui", "app"] {
        let directory = base.join("packages").join(package);
        for file in source_files(&directory)? {
            check_file(base, &file, Some(package), &mut failures)?;
        }
    }
    for app in ["desktop", "harness", "tv", "mobile"] {
        let directory = base.join("apps").join(app);
        for file in source_files(&directory)? {
            if file
                .strip_prefix(&directory)
                .is_ok_and(|path| path.starts_with("native") || path.starts_with("android"))
            {
                continue;
            }
            check_file(base, &file, None, &mut failures)?;
        }
        check_tsconfig(base, app, &mut failures)?;
    }
    for file in source_files(&base.join("packages/ui"))? {
        let _ = file;
    }
    if failures.is_empty() {
        Ok(())
    } else {
        bail!("Package boundaries failed:\n{}", failures.join("\n"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    fn resolve_source_import(file: &Path, specifier: &str) -> Option<PathBuf> {
        if !specifier.starts_with('.') {
            return None;
        }
        let candidate = lexical_normalize(&file.parent()?.join(specifier));
        let extension = candidate.extension().and_then(|value| value.to_str());
        match extension {
            Some("ts" | "tsx") => candidate.is_file().then_some(candidate),
            Some("js" | "jsx" | "mjs" | "cjs") => {
                let stem = candidate.with_extension("");
                ["ts", "tsx"]
                    .into_iter()
                    .map(|extension| stem.with_extension(extension))
                    .chain([stem.join("index.ts"), stem.join("index.tsx")])
                    .find(|path| path.is_file())
            }
            Some(_) => None,
            None => ["ts", "tsx"]
                .into_iter()
                .map(|extension| candidate.with_extension(extension))
                .chain([candidate.join("index.ts"), candidate.join("index.tsx")])
                .find(|path| path.is_file()),
        }
    }

    fn source_graph(entry: &Path) -> (BTreeSet<PathBuf>, BTreeSet<String>) {
        let mut files = BTreeSet::new();
        let mut external = BTreeSet::new();
        let mut stack = vec![entry.to_path_buf()];
        while let Some(path) = stack.pop() {
            if !files.insert(path.clone()) {
                continue;
            }
            let text = fs::read_to_string(&path).unwrap();
            for specifier in import_specifiers(&text) {
                if !specifier.starts_with('.') {
                    external.insert(specifier);
                    continue;
                }
                if let Some(source) = resolve_source_import(&path, &specifier) {
                    stack.push(source);
                    continue;
                }
                let asset = specifier.rsplit_once('.').is_some_and(|(_, extension)| {
                    matches!(
                        extension,
                        "json" | "png" | "jpg" | "jpeg" | "svg" | "css" | "webp"
                    )
                });
                assert!(
                    asset,
                    "unresolved relative source import {specifier} from {}",
                    path.display()
                );
            }
        }
        (files, external)
    }

    fn workspace() -> tempfile::TempDir {
        let dir = tempdir().unwrap();
        for package in ["contracts", "core-client", "ui", "app"] {
            fs::create_dir_all(dir.path().join("packages").join(package).join("src")).unwrap();
        }
        for app in ["desktop", "harness", "tv", "mobile"] {
            fs::create_dir_all(dir.path().join("apps").join(app)).unwrap();
            fs::write(
                dir.path().join("apps").join(app).join("tsconfig.json"),
                serde_json::json!({
                    "extends": "./.nsh/tsconfig.json",
                    "compilerOptions": {
                        "noUnusedLocals": true,
                        "noUnusedParameters": true
                    },
                    "include": [
                        "**/*.ts",
                        "**/*.tsx",
                        "../../packages/*/src/**/*.ts",
                        "../../packages/*/src/**/*.tsx",
                        "../../packages/*/test/**/*.ts",
                        "../../packages/*/test/**/*.tsx"
                    ]
                })
                .to_string(),
            )
            .unwrap();
            fs::write(
                dir.path().join("apps").join(app).join("nsh.json"),
                r#"{"name":"fixture","id":"dev.test"}"#,
            )
            .unwrap();
        }
        dir
    }

    #[test]
    fn extracts_imports_without_matching_comments_only() {
        let imports = import_specifiers(
            "import x from './a';\nexport * from '../b';\nconst y = import('./c');\nimport './d';\n",
        );
        assert!(imports.contains(&"./a".to_string()));
        assert!(imports.contains(&"../b".to_string()));
        assert!(imports.contains(&"./c".to_string()));
        assert!(imports.contains(&"./d".to_string()));
    }

    #[test]
    fn rejects_retired_aliases_node_and_react() {
        let dir = workspace();
        let file = dir.path().join("packages/ui/src/index.ts");
        for specifier in ["@hongguo/app", "node:fs", "react", "../../app/src/index"] {
            fs::write(&file, format!("import x from '{specifier}';\n")).unwrap();
            let error = check(dir.path()).unwrap_err().to_string();
            assert!(error.contains("forbidden dependency"), "{error}");
        }
    }

    #[test]
    fn enforces_package_direction() {
        let dir = workspace();
        fs::write(
            dir.path().join("packages/core-client/src/index.ts"),
            "import type { X } from '../../contracts/src/index';\n",
        )
        .unwrap();
        check(dir.path()).unwrap();
        fs::write(
            dir.path().join("packages/contracts/src/index.ts"),
            "import type { X } from '../../core-client/src/index';\n",
        )
        .unwrap();
        assert!(check(dir.path()).is_err());
    }

    #[test]
    fn enforces_target_ownership_roots() {
        let dir = workspace();
        for root in TARGET_ROOTS {
            fs::create_dir_all(dir.path().join("packages/app/src").join(root)).unwrap();
        }
        let shared = dir.path().join("packages/app/src/shared/index.ts");
        let desktop = dir.path().join("packages/app/src/desktop/index.ts");
        fs::write(&desktop, "import x from '../shared/index';\n").unwrap();
        fs::write(&shared, "export const x = 1;\n").unwrap();
        check(dir.path()).unwrap();
        fs::write(&shared, "import x from '../desktop/index';\n").unwrap();
        let error = check(dir.path()).unwrap_err().to_string();
        assert!(error.contains("forbidden target dependency"), "{error}");
    }

    #[test]
    fn mobile_composition_only_depends_on_shared_and_its_own_target() {
        let dir = workspace();
        for owner in TARGET_ROOTS {
            let path = dir.path().join("packages/app/src").join(owner);
            fs::create_dir_all(&path).unwrap();
            fs::write(path.join("index.ts"), "export const view = 1;\n").unwrap();
        }
        let mobile = dir.path().join("packages/app/src/mobile/index.ts");
        fs::write(&mobile, "import { view } from '../shared/index';\n").unwrap();
        check(dir.path()).unwrap();
        for foreign in ["desktop", "tv"] {
            fs::write(
                &mobile,
                format!("import {{ view }} from '../{foreign}/index';\n"),
            )
            .unwrap();
            assert!(
                check(dir.path())
                    .unwrap_err()
                    .to_string()
                    .contains("forbidden target dependency")
            );
        }
        fs::write(&mobile, "export const view = 1;\n").unwrap();
        fs::write(
            dir.path().join("packages/app/src/shared/index.ts"),
            "import { view } from '../mobile/index';\n",
        )
        .unwrap();
        assert!(
            check(dir.path())
                .unwrap_err()
                .to_string()
                .contains("forbidden target dependency")
        );
    }

    #[test]
    fn mobile_boundaries_cover_ui_composition_app_entries_and_unclassified_shared_sources() {
        let dir = workspace();
        for owner in ["mobile", "tv"] {
            fs::create_dir_all(dir.path().join("packages/ui/src").join(owner)).unwrap();
        }
        fs::create_dir_all(dir.path().join("packages/app/src/mobile")).unwrap();
        let mobile = dir.path().join("packages/app/src/mobile/index.ts");
        fs::write(&mobile, "import { Nav } from '../../../ui/src/mobile';\n").unwrap();
        check(dir.path()).unwrap();

        fs::write(&mobile, "import { Nav } from '../../../ui/src/tv';\n").unwrap();
        let error = check(dir.path()).unwrap_err().to_string();
        assert!(error.contains("mobile cannot import tv"), "{error}");
        fs::write(&mobile, "export const mobile = 1;\n").unwrap();

        let shared = dir.path().join("packages/ui/src/surface.ts");
        fs::write(&shared, "import { Nav } from './mobile';\n").unwrap();
        let error = check(dir.path()).unwrap_err().to_string();
        assert!(error.contains("shared cannot import mobile"), "{error}");
        fs::write(&shared, "export const surface = 1;\n").unwrap();

        fs::write(
            dir.path().join("packages/app/src/state.ts"),
            "import { App } from './mobile';\n",
        )
        .unwrap();
        let error = check(dir.path()).unwrap_err().to_string();
        assert!(error.contains("shared cannot import mobile"), "{error}");
        fs::remove_file(dir.path().join("packages/app/src/state.ts")).unwrap();

        fs::write(
            dir.path().join("apps/mobile/App.tsx"),
            "import { App } from '../../packages/app/src/desktop';\n",
        )
        .unwrap();
        let error = check(dir.path()).unwrap_err().to_string();
        assert!(error.contains("mobile cannot import desktop"), "{error}");
    }

    #[test]
    fn rejects_tsconfig_drift() {
        let dir = workspace();
        let path = dir.path().join("apps/desktop/tsconfig.json");
        let mut value: serde_json::Value =
            serde_json::from_str(&fs::read_to_string(&path).unwrap()).unwrap();
        value["compilerOptions"] = serde_json::json!({ "paths": {} });
        fs::write(&path, value.to_string()).unwrap();
        let error = check(dir.path()).unwrap_err().to_string();
        assert!(error.contains("paths/baseUrl"), "{error}");
    }

    fn write_source(base: &Path, path: &str, text: &str) {
        let file = base.join(path);
        fs::create_dir_all(file.parent().unwrap()).unwrap();
        fs::write(file, text).unwrap();
    }

    #[test]
    fn rejects_fake_shared_presenters_and_product_dispatch_controllers() {
        let cases = [
            (
                "target-flag:mobile",
                "export function Presenter(props: { mobile?: boolean }) { return props.mobile; }",
            ),
            (
                "target-flag:tv",
                "export function Presenter(props: { tv?: boolean }) { return props.tv; }",
            ),
            (
                "target-flag:desktop",
                "export function Presenter(props: { desktop?: boolean }) { return props.desktop; }",
            ),
            (
                "target-flag:mobilePage",
                "export function Presenter(props: { mobilePage?: boolean }) { return props.mobilePage; }",
            ),
            (
                "target-flag:isMobileLayout",
                "export type Props = { isMobileLayout?: boolean };",
            ),
            (
                "product-context:UiTarget",
                "export const controller = () => UiTarget();",
            ),
            (
                "product-comparison:mobile",
                "export const controller = (store: Store) => store.target === 'mobile';",
            ),
            (
                "product-comparison:desktop",
                "export const controller = (target: ProductTarget) => 'desktop' !== target;",
            ),
            (
                "product-case:tv",
                "export function controller(target: ProductTarget) { switch(target) { case 'tv': return 1; default: return 0; } }",
            ),
            (
                "product-map:ProductTarget",
                "export const views: Record<ProductTarget, unknown> = {};",
            ),
            (
                "product-key:mobile",
                "export const views = { 'mobile': () => null };",
            ),
            (
                "ui-dictionary:PhonePlayerUi",
                "export interface PhonePlayerUi { Glass: () => unknown; }",
            ),
            (
                "ui-dictionary:MobileChromeComponents",
                "export interface MobileChromeComponents { Sheet: () => unknown; }",
            ),
            (
                "ui-dictionary:Components",
                "export interface Components { Sheet(): unknown; }",
            ),
            (
                "ui-dictionary-use:ui.Button",
                "export const presenter = (props: Props) => props.ui.Button({});",
            ),
        ];
        for path in [
            "packages/app/src/shared/Presenter.tsx",
            "packages/ui/src/presenter.tsx",
            "packages/app/src/shared/player/controller.ts",
        ] {
            let dir = workspace();
            for (marker, source) in cases {
                write_source(dir.path(), path, source);
                let error = check(dir.path()).unwrap_err().to_string();
                assert!(error.contains(path) && error.contains(marker), "{error}");
                assert!(error.contains("migration ceiling 0"), "{error}");
            }
        }
    }

    #[test]
    fn legacy_dispatch_can_shrink_but_cannot_grow_or_pool_markers() {
        let path = "packages/app/src/pages/Legacy.tsx";
        let budget = [("product-comparison:tv", 2)];
        for count in [2, 1, 0] {
            let mut failures = Vec::new();
            check_dispatch_budget(
                path,
                &"target === 'tv';\n".repeat(count),
                &budget,
                &mut failures,
            );
            assert!(failures.is_empty(), "{failures:?}");
        }
        let mut failures = Vec::new();
        check_dispatch_budget(
            path,
            &"target === 'tv';\n".repeat(3),
            &budget,
            &mut failures,
        );
        assert_eq!(failures.len(), 1);
        assert!(failures[0].contains("Legacy.tsx:3:"), "{failures:?}");
        assert!(
            failures[0].contains("found 3, migration ceiling 2"),
            "{failures:?}"
        );
        assert!(failures[0].contains("src/mobile") && failures[0].contains("not AST"));
        for source in ["target === 'mobile';", "UiTarget();", "props.mobilePage;"] {
            let mut failures = Vec::new();
            check_dispatch_budget(path, source, &budget, &mut failures);
            assert!(
                !failures.is_empty(),
                "new marker must not spend a different marker's budget"
            );
        }
        let dir = workspace();
        write_source(
            dir.path(),
            "packages/ui/src/shared/back-button.tsx",
            "target === 'tv';",
        );
        let error = check(dir.path()).unwrap_err().to_string();
        assert!(
            error.contains("migration ceiling 0"),
            "a copied/renamed file gets no legacy budget: {error}"
        );
        write_source(
            dir.path(),
            "packages/app/src/pages/Player.tsx",
            "props.mobilePage;",
        );
        let error = check(dir.path()).unwrap_err().to_string();
        assert!(
            error.contains("Player.tsx:1:") && error.contains("target-flag:mobilePage"),
            "{error}"
        );
    }

    #[test]
    fn legacy_ui_dictionaries_cannot_add_slots_or_increase_existing_uses() {
        let path = "packages/app/src/pages/Legacy.tsx";
        let budget = [
            ("ui-dictionary:PhonePlayerUi", 1),
            ("ui-dictionary-slot:PhonePlayerUi.Glass", 1),
            ("ui-dictionary-use:ui.Glass", 1),
        ];
        let source = "interface PhonePlayerUi { Glass: (props: { radius?: number }) => JSX.Element; }\nui.Glass({});";
        let mut failures = Vec::new();
        check_dispatch_budget(path, source, &budget, &mut failures);
        assert!(
            failures.is_empty(),
            "nested props are not dictionary slots: {failures:?}"
        );
        for expanded in [
            source.replace("Glass:", "Sheet:"),
            source.replace(
                "Glass: (props: { radius?: number }) =>",
                "Sheet(props: { radius?: number }):",
            ),
        ] {
            let mut failures = Vec::new();
            check_dispatch_budget(path, &expanded, &budget, &mut failures);
            assert!(
                failures
                    .iter()
                    .any(|failure| failure.contains("ui-dictionary-slot:PhonePlayerUi.Sheet")),
                "{failures:?}"
            );
        }
        let mut failures = Vec::new();
        check_dispatch_budget(
            path,
            &format!("{source}\nui.Glass({{}});"),
            &budget,
            &mut failures,
        );
        assert!(
            failures.iter().any(|failure| failure
                .contains("ui-dictionary-use:ui.Glass: found 2, migration ceiling 1")),
            "{failures:?}"
        );
        let mut failures = Vec::new();
        check_dispatch_budget(
            path,
            "export const render = (session: Session) => null;",
            &[],
            &mut failures,
        );
        assert!(failures.is_empty());
    }

    #[test]
    fn permits_target_owned_ui_and_excludes_tests_dev_only_from_source_ratchet() {
        let dir = workspace();
        let source = "export function Player(props: { mobilePage?: boolean }) { const tv = UiTarget()() === 'tv'; return props.mobilePage || tv; }\ninterface PhonePlayerUi { Glass: () => JSX.Element; }";
        for package in ["app", "ui"] {
            for owner in [
                "desktop",
                "tv",
                "mobile",
                "dev",
                "shared/dev",
                "test",
                "tests",
                "__tests__",
            ] {
                write_source(
                    dir.path(),
                    &format!("packages/{package}/src/{owner}/Player.tsx"),
                    source,
                );
            }
            for fixture in [
                "src/Player.test.tsx",
                "src/Player.spec.ts",
                "test/shared.tsx",
            ] {
                write_source(dir.path(), &format!("packages/{package}/{fixture}"), source);
            }
        }
        check(dir.path()).unwrap();
        write_source(
            dir.path(),
            "packages/app/src/dev/Player.tsx",
            "import { Player } from '../mobile/Player';",
        );
        let error = check(dir.path()).unwrap_err().to_string();
        assert!(
            error.contains("shared cannot import mobile"),
            "dev/tests keep existing import rules: {error}"
        );
    }

    #[test]
    fn permits_capabilities_reactive_controllers_and_bootstrap_target_forwarding() {
        let dir = workspace();
        write_source(
            dir.path(),
            "packages/app/src/shared/player/session.ts",
            r#"
import { signal, effect, cleanup, lifecycle, resource, untracked, platform } from 'nsh';
type Seek = { seek(seconds: number): void };
export function createSession(capabilities: { backgroundPlayback: boolean; seek?: Seek; phoneAllowed: boolean }) {
  const paused = signal(false);
  const phone = signal('');
  effect(() => { if (capabilities.backgroundPlayback && lifecycle() === 'active') paused.set(false); });
  cleanup(() => paused.set(true));
  if (platform.desktop || platform.mobile) capabilities.seek?.seek(0);
  const method = () => phone() ? 'phone' : 'qr';
  return { paused, canSend: () => capabilities.phoneAllowed && method() === 'phone' };
}
"#,
        );
        write_source(
            dir.path(),
            "packages/app/src/shared/Bootstrap.tsx",
            r#"
import { type ProductTarget, UiTarget } from '../../../ui/src/index';
export function Bootstrap(props: { target: ProductTarget; render: () => JSX.Element }) {
  const target: ProductTarget = props.target;
  return <UiTarget.Provider value={() => target}>{props.render()}</UiTarget.Provider>;
}
"#,
        );
        write_source(
            dir.path(),
            "packages/ui/src/capability.ts",
            "export const metrics = () => platform.desktop ? 32 : 48;",
        );
        check(dir.path()).unwrap();
    }

    #[test]
    fn neutral_shared_sessions_models_and_controllers_reject_ui_ownership_not_nsh() {
        let dir = workspace();
        for path in [
            "packages/app/src/shared/player/session.ts",
            "packages/app/src/shared/player/media-model.ts",
            "packages/app/src/shared/player/playback-controller.tsx",
            "packages/ui/src/shared/player/PlayerController.ts",
        ] {
            for source in [
                "import type { ViewRef as Ref } from 'nsh';",
                "import type { VideoRef } from 'nsh';",
                "import { PanResponder, keymap, windowSize } from 'nsh';",
                "import { Button } from 'nsh-ui';",
                "import { UiText } from '../../../../ui/src/index';",
                "import { window } from 'nsh/desktop';",
                "import { openCore } from 'hongguo-mobile/native';",
                "surface.focus();",
                "surface.scrollTo({ y: 20 });",
                "surface.measure?.();",
            ] {
                write_source(dir.path(), path, source);
                let error = check(dir.path()).unwrap_err().to_string();
                assert!(
                    error.contains("neutral shared session/controller/model"),
                    "{path}: {error}"
                );
            }
            fs::remove_file(dir.path().join(path)).unwrap();
        }
    }

    #[test]
    fn shared_page_models_cannot_hide_interaction_state_or_focus_commands() {
        let dir = workspace();
        for page in ["history", "following", "reservations", "notifications"] {
            let path = format!("packages/app/src/pages/{page}/model.ts");
            for source in [
                "const managing = signal(false);",
                "const selected = signal(new Set<string>());",
                "export interface State { confirmation: () => string | undefined; }",
                "const dialogJob = signal(undefined);",
                "function settle(survivorId: string) {}",
                "export type Options = { onMutationSettled: () => void };",
                "store.noteFocusIntent();",
                "props.store.restoreFocus();",
                "import type { ViewRef } from 'nsh';",
            ] {
                write_source(dir.path(), &path, source);
                let error = check(dir.path()).unwrap_err().to_string();
                assert!(error.contains("neutral shared"), "{path}: {error}");
            }
            write_source(
                dir.path(),
                &path,
                "import { signal } from 'nsh'; const pending = signal(false); export const providerView = (selected: string) => ({ provider: selected, pending: pending() });",
            );
            check(dir.path()).unwrap();
            fs::remove_file(dir.path().join(path)).unwrap();
        }
        let path = "packages/app/src/pages/discover/model.ts";
        write_source(
            dir.path(),
            path,
            "const reset = () => { category.clear(); store.focusPrimary(); };",
        );
        assert!(
            check(dir.path())
                .unwrap_err()
                .to_string()
                .contains("presentation intent/focus")
        );
        write_source(dir.path(), path, "const reset = () => category.clear();");
        check(dir.path()).unwrap();
        for path in [
            "packages/app/src/calendar.ts",
            "packages/app/src/pages/actor/state.ts",
        ] {
            for source in [
                "const selected = signal(undefined);",
                "export type State = { selected: Signal<string> };",
            ] {
                write_source(dir.path(), path, source);
                assert!(
                    check(dir.path())
                        .unwrap_err()
                        .to_string()
                        .contains("presentation selection")
                );
            }
            write_source(
                dir.path(),
                path,
                "const query = signal({ date: '', provider: '' });",
            );
            check(dir.path()).unwrap();
            fs::remove_file(dir.path().join(path)).unwrap();
        }
    }

    #[test]
    fn dispatch_heuristics_ignore_comments_copy_paths_and_template_raw_text() {
        let copy = r#"
// props.mobilePage; UiTarget()() === 'tv';
/* interface PhonePlayerUi { Glass: () => JSX.Element } */
const label = "mobile tv desktop props.mobilePage UiTarget() === 'tv'";
const path = './mobile/PhonePlayerUi';
const raw = `mobile tv desktop ui.Button props.mobilePage`;
"#;
        assert!(product_dispatch(copy).is_empty());
        let dispatch = product_dispatch(
            r#"const style = `tv-focus ${props.mobilePage ? (target === 'tv' ? 'one' : 'two') : 'none'}`;"#,
        );
        assert_eq!(dispatch["target-flag:mobilePage"].len(), 1);
        assert_eq!(dispatch["product-comparison:tv"].len(), 1);
        assert_eq!(dispatch.len(), 2, "{dispatch:?}");
    }

    #[test]
    fn production_shared_ui_has_no_legacy_dispatch_allowances() {
        assert!(
            LEGACY_UI_DISPATCH.is_empty(),
            "target ownership is governed: do not grandfather shared product dispatch"
        );
    }

    #[test]
    fn repository_boundaries_and_dispatch_migration_baseline_pass() {
        check(crate::process::root()).unwrap();
    }

    #[test]
    fn collection_views_own_scroll_card_and_focus_policy() {
        let base = crate::process::root();
        let app = base.join("packages/app/src");
        let mut source = BTreeMap::new();
        for target in ["desktop", "tv"] {
            for name in ["PosterCollection", "PosterPage", "collection-state"] {
                let relative = format!("{target}/{name}.tsx");
                source.insert(
                    relative.clone(),
                    fs::read_to_string(app.join(&relative)).unwrap(),
                );
            }
        }
        let product_identity =
            Regex::new(r"\bProductTarget\b|\bprops\.target\b|\btarget=").unwrap();
        for (path, text) in &source {
            assert!(
                !product_identity.is_match(text),
                "{path} must not route product identity"
            );
            assert!(
                !text.contains("pages/collection/state")
                    && !text.contains("pages/collection/model"),
                "{path} must not recover through a shared product interaction owner"
            );
        }
        for target in ["desktop", "tv"] {
            let collection = &source[&format!("{target}/PosterCollection.tsx")];
            assert!(collection.contains("<CollectionViewport collection="));
            assert!(collection.contains("createCollectionState("));
            let state = &source[&format!("{target}/collection-state.tsx")];
            assert!(state.contains("createListReader<Drama>"));
            assert!(
                state.contains("state.focus(identity())"),
                "{target} card recovery must qualify overlapping provider identities"
            );
            let page = &source[&format!("{target}/PosterPage.tsx")];
            assert!(page.contains("<PosterCollection"));
        }
        let desktop = &source["desktop/PosterCollection.tsx"];
        assert!(desktop.contains("viewport='parent'") || desktop.contains(r#"viewport="parent""#));
        assert!(source["desktop/PosterPage.tsx"].contains("resetKey={props.collection}"));
        let tv = &source["tv/PosterCollection.tsx"];
        assert!(tv.contains("viewport={page() ? 'parent' : 'own'}"));
        assert!(tv.contains("onScroll={page() ? undefined : state.capture}"));
        assert!(tv.contains("measureLaneTarget"));
        assert!(tv.contains("onCardFocus={onCardFocus}"));
        let reader = fs::read_to_string(base.join("packages/ui/src/list-reader.ts")).unwrap();
        for forbidden in [
            "Drama",
            "CoreError",
            "ProductTarget",
            "UiTarget",
            "providerId",
        ] {
            assert!(
                !reader.contains(forbidden),
                "generic list reader must not own {forbidden}"
            );
        }
        for retired in ["model.ts", "state.tsx", "lane-target.ts"] {
            assert!(!app.join("pages/collection").join(retired).exists());
        }
    }

    #[test]
    fn neutral_ui_root_cannot_export_target_owners_or_implicit_target_apis() {
        let base = crate::process::root();
        let ui = base.join("packages/ui/src");
        let (neutral, _) = source_graph(&ui.join("index.tsx"));
        for target in ["desktop", "tv", "mobile"] {
            assert!(
                neutral
                    .iter()
                    .all(|path| !path.starts_with(ui.join(target))),
                "neutral root must not import or export {target} interaction owners"
            );
        }
        let wildcard_root_exports =
            Regex::new(r#"export\s+\*\s+from\s+['"]\.\./index['"]"#).unwrap();
        for target in ["desktop", "tv"] {
            let entry = fs::read_to_string(ui.join(target).join("index.ts")).unwrap();
            assert!(
                !wildcard_root_exports.is_match(&entry),
                "{target} must expose an explicit neutral allowlist, not inherit future root exports"
            );
        }
    }

    #[test]
    fn production_app_entries_reach_every_target_wrapper_and_stay_isolated() {
        let base = crate::process::root().to_path_buf();
        let app_source = base.join("packages/app/src");
        let (desktop, desktop_external) = source_graph(&base.join("apps/desktop/App.tsx"));
        let (tv, tv_external) = source_graph(&base.join("apps/tv/App.tsx"));
        let (mobile, mobile_external) = source_graph(&base.join("apps/mobile/App.tsx"));
        let (fixture, _) = source_graph(&base.join("apps/tv/HttpFixture.tsx"));

        let products = [(&desktop, "desktop"), (&tv, "tv"), (&mobile, "mobile")];
        for (graph, target) in products {
            assert!(
                graph.contains(&app_source.join("shared/player/session.ts")),
                "{target} must consume the one playback session"
            );
            assert!(
                graph.contains(&app_source.join(target).join("Player.tsx")),
                "{target} must own its player view and input"
            );
            assert!(
                !graph.contains(&app_source.join("pages/Player.tsx")),
                "{target} must not reach the retired multi-target player presenter"
            );
        }
        for (graph, target) in products {
            for (_, other) in products {
                if target == other {
                    continue;
                }
                let forbidden = app_source.join(other);
                let found = graph
                    .iter()
                    .filter(|path| path.starts_with(&forbidden))
                    .collect::<Vec<_>>();
                assert!(
                    found.is_empty(),
                    "{target} must not reach {other} composition: {found:?}"
                );
            }
        }
        for package in ["contracts", "core-client", "ui", "app"] {
            let tests = base.join("packages").join(package).join("test");
            for (graph, label) in products {
                assert!(
                    graph.iter().all(|path| !path.starts_with(&tests)),
                    "{label} must not reach {package} tests"
                );
            }
        }
        assert!(!desktop_external.contains("hongguo-tv/native"));
        assert!(!desktop_external.contains("nsh/mobile"));
        assert!(!tv_external.contains("hongguo-desktop/native"));
        assert!(!tv_external.contains("nsh/desktop"));
        assert!(mobile_external.contains("hongguo-mobile/native"));
        assert!(!mobile_external.contains("hongguo-desktop/native"));
        assert!(!mobile_external.contains("hongguo-tv/native"));
        assert!(!mobile_external.contains("nsh/desktop"));
        for required in [
            "App",
            "Pages",
            "shell",
            "Browse",
            "Home",
            "Discover",
            "Search",
            "Detail",
            "Actor",
            "Player",
            "Settings",
            "Library",
            "Mine",
            "Rankings",
            "Calendar",
            "AccountLogin",
        ] {
            let path = app_source.join("mobile").join(format!("{required}.tsx"));
            assert!(
                mobile.contains(&path),
                "Mobile must reach {}",
                path.display()
            );
        }

        for (graph, target) in [(&desktop, "desktop"), (&tv, "tv")] {
            for required in [
                base.join("apps").join(target).join("updates.ts"),
                app_source.join(target).join("navigation.ts"),
                app_source.join("pages/account/page-state.ts"),
                app_source.join(target).join("settings/Account.tsx"),
                app_source.join("account-state.ts"),
                app_source.join("settings.ts"),
            ] {
                assert!(
                    graph.contains(&required),
                    "{target} must reach {}",
                    required.display()
                );
            }
            for wrapper in [
                "Detail",
                "Actor",
                "Player",
                "Settings",
                "account/LoginDialog",
                "settings/Account",
                "settings/appearance",
                "settings/playback",
                "settings/updates",
                "settings/diagnostics",
            ] {
                let path = app_source.join(target).join(format!("{wrapper}.tsx"));
                assert!(
                    graph.contains(&path),
                    "{target} must reach its {wrapper} wrapper: {}",
                    path.display()
                );
            }
            for retired in [
                "pages/Account.tsx",
                "pages/SettingsPage.tsx",
                "pages/Actor.tsx",
                "pages/PosterPage.tsx",
                "pages/Detail.tsx",
                "PosterCollection.tsx",
                "shell/PageScroll.tsx",
                "pages/account/login-dialog.tsx",
                "pages/settings/appearance.tsx",
                "pages/settings/playback.tsx",
                "pages/settings/updates.tsx",
                "pages/settings/diagnostics.tsx",
            ] {
                assert!(
                    !graph.contains(&app_source.join(retired)),
                    "{target} must not reach retired {retired}"
                );
            }
        }

        assert!(
            fixture.contains(&base.join("apps/tv/focus.ts")),
            "TV HTTP fixture keeps its focus adapter"
        );
        assert!(
            fixture
                .iter()
                .all(|path| !path.starts_with(app_source.join("desktop"))),
            "TV HTTP fixture must not reach desktop composition"
        );

        let (public_api, _) = source_graph(&app_source.join("index.tsx"));
        assert!(
            public_api.iter().all(|path| {
                !path.starts_with(app_source.join("desktop"))
                    && !path.starts_with(app_source.join("tv"))
            }),
            "the root app API must not reach product pages"
        );
    }
}
