# node-free-engineering-toolchain Specification

## Purpose

规定红果产品工程的开发、内部包解析、校验、测试、代码生成、Git 钩子、CI 门禁与发布入口只依赖 NSH 和 Rust 工具链，不依赖 Node.js 或 pnpm；工具版本由 `tooling/tools.json` 等单一来源固定，并把站点与 status 的 Node 使用隔离为显式例外。

## Requirements

### Requirement: Node-free product commands

产品工作区的开发、检查、构建、测试、覆盖率、验证、安全、代码生成、打包、发布、CI 选择与门禁入口 SHALL 由 Rust `xtask`、Cargo 与 NSH CLI 提供。当 PATH 中没有 `node`、`npm`、`pnpm`、`npx` 且工作区没有 `node_modules` 时，这些入口 MUST 仍可运行，并在失败时返回非零退出码。`nsh check` 首次使用 MAY 从 npm registry 下载 TypeScript 7，但 MUST 不需要 Node 运行时；`doctor` 与 CI MUST 缓存并在网络不可用时给出明确诊断。

#### Scenario: Product gate without Node
- **WHEN** 开发机或 CI 在没有 Node/pnpm 且没有 `node_modules` 的环境中运行产品门禁
- **THEN** `setup`、`doctor`、`fmt`、`lint`、`check`、`build`、`test`、`verify`、`security`、`codegen`、`package`、`release`、`ci jobs`、`ci gate` 与 `hooks` 均由 NSH/Cargo/Rust 工具完成

#### Scenario: Missing tool fails loudly
- **WHEN** 必需的 NSH、Cargo、格式化、lint 或测试工具缺失或版本不符
- **THEN** 命令以非零退出码失败并指出缺失的工具与修复方式，不得跳过检查后返回成功

#### Scenario: TypeScript 7 download needs no Node runtime
- **WHEN** 没有安装 Node 的机器首次运行 `nsh check`
- **THEN** NSH 可以下载并缓存 TypeScript 7，`nsh check` 正常完成；离线且未缓存时失败并说明需要网络或缓存，而不是要求安装 Node

### Requirement: Root Node workspace removed

根目录与产品工作区 MUST NOT 保留 Node/pnpm 工作区配置、锁文件、版本文件、依赖目录、内部包 npm 元数据或 Node 脚本，包括根 `package.json`、`pnpm-workspace.yaml`、`pnpm-lock.yaml`、`.node-version`、`.npmrc`、`node_modules`、`.config/lefthook.yml`、`tooling/package.json`、`tooling/src/*.mjs`、`tooling/test/*.mjs` 与 `packages/*/package.json`。TSX 类型检查所需的 `tsconfig.json` SHALL 保留并继续扩展 `.nsh/tsconfig.json`；不得保留 `.oxlintrc.json`、`.oxfmtrc.json` 或 `oxlint.json`，`dprint.json` 与 `.vscode/` 配置 MUST NOT 引用 `node_modules`。

#### Scenario: Clean checkout has no root Node workspace
- **WHEN** 检查干净检出
- **THEN** 根目录不存在 Node/pnpm 清单、锁文件、版本文件或 `node_modules`，产品脚本不再调用 `node`、`npm`、`pnpm`、`npx`、Lefthook、commitlint、lint-staged、Oxlint 或 Oxfmt

#### Scenario: TypeScript config still resolves
- **WHEN** 对 desktop、TV 或 harness 运行 `nsh check`
- **THEN** 各应用 `tsconfig.json` 扩展 `.nsh/tsconfig.json` 并通过生成类型完成检查，不依赖 `node_modules`

#### Scenario: Editor and tool configs are Node-free
- **WHEN** 检查 `.vscode/`、`dprint.json` 与残留的 `.oxlintrc.json`/`.oxfmtrc.json`/`oxlint.json`
- **THEN** 不存在 Oxlint 配置、`./node_modules/...` schema 引用或 npm 版工具路径，编辑器推荐的格式化器与 CLI 一致

### Requirement: Internal packages resolve without Node package metadata

产品 TS/TSX 跨包导入 SHALL 使用相对路径，MUST NOT 依赖 `@hongguo/*` npm workspace 别名或 `packages/*/package.json` 的 `exports`；这些内部 `package.json` MUST 删除。根 `tsconfig.json` SHALL 保留供编辑器使用，各应用 `tsconfig.json` MUST 扩展 `.nsh/tsconfig.json` 并覆盖迁移后的 `.test.ts`；`tsconfig.paths`、`baseUrl` 与 `nsh.json.resolve.alias` MUST NOT 用于覆盖 NSH 生成的类型路径。包边界与允许的依赖方向 MUST 由 Rust `xtask` 检查。

