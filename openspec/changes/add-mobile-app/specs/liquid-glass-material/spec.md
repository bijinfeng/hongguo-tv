# Spec Delta

## Purpose

定义移动端液态玻璃材质作为悬浮层视觉系统的适用范围、平台版本分档与降级、底栏样式偏好、可读性与性能约束，使玻璃效果服务于层级与可读性而不是覆盖全部内容。

## ADDED Requirements

### Requirement: Glass is a floating-chrome material

液态玻璃 SHALL 只用于悬浮在内容之上的界面层：底部导航胶囊、播放器控制层、选集／更多等 Sheet 与面板、倍速悬浮卡、详情折叠头、Dialog 与 Toast。普通内容卡片、列表行、设置行、海报网格与长文阅读面 MUST 保持不透明表面，MUST NOT 叠加玻璃。玻璃表面 MUST NOT 嵌套在另一层玻璃内，MUST NOT 在玻璃材质上覆盖不透明背景；平台无法绘制背景模糊时 MUST 使用不透明回退表面。页面内容在浮动玻璃层下方滚动时 MUST 预留足够底部清除高度，使最后一项可完整滚出并被操作。

#### Scenario: Content surfaces stay opaque

- **WHEN** 首页、发现、片单或设置页渲染内容卡片、列表行与设置行
- **THEN** 它们使用主题表面色与留白表达层级，不使用玻璃材质

#### Scenario: No nested or covered glass

- **WHEN** 一个玻璃浮层内需要放置按钮、标签或输入
- **THEN** 内部控件使用普通表面或透明样式，不再叠加第二层玻璃，也不以不透明底色遮挡玻璃外观

#### Scenario: Last item scrolls clear of floating navigation

- **WHEN** 用户滚动到首页、发现、片单或设置列表底部
- **THEN** 最后一项可以滚动到悬浮导航胶囊之上并完整可见、可点击

### Requirement: Material tiers follow platform backdrop capability

材质 SHALL 按宿主真实能力分档，而不是按功能开关或品牌猜测：Android 13+（API 33+）SHALL 使用系统玻璃材质并配合半透明染色与背景模糊回退；Android 12（API 31–32）SHALL 使用模糊加染色的回退表面；Android 8–11（API 26–30）及宿主无法提供背景模糊时 MUST 使用不透明经典表面。任何平台 MUST NOT 用裸露半透明底色冒充模糊。后续若加入 iOS，MUST 按其系统玻璃版本与更早版本的模糊回退单独分档。

#### Scenario: Android 13 or newer

- **WHEN** 应用运行在 Android 13+ 手机上并显示底部导航或播放器浮层
- **THEN** 可见磨砂效果与清晰的表面边缘，内容在下方滚动时保持可读

#### Scenario: Android 12 fallback

- **WHEN** 应用运行在 Android 12 手机上
- **THEN** 浮层使用背景模糊与合适染色，不出现无模糊的半透明裸底

#### Scenario: Android 8–11 fallback

- **WHEN** 应用运行在 Android 8–11 手机上
- **THEN** 浮层使用不透明表面并保持完整可读与可操作

### Requirement: Bottom navigation offers glass and classic styles

底部导航 SHALL 提供「玻璃（默认）」与「经典」两种样式，并持久化用户选择。支持的设备默认使用玻璃样式；不支持的设备或材质失败时 MUST 回退到经典不透明样式。切换样式 MUST 无需重启或重挂载页面，MUST 保留当前页面状态、可访问名称、选中语义与触摸目标。经典样式 MUST 不绘制背景模糊或玻璃折射。

#### Scenario: Default style on a supported phone

- **WHEN** 用户在 Android 13+ 手机上首次打开应用
- **THEN** 底部导航默认使用玻璃样式，四个入口的选中态与可访问状态清晰

#### Scenario: User chooses classic and restarts

- **WHEN** 用户在设置中选择经典底栏并重新打开应用
- **THEN** 底栏保持经典样式，页面内容、滚动位置与业务数据不受影响

#### Scenario: Unsupported device defaults to classic

- **WHEN** 应用运行在 API 26–30 手机上
- **THEN** 底栏使用经典不透明样式，不出现无效的玻璃开关或虚假玻璃效果

### Requirement: Glass preserves legibility and performance

玻璃表面上的图标、标签与控件 SHALL 在浅色与深色外观、以及其下方经过明亮或深色动态内容时保持可读对比；玻璃 MUST NOT 缩小触摸目标、遮挡可访问名称或改变选中语义。玻璃材质 MUST 只出现在少量固定悬浮层，MUST NOT 对整页逐帧录制或每帧重建折射效果。减少动态生效时 MUST 取消非必要的透镜扩张、脉动、缩放与位移动效，同时保留材质与即时状态反馈。性能与视觉验收 MUST 在真实 Android 模拟器或真机上记录宿主、API、外观与未验限制，Web 截图不能替代玻璃真实验收。

#### Scenario: Bright and dark content behind glass

- **WHEN** 底部导航或播放器浮层下方经过明亮封面与深色画面
- **THEN** 文本与图标仍保持可读对比，选中项可辨

#### Scenario: Reduced motion keeps material

- **WHEN** 系统开启减少动态效果
- **THEN** 玻璃仍显示其材质与边缘，选中与按压反馈立即出现，不播放扩张或脉动动画

#### Scenario: Scrolling remains smooth

- **WHEN** 用户在玻璃底栏存在的页面持续滚动长列表
- **THEN** 玻璃层不导致整页重建或明显掉帧，性能记录附带宿主与 API 信息
