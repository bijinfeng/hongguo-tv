# 官方组件兼容性门槛

状态：**NSH 0.8.1 的 CLI、Rust 依赖与 Android runtime 已对齐；三端 check/build、Rust 与工具测试、安全检查通过；官方 AlertDialog 与菜单焦点两项 headless 复跑仍失败，完整功能验收待完成**。下方 NSH 0.8.0 的通过与失败均为历史基线，不代表 0.8.1 的当前结果。两个图标包的 NSH 依赖已从 `^0.7.0` 放宽为 `>=0.7`，可与 NSH 0.8.1 解析到同一发布版本；不维护本地 fork，也未修改 NSH 或 Longbridge 上游源码。

## 已核对的版本

| 对象              | 实际来源                                                                                                      |
| ----------------- | ------------------------------------------------------------------------------------------------------------- |
| 仓库 CLI          | `.nsh-version` = `0.8.1`；本地 CLI `nsh 0.8.1 (98b97b1)`，macOS 与 Android runtime 已安装并校验               |
| NSH release       | tag `v0.8.1` → `98b97b1cca7ee1a316e22747458d11c112b44c47`                                                     |
| Android embedding | `nsh-embed-android.zip` SHA-256 `f507c3695f00cbfbdecf0341a8e6212648d0097722378b37841d59dfcf40e93e`            |
| 官方组件库        | Longbridge `b159552b5532b9b9a870dc76c20e6e9ce1d46c45`，本次核对的 NSH 0.8 兼容提交                            |
| 官方组件库 API    | `nsh-core` / `nsh-base` `0.8`；`Button`、`Input`、`Select`、`Dialog` 可在 NSH 0.8 上编译                      |
| 官方图标包        | `nsh-icon`／`nsh-icon-lucide` `0.2.3`，crates.io 发布；来源 commit `9fe25cd866122ad509f1ce94067c9c8b667d7f0a` |

官方组件库最新 `main` 已加入 `Dialog.autoFocus`，而 NSH 0.8.1 尚无该方法；因此锁定 `b159552`，不使用当前 main，也不修改上游源码绕过 API 差异。

## NSH 0.8.1 升级验证

2026-12-04，macOS arm64。根 Cargo.lock 仅更新 8 个 NSH 包，Longbridge 与两个图标包的来源、版本及其余第三方依赖未变。macOS 发行包 SHA-256 为 `9ecbf28fb7ecca8793c07adda622df5aaed51bf16bdd148c98738750f2f12c55`；Android runtime 包为 `4e748c4188e55037eba8c2e5c640af8b51366ce352e9e7b2979099df2ecf58b5`，均与官方发布摘要一致。Android component 元数据为 `0.8.1 / 98b97b1`；embedding 配置使用上表所列官方摘要，本轮未重新打包或安装 APK。

| 命令／范围                                                       | 结果                                                                                                              |
| ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `cargo clippy --locked --workspace --all-targets -- -D warnings` | 通过                                                                                                              |
| `cargo build --locked --workspace`                               | 通过                                                                                                              |
| 三端 `nsh check` 与 `nsh build`                                  | harness、desktop、tv 均通过；由 `tooling/src/process.mjs` 的正式入口逐端串行调用                                  |
| `pnpm test:rust`                                                 | 433 通过，1 项既有跳过；doc-tests 通过                                                                            |
| `node --test --test-concurrency=2 tooling/test/*.test.mjs`       | 246／246 通过                                                                                                     |
| `pnpm security`                                                  | advisories、bans、licenses、sources 通过，pnpm audit 无已知漏洞；保留 duplicate warning                           |
| `pnpm lint`、Desktop／TV `doctor:workspace`                      | 通过                                                                                                              |
| 纯官方 `nsh test Focus.test.tsx`                                 | 0／2：默认 Cancel 未触发 `Cancelled`；菜单 Escape 后 Enter 未重新打开菜单。沿用原正向要求，未 skip 或改变官方组件 |

日志在 `artifacts/nsh-0.8.1-2026-12-04/`，焦点复跑见 `official-focus.log`。以上是编译、工具与自动测试证据，不代表原生账号、遥控／IME、真实播放、独立 APK 或完整 `pnpm verify` 通过；这些验收保持原有边界。本次未操作模拟器界面或修改登录数据。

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

