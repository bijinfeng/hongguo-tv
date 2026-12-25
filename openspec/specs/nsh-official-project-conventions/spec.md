# nsh-official-project-conventions Specification

## Purpose

规定红果的 TSX 应用与 desktop/TV 原生 Rust 扩展遵循 NSH 官方项目结构、版本闸、锁文件、生成目录、check/build/test 命令和 CI 安装约定，同时明确 harness 是纯 TSX Web 验收宿主，并保持 TSX UI 与 Rust 原生核心的职责边界。

## Requirements

### Requirement: TSX UI with Rust native core

产品 UI、页面组合与共享状态表现层 SHALL 保持为 TSX，原生能力、持久状态、网络、媒体与平台桥接 SHALL 保留在 Rust crate 中，并通过 NSH 的 `"rust": "native"` 与原生模块接口连接；desktop/TV 保留 `native` crate，`apps/harness` 是纯 TSX Web 验收宿主，不声明 `"rust": "native"` 也没有 native crate。NSH 官方库 `nsh-ui`（原名 `nsh-longbridge`）、`nsh-icon`、`nsh-icon-lucide` MAY 在 TSX 或 Rust 侧使用，但它们在工程上仍是 `nsh.json`/`nsh.lock` 管理的 NSH 模块；支持 Rust 用法 MUST NOT 被当作消除 TSX 工具链或全量重写 TSX 的理由。工程改造 MUST NOT 为了去除 Node 而将 TSX 重写为 Rust，也 MUST NOT 在 TSX 中引入 Node 或 React 运行时。

#### Scenario: UI changes stay in TSX
- **WHEN** 产品页面、共享组件或页面状态发生变化
- **THEN** 实现仍位于 `packages/app` 或 `packages/ui` 的 TSX 中，并由 `nsh check` 与 `nsh test` 验证

#### Scenario: Native capabilities stay in Rust
- **WHEN** TSX 需要持久状态、网络、媒体或平台行为
- **THEN** 它调用既有的 Rust 桥接或原生模块，而不是 Node API 或新的 JavaScript 运行时

#### Scenario: Harness stays pure TSX
- **WHEN** 构建或测试 `apps/harness`
- **THEN** 它不要求 `native` crate 或 `"rust": "native"`，通过 `nsh check`、`nsh build` 与 `nsh test` 完成 Web 验收

### Requirement: Single NSH toolchain and version gate

每个应用入口 SHALL 在 `nsh.json` 中声明兼容的 NSH 版本范围（当前 `>=0.11, <0.12`），并提交 `nsh.lock`；CLI、runtime 与核心首方 `nsh-*` crate（`nsh-base`/`nsh-core`/`nsh-engine` 等）SHALL 由 `.nsh-version`（当前 0.11.0）固定到同一版本；`nsh-icon`/`nsh-icon-lucide` 独立版本（当前 `=0.2.6`），`nsh-ui` 固定审核提交。安装的 `nsh` 不满足版本范围，或锁文件出现重复、混用、未经审核的 NSH 依赖来源时 MUST 失败。

#### Scenario: Version gate rejects mismatch
- **WHEN** 已安装的 `nsh` 不满足应用 `nsh.json` 的 `nsh` 范围
- **THEN** 任何 `nsh` 命令在构建前失败并说明要求版本与实际版本

#### Scenario: Lockfile and crate sources agree
- **WHEN** 应用构建并解析依赖
- **THEN** `nsh.lock` 与 `Cargo.lock` 将首方 NSH crate 固定到 `.nsh-version` 对应版本，`nsh-ui` 固定到审核过的提交，不存在重复或 Git patch 混用

### Requirement: Complete NSH lockfile validation

`cargo xtask deps check` MUST 同时校验三个 `apps/*/nsh.lock`、`Cargo.lock` 与 `fuzz/Cargo.lock`：核心首方 NSH 包版本与 `.nsh-version` 一致；`nsh-icon`/`nsh-icon-lucide` 的版本（`0.2.6`）、checksum 与来源合法；`nsh-ui` 固定审核提交 `eecc489a88380abb39e5d07a77f4a8a261301714`；三个应用的 `nsh.lock` 彼此一致；Cargo 锁文件中的核心 NSH crate 版本与来源一致。任一锁文件版本或来源不一致、checksum 不符或出现未审核提交时 MUST 失败。

