#![cfg(test)]

use std::collections::BTreeSet;
use std::fs;

use anyhow::Result;
use regex::Regex;
use serde_json::Value;

use crate::process::root;

const PRODUCT_COLORS: [&str; 18] = [
    "brand",
    "brand-foreground",
    "discovery-art",
    "surface-subtle",
    "surface-strong",
    "surface-hover",
    "surface-active",
    "surface-selected",
    "navigation-selected",
    "choice-selected",
    "divider-subtle",
    "cinema",
    "cinema-foreground",
    "cinema-muted",
    "cinema-control",
    "cinema-active",
    "cinema-focus",
    "cinema-transparent",
];
const TEXT_ROLES: [&str; 9] = [
    "text-display",
    "text-page",
    "text-section",
    "text-title",
    "text-content-title",
    "text-body",
    "text-meta",
    "text-caption",
    "text-numeric",
];
const MEASURED_CONTROL_TOKENS: [&str; 12] = [
    "control-height-xs",
    "control-height-sm",
    "control-height-md",
    "control-height-lg",
    "control-height-touch-xs",
    "control-height-touch-sm",
    "control-height-touch-md",
    "control-height-touch-lg",
    "icon-size-xs",
    "icon-size-sm",
    "icon-size-md",
    "icon-size-lg",
];

fn read_theme(name: &str) -> Value {
    let path = root().join("packages/ui").join(name);
    let text =
        fs::read_to_string(&path).unwrap_or_else(|error| panic!("{}: {error}", path.display()));
    let parsed: Value = serde_json::from_str(&text).expect("theme JSON");
    parsed["cssVars"].clone()
}

fn keys(value: &Value) -> BTreeSet<String> {
    value
        .as_object()
        .expect("JSON object")
        .keys()
        .cloned()
        .collect()
}

fn string_set(values: &[&str]) -> BTreeSet<String> {
    values.iter().map(|value| value.to_string()).collect()
}

fn text(value: &Value) -> &str {
    value.as_str().expect("JSON string")
}

#[test]
fn themes_keep_product_roles_and_only_official_control_sizes() {
    let desktop = read_theme("theme.json");
    let tv = read_theme("theme.tv.json");
    let mut theme_keys = vec!["spacing".to_string(), "text-control".to_string()];
    theme_keys.extend(
        MEASURED_CONTROL_TOKENS
            .iter()
            .map(|value| value.to_string()),
    );
    theme_keys.extend(TEXT_ROLES.iter().map(|value| value.to_string()));
    let theme_keys: BTreeSet<String> = theme_keys.into_iter().collect();
    for (target, theme) in [("desktop", &desktop), ("tv", &tv)] {
        assert_eq!(keys(&theme["theme"]), theme_keys, "{target}:theme");
        for appearance in ["light", "dark"] {
            assert_eq!(
                keys(&theme[appearance]),
                string_set(&PRODUCT_COLORS),
                "{target}:{appearance}"
            );
        }
    }
    for key in [
        "background",
        "foreground",
        "primary",
        "input",
        "border",
        "button-default",
        "button-padding-x-md",
        "input-height-md",
        "radius-lg",
        "text-lg",
        "space-md",
    ] {
        assert!(!desktop["theme"].get(key).is_some(), "does not copy {key}");
        assert!(!desktop["light"].get(key).is_some(), "does not copy {key}");
    }
}

