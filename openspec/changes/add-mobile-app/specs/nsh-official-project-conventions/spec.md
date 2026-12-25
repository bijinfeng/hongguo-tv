# Spec Delta

## MODIFIED Requirements

### Requirement: TSX UI with Rust native core

产品 UI、页面组合与共享状态表现层 SHALL 保持为 TSX，原生能力、持久状态、网络、媒体与平台桥接 SHALL 保留在 Rust crate 中，并通过 NSH 的 `"rust": "native"` 与原生模块接口连接；desktop、TV 与 mobile 保留 `native` crate，`apps/harness` 是纯 TSX Web 验收宿主，不声明 `"rust": "native"` 也没有 native crate。NSH 官方库 `nsh-longbridge`、`nsh-icon`、`nsh-icon-lucide` MAY 在 TSX 或 Rust 侧使用，但它们在工程上仍是 `nsh.json`/`nsh.lock` 管理的 NSH 模块；支持 Rust 用法 MUST NOT 被当作消除 TSX 工具链或全量重写 TSX 的理由。工程改造 MUST NOT 为了去除 Node 而将 TSX 重写为 Rust，也 MUST NOT 在 TSX 中引入 Node 或 React 运行时。

#### Scenario: UI changes stay in TSX
- **WHEN** 产品页面、共享组件或页面状态发生变化
- **THEN** 实现仍位于 `packages/app` 或 `packages/ui` 的 TSX 中，并由 `nsh check` 与 `nsh test` 验证

#### Scenario: Native capabilities stay in Rust
- **WHEN** TSX 需要持久状态、网络、媒体或平台行为
- **THEN** 它调用既有的 Rust 桥接或原生模块，而不是 Node API 或新的 JavaScript 运行时

#### Scenario: Harness stays pure TSX
- **WHEN** 构建或测试 `apps/harness`
- **THEN** 它不要求 `native` crate 或 `"rust": "native"`，通过 `nsh check`、`nsh build` 与 `nsh test` 完成 Web 验收

### Requirement: Complete NSH lockfile validation

`cargo xtask deps check` MUST 同时校验四个 `apps/*/nsh.lock`（desktop、TV、mobile、harness）、`Cargo.lock` 与 `fuzz/Cargo.lock`：核心首方 NSH 包版本与 `.nsh-version` 一致；`nsh-icon`/`nsh-icon-lucide` 的 checksum 与来源合法；仅审核过的依赖来源与提交被允许；四个应用的 `nsh.lock` 彼此一致；Cargo 锁文件中的核心 NSH crate 版本与来源一致。任一锁文件版本或来源不一致、checksum 不符或出现未审核提交时 MUST 失败。

#### Scenario: All app lockfiles are checked
- **WHEN** 运行 `cargo xtask deps check`
- **THEN** 四个应用的 `nsh.lock`、`Cargo.lock` 与 `fuzz/Cargo.lock` 都被校验，任一应用锁文件版本或来源不一致、checksum 不符或出现未审核提交时失败

### Requirement: Official app layout and generated types

四个 TSX 应用（desktop、TV、mobile、harness）SHALL 保留 `nsh.json`、`nsh.lock`、`App.tsx`、`App.test.tsx` 与扩展 `.nsh/tsconfig.json` 的 `tsconfig.json`；desktop、TV 与 mobile 还应有位于应用目录下的 `native` crate 并由 `nsh.json` 的 `"rust": "native"` 引用，harness MUST NOT 声明 native crate。`.nsh/` MUST 作为可删除并重建的生成目录，不提交、不手改其中类型、配置或产物。应用 `tsconfig.json` MUST 覆盖迁移后的 `*.test.ts` 测试，且 MUST NOT 用 `paths`/`baseUrl` 覆盖 `.nsh/tsconfig.json` 的类型路径。

#### Scenario: Generated directory is reproducible
- **WHEN** 删除 `.nsh/` 后运行 `nsh check` 与 `nsh build`
- **THEN** 应用重新生成类型、配置与构建产物并成功构建，不需要 Node 或已提交的生成文件

#### Scenario: TypeScript config drift is reported
- **WHEN** 应用的 `tsconfig.json` 不再扩展 `.nsh/tsconfig.json`，或遗漏 `.test.ts`/引入 `paths`/`baseUrl`
- **THEN** `nsh check` 或 xtask 检查报告该配置违规

#### Scenario: Harness layout has no native crate
- **WHEN** 检查 desktop、TV、mobile、harness 的 `nsh.json` 与目录结构
- **THEN** desktop、TV 与 mobile 声明 `"rust": "native"` 并带有 `native` crate，harness 没有该字段和 crate，但保留自己的 `nsh.json`、`nsh.lock` 与 `tsconfig.json`

### Requirement: Official check and build gates

每个应用入口 SHALL 同时通过 `nsh check` 做类型与 NSH 源检查、通过 `nsh build` 生成构建产物；`nsh check` 与 `nsh build` MUST 同时作为应用门禁，不得互相替代。`nsh check` 首次下载 TypeScript 7 时 MUST 不需要 Node 运行时。

#### Scenario: App gate runs check and build
- **WHEN** `cargo xtask check` 或 `cargo xtask build` 对 desktop、TV、mobile 或 harness 运行
- **THEN** 它在对应应用目录调用官方 `nsh` 命令，并在警告或错误时失败

#### Scenario: TypeScript 7 download needs no Node runtime
- **WHEN** 没有安装 Node 的机器首次运行 `nsh check`
- **THEN** NSH 下载并缓存 TypeScript 7 后完成类型检查，不需要 Node 运行时