#### Scenario: Relative imports pass official checks
- **WHEN** desktop、TV 或 harness 运行 `nsh check`、`nsh build` 与 `nsh test`
- **THEN** 它们通过相对路径解析 `packages/*`，产品源码中没有 `@hongguo/*` 残留，`packages/*/package.json` 不存在

#### Scenario: Boundary violation fails
- **WHEN** 在产品源码中新增违反包边界的导入
- **THEN** `cargo xtask` 边界检查以非零退出并指出文件、导入与违反的规则

#### Scenario: TypeScript config drift is reported
- **WHEN** 应用 `tsconfig.json` 不再扩展 `.nsh/tsconfig.json`，或引入 `paths`/`baseUrl` 覆盖 NSH 类型
- **THEN** 检查失败并报告该配置违规

### Requirement: Rust-native quality gates

Rust 代码 SHALL 通过仓库固定的官方格式化、lint、测试、文档测试与供应链检查；TS/TSX 代码 SHALL 通过官方 `nsh check` 做类型与未使用检查，并由不依赖 Node 运行时的 `dprint` 做格式化、由 Rust `xtask` 做边界与仓库契约检查。官方工具链已有等价能力时 MUST 使用官方工具，不得引入 Oxlint、`cargo-nextest` 等重复第三方运行器；只有官方工具链没有等价能力时才允许使用 `tooling/tools.json` 固定的第三方辅助工具，例如 `dprint`（非 Rust 格式化）、`cargo-deny`、`cargo-llvm-cov` 与 `cargo-fuzz`。只读检查 MUST 不修改工作区文件；显式写入命令 MUST 可重复执行且结果幂等；契约生成物漂移 MUST 使检查失败。

#### Scenario: Read-only checks do not mutate
- **WHEN** 运行 `cargo xtask fmt --check`、`cargo xtask lint` 或 `cargo xtask verify`
- **THEN** 检查不修改任何文件，发现格式或规则违规时返回非零退出码并指出文件

#### Scenario: Explicit formatting is idempotent
- **WHEN** 运行 `cargo xtask fmt`
- **THEN** Rust 与受支持的 TS/TSX/JSON/TOML 文件被确定性地格式化，连续第二次运行不再产生变更

#### Scenario: Contract drift is detected
- **WHEN** `cargo xtask codegen --check` 发现提交的 `contracts/openapi.json` 或 `packages/contracts/src/generated.ts` 与 Rust 生成结果不一致
- **THEN** 命令失败并指出发生漂移的文件

### Requirement: Official NSH tests and reports

TSX 行为与业务测试 SHALL 通过官方 `nsh test` 运行，并支持 `--filter`、`--jobs`、`--junit <FILE>` 与 `--coverage`；原 `tooling/test` 中直接导入 `packages/*` 或通过 `registerHooks`/`data:` 伪造 `nsh` 的业务测试 MUST 迁为 `nsh test` 的 `*.test.ts`/`*.test.tsx`，使用真实 `signal`、`effect`、`batch`、`resource`、`Storage` 原语与依赖注入，MUST NOT 继续伪造 `nsh` 模块。纯工具链测试 SHALL 迁为 Rust 测试。测试聚合入口 MUST 避免重复发现同一测试文件；`nsh test` headless 运行的应用 crate `cargo test` MUST NOT 与 workspace `cargo test` 重复执行。测试与覆盖率命令 MUST 在任一测试失败时返回非零退出码，并在配置路径生成 JUnit 或覆盖率报告供 CI 上传。

#### Scenario: TSX suites produce JUnit
- **WHEN** `cargo xtask test` 运行 desktop、TV 或 harness 的 TSX 行为套件
- **THEN** 它调用 `nsh test`、生成 JUnit XML，并保留既有行为套件的覆盖范围

#### Scenario: Business tests run under nsh test
- **WHEN** 迁移后的业务测试运行
- **THEN** 它们由 `nsh test` 执行，使用真实 NSH 原语与依赖注入，原 `tooling/test` 的用例逐一有归属对照且没有重复执行或静默丢失

