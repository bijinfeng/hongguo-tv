# Design

## Context

见 `proposal.md` 的 Why。当前仓库是 NSH TSX + Rust 的桌面/TV 客户端：TS/TSX 约 337 个文件、6.2 万行（`packages/app/src` 2.95 万行、`packages/ui/src` 0.54 万行、`packages/app/test` 1.8 万行/69 个文件），Rust 约 218 个文件、7 万行、21 个 workspace 成员。NSH 0.10.0 由 `.nsh-version` 固定，Rust 1.97.0 由 `rust-toolchain.toml` 固定；desktop、TV、harness 三个应用都有 `nsh.json`、`nsh.lock` 和扩展 `.nsh/tsconfig.json` 的 `tsconfig.json`，其中只有 desktop/TV 声明 `"rust": "native"` 并带有 `native` crate，harness 是纯 TSX 的 Web 验收宿主。

工程层却仍由 Node/pnpm 驱动：根 `package.json` 有 34 个脚本和 8 个 devDependencies，`pnpm-lock.yaml` 约 1102 个包、5020 行，`node_modules` 约 365 MB（422 个 `.pnpm` 条目）；`tooling/src` 有 37 个 `.mjs`、约 1.1 万行，`tooling/test` 有 58 个 `.mjs`、约 1.05 万行（352 个测试）；`.config/lefthook.yml` 依赖 Lefthook、lint-staged、commitlint；`.github/workflows` 的 scope、checks、workspace、entry、titlebar、android、ui、security、extended 和发布 job 都安装 Node/pnpm，scope 由 `node tooling/src/cli.mjs ci:jobs` 计算，多个 workflow 还有内联 `node -e` 读取 JSON。

进一步 review 暴露了迁移前必须一并处理的工程债：约 225 个源码文件、310 处导入依赖 `@hongguo/*` npm workspace 别名（`packages/app` 51 个 exports、`packages/ui` 11 个、`packages/core-client` 2 个、`packages/contracts` 1 个）；`tooling/test` 的 58 个测试中有 23 个直接导入 `packages/*`，15 个通过 `node:module` 的 `registerHooks` 与 `data:` 模块伪造 `nsh`；`ci.yml` 的 `required` job 内联约 602 行 Python，`ci-gate.test.mjs` 靠正则提取后执行；`nsh-deps.mjs` 只校验 `Cargo.lock` 与 `fuzz/Cargo.lock`，漏掉三个 `apps/*/nsh.lock`；`tooling/tv-toolchain.json` 只记录 JDK 25.0.3，而 `tv-host.mjs` 另需 Gradle 宿主 JDK 17；`site.yml` 仍监听根 `package.json`/`pnpm-lock.yaml`/`pnpm-workspace.yaml` 并使用根 `.node-version`、`.npmrc` 与 `css-what` 覆盖；`release-preview.yml` 会原地修改已跟踪的 `apps/desktop/nsh.json`；工具版本在 workflow、脚本和文档中多处硬编码且互相矛盾（nextest 0.9.151、deny 0.20.2、llvm-cov 0.9.1、fuzz 0.13.2、fuzz nightly、Rust 1.97.0、Inno Setup 7.1.1 与文档中的 6.7.3/7.1.0、Chrome for Testing 148.0.7778.96、Gitleaks 8.30.1、syft v1.57.2）。`packages/contracts/src/generated.ts` 约 5107 行、`contracts/openapi.json` 约 8024 行/147 个 schema/44 个 operation，OpenAPI 生成器迁移不能低估。这些发现已并入下面的决策、规格与任务。

NSH 官方文档的定位很明确：TSX 适合多数应用，Rust 适合业务逻辑大而重的应用或原生能力；TSX 不需要 npm 或 `node_modules`，`nsh check` 自带 TypeScript 编译器，`nsh build`、`nsh test` 覆盖构建与测试（支持 `--junit`、`--coverage`、`--filter`、`--jobs`、`--release`、`--trace`），`nsh.json` 的 `nsh` 范围与 `nsh.lock` 锁定版本，`.nsh/` 是生成目录，`tsconfig.json` 扩展 `.nsh/tsconfig.json`，GitHub Actions 使用官方 `native-shell/setup-nsh`，Rust 宿主测试使用 `nsh-testing` 的 `Headless`，Rust 构建可选用官方推荐的 `huacnlee/cargo`。

用户明确保留 `apps/site`（Astro + Solid，Node/pnpm）和 `services/status`（Rust + Askama，`services/status/web/test/status-ui.test.mjs` 使用 `node --test`），二者不重写，但要与产品工具链隔离。

本地实测基线（2026-12-18，热缓存）：`cargo nextest run --workspace` 12.4 秒/532 个测试；desktop `nsh test` 25.2 秒/274 个测试；`node --test tooling/test` 4.7 秒/352 个测试；`cargo fmt + clippy` 1.8 秒；`nsh build` 25.3 秒（其中 Rust 22.6 秒，App.tsx 0.324 秒）；增量重编 `native-bridge` 47.9 秒。CI 历史 job 耗时：titlebar 1229 秒、android 1047 秒、ui 803 秒、desktop macOS 492 秒、workspace 293 秒、rust Windows 271 秒、rust macOS 174 秒、checks 96 秒、desktop Ubuntu 92 秒、security 35 秒、scope 12 秒；完整 run 约 1100 到 2900 秒。这些数字用于迁移前后对比，不是承诺。

## Goals / Non-Goals

**Goals:**

- 产品工程（desktop、TV、harness、packages、crates、tooling）完全不依赖 Node/pnpm，统一到 NSH + Cargo/Rust 工具链。
- 保留 TSX UI 与 Rust 核心的分工，按 NSH 官方项目约定固化应用结构、版本闸、锁文件、生成目录和 check/build/test 命令。
- 移除内部包对 npm `exports`/`@hongguo/*` 解析的依赖，把 TS 业务测试迁回官方 `nsh test`，让测试归属与运行器一致。
- 用 Rust `xtask` 承接现有全部工程编排能力，保持 `target-scoped-ci`、发布产物和验收标准不变。
- 让 `apps/site` 和 `services/status` 的 Node 使用成为显式、隔离、有独立版本源的例外，不回流到产品门禁；全仓门禁通过 `verify --all` 明确组合，不静默丢测试。
- 把工具版本、依赖锁校验、CI required gate、发布预览与更新清单收口到单一事实来源和可测试的 Rust 实现，使本地与 CI 命令可重复、缺工具时明确失败。

