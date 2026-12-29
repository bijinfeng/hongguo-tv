#![cfg(test)]

use std::collections::BTreeSet;
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};

use flate2::read::ZlibDecoder;
use regex::Regex;
use serde_json::{Value, json};

use crate::process::root;

fn walk_sources(directory: &Path, extensions: &[&str]) -> Vec<PathBuf> {
    if !directory.exists() {
        return Vec::new();
    }
    let mut files = Vec::new();
    for entry in walkdir::WalkDir::new(directory)
        .into_iter()
        .filter_entry(|entry| entry.file_name() != ".nsh")
        .filter_map(Result::ok)
    {
        if !entry.file_type().is_file() {
            continue;
        }
        let path = entry.into_path();
        let extension = path
            .extension()
            .and_then(|value| value.to_str())
            .unwrap_or("");
        if extensions.contains(&extension) {
            files.push(path);
        }
    }
    files.sort();
    files
}

fn read_json(path: &Path) -> Value {
    let text =
        fs::read_to_string(path).unwrap_or_else(|error| panic!("{}: {error}", path.display()));
    serde_json::from_str(&text).unwrap_or_else(|error| panic!("{}: {error}", path.display()))
}

struct Rgba {
    width: u32,
    height: u32,
    pixels: Vec<u8>,
}

/// Decode a non-interlaced 8-bit RGBA PNG far enough to read single pixels.
fn decode_rgba(png: &[u8]) -> Rgba {
    assert_eq!(&png[..8], b"\x89PNG\r\n\x1a\n");
    let width = u32::from_be_bytes(png[16..20].try_into().unwrap());
    let height = u32::from_be_bytes(png[20..24].try_into().unwrap());
    assert_eq!(png[24], 8, "brand PNG must be 8-bit");
    assert_eq!(png[25], 6, "brand PNG must carry an alpha channel");
    assert_eq!(png[28], 0, "brand PNG must not be interlaced");
    let mut chunks = Vec::new();
    let mut offset = 8;
    while offset < png.len() {
        let length = u32::from_be_bytes(png[offset..offset + 4].try_into().unwrap()) as usize;
        if &png[offset + 4..offset + 8] == b"IDAT" {
            chunks.extend_from_slice(&png[offset + 8..offset + 8 + length]);
        }
        offset += 12 + length;
    }
    let mut raw = Vec::new();
    ZlibDecoder::new(chunks.as_slice())
        .read_to_end(&mut raw)
        .expect("PNG IDAT inflate");
    let stride = width as usize * 4;
    let mut pixels = vec![0_u8; stride * height as usize];
    for y in 0..height as usize {
        let filter = raw[y * (stride + 1)];
        let line = &raw[y * (stride + 1) + 1..(y + 1) * (stride + 1)];
        for x in 0..stride {
            let left = if x >= 4 {
                pixels[y * stride + x - 4] as i32
            } else {
                0
            };
            let above = if y > 0 {
                pixels[(y - 1) * stride + x] as i32
            } else {
                0
            };
            let upper_left = if x >= 4 && y > 0 {
                pixels[(y - 1) * stride + x - 4] as i32
            } else {
                0
            };
            let paeth = || {
                let p = left + above - upper_left;
                let (pa, pb, pc) = ((p - left).abs(), (p - above).abs(), (p - upper_left).abs());
                if pa <= pb && pa <= pc {
                    left
                } else if pb <= pc {
                    above
                } else {
                    upper_left
                }
            };
            let predictor = match filter {
                0 => 0,
                1 => left,
                2 => above,
                3 => (left + above) >> 1,
                4 => paeth(),
                other => panic!("unsupported PNG filter {other}"),
            };
            pixels[y * stride + x] = ((line[x] as i32 + predictor) & 0xff) as u8;
        }
    }
    Rgba {
        width,
        height,
        pixels,
    }
}

impl Rgba {
    fn pixel(&self, x: u32, y: u32) -> [u8; 4] {
        let start = (y as usize * self.width as usize + x as usize) * 4;
        self.pixels[start..start + 4].try_into().unwrap()
    }
}

#[test]
fn all_app_manifests_use_the_approved_name_and_the_same_square_brand_png() {
    let mut source: Option<PathBuf> = None;
    for target in ["harness", "desktop", "tv", "mobile"] {
        let app = root().join("apps").join(target);
        let metadata = read_json(&app.join("nsh.json"));
        assert_eq!(metadata["name"], "红果");
        assert_eq!(metadata["id"], format!("dev.hongguo.{target}"));
        let icon = fs::canonicalize(app.join(metadata["icon"].as_str().expect("icon path")))
            .expect("brand icon path");
        if let Some(source) = &source {
            assert_eq!(&icon, source);
        } else {
            source = Some(icon.clone());
        }
        let png = fs::read(&icon).unwrap();
        assert_eq!(&png[..8], b"\x89PNG\r\n\x1a\n");
        let width = u32::from_be_bytes(png[16..20].try_into().unwrap());
        let height = u32::from_be_bytes(png[20..24].try_into().unwrap());
        assert_eq!(width, height);
        assert!(
            width >= 512,
            "Keep the approved high-resolution brand source"
        );
        assert_eq!(png, fs::read(app.join("assets/hongguo-logo.png")).unwrap());
    }
}