#### Scenario: All app lockfiles are checked
- **WHEN** 运行 `cargo xtask deps check`
- **THEN** 三个应用的 `nsh.lock`、`Cargo.lock` 与 `fuzz/Cargo.lock` 都被校验，任一应用锁文件版本或来源不一致、checksum 不符或出现未审核提交时失败

### Requirement: Official app layout and generated types

三个 TSX 应用（desktop、TV、harness）SHALL 保留 `nsh.json`、`nsh.lock`、`App.tsx`、`App.test.tsx` 与扩展 `.nsh/tsconfig.json` 的 `tsconfig.json`；desktop/TV 还应有位于应用目录下的 `native` crate 并由 `nsh.json` 的 `"rust": "native"` 引用，harness MUST NOT 声明 native crate。`.nsh/` MUST 作为可删除并重建的生成目录，不提交、不手改其中类型、配置或产物。应用 `tsconfig.json` MUST 覆盖迁移后的 `*.test.ts` 测试，且 MUST NOT 用 `paths`/`baseUrl` 覆盖 `.nsh/tsconfig.json` 的类型路径。

#### Scenario: Generated directory is reproducible
- **WHEN** 删除 `.nsh/` 后运行 `nsh check` 与 `nsh build`
- **THEN** 应用重新生成类型、配置与构建产物并成功构建，不需要 Node 或已提交的生成文件

#### Scenario: TypeScript config drift is reported
- **WHEN** 应用的 `tsconfig.json` 不再扩展 `.nsh/tsconfig.json`，或遗漏 `.test.ts`/引入 `paths`/`baseUrl`
- **THEN** `nsh check` 或 xtask 检查报告该配置违规

#### Scenario: Harness layout has no native crate
- **WHEN** 检查 desktop、TV、harness 的 `nsh.json` 与目录结构
- **THEN** desktop/TV 声明 `"rust": "native"` 并带有 `native` crate，harness 没有该字段和 crate，但保留自己的 `nsh.json`、`nsh.lock` 与 `tsconfig.json`

### Requirement: Official check and build gates

每个应用入口 SHALL 同时通过 `nsh check` 做类型与 NSH 源检查、通过 `nsh build` 生成构建产物；`nsh check` 与 `nsh build` MUST 同时作为应用门禁，不得互相替代。`nsh check` 首次下载 TypeScript 7 时 MUST 不需要 Node 运行时。

#### Scenario: App gate runs check and build
- **WHEN** `cargo xtask check` 或 `cargo xtask build` 对 desktop、TV 或 harness 运行
- **THEN** 它在对应应用目录调用官方 `nsh` 命令，并在警告或错误时失败

#### Scenario: TypeScript 7 download needs no Node runtime
- **WHEN** 没有安装 Node 的机器首次运行 `nsh check`
- **THEN** NSH 下载并缓存 TypeScript 7 后完成类型检查，不需要 Node 运行时

### Requirement: Official nsh test suites

每个应用入口 SHALL 通过 `nsh test` 运行 `*.test.ts` 与 `*.test.tsx` 测试，并按需使用 `--junit`、`--coverage`、`--filter`、`--jobs`、`--release`、`--trace`。原 `tooling/test` 中的 TS 业务测试 MUST 迁为 `nsh test` 测试，使用真实 NSH 原语与依赖注入，不得继续用 `registerHooks`/`data:` 伪造 `nsh`；聚合入口 MUST 避免重复发现同一测试文件。

#### Scenario: Behavior suite uses nsh test
- **WHEN** desktop 或 TV 的行为套件运行
- **THEN** 它通过 `nsh test` 执行现有 `*.test.tsx` 与迁移后的 `*.test.ts` 套件，并保持与迁移前一致的通过与失败语义

