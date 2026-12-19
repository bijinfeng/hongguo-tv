# Proposal

## Why

红果的 UI 与页面逻辑已经以 TSX 为主，NSH 官方也把 TSX 作为多数应用的默认选择，TSX 本身不需要 Node 或 npm。当前仓库却同时维护 Node/pnpm 工作区和 Cargo/NSH 两套工程工具链：根 `package.json`、约 1100 个包的 `pnpm-lock.yaml`、约 365 MB 的 `node_modules`，以及 37 个 `.mjs` 入口（约 1.1 万行）和 58 个 Node 测试文件（约 1.05 万行）只用于编排 NSH、Cargo、CI、发布和 Git 钩子。进一步 review 还发现：内部包依赖 npm `exports` 与 `@hongguo/*` 别名（约 225 个源码文件、310 处导入，`packages/app` 51 个子路径、`packages/ui` 11 个）；15 个业务测试通过 `node:module` 的 `registerHooks` 伪造 `nsh`；工具版本散落在 workflow、脚本和文档中且互相矛盾；CI `required` job 内联约 602 行 Python；依赖检查漏掉三个应用的 `nsh.lock`；TV 同时需要 JDK 17 与 25 但清单只记录了一个；站点仍依赖根 Node 工作区；release preview 会原地修改已跟踪的 `apps/desktop/nsh.json`。用户已确认放弃把 TSX 全量重写为 Rust，保留 TSX，改为彻底移除产品工程中的 Node/pnpm，并按 NSH 与 Rust 的官方最佳实践重建工程层，把上述问题一并收口。

## What Changes

- 保留 TSX 作为 UI 与页面组合语言：`packages/app`、`packages/ui`、`packages/core-client`、`packages/contracts` 与 `apps/*` 的 TSX 入口不改写为 Rust；`crates/native-bridge` 和 desktop/TV 的 `native` crate 继续承载原生、持久状态、网络与媒体能力。NSH 官方库（`nsh-longbridge`、`nsh-icon`、`nsh-icon-lucide`）提供 Rust 侧用法，但仍是 `nsh.json`/`nsh.lock` 管理的 NSH 模块，不改变保留 TSX 的取舍。
- **BREAKING**：移除根 Node/pnpm 工作区及其配置与依赖：`package.json`、`pnpm-workspace.yaml`、`pnpm-lock.yaml`、`.node-version`、`.npmrc`、`.oxlintrc.json`、`.oxfmtrc.json`、`node_modules`、`tooling/package.json`、`.config/lefthook.yml`，以及迁移完成后的 `tooling/src/*.mjs`、`tooling/test/*.mjs` 与 `packages/*/package.json`。
- **BREAKING**：内部包改用相对导入，移除 `@hongguo/*` 的 npm `exports` 解析；`packages/app/package.json` 的 51 个出口与 `packages/ui/package.json` 的 11 个出口不再存在，包边界改由 Rust `xtask` 检查。保留根 `tsconfig.json` 供编辑器使用，应用 `tsconfig.json` 继续扩展 `.nsh/tsconfig.json`，不用 `tsconfig.paths`、`baseUrl` 或 `nsh.json.resolve.alias` 覆盖 NSH 生成的类型路径。
- **BREAKING**：以 Rust `xtask` 作为工程命令入口（`cargo xtask ...`），覆盖 `setup`、`doctor`、`tools install`、`prepare`、`fmt`、`lint`、`check`、`build`、`test`、`coverage`、`verify [--quick|--all]`、`security`、`codegen`、`deps check`、`ci jobs|gate`、`hooks`、`dev`、`ui preview|test`、`package`、`release`、fixtures 与宿主验收编排；继续使用现成的 Cargo 子命令与 NSH CLI，不重写编译器、测试运行器或打包器。
- **BREAKING**：遵循“能用官方工具的，不引入第三方工具”：TS/TSX 类型、未使用检查与构建测试使用官方 `nsh check`、`nsh build`、`nsh test --junit`/`--coverage`，不再使用 Oxlint；Rust 格式化、lint、测试与文档测试使用官方 `cargo fmt`、`cargo clippy -D warnings`、`cargo test`，不再使用 `cargo-nextest`。`tooling/test` 中的 TS 业务测试（含 15 个用 `registerHooks` 伪造 `nsh` 的用例）迁为 `nsh test` 的 `*.test.ts`/`*.test.tsx`，使用真实 NSH 原语与依赖注入，纯工具链测试迁为 Rust 测试；`nsh check` 首次使用可能从 npm registry 下载 TypeScript 7，但不需要 Node 运行时，`doctor` 与 CI 负责缓存与网络诊断。仅在官方工具链没有等价能力时保留固定版本第三方工具：`dprint` 负责非 Rust 格式化，`cargo-deny`、`cargo-llvm-cov`、`cargo-fuzz` 与发布／安全工具负责供应链、覆盖率、模糊测试和发布能力。
- **BREAKING**：Git 钩子改由 `cargo xtask hooks` 安装与执行，pre-commit 只读检查暂存文件，发现格式问题直接失败并提示运行 `cargo xtask fmt`，不再像当前 `lint-staged` 那样自动格式化并重新暂存；commit-msg 校验 Conventional Commits，pre-push 运行完整门禁；不再使用 Lefthook、lint-staged、commitlint。
- **BREAKING**：产品 CI 与发布工作流移除 Node/pnpm 安装与调用，scope 选择改为 Rust `cargo xtask ci jobs`，required gate 改为 `cargo xtask ci gate`（替代 `ci.yml` 内联约 602 行 Python），保持 `target-scoped-ci` 的既有行为与“应跑必须成功、应跳过必须 skipped、多跑也算失败”的双向校验；新增隔离的 `status-web` job 并纳入 required gate；`setup-nsh` 继续通过官方 `native-shell/setup-nsh` action 读取 `.nsh-version`。
- 工具版本收口到结构化 `tooling/tools.json`（版本、安装来源、平台、SHA256），覆盖 cargo-deny、llvm-cov、fuzz、dprint、git-cliff、Inno Setup 7.1.1、Chrome for Testing、Gitleaks、syft 与 fuzz nightly；workflow、action 和文档不再重复硬编码版本。TV 工具链清单拆分为 `jdk`（NSH/Android 打包，25.0.3）与 `gradleJdk`（Gradle 宿主，17），`setup-tv` 由 xtask 输出环境变量。
- 按 NSH 官方项目约定固化 TSX 工程：三个应用保留 `nsh.json`（`"nsh": ">=0.10, <0.11"`）、`nsh.lock`、扩展 `.nsh/tsconfig.json` 的 `tsconfig.json` 与 `.nsh/` 生成目录；desktop/TV 保留 `"rust": "native"` 与原生 crate，`apps/harness` 是纯 TSX Web 验收宿主，不声明 native crate。每个入口同时执行 `nsh check` 与 `nsh build`。`deps check` 同时校验三个 `apps/*/nsh.lock`、`Cargo.lock` 与 `fuzz/Cargo.lock`：核心首方 NSH 版本匹配 `.nsh-version`，`nsh-icon`/`nsh-icon-lucide` 独立版本、校验和与来源合法，`nsh-longbridge` 固定审核提交 `abffc0390a413a874eb58b302a2d22a7fa09b2ee`，各锁文件一致。
- 保留 `apps/site`（Astro + Solid，Node/pnpm）与 `services/status`（Rust + Askama，保留 `node --test` 的 Web UI 测试）为隔离例外：不改写其技术栈或产品行为；站点把 `pnpm-lock.yaml`、`.node-version`、`.npmrc` 与 `css-what: 8.1.0` 覆盖收敛到 `apps/site` 自身，`site.yml` 在 `apps/site` 内执行并只监听站点路径；status Web 测试放到带固定 Node 版本的独立 `status-web` job；`cargo xtask verify` 保持 Node-free，`cargo xtask verify --all` 作为显式全仓门禁组合产品、site 与 status。
- **BREAKING**：发布与打包修正已知陷阱：`release-preview` 不再原地修改已跟踪的 `apps/desktop/nsh.json`，改用临时 preview 项目或验证过的 `nsh package` 覆盖参数；desktop 继续调用官方 `nsh update-manifest`（`nsh-updater-manifest\0` 前缀、Ed25519、原始字节签名），TV 的自定义 `tv-latest.json` 由 Rust `xtask` 生成并用 golden fixtures 锁定；ZIP 处理改用 Rust `zip` crate 并保留中文 UTF-8 文件名、路径逃逸与加密/压缩方法检查；Inno Setup 与 `doctor` 精确校验 7.1.1 和 `ChineseSimplified.isl`；`live-browser-wrapper` 保留端口发现、request/ACK 握手与 `execve` 进程身份；`tv-native-business` 复用 workspace 的 `rusqlite`；保留 `process.mjs` 的进程组、取消、SIGTERM 后 500ms SIGKILL 与设备配置恢复语义。
- 更新 `README.md`、`AGENTS.md`（保持 3072 字节以内）、`docs/ENGINEERING.md`、`docs/development.md`、`docs/RELEASE.md`、`docs/README.md`、`tooling/README.md`、`apps/tv/android/README.md`（NSH 0.7.2 → 0.10.0、pnpm 命令 → `cargo xtask`）、`.vscode/`（dprint/rust-analyzer）、`renovate.json` 与相关 OpenSpec，清除产品路径上的 Node/pnpm 说明、Oxlint／nextest 现行配置和过期版本号。

