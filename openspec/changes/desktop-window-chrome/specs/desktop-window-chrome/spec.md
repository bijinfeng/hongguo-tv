# Spec Delta

## Purpose

定义桌面窗口的标题栏行为：隐藏系统标题栏后，应用自绘的顶带如何与窗口控件共存（macOS 红绿灯与 Windows caption 按钮归平台保留；Linux 的 GTK 控件尺寸不可调，改为无边框窗口由应用自绘控件与缩放边；Web 宿主没有窗口，复用同一自绘控件行）、如何保持拖拽与窗口菜单、以及在全屏与影院态下如何收束，同时让 Web 无窗口目标保持等价布局。

## ADDED Requirements

### Requirement: The app owns the title bar row

桌面窗口 SHALL 隐藏系统标题栏并由应用绘制唯一一条标题栏，窗口内容从窗口顶边开始；同一行内 MUST 只出现一套品牌与页面标识，不得再叠加系统窗口标题造成的重复。

#### Scenario: Desktop window shows one bar

- **WHEN** 桌面应用启动并显示主窗口
- **THEN** 窗口顶边直接是应用的标题栏，没有系统标题栏，也没有第二条重复顶栏

#### Scenario: First frame has no flash of system chrome

- **WHEN** 窗口首次出现
- **THEN** 首帧即为应用标题栏，不出现先显示系统标题栏再切换的过程

#### Scenario: Web target keeps the same content

- **WHEN** 同一套界面在 Web 目标打开
- **THEN** 标题栏内容行与桌面一致，并同样绘制应用自绘的最小化、最大化、关闭三个按钮（Web 没有窗口，标记不触发真实窗口行为），不预留原生控件安全区，也不参与窗口拖拽

### Requirement: The platform owns the window controls, and the app draws them where the platform cannot size them

