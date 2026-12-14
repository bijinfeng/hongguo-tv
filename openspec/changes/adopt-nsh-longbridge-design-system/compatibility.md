# 官方组件兼容性门槛

状态：**当前使用 NSH 0.9.0；2026-12-10 完成接入（分支 `feat/nsh-0.9-design-system`，PR #85，rebase 到 `master` `bdc9b78` 之上）：三端 check/build、工具与 Rust 测试通过（手写组件迁移补齐后按阶段分次复跑，见下文验证段），单次 `pnpm verify` 未取得；`pnpm security` 的 Rust 侧通过，JS `pnpm audit` 因 `apps/site` 的 `css-what` 告警退出 1，与升级无关。`nsh-testing 0.9.0` 在 wasm32 下编译失败：其 `hit_pointer_for`（#5072 引入）无条件调用仅为非 wasm 编译的 `Screen::chain`，Web（wasm32）运行时编译失败，故**任何 Web 宿主（`ui:preview` 与 `ui:test --target web`）在 0.9.0 下都不可用**（比仅「浏览器截图套件不可运行」范围更大）。已用根 `.cargo/config.toml` 把 25 个 crates.io `nsh-*` 全量 pin 到上游修复提交 `4a665bc`（PR #5115，尚未发版）解除，`ui:preview` 已实测启动并 HTTP 200，`ui:test` 已复跑通过（83 项：39 通过、0 失败、44 跳过；desktop 71 张、tv 57 张截图，`failures: []`）。`pnpm ui:test` 的 headless 行为套件（`Business`／`Shared*`，不经 Web 运行时）不受影响。0.9 另带来两处运行行为变化：`AlertDialog` 遮罩不再让按压穿透，对话框内输入框按 Escape 关闭对话框；本仓已按各自 owner 修好。官方裸组件 `AlertDialog` 默认取消焦点、`Select` 禁用后提交与 `DataTable` 焦点在 0.9 下尚未重测，前一版结论不自动外推。最终迁移尚未归档。** 图标包使用官方 0.2.3，不维护 fork，不修改 NSH 或 Longbridge 上游。真实宿主证据与剩余项统一见 [功能台账](../../../docs/feature-ledger.md#基础组件还原)。

## 已核对的版本

| 对象              | 实际来源                                                                                                      |
| ----------------- | ------------------------------------------------------------------------------------------------------------- |
| 仓库 CLI          | `.nsh-version` = `0.9.0`；本地 CLI `nsh 0.9.0 (24aaed6)`                                                      |
| NSH release       | tag `v0.9.0` → `24aaed6`                                                                                      |
| Android embedding | `nsh-embed-android.zip` SHA-256 `aee36e3f63a01d04aee601e3437a744e6c2cc01aa27a85eaaf7c224f50f1e818`，由 `tooling/tv-toolchain.json` 固定 |
| 官方组件库        | Longbridge `a430e34fc24ef80eb630e0f2afe8a5a75974e771`，NSH 0.9 兼容提交                                        |
| 官方组件库 API    | `nsh-core` / `nsh-base` `0.9`；`Button`、`Input`、`Select`、`Dialog` 可在 NSH 0.9 上编译                      |
| 官方图标包        | `nsh-icon`／`nsh-icon-lucide` `0.2.3`，crates.io 发布；来源 commit `9fe25cd866122ad509f1ce94067c9c8b667d7f0a` |

官方组件库 `a430e34f` 已支持 NSH 0.9，含此前 `main` 上未正式发布的 `Dialog.autoFocus`；原先为规避 NSH 0.8.1 缺失该方法而锁定 `b159552` 的理由已解除。仍不修改上游源码。

## NSH 0.9.0 接入（2026-12-10）

