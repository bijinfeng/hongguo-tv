use std::fs;
use std::path::{Path, PathBuf};

use anyhow::{Context, Result, bail};
use serde_json::{Value, json};

use crate::cli::{Target, UiArgs, UiCaptureArgs, UiCommand, UiRunArgs, UiTarget, UiTestArgs};
use crate::dev::{CoreApi, run_until_exit, start_core_api};
use crate::process::{
    SpawnOptions, env_set, executable, output, output_path, read_json, read_text, root, run_in,
    rust_environment, spawn_in, wasm_environment, write_json, write_text,
};

const LOGO: &str = "hongguo-logo.png";
const TV_PREVIEW_KEYS: &str = include_str!("../../xtask/assets/tv-preview-keys.mjs");
const PREVIEW_REMOTE: &str = include_str!("../../xtask/assets/preview-remote.tsx");
const DEFAULT_PREVIEW_PORT: u16 = 8798;

#[derive(Clone, Debug)]
struct SelectedBrowser {
    executable: String,
    version: String,
}

fn selected_browser(browser: Option<&Path>) -> Result<Option<SelectedBrowser>> {
    let Some(browser) = browser else {
        return Ok(None);
    };
    let path = if browser.is_absolute() {
        browser.to_path_buf()
    } else {
        root().join(browser)
    };
    if !path.is_file() {
        bail!("browser executable not found: {}", path.display());
    }
    let version = output_path(&path, &["--version"])?;
    Ok(Some(SelectedBrowser {
        executable: path.display().to_string(),
        version,
    }))
}

fn selected_products(command: &str, target: Option<UiTarget>) -> Result<Vec<Target>> {
    let products = match target {
        None if command == "preview" => vec![Target::Desktop],
        None | Some(UiTarget::All) if command == "preview" => {
            if target.is_some() {
                bail!("Preview needs desktop|tv|mobile");
            }
            vec![Target::Desktop]
        }
        Some(UiTarget::DesktopTv) if command == "preview" => {
            bail!("Preview needs desktop|tv|mobile")
        }
        None | Some(UiTarget::All) => vec![Target::Desktop, Target::Tv, Target::Mobile],
        Some(UiTarget::Desktop) => vec![Target::Desktop],
        Some(UiTarget::Tv) => vec![Target::Tv],
        Some(UiTarget::DesktopTv) => vec![Target::Desktop, Target::Tv],
        Some(UiTarget::Mobile) => vec![Target::Mobile],
    };
    Ok(products)
}

fn project_directory(command: &str, product: Target, port: u16) -> PathBuf {
    let name = match command {
        "preview" => format!("ui-{}-live-{port}", product.as_str()),
        "capture" => format!("ui-{}-capture", product.as_str()),
        _ => format!("ui-{}", product.as_str()),
    };
    root().join("apps/harness/.nsh").join(name)
}

fn artifacts_directory(command: &str, product: Target) -> PathBuf {
    let family = if command == "capture" || product == Target::Mobile {
        "web"
    } else {
        "headless"
    };
    root()
        .join("artifacts/ui")
        .join(family)
        .join(product.as_str())
}

fn page_entry(origin: &str, product: Target) -> String {
    let app_module = format!("../../../../packages/app/src/{}/index.ts", product.as_str());
    let origin = serde_json::to_string(origin).expect("origin JSON string");
    format!(
        "import {{mount}} from 'nsh';\nimport {{App}} from '{app_module}';\nimport {{configureClient}} from '../../../../packages/core-client/src/index.ts';\nimport logo from './logo.png';\nconfigureClient({origin});\nmount(() => <App logoMark={{logo}} />);\n"
    )
}