## Capabilities

### New Capabilities

- `node-free-engineering-toolchain`: 规定产品工程的命令、内部包解析、格式化、lint、测试、覆盖率、代码生成、Git 钩子、CI 门禁与发布编排只依赖 NSH 与 Rust 工具链，工具版本由 `tooling/tools.json` 单一来源固定，并隔离 site/status 例外。
- `nsh-official-project-conventions`: 规定 TSX 应用与 desktop/TV 原生 Rust 扩展遵循 NSH 官方项目结构、版本闸、锁文件、生成目录、check/build/test 命令与 CI 安装方式，同时明确 harness 是纯 TSX Web 验收宿主。

### Modified Capabilities

无。既有 `target-scoped-ci` 的行为要求不变，迁移后的 Rust `ci jobs` 继续满足其分类、回退和 required gate 契约；`status-agent-observability` 亦不变。

## Impact

影响根目录工程配置、`tooling/`、`.config/lefthook.yml`、`.github/workflows/` 与 `.github/actions/`、`apps/*/nsh.json`/`nsh.lock`/`tsconfig.json`、`packages/*/package.json`、`packages/` 与 `apps/` 的 TS/TSX 导入路径、`tooling/test` 的测试归属、`packages/contracts/src/generated.ts` 的生成方式、`tooling/tools.json` 与 `tooling/tv-toolchain.json` 的结构、`Cargo.toml`/`Cargo.lock`、`apps/site` 的包管理元数据与锁文件、`services/status/web/.node-version`、`.vscode/`、`renovate.json`、`docs/`、`apps/tv/android/README.md` 与 `AGENTS.md`。不改变产品 UI、业务状态、存储、网络、媒体协议、Rust DTO 与 `services/status`/`apps/site` 的产品行为。`apps/site` 的源码与 Astro 构建不变，仅移动其包管理元数据与工作流入口；`services/status/web/test/status-ui.test.mjs` 原样保留。
