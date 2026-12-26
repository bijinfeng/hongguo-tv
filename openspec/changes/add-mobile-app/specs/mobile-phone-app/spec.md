# Spec Delta

## Purpose

定义红果 Android 手机产品目标的外壳、导航、触摸页面布局、外观模式、功能范围、宿主能力门控与独立发行通道，使手机端复用共享业务语义，同时拥有适合触摸与竖屏操作的界面。

## ADDED Requirements

### Requirement: Mobile is an explicit product target

系统 SHALL 提供独立的产品目标 `mobile`，并与操作系统检测分离：运行在 Android 上 MUST NOT 自动等同于 TV 或手机。目标选择 SHALL 由构建目标与入口决定；`mobile` MUST 拥有自己的薄入口、端型页面编排、主题源与验收入口，并复用共享业务状态、请求生命周期、持久化动作、来源、账号与媒体核心。Desktop 与 TV 的现有行为 MUST NOT 因新增目标而改变。

#### Scenario: Explicit target selection

- **WHEN** 构建、预览或打包 `mobile` 目标
- **THEN** 只使用移动端入口、移动端页面编排与移动端主题，不把 Desktop 或 TV 当作手机渲染
- **AND** 同一业务动作在 Desktop、TV 与 Mobile 上调用同一状态拥有者，只改变呈现与输入

#### Scenario: Existing targets stay independent

- **WHEN** 仅修改移动端页面编排或主题
- **THEN** Desktop 与 TV 的页面结构、输入模型与主题配置不被改写

#### Scenario: Late result after target navigation

- **WHEN** 手机页面离开或切换目标后旧请求返回
- **THEN** 共享状态所有权拒绝迟到发布，旧页面不能改变当前目标的可见状态

### Requirement: Mobile development and routine tests run on Web

手机端日常开发、页面调试、视觉与行为回归 SHALL 使用 `cargo xtask ui preview --target mobile`、`cargo xtask ui test --target mobile` 与按需 `cargo xtask ui capture --target mobile` 的 NSH Web harness 入口。Web MUST 复用生产 Mobile 页面编排、导航、播放器控件、主题与共享业务状态，并连接自动启动的真实 Rust core 与真实上游；MUST NOT 建立另一套演示页面或业务状态，fixture 只允许覆盖失败、极值、竞态与宿主边界。Web 开发与测试 MUST 不依赖 Android SDK、adb、AVD 或真机。原生能力 SHALL 按需在 AVD 专项验证，真机 SHALL 仅在 Web 回归与 AVD 专项通过后的最终验收阶段使用；Web 或 AVD 成功 MUST NOT 被记为真机验收通过。

#### Scenario: Develop mobile without an Android device

- **WHEN** 开发者或 AI Agent 在没有 Android SDK、adb、AVD 或真机的环境运行移动端 Web 预览、测试或截图命令
- **THEN** 手机生产布局与主题在 Web 可用，产品页通过真实 Rust core 读取真实上游，命令不尝试构建 APK、启动模拟器或连接设备

#### Scenario: Routine phone regression covers production flows

- **WHEN** 运行移动端 Web 行为与视觉回归
- **THEN** 在 390×844、360×800 及横屏视口验证触摸导航、搜索、详情、播放控件、返回、续播、片库／账号写入与失败恢复，并覆盖中英文、浅深色、减少动态和放大字号
- **AND** 记录源码 SHA、宿主、视口、外观、locale、数据来源与未验限制，不能用合成数据或控件状态冒充真实播放和持久化成功

#### Scenario: Browser lacks a native capability

- **WHEN** Web 宿主不支持原生玻璃、触感、系统栏、预测性返回、原生解码或后台能力
- **THEN** 依真实能力隐藏入口或使用诚实回退，测试可显式注入宿主边界，但不声明相应 Android 能力已验证；相关能力转入 AVD 专项并在最终真机验收复核

#### Scenario: Physical phone is used for final acceptance