**Non-Goals:**

- 不把 TSX 重写为 Rust，不改 UI、业务状态、存储、网络、媒体协议或 Rust DTO。
- 不改写 `apps/site` 或 `services/status`，不把 status Web 测试迁出 Node，不做站点功能改动。
- 不替换 Cargo、NSH、clippy、rustfmt 等官方工具；Rust 测试直接使用官方 `cargo test`，不引入 `cargo-nextest`，不重写编译器、测试运行器或打包器。
- 不承诺测试或 CI 数量级提速，不通过删减门禁或降低验收标准换取速度。
- 不包含提交、推送、发布授权，也不混入无关重构。

## Decisions

### 1. 保留 TSX，按 NSH 官方定位分工

NSH 文档把 TSX 作为多数应用的首选，Rust 用于业务逻辑大而重或必须原生实现的部分。本仓库已有 6.2 万行 TSX UI 与页面状态，以及 21 个 Rust crate/service 承载持久状态、网络、媒体、provider 和平台桥接；把 TSX 全量重写为 Rust 成本高、风险大，而且并不是去除 Node 的前提。因此保留 `packages/app`、`packages/ui`、`packages/core-client`、`packages/contracts` 的 TSX，保留 `crates/native-bridge` 与 desktop/TV 的 `native` crate，TSX 通过 `"rust": "native"` 和原生模块接口调用 Rust；harness 作为纯 TSX Web 验收宿主不声明 native crate。NSH 官方库 `nsh-longbridge`、`nsh-icon`、`nsh-icon-lucide` 都提供 Rust 侧用法，但它们在工程上仍是 `nsh.json`/`nsh.lock` 管理的 NSH 模块；支持 Rust 用法既不消除 TSX 工具链，也不改变保留 TSX、只移除 Node 的结论。备选方案：纯 Rust 重写（拒绝：没有产品收益，破坏面过大）；继续保留 Node 工具链（拒绝：双工具链与 1102 个 npm 包维护成本高，且用户已决定去 Node）。

### 2. 内部包改用相对导入，移除 npm exports

当前 TSX 通过 `@hongguo/*` 与 `packages/*/package.json` 的 `exports` 互相引用：约 225 个源码文件、310 处导入；`packages/app` 有 51 个子路径出口，`packages/ui` 有 11 个，`packages/core-client` 有 2 个，`packages/contracts` 有 1 个。这些 `exports` 只服务于 Node/pnpm/TS 解析器，NSH 0.10.0（`138a434`）并不按 npm workspace 规则解析它们。实测结论如下：

- 跨目录相对导入（如 `../shared/foo`）在 NSH 0.10.0 下可用。
- 在 `tsconfig.json` 中写 `paths` 会覆盖 `.nsh/tsconfig.json` 的路径配置，导致 `nsh` 类型找不到；TypeScript 7 已移除 `baseUrl`，会报 `TS5102`。
- `nsh.json` 的 `resolve.alias` 可用，但必须指向具体文件、逐子路径配置，还要额外维护 `.d.ts`，不适合 60 多个子路径。

因此决定把产品 TS/TSX 的 `@hongguo/*` 导入机械改写为相对路径，删除 `packages/*/package.json`，包边界与允许的依赖方向改由 Rust `xtask` 检查。根 `tsconfig.json` 继续供编辑器覆盖 `packages/`（必要时排除 `apps/site`），各应用 `tsconfig.json` 继续扩展 `.nsh/tsconfig.json`，不引入 `paths`/`baseUrl`/`resolve.alias` 覆盖 NSH 生成类型；同时把 `packages/*/test/**/*.test.ts` 纳入各应用 `tsconfig.json` 的 include（当前只包含 `packages/*/test/**/*.tsx`），避免迁移后测试文件不在类型检查范围内。备选方案：保留 npm workspace 与 `exports`（拒绝：仍需要 Node 包解析元数据，且 NSH 不识别）；`resolve.alias` 逐文件映射（拒绝：配置量和 `.d.ts` 维护成本过高）。

### 3. TS 业务测试迁到 `nsh test`

`tooling/test` 目前有 58 个 `.mjs` 测试、352 个用例；其中约 23 个直接导入 `packages/*`，15 个通过 `node:module` 的 `registerHooks` + `data:` 模块伪造 `nsh`：`account-library-store`、`collection-model`、`detail-favorite`、`follow-client`、`follow-state`、`library-owner-transition`、`library-providers`、`navigation-policy`、`notifications-client`、`player-window`、`provider-page-scope`、`provider-search`、`reservations-client`、`search-discovery-provider`、`settings-state`。这些测试验证的是 TS 业务状态与页面模型，不是工程脚本，必须留在 TS 侧并用官方测试运行器执行。

`nsh test` 实测行为：

- 支持 `*.test.ts` 与 `*.test.tsx`，并提供真实的 `signal`、`effect`、`batch`、`resource`、`Storage` 原语。
- 从应用根目录能发现嵌套测试；直接 `nsh test tests` 会因该目录没有 `App.tsx` 失败，但 `nsh test tests/shared.test.ts` 可用。
- 应用内测试可以导入应用外的共享模块；应用根目录的聚合入口可以导入外部测试文件并注册测试，但若被导入的测试文件本身也在应用测试发现目录内，会重复发现、重复执行。
- headless 模式会先运行声明 `"rust": "native"` 的应用 crate 的 `cargo test`；指定 `--target` 时不会运行这些 Rust 测试，需要避免与 workspace 的 `cargo test` 重复执行。