2026-12-10 把 `.nsh-version` 升到 `0.9.0`：`pnpm deps:pin` 重生成根 `.cargo/config.toml`，根 `Cargo.toml` 的 `nsh-base`／`nsh-core`／`nsh-engine` 为 `=0.9.0`、`nsh-longbridge` rev 更新为 `a430e34f`，三端 `nsh.json`／`nsh.lock` 同步来源，`tooling/tv-toolchain.json` 固定 `nsh 0.9.0`／commit／embedding。本仓手写包装中，`Empty`（`display.tsx`）与 `Accordion`（`overlay.tsx`）删除，调用点改用官方复合组件；`Disclosure`（`overlay.tsx`）不再是手写展开实现，改为官方 `Accordion` 上的单节业务组合；`Notice`／`InlineStatus`（`display.tsx`）改用官方 `Alert`／`AlertTitle`／`AlertDescription`／`AlertAction`，`SidePanel`（`overlay.tsx`）改用官方 `Sheet`／`SheetContent`／`SheetHeader`／`SheetTitle`／`SheetFooter`；`foundation.ts` 字号 token `font-size-*` 改名 `text-control-*`。

接入改动随后 rebase 到 `master`（`bdc9b78`）：该轮 `master` 已由 #84 重写 `Calendar`／`Rankings` 并删除 `Radar` 页，故 `Radar.tsx` 的 `Empty` 迁移整条废弃（页面已不存在），`Rankings.tsx` 的 `Empty` 迁移落进 #84 新抽出的 `state()`，`Calendar.tsx` 的自动合并结果与手写迁移一致。

### wasm32 缺陷与临时 pin（待上游发版后移除）

`nsh-testing 0.9.0` 的 `hit_pointer_for`（#5072 引入）无条件调用 `Screen::chain`，而 `chain` 仍为 `#[cfg(not(target_arch = "wasm32"))]`，故该 crate 在 wasm32 下 `error[E0599]`，**任何 Web 宿主都构建不了**：`ui:preview`（`nsh run Preview.tsx --target web`）与 `ui:test --target web` 都在编译 `nsh-platform-web` → `nsh-testing` 时失败。上游 `main` 已修（PR #5115，提交 `4a665bc457510b87f1aeff0ab7d3489ac2c5853f`，相对 `v0.9.0` 只删该行 `#[cfg]`），但尚未发版（crates.io／rsproxy 最新仍 0.9.0，无 0.9.1）。

上述修复提交被临时 pin 在根 `.cargo/config.toml`。因上游 crates 是一个 workspace、彼此用 path 依赖，只 patch 单个 `nsh-testing` 会在 wasm32 下编出**第二份** `nsh-core`／`nsh-dev` 并报 `E0308`（实测），所以 `tooling/src/nsh-pin.mjs` 对命中 `wasmFixes` 的版本把 25 个 crates.io `nsh-*` **全量** pin 到该 `rev`。这与文件其余部分一致：pin 仍是 `.nsh-version` 的纯函数，例外只有这张按版本键控的表，`.nsh-version` 一移过 0.9.0 即自动消失（守卫测试 `tooling/test/nsh-pin.test.mjs` 已覆盖）。

实测：`ui:preview` 重新构建 web runtime 后启动，`http://127.0.0.1:8798/` 返回 HTTP 200（desktop／synthetic data／Web）。`pnpm deps:check` 与 pin 守卫测试通过。锁文件因 patch 源从 tag 变为 git rev 同步重生成：`Cargo.lock`、`fuzz/Cargo.lock`（根工作区 `cargo check --workspace --all-targets --locked` 通过）。

**移除条件**（新版本修复后必须执行，追踪项见 [tasks.md](./tasks.md) Workflow follow-up）：先按 ENGINEERING「只认祖先关系」确认修复提交 `4a665bc`（或其后继）已是新 release tag 的祖先，把 `.nsh-version` 移过 0.9.0，删除 `tooling/src/nsh-pin.mjs` 的 `wasmFixes` 行与其守卫测试，重跑 `pnpm deps:pin`（配置回到 tag pin）并重生成 `Cargo.lock`／`fuzz/Cargo.lock`，最后删除本节、本文档状态行里的 Web 宿主受阻说明，及 6.1 与[功能台账](../../../docs/feature-ledger.md)「未验与阻塞」中的相应记录。