#### Scenario: Business tests use real NSH primitives
- **WHEN** 原 `tooling/test` 的业务测试在迁移后运行
- **THEN** 它们使用真实 `signal`、`effect`、`batch`、`resource`、`Storage` 与依赖注入，由 `nsh test` 执行，不伪造 `nsh` 模块

### Requirement: Rust app test deduplication

Rust 原生 crate 的宿主测试 SHALL 通过官方 `cargo test`/`nsh-testing` 或 `nsh test` 运行，不得引入 `cargo-nextest` 作为重复测试运行器；`nsh test` headless 运行的应用 crate `cargo test` MUST NOT 与 workspace `cargo test` 重复执行，也不得因 `--target` 差异被遗漏。

#### Scenario: Rust app tests run once
- **WHEN** 运行完整测试门禁
- **THEN** 应用 crate 的 Rust 测试只由 `cargo test --workspace` 或 `nsh test` 之一执行，不会因 headless 与 `--target` 的差异重复运行或遗漏

### Requirement: Official CI setup and shared build caches

需要 NSH 的 CI job SHALL 通过官方 `native-shell/setup-nsh` action 安装 `.nsh-version` 指定的版本与所需组件；仓库包装 action MUST 保持 `.nsh-version` 为单一版本源。CI SHALL 固定 action 的完整 commit SHA，并为 Rust/NSH 构建产物使用按工具链、锁文件与目标分键的缓存，不得缓存凭据或签名材料。`setup-desktop` MUST NOT 安装 pnpm 或在准备阶段运行全量 `nsh check`，SHALL 使用 `cargo xtask prepare`/`doctor` 并把检查留给 package/verify；`setup-tv` SHALL 通过 xtask 输出环境变量并区分 `jdk`（25.0.3）与 `gradleJdk`（17）。

#### Scenario: Pinned NSH installation
- **WHEN** CI job 需要 NSH
- **THEN** 它调用仓库的 `setup-nsh` 包装 action，把 `.nsh-version` 传给官方 action，并按需安装 `android`、`web` 等组件

#### Scenario: Shared Rust cache is reusable
- **WHEN** 多个 job 编译相同的 Rust workspace 或应用 crate
- **THEN** 它们复用按工具链、锁文件和目标分键的缓存，且缓存不包含账号数据或签名材料

#### Scenario: Desktop and TV setup stays Node-free
- **WHEN** `setup-desktop` 或 `setup-tv` 运行
- **THEN** 除注释外没有 Node/pnpm 步骤，desktop 准备阶段不跑全量 `nsh check`，TV 的 JDK 17/25.0.3 输出与 `tooling/tv-toolchain.json` 一致

### Requirement: Official upgrade and dependency policy

升级 NSH SHALL 同步 `.nsh-version`、各应用 `nsh.json` 的版本范围、`nsh.lock`、`Cargo.toml`/`Cargo.lock` 中的核心首方 `nsh-*` crate、`tooling/tv-toolchain.json` 的 `nsh` 条目（版本、commit、embedding SHA256、runtime）以及 CI 所需组件，并通过依赖检查、`nsh check`、`nsh build` 与测试门禁。除 `nsh-icon`/`nsh-icon-lucide` 与 `nsh-ui` 外，首方 `nsh-*` 依赖 MUST 来自 crates.io 的同一版本；`nsh-icon`/`nsh-icon-lucide` 允许独立版本但必须校验 checksum 与来源；仅明确审核的 `nsh-ui`（原名 `nsh-longbridge`）允许固定 Git 提交，且不得用 `.cargo/config.toml` 将依赖整体改回 Git 源。

#### Scenario: Upgrade moves together
- **WHEN** 升级到新的 NSH 版本
- **THEN** 版本文件、锁文件、crate 依赖、`tv-toolchain.json` 的 NSH 条目与 CI 组件同步更新，并在合并前通过完整门禁

#### Scenario: Unapproved source fails
- **WHEN** 锁文件混用 NSH crate 版本、重复引入首方 crate、修改 `nsh-icon`/`nsh-icon-lucide` 的非法来源或 checksum，或将首方 crate 改到未审核来源
- **THEN** 依赖检查失败并指出违规依赖