#[test]
fn desktop_and_tv_keep_documented_content_and_control_sizes() {
    let desktop = read_theme("theme.json");
    let tv = read_theme("theme.tv.json");
    assert_eq!(text(&desktop["theme"]["spacing"]), "4px");
    assert_eq!(text(&desktop["theme"]["text-control"]), "14px");
    assert_eq!(
        MEASURED_CONTROL_TOKENS
            .iter()
            .map(|name| text(&desktop["theme"][*name]))
            .collect::<Vec<_>>(),
        vec![
            "24px", "28px", "32px", "36px", "32px", "36px", "40px", "48px", "12px", "14px", "16px",
            "16px",
        ]
    );
    assert_eq!(
        TEXT_ROLES
            .iter()
            .map(|name| text(&desktop["theme"][*name]))
            .collect::<Vec<_>>(),
        vec![
            "32px", "24px", "20px", "18px", "18px", "16px", "14px", "12px", "14px"
        ]
    );

    assert_eq!(text(&tv["theme"]["spacing"]), "4px");
    assert_eq!(text(&tv["theme"]["text-control"]), "14px");
    assert_eq!(
        MEASURED_CONTROL_TOKENS
            .iter()
            .map(|name| text(&tv["theme"][*name]))
            .collect::<Vec<_>>(),
        vec![
            "24px", "32px", "36px", "40px", "32px", "32px", "36px", "40px", "12px", "16px", "18px",
            "20px",
        ]
    );
    assert_eq!(
        TEXT_ROLES
            .iter()
            .map(|name| text(&tv["theme"][*name]))
            .collect::<Vec<_>>(),
        vec![
            "28px", "22px", "18px", "18px", "14px", "14px", "12px", "12px", "12px"
        ]
    );
    for name in [
        "button-height-lg",
        "button-padding-x-lg",
        "input-height-lg",
        "radius-lg",
    ] {
        assert!(tv["theme"].get(name).is_none(), "TV theme derives {name}");
    }
}

#[test]
fn content_surfaces_share_one_ordered_scale_and_stay_tied_to_official_foreground() {
    let desktop = read_theme("theme.json");
    let tv = read_theme("theme.tv.json");
    let percent = Regex::new(r"var\(--foreground\) (\d+)%").expect("percent regex");
    let read_percent = |value: &str| -> u32 {
        percent
            .captures(value)
            .and_then(|capture| capture.get(1))
            .and_then(|value| value.as_str().parse().ok())
            .expect("surface percent")
    };
    for (target, theme) in [("desktop", &desktop), ("tv", &tv)] {
        for appearance in ["light", "dark"] {
            let colors = &theme[appearance];
            for name in [
                "surface-subtle",
                "surface-strong",
                "surface-hover",
                "surface-active",
                "surface-selected",
                "navigation-selected",
                "choice-selected",
            ] {
                let value = text(&colors[name]);
                assert!(
                    value.ends_with("var(--background))"),
                    "{target}:{appearance}:{name}"
                );
                assert!(
                    !value.contains("transparent"),
                    "{target}:{appearance}:{name}"
                );
            }
            assert!(
                read_percent(text(&colors["surface-subtle"]))
                    < read_percent(text(&colors["surface-strong"]))
                    && read_percent(text(&colors["surface-strong"]))
                        < read_percent(text(&colors["surface-hover"]))
                    && read_percent(text(&colors["surface-hover"]))
                        < read_percent(text(&colors["surface-active"])),
                "{target}:{appearance} surface fill order"
            );
            assert_eq!(
                text(&colors["surface-active"]),
                text(&colors["surface-selected"]),
                "{target}:{appearance}"
            );
            assert_eq!(
                text(&colors["divider-subtle"]),
                "color-mix(in oklab, var(--foreground) 8%, transparent)"
            );
        }
        let surface = |percent: u32| {
            format!("color-mix(in oklab, var(--foreground) {percent}%, var(--background))")
        };
        assert_eq!(text(&theme["light"]["surface-subtle"]), surface(2));
        assert_eq!(text(&theme["light"]["surface-strong"]), surface(4));
        assert_eq!(text(&theme["light"]["surface-hover"]), surface(7));
        assert_eq!(text(&theme["light"]["surface-active"]), surface(10));
        assert_eq!(text(&theme["light"]["navigation-selected"]), surface(6));
        assert_eq!(text(&theme["light"]["choice-selected"]), surface(8));
        assert_eq!(text(&theme["dark"]["surface-subtle"]), surface(7));
        assert_eq!(text(&theme["dark"]["surface-strong"]), surface(15));
        assert_eq!(text(&theme["dark"]["surface-hover"]), surface(21));
        assert_eq!(text(&theme["dark"]["surface-active"]), surface(27));
        assert_eq!(text(&theme["dark"]["navigation-selected"]), surface(15));
        assert_eq!(text(&theme["dark"]["choice-selected"]), surface(21));
    }
    assert_eq!(desktop["light"], tv["light"]);
    assert_eq!(desktop["dark"], tv["dark"]);
}