迁移方案：把上述 15 个伪造 `nsh` 的业务测试与其余导入 `packages/*` 的业务测试迁为 `*.test.ts`/`*.test.tsx`，使用真实 NSH 原语，并在需要隔离平台/持久层时用依赖注入替代模块 hook；纯工具链、契约、发布、钩子测试迁为 Rust `xtask` 测试。纯 `packages/*` 测试放到应用测试发现目录之外，由应用根目录的聚合入口导入并只注册一次；测试清单做迁移前后 parity 对照，确保 352 个用例没有静默丢失。`cargo xtask test` 明确区分 TSX 套件与 Rust 套件，应用 crate 的 Rust 测试只由官方 `cargo test --workspace` 运行一次。备选方案：删除这些测试（拒绝：丢失业务回归覆盖）；把 TS 业务测试改写成 Rust（拒绝：测试对象是 TS 状态模型，会与实现脱节）。

### 4. 用 Rust `xtask` 统一工程入口

新增 `tooling/xtask` 作为 Cargo workspace 成员和 `xtask` 二进制，`.cargo/config.toml` 只添加 `[alias] xtask = "run --locked --package xtask --"`，不添加 source replacement 或 `[patch]`，不得把首方 `nsh-*` 依赖改回 Git 源。

CLI 使用 clap 嵌套子命令：`setup`、`doctor`、`tools install`、`prepare`、`fmt [--check]`、`lint`、`check`、`build`、`test [--rust]`、`coverage ui|rust`、`verify [--quick|--all]`、`security`、`codegen [--check]`、`deps check`、`ci jobs`、`ci gate`、`hooks install|check|run <hook>`、`dev`、`api`、`ui preview|test`、`package`、`release <subcommand>`、`tv <suite>`、`host <suite>`、`workflows --check`。它只做编排，官方能力优先交给 `nsh`、`cargo`、`rustfmt`、`clippy`、`cargo test`、`cargo fmt` 与 Cargo 文档测试；仅官方无等价能力时调用固定版本第三方工具：`dprint`（非 Rust 格式化）、`cargo deny`、`cargo llvm-cov`、`cargo fuzz`、`git-cliff` 与 Inno Setup `ISCC`。

现有脚本与迁移后入口的对应关系：

| 迁移前 | 迁移后 |
| --- | --- |
| `pnpm setup:workspace` / `doctor:workspace` / `setup:tools` / `setup:runtime` | `cargo xtask setup` / `doctor` / `tools install` / `prepare` |
| `pnpm fmt` / `fmt:check` / `lint` / `check` / `build` | `cargo xtask fmt` / `fmt --check` / `lint` / `check` / `build` |
| `pnpm test` / `test:rust` / `test:tooling` | `cargo xtask test` / `test --rust` / `nsh test` + `cargo test --locked -p xtask` |
| `pnpm coverage:ui` / `ui:test` / `ui:preview` | `cargo xtask coverage ui` / `ui test` / `ui preview` |
| `pnpm dev` / `dev:api` / `test:tv` | `cargo xtask dev` / `api` / `tv <suite>` |
| `pnpm verify` / `verify:quick` / `security` / `fuzz` | `cargo xtask verify`（产品，Node-free）/ `verify --quick` / `verify --all`（含 site/status）/ `security` / `fuzz` |
| `pnpm codegen` / `deps:check` / `ci:jobs` | `cargo xtask codegen` / `deps check` / `ci jobs`；required gate 由 `ci gate` 计算 |
| `pnpm hooks:install` / `hooks:check` | `cargo xtask hooks install` / `hooks check` |
| `pnpm package` / `release` | `cargo xtask package` / `release` |
| `pnpm dev:site` / `check:site` / `build:site` / `test:site` | 站点例外，保留在 `apps/site` 内由 `site.yml` 调用 |
| `pnpm test:status-web` | status 例外，保留 `node --test services/status/web/test/*.test.mjs`，放到独立 `status-web` job |

`xtask` 按模块拆分（`cli`、`process`、`doctor`、`tools`、`format`、`lint`、`check`、`test`、`codegen`、`ci`、`gate`、`hooks`、`ui`、`dev`、`fixtures`、`hosts`、`tv`、`release`、`workflows`）。`ci jobs`、`ci gate`、`doctor`、`fmt`、`lint`、`deps check`、`hooks`、`codegen` 只依赖 clap、anyhow、serde_json、toml、sha2 等轻量库；`tokio`、`axum`、`reqwest`、`gix`、`zip`、`rusqlite` 等重依赖放在 `full` feature 中，CI 的 scope/checks 可用最小 feature 构建。`ci jobs` 通过 `git diff --name-only` 获取变更路径（CI 已设置 `fetch-depth: 0`），不把 git 库编进 scope 二进制；`ci gate` 只读取 job 结果 JSON 与 required 规则，保持最小依赖。备选方案：继续用 shell 脚本（拒绝：Windows 可移植性差，JSON、zip、进程管理难测试）；把所有逻辑塞进 `build.rs`（拒绝：语义不符且难维护）；保留 `ci.yml` 内联 Python（拒绝：不可单测、版本与规则易漂移）。

### 5. 工具链矩阵与版本单一来源