### 日常 Gallery 收敛（2026-12-14）

源码基线 `c804271` 加本次工作树改动，Linux。删除 `packages/ui/dev/Gallery.tsx`、`packages/ui/test/components.tsx`、`packages/ui/test/overlays.tsx`、`apps/tv/BaseComponentsPreview.tsx` 及对应的 Web 生成入口、`@hongguo/ui/testing/gallery` 导出、Android `ComponentAcceptance` 与 TV `components` suite。日常 `BusinessGallery` 只保留搜索、业务、日历／选季、榜单、影院和自有遥控输入组合；不再展示、截图或测试官方基础组件本身。官方基础控件的通用行为只在依赖升级兼容 probe 中验证。

自有组合测试新增 `RemoteCompositions`，覆盖 `SearchField`（受控值、清空、提交、等待、错误）、`RemoteTextEntry`（草稿保留、外部更新、禁用）和 `RemoteSlider`（预览、取消恢复、确认提交、调整中禁用回滚）。验证结果：`pnpm ui:test` 退出 0，desktop／TV Business 各 14 通过、0 失败；截图清单 desktop 67 张、TV 55 张，均为 `failures: []`。定向 `--filter remote` 两种布局各 2 通过；`--filter "search composition"` 通过。`pnpm test:tooling` 321 项（319 通过、0 失败、2 跳过），`pnpm fmt:check`、`lint`、`check`、`build` 通过；Android `assembleDebugAndroidTest` 通过。边界：这些是合成状态和 Web headless／截图证据，不代表 Android 原生输入、真实业务数据或完整 TV 宿主矩阵已验收；`5.2`、`5.3` 仍保持未完成。

0.9 带来两处运行行为变化，本仓按各自 owner 处理：

| 行为变化 | 影响 | 处理 |
| --- | --- | --- |
| `AlertDialog` 遮罩不再让按压穿透（0.8.1 会穿透） | 失败时 `ConfirmDialog` 按设计保持打开，其遮罩覆盖页面级「重试清空」 | 改测试：`packages/app/test/App.tsx` 先按对话框取消，再走页面重试 |
| 对话框内输入框按 Escape 关闭对话框（官方 `Input` 的 `escape_from_field`） | TV 登录的 `RemoteTextEntry` 用 Escape 退出编辑，会被官方字段自身的绑定抢先关闭弹层 | 改产品：`packages/ui/src/remote-text-entry.tsx` 的 Escape 绑定加 `overFocused: true`，进入 `OverFocused::Always` 分组压过字段绑定；仅 TV（`activation: 'confirm'`）绑定，桌面不变 |