#### Scenario: Rust suites run through cargo test
- **WHEN** `cargo xtask test --rust` 运行
- **THEN** 它执行 workspace 的官方 `cargo test --all-targets` 与文档测试，应用 crate 的 Rust 测试只运行一次，任一失败即失败

#### Scenario: Coverage artifacts are generated
- **WHEN** `cargo xtask coverage ui` 或 `cargo xtask coverage rust` 运行
- **THEN** 它分别生成 TSX 覆盖率/JUnit 报告与 Rust LCOV 报告，且不需要 Node

### Requirement: Node-free Git hooks

仓库 SHALL 由 Rust `xtask` 安装和执行 Git 钩子：pre-commit 只读检查暂存文件，commit-msg 校验 Conventional Commits，pre-push 运行完整质量门禁。pre-commit MUST NOT 执行 `git add`、隐式 `--fix`、自动格式化并重新暂存、批量 stash/reset 或修改暂存区与工作树；发现格式违规时 MUST 以非零退出并提示运行 `cargo xtask fmt`。钩子缺失或配置漂移时 MUST 可被 `cargo xtask hooks check` 检测并以非零退出码失败。

#### Scenario: Pre-commit only checks staged files
- **WHEN** 提交只暂存了部分文件且工作区还有无关改动
- **THEN** pre-commit 只检查暂存文件，不修改暂存区或无关的工作区文件

#### Scenario: Format violation is rejected without mutation
- **WHEN** 暂存文件存在格式问题且工作树还有未暂存改动
- **THEN** pre-commit 以非零退出码拒绝提交，提示运行 `cargo xtask fmt`，且暂存区与工作树的字节内容保持不变

#### Scenario: Invalid commit message rejected
- **WHEN** 提交信息不符合 Conventional Commits
- **THEN** commit-msg 钩子以非零退出码拒绝提交并说明原因

#### Scenario: Hook installation is verifiable
- **WHEN** 运行 `cargo xtask hooks install` 与 `cargo xtask hooks check`
- **THEN** 安装的钩子调用 Rust xtask 入口，且 `hooks check` 能在不依赖 Node 的情况下发现缺失或内容漂移

### Requirement: Node-free CI orchestration

`ci.yml` 与 `extended.yml` 中的产品 job（显式隔离的 `status-web` 除外）SHALL 不安装或调用 Node/pnpm。CI scope 选择 SHALL 由 Rust `cargo xtask ci jobs` 计算，并保持 `target-scoped-ci` 的分类、回退和输出契约。required gate SHALL 由 `cargo xtask ci gate` 计算并执行双向校验：应运行 job 必须 `success`，应跳过 job 必须 `skipped`，实际多跑、缺失或失败 MUST 使 gate 失败；`status-web` job MUST 纳入 required gate。工作流与 composite action MUST 从 `tooling/tools.json` 等单一来源读取工具版本，不得重复硬编码。

#### Scenario: Scope selection runs without Node
- **WHEN** CI 在拉取请求上运行 scope job
- **THEN** 它只使用 Rust 工具计算与迁移前等价的 job 选择与输出，无法判定的路径回退到完整矩阵

#### Scenario: Product jobs avoid Node setup
- **WHEN** checks、workspace、entry、titlebar、android、ui、security、extended 或发布 job 运行
- **THEN** 除显式的 site/status 隔离任务外，没有任何步骤调用 `node`、`pnpm`、`npm`、`npx` 或 `actions/setup-node`

#### Scenario: Required gate is bidirectional
- **WHEN** `cargo xtask ci gate` 读取 job 结果
- **THEN** 应运行 job 成功且应跳过 job 为 `skipped` 时通过；应运行 job 被跳过、应跳过 job 实际运行、缺失或额外多跑时失败，`status-web` 包含在 required 集合中

### Requirement: Node-free release orchestration

发布工作流（`release-preview.yml`、`release-publish.yml`、`release-quality.yml`、`release-validation.yml`、`tv-release-candidate.yml`）SHALL 不安装或调用 Node/pnpm，发布元数据、归档、更新清单、发行说明与 Windows 安装器编排 MUST 由 Rust 工具完成并保持既有产物契约。`release-preview` MUST NOT 修改已跟踪的 `apps/desktop/nsh.json`，SHALL 使用临时 preview 项目或验证过的 `nsh package` 覆盖参数。

#### Scenario: Preview does not mutate tracked files
- **WHEN** 运行 `release-preview` 或等价的本地 preview 命令
- **THEN** 工作树中的已跟踪文件（尤其 `apps/desktop/nsh.json`）保持不变，preview 的名称、ID、版本、updater 与产物符合基线

