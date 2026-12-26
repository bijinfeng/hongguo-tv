# Spec Delta

## MODIFIED Requirements

### Requirement: Official tokens define the base look

所有共享基础组件 SHALL 使用官方 token 层级、官方尺寸档位和官方状态派生规则；页面不得为基础控件写第二套尺寸、颜色、圆角或动效规范。

#### Scenario: A theme changes a seed token

- **WHEN** 应用修改官方 seed token（如 `radius`、`spacing`、`font-size` 或 `control-height`）
- **THEN** 读取该 token 的基础组件按官方派生关系同步更新，页面无需逐个覆盖控件几何

#### Scenario: Desktop and TV use the same semantics

- **WHEN** 同一基础组件分别运行在桌面、TV 与移动端主题
- **THEN** 组件保留相同的 variant、状态和可访问语义，只从当前主题读取允许的尺寸值

### Requirement: Red app extensions stay outside the official base contract

红果 SHALL 只在官方没有的领域补充组合或适配，包括品牌语义色、中文标签、TV 遥控寻焦、移动端触摸导航与液态玻璃悬浮材质、影院控件、影视内容卡片和业务状态；这些扩展 MUST 复用官方基础组件的 token、状态和无障碍规则。

#### Scenario: A TV content card adds remote navigation

- **WHEN** TV 卡片需要方向键移动、确认激活或删除后恢复焦点
- **THEN** 红果组合提供寻焦和来源恢复，但卡片内的 Button、Input 或 Slider 仍遵循官方外观和语义

#### Scenario: A cinema control needs a dark surface

- **WHEN** 播放器需要影院表面、进度预览或选集状态
- **THEN** 红果扩展使用产品语义 token 和官方状态优先级，不重新定义基础控件的尺寸或焦点规则

#### Scenario: A mobile floating layer uses glass

- **WHEN** 手机底部导航或播放器浮层使用液态玻璃材质
- **THEN** 组件的图标、按钮与输入仍遵循官方状态、触摸目标与无障碍语义，材质只作用于产品浮层容器并遵守 `liquid-glass-material` 的回退

### Requirement: Theme sources and generated artifacts stay aligned

官方主题源、红果补充 token 和生成文件 SHALL 保持单一来源；修改设计规范后必须能重新生成桌面、TV 与移动端主题，并验证无漂移。

#### Scenario: The design source changes

- **WHEN** 设计源修改官方 token 映射或红果补充语义色
- **THEN** 主题、类型 token 和相关检查结果从同一生成链更新，漂移检查失败时不得交付

#### Scenario: An unsupported override is requested

- **WHEN** 页面尝试为基础控件传入未被规范允许的颜色、圆角、字号或内距覆盖
- **THEN** 共享 API 拒绝或不暴露该任意覆盖，调用方必须通过主题或有限官方变体表达需求

### Requirement: Routine UI tools verify app-owned composition on Web

日常 UI 工作 SHALL 使用 `cargo xtask ui preview` 和 `cargo xtask ui test` 两个 NSH Web 入口，复用生产页面与业务组合；按需截图使用 `cargo xtask ui capture`。Mobile SHALL 通过 `--target mobile` 使用同一入口开发与测试，不依赖 Android SDK、adb、AVD 或真机。官方基础组件和图标的通用行为不另建重复验收链。普通类型检查和编译 SHALL 使用常规 check／build；Mobile 原生能力按需在 AVD 定向验证，真机仅在最终验收时使用。

日常 Gallery MUST 只承载红果自有业务组合和生产页面接线，MUST NOT 提供官方基础组件的展示目录、组件板或通用行为套件；官方基础组件的通用行为只在依赖升级兼容 probe 中验证。

#### Scenario: A developer previews Desktop and TV

- **WHEN** 开发者在预览中切换桌面、TV 与手机
- **THEN** 同时切换生产布局与对应主题，并可查看浅深主题和自有业务组合；手机预览使用固定手机视口与触摸输入

#### Scenario: A routine UI test runs

- **WHEN** 执行 `cargo xtask ui test`，或用 `--target mobile` 运行移动端回归
- **THEN** Web 宿主连接自动启动的真实 Rust core 与真实上游，覆盖各生产布局、自有业务值、来源恢复和失败恢复，生成本轮截图与来源清单；不运行官方基础组件板，真实页面数据通过不得宣称原生输入、液态玻璃或真实业务流程已验收

#### Scenario: Routine Gallery stays product-owned

- **WHEN** `cargo xtask ui preview` 或 `cargo xtask ui test` 打开日常 Gallery
- **THEN** 只展示红果业务组合和生产页面接线，不出现官方基础组件目录；共享组合的交互状态由调用方示例持有，不通过合成 HTTP 服务冒充产品数据；官方基础行为通过真实业务调用点或依赖升级 probe 验证

#### Scenario: UI hosts use real data

- **WHEN** 执行 `cargo xtask ui preview` 或 `cargo xtask ui test`
- **THEN** 两者都连接自动启动的真实 Rust core，产品页读取真实上游并按宿主退出清理；`ui:test` 的边界用例可显式注入网络桩（仅限失败、极值、竞态和宿主边界），产品页不得回退到合成数据

#### Scenario: Native development uses the real core

- **WHEN** 执行 `dev --target desktop|tv|mobile`
- **THEN** 同一个原生入口只使用真实包内 Rust 或真实 loopback API，不接受 `--data` 或本地合成服务切换；`cargo xtask api` 仍用于单独调试 Rust API，Mobile 日常页面开发仍走 Web 入口
