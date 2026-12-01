# Design

## Context

动机和范围见 [proposal.md](./proposal.md)，行为契约见 `target-ui-composition` 与 `target-scoped-ci` 两份规格。

当前 `packages/app/src/index.tsx` 根据目标选择 `DesktopShell` 或 `TvShell`，但 `Pages` 和多数页面仍由同一棵视图树承载。搜索、设置、详情、列表、播放器和焦点／滚动逻辑在同一文件中混合端型分支；一次源码扫描得到 39 个含端型分支的文件和约 329 处判断。`packages/ui` 已经是一个不读取端型的公共包，主题通过 Desktop／TV 两份生成文件区分密度和颜色，这部分边界应保留。

CI 已有 `tooling/src/ci-paths.mjs` 和 `scope` job，但目前只有 `apps/desktop/**` 与 `apps/tv/**` 能被证明为端侧路径；`packages/app`、`packages/ui`、contracts、tooling 和根配置默认回退完整矩阵。即使 `scope` 只选择一个产品，`.github/workflows/ci.yml` 的 `workspace` 仍无目标参数地执行完整 `pnpm check` 和 `pnpm build`。因此需要同时调整源码归属和 job 图，不能只增加一条路径正则。

目标依赖关系如下：

```text
shared state / actions / domain models
          |                 |
          v                 v
  Desktop composition    TV composition
          |                 |
          +--------+--------+
                   v
        shared UI primitives and tokens
                   |
        target host check/build/test
```

## Goals / Non-Goals

**Goals:**

- 让共享状态、请求取消、持久化动作和业务身份只有一个拥有者。
- 让 Desktop／TV 页面树、外壳、滚动、焦点和输入模型可以独立修改和验证。
- 让 CI 对端侧 UI 改动只运行受影响目标，对共享改动保留完整矩阵。
- 让 scope 选择、实际 job 和 required gate 可观察、可回归、可安全回退。
- 保留现有 `packages/ui` 公共 API、语义 token、Lucide 图标和既有业务测试身份。

**Non-Goals:**

- 不复制账号、片库、搜索、播放或更新控制器，不新增业务协议、DTO、数据库或运行时依赖。
- 不把所有基础控件拆成 DesktopButton／TvButton，也不引入 React、Vite、DOM 运行时或第二套设计系统。
- 不用静态 import 图或 `target === 'tv'` 文本分析推断影响范围；无法证明归属时必须跑完整矩阵。
- 不改变用户可见的产品功能、导航语义、真实数据边界或 TV 物理设备验收限制。

## Decisions

### 1. 用物理目录表达 UI 所有权

逐步建立以下归属，目录是 CI 和边界检查共同消费的事实来源：

```text
packages/app/src/shared/       store、领域模型、动作、请求和共享业务组合
packages/app/src/desktop/      Desktop shell、页面编排、键鼠滚动与窗口布局
packages/app/src/tv/           TV shell、页面编排、DPAD 焦点与安全区布局
packages/ui/src/               语义控件、图标、主题、通用输入和播放器基础能力
apps/desktop/                  Desktop 薄入口、宿主预览和 Desktop 测试
apps/tv/                       TV 薄入口、Android 宿主和 TV 测试
```

`packages/ui` 继续作为单一公共包。只有在控件本身具有可复用的远程输入语义时才增加显式 props；页面专属的组合、布局和焦点编排放在 `packages/app/src/desktop` 或 `packages/app/src/tv`。现有 `src/shell`、`src/pages` 和混合业务文件作为迁移区，未迁移前全部按共享影响处理。

共享模块只能被目标模块依赖，不能反向导入目标目录或宿主；Desktop 与 TV 不能互相导入。边界检查使用现有 tooling／lint 机制增加反例，避免只靠约定。

**替代方案：** 按文件内 `target` 分支或 import 图自动判断。该方案无法可靠处理间接依赖、生成文件和同一文件的两端分支，误判时会漏跑测试，因此不采用。

### 2. 先抽取状态和动作契约，再迁移页面树

迁移不重写业务控制器。先把页面需要的读取快照、动作、来源恢复、焦点意图和生命周期回调整理成共享接口；Desktop／TV 页面各自组合这些接口。`store` 仍由一次 App 挂载创建，账号／片库／播放状态仍由原拥有者管理。

页面迁移顺序按耦合度从低到高：

1. 外壳、导航投影、页面滚动和设置布局。
2. Search、Discover、Home、Rankings、Calendar 等浏览页面。
3. Account、History、Following、Reservations、Detail 和 Actor。
4. Player、SeasonPicker、CinemaStage 及跨页面返回／焦点恢复。

每批迁移保留原 `testID`、业务 ID、来源 Map、取消和 pending 语义；新页面通过同一共享状态验证，不能复制本地 Set 或请求队列。