#### Scenario: Release artifacts retain contract
- **WHEN** 生成或校验发行记录、归档、更新清单、发行说明与 Windows 安装器
- **THEN** Rust 实现产出与迁移前契约一致的版本、摘要和文件布局，不匹配时失败

### Requirement: Desktop and TV update manifest contracts

desktop 更新清单 SHALL 继续调用官方 `nsh update-manifest`，保持 `nsh-updater-manifest\0` 前缀、Ed25519 签名与原始字节签名语义。TV 更新清单 SHALL 由 Rust `xtask` 生成自定义 `tv-latest.json`，至少包含 `schemaVersion`、`channel`、`id`、`version`、`notes` 与 `platforms.android` 下的 `versionCode`、`packageName`、`minSdk`、`abis`、`signingCertificateSha256`。两端清单 MUST 由 golden fixtures 锁定字节格式、字段顺序与签名验证语义，任何字段或签名不匹配 MUST 使校验失败。

#### Scenario: Desktop manifest delegates to official CLI
- **WHEN** 生成 desktop 更新清单
- **THEN** xtask 调用官方 `nsh update-manifest`，产物的前缀、原始字节签名与 Ed25519 校验和基线一致

#### Scenario: TV manifest matches golden schema
- **WHEN** 生成 TV 更新清单
- **THEN** `tv-latest.json` 的字段、类型、顺序、Android 版本信息与签名证书摘要和 golden fixture 一致

#### Scenario: Manifest mismatch fails
- **WHEN** 清单中的版本、摘要、ABI、minSdk 或签名不匹配
- **THEN** 校验命令以非零退出码失败并指出不一致字段

### Requirement: Archive, installer, and host helper fidelity

ZIP 处理 SHALL 使用 Rust `zip` crate，并 MUST 保留路径逃逸拒绝、加密包拒绝、压缩方法 0/8 支持与 UTF-8 中文文件名测试（回归 Windows `tar.exe` 代码页问题）。Inno Setup 与 `doctor`/`package` SHALL 精确校验版本 `7.1.1` 与 `Languages\ChineseSimplified.isl`。`live-browser-wrapper` MUST 保留 `/usr/sbin/lsof` 随机端口发现、request/ACK 握手、`execve` 保持 NSH 管理的 PID 身份、超时、nonce/ACK 校验与清理，并有 macOS 集成测试。`tv-native-business` SHALL 复用 workspace 的 `rusqlite` 读取 Android 宿主 SQLite 快照。进程管理 MUST 保留进程组、取消、SIGTERM 后 500ms SIGKILL、设备配置恢复与并发任务聚合语义。

#### Scenario: ZIP safety and UTF-8 names
- **WHEN** 解包或校验包含中文 UTF-8 文件名的归档
- **THEN** 文件名正确还原；路径逃逸、加密包或未知压缩方法被拒绝，方法 0/8 正常处理

#### Scenario: Installer preflight is exact
- **WHEN** 运行 `cargo xtask doctor` 或打包 Windows 安装器
- **THEN** 缺少 Inno Setup 7.1.1 或 `ChineseSimplified.isl` 时失败，不再接受 6 或 7 的宽泛版本

#### Scenario: Browser wrapper keeps exec identity
- **WHEN** 在 macOS 上通过 `live-browser-wrapper` 启动浏览器
- **THEN** 端口发现、request/ACK 握手、nonce 校验、超时清理与 `execve` 后的 PID 身份符合基线，不退化为普通子进程

#### Scenario: SQLite and process lifecycle semantics are preserved
- **WHEN** TV 宿主读取 SQLite 快照，或长任务被取消/超时
- **THEN** 使用 `rusqlite` 得到与基线一致的数据，进程组按 SIGTERM、500ms 后 SIGKILL 的顺序清理，设备配置恢复且并发任务聚合结果不变

### Requirement: Isolated site package management

`apps/site`（Astro + Solid）允许继续使用 Node/pnpm，但 MUST 与产品工具链隔离：站点 MUST 拥有自己的 `apps/site/pnpm-lock.yaml`、`.node-version`、`.npmrc` 与 `apps/site/pnpm-workspace.yaml` 的 `overrides`（含 `css-what: 8.1.0`）；`site.yml` MUST 在 `apps/site` 内执行并只监听 `apps/site/**` 与自身 workflow。产品命令、锁文件与产品 CI job MUST NOT 依赖站点。