#[test]
fn mobile_debug_host_is_isolated_without_rewriting_release_identity() {
    let app = root().join("apps/mobile");
    let metadata = read_json(&app.join("nsh.json"));
    assert_eq!(metadata["id"], "dev.hongguo.mobile");
    let host = fs::read_to_string(app.join("android/app/build.gradle")).unwrap();
    assert!(host.contains("applicationId appMetadata.id"));
    assert!(host.contains("applicationIdSuffix '.debug'"));
    assert!(host.contains("appMetadata.name + '（开发）'"));
}

#[test]
fn brand_png_is_transparent_outside_its_rounded_tile() {
    let png = fs::read(root().join("packages/ui/assets/brand/app-icon.png")).unwrap();
    let icon = decode_rgba(&png);
    for (x, y) in [
        (0, 0),
        (icon.width - 1, 0),
        (0, icon.height - 1),
        (icon.width - 1, icon.height - 1),
    ] {
        assert_eq!(icon.pixel(x, y)[3], 0, "corner {x},{y} must be transparent");
    }
    let inset = (icon.width as f64 * 0.04).round() as u32;
    assert_eq!(icon.pixel(inset, inset)[3], 0, "rounded corner keeps clear");
    assert_eq!(icon.pixel(icon.width / 2, icon.height / 2)[3], 255);
    assert_eq!(
        icon.pixel(icon.width / 2, 0)[3],
        255,
        "tile edge keeps its cover colour"
    );
}

#[test]
fn custom_tv_host_copies_the_configured_brand_source_and_replaces_stale_generated_art() {
    let directory = tempfile::tempdir().unwrap();
    let app = directory.path().join("app");
    let generated = directory.path().join("generated");
    let png = fs::read(root().join("packages/ui/assets/brand/app-icon.png")).unwrap();
    fs::create_dir_all(app.join("brand")).unwrap();
    fs::write(app.join("brand/selected.png"), &png).unwrap();
    let metadata = json!({ "icon": "brand/selected.png" });
    crate::tv::prepare_tv_branding(&metadata, &app, &generated).unwrap();
    let output = generated.join("res/drawable-nodpi/app_icon.png");
    assert_eq!(fs::read(&output).unwrap(), png);
    fs::write(&output, b"stale placeholder").unwrap();
    crate::tv::prepare_tv_branding(&metadata, &app, &generated).unwrap();
    assert_eq!(fs::read(&output).unwrap(), png);
    assert!(crate::tv::prepare_tv_branding(&json!({}), &app, &generated).is_err());
    assert!(
        crate::tv::prepare_tv_branding(&json!({ "icon": "missing.png" }), &app, &generated)
            .is_err()
    );
}