- **WHEN** Web 回归与 AVD 专项通过并进入最终验收
- **THEN** 使用独立安装的 Android 手机入口与真实数据验证安装／更新、触摸、玻璃与性能、旋屏／系统栏、返回、播放、后台暂停和重启续播，且无需电脑 API 或端口反转
- **AND** 记录源码 SHA、设备、API、ABI、外观、locale、数据来源与未验限制，缺少真机或对应 API 档位时保留待验状态

### Requirement: Mobile uses a four-destination tab shell

手机端 SHALL 提供四个固定一级入口：首页、发现、片单、我的，并在底部悬浮导航中表达当前选中项。导航 SHALL 支持点击与沿栏横向拖动切换，并在选中变化时给出轻触感反馈。二级页面（搜索、榜单、上新日历、详情、播放、账号、设置、子列表）MUST 以全屏或浮层方式进入并保留来源上下文。系统返回 MUST 按「关闭顶层浮层／面板 → 退出播放 → 详情 → 二级页 → 一级页 → 根页确认或退出」逐层处理，并 SHOULD 支持 Android 预测性返回手势。页面可滚动区域 MUST 适配顶部与底部安全区（含刘海、圆角与手势条）。

#### Scenario: First launch on a phone

- **WHEN** 用户首次打开手机应用
- **THEN** 默认显示首页，底部四个一级入口具有可访问名称、清晰选中状态与足够触摸区域
- **AND** 顶部与底部内容不被系统状态栏、刘海或手势条遮挡

#### Scenario: Layered system back

- **WHEN** 用户在有播放器、面板或二级页时触发系统返回
- **THEN** 只关闭当前最上层且返回后恢复的来源列表位置、滚动锚点与有效选择
- **AND** 在根页再次返回时按产品既有确认／退出规则处理

#### Scenario: Returning from a long list

- **WHEN** 用户从已滚动的搜索结果、片单或发现列表进入详情并返回
- **THEN** 原查询、结果身份、滚动位置与卡片位置被恢复，不跳回顶部

#### Scenario: Switching tabs keeps page state

- **WHEN** 用户在四个一级入口之间来回切换
- **THEN** 已打开页面的必要状态保留，不重复启动共享业务生命周期

### Requirement: Mobile pages adapt existing product features to touch

手机页面 SHALL 覆盖现有共享产品能力：首页（搜索入口、今日推荐、继续观看、频道页签与海报流）、发现（分类、筛选与双列结果，含榜单与上新日历入口）、搜索、剧集详情、播放、片单（概览、追更、收藏、历史及管理）、我的（账号、预约、观看统计、设置、检查更新）与账号流程。页面 MUST 通过共享契约读写业务，MUST NOT 建立第二份账号、片库、搜索或播放器状态。产品既定排除项（评论、回复、弹幕、剧评、点赞等社交入口与“刷剧”页）MUST NOT 在手机端出现。加载、空态、失败与重试 MUST 保持真实，不得显示合成成功或不可用入口。

#### Scenario: Browse to playback and back

- **WHEN** 用户从首页或发现进入详情、选择剧集并开始播放，再返回来源列表
- **THEN** 播放记录、续播位置、来源列表与返回上下文保持一致

#### Scenario: Library and account writes

- **WHEN** 手机用户收藏、追更、预约或管理本机与账号记录
- **THEN** 使用与 Desktop／TV 相同的写队列、账号隔离、待确认与失败恢复语义

#### Scenario: Excluded capabilities stay absent

- **WHEN** 用户浏览首页、详情与播放器界面
- **THEN** 评论、弹幕、剧评、点赞与刷剧入口不出现，也不保留占位入口

#### Scenario: Unavailable service fails honestly

- **WHEN** 某个请求失败或某能力尚无实现
- **THEN** 页面显示可恢复的失败态或明确不可用状态，不显示虚构内容或成功结果

### Requirement: Mobile appearance and motion preserve touch usability

