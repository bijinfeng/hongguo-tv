# 官方组件兼容性门槛

状态：**迁移计划已暂停，仓库保持原有工具链**。2026-12-01 曾按用户选择核验官方 nightly，但未将 nightly、官方依赖或生产组件改动保留在仓库；本文件保留核验结果，作为后续恢复迁移时的兼容性依据。未修改 NSH 或 Longbridge 上游源码，也未引入手工 Cargo patch。

## 已核对的版本

| 对象                | 实际来源                                                                                                               |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| 仓库当前渠道        | `.nsh-version` = `0.7.0`；nightly 未写入仓库                                                                           |
| 核验过的 CLI        | `nsh 0.7.2 (b36c783 nightly 2026-12-01)`；仅为本地核验                                                                 |
| 官方 nightly 元数据 | `nsh-release.json`：`b36c78397f009d65c96a3e9b24488216f77884f8`                                                         |
| Android/Web runtime | `~/.nsh/components/{android,web}.json`：version `0.7.2`、commit `b36c783`                                              |
| 根 Cargo 工作区     | crates.io `nsh-* =0.7.2`；不是 nightly 提交的源码                                                                      |
| NSH 生成宿主        | CLI 自动从 `b36c78397f009d65c96a3e9b24488216f77884f8` 解析 NSH crates，与 runtime 对齐                                 |
| 官方组件 probe      | Longbridge `0ab58f3cf2c4b412ddd2c9a5730af589abf34d37`；独立 Git 依赖和 lock                                            |
| 官方较早提交试验    | Longbridge `72a782dd26e2e5bc83b28260064e1523f4780144`；同一 nightly 上失败                                             |
| 当前组件库 main     | Longbridge `4499ff558b519eba5ca783d5aff3e9b4dfab4255`；Cargo patch 指向 NSH `ee450f12e83a32cfa20f5b4b786855f4ffa8dcb0` |

nightly 渠道会滚动；工程检查同时验证版本、渠道和 `tooling/tv-toolchain.json` 中的提交。安装下一夜的 CLI 后，未经重新核验不能直接通过检查。Android embedding 下载也绑定该提交对应的 SHA-256，缓存按提交隔离，不能复用旧版 AAR。

## 构建结果

本次曾建立临时 probe，使用未经修改的官方 Button、Input、Dialog 和 Select；它不是产品路由，现已随 nightly 接线一并撤回。核验结果为 `nsh check` 和 `nsh build` 均退出码 1，失败发生在原生模块编译阶段，不能宣称整个类型检查或构建通过。

| 组合                                          | 实际结果                                                                                                                                 |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| NSH 0.7.0 + Longbridge `0ab58f3`              | 缺少 `Button.has_popup`、`Tab.hit_slop` 和 `Child.is_text`                                                                               |
| NSH v0.7.2 正式 tag 源码                      | 同样缺少上述 Longbridge 所需的完整 API                                                                                                   |
| 官方 nightly `b36c783` + Longbridge `0ab58f3` | `has_popup`、`hit_slop` 已满足；三处 `Child.is_text` 调用仍报 Rust E0599                                                                 |
| 官方 nightly `b36c783` + Longbridge `72a782d` | Button 的旧 `.expanded(move \|s\| ...)` 样式调用与 nightly 属性 API 冲突，报 E0282                                                       |
| 现有红果应用 + nightly                        | `pnpm setup:workspace`、三端 `pnpm check` 和 `pnpm build` 均通过                                                                         |
| 完整工程门禁                                  | `pnpm verify` 退出码 0；Rust 420 通过、1 跳过；NSH harness 185 通过、desktop 267 通过、TV 196 通过和 2 跳过；release metadata check 通过 |
| 工程回归与安全                                | `pnpm test:tooling` 230/230，通过；`pnpm security` advisory/bans/licenses/sources 与 pnpm audit 均通过                                   |

TV 两项跳过为现有的 suggestion Escape/Tab/outside/Up 与 favorite detail-return reading-context 用例，未新增跳过；Rust 为显式联网 probe。测试含合成错误请求和无效分类数据的 warning；安全检查有未命中许可证例外及重复依赖 warning，均未作为无警告通过。真实 macOS/Android 宿主、Windows/Linux CI、遥控/IME、播放与安装升级本轮未验。

正式 tag 核对的源码提交为 `v0.7.2` → `0c29b5e3351128f489fe53bfb167160801707191`。另读过的 NSH `main` 提交 `28c886b509e3b6632eb8127f90b2318ee1ae5e0a` 已有 `Child::is_text`，但本次已发布 nightly 的 `b36c783` 没有。`main` 的 API 不能当作已下载 nightly 的 API。

进一步核对官方组件库当前 `main` 后，结论更明确：它仍声明 NSH 0.7 这一发布线，但源码注释要求安装它的应用使用包含 `Child::is_text` 的 CLI；组件库工作区临时 patch 到 `ee450f12`。该提交相对 nightly `b36c783` 领先 20 个 NSH 提交，当前没有一个可下载的正式版本号可以填写为“兼容版本”。因此可兼容的目标是**下一份包含 `ee450f12` 或更晚相关 API 的 NSH nightly/0.7.x 发布**，仍需用 probe 实测确认；`0.7.2` stable 和当前 nightly `b36c783` 都不满足。

## 本次核验（不作为当前仓库接线）

- 曾安装并核验官方 CLI、Android/Web runtime；验证结果保留在本记录和忽略的本地日志中。
- 曾验证 nightly 所需的版本检查、Android embedding 和宿主构建路径；这些实现改动已撤回，避免在等待官方版本期间影响后续迭代。
- 官方依赖未接入三个产品/验收应用，生产主题、组件外观和状态拥有者未改变。

原先的 `nsh update nightly` 未正确完成且一度使安装链接失效，随后使用官方安装器恢复安装；最初“原本就是断链”的判断不准确。上表以恢复后实际版本和 runtime 元数据为准。

完整日志曾保存在本地忽略目录 `artifacts/nsh-longbridge-compatibility/`，不属于提交内容。当前 probe 构建失败不影响现有产品入口；由于 probe 和 nightly 接线均已撤回，不将迁移任务 1.2 或 1.6 标记完成。

## 继续条件

需要官方可下载 nightly 包含 `Child::is_text`，或出现与 `b36c783` 可直接构建的官方组件库提交，再用同一 probe 复验。不以修改官方源码、删减官方行为或忽略构建错误代替兼容性门槛。根 Cargo 的正式版检查和 headless 回归不代表 nightly 原生宿主、Android TV 遥控、读屏、播放或安装包已经验收。
