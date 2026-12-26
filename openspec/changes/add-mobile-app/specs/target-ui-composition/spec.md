# Spec Delta

## MODIFIED Requirements

### Requirement: Shared business ownership

Desktop、TV 与 Mobile SHALL 使用同一份业务状态、请求生命周期、持久化动作契约和领域身份。各端页面实现 MUST 通过这些共享契约读写业务，不得建立第二份账号、片库、搜索或播放器状态。

#### Scenario: Same action from different layouts

- **WHEN** Desktop、TV 与 Mobile 从各自页面触发同一收藏、追更、预约、搜索或播放动作
- **THEN** 各端调用同一业务动作和状态拥有者，只改变各自的呈现、输入和来源焦点处理

#### Scenario: Late result after target navigation

- **WHEN** 某端页面离开或切换目标后，旧请求返回
- **THEN** 共享状态所有权规则拒绝迟到发布，且旧页面不能改变当前端或另一端的可见状态

### Requirement: Target-specific page composition

Desktop、TV 与 Mobile SHALL 可以分别组织 shell、导航、页面层级、滚动区域、焦点模型、触摸手势和播放器控制层。改变一端页面结构 MUST NOT 要求其他端使用相同的视图树。

#### Scenario: Desktop-only layout change

- **WHEN** 修改 Desktop 的标题栏、侧栏、页面滚动或鼠标／键盘布局
- **THEN** TV 的顶部导航、安全区、DPAD 焦点与独立滚动结构，以及 Mobile 的底部 tab shell、安全区与触摸布局都不被重新挂载或改写

#### Scenario: TV-only layout change

- **WHEN** 修改 TV 的安全区、遥控导航、搜索键盘或页面分栏
- **THEN** Desktop 的窗口栏、侧栏、指针交互和页面滚动行为保持原有结构
- **AND** Mobile 的触摸导航、页面滚动与播放器手势保持原有行为

#### Scenario: Mobile-only layout change

- **WHEN** 修改 Mobile 的底部导航胶囊、竖屏页面密度、手势播放器或移动端设置布局
- **THEN** Desktop 的窗口栏、侧栏与 TV 的遥控焦点和 10-foot 布局保持原有结构

### Requirement: Shared primitive semantics

公共 UI 基础控件 SHALL 共享语义状态、图标来源、主题角色和可访问名称。端型差异 MUST 通过有限的显式变体、输入契约、材质或页面组合传入，控件不得自行复制业务控制器或隐式读取目标端来决定业务行为。

#### Scenario: Shared control state

- **WHEN** Button、Cover、Notice、Tabs、Select、Dialog 或播放器基础控件在 Desktop、TV 与 Mobile 显示相同业务状态
- **THEN** selected、pending、disabled、error、focus、pressed 和无障碍语义保持一致，几何、焦点环或材质可以由对应主题和显式尺寸调整

#### Scenario: No second controller

- **WHEN** TV 需要确认编辑、行焦点或遥控返回，或 Mobile 需要触摸手势、安全区或系统返回处理
- **THEN** 页面或输入适配层提供显式契约，公共控件不创建第二份搜索、片库、账号或媒体状态机

### Requirement: Explicit source ownership

源码 SHALL 能通过稳定目录或等价的受检归属规则区分共享、Desktop、TV 与 Mobile。无法证明只属于一个目标的混合文件 MUST 按共享代码处理，直到完成拆分。

#### Scenario: Unclassified shared file

- **WHEN** 变更触及同时包含 Desktop、TV 或 Mobile 分支的旧文件，或变更范围无法被 Git 可靠读取
- **THEN** 工程工具将其判定为共享影响，不允许只跳过其中某一端的验证

#### Scenario: Target-specific import boundary

- **WHEN** 任一端目标专属页面依赖业务逻辑、基础控件或移动端业务组合
- **THEN** 依赖方向从目标页面指向共享模块；共享模块不得反向导入任一端页面、宿主或目标专属状态

### Requirement: Independent target validation

Desktop、TV 与 Mobile 每个目标 SHALL 拥有自己的页面渲染、输入、焦点／触摸和宿主回归入口；共享逻辑 SHALL 通过一次共享测试覆盖。Mobile 日常页面与行为回归 MUST 在复用生产编排的 Web harness 中运行，Android 原生能力按需在 AVD 验证，真机仅用于最终验收。自动化结果 MUST 分别记录目标、数据来源、宿主和未验证边界。

#### Scenario: Target UI regression

- **WHEN** 仅修改 Mobile 页面编排或移动端主题
- **THEN** Mobile 的 check、build 与 Web 手机视口行为回归运行并通过；仅在涉及原生能力时追加相关 AVD 专项，日常回归不要求真机；Desktop 与 TV 页面测试无需因该改动重复运行

#### Scenario: Shared logic regression

- **WHEN** 修改共享状态、DTO、基础控件或核心协议
- **THEN** Desktop、TV 与 Mobile 的目标回归以及适用的 Rust、契约和共享检查全部运行
