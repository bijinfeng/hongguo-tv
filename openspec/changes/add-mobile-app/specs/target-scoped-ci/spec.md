# Spec Delta

## MODIFIED Requirements

### Requirement: Safe impact classification

CI SHALL 将每次变更分类为共享、Desktop-only、TV-only、Mobile-only、仅工程检查或无法判定。无法判定、Git 范围不可用、选择器自身变化和根配置变化 MUST 回退到完整适用矩阵。

#### Scenario: Documentation-only change

- **WHEN** 变更只触及文档、历史记录或不参与构建的 OpenSpec 文件
- **THEN** 只运行无条件的快速检查，产品构建、目标行为和 Rust 矩阵均可跳过

#### Scenario: Unknown path

- **WHEN** 变更触及未登记路径、共享包、契约、锁文件、工具链、核心代码或 CI 选择器
- **THEN** CI 选择完整的 Desktop、TV、Mobile、Rust 及适用安全门禁

### Requirement: Target-scoped product gates

纯 Desktop、纯 TV 或纯 Mobile 的页面、外壳、入口和测试变更 SHALL 只触发对应目标的 check、build 和行为回归，并始终保留快速检查。目标级 job MUST 不得隐式构建或测试其他产品目标。

#### Scenario: Desktop-only UI change

- **WHEN** 变更只触及已登记的 Desktop 页面编排或 Desktop 入口
- **THEN** 运行快速检查和 Desktop 目标门禁，TV 与 Mobile 目标 job 为 skipped

#### Scenario: TV-only UI change

- **WHEN** 变更只触及已登记的 TV 页面编排或 TV 入口
- **THEN** 运行快速检查和 TV 目标门禁，Desktop 与 Mobile 目标 job 为 skipped

#### Scenario: Mobile-only UI change

- **WHEN** 变更只触及已登记的 Mobile 页面编排、移动端主题或 Mobile 入口
- **THEN** 运行快速检查和 Mobile 目标门禁，行为回归使用 `cargo xtask ui test --target mobile` 的 Web 手机视口入口，Desktop 与 TV 目标 job 为 skipped
- **AND** Web 行为回归不要求 Android SDK、adb、AVD 或真机，Android 原生构建保留 check／build，涉及原生能力时追加相关 AVD 专项；真机留到最终验收

### Requirement: Shared changes use the full matrix

共享业务逻辑、公共 UI 基础控件、生成契约、Rust core、依赖、工具链或 CI 配置变更 SHALL 触发所有可达目标的 check、build、行为回归和适用安全门禁。

#### Scenario: Shared application change

- **WHEN** 变更触及共享状态、搜索／片库／播放控制器或公共组件
- **THEN** Desktop、TV 与 Mobile 行为回归均运行，并运行适用的 Rust、契约、构建和安全检查

#### Scenario: Mixed target change

- **WHEN** 一个提交同时包含 Desktop-only、TV-only 或 Mobile-only 文件
- **THEN** 对应各端均运行，但不因各端页面文件本身额外扩大到 Rust 矩阵

### Requirement: Gate selection is observable and exact

CI SHALL 输出本次选择的分类、目标和原因。required gate MUST 要求所有被选择的 job 成功，并要求所有明确不适用的目标 job 为 skipped；选择失败或输出缺失 MUST 使 required gate 失败。

#### Scenario: Correctly skipped target

- **WHEN** Desktop-only 变更完成且 Desktop job 成功、TV 与 Mobile job 被选择为 skipped
- **THEN** required gate 通过并保留选择输出供审查

#### Scenario: Missing required job

- **WHEN** scope 声称某目标需要运行但对应 job 缺失、取消或失败
- **THEN** required gate 失败，不能以其他目标成功替代

### Requirement: Target jobs consume the selected scope

目标级 check、build 和行为测试 SHALL 使用与 scope 相同的目标集合和目标参数。共享 job 可以运行完整集合，但不能让目标级裁剪只停留在矩阵名称而仍执行全部目标的命令。

#### Scenario: Target argument is honored

- **WHEN** scope 只选择 Mobile
- **THEN** workspace／entry 的产品命令只准备、构建和测试 Mobile，缓存断言也只检查 Mobile 产物

#### Scenario: Shared scope is expanded

- **WHEN** scope 选择完整矩阵
- **THEN** Desktop、TV 与 Mobile 的产品命令、共享 Rust 检查和适用安全门禁均执行，结果与未裁剪的完整门禁等价