标题栏 SHALL 保留平台原生窗口控件，并按其实际占用宽度让出内容：macOS 为左上角红绿灯，Windows 为右侧 caption 按钮；这两端的控件尺寸、位置与外观归平台，应用 MUST NOT 自绘、替换或模仿。Linux 的 GTK 控件尺寸与间距由桌面主题决定、`titleBar` 的 `height` 只移动其位置（[longbridge/nsh#4927](https://github.com/longbridge/nsh/issues/4927)，官方结论为不提供度量 API），因此 Linux SHALL 改为无边框窗口（运行时 `frame: "none"`）并由应用自绘最小化、最大化、关闭三个按钮，各以 `desktop={{ windowControl }}` 标记为对应的系统窗口按钮，由平台完成按压并暴露无障碍角色。Web 宿主没有自己的窗口，SHALL 复用同一个自绘控件行，使这组按钮在无原生宿主时仍可见。

#### Scenario: macOS and Windows keep the native controls

- **WHEN** 同一构建在 macOS 或 Windows 运行
- **THEN** 窗口保留该平台的原生控件，应用不绘制任何窗口按钮，内容按 `titleBar().left`/`right` 让位

#### Scenario: Controls reported at either edge

- **WHEN** macOS 或 Windows 把窗口控件放在左侧或右侧
- **THEN** 标题栏内容让出对应一侧的宽度，控件不与品牌、搜索或账号重叠

#### Scenario: Control widths change at runtime

- **WHEN** 进入或退出全屏、切换窗口状态，或控件占用宽度发生变化
- **THEN** 内容让位随之更新，不需要重载窗口

#### Scenario: Content never sits under a control

- **WHEN** 窗口被缩到最小允许尺寸
- **THEN** 品牌、搜索与账号仍在可用区域内，不被窗口控件遮挡

#### Scenario: Linux draws its own controls

- **WHEN** 同一构建在 Linux 运行
- **THEN** 窗口没有系统边框，标题栏末端是应用自绘的最小化、最大化、关闭按钮，各自是系统窗口按钮的命中目标，且不再出现 GTK 原生控件

#### Scenario: Web host draws the same controls

- **WHEN** 同一套界面在 Web 宿主打开
- **THEN** 标题栏末端是应用自绘的最小化、最大化、关闭按钮，与 Linux 一致；因为没有窗口，按压不改变任何窗口状态

### Requirement: A frameless window supplies its own resize edges

无边框窗口 SHALL 由应用自绘八条缩放边（上、下、左、右四边与四个角），各以 `desktop={{ windowResize }}` 标记，使窗口仍可由用户缩放；缩放边 MUST 只压在窗口最外缘，MUST NOT 覆盖标题栏按钮或页面可点区域。保留系统边框的平台与没有窗口的 Web 宿主 MUST NOT 增加自绘缩放边。

#### Scenario: Resizing from an edge

- **WHEN** 用户从窗口任一边或角拖动
- **THEN** 窗口按该边或角缩放

#### Scenario: Fullscreen has no edges

- **WHEN** 窗口进入全屏
- **THEN** 应用不再绘制缩放边

#### Scenario: Kept-frame platforms add none

- **WHEN** 同一构建在 macOS、Windows 或 Web 运行
- **THEN** 缩放由系统边框提供（Web 没有窗口可缩放），应用不绘制缩放边

### Requirement: A window without a system frame paints its own visible edge

Linux 的无边框窗口与没有窗口的 Web 宿主 SHALL 在最外缘绘制 1 point 的 `border` token 边，使应用在浅色桌面上仍有可见轮廓；该边 MUST NOT 接收指针事件，MUST NOT 改变内容布局。macOS／Windows 保留系统 frame 时不绘制该边；原生窗口进入全屏时 MUST NOT 绘制。

#### Scenario: Linux keeps a visible edge

- **WHEN** Linux 以无边框窗口运行
- **THEN** 窗口最外缘有一圈不接收指针的 1 point 边界，页面与缩放边保持原布局

#### Scenario: Web host keeps the same edge

- **WHEN** 同一套界面在 Web 宿主打开
- **THEN** 应用在最外缘绘制同一条边界；因为 Web 没有窗口，这条边界只定义页面轮廓

#### Scenario: Kept frame and native full screen draw none

- **WHEN** 同一构建在 macOS／Windows 运行，或原生窗口进入全屏
- **THEN** 应用不绘制该边，分别由系统 frame 与全屏自身负责边界

### Requirement: Blank title bar area drags and maximizes

标题栏的空白区域 SHALL 作为窗口拖拽区，并保留系统的双击行为；标题栏内的交互控件 MUST 保持可点击，不因整条可拖拽而失效。

#### Scenario: Dragging moves the window

- **WHEN** 用户按住标题栏空白处拖动
- **THEN** 窗口随指针移动

#### Scenario: Double click does what the system does

- **WHEN** 用户双击标题栏空白处
- **THEN** 窗口按该平台的系统标题栏行为最大化或还原

#### Scenario: Controls inside the bar still work

- **WHEN** 用户点击标题栏内的搜索框、账号或品牌相关动作
- **THEN** 该控件按自身行为响应，不触发窗口拖拽

### Requirement: Title bar height stays shared across platforms

标题栏高度 SHALL 由单一共享值给出，并同时满足：容纳控件、让窗口控件垂直居中、且不因平台不同而各自变形。保留原生控件的平台上，原生控件所在高度 MUST 与该共享高度一致；Linux 与 Web 上应用自绘的按钮同样在该高度内居中。

#### Scenario: All platforms share one height

- **WHEN** 同一构建在 macOS、Windows、Linux 或 Web 运行
- **THEN** 各端标题栏高度相同，macOS／Windows 的原生控件与 Linux／Web 的自绘控件都在该高度内居中

#### Scenario: System text scaling

- **WHEN** 用户放大了系统字号
- **THEN** 标题栏内容不被裁切，行高与控件按可用空间调整而不是溢出

### Requirement: Fullscreen and cinema collapse the bar

全屏时标题栏 SHALL 收起到不占内容高度；窗口模式下的影院／安静观看态 SHALL 只保留一条透明拖拽带，窗口控件仍可操作，其余标题栏内容隐藏。

#### Scenario: Fullscreen removes the bar

- **WHEN** 窗口进入全屏
- **THEN** 标题栏不再占用内容高度，播放画面按全屏可用高度布局

#### Scenario: Cinema keeps a drag strip

- **WHEN** 窗口模式播放且开启影院／安静观看
- **THEN** 品牌、页面名、搜索与账号隐藏，仅剩一条透明可拖拽带，窗口控件仍可点击

#### Scenario: Leaving cinema restores the bar

- **WHEN** 用户退出影院或安静观看
- **THEN** 完整标题栏恢复，内容高度相应收回

### Requirement: Page chrome below the bar begins at its edge

删除原顶栏后，侧栏与内容区 MUST 从标题栏下沿开始排布；侧栏顶部不再重复品牌，垂直 chrome 总高度 MUST 因本变更下降，并同步更新依赖该高度的页面常量。

#### Scenario: Content starts under the bar

- **WHEN** 页面在任意桌面宽度渲染
- **THEN** 侧栏与内容区的起点紧接标题栏下沿，不再出现第二条横带

#### Scenario: Dependents follow the new height

- **WHEN** 播放器等页面使用按 chrome 高度推导的画面高度
- **THEN** 该推导使用新高度，并在 1180×780 与 1440×1000 下保持首屏完整

#### Scenario: TV shell is unchanged

- **WHEN** 同一构建运行在 TV 目标
- **THEN** TV 的顶部导航与外壳几何与变更前一致，不受桌面标题栏影响
