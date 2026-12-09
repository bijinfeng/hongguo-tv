# Working in this repository

1. Avoid unnecessary secondary labels and descriptions. Let the layout do the explaining.
2. 每次修改都要兼顾用户体验、开发体验和 AI Agent 的使用体验，三个都要变好，而且不能破坏现有功能。

- 先读 README.md 和 docs/README.md，按任务表读取相关规范、台账行与活跃 OpenSpec。四份契约在 `docs/`：`docs/PRODUCT.md` 范围、`docs/ARCHITECTURE.md` 装配、`docs/ENGINEERING.md` 工程与验收标准、`docs/feature-ledger.md` 证据。UI 读根目录 `DESIGN.md` 并使用本项目 NSH skills。历史与完整运行日志按需查阅，不每次通读全部文档。区分目标、实际实现与已验证行为。
- 两处按节读，不整份读：DESIGN 的 `Components` 约 25k 字符，只在改动涉及的组件或页面时读对应小节，改 token／颜色／字号时读对应契约段；`docs/feature-ledger.md` 只在确认某项当前状态时读对应小节，不把它当背景资料通读。
- 同一上下文内复用已读且未变的资料；先定位再读范围。按 ENGINEERING「上下文与工具输出」限制长日志、整份 JSON 和会话回读；不得因此省略适用规范、失败信息或真实验收。
- 目标是 NSH TSX + Rust、pnpm/Cargo 工作区。Go 仅为 legacy 行为参考，不增加 Go 业务、工具链或发行依赖；Rust 对齐后退役旧链路。
- 首次 `pnpm install --frozen-lockfile --ignore-scripts`、`pnpm setup`、`pnpm setup:tools`；工具诊断 `pnpm doctor`，完整验证 `pnpm verify`，依赖变化 `pnpm security`。工具缺失必须失败，不能静默跳过。
- NSH 版本唯一来源 `.nsh-version`；API 以各端 `.nsh/types/` 为准，由 `pnpm check` 生成；必须同时 check 和 build。不能加入 React/Vite/npm UI 依赖。
- 共享业务只在 packages/app，控件/主题/动效只在 packages/ui；apps/* 为薄入口。组件只运行一次，信号和 props 在绑定中读取。
- 视觉真相只有 DESIGN.md 的契约与产品代码两处，不建并行 HTML/CSS 稿；界面只看真实入口（`ui:preview`、`ui:test`、`dev --target`）。改界面按 DESIGN.md「改界面的做法」的顺序来；token 拥有的尺寸由 `packages/app/test/layout-contract.tsx` 在真实应用上断言。
- 每个 App 只有一个原生测试入口 `App.test.tsx`；共享套件通过该 App 的 `Preview.tsx` 按 `host.params.preview` 挂载，不为每个套件保留独立预览页。`nsh test` 每个入口只跑一个文件，避免并行启动多个客户端；新增套件时在共享 `Preview.tsx` 加分支，不复制页面。Web 宿主（`ui:test`）是 UI 回归默认宿主，原生入口只保留 Web 无法证明的 host-specific 套件。
- 应用界面图标统一使用固定版本的 Lucide 官方 SVG；从 nsh-icon-lucide 导入常量，直接用 nsh-icon 的 Icon 绘制，不增加图标包装或名称映射。禁止手写或手改图标 SVG/path、混用其他图标库；品牌标识与官方组件、系统原生控件自带图标除外。资源、适配与迁移状态见 DESIGN.md「统一图标」和 ENGINEERING.md。
- packages/app → ui/core-client → contracts；Rust http-api → core。持久状态目标归 Rust，页面状态归 TSX；第一阶段尚未完成持久状态迁移。
- 修改 Rust DTO 后 `pnpm codegen`，提交 OpenAPI 和 generated.ts，再 `pnpm codegen --check`。兼容 DTO 尚未生成，不能宣称所有旧接口已类型对齐。
- 不修改 upstream/hongguo/，不放宽私有接口检查。不把评论/选集完整详情写入历史，不读取旧客户端数据。
- Git hooks 不得 reset／checkout／stash 整个工作区，不得暂存未暂存的文件，不擅自提交或推送；保留不相关修改。pre-commit 允许格式化已暂存文件并只重新暂存这些文件：lint-staged 必须运行在 `--no-stash` 下，格式化器只能收到暂存版本，未暂存改动不得进入提交。部分暂存的保护行为有回归验证，不能靠放宽断言让它通过。
- 交付源码在当前主项目工作区修改、验收和提交，不在临时目录另起实现。旧临时 worktree 仅作只读迁移参考；按功能选择性迁回，保留主仓现有修复与并行改动。临时目录只放构建缓存、可再生验收产物，不把草稿或缓存计作已交付。
- 功能验收以正式入口、真实数据和实际使用流程为主；合成数据只验证边界与回归，其通过结果不能作为功能或 MVP 验收通过的标准。真实接口返回成功也不等于实际使用流程通过；缺少真实流程证据时保持已实现待真实验收，并分别记录数据来源、平台、源码与限制。
- UI 可见变化还要在真实宿主观察。headless TV 入口通过不等于真机、遥控、解码或独立安装包通过。
- 不提交 .local/、artifacts/、target/、.nsh/、runtime.generated.json 或凭据；记录未验证项，不把骨架、预览包和正式发行混淆。

## 重任务与内存

按设备实际可用内存决定并发度，不把低内存工作站的限制套到性能足够的机器：

- 运行前查 `free -h` 和目标磁盘；以 `available` 为准，不以主机总内存推断。低于约 3 GiB 时不要启动新的重任务，先停模拟器、Gradle daemon 和日志采集。
- TV AVD 内存按宿主分级：内存紧张的机器用 `-memory 1536 -cores 2`；内存充足（可用 ≥ 8 GiB）的机器可用默认值或更高。同一任务复用一个带可操作窗口的常驻模拟器，正常结束、失败或任务暂停时不自动执行 `adb emu kill`。仅在用户要求关闭、模拟器自身故障／硬件配置必须重启，或实际可用内存不足需要释放时关闭；保留应用数据与登录状态。
- 低内存机器同一时刻只跑一个重任务（模拟器、Gradle、Rust/Node 全量构建、`pnpm verify`、TV 验收套件），不要并行开多个后台测试或构建。内存充足时可并行构建与模拟器，但同一测试套件和 adb 设备仍串行，避免结果互相污染。
- 测试期间不要开实时 `adb logcat`；失败后用 `adb logcat -d > 文件` 一次性取日志。内存充足的机器也优先用文件采集，避免日志缓冲无界增长。
- 低内存机器为重任务限内存：`NODE_OPTIONS=--max-old-space-size=1536`、`GRADLE_OPTS='-Dorg.gradle.jvmargs=-Xmx1024m -Dorg.gradle.workers.max=1'`、`CARGO_BUILD_JOBS=2`；内存充足时按需放宽，但要留下可诊断的失败输出。
- TV 验收在低内存机器上先不启模拟器 `pnpm package:tv`，再启动 AVD 跑 instrumentation；不要一边打包一边跑模拟器测试。内存充足时可按正常流程执行。
- 中断或失败时先清理本轮残留的构建、验收和日志进程（Gradle daemon、tv-browsing、`adb logcat`）；qemu 按上述常驻规则处理。确认可用内存后再继续；把实际 API／ABI、输入配置、内存条件和限制写进验收记录。

- PR、review 和合并按 [ENGINEERING.md](docs/ENGINEERING.md)「Git 与协作」执行：一个 PR 一个目标，先自审再请求对应责任 reviewer，验证命令必须带实际结果和限制；默认 squash merge，合并后删除短期分支，后续工作从最新 `master` 新建分支。PR、评论、审批和 CI 记录仍是追溯依据；发布必须使用已进入 `master` 的 squash 后 SHA。

- 一个事实只有一个主要来源；按 docs/README.md 的职责表更新。当前状态不追加成长篇过程日志，历史放 docs/history 并注明非当前指令；不在多份交接复制同段增量。纯文档变更检查格式／链接／适用OpenSpec，不触发产品构建。
