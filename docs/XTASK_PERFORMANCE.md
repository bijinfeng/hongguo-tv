# xtask 性能优化报告

## 结论

本次内存问题的主要来源是任务编排方式，而不是单个业务函数：多个 NSH／Cargo 子进程同时编译，子进程输出还被父进程完整缓存；`verify` 又把静态检查、编译、行为测试和设备套件串在同一入口里，容易在 Agent 已经手动验证后再次重复执行。发行、TV、实时宿主和 UI fixture 的重依赖全部进入一个二进制，也放大了每次冷启动的编译成本。

本次改动把入口分为轻量路由和重宿主，统一了任务资源预算，限制 Cargo 线程，并让进程日志直接流向终端。默认 `balanced` 档位最多同时运行两个编排任务；`low-memory` 档位固定一个任务和两个 Cargo 编译线程。完整 `verify` 不再在只读阶段重复执行 xtask 单测，单测在测试阶段执行一次。

## 根因排序

1. **编译任务无资源预算**：原实现可以同时启动四个目标的 NSH 任务，且每个任务内部还会启动 Cargo／链接器，峰值是多个编译器、链接器和 WASM 工具链的叠加。
2. **子进程输出整批缓存**：`process.output()` 会把每个并发任务的 stdout/stderr 留在内存，失败时才一次性写回；长编译日志会与编译内存叠加。
3. **冷启动依赖过宽**：原 `xtask` 单二进制同时包含 `axum`、`reqwest`、`rusqlite`、`zip`、`nsh-updater`、TV／UI／发布代码。格式、依赖锁校验或计划模式也要为这些代码付编译和链接成本。
4. **验收阶段重复工作**：`verify` 的只读阶段原本运行 xtask 单测，后面的 workspace test 又会运行同一批 xtask 单测。
5. **修复前本地与远端职责混杂**：pre-push、完整 verify、CI required gate 都承担门禁职责，缺少明确的“本地定向检查→一次完整门禁→远端复用提交结果”边界。

## 已实施的架构

### 轻量入口与重宿主

- `tooling/xtask` 现在只链接 CLI、进程 executor、scheduler、格式化、静态边界、契约、依赖锁、i18n、CI/workflow 检查和 verify 计划代码。
- 新增 `tooling/xtask-host`，承载 UI、开发 API、fixture、实时宿主、TV／设备、发行和完整 verify 编排。
- `cargo xtask fmt`、`lint`、`codegen`、`deps`、`i18n`、`ci`、`hooks`、`workflows` 以及 `verify --plan` 直接在轻量入口运行；其他命令透明转发到 `xtask-host`。
- `tool_manifest.rs` 和 `verify_plan.rs` 是两包共享的低依赖模块，避免复制工具清单校验和 verify 阶段定义。

这样常用 Agent 静态命令不会链接 `axum`、`rusqlite`、`zip`、`nsh-updater` 等重依赖。需要 UI／TV／发布能力时才编译和启动宿主包，命令表面保持一个入口。

### 资源感知调度

任务按资源类别计权：

| 类别      | 权重 | 示例                                    |
| --------- | ---: | --------------------------------------- |
| `Light`   |    1 | 格式、边界、契约、依赖和 workflow 检查  |
| `Compile` |    2 | Rust／NSH check、build、test 和 UI test |
| `Device`  |    4 | 隔离 Node 套件及设备／宿主类任务        |

调度档位：

| 档位         | 最大任务数 | 默认资源预算 |      Cargo 编译线程 |
| ------------ | ---------: | -----------: | ------------------: |
| `low-memory` |          1 |            2 |                   2 |
| `balanced`   |          2 |            4 |                   2 |
| `throughput` |     不限制 |       不限制 | 尊重现有 Cargo 设置 |

`--jobs N`、`HONGGUO_TASK_JOBS`、`HONGGUO_TASK_RESOURCE_UNITS` 和 `CARGO_BUILD_JOBS` 可进一步收紧预算。设备任务权重为 4，在 `balanced` 下会独占一个批次，避免模拟器／Gradle 与其他重任务叠加。

### 输出和阶段治理