#[test]
fn ui_implementation_imports_owners_without_cycling_through_its_public_entry() {
    let src = root().join("packages/ui/src");
    let public_entry = Regex::new(r#"from\s+['"](?:\./index|@hongguo/ui)['"]"#).unwrap();
    let foreign = Regex::new(
        r#"from\s+['"](?:@hongguo/(?:app|core-client|contracts)|node:|react(?:/|['"]))"#,
    )
    .unwrap();
    for path in walk_sources(&src, &["ts", "tsx"]) {
        if path.file_name().and_then(|value| value.to_str()) == Some("index.tsx") {
            continue;
        }
        let text = fs::read_to_string(&path).unwrap();
        let name = path.file_name().unwrap().to_string_lossy();
        assert!(!public_entry.is_match(&text), "{name}");
        assert!(!foreign.is_match(&text), "{name}");
    }
}

#[test]
fn apps_draw_the_same_lucide_set_through_nsh_icon_lucide() {
    for app in ["desktop", "tv", "mobile", "harness"] {
        let directory = root().join("apps").join(app);
        let manifest = read_json(&directory.join("nsh.json"));
        let lock = read_json(&directory.join("nsh.lock"));
        for name in ["nsh-icon", "nsh-icon-lucide"] {
            assert_eq!(manifest["dependencies"][name], "=0.2.6", "{app}: {name}");
            let entry = lock["packages"]
                .as_array()
                .unwrap()
                .iter()
                .find(|item| item["name"] == name)
                .unwrap_or_else(|| panic!("{app}: {name} missing from lock"));
            assert_eq!(entry["version"], "0.2.6", "{app}: {name}");
            assert_eq!(entry["source"], "crates.io", "{app}: {name}");
            assert!(
                entry.get("path").is_none(),
                "{app}: {name} must use the published package"
            );
        }
    }
}

#[test]
fn icons_reach_the_ui_only_as_imported_constants() {
    let name_to_icon = Regex::new(
        r#"<(?:Icon|CinemaButton|CinemaStageAction|CinemaEpisodeButton)\b[^>]*\b(?:icon|name)=(?:"[a-z0-9-]+"|'[a-z0-9-]+'|\{\s*['"][a-z0-9-]+['"])"#,
    )
    .unwrap();
    for directory in [
        "packages/ui/src",
        "packages/ui/dev",
        "packages/app/src",
        "packages/app/test",
    ] {
        for path in walk_sources(&root().join(directory), &["ts", "tsx"]) {
            let text = fs::read_to_string(&path).unwrap();
            assert!(
                !name_to_icon.is_match(&text),
                "{} passes an icon name instead of a constant",
                path.display()
            );
        }
    }
}

#[test]
fn every_text_style_that_sets_a_font_size_also_sets_its_line_height() {
    let src = root().join("packages/ui/src");
    let bare_name = Regex::new(r#"fontSize:\s*['"][a-z-]+['"],?\s*$"#).unwrap();
    let signature = Regex::new(r"fontSize:\s*(number|string)\b").unwrap();
    let mut violations = Vec::new();
    for path in walk_sources(&src, &["ts", "tsx"]) {
        let text = fs::read_to_string(&path).unwrap();
        let lines: Vec<&str> = text.lines().collect();
        for (index, line) in lines.iter().enumerate() {
            if !line.contains("fontSize:") {
                continue;
            }
            if bare_name.is_match(line) || signature.is_match(line) {
                continue;
            }
            let window = lines[index..(index + 5).min(lines.len())].join("\n");
            let until_close = window.split('}').next().unwrap_or("");
            if !until_close.contains("lineHeight") {
                violations.push(format!(
                    "{}:{}",
                    path.file_name().unwrap().to_string_lossy(),
                    index + 1
                ));
            }
        }
    }
    assert!(
        violations.is_empty(),
        "styles missing lineHeight: {}",
        violations.join(", ")
    );
}

const OFFICIAL: &[&str] = &[
    "Accordion",
    "AccordionItem",
    "AccordionPanel",
    "AccordionTrigger",
    "Alert",
    "AlertAction",
    "AlertDescription",
    "AlertDialog",
    "AlertDialogAction",
    "AlertDialogCancel",
    "AlertDialogContent",
    "AlertDialogDescription",
    "AlertDialogFooter",
    "AlertDialogHeader",
    "AlertDialogMedia",
    "AlertDialogTitle",
    "AlertTitle",
    "Avatar",
    "AvatarBadge",
    "AvatarGroup",
    "AvatarGroupCount",
    "Badge",
    "Breadcrumb",
    "BreadcrumbEllipsis",
    "BreadcrumbItem",
    "BreadcrumbLink",
    "BreadcrumbList",
    "BreadcrumbPage",
    "BreadcrumbSeparator",
    "Button",
    "ButtonGroup",
    "ButtonGroupSeparator",
    "ButtonGroupText",
    "Calendar",
    "Card",
    "CardAction",
    "CardContent",
    "CardDescription",
    "CardFooter",
    "CardHeader",
    "CardTitle",
    "Checkbox",
    "Combobox",
    "Command",
    "CommandDialog",
    "ContextMenu",
    "DataTable",
    "DatePicker",
    "Dialog",
    "DialogClose",
    "DialogContent",
    "DialogDescription",
    "DialogFooter",
    "DialogHeader",
    "DialogTitle",
    "DropdownMenu",
    "DropdownMenuCheckboxItem",
    "DropdownMenuGroup",
    "DropdownMenuItem",
    "DropdownMenuLabel",
    "DropdownMenuRadioGroup",
    "DropdownMenuRadioItem",
    "DropdownMenuSeparator",
    "DropdownMenuShortcut",
    "DropdownMenuSub",
    "DropdownMenuSubTrigger",
    "Empty",
    "EmptyContent",
    "EmptyDescription",
    "EmptyHeader",
    "EmptyMedia",
    "EmptyTitle",
    "Field",
    "FieldContent",
    "FieldDescription",
    "FieldError",
    "FieldGroup",
    "FieldLabel",
    "FieldLegend",
    "FieldSeparator",
    "FieldSet",
    "FieldTitle",
    "HoverCard",
    "Icon",
    "Input",
    "InputGroup",
    "InputGroupAddon",
    "InputGroupButton",
    "InputGroupPasswordToggle",
    "InputRef",
    "Kbd",
    "KbdGroup",
    "Label",
    "NumberInput",
    "Pagination",
    "Popover",
    "PopoverDescription",
    "PopoverHeader",
    "PopoverTitle",
    "Progress",
    "RadioGroup",
    "RadioGroupItem",
    "ResizablePanel",
    "ResizablePanelGroup",
    "ScrollArea",
    "Select",
    "SelectionBar",
    "SelectionBarAction",
    "SelectionBarSeparator",
    "Separator",
    "Sheet",
    "SheetClose",
    "SheetContent",
    "SheetDescription",
    "SheetFooter",
    "SheetHeader",
    "SheetTitle",
    "Shimmer",
    "Skeleton",
    "Slider",
    "Spinner",
    "Stepper",
    "StepperItem",
    "Switch",
    "Table",
    "TableBody",
    "TableCaption",
    "TableCell",
    "TableFooter",
    "TableHead",
    "TableHeader",
    "TableRow",
    "Tabs",
    "TabsClose",
    "TabsContent",
    "TabsList",
    "TabsTrigger",
    "Textarea",
    "TextView",
    "ThemeScope",
    "TimeField",
    "Toaster",
    "ToasterOutlet",
    "Toggle",
    "ToggleGroup",
    "ToggleGroupItem",
    "Tooltip",
    "Tree",
];

#[test]
fn official_basics_are_imported_directly_without_forwarding_or_duplicate_local_components() {
    let src = root().join("packages/ui/src");
    let files: BTreeSet<String> = fs::read_dir(&src)
        .unwrap()
        .filter_map(Result::ok)
        .filter_map(|entry| entry.file_name().into_string().ok())
        .collect();
    for name in [
        "icon",
        "button",
        "checkbox",
        "switch",
        "select",
        "tabs",
        "choice-group",
        "segmented",
        "field",
        "pagination",
        "slider",
        "text-input",
        "choice",
        "select-focus",
    ] {
        assert!(
            !files.contains(&format!("{name}.tsx")),
            "{name} must use the official component"
        );
    }
    let forward = Regex::new(
        r#"export\s+(?:type\s+)?(?:\*|\{[\s\S]*?\})\s+from\s+['"]nsh(?:\/base|-ui)?['"]"#,
    )
    .unwrap();
    let duplicate = Regex::new(
        r"export\s+(?:function|class)\s+(?:Button|IconButton|Input|TextInput|Checkbox|Switch|Select|Tabs|Field|Slider|Pagination|Avatar|Badge|Card|Separator|Spinner|Skeleton|Progress|Dialog|Popover|Menu|Tooltip|Toast)\b",
    )
    .unwrap();
    for path in walk_sources(&src, &["ts", "tsx"]) {
        let text = fs::read_to_string(&path).unwrap();
        let name = path.file_name().unwrap().to_string_lossy();
        assert!(!forward.is_match(&text), "{name} must not re-export nsh-ui");
        assert!(!duplicate.is_match(&text), "{name}");
    }
    let official: BTreeSet<&str> = OFFICIAL.iter().copied().collect();
    let import =
        Regex::new(r#"import\s+(?:type\s+)?\{([^}]*)\}\s+from\s+['"]([^'"]+)['"]"#).unwrap();
    let mut forwarded = Vec::new();
    for directory in [
        "packages/app/src",
        "packages/app/test",
        "packages/ui/dev",
        "packages/ui/test",
        "apps",
    ] {
        for path in walk_sources(&root().join(directory), &["ts", "tsx"]) {
            let text = fs::read_to_string(&path).unwrap();
            for capture in import.captures_iter(&text) {
                let imports = capture.get(1).unwrap().as_str();
                let specifier = capture.get(2).unwrap().as_str();
                let project_entry = specifier == "@hongguo/ui"
                    || ((directory == "packages/ui/dev" || directory == "packages/ui/test")
                        && (specifier == "../src"
                            || specifier == "../src/index"
                            || specifier == "../src/index.tsx"));
                if !project_entry {
                    continue;
                }
                for item in imports.split(',') {
                    let imported = item
                        .trim()
                        .trim_start_matches("type ")
                        .split(" as ")
                        .next()
                        .unwrap_or("")
                        .trim();
                    if official.contains(imported) {
                        forwarded.push(format!(
                            "{}: {imported} must come from the official entry",
                            path.strip_prefix(root()).unwrap_or(&path).display()
                        ));
                    }
                }
            }
        }
    }
    assert!(forwarded.is_empty(), "{}", forwarded.join("\n"));
}