fn preview_entry(origin: &str, product: Target, show_remote: bool, mock_updates: bool) -> String {
    let origin = serde_json::to_string(origin).expect("origin JSON string");
    let theme = match product {
        Target::Tv => "tvTheme",
        Target::Mobile => "mobileTheme",
        _ => "desktopTheme",
    };
    let host_import = if show_remote { "host, " } else { "" };
    let nsh_imports =
        format!("{host_import}mount, signal, Text, View, colorScheme, setColorScheme, setTheme");
    let remote_import = if show_remote {
        "import { PreviewRemote } from './preview-remote.tsx';\n"
    } else {
        ""
    };
    let mock_import = if mock_updates {
        "import { createUpdateMock } from '../../../../packages/app/test/updates-mock.ts';\n"
    } else {
        ""
    };
    let app_props = if show_remote {
        " subscribePlayerCommands={(receive) => host.on('player-command', receive)}"
    } else {
        ""
    };
    let preview_app = if mock_updates {
        format!(
            r#"function PreviewApp(props: {{ target: 'desktop'|'tv'|'mobile' }}) {{
  const mock = createUpdateMock(props.target);
  return (
    <Each of={{[mock.run()]}} key={{(value) => value}}>
      {{() => (
        <App target={{props.target}} logoMark={{logo}} updates={{mock.adapter}}{app_props} />
      )}}
    </Each>
  );
}}
"#
        )
    } else {
        format!(
            r#"function PreviewApp(props: {{ target: 'desktop'|'tv'|'mobile' }}) {{
  return <App target={{props.target}} logoMark={{logo}}{app_props} />;
}}
"#
        )
    };
    let shell = r#"<View class="flex-1 min-h-0 bg-background">
  <ThemeScope tokens={{'text-control': '14px'}} class="flex-none">
    <View testID="preview-toolbar" class="flex-row flex-wrap items-center justify-between gap-4 px-4 py-2 border-b border-border">
      <If when={product() !== 'mobile'}>
        <Tabs value={surface()} onChange={({value}) => surface.set(value)}>
          <TabsList size="sm" accessibilityLabel="预览内容">
            <TabsTrigger value="pages" testID="preview-pages">页面</TabsTrigger>
            <TabsTrigger value="business" testID="preview-business">业务组合</TabsTrigger>
          </TabsList>
        </Tabs>
      </If>
      <View class="flex-1" />
      <View class="flex-row items-center gap-3">
        <Tabs value={product()} onChange={({value}) => {setTheme({cssVars:(value==='tv'?tvTheme:value==='mobile'?mobileTheme:desktopTheme).cssVars});product.set(value as 'desktop'|'tv'|'mobile');}}>
          <TabsList size="sm" role="radiogroup" accessibilityLabel="产品布局">
            <TabsTrigger value="desktop" testID="preview-product-desktop">桌面</TabsTrigger>
            <TabsTrigger value="tv" testID="preview-product-tv">TV</TabsTrigger>
            <TabsTrigger value="mobile" testID="preview-product-mobile">手机</TabsTrigger>
          </TabsList>
        </Tabs>
        <Button size="sm" variant="outline" testID="preview-appearance" onPress={() => setColorScheme(colorScheme()==='light'?'dark':'light')}>{colorScheme()==='light'?'深色':'浅色'}</Button>
      </View>
    </View>
  </ThemeScope>
  <Each of={[product()]} key={(value) => value}>{(value) => value() === 'mobile'
    ? <View testID="mobile-preview" class="flex-1 min-h-0 flex-row items-center justify-center" onLayout={({bounds}) => previewSize.update((current) => current.width === bounds.size.width && current.height === bounds.size.height ? current : { width: bounds.size.width, height: bounds.size.height })} style={{gap: 28, paddingHorizontal: 20, paddingVertical: 12, overflow: 'hidden'}}>
        <View testID="mobile-phone-frame" style={{width: 414 * phoneScale(), height: 868 * phoneScale(), flexShrink: 0}}>
          <View testID="mobile-phone-shell" style={{width: 414, height: 868, transform: 'scale(' + phoneScale() + ')', transformOrigin: 'top left', position: 'relative', padding: 3, borderRadius: 62, backgroundImage: 'linear-gradient(145deg, #A1A1A6 0%, #3A3A3C 18%, #1C1C1E 48%, #48484A 78%, #85858B 100%)', boxShadow: [{x: 0, y: 28, blur: 64, spread: -14, color: 'rgba(0,0,0,0.42)'}, {x: 0, y: 2, blur: 5, color: 'rgba(0,0,0,0.35)'}], flexShrink: 0}}>
            <View style={{position: 'absolute', left: -3, top: 148, width: 3, height: 28, borderRadius: 2, backgroundColor: '#74747A'}} />
            <View style={{position: 'absolute', left: -3, top: 198, width: 3, height: 50, borderRadius: 2, backgroundColor: '#74747A'}} />
            <View style={{position: 'absolute', left: -3, top: 258, width: 3, height: 50, borderRadius: 2, backgroundColor: '#74747A'}} />
            <View style={{position: 'absolute', right: -3, top: 218, width: 3, height: 82, borderRadius: 2, backgroundColor: '#74747A'}} />
            <View style={{padding: 9, borderRadius: 59, backgroundColor: '#09090A', alignItems: 'center'}}>
              <View testID="mobile-phone-screen" class="bg-background" style={{width: 390, height: 844, borderRadius: 50, overflow: 'hidden', flexDirection: 'column'}}>
                <View testID="mobile-phone-status" class="bg-background flex-row items-center justify-between" style={{position: 'relative', height: 48, paddingLeft: 28, paddingRight: 24, paddingTop: 4, flexShrink: 0}}>
                  <Text class="text-foreground" style={{fontSize: 15, lineHeight: 20, fontWeight: 700}}>9:41</Text>
                  <View style={{position: 'absolute', top: 9, left: 139, width: 112, height: 30, borderRadius: 999, backgroundColor: '#050506', borderWidth: 1, borderColor: 'rgba(255,255,255,0.10)', flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', paddingRight: 10}}>
                    <View style={{width: 9, height: 9, borderRadius: 999, backgroundColor: '#14182F'}} />
                  </View>
                  <View class="flex-row items-center" style={{gap: 5}}>
                    <Icon icon={SignalHigh} size={15} class="text-foreground" />
                    <Icon icon={Wifi} size={15} class="text-foreground" />
                    <Icon icon={BatteryFull} size={20} class="text-foreground" />
                  </View>
                </View>
                <View class="flex-1 min-h-0">
                  <PreviewApp target="mobile" />
                </View>
                <View testID="mobile-phone-home-indicator" class="bg-background items-center justify-center" style={{height: 24, flexShrink: 0}}>
                  <View class="bg-foreground" style={{width: 134, height: 5, borderRadius: 999, opacity: 0.78}} />
                </View>
              </View>
            </View>
          </View>
        </View>
        <View testID="mobile-preview-components" class="flex-1 min-w-0 bg-background border border-border" style={{width: '100%', maxWidth: 720, height: 844 * phoneScale(), borderRadius: 28, overflow: 'hidden', boxShadow: [{x: 0, y: 18, blur: 40, spread: -18, color: 'rgba(0,0,0,0.16)'}]}}>
          <View class="flex-row items-center border-b border-border" style={{height: 48, paddingHorizontal: 20, borderBottomWidth: 1}}>
            <Text class="text-foreground" style={{fontSize: 16, lineHeight: 22, fontWeight: 700}}>基础组件</Text>
          </View>
          <MobileBoard />
        </View>
      </View>
    : <View class="flex-1 min-h-0" style={{width: '100%', maxWidth: '100%', alignSelf: 'center'}}>
        <View class={surface()==='pages'?'flex-1 min-h-0':'hidden'}><PreviewApp target={value()} /></View>
        <View class={surface()==='business'?'flex-1 min-h-0':'hidden'}><BusinessGallery target={value()} /></View>
      </View>}</Each>
</View>"#
    .to_string();
    let mount_body = if show_remote {
        format!(
            "mount(() => [\n  {shell},\n  <If when={{product() === 'tv'}}>\n    <PreviewRemote />\n  </If>,\n]);\n"
        )
    } else {
        format!("mount(() => {shell});\n")
    };
    format!(
        r#"import {{{nsh_imports}}} from 'nsh';
import {{Button, Tabs, TabsList, TabsTrigger, ThemeScope}} from 'nsh-ui';
import {{Icon}} from 'nsh-icon';
import {{BatteryFull, SignalHigh, Wifi}} from 'nsh-icon-lucide';
import {{BusinessGallery}} from '../../../../packages/ui/dev/BusinessGallery.tsx';
import {{MobileBoard}} from '../../../../packages/ui/dev/MobileBoard.tsx';
import {{App}} from '../../../../packages/app/test/TargetApp.tsx';
{mock_import}import {{configureClient}} from '../../../../packages/core-client/src/index.ts';
{remote_import}import logo from './logo.png';
import desktopTheme from './desktop-theme.json';
import tvTheme from './tv-theme.json';
import mobileTheme from './mobile-theme.json';
configureClient({origin});
setTheme({{cssVars: {theme}.cssVars}});
const product = signal<'desktop'|'tv'|'mobile'>('{}');
const surface = signal('pages');
const previewSize = signal({{ width: 0, height: 0 }});
const phoneScale = () => {{
  const size = previewSize();
  if (size.width <= 0 || size.height <= 0) return 0.88;
  const byHeight = (size.height - 24) / 868;
  const byWidth = (size.width - 40 - 28 - 300) / 414;
  return Math.max(0.35, Math.min(0.88, byHeight, byWidth));
}};
{preview_app}{mount_body}"#,
        product.as_str()
    )
}

fn business_test_entry(product: Target) -> String {
    format!(
        r#"import {{registerDateChoiceTests,registerRemoteCompositionTests}} from '../../../../packages/ui/test/index.tsx';
import {{registerFocusTests}} from '../../../../packages/ui/test/focus.tsx';
import {{registerSeasonChoiceTests}} from '../../../../packages/ui/test/season-choice.tsx';
import {{registerRankingCardTests}} from '../../../../packages/ui/test/ranking-card.tsx';
registerDateChoiceTests('./Dates.tsx','{product}');
registerSeasonChoiceTests('./Seasons.tsx','{product}');
registerRankingCardTests('./Rankings.tsx','{product}');
registerRemoteCompositionTests('./Remote.tsx',{{target:'{product}'}});
registerFocusTests('./Focus.tsx','{product}');
"#,
        product = product.as_str()
    )
}

/** Focused English layout assertions and legible empty/error states for both product targets. */
fn localization_sweep_entry(product: Target, artifacts: Option<&Path>) -> String {
    let artifacts = artifacts.map_or_else(
        || "undefined".to_string(),
        |artifacts| {
            serde_json::to_string(&artifacts.display().to_string()).expect("artifacts JSON string")
        },
    );
    if product == Target::Mobile {
        return format!(
            "import {{ registerMobileTests }} from '../../../../packages/app/test/mobile.tsx';\nregisterMobileTests('./App.tsx', {artifacts}, {{ locale: 'en-US' }});\n"
        );
    }
    format!(
        "import {{ registerLocalizationSweep }} from '../../../../packages/app/test/visual-sweep.tsx';\nregisterLocalizationSweep('{product}', './App.tsx', {artifacts});\n",
        product = product.as_str()
    )
}

fn pages_test_entry(product: Target) -> String {
    if product == Target::Mobile {
        "import { registerMobileTests } from '../../../../packages/app/test/mobile.tsx';\nregisterMobileTests('./App.tsx');\n".to_string()
    } else if product == Target::Tv {
        "import { registerVisualSweep } from '../../../../packages/app/test/visual-sweep.tsx';\nregisterVisualSweep('./App.tsx', undefined, { scheme: 'light' });\n".to_string()
    } else {
        "import { registerDesktopVisualSweep } from '../../../../packages/app/test/visual-sweep.tsx';\nregisterDesktopVisualSweep('./App.tsx', undefined, { width: 1440, height: 1000, colorScheme: 'light' });\n".to_string()
    }
}

fn sweep_test_entries(product: Target, artifacts: &Path) -> Vec<(String, String)> {
    if product == Target::Mobile {
        let directory =
            serde_json::to_string(&artifacts.display().to_string()).expect("artifacts JSON string");
        return vec![(
            "Mobile".to_string(),
            format!(
                "import {{ registerMobileTests }} from '../../../../packages/app/test/mobile.tsx';\nregisterMobileTests('./App.tsx', {directory});\n"
            ),
        )];
    }
    let artifacts =
        serde_json::to_string(&artifacts.display().to_string()).expect("artifacts JSON string");
    if product == Target::Tv {
        let mut entries: Vec<(String, String)> = ["light", "dark"]
            .into_iter()
            .map(|scheme| {
                (
                    format!("Pages-{scheme}"),
                    format!(
                        "import {{ registerVisualSweep }} from '../../../../packages/app/test/visual-sweep.tsx';\nregisterVisualSweep('./App.tsx', {artifacts}, {{ scheme: '{scheme}' }});\n"
                    ),
                )
            })
            .collect();
        entries.push((
            "Startup".to_string(),
            format!(
                "import {{ registerTvStartupScreenTests }} from '../../../../packages/app/test/startup-screen.tsx';\nregisterTvStartupScreenTests('./SuitePreview.tsx', {artifacts});\n"
            ),
        ));
        return entries;
    }
    [(1180, 780), (1440, 1000)]
        .into_iter()
        .flat_map(|(width, height)| {
            let artifacts = artifacts.clone();
            ["light", "dark"].into_iter().map(move |color_scheme| {
                (
                    format!("Pages-{width}-{color_scheme}"),
                    format!(
                        "import {{ registerDesktopVisualSweep }} from '../../../../packages/app/test/visual-sweep.tsx';\nregisterDesktopVisualSweep('./App.tsx', {artifacts}, {{ width: {width}, height: {height}, colorScheme: '{color_scheme}' }});\n"
                    ),
                )
            })
        })
        .collect()
}

fn preview_test_entry(product: Target, artifacts: &Path) -> String {
    let product_name = product.as_str();
    if product == Target::Mobile {
        let light = serde_json::to_string(
            &artifacts
                .join("preview-mobile-light.png")
                .display()
                .to_string(),
        )
        .expect("screenshot JSON string");
        let dark = serde_json::to_string(
            &artifacts
                .join("preview-mobile-dark.png")
                .display()
                .to_string(),
        )
        .expect("screenshot JSON string");
        return format!(
            r#"import {{expect,open,test}} from 'nsh/test';
test('preview shows the mobile app shell beside base components', async () => {{
  const app=await open('./Preview.tsx',{{width:1440,height:1000,network:'live',reducedMotion:true}});
  try {{
    await app.waitFor('id:app-mobile');
    await app.waitFor('id:home-hero-detail', {{timeout: 45_000}});
    await app.waitFor('id:mobile-phone-shell');
    await app.waitFor('id:mobile-phone-screen');
    await app.waitFor('id:mobile-phone-status');
    await app.waitFor('id:mobile-phone-home-indicator');
    await app.waitFor('id:mobile-preview-components');
    await app.waitFor('id:mobile-board');
    expect(app.shows('id:preview-business')).toBe(false);
    expect(app.shows('id:preview-product-desktop')).toBe(true);
    const frame=app.layout('id:mobile-phone-frame');
    const components=app.layout('id:mobile-preview-components');
    expect(frame).not.toBeNull();
    expect(components).not.toBeNull();
    expect(components!.x).toBeGreaterThanOrEqual(frame!.x + frame!.width - 1);
    const lightBackground=app.viewStyle('id:mobile-preview-components')?.backgroundColor;
    expect(lightBackground).not.toBeUndefined();
    await app.screenshot({light});
    await app.press('id:preview-appearance');
    await app.waitUntil(() =>
      app.viewStyle('id:mobile-preview-components')?.backgroundColor !== lightBackground
    );
    const background=app.viewStyle('id:mobile-preview-components')?.backgroundColor;
    expect(background).not.toBeUndefined();
    expect(background).not.toBe(lightBackground);
    await app.screenshot({dark});
  }} finally {{app.dispose();}}
}});
"#
        );
    }
    let other = match product {
        Target::Tv => "desktop",
        _ => "tv",
    };
    let light = serde_json::to_string(
        &artifacts
            .join("preview-business-light.png")
            .display()
            .to_string(),
    )
    .expect("screenshot JSON string");
    let dark = serde_json::to_string(
        &artifacts
            .join("preview-business-dark.png")
            .display()
            .to_string(),
    )
    .expect("screenshot JSON string");
    let page = serde_json::to_string(
        &artifacts
            .join("preview-page-dark.png")
            .display()
            .to_string(),
    )
    .expect("screenshot JSON string");
    format!(
        r#"import {{expect,open,test}} from 'nsh/test';
test('preview switches product layout, business examples and appearance', async () => {{
  const app=await open('./Preview.tsx',{{width:1440,height:1000,network:'live',reducedMotion:true}});
  try {{
    await app.waitFor('id:app-{product_name}');
    await app.press('id:preview-product-{other}');
    await app.waitFor('id:app-{other}');
    await app.press('id:preview-business');
    await app.waitFor('id:business-gallery');
    await app.press('role:button[日期]');
    await app.waitFor('id:date-choice-inline');
    // App settings restore the saved/system appearance after mounting.
    if (app.shows('role:button[浅色]')) await app.press('role:button[浅色]');
    await app.waitFor('role:button[深色]');
    const lightBackground=app.viewStyle('id:business-gallery')?.backgroundColor;
    expect(lightBackground).not.toBeUndefined();
    await app.screenshot({light});
    await app.press('role:button[深色]');
    await app.waitFor('role:button[浅色]');
    expect(app.shows('id:business-gallery')).toBe(true);
    const background=app.viewStyle('id:business-gallery')?.backgroundColor;
    expect(background).not.toBeUndefined();
    expect(background).not.toBe(lightBackground);
    await app.screenshot({dark});
    await app.press('id:preview-pages');
    await app.waitFor('id:app-{other}');
    await app.waitFor('role:button[浅色]');
    expect(app.viewStyle('id:app-{other}')?.backgroundColor).toBe(background);
    await app.screenshot({page});
  }} finally {{app.dispose();}}
}});
"#,
    )
}

fn shared_test_entries(product: Target, include_core: bool) -> Vec<(String, String)> {
    if product == Target::Mobile {
        return if include_core {
            vec![(
                "SharedBusiness".to_string(),
                "import { registerBusinessTests } from '../../../../packages/app/test/business/index.ts';\nregisterBusinessTests();\n".to_string(),
            )]
        } else {
            Vec::new()
        };
    }
    let product_name = product.as_str();
    let mut entries = vec![
        (
            "SharedApplication".to_string(),
            format!(
                r#"import {{ registerApplicationTests }} from '../../../../packages/app/test/index.tsx';
import {{ registerCalendarHostTests }} from '../../../../packages/app/test/CalendarHost.tsx';
import {{ registerUnknownFieldsTests }} from '../../../../packages/app/test/unknown-fields.tsx';
registerApplicationTests('{product_name}', './App.tsx', undefined, 'shared');
registerCalendarHostTests('./App.tsx', undefined, 'headless', '{product_name}');
registerUnknownFieldsTests('{product_name}', './App.tsx', 'shared');
"#
            ),
        ),
        (
            "SharedBrowsing".to_string(),
            if product == Target::Desktop {
                r#"import {
  registerAccountTests,
  registerBrowsingTests,
  registerSettingsTests,
  registerTargetShellTests,
  registerTitleBarTests,
  registerTopbarTests,
} from '../../../../packages/app/test/index.tsx';
registerBrowsingTests('desktop', './App.tsx', './SuitePreview.tsx', 'shared');
registerAccountTests('desktop', './App.tsx', { mode: 'shared' });
registerSettingsTests('desktop', './App.tsx', 'shared');
registerTargetShellTests('desktop', './App.tsx', 'shared');
registerTitleBarTests('./SuitePreview.tsx', 'shared');
registerTopbarTests('./App.tsx', 'shared');
"#
                .to_string()
            } else {
                r#"import {
  registerAccountTests,
  registerBrowsingTests,
  registerSettingsTests,
  registerTargetShellTests,
} from '../../../../packages/app/test/index.tsx';
import { registerTvCollectionTests } from '../../../../packages/app/test/tv-collections.tsx';
registerBrowsingTests('tv', './App.tsx', './SuitePreview.tsx', 'shared');
registerAccountTests('tv', './App.tsx', { mode: 'shared' });
registerSettingsTests('tv', './App.tsx', 'shared');
registerTargetShellTests('tv', './App.tsx', 'shared');
registerTvCollectionTests('./SuitePreview.tsx', 'shared');
"#
                .to_string()
            },
        ),
    ];
    if include_core {
        entries.push((
            "SharedCore".to_string(),
            format!(
                r#"import {{
  registerCalendarBackTests,
  registerCalendarTests,
  registerDiagnosticsTests,
  registerLibraryLifecycleTests,
  registerLibraryTests,
  registerNativeStartupTests,
  registerNotificationsStateTests,
  registerPlaybackTests,
  registerRankingsTests,
  registerUpdateTests,
  registerWatchStatisticsTests,
}} from '../../../../packages/app/test/index.tsx';
import {{ registerBusinessTests }} from '../../../../packages/app/test/business/index.ts';
import {{ registerCategoryTests }} from '../../../../packages/app/test/category.tsx';
import {{ registerControlPreviewTests }} from '../../../../packages/app/test/control-previews.tsx';
import {{ registerReservationStateTests }} from '../../../../packages/app/test/reservations-state.tsx';
import {{ registerSeasonDetailTests }} from '../../../../packages/app/test/season-detail.tsx';
import {{ registerSeasonsTests }} from '../../../../packages/app/test/seasons.tsx';
registerCalendarTests('./SuitePreview.tsx', 'shared');
registerCalendarBackTests('./SuitePreview.tsx');
registerRankingsTests('./SuitePreview.tsx', 'shared');
registerNativeStartupTests('./SuitePreview.tsx', '{product_name}');
registerLibraryLifecycleTests('./SuitePreview.tsx');
registerDiagnosticsTests();
registerLibraryTests('./SuitePreview.tsx');
registerPlaybackTests();
registerWatchStatisticsTests();
registerUpdateTests('./SuitePreview.tsx');
registerSeasonsTests('./SuitePreview.tsx', 'shared');
registerSeasonDetailTests('./SuitePreview.tsx', 'shared');
registerNotificationsStateTests('./SuitePreview.tsx');
registerReservationStateTests('./SuitePreview.tsx');
registerCategoryTests('./SuitePreview.tsx', 'shared');
registerBusinessTests();
registerControlPreviewTests('./SuitePreview.tsx', 'shared');
"#,
                product_name = product_name
            ),
        ));
    }
    entries.push((
        "SharedLocalization".to_string(),
        format!(
            "import {{ registerLocalizationTests }} from '../../../../packages/app/test/index.tsx';\nregisterLocalizationTests('{product_name}', './App.tsx', 'shared');\n"
        ),
    ));
    if product == Target::Tv {
        entries.push((
            "SharedLayout".to_string(),
            "import { registerLayoutContractTests } from '../../../../packages/app/test/index.tsx';\nimport { registerTvStartupScreenTests } from '../../../../packages/app/test/startup-screen.tsx';\nregisterLayoutContractTests('./App.tsx', 'shared');\nregisterTvStartupScreenTests('./SuitePreview.tsx');\n".to_string(),
        ));
    }
    entries.push((
        "SharedSeasons".to_string(),
        format!(
            r#"import {{ registerSeasonPickerTests }} from '../../../../packages/app/test/season-picker.tsx';
import {{ registerDetailExtrasStateTests }} from '../../../../packages/app/test/detail-extras-state.tsx';
import {{ registerHistoryManagementTests }} from '../../../../packages/app/test/history-management.tsx';
registerSeasonPickerTests('./SuitePreview.tsx', '{product_name}', 'shared');
registerDetailExtrasStateTests('./SuitePreview.tsx', '{product_name}', 'shared');
registerHistoryManagementTests('./SuitePreview.tsx', '{product_name}', undefined, 'shared');
"#
        ),
    ));
    entries
}