验证（2026-12-10）：三端 `nsh test` 0 失败（desktop 118 通过／129 跳过、tv 103 通过／93 跳过、harness 5/5）；`pnpm check` 通过；`pnpm verify` 有一次退出 0 的记录（`{"ok":true,"version":"0.1.9","build":10}`；手写组件迁移补齐后未再单次跑完，见下）；`pnpm security` 的 Rust 侧 `cargo deny` 通过（保留既有 duplicate／yanked 警告），但 JS `pnpm audit` 报 3 个 moderate 的 `css-what`（`apps/site > astro > svgo` 传递依赖，修复版本 `>=8.1.0`），`pnpm security` 整体退出 1，与本次升级无关（`pnpm-lock.yaml` 未改）。仍未重测：官方裸组件 `AlertDialog` 默认取消焦点、`Select` 禁用后提交、`DataTable` 抢 Enter（见「行为阻塞的来源与 0.8.0 基线」）。另记一处行为变化：官方 `Disclosure`（由 `Accordion` 表达）无 `keepMounted`，关闭即释放内容。手写组件迁移完成后复跑（同一工作树，分次单独执行，日志在 `artifacts/ui-migration-2026-12-10/`）。rebase 到 `master`（`bdc9b78`）之前一轮：`pnpm check`／`build`／`lint`／`fmt:check` 通过；原生 `pnpm test --target desktop`（工具链 261 项、Rust nextest 436 项、doc tests、`nsh test`）`247 tests: 118 passed, 0 failed, 129 skipped`，`--target tv` `196 tests: 103 passed, 0 failed, 93 skipped`，harness `5 tests: 5 passed`；Web `pnpm ui:test`（desktop＋tv）`83 tests: 39 passed, 0 failed, 44 skipped`，desktop 71 张、tv 57 张截图，`failures: []`。rebase 到 `bdc9b78` 之后复跑：`pnpm check`／`build`／`lint`／`fmt:check` 退出 0；`pnpm test:tooling` 261 项（259 通过／0 失败／2 跳过）；`pnpm ui:test` 退出 0，Web 行为套件 `83 tests: 39 passed, 0 failed, 44 skipped`；`pnpm test --target desktop` 退出 0（`240 tests: 117 passed, 0 failed, 123 skipped`，含 nextest 436 通过）。rebase 后的 `--target tv`：首轮补跑在编译阶段被并行进行中的**未跟踪**文件 `services/status/src/evidence.rs` 挡住（`r.get(1)`／`r.get(10)` 读 `u64` 列而 `u64` 未实现 `FromSql`，`error[E0277]`，退出 1；本提交未触及 `services/status`，与该改动无关）。待其可编译后复跑（`artifacts/ui-migration-2026-12-10/rebase-test-tv-rerun2.log`）**通过**：`196 tests: 103 passed, 0 failed, 93 skipped`，退出 0，与 rebase 前一轮一致。完整 `pnpm verify` 单次执行在本机（11 GiB，当时可用约 6 GiB）于最后阶段内存不足中断，上述各阶段为分次执行的结果，未合并为一次 verify。最终迁移尚未归档。

## 上游版本门槛决策与升级清单

NSH `v0.9.0`（`24aaed6`）于 2026-12-09 发布。当日 `nsh-longbridge` 上游 `main`（`aaf9c7e`）仍为 `nsh-core = "0.8"` / `nsh-base = "0.8"`，0.9 兼容只在**未合并**的 `nsh-0-9` 分支（head `20e5710`，当时仍在推提交，仓库 0 个 tag／release）；升到 0.9 后 `nsh-longbridge` 经 `nsh-base 0.8.1` 仍要求 `nsh-core "0.8"`，与 patch 到 `v0.9.0` 的 `nsh-core` 不匹配，Cargo 会从 crates.io 再取一个 `nsh-core 0.8.1`，workspace 出现双 `nsh-core`（`0.8.1` + `0.9.0`），`--locked` 构建不可靠，故当日决定**暂缓升级，保持 0.8.1**。2026-12-10 `nsh-longbridge` 发布 0.9 兼容提交（`a430e34f`），按下列清单完成接入，实际结果见「NSH 0.9.0 接入」。

接入步骤（按序执行）：