| 职责 | 迁移后工具 | 迁移前 | 说明与备选 |
| --- | --- | --- | --- |
| TS/TSX 类型与 NSH 检查 | `nsh check` | `nsh check` + Oxlint | 官方内置 TypeScript 编译器，不需要 `node_modules` 或 Node 运行时；首次可能从 npm registry 下载 TypeScript 7，`doctor` 与 CI 负责缓存和网络失败诊断；`tsconfig.json` 启用 `noUnusedLocals`/`noUnusedParameters` 接替 Oxlint 的未使用检查 |
| TS/TSX 格式化 | `dprint`（独立 Rust CLI，`dprint.json` 配置 TS/JSON/TOML/Markdown 插件） | Oxfmt | NSH 0.10.0 没有官方格式化命令，因此这是官方工具优先原则下的受控第三方例外；固定版本与摘要，跨平台且幂等；同步 `.vscode/settings.json` 默认格式化器 |
| TS/TSX 静态检查 | `nsh check` 官方 TypeScript 编译器 + Rust xtask 边界检查 | npm 版 Oxlint | 不再引入 Oxlint：类型与未使用检查由官方 `nsh check` 负责，Node/React/内部包导入限制由 `boundaries.rs` 与 `agent_contract.rs` 负责，避免重复工具链与规则漂移 |
| TSX 测试 | `nsh test`（`--junit`、`--coverage`、`--filter`、`--jobs`、`--release`、`--trace`） | `nsh test` 包装脚本 + `node --test tooling/test` | 官方测试运行器；把 15 个伪造 `nsh` 与导入 `packages/*` 的业务测试迁为 `*.test.ts`/`*.test.tsx`（见决策 3），纯工具链测试迁为 Rust；保留 `coverage/ui/<target>.junit.xml`、`<target>.lcov.info` 与 `artifacts/ui/web/<target>/` |
| Rust 格式与 lint | `cargo fmt --all -- --check`、`cargo clippy --locked --workspace --all-targets -- -D warnings`、`clippy.toml` | 相同 | 增加 `clippy.toml` 的 `disallowed-methods` 规则，例如限制 xtask 之外直接创建 `std::process::Command` |
| Rust 测试与覆盖率 | `cargo test --locked --workspace --all-targets`、`cargo test --locked --workspace --doc`、`cargo llvm-cov` | 相同 | 使用官方 `cargo test`，不再引入 `cargo-nextest`；`nsh test` 对带 `"rust": "native"` 的应用也会跑应用 crate 的 `cargo test`；`--target` 会跳过这些 Rust 测试，因此 `cargo xtask test` 要明确拆分 TSX 与 Rust 套件，避免与 workspace `cargo test` 重复执行，`test --rust` 保持完整 workspace |
| 供应链 | `cargo deny --locked --config tooling/deny.toml check` | `cargo deny` + `pnpm audit` | 产品已无 npm 依赖；站点在自己的 workflow 里保留 `pnpm audit`，status Web 测试无 npm 依赖 |
| OpenAPI 与 TS 契约 | `cargo xtask codegen`：调用 `services/core-api` 的 `openapi` example + 基于 `oas3` 的 Rust OpenAPI 到 TypeScript 生成器 | `openapi-typescript`（npm） | 先以现有 `generated.ts`（约 5107 行，源自约 8024 行/147 个 schema/44 个 operation 的 `openapi.json`）做 golden parity；输出语义等价，允许一次经过审查的重新生成，不保留 Node 生成器；`typeshare`/`ts-rs` 只适合共享 DTO，需改注解且不直接覆盖 paths/operations，不能作为直接替代 |
| Git 钩子 | `cargo xtask hooks install|check|run`：Rust xtask 校验 Conventional Commits，暂存文件用 `git diff --cached --name-only` 获取，dprint/rustfmt 只读检查，pre-push 跑 `cargo xtask verify` | Lefthook + lint-staged + commitlint | 当前 `lint-staged --no-stash` 会让 `oxfmt` 改写暂存文件并重新暂存（`hooks-config.test.mjs` 明确断言此行为）；新策略改为只读，不执行 `git add`、不自动修复、不 stash、不改索引，失败时提示用户显式运行 `cargo xtask fmt`；跨平台由 Rust 二进制承担 |
| 工具安装与版本 | `cargo xtask tools install` + 结构化 `tooling/tools.json`（版本、安装来源、平台、独立二进制 SHA256） | `pnpm install` + `pnpm setup:tools` | 只覆盖官方工具链未提供的辅助工具：deny/llvm-cov/fuzz/fuzz nightly/dprint/git-cliff/Inno Setup 7.1.1/Chrome for Testing/Gitleaks/syft；Rust 版本仍由 `rust-toolchain.toml`（1.97.0）固定并移除 `cli.mjs` 中的硬编码，NSH 由 `.nsh-version`（0.10.0）固定；workflow 通过 xtask 读取，不重复硬编码 |
| 发布、归档与清单 | `cargo xtask release`：`serde_json`、`sha2`、`zip`、`flate2`/`tar`、`git-cliff`、`ISCC` 调用 | `release.mjs`、`update-manifest.mjs`、`zip.mjs`、`windows-installer.mjs`、`release-notes.mjs` | 用 golden fixtures 对比版本、摘要、归档布局和更新清单；desktop 保留官方 `nsh update-manifest`，TV 自定义 `tv-latest.json` 由 xtask 生成（见决策 7） |
| Fixtures、宿主编排与 UI 包装 | `cargo xtask` 子命令：`tokio`、`axum`、`reqwest`、`std::process`、`rusqlite` | `fixture-server.mjs`、`host-suite.mjs`、`tv-*.mjs`、`dev.mjs`、`ui-web.mjs`、`ui-components.mjs`、`ui-coverage.mjs` | fixture server 只作为开发/验收二进制或 feature，不进入产品发布包；`live-browser-wrapper` 保留 `execve` 进程身份，`tv-native-business` 复用 `rusqlite`，页面行为仍是 `*.test.tsx` |

**版本单一来源与 TV JDK**：`tooling/tools.json` 从当前只有 4 个 cargo 工具版本的对象升级为结构化清单，每项至少包含版本、安装来源/URL、支持平台与 SHA256。官方工具版本由各自来源固定：Rust 1.97.0 由 `rust-toolchain.toml`、NSH 0.10.0 由 `.nsh-version`、Cargo 依赖由 `Cargo.lock`；不再引入 `cargo-nextest` 与 Oxlint，因此不进入工具清单。需要固定的第三方辅助工具统一收口：`cargo-deny 0.20.2`、`cargo-llvm-cov 0.9.1`、`cargo-fuzz 0.13.2`、fuzz nightly `nightly-2026-11-01`（与 `fuzz/rust-toolchain.toml` 做一致性校验）、`dprint 0.67.1`、`git-cliff 2.14.2`、Inno Setup `7.1.1`（SHA256 `8a5a6711c3766a6e5fb74f280ba0e3551e719ce94538d901fdbd1f8f9920b3f0`）、Chrome for Testing `148.0.7778.96`、Gitleaks `8.30.1`、syft `v1.57.2`。`cli.mjs` 中硬编码的 1.97.0 删除；workflow 与 composite action 通过 xtask 读取/输出这些值，文档中的版本号同步更新。

