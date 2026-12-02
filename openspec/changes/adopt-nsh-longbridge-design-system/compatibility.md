# 官方组件兼容性门槛

状态：**NSH 0.8 与官方图标包 0.2.3 已接入，三端 check/build、完整 verify 和 security 均通过**。两个图标包的 NSH 依赖已从 `^0.7.0` 放宽为 `>=0.7`，可与 NSH 0.8.0 解析到同一发布版本；不维护本地 fork，也未修改 NSH 或 Longbridge 上游源码。

## 已核对的版本

| 对象              | 实际来源                                                                                                      |
| ----------------- | ------------------------------------------------------------------------------------------------------------- |
| 仓库 CLI          | `.nsh-version` = `0.8.0`；本地安装 `nsh 0.8.0 (9a8afff)`                                                      |
| NSH release       | tag `v0.8.0` → `9a8afffa70042b74600217e0862ae7e364635e61`                                                     |
| Android embedding | `nsh-embed-android.zip` SHA-256 `d3a80d0992d620f0d249305ea82d5b90880e6057eb411a6d891f234c80f8835b`            |
| 官方组件库        | Longbridge `b159552b5532b9b9a870dc76c20e6e9ce1d46c45`，本次核对的 NSH 0.8 兼容提交                            |
| 官方组件库 API    | `nsh-core` / `nsh-base` `0.8`；`Button`、`Input`、`Select`、`Dialog` 可在 NSH 0.8 上编译                      |
| 官方图标包        | `nsh-icon`／`nsh-icon-lucide` `0.2.3`，crates.io 发布；来源 commit `9fe25cd866122ad509f1ce94067c9c8b667d7f0a` |

官方组件库最新 `main` 已加入 `Dialog.autoFocus`，而 NSH 0.8.0 尚无该方法；因此锁定 `b159552`，不使用当前 main，也不修改上游源码绕过 API 差异。

## 验证结果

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