1. `.nsh-version` → `0.9.0`，`pnpm deps:pin` 重生成根 `.cargo/config.toml`；根 `Cargo.toml` 的 `nsh-base`／`nsh-core`／`nsh-engine` → `=0.9.0`，`nsh-longbridge` 的 rev → 上游 0.9 线的具体提交。
2. 三端 `nsh.json`／`nsh.lock` 同步 `nsh-longbridge` 来源；`tooling/tv-toolchain.json` 的 `nsh.version`／`commit`／`embeddingSha256` 换成 0.9.0 对应值。
3. 本仓 0.9 改语义／收紧的用法定点核对；当前已核对不涉及：Rust 重命名（`set_clipboard_text`／`List`／`NavStack`／`NavPage`／`Dialog`／`when`／`each`／`Platform`）、`nsh.json` 的 `window.defaultVisible`、RichEditor `listMarker`、`ios:` 类、`export { X } from "nsh"`。`<List each>` 需数组或 `ReadonlyListSource`，非二者才抛 `TypeError`；本仓各处（如 `Following`／`Notifications`／`PosterCollection`）传数组，兼容。CLI 侧 `nsh update` 改为更新应用 nshm（如 `cargo update`）、`nsh add/remove` 管理模块、`nsh upgrade [stable|nightly]` 升 NSH 本身；0.8.x 最后一次 `nsh update` 即升到 0.9.0。
4. `pnpm check`（含 clippy）／`build`／`test`／`verify`／`security`；0.9 更严格的检查（class checker 读 `||`／`??` 左操作数、bundle 拒绝无效导出、engine 线程 panic 归因测试）命中项一并修。
5. 重跑官方行为门槛（见下文「行为阻塞的来源与 0.8.0 基线」）：`Dialog.autoFocus`（0.9 #3936 已提供，原锁定理由解除），`AlertDialog` 默认取消焦点、`Select` 禁用后仍提交、`DataTable` 抢 Enter 在新版本下重测。**此项尚未取得 0.9 结果**：官方裸组件门槛在 Web 宿主运行，而 `nsh test --target web` 此前因 `nsh-testing 0.9.0` 的 wasm 编译缺陷不可用；该缺陷已由临时 pin 解除（见「NSH 0.9.0 接入」），`ui:preview` 已可启动，`ui:test` 已复跑通过（业务套件 0 失败），但官方裸组件三项门槛本身仍未取得 0.9 结果。

新增官方组件（15）：`Accordion`、`HoverCard`、`Breadcrumb`、`Empty`、`ScrollArea`、`NumberInput`、`ButtonGroup`、`TimeField`、`ResizablePanelGroup`／`ResizablePanel`、`Stepper`、`Tree`、`Command`／`CommandDialog`、`Shimmer`、`Alert`／`AlertTitle`／`AlertDescription`／`AlertAction`、`Sheet`。

与本仓手搓组件对应的官方替代与迁移状态：

| 本仓现状                                   | 官方替代    | 状态   | 备注                                              |
| ------------------------------------------ | ----------- | ------ | ------------------------------------------------- |
| `Accordion`／`Disclosure`（overlay.tsx）    | `Accordion` | 已完成 | 直接替换；`Disclosure` 用单段 `Accordion` 表达     |
| `Empty`（display.tsx）                      | `Empty`     | 已完成 | `EmptyMedia` default／icon 对应现有图标环          |
| `Notice`／部分 `InlineStatus`（display.tsx） | `Alert`     | 已完成 | 保留业务重试 owner；错误态用 `variant=destructive`、`role=summary`；`InlineStatus` 的 loading 用官方 `Spinner size="md"`（减少动态下仍转动并自报 busy「Loading」，官方 `Alert` 的装饰图标做不到），success／error 仍走 `Alert` 的图标槽；观感改随官方卡面（浅／深用 `alert` 色，原为 `bg-muted`）与 `AlertTitle` 单行省略，产品侧 `Notice` 调用点均不传 `title`，影响面仅 `useErrorToast` 的标题 |
| `SidePanel`（overlay.tsx）                  | `Sheet`     | 已完成 | 由垫在 `nsh/base` Sheet 改为官方 `Sheet` 样式层；官方 `Sheet` 根不绘制、不转发 host props，`testID` 落在 `SheetContent`，面板宽由 `min(440, window)` 变为官方 `min(window*0.75, 384)`（仅宽窗封顶） |

不对口、不迁移：`ContentSkeleton` 已用官方 `Skeleton`（`Shimmer` 是等待中的文字，非骨架）；`ActionBar` 保持 `nsh/base` `Toolbar`（官方 `ButtonGroup` 明确工具栏仍用 `Toolbar`）；`SearchPicker`／`SearchInput` 是内容搜索建议，官方 `Command` 面向动作面板。`Breadcrumb`、`HoverCard`、`NumberInput`、`TimeField`、`Stepper`、`Tree`、`Resizable*`、`ScrollArea`、`Command`、`Shimmer` 本仓暂无对应用法。