fn sample_entries(product: Target) -> Vec<(&'static str, String)> {
    let product_name = product.as_str();
    let samples = [
        (
            "Focus.tsx",
            "FocusCompositions",
            "../../../../packages/ui/dev/FocusCompositions.tsx",
        ),
        (
            "Dates.tsx",
            "CalendarChoices",
            "../../../../packages/ui/dev/CalendarChoices.tsx",
        ),
        (
            "Seasons.tsx",
            "SeasonChoices",
            "../../../../packages/ui/dev/SeasonChoices.tsx",
        ),
        (
            "Rankings.tsx",
            "RankingRows",
            "../../../../packages/ui/dev/RankingRows.tsx",
        ),
        (
            "Remote.tsx",
            "RemoteCompositions",
            "../../../../packages/ui/dev/RemoteCompositions.tsx",
        ),
    ];
    samples
        .into_iter()
        .map(|(file, component, module)| {
            (
                file,
                format!(
                    "import {{mount}} from 'nsh';\nimport {{{component}}} from '{module}';\nmount(() => <{component} target=\"{product_name}\" />);\n"
                ),
            )
        })
        .collect()
}

fn account_presentation_entries() -> Vec<(&'static str, String)> {
    [
        ("AccountPresentationDesktop.tsx", "DesktopAccountPresentationStateFixture"),
        ("AccountPresentationTv.tsx", "TvAccountPresentationStateFixture"),
    ]
    .into_iter()
    .map(|(file, component)| {
        (
            file,
            format!(
                "import {{mount}} from 'nsh';\nimport {{{component}}} from '../../../../packages/app/test/AccountPresentationState';\nmount({component});\n"
            ),
        )
    })
    .collect()
}

fn write_text_if_changed(path: &Path, text: &str) -> Result<()> {
    if fs::read(path).ok().as_deref() == Some(text.as_bytes()) {
        return Ok(());
    }
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .with_context(|| format!("cannot create {}", parent.display()))?;
    }
    fs::write(path, text).with_context(|| format!("cannot write {}", path.display()))
}

fn write_json_if_changed(path: &Path, value: &Value) -> Result<()> {
    let mut text = serde_json::to_string_pretty(value)?;
    text.push('\n');
    write_text_if_changed(path, &text)
}

fn copy_file_if_changed(source: &Path, destination: &Path) -> Result<()> {
    let source_bytes = fs::read(source).with_context(|| format!("copy {}", source.display()))?;
    if fs::read(destination).ok().as_deref() == Some(source_bytes.as_slice()) {
        return Ok(());
    }
    if let Some(parent) = destination.parent() {
        fs::create_dir_all(parent)
            .with_context(|| format!("cannot create {}", parent.display()))?;
    }
    fs::copy(source, destination).with_context(|| format!("copy {}", source.display()))?;
    Ok(())
}

// Locales remain a full replacement; incremental copy and stale deletion are separate work.
fn copy_tree(from: &Path, to: &Path) -> Result<()> {
    if to.exists() {
        fs::remove_dir_all(to).with_context(|| format!("cannot clear {}", to.display()))?;
    }
    fs::create_dir_all(to).with_context(|| format!("cannot create {}", to.display()))?;
    for entry in fs::read_dir(from).with_context(|| format!("cannot read {}", from.display()))? {
        let entry = entry?;
        let source = entry.path();
        let destination = to.join(entry.file_name());
        if source.is_dir() {
            copy_tree(&source, &destination)?;
        } else {
            fs::copy(&source, &destination)
                .with_context(|| format!("copy {}", source.display()))?;
        }
    }
    Ok(())
}

fn harness_preview_source(source: &str) -> String {
    source
        .replace("from '../../packages/", "from '../../../../packages/")
        .replace("from \"../../packages/", "from \"../../../../packages/")
}