#### Scenario: Site builds in its own workflow
- **WHEN** 站点路径发生变化
- **THEN** `site.yml` 只在 `apps/site` 内安装 Node/pnpm 并运行 fetch、check、test、build，产品 job 不运行，根 Node 文件不参与

### Requirement: Isolated status Web test

`services/status` 的 Rust 服务与模板 SHALL 保持不变；`services/status/web/test/status-ui.test.mjs` MUST 原样保留，由 `services/status/web/.node-version` 固定 Node 版本并在独立 `status-web` job 中运行，且 MUST 纳入 required gate。Node-free 的产品 `checks` job MUST NOT 安装 Node/pnpm 或依赖该 job。

#### Scenario: Status web test stays isolated
- **WHEN** `services/status/web/test/status-ui.test.mjs` 运行
- **THEN** 它通过 `node --test` 在独立 `status-web` job 中执行，Node 版本来自 `services/status/web/.node-version`，Node-free 的产品 `checks` job 不安装 Node/pnpm

### Requirement: Explicit full-repo verify

`cargo xtask verify` SHALL 只覆盖产品工作区且保持 Node-free；`cargo xtask verify --all` SHALL 作为显式全仓门禁组合产品、site 与 status，并在缺少 Node 时明确失败而不得静默跳过。

#### Scenario: Product verify excludes exceptions
- **WHEN** 运行 `cargo xtask verify`
- **THEN** 它不调用站点或 status Web 的 Node 步骤，也不因这两个例外要求安装 Node/pnpm

#### Scenario: Verify all covers exceptions explicitly
- **WHEN** 运行 `cargo xtask verify --all`
- **THEN** 它组合产品 verify、站点检查与 status Web 测试；缺少 Node 时明确报错，不把例外当作已通过

### Requirement: Single-source tool versions

工具版本 SHALL 由仓库内单一事实来源固定：NSH 由 `.nsh-version` 与 `nsh.json` 版本范围约束，Rust 由 `rust-toolchain.toml` 与 `Cargo.lock` 约束，Rust 辅助工具、独立二进制工具与 CI 工具由结构化 `tooling/tools.json`（版本、安装来源/URL、支持平台与 SHA256）约束，仅覆盖官方工具链未提供的辅助工具：deny、llvm-cov、fuzz 与 fuzz nightly、dprint、git-cliff、Inno Setup `7.1.1`、Chrome for Testing、Gitleaks 与 syft；Oxlint 与 `cargo-nextest` 不再进入工具清单。工作流、composite action 与当前文档 MUST NOT 重复硬编码这些版本；Rust 版本 MUST 从 `rust-toolchain.toml` 读取，不得在脚本中硬编码。

#### Scenario: Workflow versions do not drift
- **WHEN** 检查 workflow、composite action 与当前文档
- **THEN** 工具版本与 `tooling/tools.json`/`rust-toolchain.toml`/`.nsh-version` 一致，没有散落的硬编码版本

### Requirement: Doctor and tool installation

`cargo xtask doctor` MUST 报告缺失、版本不符、摘要不符与修复方式，并在存在不满足项时以非零退出码结束；`cargo xtask tools install` MUST 安装固定版本并校验摘要。

#### Scenario: Version mismatch is reported
- **WHEN** 已安装的 NSH、Rust 工具链或辅助工具不满足 `.nsh-version`、`rust-toolchain.toml` 或 `tooling/tools.json`
- **THEN** `cargo xtask doctor` 失败并同时报告期望版本与实际版本

#### Scenario: Helper tools are pinned
- **WHEN** `cargo xtask tools install` 安装测试、供应链、覆盖率、模糊测试、格式化、lint 或发布辅助工具
- **THEN** 它安装 `tooling/tools.json` 固定的版本，并在有摘要时校验下载或安装结果

### Requirement: TV JDK split

`tooling/tv-toolchain.json` MUST 区分 `jdk`（25.0.3，NSH/Android 打包）与 `gradleJdk`（17，Gradle 宿主），`setup-tv` SHALL 通过 xtask 读取，`doctor` MUST 同时检查两者。

#### Scenario: TV JDKs are distinct and verified
- **WHEN** `cargo xtask doctor` 或 `setup-tv` 检查 TV 工具链
- **THEN** NSH/Android 打包使用 JDK 25.0.3，Gradle 宿主使用 JDK 17，缺失或错误版本时失败