`tooling/tv-toolchain.json` 的 JDK 拆成两项：`jdk`（NSH/Android 打包使用，25.0.3）与 `gradleJdk`（Gradle 宿主使用，17，对应 `TV_JAVA_HOME`）。`setup-tv` 用 xtask 输出 `GITHUB_OUTPUT`/`GITHUB_ENV`，不再内联 Node 读取 JSON；`doctor` 同时检查两个 JDK，缺失或版本不符时失败。

### 6. NSH 官方工程约定与依赖校验

- 保留每个应用自己的 `nsh.json`、`nsh.lock`、`App.tsx`、`App.test.tsx` 与扩展 `.nsh/tsconfig.json` 的 `tsconfig.json`；`.nsh/` 保持 gitignore 且可删除重建。desktop/TV 保留 `"rust": "native"` 与 `native` crate；`apps/harness` 是纯 TSX Web 验收宿主，不声明 `"rust": "native"`，也没有 native crate。根 `tsconfig.json` 继续供编辑器覆盖 `packages/` 使用，必要时排除 `apps/site`。
- 每个入口同时保留 `nsh check` 与 `nsh build` 门禁；TSX 测试统一用 `nsh test`（含迁移后的 `*.test.ts`/`*.test.tsx` 业务测试），Rust 宿主测试如新增则用 `nsh-testing` 的 `Headless`，由 `cargo test`/`nsh test` 运行；`nsh test` 的聚合入口与 Rust 测试去重规则见决策 3。
- `.github/actions/setup-nsh` 继续作为官方 `native-shell/setup-nsh@v1` 的包装，读取 `.nsh-version` 单一版本源，需要时安装 `android`、`web` 组件。
- `deps check` 同时校验三个 `apps/*/nsh.lock`、`Cargo.lock` 与 `fuzz/Cargo.lock`：`nsh.lock` 中核心首方 NSH 包（`nsh-base`/`nsh-core`/`nsh-engine` 等）版本必须与 `.nsh-version`（0.10.0）一致；`nsh-icon`/`nsh-icon-lucide` 允许独立版本（当前 `=0.2.3`），但必须校验 checksum 与来源合法；`nsh-longbridge` 固定审核提交 `abffc0390a413a874eb58b302a2d22a7fa09b2ee`；三个应用的 `nsh.lock` 彼此一致；`Cargo.lock`/`fuzz/Cargo.lock` 中的核心 NSH crate 版本同 `.nsh-version` 对齐，图标包与 longbridge 按各自来源校验；拒绝重复、混用版本和未经审核的 Git 源。
- 升级 NSH 时同步 `.nsh-version`、各应用 `nsh.json` 的 `nsh` 范围（当前 `>=0.10, <0.11`）、`nsh.lock`、`Cargo.toml`/`Cargo.lock` 的核心首方 `nsh-*` crate、`tooling/tv-toolchain.json` 的 `nsh` 条目（当前 0.10.0、commit `138a434`、embedding SHA256、runtime `android/release`）与 CI 组件；`.cargo/config.toml` 不得用 source replacement 把首方 crate 改回 Git 源。
- `huacnlee/cargo` 是 NSH 文档推荐给 Rust 应用的共享构建方案；本变更保留现有 `Swatinem/rust-cache` + `taiki-e/install-action` 以不改变编译器与缓存契约，把 `huacnlee/cargo` 留作迁移后的独立性能实验，不作为门禁依赖。

### 7. CI、发布与 Zed 借鉴