同版本还收敛两个开放失败项：`AlertDialog` 默认取消焦点（#96 `autoFocus`、#107 聚焦 Cancel 一次）与 `DataTable` 焦点／选中行（#105、#155）。升级后需重新核对 `Select` 禁用后仍可提交（属 `nsh-base` 缺陷，需 nsh 修复）及上述行为门槛；此项在 0.9.0 下接入临时 pin 后恢复可跑的 Web 宿主已复跑（业务 `ui:test` 0 失败），但这三项官方裸组件门槛尚未复跑核对。本段为依赖门槛记录，不含行为验收结论。

## 当前源码复验（2026-12-09）

源码 `be61550d20cd7566ab9b5bdd1554c6da86eff5ef`，干净工作树，macOS arm64。完整 `pnpm verify` 退出码 0：格式、Oxlint、包边界、契约／设计生成、三端 check／build 通过；工具 259/259，Rust 434 通过／1 既有跳过，业务 harness 5/5、Desktop 246 项（118 通过／128 跳过）、TV 195 项（103 通过／92 跳过）；`pnpm release check` 返回 `0.1.8` build 9。日志 `artifacts/alert-focus-2026-12-09/verify.log`。

2026-12-04 的唯一业务失败是官方 AlertDialog 默认取消焦点；2026-12-07 的 `onOpen` 焦点回落后，当前业务确认流程通过。2026-12-09 复跑官方裸组件 probe：`Focus.test.tsx` 0/2、`DisabledSelect.test.tsx` 0/1、`TableFocus.test.tsx --target web` 0/1，仍全部失败，不能把业务通过外推为上游默认行为已修复。定向复跑 5/5 与桌面全量原生套件 0 失败的结果见 `artifacts/alert-focus-2026-12-09/run-*.log`、`desktop-full.log`；官方 probe 日志见 `artifacts/macos-live-2026-12-09/official-{focus,disabled-select,table-focus}.log`。

## NSH 0.8.1 升级验证（2026-12-04 旧源码）

2026-12-04，macOS arm64，稳定 HEAD `bf6e67c0a` 加工作树迁移。NSH release、Android runtime 与 embedding 的官方摘要均已校验；Longbridge 和图标来源未变。正式 TV APK 已重建并安装，产品和宿主证据见功能台账，不将构建成功视为行为通过。

| 命令／范围 | 结果 |
| --- | --- |
| 三端 check／build、格式、lint、设计漂移与发行元数据 | 通过 |
| `pnpm verify` 工具／Rust | 工具 247/247；Rust 434 通过、1 项既有跳过 |
| `pnpm verify` 业务 headless | harness 184/185、desktop 268/269、TV 198 通过／1 失败／2 既有跳过；三端唯一失败均为官方 AlertDialog 默认取消焦点，verify 退出 1 |
| `pnpm security` | advisories、bans、licenses、sources 与 pnpm audit 通过，保留 duplicate warning |
| Web `pnpm ui:test --browser <Chromium>` | Google Chrome for Testing 158.0.8127.107，53/53；与系统 Chrome 同主版本，未出现启动 SIGBUS |
| 纯官方 `Focus.test.tsx` | headless 0/2；初始 Cancel 与菜单返回后重开均失败 |
| 纯官方 `DisabledSelect.test.tsx` | headless 0/1；打开后禁用仍能修改受控值 |
| 纯官方 `TableFocus.test.tsx --target web` | 0/1；焦点交给 Button 后 Enter 仍激活旧表格行 |
| 纯官方 `NativeFocus.test.tsx --target android` | API34 arm64，1/2；Cancel 失败、菜单返回重开通过 |
| 纯官方 `DisabledSelect.test.tsx --target android` | API34 arm64，0/1；禁用后仍选中 `period` |

日志根 `artifacts/nsh-0.8.1-2026-12-04/`：`verify-stable-final.log`、`security-rebased-final.log`、`ui-test-cft158-final.log`、`official-{focus,disabled,table-web-final,native-focus-final,native-disabled-final}.log`。正向要求未 skip、未弱化。系统 Chrome 158.0.8127.108 的启动 SIGBUS 与旧 Chromium 148 的失败仍保留为不同宿主结果，不作为产品回归结论。`ui:test --browser` 只透传官方参数并记录浏览器路径／版本。


