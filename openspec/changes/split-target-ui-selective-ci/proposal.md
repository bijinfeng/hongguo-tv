# Proposal

## Why

Desktop 与 Android TV 已经形成两种不同的页面结构和输入模型，但页面编排仍集中在共享 `packages/app` 文件中，通过大量 `target` 分支维持两端。当前源码扫描到 39 个端型分支文件、约 329 处端型判断；任何共享页面或控件修改也会触发两端行为矩阵，反馈周期过长，且让 UI 改动更容易引入另一端的布局或焦点回归。

现在需要把“共享业务逻辑”和“分端页面 UI”变成可检查的架构边界，并让 CI 按这个边界选择目标。共享状态、数据协议和基础控件仍须由完整矩阵保护；纯 Desktop 或纯 TV 页面改动应只运行对应端的检查与测试。

## What Changes

- 将 `packages/app` 的职责收敛为共享状态、业务模型、动作契约和通用业务组合；Desktop 与 TV 的 shell、页面编排、滚动／焦点呈现分别归属明确的目标目录。
- 保留一个 `packages/ui` 公共基础组件包。Button、Cover、Notice、Tabs、Select、Dialog、Icon、播放器基础能力和语义 token 继续共享；端型差异通过页面组合和显式行为契约表达。
- 建立共享、Desktop、TV 的源码归属和导入约束；迁移期间无法证明端侧归属的旧混合文件继续按共享处理。
- 扩展 `tooling/src/ci-paths.mjs` 的影响选择：共享路径触发完整矩阵，端侧路径只触发对应目标，未知路径、Git 范围不可用或选择器本身变化安全回退到完整矩阵。
- 让 `workspace` 的 check/build 和 `entry` 的行为测试真正消费选择结果，避免 Desktop-only 改动仍构建或测试 TV，反之亦然。
- 保持 `checks` 为无条件快速门禁；Rust、安全和完整跨端矩阵只在共享协议、核心、依赖、工具链或 CI 影响可达时运行。
- 增加选择器、目标级 check/build/test、required gate 和目录边界的回归测试，并更新架构、工程和验收文档。

## Capabilities

### New Capabilities

- `target-ui-composition`: 约束共享业务逻辑、公共基础控件与 Desktop／TV 页面编排的所有权和验证边界。
- `target-scoped-ci`: 根据可证明的源码归属选择目标级 CI，并在无法判定时安全运行完整矩阵。

### Modified Capabilities

无。现有搜索、播放、账号、片库和 TV v4 规范的用户行为不改变；本变更调整实现边界和工程门禁。

## Impact

- 主要源码：`packages/app/src`、`packages/ui`、`apps/desktop`、`apps/tv`。
- 工具与 CI：`tooling/src/ci-paths.mjs`、`tooling/src/cli.mjs`、`tooling/test/`、`.github/workflows/ci.yml`。
- 文档：`docs/ARCHITECTURE.md`、`docs/ENGINEERING.md`、`docs/VALIDATION.md` 及相关功能交接。
- 不新增运行时依赖、网络协议、DTO、数据库结构或第二套业务状态机；不改变产品功能和 TV／Desktop 的既有用户任务。