- scope job 不再安装 Node/pnpm：通过 rustup 使用 `rust-toolchain.toml` 固定的 Rust，运行 `cargo run --locked -p xtask -- ci jobs`（最小 feature 构建）。保持 `target-scoped-ci` 的分类表、文档类跳过、未知/共享路径回退完整矩阵、`GITHUB_OUTPUT` 输出键（`rust`、`desktop`、`tv`、`android`、`security`、`ui`、`entry`）和 entry matrix JSON 不变；`ci-paths.mjs` 中的 `isVersionOnlyPackageJsonChange` 随根 `package.json` 移除重新定义为 release policy/应用 manifest 的版本字段变化，并把 `tooling/test/ci-paths.test.mjs` 的用例迁为 Rust parity 测试。
- required gate 改为 `cargo xtask ci gate`：删除 `ci.yml` `required` job 内联的约 602 行 Python，以及 `ci-gate.test.mjs` 的正则提取执行方式。gate 读取实际 job 结果并执行双向校验：应跑 job 必须 `success`，应跳过 job 必须 `skipped`，实际多跑也算失败；`status-web` 纳入 required gate。Rust 测试覆盖成功、失败、取消、跳过、缺失与多跑组合。
- `ci.yml` 的 `checks` job 保持 Node-free：`cargo xtask fmt --check`、`lint`、`codegen --check`、`deps check`、`release check`、`cargo test --locked -p xtask`、`cargo xtask workflows --check`；新增隔离的 `status-web` job，只安装 `services/status/web/.node-version` 指定的 Node 并运行 `node --test services/status/web/test/*.test.mjs`，纳入 required gate 但不作为产品 job 的依赖。`workspace`、`entry`、`titlebar`、`android`、`ui`、`security` job 全部改用 `cargo xtask`、`nsh` 或 `cargo`；android 内联 Node JSON 读取改为 xtask 子命令。
- `extended.yml` 去掉 Node/pnpm，改用 `cargo xtask prepare` 与 `cargo xtask coverage ui`；保留 `cargo llvm-cov` 与 `cargo fuzz`。
- workflow 中的工具版本统一从 `tooling/tools.json` 读取（由 xtask 输出或安装）：Chrome for Testing `148.0.7778.96`、Gitleaks `8.30.1`、syft `v1.57.2`、Inno Setup `7.1.1` 等不再散落硬编码。
- 删除 `.github/actions/setup-pnpm`；`setup-desktop` 去掉 pnpm install 与当前会跑全量 `nsh check` 的 `pnpm setup:workspace`，改为目标相关的 `cargo xtask prepare`/`doctor`，把检查留给 `package`/`verify`；`setup-tv` 用 xtask 输出环境变量（`jdk` 与 `gradleJdk` 拆分，当前同时安装 17 与 25.0.3）；保留 `setup-nsh`。
- 发布工作流（`release-preview`、`release-publish`、`release-quality`、`release-validation`、`tv-release-candidate`）把 `pnpm package/release`、`node -e` 和内联 Node 脚本替换为 `cargo xtask package`/`release` 等子命令。`release-preview` 不再原地修改已跟踪的 `apps/desktop/nsh.json`（当前会加 `.preview`、改名、删除 updater），改为生成临时 preview 项目，或使用 `nsh package` 的 `--name`/`--id`/`--app-version`/`--build` 覆盖参数（需验证 updater 与 check/build 读取行为）；测试断言 preview 前后 `git status` 不变。
- 更新清单按端分工：desktop 继续调用官方 `nsh update-manifest`（`nsh-updater-manifest\0` 前缀、Ed25519 签名、原始字节签名，保持现有 `nsh.json` updater 配置）；TV 的 `tv-latest.json` 使用自定义 schema（`schemaVersion`、`channel`、`id`、`version`、`notes`、`platforms.android` 的 `versionCode`、`packageName`、`minSdk`、`abis`、`signingCertificateSha256`），由 Rust xtask 生成与校验。两者都用 golden fixtures 锁定字节格式、字段顺序与签名验证语义。
- 归档、安装器与宿主 helper 的迁移约束：
  - `zip.mjs` 的自定义解压是为了规避 Windows `tar.exe` 对 UTF-8 中文文件名的代码页问题；Rust `zip` crate 必须保留路径逃逸拒绝、加密拒绝、压缩方法 0/8 与 UTF-8 名称测试。
  - `windows-installer.mjs` 当前 `requireInnoSetup()` 接受 Inno Setup 6 或 7，未校验精确 7.1.1 与 `ChineseSimplified.isl`；`doctor` 与 `package` 必须精确校验版本和语言文件。
  - `live-browser-wrapper.mjs` 通过 `/usr/sbin/lsof` 找到 NSH 随机端口，写 request/ack 握手，再 `process.execve(browser, ...)` 让浏览器保持 NSH 管理的 PID 身份；Rust 迁移不能简单改成普通子进程，必须保留 exec 身份、超时、nonce/ACK 校验与清理，并有 macOS 集成测试。
  - `tv-native-business.mjs` 使用 `node:sqlite` 读取 Android 宿主 SQLite 快照，Rust xtask 复用 workspace 已有的 `rusqlite`。
  - `process.mjs` 的进程组管理、取消、SIGTERM 后 500ms SIGKILL、设备配置恢复与并发任务聚合语义必须保留。
  - `release-notes.mjs` 限制 16 KiB，要求 `## 本版更新`、`###`、`-` 结构；`release-publish.yml` 继续使用 `orhun/git-cliff-action@v4.9.1` 与 git-cliff `v2.14.2`（Rust），保留发行说明校验。
  - `release-quality.yml` 的 curl/jq 查询 CI 证据逻辑保留“复用成功 CI / 等待进行中 CI / 无 CI 时 fallback”语义，可继续留在 workflow 或后续迁入 xtask，但不能丢失。
- 借鉴 Zed 的工程做法：
  1. 使用 `cargo xtask` 作为仓库级工程入口，子命令模块化（参考 Zed 的 `tooling/xtask`）。
  2. 增加 `cargo xtask workflows --check`（参考 Zed 的 workflow 生成/校验），检查 action 固定完整 SHA、默认最小权限、产品 job 无 Node/pnpm、required job 名称与 `ci gate` 一致、workflow 不重复硬编码 `tools.json` 版本，并用测试验证能抓住注入的违规。
  3. 引入 `clippy.toml` 的 `disallowed-methods`，约束仓库级易错用法（如 xtask 之外直接启动子进程、`std::env::set_var`），例外集中声明；workspace 成员继承根 lints。
  4. Dylint 只在出现明确 lint 需求时再评估，不预先引入额外工具链与构建成本。
- `renovate.json` 同步调整：保留 cargo manager，新增 `tooling/tools.json` 的 regex manager，移除 Oxlint／Oxfmt／commitlint 的 npm 规则；站点的依赖更新留在 `apps/site`。

### 8. Site 与 status 的隔离边界

- `apps/site` 的源码、Astro/Solid 技术栈与行为不变。由于根 `pnpm-workspace.yaml`、`pnpm-lock.yaml`、`.node-version`、`.npmrc` 被移除，把站点包管理元数据收敛到 `apps/site`：生成 `apps/site/pnpm-lock.yaml`，把 `css-what: 8.1.0` 覆盖从根 `pnpm-workspace.yaml` 移到 `apps/site/pnpm-workspace.yaml` 的 `overrides`，把 `.node-version` 与 `.npmrc` 移到 `apps/site/`。`site.yml` 改为 `working-directory: apps/site` 执行 `pnpm install --frozen-lockfile --ignore-scripts`、`fetch:releases`、`check`、`test`、`build`，触发路径只监听 `apps/site/**` 与 `.github/workflows/site.yml`，不再依赖根 `package.json`、`pnpm-lock.yaml`、`pnpm-workspace.yaml`。
- `services/status` 的 Rust 服务与模板不变；`services/status/web/test/status-ui.test.mjs` 原样保留，不进入产品 `cargo xtask verify`。为它增加 `services/status/web/.node-version` 作为独立固定 Node 版本源，`status-web` job 只读取该文件并运行 `node --test services/status/web/test/*.test.mjs`。
- 产品命令不调用站点或 status Web 的 Node 步骤；`cargo xtask verify` 只覆盖产品工作区且保持 Node-free。`cargo xtask verify --all` 是显式的全仓门禁，组合产品 verify、站点检查与 status Web 测试；需要 Node 时明确报出缺失的例外工具，不能静默跳过。站点由 `site.yml` 独立门禁，status Web 测试由 `status-web` job 纳入 required gate，保证没有测试被静默丢弃。