## 依赖接入基线（4fd65208e）

2026-12-02，macOS arm64。可复跑的独立官方组件 probe 位于 `tooling/fixtures/nsh-longbridge-compatibility/`，使用 Button、Input、Select、Dialog，在该目录运行 `nsh check` 和 `nsh build` 均通过，类型由 CLI 生成。生产入口使用官方图标包后的本轮验证结果：

| 命令                                           | 结果                                                                                                                              |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm setup:workspace`                         | 通过；两个官方图标包和三端 native crate 均检查通过                                                                                |
| `pnpm check --target desktop`                  | 通过                                                                                                                              |
| `pnpm check --target harness`                  | 通过                                                                                                                              |
| `pnpm check --target tv`                       | 通过                                                                                                                              |
| `pnpm build --target desktop`                  | 通过                                                                                                                              |
| `pnpm build --target harness`                  | 通过                                                                                                                              |
| `pnpm build --target tv`                       | 通过                                                                                                                              |
| `pnpm security`                                | advisories、bans、licenses、sources 全部通过；保留 duplicate warning                                                              |
| `pnpm fmt:check` / `pnpm lint`                 | 通过                                                                                                                              |
| `pnpm verify`                                  | 退出码 0；工具测试 232／232、Rust 420 过／1 既有跳过、harness 185／185、Desktop 269／269、TV 198 过／2 既有跳过；release 检查通过 |
| `node --test tooling/test/ui-package.test.mjs` | 5／5 通过，含三端官方版本与来源校验                                                                                               |

三个入口的 `nsh.json` 固定 `=0.2.3`，`nsh.lock` 记录 crates.io 来源与 checksum；native Cargo 和根 lock 使用同一发布包。许可证和 Lucide 资源来源仍由 `THIRD_PARTY_NOTICES.md` 与 `packages/ui/assets/lucide/provenance.json` 维护。本地 fork 及其专用资源校验已移除。

TV 集合重置回归从判断单元是否挂载改为断言真实视口几何：NSH 0.8 保留的视口外单元不代表仍显示在视口内。先确认末项完整可见，再检查新集合首项完整可见、末项位于视口外；未跳过用例或修改产品行为。

真实 macOS/Android 宿主、Windows/Linux CI、遥控/IME、播放和安装升级仍未由本次 headless check/build 验证。

## 行为阻塞的来源与 0.8.0 基线

本节命令结果均为 NSH 0.8.0／0.8.1 时期采集；0.9.0 尚未在 Web 宿主重跑（`nsh-testing 0.9.0` 的 wasm 编译缺陷一度使 `ui:test --target web` 不可用，已由临时 pin 解除，见「NSH 0.9.0 接入」），下列结论不自动外推到 0.9。

NSH 0.8.0 能编译当前锁定的 Longbridge，**不能据此认定弹层焦点兼容**。当时锁定的 `b159552` 提交的 [Cargo.toml](https://github.com/longbridge/nsh-longbridge/blob/b159552b5532b9b9a870dc76c20e6e9ce1d46c45/Cargo.toml#L48) 明确说明：官方仓库自身用 `bfaa90d030918a6d70b2b11412bc3db15a646b86` patch 修复独立 overlay 中的对话框焦点，该 patch 不会传递到安装库的应用。2026-12-02 查询官方最新正式 release 仍为 `v0.8.0`。

可复跑的纯官方行为门槛：在 `tooling/fixtures/nsh-longbridge-compatibility` 执行 `nsh test Focus.test.tsx`。本机 macOS arm64、NSH 0.8.0 的 headless 结果为 **0/2**：AlertDialog 打开后 Enter 没有触发默认 Cancel；菜单 Escape 关闭后 Enter 不能从来源重新打开。显式按 Cancel 可以关闭；没有本项目组件包装、样式覆盖、应用服务或网络参与。这是行为测试，不是物理 TV 或原生宿主通过证据。

固定 API34 arm64 AVD 上执行 `nsh test NativeFocus.test.tsx --target android`，纯官方结果为 **1/2**：AlertDialog 的默认 Cancel 焦点同样失败，菜单返回来源并重新打开通过。使用真实 Android 宿主，没有伪造 platform、时钟或网络；不能将菜单这一项通过外推为全部弹层兼容。

2026-12-03 再次通过官方仓库 API 核对：最新正式 release 仍为 0.8.0；Longbridge main 仍为 `7a574a9`，其[依赖更新](https://github.com/longbridge/nsh-longbridge/commit/9919345792a223ec6f622df0889a67a81aa37968)继续依赖未发布的 NSH `2e2afa01d` patch。[官方画廊测试说明](https://github.com/longbridge/nsh-longbridge/commit/0e5247833841cc8063c81f81706603a8ccf9214b)也记录了页面销毁后绑定继续读取信号的框架问题，仍待 NSH 修复。没有据此升级本仓锁定提交或加入 patch；当前宿主的独立失败见功能台账。

**Select 禁用后仍可提交已打开列表的选项。** `DisabledSelect.tsx` 仅用官方 Select，在 `onOpen` 生命周期把受控 `disabled` 设为 true。执行 `nsh test DisabledSelect.test.tsx` 及同命令加 `--target android`，headless 与 API34 原生均为 **0/1**：触发器已不可用，列表的 `Period` 仍能把受控值从 `all` 改为 `period`。没有业务包装、样式或定时器参与。锁定 NSH `nsh-base` 的 `select.rs` 中，打开请求检查 `disabled`，选项 `choose` 只检查选项自身的禁用状态，没有再次检查整个 Select。保留正向回归，不通过应用补丁改变官方行为来使其通过。

**DataTable 在焦点移给 Button 后仍抢占 Enter。** `TableFocus.tsx` 仅使用原样官方 DataTable／Button：先验证按钮直接按压可用，再聚焦表格并以 Enter 激活一次，最后调用目标 Button 的 `ViewRef.focus()` 并按 Enter。`nsh test TableFocus.test.tsx --target web` 为 **0/1**，现场为 `table:2`，证明第二次 Enter 再次激活表格而非按钮。没有应用导航、网络、业务包装或自定义按键处理；对应 Web 雷达旅程的账号返回后错误重开旧详情。probe 的 check／build 通过，失败日志在 `artifacts/ui/longbridge-final-2026-12-03/hongguo-followup-table-focus-final.log`。仅确认 Web 行为，不外推原生平台；不在应用侧修改官方行为绕过。

组件板保留对应正向要求，不 skip、不修改官方组件焦点行为绕过。基础组件已改为直接导出官方 API，相关行为验收和最终归档门槛仍未满足，其他页面迁移与独立验收继续推进。依赖接入基线表中的 verify、安全与宿主结果不覆盖本轮 UI 源码。

2026-12-09 当前源码复验：完整 `pnpm verify` 通过，业务确认弹窗的默认取消焦点回归通过（`onOpen` 焦点回落）。官方裸组件 probe 仍按上述结果失败；业务通过不等于上游默认行为已修复。以下 0.8.0 业务基线只作历史。

NSH 0.8.0 的业务 headless 分端基线：harness 184/185、desktop 268/269、TV 197 过／1 失败／2 既有跳过，失败均是同一导入确认默认取消焦点。组件板显式分端：desktop 与 harness 各 16/20、TV 17/21；四个失败是三个焦点要求加 Select 禁用后提交。原先的定时器夹具会在慢宿主打开 Select 前就禁用；现改为官方 `onOpen` 后禁用，并把遥控滑条禁用回滚拆为独立用例，避免其被 Select 失败遮蔽。其余定向门禁与宿主限制统一见 [功能台账](../../../docs/feature-ledger.md#基础组件还原)，不将依赖接入基线的全量通过记录用于当前源码。