fn prepare_project(
    project: &Path,
    api: &CoreApi,
    product: Target,
    preview_remote: bool,
    mock_updates: bool,
    include_rust: bool,
) -> Result<()> {
    let origin = api.origin.as_str();
    fs::create_dir_all(project).with_context(|| format!("cannot create {}", project.display()))?;
    let manifest = read_json(&root().join("apps/harness/nsh.json"))?;
    let dependencies = manifest
        .get("dependencies")
        .cloned()
        .unwrap_or_else(|| json!({}));
    let rust = if include_rust {
        Some(
            manifest
                .get("rust")
                .and_then(Value::as_str)
                .ok_or_else(|| anyhow::anyhow!("apps/harness/nsh.json is missing rust"))?
                .to_string(),
        )
    } else {
        None
    };
    let mut config = serde_json::Map::new();
    config.insert("name".to_string(), json!("红果 UI"));
    config.insert(
        "id".to_string(),
        json!(format!("dev.hongguo.ui.{}", product.as_str())),
    );
    config.insert("version".to_string(), json!("0.0.0"));
    config.insert("build".to_string(), json!(1));
    if let Some(rust) = rust {
        config.insert(
            "rust".to_string(),
            json!(root().join("apps/harness").join(rust)),
        );
    }
    config.insert("dependencies".to_string(), dependencies);
    config.insert(
        "theme".to_string(),
        json!(format!(
            "../../../../packages/ui/theme{}.json",
            match product {
                Target::Tv => ".tv",
                Target::Mobile => ".mobile",
                _ => "",
            }
        )),
    );
    config.insert("appearance".to_string(), json!("system"));
    config.insert("timeZones".to_string(), json!(["Asia/Shanghai"]));
    let host_capabilities = if preview_remote {
        json!([
            "diagnostics.report",
            "diagnostics.consent",
            "preview.remote"
        ])
    } else {
        json!(["diagnostics.report", "diagnostics.consent"])
    };
    config.insert(
        "capabilities".to_string(),
        json!({
            "network": { "hosts": ["*"] },
            "openUrl": { "schemes": ["https"] },
            // The headless host handlers stand in for the embedding app; grant the same
            // diagnostics channels the TV manifest exposes so consent/report paths are testable.
            "host": host_capabilities
        }),
    );
    if preview_remote {
        config.insert("web".to_string(), json!({ "host": "tv-preview-keys.mjs" }));
    }
    write_json_if_changed(&project.join("nsh.json"), &Value::Object(config))?;
    write_json_if_changed(
        &project.join("tsconfig.json"),
        &json!({
            "extends": "./.nsh/tsconfig.json",
            "include": ["**/*.ts", "**/*.tsx"]
        }),
    )?;
    copy_file_if_changed(
        &root().join("apps/harness/nsh.lock"),
        &project.join("nsh.lock"),
    )
    .context("copy harness nsh.lock")?;
    copy_file_if_changed(
        &root().join("apps/harness/assets").join(LOGO),
        &project.join("logo.png"),
    )
    .context("copy harness logo")?;
    // The generated project is its own app root; NSH reads `locales/` beside its nsh.json.
    copy_tree(
        &root().join("apps/harness/locales"),
        &project.join("locales"),
    )?;
    for (layout, file) in [
        ("desktop", "theme.json"),
        ("tv", "theme.tv.json"),
        ("mobile", "theme.mobile.json"),
    ] {
        copy_file_if_changed(
            &root().join("packages/ui").join(file),
            &project.join(format!("{layout}-theme.json")),
        )
        .with_context(|| format!("copy {layout} theme"))?;
    }
    write_text_if_changed(&project.join("App.tsx"), &page_entry(origin, product))?;
    if preview_remote {
        write_text_if_changed(&project.join("tv-preview-keys.mjs"), TV_PREVIEW_KEYS)?;
        write_text_if_changed(&project.join("preview-remote.tsx"), PREVIEW_REMOTE)?;
    }
    write_text_if_changed(
        &project.join("Preview.tsx"),
        &preview_entry(origin, product, preview_remote, mock_updates),
    )?;
    write_text_if_changed(
        &project.join("SuitePreview.tsx"),
        &harness_preview_source(&read_text(
            &root()
                .join("apps")
                .join(product.as_str())
                .join("Preview.tsx"),
        )?),
    )?;
    if product == Target::Mobile {
        // The copied Mobile Preview entry loads its HTTP preview runtime from beside itself.
        write_json_if_changed(
            &project.join("runtime.generated.json"),
            &json!({ "mode": "http-preview", "coreOrigin": api.origin }),
        )?;
    }
    let assets = project.join("assets");
    fs::create_dir_all(&assets)?;
    copy_file_if_changed(
        &root()
            .join("apps")
            .join(product.as_str())
            .join("assets")
            .join(LOGO),
        &assets.join(LOGO),
    )
    .with_context(|| format!("copy {} logo", product.as_str()))?;
    for (file, source) in sample_entries(product)
        .into_iter()
        .chain(account_presentation_entries())
    {
        write_text_if_changed(&project.join(file), &source)?;
    }
    Ok(())
}

fn clear_test_files(project: &Path) -> Result<()> {
    if !project.exists() {
        return Ok(());
    }
    for entry in fs::read_dir(project)? {
        let path = entry?.path();
        if path.is_file()
            && path
                .file_name()
                .and_then(|name| name.to_str())
                .is_some_and(|name| name.ends_with(".test.tsx"))
        {
            fs::remove_file(&path)?;
        }
    }
    Ok(())
}

fn screenshots(directory: &Path) -> Result<Vec<String>> {
    let mut names = fs::read_dir(directory)?
        .filter_map(Result::ok)
        .filter(|entry| {
            entry
                .file_name()
                .to_str()
                .is_some_and(|name| name.ends_with(".png"))
        })
        .filter_map(|entry| entry.file_name().to_str().map(str::to_string))
        .collect::<Vec<_>>();
    names.sort();
    Ok(names)
}

fn harness_target_environment(environment: &mut Vec<(String, String)>) {
    env_set(
        environment,
        "CARGO_TARGET_DIR",
        root().join("apps/harness/target").display().to_string(),
    );
}

fn headless_environment() -> Result<Vec<(String, String)>> {
    let mut environment = rust_environment()?;
    harness_target_environment(&mut environment);
    Ok(environment)
}

fn web_environment() -> Result<Vec<(String, String)>> {
    let mut environment = wasm_environment(&rust_environment()?)?;
    harness_target_environment(&mut environment);
    Ok(environment)
}

fn preview(args: UiRunArgs) -> Result<()> {
    if args.browser.is_some() {
        bail!("ui preview does not accept --browser; nsh run uses the system browser");
    }
    let products = selected_products("preview", args.target)?;
    let product = products[0];
    let port = args.port.unwrap_or(DEFAULT_PREVIEW_PORT);
    if port == 0 {
        bail!("--port must be 1-65535");
    }
    let origin = format!("http://127.0.0.1:{port}");
    let data_dir = root().join(".local/data/rust");
    let api = start_core_api(&origin, &data_dir, false)?;
    let project = project_directory("preview", product, port);
    if let Err(error) = prepare_project(&project, &api, product, true, true, false) {
        drop(api);
        return Err(error);
    }
    println!(
        "UI preview · {} · live Rust core · Web · http://127.0.0.1:{port}",
        product.as_str()
    );
    let environment = web_environment()?;
    let port_text = port.to_string();
    let host = spawn_in(
        executable("nsh"),
        &[
            "run",
            "Preview.tsx",
            "--target",
            "web",
            "--port",
            &port_text,
        ],
        &project,
        &environment,
        SpawnOptions::inherit(true),
    )?;
    run_until_exit(host, Some(api), || Ok(()), "UI preview")
}

fn suite_args(
    suite: &str,
    web: bool,
    browser: Option<&SelectedBrowser>,
    filter: Option<&str>,
    jobs: Option<usize>,
) -> Vec<String> {
    let mut args = vec!["test".to_string(), format!("{suite}.test.tsx")];
    if web {
        args.extend(["--target".to_string(), "web".to_string()]);
        if let Some(browser) = browser {
            args.extend(["--browser".to_string(), browser.executable.clone()]);
        }
    } else if let Some(jobs) = jobs {
        args.extend(["--jobs".to_string(), jobs.to_string()]);
    }
    if let Some(filter) = filter {
        args.extend(["--filter".to_string(), filter.to_string()]);
    }
    args
}

// Mobile pure business state stays headless; rendered suites use Web.
fn suite_groups<'a>(suites: &[&'a str], web: bool) -> Vec<(bool, Vec<&'a str>)> {
    let (headless, browser): (Vec<_>, Vec<_>) = suites
        .iter()
        .copied()
        .partition(|suite| !web || *suite == "SharedBusiness");
    [(false, headless), (true, browser)]
        .into_iter()
        .filter(|(_, suites)| !suites.is_empty())
        .collect()
}

// Command planning is kept pure so orchestration can be tested without starting NSH.
fn suite_commands(
    suites: &[&str],
    web: bool,
    browser: Option<&SelectedBrowser>,
    filter: Option<&str>,
    jobs: Option<usize>,
) -> Vec<Vec<String>> {
    suite_groups(suites, web)
        .into_iter()
        .map(|(web, suites)| {
            let mut args = suite_args(suites[0], web, browser, filter, jobs);
            args.splice(
                2..2,
                suites[1..].iter().map(|suite| format!("{suite}.test.tsx")),
            );
            args
        })
        .collect()
}

fn suite_records(suites: &[&str], web: bool, passed: bool) -> Vec<Value> {
    // NSH's exit status is aggregate within this host group, not across the product.
    suites.iter().map(|suite| json!({
        "suite": suite,
        "host": if web { "web" } else { "headless" },
        "passed": passed,
        "input": if web { "trusted browser pointer" } else { "test API" },
        "data": if *suite == "SharedBusiness" { "pure state and explicit boundary fixtures" } else { "real Rust API and explicit boundary fixtures" },
    })).collect()
}

fn suite_failure(product: Target, suites: &[&str], error: &anyhow::Error) -> String {
    format!(
        "{}/[{}] (combined NSH run): {error:#}",
        product.as_str(),
        suites.join(", ")
    )
}

fn prepare_run_data(data_dir: &Path) -> Result<()> {
    if data_dir.exists() {
        fs::remove_dir_all(data_dir)
            .with_context(|| format!("cannot clear {}", data_dir.display()))?;
    }
    fs::create_dir_all(data_dir).with_context(|| format!("cannot create {}", data_dir.display()))
}

fn select_suite_entries(
    entries: &[Vec<(String, String)>],
    requested: &[String],
) -> Result<Vec<Vec<(String, String)>>> {
    if requested.is_empty() {
        return Ok(entries.to_vec());
    }
    let requested = requested.iter().collect::<std::collections::HashSet<_>>();
    let available = entries
        .iter()
        .flatten()
        .map(|(name, _)| name)
        .collect::<std::collections::HashSet<_>>();
    let missing = requested
        .iter()
        .filter(|name| !available.contains(*name))
        .map(|name| name.as_str())
        .collect::<Vec<_>>();
    if !missing.is_empty() {
        bail!("unknown UI suite(s): {}", missing.join(", "));
    }
    Ok(entries
        .iter()
        .map(|product| {
            product
                .iter()
                .filter(|(name, _)| requested.contains(name))
                .cloned()
                .collect()
        })
        .collect())
}

fn ui_test_command(product: Target, filter: Option<&str>, suites: &[String]) -> String {
    let mut command = format!(
        "cargo xtask ui test --target {}{}",
        product.as_str(),
        filter
            .map(|filter| format!(
                " --filter {}",
                serde_json::to_string(filter).unwrap_or_default()
            ))
            .unwrap_or_default()
    );
    for suite in suites {
        command.push_str(&format!(
            " --suite {}",
            serde_json::to_string(suite).expect("suite JSON string")
        ));
    }
    command
}

fn prepare_test_artifacts(
    project: &Path,
    artifacts: &Path,
    product: Target,
    command: &str,
    empty: bool,
) -> Result<()> {
    if artifacts.exists() {
        fs::remove_dir_all(artifacts)?;
    }
    fs::create_dir_all(artifacts)?;
    clear_test_files(project)?;
    if empty {
        write_json(
            &artifacts.join("manifest.json"),
            &json!({
                "host": "not-run",
                "product": product.as_str(),
                "command": command,
                "skipped": true,
                "reason": "No selected suites for this product",
                "suites": [],
                "screenshots": [],
                "failures": [],
            }),
        )?;
    }
    Ok(())
}

