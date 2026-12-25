# Spec Delta

## Purpose

定义红果手机播放器的触摸手势、核心与进阶控件、选集与倍速、锁定、横竖屏与系统栏管理，以及宿主能力缺失时的诚实表达，使手机用户可以完成与其它目标相同的观看、续看和选集任务。

## ADDED Requirements

### Requirement: Portrait phone player supports touch gestures with button alternatives

手机竖屏播放器 SHALL 支持：单击画面切换控件显隐并自动隐藏；双击画面暂停／继续；上滑切换下一可用集、下滑切换上一集，首集与末集方向 MUST 不可误触发并保持当前集；横向拖动进度条时画面实时更新，松手后才提交跳转并保持拖动前的播放／暂停状态；双指外拉清屏或恢复，轻点画面与系统返回 MUST 可恢复控件。手势 MUST 与内部滚动、选集列表与点击区域正确仲裁，不因误判导致跳转或切集。同一能力 MUST 保留可达的按钮或面板入口，不能只手势可用。

#### Scenario: Tap and double tap

- **WHEN** 用户单击画面后再次双击画面
- **THEN** 首次单击显示或隐藏控件，双击切换播放与暂停并保持当前媒体与位置

#### Scenario: Swipe to change episode

- **WHEN** 用户在竖屏画面向上滑动且有下一可用集
- **THEN** 切换到下一集并保留剧集身份；没有下一集时保持当前集并给出明确边界反应

#### Scenario: Dragging the progress bar

- **WHEN** 用户拖动进度条并松手
- **THEN** 拖动过程中画面显示目标位置预览，松手后跳到受限范围内的位置并保持原播放／暂停状态；取消手势不提交跳转

#### Scenario: Gesture is disabled or unavailable

- **WHEN** 用户不依赖手势或某手势被宿主拦截
- **THEN** 播放、暂停、选集、进度与锁定仍可通过可见控件完成

### Requirement: Mobile player controls cover core and staged playback actions

手机播放器 SHALL 在首批提供并保持可用的核心操作：播放／暂停、带缓冲进度的进度条、上一／下一可用集、选集面板（长剧按不超过 30 集分段并可快速定位，待上线与锁定集不可播放）、0.5–3× 倍速控制（细分步进与 0.75／1／1.25／1.5／2 等快捷值）、音量／静音、锁定层（只保留解锁与系统返回）、加载与失败重试。后续批次 SHALL 提供并验证：长按临时加速与长按后横滑预览、长按下滑锁定倍速、画面比例原比例／等比铺满／拉伸、自动连播与下一集预加载开关、清晰度选择。改变倍速、音量或画幅 MUST NOT 重新创建当前媒体宿主或丢失位置；手动静音与系统音量 MUST 遵循产品既有决策。

#### Scenario: Change rate without recreating media

- **WHEN** 用户在播放过程中改变倍速
- **THEN** 媒体宿主保持同一实例，播放位置不跳变，控件显示当前倍速

#### Scenario: Select a late episode

- **WHEN** 用户从超过 30 集的分段选集面板选择后续集数
- **THEN** 选中目标集并按当前播放意图切换，返回时选集面板留在对应分段

#### Scenario: Failure recovery

- **WHEN** 媒体准备或解码失败
- **THEN** 页面显示真实失败态与重试入口，重试、返回或选集仍可用，且旧请求不能覆盖新选择

#### Scenario: Locked controls

- **WHEN** 用户进入锁定状态
- **THEN** 除解锁与系统返回外的控件触摸不触发播放、切集或跳转

### Requirement: Mobile player manages orientation and system bars

手机播放器 SHALL 默认以竖屏进入；全屏或旋转到横屏时 MUST 按页面声明的方向策略允许横屏并隐藏状态栏与导航栏，退出后恢复进入前的方向与系统栏可见性。竖屏播放时 MAY 仅隐藏状态栏并保留系统底部导航区域以避免与系统手势冲突。播放期间 SHOULD 保持屏幕常亮（宿主支持时）。返回 MUST 按「关闭面板／浮层 → 退出锁定或清屏 → 隐藏控件 → 离开播放器」分层处理，不误退出播放器。后台与切离应用默认 MUST 暂停并保存实际进度，除非产品已明确启用并验证后台播放能力。

#### Scenario: Rotate to landscape

- **WHEN** 用户把正在播放的手机旋转到横屏
- **THEN** 进入横屏全屏布局并隐藏系统栏，媒体继续播放或保持原暂停状态；退出横屏后恢复方向与系统栏

#### Scenario: Back from player layers

- **WHEN** 播放器面板、锁定层或清屏状态处于打开状态时用户触发系统返回
- **THEN** 只关闭当前最上层，播放器不离开且无意外跳转

#### Scenario: Leave app while playing

- **WHEN** 没有已验证的后台播放能力且应用进入真实后台
- **THEN** 播放暂停并保存实际进度，返回后可继续，不虚构播放推进

### Requirement: Mobile playback persistence and resume remain shared

手机播放器 SHALL 只在真实开始播放后写入观看进度，并按剧集、分集、账号 owner 与媒体修订写入紧凑进度记录；完成、串行写入、重试、删除与清空 MUST 沿用既有业务契约。重启或重新进入后 MUST 恢复上次有效分集与位置；实际未播放、准备失败与迟到事件 MUST NOT 产生新历史或覆盖已完成状态。观看统计只计实际推进的播放时间，缓冲、暂停与未启动不计入。

#### Scenario: Resume after restart

- **WHEN** 用户实际播放后关闭并重新打开手机应用
- **THEN** 同一分集与已提交位置可继续播放

#### Scenario: Exit before playback starts

- **WHEN** 用户在媒体真正播放前返回
- **THEN** 不写入新的观看历史与进度

#### Scenario: Completion is preserved

- **WHEN** 某集播完后清理或收到迟到进度回调
- **THEN** 完成状态不被未完成值覆盖

### Requirement: Mobile player chrome follows theme and approved materials

手机播放器控件 SHALL 使用影院深色前景与清晰的图标／文字对比；浮动的控制层、更多／选集 Sheet 与倍速悬浮卡 SHALL 按 `liquid-glass-material` 使用玻璃材质或平台的诚实回退，内容区不叠加玻璃。减少动态 MUST 移除非必要位移动效但保留显隐与状态反馈；系统字号较大时控件 MUST 不重叠且仍可操作。未提供的系统亮度／音量滑调、横屏自定义手势、刻度尺或单手竖滑倍速样式 MUST 不显示，待以后批次验证后按本能力补充验收。

#### Scenario: Floating player panels use glass where supported

- **WHEN** 用户在 Android 13+ 手机打开选集或更多面板
- **THEN** 面板浮层使用玻璃材质与可读前景；Android 11 及以下使用不透明回退

#### Scenario: Large text in player

- **WHEN** 系统字号放大时显示播放器控件与面板
- **THEN** 标题、集数、时间与按钮不重叠、不超出屏幕，关键操作仍可完成

#### Scenario: Unsupported host adjustment is absent

- **WHEN** 当前宿主未提供系统亮度或音量调节能力
- **THEN** 播放器不显示对应的滑调手势提示或死控件
