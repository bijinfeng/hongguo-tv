# 官方组件兼容性门槛

状态：**当前使用 NSH 0.8.1；三端 check/build、工具与 Rust 测试、安全检查、Web 53/53 与完整 verify 通过（2026-12-09，源码 `be61550d2`）。官方裸组件 `AlertDialog` 默认取消焦点、`Select` 禁用后提交与 `DataTable` 焦点仍开放；产品 `ConfirmDialog` 在 `onOpen` 重新聚焦取消，使业务确认流程通过，不表示上游缺陷已修复。最终迁移尚未归档。** 图标包使用官方 0.2.3，不维护 fork，不修改 NSH 或 Longbridge 上游。真实宿主证据与剩余项统一见 [功能台账](../../../docs/feature-ledger.md#基础组件还原)。上游 `main` 已领先锁定提交 83 个 commit（含 15 个新组件与 2 个失败项修复），整条线待 NSH 下一个 0.8.x 正式版才可接入，见下文「上游新版本门槛」。

## 已核对的版本

| 对象              | 实际来源                                                                                                      |
| ----------------- | ------------------------------------------------------------------------------------------------------------- |
| 仓库 CLI          | `.nsh-version` = `0.8.1`；本地 CLI `nsh 0.8.1 (98b97b1)`，macOS 与 Android runtime 已安装并校验               |
| NSH release       | tag `v0.8.1` → `98b97b1cca7ee1a316e22747458d11c112b44c47`                                                     |
| Android embedding | `nsh-embed-android.zip` SHA-256 `f507c3695f00cbfbdecf0341a8e6212648d0097722378b37841d59dfcf40e93e`            |
| 官方组件库        | Longbridge `b159552b5532b9b9a870dc76c20e6e9ce1d46c45`，本次核对的 NSH 0.8 兼容提交；上游 `main` 为 `6a78f98b`（领先 83 commit） |
| 官方组件库 API    | `nsh-core` / `nsh-base` `0.8`；`Button`、`Input`、`Select`、`Dialog` 可在 NSH 0.8 上编译                      |
| 官方图标包        | `nsh-icon`／`nsh-icon-lucide` `0.2.3`，crates.io 发布；来源 commit `9fe25cd866122ad509f1ce94067c9c8b667d7f0a` |

官方组件库最新 `main` 已加入 `Dialog.autoFocus`，而 NSH 0.8.1 尚无该方法；因此锁定 `b159552`，不使用当前 main，也不修改上游源码绕过 API 差异。

## 上游新版本门槛（2026-12-08 核对，待 NSH 发布）

`nsh-longbridge` 上游 `main` 现为 `6a78f98b`，比锁定提交 `b159552` 领先 83 个 commit。`b159552` 的紧邻下一提交 `b5bc3aee`（`Dialog.autoFocus` #94）即引用 NSH 0.8.1 缺少的 API，其后新增组件与修复同样依赖未发布的 NSH 改动。上游 `Cargo.toml` 仍以 `[patch.crates-io]` 指向 nsh git `0b172b6e3a3145dc55602dd3ef4302f026080b80`，并注明该 patch 只在做 workspace 时生效，安装本 crate 的 App 必须使用 CLI 自带的 nsh 版本；当前 NSH 最新正式版仍为 `v0.8.1`，只有 `nightly`。因此**整条新线在 NSH 下一个 0.8.x 正式版发布前不可接入**，届时需同时升级 `.nsh-version`、三端 `nsh.json` 的 rev 与 `nsh.lock`。

新增官方组件（15）：`Accordion`、`HoverCard`、`Breadcrumb`、`Empty`、`ScrollArea`、`NumberInput`、`ButtonGroup`、`TimeField`、`ResizablePanelGroup`／`ResizablePanel`、`Stepper`、`Tree`、`Command`／`CommandDialog`、`Shimmer`、`Alert`／`AlertTitle`／`AlertDescription`／`AlertAction`、`Sheet`。

与本仓手搓组件对应、待新版本发布后迁移的目标：

| 本仓现状                                   | 官方替代    | 备注                                                        |
| ------------------------------------------ | ----------- | ----------------------------------------------------------- |
| `Accordion`／`Disclosure`（overlay.tsx）    | `Accordion` | 直接替换；`Disclosure` 用单段 `Accordion` 表达               |
| `Empty`（display.tsx）                      | `Empty`     | `EmptyMedia` default／icon 对应现有图标环                    |
| `Notice`／部分 `InlineStatus`（display.tsx） | `Alert`     | 保留业务重试 owner；错误态用 `variant=destructive`           |
| `SidePanel`（overlay.tsx）                  | `Sheet`     | 由垫在 `nsh/base` Sheet 改为官方 Sheet 样式层                |

不对口、不迁移：`ContentSkeleton` 已用官方 `Skeleton`（`Shimmer` 是等待中的文字，非骨架）；`ActionBar` 保持 `nsh/base` `Toolbar`（官方 `ButtonGroup` 明确工具栏仍用 `Toolbar`）；`SearchPicker`／`SearchInput` 是内容搜索建议，官方 `Command` 面向动作面板。`Breadcrumb`、`HoverCard`、`NumberInput`、`TimeField`、`Stepper`、`Tree`、`Resizable*`、`ScrollArea`、`Command`、`Shimmer` 本仓暂无对应用法。

同版本还收敛两个开放失败项：`AlertDialog` 默认取消焦点（#96 `autoFocus`、#107 聚焦 Cancel 一次）与 `DataTable` 焦点／选中行（#105、#155）。升级后需重新核对 `Select` 禁用后仍可提交（属 `nsh-base` 缺陷，需 nsh 修复）及上述行为门槛。本段为依赖门槛记录，不含行为验收结论。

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

NSH 0.8.0 能编译当前锁定的 Longbridge，**不能据此认定弹层焦点兼容**。锁定提交的 [Cargo.toml](https://github.com/longbridge/nsh-longbridge/blob/b159552b5532b9b9a870dc76c20e6e9ce1d46c45/Cargo.toml#L48) 明确说明：官方仓库自身用 `bfaa90d030918a6d70b2b11412bc3db15a646b86` patch 修复独立 overlay 中的对话框焦点，该 patch 不会传递到安装库的应用。2026-12-02 查询官方最新正式 release 仍为 `v0.8.0`。

可复跑的纯官方行为门槛：在 `tooling/fixtures/nsh-longbridge-compatibility` 执行 `nsh test Focus.test.tsx`。本机 macOS arm64、NSH 0.8.0 的 headless 结果为 **0/2**：AlertDialog 打开后 Enter 没有触发默认 Cancel；菜单 Escape 关闭后 Enter 不能从来源重新打开。显式按 Cancel 可以关闭；没有本项目组件包装、样式覆盖、应用服务或网络参与。这是行为测试，不是物理 TV 或原生宿主通过证据。

固定 API34 arm64 AVD 上执行 `nsh test NativeFocus.test.tsx --target android`，纯官方结果为 **1/2**：AlertDialog 的默认 Cancel 焦点同样失败，菜单返回来源并重新打开通过。使用真实 Android 宿主，没有伪造 platform、时钟或网络；不能将菜单这一项通过外推为全部弹层兼容。

2026-12-03 再次通过官方仓库 API 核对：最新正式 release 仍为 0.8.0；Longbridge main 仍为 `7a574a9`，其[依赖更新](https://github.com/longbridge/nsh-longbridge/commit/9919345792a223ec6f622df0889a67a81aa37968)继续依赖未发布的 NSH `2e2afa01d` patch。[官方画廊测试说明](https://github.com/longbridge/nsh-longbridge/commit/0e5247833841cc8063c81f81706603a8ccf9214b)也记录了页面销毁后绑定继续读取信号的框架问题，仍待 NSH 修复。没有据此升级本仓锁定提交或加入 patch；当前宿主的独立失败见功能台账。

**Select 禁用后仍可提交已打开列表的选项。** `DisabledSelect.tsx` 仅用官方 Select，在 `onOpen` 生命周期把受控 `disabled` 设为 true。执行 `nsh test DisabledSelect.test.tsx` 及同命令加 `--target android`，headless 与 API34 原生均为 **0/1**：触发器已不可用，列表的 `Period` 仍能把受控值从 `all` 改为 `period`。没有业务包装、样式或定时器参与。锁定 NSH `nsh-base` 的 `select.rs` 中，打开请求检查 `disabled`，选项 `choose` 只检查选项自身的禁用状态，没有再次检查整个 Select。保留正向回归，不通过应用补丁改变官方行为来使其通过。

**DataTable 在焦点移给 Button 后仍抢占 Enter。** `TableFocus.tsx` 仅使用原样官方 DataTable／Button：先验证按钮直接按压可用，再聚焦表格并以 Enter 激活一次，最后调用目标 Button 的 `ViewRef.focus()` 并按 Enter。`nsh test TableFocus.test.tsx --target web` 为 **0/1**，现场为 `table:2`，证明第二次 Enter 再次激活表格而非按钮。没有应用导航、网络、业务包装或自定义按键处理；对应 Web 雷达旅程的账号返回后错误重开旧详情。probe 的 check／build 通过，失败日志在 `artifacts/ui/longbridge-final-2026-12-03/hongguo-followup-table-focus-final.log`。仅确认 Web 行为，不外推原生平台；不在应用侧修改官方行为绕过。

组件板保留对应正向要求，不 skip、不修改官方组件焦点行为绕过。基础组件已改为直接导出官方 API，相关行为验收和最终归档门槛仍未满足，其他页面迁移与独立验收继续推进。依赖接入基线表中的 verify、安全与宿主结果不覆盖本轮 UI 源码。

2026-12-09 当前源码复验：完整 `pnpm verify` 通过，业务确认弹窗的默认取消焦点回归通过（`onOpen` 焦点回落）。官方裸组件 probe 仍按上述结果失败；业务通过不等于上游默认行为已修复。以下 0.8.0 业务基线只作历史。

NSH 0.8.0 的业务 headless 分端基线：harness 184/185、desktop 268/269、TV 197 过／1 失败／2 既有跳过，失败均是同一导入确认默认取消焦点。组件板显式分端：desktop 与 harness 各 16/20、TV 17/21；四个失败是三个焦点要求加 Select 禁用后提交。原先的定时器夹具会在慢宿主打开 Select 前就禁用；现改为官方 `onOpen` 后禁用，并把遥控滑条禁用回滚拆为独立用例，避免其被 Select 失败遮蔽。其余定向门禁与宿主限制统一见 [功能台账](../../../docs/feature-ledger.md#基础组件还原)，不将依赖接入基线的全量通过记录用于当前源码。