- executor 使用 `Stdio::inherit()` 与 `status()`，不再保存并发进程的完整 stdout/stderr。
- `.cargo/config.toml` 的 `xtask` alias 在冷启动编译时固定 `build.jobs=2`；CLI profile 在 xtask 运行后继续约束子进程。
- `verify --plan` 只打印阶段、资源类别和预算，不启动 doctor、Cargo、NSH、Node 或设备任务。
- 完整 verify 的只读阶段不再运行 xtask 单测；`verify --quick` 仍保留 xtask 单测，完整 `test` 阶段负责一次 workspace 测试。
- 目标化 `test --target <target>` 只运行对应 NSH/TSX 入口；workspace Rust 套件由不带目标的完整测试或 `test --rust` 显式触发，避免 UI 改动扫全 workspace。
- pre-push 改为 `verify --quick`，完整 build、workspace test 和 UI 矩阵只由远端 required checks 运行一次。
- Android CI 复用 `package --target tv` 已完成的 `assembleDebug`／`lintDebug`，后续 Gradle 步骤只补 `assembleDebugAndroidTest`。
- macOS desktop entry 保留宿主行为测试，生产 `nsh check`／`nsh build` 由 UI job 独占，避免两个 job 重复编译。
- `status-web` 由 `ci jobs` 按 `services/status` 变更选择；应用或文档 PR 不再启动独立 Node runner。

## 开发到合并链路

| 阶段     | 推荐责任                                                            | 内存策略                                                      |
| -------- | ------------------------------------------------------------------- | ------------------------------------------------------------- |
| 开发     | `verify --quick --target <target>`、定向 UI／宿主测试               | 只跑受影响目标；低内存用 `--profile low-memory`               |
| 测试     | `check`、`build`、目标化 `test`；Rust workspace 用 `test --rust`    | NSH 任务按资源批次运行，Cargo 线程继承 profile                |
| 验收     | `ui test`、`tv <suite>`、`host <suite>`、真实入口和真实数据         | 设备任务独占资源；fixture 只覆盖边界，不替代真实流程          |
| 提交     | pre-commit 只读检查暂存内容，commit-msg 校验标题，pre-push 快速门禁 | 不自动改 index，不 stash/reset，不再额外启动完整编译          |
| PR／合并 | 远端 required checks 按 `ci jobs` 选择矩阵，`ci gate` 汇聚结果      | CI runner 使用 `throughput`，本地结果不冒充远端或真实宿主证据 |

代码和报告已完成本地验证；提交、推送、PR 和合并状态由本次交付流程单独记录。

## 推荐用法

```sh
# 先看会执行什么，不启动任务
cargo xtask verify --plan

# 16 GiB 或有交换压力的 Agent 机器
cargo xtask --profile low-memory verify --target desktop

# 日常本机默认
cargo xtask --profile balanced verify --target desktop

# 专用 CI runner
cargo xtask --profile throughput verify

# 明确限制编排任务和 Cargo 线程
HONGGUO_TASK_JOBS=1 CARGO_BUILD_JOBS=2 cargo xtask verify --target tv
```

## 验证证据

- `cargo fmt --all -- --check` 通过。
- `git diff --check` 通过。
- `cargo check --locked -p xtask` 通过。
- `cargo check --locked -p xtask-host` 通过。
- `cargo test --locked -p xtask`：100 个 xtask 测试和 2 个 browser wrapper 测试通过。
- `cargo test --locked -p xtask-host`：217 个宿主测试通过。
- `cargo clippy --locked -p xtask -p xtask-host --all-targets -- -D warnings` 通过。
- `cargo tree --locked -p xtask -e normal` 只保留轻量检查所需依赖；`axum`、`reqwest`、`rusqlite`、`zip`、`nsh-updater`、`tokio`、`tar` 和 `flate2` 只出现在 `xtask-host` 依赖树。
- `cargo xtask --profile low-memory verify --plan --target desktop` 成功输出单任务、2 资源单位计划。
- 轻量入口转发 `doctor --json` 已进入 `xtask-host`；当前本机因安装的 NSH 为 `0.11.0`、仓库锁定 `0.11.1` 而按预期失败，这是环境基线问题，不是路由失败。

双包并行测试时曾有一次已有的 timeout 敏感用例超过 5 秒断言；单独重跑该用例和随后完整 `xtask` 测试均通过，未观察到稳定回归。

## 未验证边界

当前 shell 没有可直接调用的 `nsh`／`dprint` 产品工具，因此没有运行真实 NSH 四目标冷构建、Gradle、AVD、macOS 窗口或真实 TV／Mobile 宿主验收。本次没有足够的前后对照 RSS／峰值采样，不能声称产品构建内存已经下降某个百分比。已确认的收益是架构约束：轻量命令不再编译重宿主，重任务并发和 Cargo 线程有上限，子进程日志不再在 executor 中累计。

## 后续基线

在具备固定 NSH、dprint、Android SDK 和目标设备的机器上，分别记录以下指标后再调整默认档位：xtask 冷启动 RSS、单目标和四目标 NSH 峰值 RSS、Cargo rustc 峰值、Gradle／AVD 峰值、完整 verify 总时长，以及 `balanced` 与 `low-memory` 的失败率。远端 CI 保持 `throughput`，本地 Agent 默认 `balanced`，检测到可用内存低于约 3 GiB 时切换 `low-memory`。