fn tests(args: UiTestArgs) -> Result<()> {
    if args.jobs == Some(0) {
        bail!("--jobs must be at least 1");
    }
    let products = selected_products("test", args.target)?;
    let generated = products
        .iter()
        .enumerate()
        .map(|(index, product)| {
            let mut entries = vec![
                ("Pages".to_string(), pages_test_entry(*product)),
                (
                    "LocalizationEn".to_string(),
                    localization_sweep_entry(*product, None),
                ),
            ];
            if *product != Target::Mobile {
                entries.insert(0, ("Business".to_string(), business_test_entry(*product)));
            }
            entries.extend(shared_test_entries(*product, index == 0));
            entries
        })
        .collect::<Vec<_>>();
    let selected = select_suite_entries(&generated, &args.suites)?;
    // Record skipped targets even if data reset or API startup subsequently fails.
    for (&product, entries) in products.iter().zip(&selected) {
        if entries.is_empty() {
            let project = project_directory("test", product, 0);
            let artifacts = artifacts_directory("test", product);
            let command = ui_test_command(product, args.filter.as_deref(), &args.suites);
            prepare_test_artifacts(&project, &artifacts, product, &command, true)?;
        }
    }
    let data_dir = root().join(".local/data/ui-test");
    prepare_run_data(&data_dir)?;
    let origin = format!("http://127.0.0.1:{DEFAULT_PREVIEW_PORT}");
    let mut api = start_core_api(&origin, &data_dir, true)?;
    let mut failures = Vec::new();
    for (product, entries) in products.iter().zip(selected) {
        if entries.is_empty() {
            continue;
        }
        let product = *product;
        let project = project_directory("test", product, 0);
        let artifacts = artifacts_directory("test", product);
        let command = ui_test_command(product, args.filter.as_deref(), &args.suites);
        prepare_test_artifacts(&project, &artifacts, product, &command, false)?;
        let headless = headless_environment()?;
        let web = if product == Target::Mobile {
            Some(web_environment()?)
        } else {
            None
        };
        prepare_project(&project, &api, product, false, false, true)?;
        for (suite, source) in &entries {
            write_text(&project.join(format!("{suite}.test.tsx")), source)?;
        }
        let mut product_failures = Vec::new();
        let suites = entries
            .iter()
            .map(|(suite, _)| suite.as_str())
            .collect::<Vec<_>>();
        let mut suite_results = Vec::new();
        for (uses_web, group_suites) in suite_groups(&suites, product == Target::Mobile) {
            let environment = if uses_web {
                web.as_ref().expect("mobile Web environment")
            } else {
                &headless
            };
            let mut passed = true;
            for values in suite_commands(
                &group_suites,
                uses_web,
                None,
                args.filter.as_deref(),
                args.jobs,
            ) {
                let result = (|| {
                    if let Some(status) = api.child.try_wait()? {
                        bail!("Rust API stopped unexpectedly ({status})");
                    }
                    let refs = values.iter().map(String::as_str).collect::<Vec<_>>();
                    run_in(executable("nsh"), &refs, &project, environment)
                })();
                if let Err(error) = result {
                    passed = false;
                    product_failures.push(suite_failure(product, &group_suites, &error));
                }
            }
            suite_results.extend(suite_records(&group_suites, uses_web, passed));
        }
        let manifest = json!({
            "source": output("git", &["rev-parse", "HEAD"])?,
            "dirty": !output("git", &["status", "--porcelain"])?.is_empty(),
            "host": if web.is_some() { "web" } else { "headless" },
            "suites": suite_results,
            "browser": Value::Null,
            "product": product.as_str(),
            "command": command,
            "screenshots": screenshots(&artifacts)?,
            "scope": "Production TSX against the real Rust API; explicit fixtures cover boundary states. Pure state suites run headless and prove no rendered UI. Browser pointer actions do not prove touch gestures. No native IME, material, orientation, system bars, remote adapter or decoding acceptance.",
            "failures": product_failures,
        });
        write_json(&artifacts.join("manifest.json"), &manifest)?;
        failures.extend(product_failures);
    }
    api.close()?;
    if failures.is_empty() {
        Ok(())
    } else {
        bail!("UI suites failed:\n{}", failures.join("\n"))
    }
}

fn capture(args: UiCaptureArgs) -> Result<()> {
    let products = selected_products("capture", args.target)?;
    let browser = selected_browser(args.browser.as_deref())?;
    let data_dir = root().join(".local/data/ui-capture");
    prepare_run_data(&data_dir)?;
    let origin = format!("http://127.0.0.1:{DEFAULT_PREVIEW_PORT}");
    let mut api = start_core_api(&origin, &data_dir, true)?;
    let environment = web_environment()?;
    let mut failures = Vec::new();
    for product in &products {
        let product = *product;
        let project = project_directory("capture", product, 0);
        let artifacts = artifacts_directory("capture", product);
        if artifacts.exists() {
            fs::remove_dir_all(&artifacts)?;
        }
        fs::create_dir_all(&artifacts)?;
        prepare_project(&project, &api, product, false, false, true)?;
        clear_test_files(&project)?;
        let mut entries = sweep_test_entries(product, &artifacts);
        entries.push((
            "LocalizationEn".to_string(),
            localization_sweep_entry(product, Some(&artifacts)),
        ));
        entries.push((
            "Preview".to_string(),
            preview_test_entry(product, &artifacts),
        ));
        for (suite, source) in &entries {
            write_text(&project.join(format!("{suite}.test.tsx")), source)?;
        }
        let mut product_failures = Vec::new();
        let suites = entries
            .iter()
            .map(|(suite, _)| suite.as_str())
            .collect::<Vec<_>>();
        for values in suite_commands(
            &suites,
            true,
            browser.as_ref(),
            args.filter.as_deref(),
            None,
        ) {
            let result = (|| {
                if let Some(status) = api.child.try_wait()? {
                    bail!("Rust API stopped unexpectedly ({status})");
                }
                let refs = values.iter().map(String::as_str).collect::<Vec<_>>();
                run_in(executable("nsh"), &refs, &project, &environment)
            })();
            if let Err(error) = result {
                product_failures.push(suite_failure(product, &suites, &error));
            }
        }
        let command = format!(
            "cargo xtask ui capture --target {}{}{}",
            product.as_str(),
            args.filter
                .as_deref()
                .map(|filter| format!(
                    " --filter {}",
                    serde_json::to_string(filter).unwrap_or_default()
                ))
                .unwrap_or_default(),
            browser.as_ref().map_or_else(String::new, |browser| format!(
                " --browser {}",
                serde_json::to_string(&browser.executable).unwrap_or_default()
            ))
        );
        let manifest = json!({
            "source": output("git", &["rev-parse", "HEAD"])?,
            "dirty": !output("git", &["status", "--porcelain"])?.is_empty(),
            "host": "web",
            "browser": browser.as_ref().map(|browser| json!({
                "executable": browser.executable,
                "version": browser.version,
            })),
            "product": product.as_str(),
            "command": command,
            "screenshots": screenshots(&artifacts)?,
            "scope": "Explicit Web screenshots against the real Rust API; audio-visual review material, not a CI gate.",
            "failures": product_failures,
        });
        write_json(&artifacts.join("manifest.json"), &manifest)?;
        failures.extend(product_failures);
    }
    api.close()?;
    if failures.is_empty() {
        Ok(())
    } else {
        bail!("UI capture failed:\n{}", failures.join("\n"))
    }
}