### 9. 验证策略与性能预期

- 增加一条“产品路径无 Node”的 guard 测试：扫描根配置、产品 workflow、脚本、文档、`.vscode/` 与 `.oxlintrc.json`/`.oxfmtrc.json` 中的 `node`、`pnpm`、`npm`、`npx`、`setup-node`、`setup-pnpm`、`lefthook`、`commitlint`、`lint-staged` 以及 `node_modules` schema 引用，只允许 `apps/site` 与 `services/status/web` 白名单；测试本身在 Rust 中运行。
- 在 PATH 去掉 `node`、`npm`、`pnpm`、`npx` 且没有 `node_modules` 的环境中运行产品 `cargo xtask doctor`、`fmt --check`、`lint`、`check`、`build`、`test`、`security`、`verify` 与 hooks；验证 `nsh check` 首次从 npm registry 下载 TypeScript 7 后可在无 Node 环境下通过，并记录缓存/离线失败诊断；对 `ci jobs`、`ci gate`、release record/manifest/archive、codegen、tools 与 hooks 跑 parity fixtures；真实流程仍按桌面真实数据与 TV 模拟器验收。
- 在带 Node 的环境中额外运行 `cargo xtask verify --all` 与 `site.yml` 等价步骤，确认 site/status 例外被显式覆盖而不是被产品 verify 跳过。
- 性能预期要如实说明：TSX 测试仍由 `nsh test` 执行，Rust 测试改用官方 `cargo test` 后不再享受 nextest 的进程级并行优势，但省掉了一套第三方运行器；`tooling/test` 的 352 个测试迁到 Rust 或 `nsh test` 后可能因省去 Node 进程启动略快，但量级有限。CI 的主要耗时在 Rust/NSH 编译、浏览器与 Android 模拟器（titlebar 1229 秒、android 1047 秒、ui 803 秒、workspace 293 秒），去掉 `setup-node` 与 `pnpm install` 主要节省每个 job 十几秒到几十秒的安装开销（冷缓存更多），`xtask` 首次编译会增加几秒，靠缓存抵消。整体预期是完整矩阵节省几十秒到几分钟，而不是成倍提速；收益主要在于少维护一套工具链、少 1102 个 npm 包和 365 MB 依赖、少一组散落版本号，以及命令与门禁更一致。迁移后记录实际对比数据，不承诺固定倍数。

## Risks / Trade-offs

- **`xtask` 变成大单体，编译拖慢 scope/checks** → 模块化并用 feature 拆分重依赖，`ci jobs`/`ci gate` 只用轻量依赖和 `git diff`/结果 JSON；CI 缓存 `xtask` 产物；若仍慢，可拆出最小 `xtask-ci` 二进制。
- **内部包相对导入改写面大** → 约 225 个文件、310 处 `@hongguo/*` 导入；用机械化 codemod 单独提交，逐包通过 `nsh check`/`nsh build`/`nsh test` 与 xtask 边界测试，保留根 `tsconfig.json` 供编辑器使用，删除 `packages/*/package.json` 后确认没有残留 npm 解析。
- **TS 业务测试迁移失真或重复执行** → 15 个伪造 `nsh` 的测试改用真实 NSH 原语与依赖注入，测试清单做 352 个用例的 parity 对照；聚合入口放在应用发现目录之外，避免重复发现；明确区分 TSX 与 Rust 套件，应用 crate 的 `cargo test` 只跑一次。
- **`nsh check` 首次下载 TypeScript 7 受网络影响** → `doctor` 与 CI 提前提示/缓存，离线且未缓存时给出明确错误；仍不需要 Node 运行时，不把下载失败误判为需要 Node。
- **Rust OpenAPI 到 TS 生成器与 `openapi-typescript` 输出不等价** → 先用 golden parity 测试锁定约 5107 行 `packages/contracts/src/generated.ts` 的语义和格式（源自约 8024 行/147 个 schema/44 个 operation 的 `openapi.json`），必要时一次性重生成并审查 diff，再用 `nsh check` 验证所有消费方；解析使用 `oas3`，不手写 YAML/JSON 解析。`typeshare`/`ts-rs` 不能直接覆盖 paths/operations，只作为 DTO 退路，不保留 Node 生成器。
- **Git 钩子行为变化或跨平台误改暂存区** → pre-commit 从当前自动格式化并重新暂存改为只读拒绝，失败时提示运行 `cargo xtask fmt`；钩子逻辑全部在 Rust 二进制中，测试覆盖 Windows/macOS/Linux 路径、暂存区与工作树字节不变、未暂存改动不被格式化；`hooks check` 检测安装漂移。
- **CI 迁移漏门禁或变慢** → 保留 `target-scoped-ci` 语义，required gate 改为 `ci gate` 双向校验（应跑必须成功、应跳过必须 skipped、多跑也失败）；迁移前后跑同一组 parity 用例，逐 job 对比 scope 输出与耗时；status/site 测试移到显式隔离 job，不删除任何测试；workflow 版本统一从 `tools.json` 读取，防止再次漂移。
- **Release preview 污染工作树或与正式包不一致** → preview 使用临时项目或经测试的 `nsh package` 覆盖参数，测试断言 `git status` 不变，并与正式包的版本、updater、产物布局做 golden 对比；若覆盖参数不足以表达 preview，临时项目必须复制同等 manifest 变换并验证 `nsh check`/`build`。
- **发布、签名与更新清单回归** → desktop 保留官方 `nsh update-manifest` 的 `nsh-updater-manifest\0` 前缀、Ed25519 与原始字节语义；TV 用 golden fixtures 锁定 `tv-latest.json` 的全部字段（`versionCode`、`packageName`、`minSdk`、`abis`、`signingCertificateSha256` 等）；先跑 preview/dry-run 再跑正式发布；签名密钥与凭据不进入缓存和日志。
- **归档、安装器与宿主 helper 的平台语义丢失** → Rust `zip` crate 保留路径逃逸/加密拒绝、方法 0/8 与 UTF-8 中文名测试；Inno Setup 精确校验 7.1.1 与 `ChineseSimplified.isl`；`live-browser-wrapper` 保留 `lsof` 端口发现、request/ACK 握手、`execve` PID 身份、超时与清理并做 macOS 集成测试；`tv-native-business` 复用 `rusqlite`；`process.mjs` 的进程组、取消、500ms SIGKILL 与设备配置恢复逐项测试。
- **站点或 status 隔离漂移** → 站点源码不改，只移动包管理元数据、锁文件、`.node-version`、`.npmrc` 与 `css-what` 覆盖；`site.yml` 只监听站点路径和自身配置；`services/status/web/.node-version` 固定 status Web 的 Node；guard 测试防止产品 job 引入 Node；`verify --all` 显式覆盖例外。
- **性能预期落空** → 先记录基线，再在迁移后对比 setup/install 节省与 `xtask` 编译开销；不承诺数量级提升，按实测决定是否引入 `huacnlee/cargo` 或拆分 scope 二进制。
- **TS/TSX 静态规则弱化** → 按“官方工具优先”移除 Oxlint：`nsh check` 继续负责类型与 NSH 源检查，`tsconfig.json` 启用 `noUnusedLocals`/`noUnusedParameters` 接替未使用检查，xtask 边界检查负责 Node／React／内部包导入限制；任何规则缺口必须在迁移 parity 测试中列出并补齐，不重新引入重复的第三方 linter。