#[test]
fn official_theme_copying_and_the_design_token_generator_are_retired() {
    let ui_root = root().join("packages/ui");
    let sources = fs::read_to_string(ui_root.join("src/foundation.ts")).expect("foundation.ts");
    let typography = fs::read_to_string(ui_root.join("src/typography.ts")).expect("typography.ts");
    let design = fs::read_to_string(root().join("DESIGN.md")).expect("DESIGN.md");
    let ui_files: Vec<String> = fs::read_dir(ui_root.join("src"))
        .expect("ui src")
        .filter_map(Result::ok)
        .filter_map(|entry| entry.file_name().into_string().ok())
        .collect();
    assert!(!ui_files.iter().any(|name| name == "tokens.generated.ts"));
    assert!(!typography.contains("tokens.generated"));
    assert!(typography.contains("const typeTokens = {"));
    for name in [
        "button-padding-x-",
        "button-radius",
        "font-weight-semibold",
        "space-",
    ] {
        assert!(
            !sources.contains(name),
            "foundation derives {name} from the official seed"
        );
    }
    assert!(
        !root().join("package.json").exists(),
        "the product workspace must not keep a root Node manifest"
    );
    assert!(!design.contains("```yaml\nofficial:"));
    assert!(!design.contains("pnpm design:codegen"));
}

#[test]
fn product_surfaces_use_named_roles_instead_of_ad_hoc_opacity() {
    let bg_muted = Regex::new(r"bg-muted/\d+").expect("bg-muted");
    let active_border = Regex::new(r"active:bg-border").expect("active border");
    let active_selected = Regex::new(r"active:bg-surface-selected\b").expect("active selected");
    let hover_muted = Regex::new(r"(?:hover|focus-within):bg-muted\b").expect("hover muted");
    let retired =
        Regex::new(r"settings-surface|settings-divider|skeleton-surface").expect("retired");
    let bg_accent = Regex::new(r"bg-accent").expect("bg-accent");
    let selection_accent = Regex::new(r"selection:bg-accent").expect("selection");
    let mut offenders = Vec::new();
    for relative in ["packages/app/src", "packages/ui/src"] {
        let directory = root().join(relative);
        for entry in walkdir::WalkDir::new(&directory)
            .into_iter()
            .filter_map(Result::ok)
        {
            if !entry.file_type().is_file() {
                continue;
            }
            let path = entry.path();
            if path.extension().and_then(|value| value.to_str()) != Some("tsx") {
                continue;
            }
            let text = fs::read_to_string(path).expect("tsx source");
            for (index, line) in text.lines().enumerate() {
                let has_bg_accent = bg_accent
                    .find_iter(line)
                    .any(|found| !line[found.end()..].starts_with('-'));
                let surface = bg_muted.is_match(line)
                    || active_border.is_match(line)
                    || active_selected.is_match(line)
                    || hover_muted.is_match(line)
                    || retired.is_match(line)
                    || (has_bg_accent && !selection_accent.is_match(line));
                if surface {
                    let relative = path.strip_prefix(&directory).unwrap_or(path);
                    offenders.push(format!(
                        "{}:{}: {}",
                        relative.display(),
                        index + 1,
                        line.trim()
                    ));
                }
            }
        }
    }
    assert!(offenders.is_empty(), "{offenders:#?}");
}