手机端 SHALL 支持跟随系统、浅色与深色三种外观，并在两种外观下保持可读层级、可辨选中态与可访问性。所有主要操作 MUST 具有可访问名称与足够触摸目标，MUST NOT 仅依赖悬停表达操作。减少动态 MUST 去掉非必要位移、缩放与装饰循环，同时保留即时状态反馈。系统字号增大时文字与容器 MUST 保持可读、可操作且不互相遮挡；液态玻璃的适用与降级由 `liquid-glass-material` 约束。

#### Scenario: Light and dark appearance

- **WHEN** 手机在浅色或深色外观下显示列表、详情与播放器界面
- **THEN** 表面层级、文字对比、选中态与错误态均清晰可辨

#### Scenario: Reduced motion

- **WHEN** 系统开启减少动态效果
- **THEN** 页面切换、选中指示器与玻璃装饰动效取消或降级，状态变化仍立即可见

#### Scenario: Enlarged system text

- **WHEN** 系统字体放大到受支持的较大档位
- **THEN** 关键页面文字完整可读，主要操作仍可达且不重叠

### Requirement: Mobile packaging and updates use an independent channel

手机端 SHALL 使用独立应用标识 `dev.hongguo.mobile`、独立 APK 与独立更新清单 `mobile-latest.json`，不与 TV 或桌面包共用标识或清单。首期 Android 最低版本 MUST 为 API 26，首发 ABI 为 arm64-v8a；目标更新清单 MUST 经过签名与完整校验（版本、包名、最低系统、ABI、校验和与签名），下载与安装前 MUST 得到用户确认，失败 MUST 保留可恢复状态。官网下载页仅从经过校验的已发布清单读取手机资产。模拟器包、预览包与未做真机验收的平台状态 MUST 如实标注，不得冒充已完成真机验收。

#### Scenario: Valid mobile update manifest

- **WHEN** 发布校验手机更新清单与安装包
- **THEN** 包名、版本号、最低系统、ABI、签名证书摘要与校验和全部匹配后才允许发布与安装

#### Scenario: Update is offered only on a compatible device

- **WHEN** 设备上的手机版本低于清单版本且系统版本与 ABI 兼容
- **THEN** 应用提示更新并校验通过后交给系统安装确认；不兼容或校验失败时保持当前版本并说明原因

#### Scenario: Coexists with other targets

- **WHEN** 同一设备已安装 TV 或桌面端相关产物
- **THEN** 手机端使用独立标识与数据目录，可与其它目标并存而不覆盖彼此数据

### Requirement: Mobile host capabilities are capability-gated and honest

手机端的后台播放、媒体通知、画中画、屏幕常亮、系统亮度／音量调节、触感、文件保存、下载与投屏等能力 SHALL 以宿主真实能力为准。能力未提供时 MUST NOT 显示死控件或虚假成功；对应入口 SHALL 省略或明确标为不可用并说明原因。后台播放与画中画 MUST 先通过与 Desktop／TV 一致的暂停、检查点、恢复与账号隔离验证后才可对外提供；离线下载与 DLNA 投屏 MUST 在单独范围确认后实施，不因移动端参考项目存在即默认纳入。默认静音等参考项目特有行为 MUST NOT 未经产品决定直接继承。

#### Scenario: Host lacks a system capability

- **WHEN** 当前手机宿主未提供系统亮度调节、画中画或后台播放
- **THEN** 对应功能不显示为可用操作，播放仍通过现有暂停、保存进度与返回续播路径工作

#### Scenario: Deferred scope stays deferred

- **WHEN** 用户浏览手机端功能入口
- **THEN** 尚未确认范围的离线下载与 DLNA 投屏不出现为已承诺能力

#### Scenario: Real capability enables the entry

- **WHEN** 宿主验证通过并启用了某项能力
- **THEN** 入口、失败恢复与该能力的持久状态按共享契约实现并经过真实验收