**替代方案：** 一次性复制两棵完整页面树。它能立即降低分支数量，但会复制业务接线并造成状态和文案漂移；本变更采用增量迁移以控制风险。

### 3. 以安全归属选择 CI 矩阵

`tooling/src/ci-paths.mjs` 维护显式路径分类：

- 文档／历史／不构建的 OpenSpec：只保留 `checks`。
- `packages/app/src/desktop/**`、`apps/desktop/**`：Desktop-only。
- `packages/app/src/tv/**`、`apps/tv/**`：TV-only。
- `packages/app/src/shared/**`、`packages/ui/**`、contracts、crates、services、tooling、锁文件、根配置和 CI：共享／完整。
- 未登记路径、混合迁移目录、选择器自身或 Git 范围失败：完整矩阵。

分类结果扩展为 `rust`、`security`、`desktop`、`tv` 和可供 required gate 读取的 `entry` 矩阵。结果同时打印分类路径和选择理由；GitHub output 只承载机器可读结果。

**替代方案：** 由 PR 标签、提交标题或开发者手工选择目标。它不能证明依赖范围，且容易因漏填导致少跑，故不采用。

### 4. 让 job 真正消费 scope

保持 `checks` 无条件执行。共享或 Rust 影响时运行完整 `workspace`、`rust` 和 `security`；纯端侧 UI 改动跳过完整 workspace／Rust／security，仅在对应 `entry` 矩阵中运行该端的 `nsh check`、`nsh build` 和 `nsh test`。共享影响时由 workspace 完成全量 check/build，entry 运行目标行为回归，避免把目标裁剪只停留在 job 名称。

目标 job 的缓存键和产物断言继续包含目标和宿主；跳过的目标不得读取另一端缓存。required gate 校验：scope 成功、所有选中的 job 成功、所有明确不适用的 job 为 skipped；scope 输出缺失、job 取消或选择与实际矩阵不一致都失败。

如果现有 CLI 的 `check`／`build` 组合无法表达纯端侧门禁，优先在 CI 编排层调用目标的 `nsh check`／`nsh build`，不要为了选择性 UI 测试放宽根 Cargo workspace 门禁。只有共享 Rust 变更才进入完整 Cargo 矩阵。

### 5. 按责任层拆测试

- 共享状态、动作契约、来源恢复和控制器：一次共享 Node／Rust 测试。
- Desktop 页面：Desktop NSH／macOS 入口、键鼠和窗口布局测试。
- TV 页面：TV NSH／Android 模拟器入口、DPAD、IME、安全区和焦点测试。
- 共享基础控件：公共语义测试，加上 TV 专属输入组合时的 TV 宿主回归。
- 真实数据、正式宿主、物理 TV 和读屏仍按 `VALIDATION.md` 单独记录，CI 选择成功不能代替功能验收。

## Risks / Trade-offs

- [迁移期间混合文件仍触发完整矩阵，节省时间有限] → 先保持保守分类；每完成一组页面再移动目录并补边界测试。
- [错误归类导致目标漏测] → 未知路径全量回退、required 双向校验、选择器单元测试和 merge_group 覆盖。
- [页面树分开后视觉／文案漂移] → 继续共享语义控件、业务模型、testID、错误文案来源和目标对照验收；共享行为变更必须跑全矩阵。
- [目标 entry 同时承担 check、build、test 导致冷启动更慢] → 只在纯端侧 scope 使用该步骤；共享变更沿用 workspace 缓存和完整门禁；目标缓存键保持独立。
- [现有并行 dirty 改动与迁移冲突] → 每批只移动任务相关文件，保留无关修改；迁移前记录基线和 staged／unstaged diff。
- [安全门禁被错误跳过] → 依赖、锁文件、工具链、根配置和 CI 变更永远归共享；纯页面改动不改变依赖图时才允许跳过 security。

## Migration Plan

1. 记录当前源码归属、测试入口、CI 选择结果和全量基线；不改变产品行为。
2. 建立 shared／desktop／tv 目录和边界检查，先迁移外壳、导航、设置等低风险组合。
3. 按浏览、账号／片库、详情／播放顺序迁移页面；每批落地目标测试和共享逻辑测试。
4. 扩展 `ci-paths` 分类、scope 输出和 required 校验；先以 dry-run／fixture 验证选择结果，再切换 workflow。
5. 将纯端侧 entry 增加目标 check/build，验证目标-only、混合和共享三类 PR；共享路径仍运行完整矩阵。
6. 删除旧混合页面入口和重复分支，更新 ARCHITECTURE、ENGINEERING、VALIDATION 与功能交接；执行完整 `pnpm verify` 和目标宿主验证。

回滚时先把所有未归类路径映射回完整矩阵，再恢复旧页面入口；该变更不迁移持久数据和协议，因此可以独立回滚源码拆分或 CI 裁剪。任何 scope 不确定都以完整矩阵作为降级路径。