## 当前行为阻塞（基础组件删除与直接接入后）

NSH 0.8.0 能编译当前锁定的 Longbridge，**不能据此认定弹层焦点兼容**。锁定提交的 [Cargo.toml](https://github.com/longbridge/nsh-longbridge/blob/b159552b5532b9b9a870dc76c20e6e9ce1d46c45/Cargo.toml#L48) 明确说明：官方仓库自身用 `bfaa90d030918a6d70b2b11412bc3db15a646b86` patch 修复独立 overlay 中的对话框焦点，该 patch 不会传递到安装库的应用。2026-12-02 查询官方最新正式 release 仍为 `v0.8.0`。

可复跑的纯官方行为门槛：在 `tooling/fixtures/nsh-longbridge-compatibility` 执行 `nsh test Focus.test.tsx`。本机 macOS arm64、NSH 0.8.0 的 headless 结果为 **0/2**：AlertDialog 打开后 Enter 没有触发默认 Cancel；菜单 Escape 关闭后 Enter 不能从来源重新打开。显式按 Cancel 可以关闭；没有本项目组件包装、样式覆盖、应用服务或网络参与。这是行为测试，不是物理 TV 或原生宿主通过证据。

固定 API34 arm64 AVD 上执行 `nsh test NativeFocus.test.tsx --target android`，纯官方结果为 **1/2**：AlertDialog 的默认 Cancel 焦点同样失败，菜单返回来源并重新打开通过。使用真实 Android 宿主，没有伪造 platform、时钟或网络；不能将菜单这一项通过外推为全部弹层兼容。

2026-12-03 再次通过官方仓库 API 核对：最新正式 release 仍为 0.8.0；Longbridge main 仍为 `7a574a9`，其[依赖更新](https://github.com/longbridge/nsh-longbridge/commit/9919345792a223ec6f622df0889a67a81aa37968)继续依赖未发布的 NSH `2e2afa01d` patch。[官方画廊测试说明](https://github.com/longbridge/nsh-longbridge/commit/0e5247833841cc8063c81f81706603a8ccf9214b)也记录了页面销毁后绑定继续读取信号的框架问题，仍待 NSH 修复。没有据此升级本仓锁定提交或加入 patch；当前宿主的独立失败见 VALIDATION。

**Select 禁用后仍可提交已打开列表的选项。** `DisabledSelect.tsx` 仅用官方 Select，在 `onOpen` 生命周期把受控 `disabled` 设为 true。执行 `nsh test DisabledSelect.test.tsx` 及同命令加 `--target android`，headless 与 API34 原生均为 **0/1**：触发器已不可用，列表的 `Period` 仍能把受控值从 `all` 改为 `period`。没有业务包装、样式或定时器参与。锁定 NSH `nsh-base` 的 `select.rs` 中，打开请求检查 `disabled`，选项 `choose` 只检查选项自身的禁用状态，没有再次检查整个 Select。保留正向回归，不通过应用补丁改变官方行为来使其通过。

组件板保留对应正向要求，不 skip、不修改官方组件焦点行为绕过。基础组件已改为直接导出官方 API，相关行为验收和最终归档门槛仍未满足，其他页面迁移与独立验收继续推进。依赖接入基线表中的 verify、安全与宿主结果不覆盖本轮 UI 源码。

当前业务 headless 分端复跑：harness 184/185、desktop 268/269、TV 197 过／1 失败／2 既有跳过，失败均是同一导入确认默认取消焦点。组件板显式分端：desktop 与 harness 各 16/20、TV 17/21；四个失败是三个焦点要求加 Select 禁用后提交。原先的定时器夹具会在慢宿主打开 Select 前就禁用；现改为官方 `onOpen` 后禁用，并把遥控滑条禁用回滚拆为独立用例，避免其被 Select 失败遮蔽。其余定向门禁与宿主限制统一见 [VALIDATION](../../../docs/VALIDATION.md#基础组件还原)，不将依赖接入基线的全量通过记录用于当前源码。