## Migration Plan

1. 记录基线并建立 fixtures：门禁命令、耗时、测试计数（含 352 个 tooling 用例）、CI job 耗时、工具版本、三个 `nsh.lock` 与 Cargo 锁摘要、`contracts/openapi.json`、`packages/contracts/src/generated.ts`、release record、desktop `nsh update-manifest` 与 TV `tv-latest.json`、归档布局（含中文 UTF-8 文件名）、发行说明、hooks 行为、`ci-gate` required 矩阵。
2. 增加 `tooling/xtask` 骨架（alias、CLI、进程封装、doctor、结构化 `tooling/tools.json`、`tools install`、`prepare`）与 `tooling/tv-toolchain.json` 的 JDK 拆分；此时 Node 工具仍可运行。
3. 迁移纯检查与选择器（`ci jobs`、`ci gate`、`deps check` 全锁校验、boundaries、agent contract、`tooling/README.md` 入口清单、fmt、lint、tools、hooks、`workflows --check`），补齐 parity 测试并切换本地用法。
4. 迁移 `check`/`build`/`test`/`coverage`/`codegen`/`security`/`verify` 编排，验证 JUnit、LCOV、契约漂移与 `test --rust` 去重；把 15 个伪造 `nsh` 与导入 `packages/*` 的业务测试迁到 `nsh test`，纯工具链测试迁到 Rust，完成 352 个用例的归属对照。
5. 把 `@hongguo/*` 导入改为相对路径，删除 `packages/*/package.json`，修正各应用 `tsconfig.json` 的 `.test.ts` include（当前只包含 `../../packages/*/test/**/*.tsx`），确认 `nsh check`/`build`/`test` 与边界检查全部通过。
6. 迁移 `dev`、`ui preview|test`、fixtures、host/TV 套件到 Rust `xtask`，同步迁移 `live-browser-wrapper`（保留 `execve`/握手/超时/清理）、`tv-native-business`（复用 `rusqlite`）与 `process.mjs` 的进程组/取消/500ms SIGKILL/设备配置恢复语义。
7. 迁移 package/release/archive/update-manifest/windows-installer/release-notes 到 Rust：desktop 保留官方 `nsh update-manifest`，TV 生成自定义 `tv-latest.json`，ZIP 使用 `zip` crate，Inno 精确校验 7.1.1 与 `ChineseSimplified.isl`，`release-preview` 改用临时项目或验证过的 `nsh package` 覆盖参数，用 golden fixtures 验证。
8. 切换 CI 与发布 workflow/action 到 xtask、NSH 和 Cargo；`required` 改用 `ci gate`；增加隔离的 `status-web` job（读取 `services/status/web/.node-version`）；把站点包管理元数据收敛到 `apps/site` 并更新 `site.yml`；workflow 版本改从 `tools.json` 读取；产品 job 去掉 Node setup。
9. 删除根 Node 文件、配置和脚本（`package.json`、`pnpm-workspace.yaml`、`pnpm-lock.yaml`、`.node-version`、`.npmrc`、`.oxlintrc.json`、`.oxfmtrc.json`、`node_modules`、`tooling/package.json`、`.config/lefthook.yml`、`tooling/src/*.mjs`、`tooling/test/*.mjs`、`.github/actions/setup-pnpm`）；更新文档、`AGENTS.md`（≤3072 字节）、`apps/tv/android/README.md`、`.vscode/`、`renovate.json` 与 `tooling/README.md`。
10. 在 PATH 不含 Node/pnpm 的环境中完整验证 `cargo xtask doctor`、`fmt --check`、`lint`、`check`、`build`、`test`、`security`、`verify` 与 hooks；在带 Node 的环境中运行 `verify --all`、site 与 status-web；运行 CI 和真实桌面/TV 验收；对比基线并记录结果。

回滚策略：每个阶段可独立回退；在删除 Node 工具前保留旧脚本，Rust 实现出现 parity 失败时可暂回旧入口，不阻塞其他阶段。切换完成后如需回滚，回退对应切换提交，不在日常分支临时混入 Node 脚本。迁移提交不混入产品功能或 UI 改动。

## Open Questions

- 是否在迁移后采用 `huacnlee/cargo` 作为跨项目共享 Cargo 构建缓存，可基于 CI 实测结果单独决定；它不改变本变更的接口、门禁或任务拆分。