pub fn run(args: UiArgs) -> Result<()> {
    match args.command {
        UiCommand::Preview(args) => preview(args),
        UiCommand::Test(args) => tests(args),
        UiCommand::Capture(args) => capture(args),
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
struct CoveragePlan {
    target: Target,
    app: PathBuf,
    args: Vec<String>,
    junit: PathBuf,
    lcov: PathBuf,
    report: PathBuf,
}

fn coverage_plan(target: Target, directory: &Path, base: &Path) -> CoveragePlan {
    let app = base.join("apps").join(target.as_str());
    let junit = directory.join(format!("{}.junit.xml", target.as_str()));
    let lcov = app.join(".nsh/coverage/lcov.info");
    let report = directory.join(format!("{}.lcov.info", target.as_str()));
    CoveragePlan {
        target,
        app,
        args: vec![
            "test".to_string(),
            "App.test.tsx".to_string(),
            "--coverage".to_string(),
            "--junit".to_string(),
            junit.display().to_string(),
        ],
        junit,
        lcov,
        report,
    }
}

fn missing_coverage_reports(plan: &CoveragePlan) -> Vec<String> {
    let mut missing = Vec::new();
    match fs::read_to_string(&plan.lcov) {
        Ok(lcov) if lcov.lines().any(|line| line.starts_with("SF:")) => {}
        Ok(_) => missing.push(format!("coverage records ({})", plan.lcov.display())),
        Err(_) => missing.push(format!("coverage ({})", plan.lcov.display())),
    }
    match fs::read_to_string(&plan.junit) {
        Ok(junit) if junit.contains("<testsuites") => {}
        Ok(_) => missing.push(format!("JUnit records ({})", plan.junit.display())),
        Err(_) => missing.push(format!("JUnit ({})", plan.junit.display())),
    }
    missing
}

pub fn coverage(target: Option<Target>) -> Result<()> {
    let directory = root().join("coverage/ui");
    if directory.exists() {
        fs::remove_dir_all(&directory)?;
    }
    fs::create_dir_all(&directory)?;
    let selected = target.map_or_else(|| Target::ALL.to_vec(), |target| vec![target]);
    let environment = rust_environment()?;
    let mut failures = Vec::new();
    for target in selected {
        let plan = coverage_plan(target, &directory, root());
        if plan.lcov.exists() {
            fs::remove_file(&plan.lcov)?;
        }
        let refs = plan.args.iter().map(String::as_str).collect::<Vec<_>>();
        let run_failure = run_in(executable("nsh"), &refs, &plan.app, &environment).err();
        let missing = missing_coverage_reports(&plan);
        if !missing.is_empty() {
            failures.push(format!(
                "{}: NSH wrote no {}",
                target.as_str(),
                missing.join(" or ")
            ));
        } else {
            match fs::copy(&plan.lcov, &plan.report) {
                Ok(_) => println!(
                    "{} {} reports: {} + {}",
                    if run_failure.is_some() { "✗" } else { "✓" },
                    target.as_str(),
                    plan.report.display(),
                    plan.junit.display()
                ),
                Err(error) => failures.push(format!(
                    "{}: could not collect reports: {error}",
                    target.as_str()
                )),
            }
        }
        if let Some(error) = run_failure {
            failures.push(format!("{}: {error:#}", target.as_str()));
        }
    }
    if failures.is_empty() {
        println!("UI coverage and JUnit reports: {}", directory.display());
        Ok(())
    } else {
        bail!("UI coverage failed:\n{}", failures.join("\n"));
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn write_text_if_changed_skips_identical_content_and_creates_parents() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("nested/generated.txt");

        write_text_if_changed(&path, "same").unwrap();
        let first_modified = fs::metadata(&path).unwrap().modified().unwrap();
        write_text_if_changed(&path, "same").unwrap();
        let second_modified = fs::metadata(&path).unwrap().modified().unwrap();

        assert_eq!(fs::read_to_string(&path).unwrap(), "same");
        assert_eq!(first_modified, second_modified);
    }

    #[test]
    fn copy_file_if_changed_skips_identical_content_and_updates_differences() {
        let dir = tempdir().unwrap();
        let source = dir.path().join("source.txt");
        let destination = dir.path().join("nested/destination.txt");
        fs::write(&source, "first").unwrap();

        copy_file_if_changed(&source, &destination).unwrap();
        let first_modified = fs::metadata(&destination).unwrap().modified().unwrap();
        copy_file_if_changed(&source, &destination).unwrap();
        let second_modified = fs::metadata(&destination).unwrap().modified().unwrap();
        assert_eq!(first_modified, second_modified);

        fs::write(&source, "second").unwrap();
        copy_file_if_changed(&source, &destination).unwrap();
        assert_eq!(fs::read_to_string(&destination).unwrap(), "second");
    }

    #[test]
    fn suite_selection_preserves_defaults_deduplicates_and_validates() {
        let desktop = vec![
            ("Business".into(), "".into()),
            ("Pages".into(), "".into()),
            ("SharedCore".into(), "".into()),
        ];
        let mobile = vec![
            ("Pages".into(), "".into()),
            ("SharedBusiness".into(), "".into()),
        ];
        assert_eq!(
            select_suite_entries(std::slice::from_ref(&desktop), &[]).unwrap(),
            vec![desktop.clone()]
        );
        assert_eq!(
            select_suite_entries(std::slice::from_ref(&desktop), &["Pages".into()]).unwrap(),
            vec![vec![("Pages".into(), "".into())]]
        );
        assert_eq!(
            select_suite_entries(
                std::slice::from_ref(&desktop),
                &["Pages".into(), "Pages".into(), "Business".into()]
            )
            .unwrap(),
            vec![vec![
                ("Business".into(), "".into()),
                ("Pages".into(), "".into())
            ]]
        );
        let products = selected_products("test", Some(UiTarget::DesktopTv)).unwrap();
        let generated = products
            .iter()
            .enumerate()
            .map(|(index, product)| {
                let mut entries = vec![
                    ("Pages".into(), pages_test_entry(*product)),
                    (
                        "LocalizationEn".into(),
                        localization_sweep_entry(*product, None),
                    ),
                ];
                entries.insert(0, ("Business".into(), business_test_entry(*product)));
                entries.extend(shared_test_entries(*product, index == 0));
                entries
            })
            .collect::<Vec<_>>();
        let selected = select_suite_entries(&generated, &["SharedCore".into()]).unwrap();
        assert_eq!(
            selected
                .iter()
                .flatten()
                .filter(|(name, _)| name == "SharedCore")
                .count(),
            1
        );
        assert!(selected[1].is_empty());
        assert!(select_suite_entries(&[mobile], &["SharedBusiness".into()]).unwrap()[0].len() == 1);
        assert!(select_suite_entries(&[desktop], &["typo".into()]).is_err());
    }

    #[test]
    fn review_manifest_default_command_has_no_suite() {
        assert_eq!(
            ui_test_command(Target::Desktop, None, &[]),
            "cargo xtask ui test --target desktop"
        );
    }

    #[test]
    fn review_manifest_filter_only_keeps_json_encoding() {
        assert_eq!(
            ui_test_command(Target::Desktop, Some("case \"name\""), &[]),
            "cargo xtask ui test --target desktop --filter \"case \\\"name\\\"\""
        );
    }

    #[test]
    fn review_manifest_desktop_command_preserves_suites_and_filter() {
        let command = ui_test_command(
            Target::Desktop,
            Some("case \"name\""),
            &["SharedCore".into(), "SharedCore".into()],
        );
        let manifest = json!({ "product": "desktop", "command": command });
        assert_eq!(
            manifest["command"],
            "cargo xtask ui test --target desktop --filter \"case \\\"name\\\"\" --suite \"SharedCore\" --suite \"SharedCore\""
        );
    }

    #[test]
    fn review_empty_products_are_prepared_before_data_and_api_gates() {
        // Check the real orchestration without starting an API or touching repository artifacts.
        let source = include_str!("ui.rs");
        let body = source
            .split_once("fn tests(args: UiTestArgs) -> Result<()> {")
            .unwrap()
            .1
            .split_once("\nfn ")
            .unwrap()
            .0;
        let validation = body.find("select_suite_entries(").unwrap();
        let preparation = body.find("prepare_test_artifacts(").unwrap();
        let data_reset = body.find("prepare_run_data(").unwrap();
        let api_start = body.find("start_core_api(").unwrap();
        assert!(validation < preparation, "validate before artifact cleanup");
        assert!(
            preparation < data_reset,
            "empty products must be prepared before data reset can fail"
        );
        assert!(
            preparation < api_start,
            "empty products must be prepared before API startup can fail"
        );
        let running = &body[api_start..];
        let skip = running.find("continue;").unwrap();
        let preparation = running.find("prepare_test_artifacts(").unwrap();
        assert!(
            skip < preparation,
            "empty products must skip repeated preparation"
        );
    }

    #[test]
    fn review_manifest_empty_product_clears_only_its_artifacts_and_tests() {
        let dir = tempdir().unwrap();
        let project = dir.path().join("project/tv");
        let artifacts = dir.path().join("artifacts/tv");
        let other = dir.path().join("artifacts/mobile");
        fs::create_dir_all(&project).unwrap();
        fs::create_dir_all(&artifacts).unwrap();
        fs::create_dir_all(&other).unwrap();
        fs::write(project.join("Old.test.tsx"), "old test").unwrap();
        fs::write(project.join("App.tsx"), "keep app").unwrap();
        fs::write(artifacts.join("old.png"), "old screenshot").unwrap();
        fs::write(artifacts.join("manifest.json"), "old manifest").unwrap();
        fs::write(other.join("old.png"), "keep screenshot").unwrap();
        let command = ui_test_command(Target::Tv, Some("case \"name\""), &["SharedCore".into()]);
        prepare_test_artifacts(&project, &artifacts, Target::Tv, &command, true).unwrap();
        assert!(!artifacts.join("old.png").exists());
        assert!(!project.join("Old.test.tsx").exists());
        assert_eq!(
            fs::read_to_string(project.join("App.tsx")).unwrap(),
            "keep app"
        );
        assert_eq!(
            fs::read_to_string(other.join("old.png")).unwrap(),
            "keep screenshot"
        );
        let manifest = read_json(&artifacts.join("manifest.json")).unwrap();
        assert_eq!(manifest["host"], "not-run");
        assert_eq!(manifest["product"], "tv");
        assert_eq!(manifest["command"], command);
        assert_eq!(manifest["skipped"], true);
        assert_eq!(manifest["reason"], "No selected suites for this product");
        for field in ["suites", "screenshots", "failures"] {
            assert_eq!(manifest[field], json!([]));
        }
        assert_eq!(fs::read_dir(&artifacts).unwrap().count(), 1);
        // A never-generated product also gets an explicit not-run manifest.
        fs::remove_dir_all(&project).unwrap();
        prepare_test_artifacts(&project, &artifacts, Target::Tv, &command, true).unwrap();
        assert!(!project.exists());
        assert_eq!(
            read_json(&artifacts.join("manifest.json")).unwrap()["host"],
            "not-run"
        );
    }

    #[test]
    fn targets_are_product_layouts_only() {
        assert_eq!(
            selected_products("preview", None).unwrap(),
            vec![Target::Desktop]
        );
        assert_eq!(
            selected_products("test", None).unwrap(),
            vec![Target::Desktop, Target::Tv, Target::Mobile]
        );
        assert!(selected_products("preview", Some(UiTarget::All)).is_err());
        assert_eq!(
            selected_products("test", Some(UiTarget::Tv)).unwrap(),
            vec![Target::Tv]
        );
        assert_eq!(
            selected_products("test", Some(UiTarget::DesktopTv)).unwrap(),
            vec![Target::Desktop, Target::Tv]
        );
        assert!(selected_products("preview", Some(UiTarget::DesktopTv)).is_err());
    }

    #[test]
    fn desktop_tv_registers_shared_suite_once_and_excludes_mobile() {
        let products = selected_products("test", Some(UiTarget::DesktopTv)).unwrap();
        let shared_core_count = products
            .iter()
            .enumerate()
            .flat_map(|(index, product)| shared_test_entries(*product, index == 0))
            .filter(|(suite, _)| suite == "SharedCore")
            .count();
        assert_eq!(shared_core_count, 1);
        assert!(!products.contains(&Target::Mobile));
    }

    #[test]
    fn mobile_suites_mount_production_pages_and_record_the_web_host() {
        assert_eq!(
            selected_products("test", Some(UiTarget::Mobile)).unwrap(),
            vec![Target::Mobile]
        );
        let source = page_entry("http://127.0.0.1:8798", Target::Mobile);
        assert!(source.contains("packages/app/src/mobile/index.ts"));
        assert!(!source.contains("src/desktop/") && !source.contains("src/tv/"));
        assert!(pages_test_entry(Target::Mobile).contains("registerMobileTests"));
        assert!(localization_sweep_entry(Target::Mobile, None).contains("locale: 'en-US'"));
        assert!(artifacts_directory("test", Target::Mobile).ends_with("artifacts/ui/web/mobile"));
        let shared = shared_test_entries(Target::Mobile, true);
        assert_eq!(shared.len(), 1);
        assert_eq!(shared[0].0, "SharedBusiness");
        assert!(!shared[0].1.contains("SuitePreview"));
        assert_eq!(
            suite_groups(&["Pages", "LocalizationEn", "SharedBusiness"], true),
            vec![
                (false, vec!["SharedBusiness"]),
                (true, vec!["Pages", "LocalizationEn"])
            ]
        );
        let preview = preview_test_entry(Target::Mobile, Path::new("/tmp/mobile"));
        assert!(preview.contains("id:mobile-phone-shell"));
        assert!(preview.contains("id:mobile-preview-components"));
        assert!(preview.contains("id:mobile-board"));
        assert!(!preview.contains("id:preview-product-tv"));
        assert!(shared_test_entries(Target::Mobile, false).is_empty());
    }

    #[test]
    fn generated_entries_use_relative_product_imports() {
        let page = page_entry("http://127.0.0.1:1", Target::Desktop);
        assert!(page.contains("../../../../packages/app/src/desktop/index.ts"));
        assert!(page.contains("../../../../packages/core-client/src/index.ts"));
        assert!(!page.contains("@hongguo/"));
        let preview = preview_entry("http://127.0.0.1:1", Target::Tv, true, true);
        assert!(
            preview.contains("ThemeScope tokens={{'text-control': '14px'}}"),
            "{preview}"
        );
        assert!(preview.contains("../../../../packages/ui/dev/BusinessGallery.tsx"));
        let mobile_preview = preview_entry("http://127.0.0.1:1", Target::Mobile, false, false);
        assert!(
            mobile_preview.contains("testID=\"mobile-phone-shell\""),
            "{mobile_preview}"
        );
        assert!(
            mobile_preview.contains("testID=\"mobile-phone-status\""),
            "{mobile_preview}"
        );
        assert!(
            mobile_preview.contains("testID=\"mobile-phone-home-indicator\""),
            "{mobile_preview}"
        );
        assert!(
            mobile_preview.contains("testID=\"mobile-preview-components\""),
            "{mobile_preview}"
        );
        assert!(mobile_preview.contains("../../../../packages/ui/dev/MobileBoard.tsx"));
        assert!(mobile_preview.contains("<MobileBoard />"));
        assert!(preview.contains("../../../../packages/app/test/TargetApp.tsx"));
        assert!(preview.contains("../../../../packages/app/test/updates-mock.ts"));
        assert!(preview.contains("signal<'desktop'|'tv'|'mobile'>('tv')"));
        assert!(preview.contains("import { PreviewRemote } from './preview-remote.tsx';"));
        assert!(preview.contains("createUpdateMock(props.target)"));
        assert!(preview.contains("updates={mock.adapter}"));
        assert!(!preview.contains("preview-update-reset"));
        assert!(!preview.contains("preview-update-fail"));
        assert!(!preview.contains("模拟失败"));
        assert!(!preview.contains("重置更新"));
        assert!(
            preview.contains(
                "subscribePlayerCommands={(receive) => host.on('player-command', receive)}"
            )
        );
        assert!(preview.contains("<If when={product() === 'tv'}>"));
        let plain_preview = preview_entry("http://127.0.0.1:1", Target::Desktop, false, false);
        assert!(!plain_preview.contains("PreviewRemote"));
        assert!(!plain_preview.contains("subscribePlayerCommands"));
        assert!(!plain_preview.contains("createUpdateMock"));
        assert!(!plain_preview.contains("updates-mock"));
        assert!(!plain_preview.contains("updates={mock.adapter}"));
        assert!(!plain_preview.contains("preview-update-reset"));
        assert!(!plain_preview.contains("preview-update-fail"));
        assert!(!preview.contains("@hongguo/"));
        for (_, source) in shared_test_entries(Target::Desktop, true) {
            assert!(!source.contains("@hongguo/"));
        }
        for (_, source) in shared_test_entries(Target::Tv, true) {
            assert!(!source.contains("@hongguo/"));
        }
        let shared = shared_test_entries(Target::Desktop, true);
        let localization = shared
            .iter()
            .find(|(name, _)| name == "SharedLocalization")
            .expect("SharedLocalization entry");
        assert!(
            localization
                .1
                .contains("registerLocalizationTests('desktop', './App.tsx', 'shared')"),
            "{}",
            localization.1
        );
        for product in [Target::Desktop, Target::Tv] {
            let entries = shared_test_entries(product, true);
            let application = entries
                .iter()
                .find(|(name, _)| name == "SharedApplication")
                .expect("SharedApplication entry")
                .1
                .clone();
            assert!(
                application.contains(&format!(
                    "registerCalendarHostTests('./App.tsx', undefined, 'headless', '{}')",
                    product.as_str()
                )),
                "{application}"
            );
            assert!(
                application.contains(&format!(
                    "registerUnknownFieldsTests('{}', './App.tsx', 'shared')",
                    product.as_str()
                )),
                "{application}"
            );
            let core = entries
                .iter()
                .find(|(name, _)| name == "SharedCore")
                .expect("SharedCore entry")
                .1
                .clone();
            assert!(core.contains("registerBusinessTests();"), "{core}");
            assert!(
                core.contains("registerControlPreviewTests('./SuitePreview.tsx', 'shared');"),
                "{core}"
            );
            let browsing = entries
                .iter()
                .find(|(name, _)| name == "SharedBrowsing")
                .expect("SharedBrowsing entry")
                .1
                .clone();
            if product == Target::Tv {
                assert!(
                    browsing.contains("registerTvCollectionTests('./SuitePreview.tsx', 'shared');"),
                    "{browsing}"
                );
            } else {
                assert!(
                    !browsing.contains("registerTvCollectionTests"),
                    "{browsing}"
                );
            }
        }
        let business = business_test_entry(Target::Tv);
        assert!(business.contains("registerFocusTests('./Focus.tsx','tv')"));
        assert!(!business.contains("@hongguo/"));
        let sweep = localization_sweep_entry(Target::Desktop, Some(Path::new("/tmp/out")));
        assert!(sweep.contains("registerLocalizationSweep('desktop', './App.tsx', \"/tmp/out\")"));
        assert!(!sweep.contains("@hongguo/"));
        let headless_sweep = localization_sweep_entry(Target::Desktop, None);
        assert!(
            headless_sweep.contains("registerLocalizationSweep('desktop', './App.tsx', undefined)")
        );
        for (name, source) in sweep_test_entries(Target::Tv, Path::new("/tmp/out")) {
            let module = if name == "Startup" {
                "../../../../packages/app/test/startup-screen.tsx"
            } else {
                "../../../../packages/app/test/visual-sweep.tsx"
            };
            assert!(source.contains(module), "{name}");
        }
    }

    #[test]
    fn headless_entries_keep_pages_without_capture_matrices() {
        for product in [Target::Desktop, Target::Tv] {
            assert!(business_test_entry(product).contains("registerDateChoiceTests"));
            assert!(pages_test_entry(product).contains("undefined"));
            let entries = shared_test_entries(product, true);
            let names = entries
                .iter()
                .map(|(name, _)| name.as_str())
                .collect::<Vec<_>>();
            assert!(names.contains(&"SharedCore"));
            assert!(names.contains(&"SharedLocalization"));
            if product == Target::Tv {
                let layout = entries
                    .iter()
                    .find(|(name, _)| name == "SharedLayout")
                    .expect("TV layout contract");
                assert!(
                    layout
                        .1
                        .contains("registerLayoutContractTests('./App.tsx', 'shared')")
                );
            } else {
                assert!(!names.contains(&"SharedLayout"));
            }
        }
        assert!(
            !shared_test_entries(Target::Desktop, false)
                .iter()
                .any(|(name, _)| name == "SharedCore")
        );
        let tv = shared_test_entries(Target::Tv, true);
        let sources = tv
            .iter()
            .map(|(_, source)| source.as_str())
            .collect::<Vec<_>>()
            .join("\n");
        for name in [
            "registerUpdateTests",
            "registerCalendarBackTests",
            "registerCalendarTests",
            "registerCategoryTests",
            "registerRankingsTests",
            "registerLibraryLifecycleTests",
            "registerNativeStartupTests",
            "registerDiagnosticsTests",
            "registerPlaybackTests",
            "registerWatchStatisticsTests",
            "registerLibraryTests",
            "registerSeasonsTests",
            "registerSeasonDetailTests",
            "registerNotificationsStateTests",
            "registerReservationStateTests",
            "registerCalendarHostTests",
            "registerUnknownFieldsTests",
            "registerBusinessTests",
            "registerControlPreviewTests",
            "registerTvCollectionTests",
        ] {
            assert_eq!(sources.matches(&format!("{name}(")).count(), 1, "{name}");
        }
        assert!(
            shared_test_entries(Target::Desktop, true)
                .iter()
                .any(|(name, _)| name == "SharedCore")
        );
    }

    #[test]
    fn samples_mount_real_components_with_explicit_targets() {
        let fixtures = [
            ("Focus.tsx", "FocusCompositions", "FocusCompositions"),
            ("Dates.tsx", "CalendarChoices", "CalendarChoices"),
            ("Seasons.tsx", "SeasonChoices", "SeasonChoices"),
            ("Rankings.tsx", "RankingRows", "RankingRows"),
            ("Remote.tsx", "RemoteCompositions", "RemoteCompositions"),
        ];
        for product in [Target::Desktop, Target::Tv, Target::Mobile] {
            let samples = sample_entries(product);
            assert_eq!(samples.len(), fixtures.len());
            for ((name, source), (expected_file, component, module)) in
                samples.into_iter().zip(fixtures)
            {
                assert_eq!(name, expected_file);
                assert_eq!(
                    source,
                    format!(
                        "import {{mount}} from 'nsh';\nimport {{{component}}} from '../../../../packages/ui/dev/{module}.tsx';\nmount(() => <{component} target=\"{}\" />);\n",
                        product.as_str()
                    ),
                    "{name}"
                );
                assert!(!source.contains("UiTarget"), "{name}: {source}");
                assert!(!source.contains("packages/ui/src/"), "{name}: {source}");
                assert!(!source.contains("@hongguo/"), "{name}: {source}");
            }
        }
    }

    #[test]
    fn account_presentation_entries_mount_concrete_presenters() {
        let entries = account_presentation_entries();
        assert_eq!(entries.len(), 2);
        for ((name, source), (file, component)) in entries.into_iter().zip([
            (
                "AccountPresentationDesktop.tsx",
                "DesktopAccountPresentationStateFixture",
            ),
            (
                "AccountPresentationTv.tsx",
                "TvAccountPresentationStateFixture",
            ),
        ]) {
            assert_eq!(name, file);
            assert!(source.contains("../../../../packages/app/test/AccountPresentationState"));
            assert!(source.contains(&format!("mount({component});")));
            assert!(!source.contains("UiTarget"));
        }
    }

    #[test]
    fn ui_environment_points_the_generated_host_at_the_harness_target() {
        let mut environment = vec![("CARGO_TARGET_DIR".to_string(), "/tmp/old".to_string())];
        harness_target_environment(&mut environment);
        let target = crate::process::env_get(&environment, "CARGO_TARGET_DIR").unwrap();
        assert_eq!(
            target,
            root().join("apps/harness/target").display().to_string()
        );
        assert_eq!(
            environment
                .iter()
                .filter(|(key, _)| key == "CARGO_TARGET_DIR")
                .count(),
            1
        );
    }

    #[test]
    fn merged_failures_name_product_and_every_affected_suite() {
        let message = suite_failure(
            Target::Tv,
            &["Business", "Pages"],
            &anyhow::anyhow!("exit 1"),
        );
        assert!(message.contains("tv"), "{message}");
        assert!(
            message.contains("Business") && message.contains("Pages"),
            "{message}"
        );
        assert!(message.contains("exit 1"), "{message}");
    }

    #[test]
    fn merged_test_commands_keep_all_suites_filter_and_jobs() {
        let suites = ["Business", "Pages", "LocalizationEn", "SharedBusiness"];
        let commands = suite_commands(&suites, false, None, Some("a filter"), Some(3));
        assert_eq!(commands.len(), 1, "one NSH invocation per product");
        assert_eq!(
            commands[0],
            vec![
                "test",
                "Business.test.tsx",
                "Pages.test.tsx",
                "LocalizationEn.test.tsx",
                "SharedBusiness.test.tsx",
                "--jobs",
                "3",
                "--filter",
                "a filter",
            ]
        );
        assert!(suite_commands(&[], false, None, None, None).is_empty());
    }

    #[test]
    fn merged_mobile_commands_split_pure_state_from_web_and_only_headless_gets_jobs() {
        let commands = suite_commands(
            &["Pages", "LocalizationEn", "SharedBusiness"],
            true,
            None,
            Some("a filter"),
            Some(3),
        );
        assert_eq!(
            commands.len(),
            2,
            "Mobile needs one headless and one Web group"
        );
        assert_eq!(
            commands[0],
            vec![
                "test",
                "SharedBusiness.test.tsx",
                "--jobs",
                "3",
                "--filter",
                "a filter"
            ]
        );
        assert_eq!(
            commands[1],
            vec![
                "test",
                "Pages.test.tsx",
                "LocalizationEn.test.tsx",
                "--target",
                "web",
                "--filter",
                "a filter"
            ]
        );
    }

    #[test]
    fn mobile_group_records_and_failures_keep_host_input_and_status_isolated() {
        let suites = ["Pages", "LocalizationEn", "SharedBusiness"];
        for failed_web in [false, true] {
            let mut records = Vec::new();
            let mut failures = Vec::new();
            for (web, group_suites) in suite_groups(&suites, true) {
                let passed = web != failed_web;
                records.extend(suite_records(&group_suites, web, passed));
                if !passed {
                    failures.push(suite_failure(
                        Target::Mobile,
                        &group_suites,
                        &anyhow::anyhow!("exit 1"),
                    ));
                }
            }
            assert_eq!(records.len(), 3);
            let business = records
                .iter()
                .find(|record| record["suite"] == "SharedBusiness")
                .unwrap();
            assert_eq!(business["host"], "headless");
            assert_eq!(business["input"], "test API");
            assert_eq!(
                business["data"],
                "pure state and explicit boundary fixtures"
            );
            assert_eq!(business["passed"], failed_web);
            for suite in ["Pages", "LocalizationEn"] {
                let record = records
                    .iter()
                    .find(|record| record["suite"] == suite)
                    .unwrap();
                assert_eq!(record["host"], "web");
                assert_eq!(record["input"], "trusted browser pointer");
                assert_eq!(record["passed"], !failed_web);
            }
            assert_eq!(failures.len(), 1);
            assert!(failures[0].contains("mobile"));
            assert!(failures[0].contains("exit 1"));
            assert_eq!(failures[0].contains("SharedBusiness"), !failed_web);
            assert_eq!(failures[0].contains("Pages"), failed_web);
            assert_eq!(failures[0].contains("LocalizationEn"), failed_web);
        }
    }

    #[test]
    fn merged_mobile_state_only_command_stays_headless_without_an_empty_web_run() {
        assert_eq!(
            suite_commands(&["SharedBusiness"], true, None, None, Some(2)),
            vec![vec!["test", "SharedBusiness.test.tsx", "--jobs", "2"]]
        );
        assert_eq!(
            suite_commands(&["Pages", "LocalizationEn"], true, None, None, Some(2)),
            vec![vec![
                "test",
                "Pages.test.tsx",
                "LocalizationEn.test.tsx",
                "--target",
                "web"
            ]]
        );
    }

    #[test]
    fn merged_desktop_tv_commands_keep_one_headless_group_per_product() {
        for product in [Target::Desktop, Target::Tv] {
            let mut entries = vec![
                ("Business".to_string(), business_test_entry(product)),
                ("Pages".to_string(), pages_test_entry(product)),
                (
                    "LocalizationEn".to_string(),
                    localization_sweep_entry(product, None),
                ),
            ];
            entries.extend(shared_test_entries(product, true));
            let suites = entries
                .iter()
                .map(|(suite, _)| suite.as_str())
                .collect::<Vec<_>>();
            let commands = suite_commands(&suites, false, None, Some("layout"), Some(2));
            assert_eq!(commands.len(), 1, "{product:?} needs one headless group");
            assert_eq!(commands[0].len(), suites.len() + 5);
            assert_eq!(
                &commands[0][commands[0].len() - 4..],
                ["--jobs", "2", "--filter", "layout"]
            );
            assert!(!commands[0].iter().any(|arg| arg == "--target"));
            for suite in suites {
                assert!(commands[0].contains(&format!("{suite}.test.tsx")));
            }
        }
    }

    #[test]
    fn merged_capture_commands_keep_paths_and_explicit_browser() {
        let browser = SelectedBrowser {
            executable: "/path/Google Chrome".to_string(),
            version: "Chrome 1".to_string(),
        };
        for product in [Target::Desktop, Target::Tv, Target::Mobile] {
            let mut entries = sweep_test_entries(product, Path::new("/tmp/capture"));
            entries.push(("LocalizationEn".into(), String::new()));
            entries.push(("Preview".into(), String::new()));
            let suites = entries
                .iter()
                .map(|(suite, _)| suite.as_str())
                .collect::<Vec<_>>();
            let commands = suite_commands(&suites, true, Some(&browser), Some("capture"), Some(4));
            assert_eq!(commands.len(), 1, "one Web invocation for {product:?}");
            let mut expected = vec!["test".to_string()];
            expected.extend(suites.iter().map(|suite| format!("{suite}.test.tsx")));
            expected.extend(
                [
                    "--target",
                    "web",
                    "--browser",
                    "/path/Google Chrome",
                    "--filter",
                    "capture",
                ]
                .map(String::from),
            );
            assert_eq!(commands[0], expected);
        }
    }

    #[test]
    fn suite_arguments_keep_browser_and_headless_modes_separate() {
        let browser = SelectedBrowser {
            executable: "/opt/chrome".to_string(),
            version: "Chrome 1".to_string(),
        };
        let browser_args = suite_args("Pages-light", true, Some(&browser), Some("x"), Some(4));
        assert_eq!(
            browser_args,
            vec![
                "test",
                "Pages-light.test.tsx",
                "--target",
                "web",
                "--browser",
                "/opt/chrome",
                "--filter",
                "x"
            ]
        );
        let headless = suite_args("SharedBrowsing", false, Some(&browser), None, Some(4));
        assert_eq!(
            headless,
            vec!["test", "SharedBrowsing.test.tsx", "--jobs", "4"]
        );
        let spaced = SelectedBrowser {
            executable: "/path/Google Chrome for Testing".to_string(),
            version: "Chrome 1".to_string(),
        };
        let spaced_args = suite_args("Pages-light", true, Some(&spaced), None, None);
        assert!(
            spaced_args.contains(&"/path/Google Chrome for Testing".to_string()),
            "{spaced_args:?}"
        );
    }

    #[test]
    fn coverage_plan_matches_report_paths() {
        let dir = tempdir().unwrap();
        let plan = coverage_plan(Target::Desktop, &dir.path().join("coverage/ui"), dir.path());
        assert_eq!(plan.junit, dir.path().join("coverage/ui/desktop.junit.xml"));
        assert_eq!(
            plan.lcov,
            dir.path().join("apps/desktop/.nsh/coverage/lcov.info")
        );
        assert_eq!(
            plan.report,
            dir.path().join("coverage/ui/desktop.lcov.info")
        );
        assert_eq!(plan.args[0], "test");
        assert!(plan.args.contains(&"--coverage".to_string()));
    }

    #[test]
    fn coverage_requires_source_records_and_a_junit_report() {
        let dir = tempdir().unwrap();
        let base = dir.path();
        let plan = coverage_plan(Target::Harness, &base.join("coverage/ui"), base);
        fs::create_dir_all(plan.lcov.parent().unwrap()).unwrap();
        fs::create_dir_all(plan.junit.parent().unwrap()).unwrap();
        let missing = missing_coverage_reports(&plan);
        assert_eq!(missing.len(), 2, "{missing:?}");
        assert!(missing[0].contains("coverage ("), "{missing:?}");
        assert!(missing[1].contains("JUnit ("), "{missing:?}");

        fs::write(&plan.lcov, "TN:\nSF:harness.tsx\n").unwrap();
        fs::write(&plan.junit, "<testsuites name=\"harness\"/>").unwrap();
        assert!(missing_coverage_reports(&plan).is_empty());

        fs::write(&plan.lcov, "TN:\n").unwrap();
        let missing = missing_coverage_reports(&plan);
        assert_eq!(missing.len(), 1, "{missing:?}");
        assert!(missing[0].contains("coverage records"), "{missing:?}");

        fs::write(&plan.lcov, "SF:harness.tsx\n").unwrap();
        fs::write(&plan.junit, "").unwrap();
        let missing = missing_coverage_reports(&plan);
        assert_eq!(missing.len(), 1, "{missing:?}");
        assert!(missing[0].contains("JUnit records"), "{missing:?}");
    }

    #[test]
    fn sweep_entries_split_by_viewport_and_appearance() {
        let desktop = sweep_test_entries(Target::Desktop, Path::new("/tmp/artifacts"));
        let names = desktop
            .iter()
            .map(|(name, _)| name.as_str())
            .collect::<Vec<_>>();
        assert_eq!(
            names,
            vec![
                "Pages-1180-light",
                "Pages-1180-dark",
                "Pages-1440-light",
                "Pages-1440-dark"
            ]
        );
        for (name, source) in &desktop {
            let mut parts = name.split('-');
            assert_eq!(parts.next(), Some("Pages"));
            let width = parts.next().unwrap();
            let scheme = parts.next().unwrap();
            assert!(source.contains("registerDesktopVisualSweep"), "{name}");
            assert!(source.contains(&format!("width: {width}")), "{name}");
            assert!(
                source.contains(&format!("colorScheme: '{scheme}'")),
                "{name}"
            );
            assert!(source.contains("\"/tmp/artifacts\""), "{name}");
        }
        let tv = sweep_test_entries(Target::Tv, Path::new("/tmp/artifacts"));
        assert_eq!(
            tv.iter().map(|(name, _)| name.as_str()).collect::<Vec<_>>(),
            vec!["Pages-light", "Pages-dark", "Startup"]
        );
        for (name, source) in tv.iter().filter(|(name, _)| name.starts_with("Pages-")) {
            let scheme = name.strip_prefix("Pages-").unwrap();
            assert!(source.contains("registerVisualSweep"), "{name}");
            assert!(source.contains(&format!("scheme: '{scheme}'")), "{name}");
        }
        let startup = &tv.iter().find(|(name, _)| name == "Startup").unwrap().1;
        assert!(
            startup
                .contains("registerTvStartupScreenTests('./SuitePreview.tsx', \"/tmp/artifacts\")")
        );
    }

    #[test]
    fn preview_entries_are_generated_for_the_requested_layout() {
        let tv = preview_test_entry(Target::Tv, Path::new("/tmp/artifacts"));
        assert!(tv.contains("id:app-tv"));
        assert!(tv.contains("id:preview-product-desktop"));
        let page = serde_json::to_string(
            &Path::new("/tmp/artifacts")
                .join("preview-page-dark.png")
                .display()
                .to_string(),
        )
        .expect("screenshot path");
        assert!(tv.contains(&page), "{tv}");
        let desktop = preview_test_entry(Target::Desktop, Path::new("/tmp/artifacts"));
        assert!(desktop.contains("id:app-desktop"));
        assert!(desktop.contains("id:preview-product-tv"));
    }

    #[test]
    fn copied_suite_preview_keeps_package_paths_valid() {
        let source = "import { TitleBar } from '../../packages/app/src/desktop/index';\nimport logo from './assets/logo.png';\n";
        let rewritten = harness_preview_source(source);
        assert!(rewritten.contains("from '../../../../packages/app/src/desktop/index'"));
        assert!(rewritten.contains("from './assets/logo.png'"));
    }
}
