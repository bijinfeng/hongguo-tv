# 首期功能台账

本页只维护当前实现状态、未验边界和开放阻塞，不记录逐轮运行过程。验收要求见 [ENGINEERING：验收与安全](./ENGINEERING.md#验收与安全)；合成回归不计真实功能验收。行为基线为 `aston314/hongguo-tv@de9712bf358d`；Go 源码快照已于 2026-12-10 退役。状态只代表当前工作区，不继承旧链路或原型的成功。

状态取值：待核对、待实现、已实现待真实验收、部分验收、已验收、平台不适用、不提供。任务勾选数、测试数量和 run ID 不代表功能完成率。

MVP 的 macOS 发行包使用 ad hoc 签名，不要求开发者账号、Developer ID、公证或 stapling；首次启动由用户手动放行。ad hoc 包的安装、启动与更新仍须在 macOS 真机验收；Developer ID／公证只作为后续增强，不阻塞 MVP。

## 状态总览

| 功能／页面                                             | 状态                 | 当前证据与边界                                                                                                                                                |
| ------------------------------------------------------ | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TV v4 组件化重设计                                     | 已实现待完整真实验收 | [TV v4](#tv-v4-组件化重设计)                                                                                                                                  |
| 基础组件／表面／浮层／字体／图标／加载占位             | 部分验收             | [基础组件还原](#基础组件还原)                                                                                                                                 |
| 首页／续播                                             | 部分验收             | macOS 真实浏览与播放；正常退出重启续播已验，强杀未验                                                                                                          |
| 搜索（联想／热搜／历史／分页）                         | 已实现待真实验收     | catalog fixtures、HTTP/native、macOS／TV 部分真实搜索                                                                                                         |
| 分类／筛选                                             | 已实现待真实验收     | category-state、SourceControls、宿主 fixture                                                                                                                  |
| 排行榜（红果榜）                                       | 已实现待真实验收     | rankings fixtures、macOS 真实浏览                                                                                                                             |
| 新剧／上新日历                                         | 部分验收             | calendar fixtures、macOS／TV 真实日历与返回                                                                                                                   |
| 详情／选集／演员／相关                                 | 部分验收             | [详情、演员与相关](#详情演员与相关)                                                                                                                           |
| 系列／季／自动下一季                                   | 已实现待真实验收     | seasons 状态／缓存／控件与 core 测试                                                                                                                          |
| 播放／切集／进度／后台                                 | 部分验收             | macOS 30 分钟跨集与同步后强杀续播通过；pending 可能回退检查点；2026-12-20 Web 真实 Hema 重启续播与 TV 播放器矩阵见[历史、续播与观看统计](#历史续播与观看统计) |
| 倍速／音量／清晰度／全屏／偏好                         | 部分验收             | PlayerMediaHost、宿主暂停／seek／质量证据；全屏与 720P 切换已在真机通过；Web/TV 矩阵见[历史、续播与观看统计](#历史续播与观看统计)，macOS 交互全屏未验         |
| 播放缓存占用／闲置清理                                 | 已实现待真实验收     | [播放缓存维护与播放诊断](#播放缓存维护与播放诊断)                                                                                                             |
| 本机播放诊断（摘要／实时面板）                         | 已实现待真实验收     | [播放缓存维护与播放诊断](#播放缓存维护与播放诊断)                                                                                                             |
| 历史／续播／管理／清空／统计                           | 部分验收             | [历史、续播与观看统计](#历史续播与观看统计)                                                                                                                   |
| 收藏／追更／更新提醒／预约                             | 部分验收             | app／core 测试与部分真实账号流程（含真实追更添加／重启／取消）；完整云同步与冲突未验                                                                          |
| 账号（扫码／手机／验证／恢复／退出／切号／同步／合并） | 部分验收             | macOS／TV 真实登录、收藏、同步局部观察；退出恢复游客／凭证重登已验；手机验证与显式合并未验                                                                    |
| 设置／诊断／更新／版本／许可                           | 部分验收             | settings 页面与宿主证据；macOS ad hoc 更新主路径通过，失败回退未验                                                                                            |
| TV 输入／原生 bridge／独立安装                         | 部分验收             | AVD 官方 release 首装/升级通过；物理遥控、硬解、未知来源未验                                                                                                  |
| Status Agent MCP                                       | 已验收               | [Status Agent MCP](#status-agent-mcp)                                                                                                                         |
| VPS 状态运维页                                         | 已验收               | [官网与状态服务](#官网与状态服务)                                                                                                                             |
| 官网／下载                                             | 部分验收             | [官网与状态服务](#官网与状态服务)                                                                                                                             |
| 界面文案与语言（zh／en）                               | 已验收               | [界面文案与语言](#界面文案与语言)                                                                                                                             |
| 发行／隔离                                             | 部分验收             | [平台、发行与安全](#平台发行与安全)                                                                                                                           |
| 内容源与第三方插件                                     | 已实现待真实验收     | [内容源与第三方插件](#内容源与第三方插件)                                                                                                                     |

## 当前边界

### Android 手机 MVP

移动端 Web 页面与回归已实现，原生宿主与最终真机验收仍待完成。新增独立 `apps/mobile` 入口、移动主题、`packages/app/src/mobile` 页面编排和 `apps/mobile/android` 手机宿主，复用共享业务控制器与 Rust core；已覆盖四 tab、首页／发现／搜索／详情／播放器触摸层／片单／榜单／日历／统计／账号／登录／设置、内容源/本机数据/诊断/关于子页等页面。更新通道已接入：独立 `mobile-latest.json`、手机宿主 `PackageInstaller` 桥、`MobileUpdater` 原生模块、`apps/mobile/updates.ts` 适配器、自动更新开关和发布流水线；本机已构建并校验手机宿主 debug/release 包（release 使用临时证书验证构建，生产证书发布复用既有发行密钥），Android 35 arm64 手机 AVD 已启动并验证 `update.info`、检查更新失败错误态与关于页更新面板；手机真实下载、系统安装授权、成功升级与真机验收仍未验。日常入口为 `cargo xtask ui preview|test|capture --target mobile`，页面测试使用 Web 手机视口与真实 Rust core／上游，边界状态使用显式 fixture，并分别记录宿主；全量矩阵覆盖 390×844、360×800、横屏、中英文、浅深色、减少动态与放大字号。最终截图与来源清单由 capture 生成于 `artifacts/ui/web/mobile/`；Web 播放器无法解码媒体时记录真实失败态，不能计为真实播放通过。原生玻璃分档、触感、预测性返回、真实视频解码／旋屏与最终真机验收仍待完成；任务以 [add-mobile-app](../openspec/changes/add-mobile-app/tasks.md) 为准。Web 与 AVD 通过后才使用真实手机做最终验收，不能沿用桌面／TV 的通过状态。

### 窗口可见性与焦点

2026-12-23 工作区（基线 `0e311aaf`，PR #155）：共享谓词区分 active／inactive／background、焦点和页面所有权；追更／预约／通知的已接受写入及登录不因可见性变化失效，可选读取和观察仅在真实后台暂停；详情／演员／建议和个人列表保留可见 inactive 身份、完成及测量，排队焦点仍受 focused／visit／scope／最新意图约束。播放器可见 inactive 保持媒体和 lease，真实后台默认暂停、checkpoint、flush 并释放，返回准备暂停 owner；同季连播可继续，跨季授权仍要求 active。此项先独立实现并通过工程回归，再加入下述后台播放能力闸门。

工程证据：检查点 `5681c083` 的 `cargo xtask check`（harness／desktop／tv）、`cargo fmt --check`、`cargo xtask i18n check`、OpenSpec strict 和完整 `cargo xtask ui test --target all` 均通过，包含生命周期、写入所有权、登录、详情、建议、个人列表、播放器、统计与季回归（完整日志 `/tmp/hongguo-visibility-ui-final.log`）。初轮新增追更测试因在释放 deferred read 前等待它而超时，已修复并完整复验；未把该失败归为基线问题。上述结果不能标记真实验收通过。原生 macOS `nsh test App.test.tsx --target macos --foreground --filter "background releases playback" -v` 在构建 `nsh-base` 时以 `rustc-LLVM ERROR: IO failure on output stream: No space left on device` 失败（日志 `/tmp/hongguo-visibility-native.log`）；仅清理本 worktree 的 Desktop 构建缓存恢复空间，没有改用户数据。当前 `ioreg` 显示 `CGSSessionScreenIsLocked=Yes`，正式入口的真实失焦、最小化／隐藏、全屏进入／退出和音频验收均为环境阻塞；解锁后需用真实来源播放，观察切窗媒体时钟继续、默认隐藏暂停／释放、返回暂停和全屏不误停。Android TV AVD 的本次正式包生命周期复验尚未完成，后续结果单列；模拟 `setLifecycle` 只证明状态边界。

### 桌面后台播放

2026-12-24 范围修订：后台播放仅限桌面，不是 TV 功能。移除 TV Preview 中未使用的后台播放夹具装配；TV 设置和正式播放器原本没有后台开关或能力注入，继续保留离开应用暂停、真实进度保存、返回续播、诊断浮层与可见性/焦点。共享偏好、桌面能力闸门、TV 无此项和后台暂停的兼容回归保留；统一生成的 TV locale 不手工裁剪。不把旧版本真实 TV 证据转签为本次修订版本验收。

2026-12-23，`72abf52e` 后续工作区：默认关闭偏好、失败回滚／原意图重试、桌面设置行和后台保留状态机已实现。具备能力的桌面会话可以保留准备／缓冲／播放、真实进度和同季自动续集，返回不重新准备；TV、未支持宿主和关闭偏好均维持后台暂停。完成／失败不会在返回时误重取，自动跨季与手动输入继续受焦点边界限制。统计只认真实前进样本，无回调或超时不补算，活动身份有 5 秒无样本失效保护。

当前无已验证可用的桌面宿主：能力值固定关闭，桌面开关禁用并展示不可用说明。NSH 0.10.1 的 `VideoHostProps` 未提供真实 paused 状态事件，`VideoRef` 只有 seek，不能从 TSX 播放意图推断宿主实际仍在播放；开放能力前须补齐该观测并用正式入口、真实来源验收隐藏音频／位置／lease 和返回无重取。macOS 会话锁屏，Windows／Linux 宿主本轮不可用，均未验；不将显式注入能力的合成播放器测试视为支持证据。

正式适配边界已核对 pinned [NSH 0.10.1 macOS native](https://github.com/longbridge/nsh/blob/v0.10.1/crates/nsh-platform-macos/src/native.rs)：`VideoHost` 私有持有 AVPlayer，`report()` 只把 `timeControlStatus == 1` 映射为 buffering，paused 与 playing 都可得到 `isBuffering=false`；暂停时周期媒体时间回调不继续，因此 5 秒无样本只证明没有新样本，不能判为真实 paused。内置 Video 的命令只有 seek；`NativeComponent::command` 仅发给自定义组件，不能取得该 AVPlayer。保留内置 Video 时，最小正式路线是上游增加不依赖媒体时间前进的状态事件和返回查询，应用再按媒体 revision 对账；自建 nativeComponent 播放器虽有正式扩展入口，但属于替换媒体宿主并新增原生合同，超出当前设计的最小适配范围。宿主解锁与上述状态能力、隐藏音频／时钟／lease／返回实测缺一不可，当前均不据静态分析解禁。

2026-12-24 续作验收（冻结源码 `15350a097` + 测试修正）：固定 API34 arm64 AVD，正式 Native 入口、包内 Rust 和真实红果目录／媒体，`cargo xtask tv business playback` 通过首集解码、暂停／seek、回 Home 后实际停钟、返回只准备暂停 owner、第二集解码、历史与重启续播。原两次历史 UI 失败已定位为基线断言缺陷：多来源历史行实际标签是“红果 · 他只做创一代 · 第 2 集 · 00:22”，旧用例要求无来源前缀的完全匹配；冻结页面、SQLite 与基线源码共同证实记录正确，非异步写入丢失。用例改为按精确记录 ID 校验集数和时间，并兼容有／无来源前缀，未改变产品行为；正式重验的 SQLite 确认第二集 `22.631s` 已提交，强停重启后解码器恢复该进度并继续前进。模拟器发生一次真实媒体重试，既有有限重试路径后完成，未抹去原日志。证据位于 `artifacts/playback/native-business-tv/`，失败阶段快照保留在 `artifacts/playback/history-assertion-before/`。Shared 回归另确认 TV 不渲染开关，关闭偏好／未支持／TV 三种情况后台均释放；本次 AVD 流程不证明桌面失焦／隐藏音频或物理电视能力，所有真实验收任务继续保留未勾选，等待独立验收，不归档或发布。

### 内容源与第三方插件

2026-12-25 工作区：红果真实播放取源恢复。移植参考项目 `aston314/hongguo-tv` PR #124／#125 的 MyDouyin 兼容 V5 设备信封回退：旧 mobile-v5 空模型后依次尝试 `sinfonlineb`／`sinfonlinea`，再以已缓存的 `video_tab` 匿名身份重试两台主机；查询顺序、gzip body、Medusa 设备统计与 headers 均按记录向量校验，不触发账号登录或读取账号 Cookie。修复身份刷新冷却期会跳过 MyDouyin 的问题：空 body／空模型后刷新失败时沿用当前身份继续回退，重复点播第二集不再直接 `PLAYBACK_SOURCE_EMPTY`。离线 `cargo test -p hongguo-provider-hongguo` 通过（246 lib + 6 catalog + 4 library + 1 registration），新增上游确定性签名向量、连续两次回退 loopback 测试与身份缓存单测；真实上游 `playback_probe --live` 对 `荒年全村饿我家满谷仓`、`重生`、`甜宠`、`逆袭`、`穿越` 均准备出 HEVC 720P 媒体（3.5-8.6 MB）。正式 Web 入口经真实 Rust API 跑通 `cargo xtask host live-playback web --anonymous-live --provider hongguo`：真实搜索→详情→红果第 1 集播放与时钟推进／暂停恢复／seek→切第 2 集→返回→API 重启→从第 2 集检查点续播；证据 `artifacts/live-history/2026-12-25T03-17-05-621Z/result.json`（`passed:true`，`playbackCheckpoint`／`playbackResume` 均为 `3.239986s`／`7672250476145953817`，`apiRestartVerified:true`，无 `playbackFailures`／`cleanupErrors`）。为在 Linux 复跑 Web 验收，live runner 补齐 cursor 续页、详情就绪等待与跨平台 lsof／Web 平台门槛。限制：真实源仍会间歇返回空响应；Web headless 截图中视频层为黑色，媒体文件抽帧由 ffmpeg 确认为可解码 HEVC 720P，未据此声称可见首帧；已安装 Desktop／TV 包与物理电视未在本轮复验。第三方声明新增 Apache-2.0 MyDouyin 归属与许可证副本。

2026-12-20 工作区（基线 `6441f18da`）完成声明式／远程插件与内置西饭、河马来源：远程协议有类型信封支持 `search`/`detail`/`episodes`/`playback_resolve`，网络守卫补齐私网、mapped loopback、危险 header 与跨域 redirect 单测；三来源接入 core-api 与 native 装配，离线 loopback 覆盖分页、身份校验、锁定集拒绝、媒体白名单；真实 core-api 与真实上游验证 `/api/v1/providers`、聚合搜索（三组 `ok` 且独立续页）、西饭／河马详情选集、西饭 302 跳转 MP4 与河马免费 MP4 的 Range `206`，以及锁定集 `403`。搜索改为桌面/TV 同构的“来源页签＋单网格”：全部按来源交错并带来源标，单来源隐藏来源标，只有一个加载更多（全部并发推进各来源，单来源只推进当前来源），切换页签不重复请求，部分失败按来源内联重试；桌面复用官方 `Tabs`，TV 改用官方 `Button` 下划线页签以保证 D-pad 可达；详情页头与历史／收藏条目补 Provider badge，TV 网络能力与详情图片白名单加入西饭／河马封面 CDN，前端 library 快照校验接受 Provider 限定的非十进制不透明 ID（修复西饭／河马历史写入后快照被误判、后续写入被阻塞）。实测证据：桌面／TV Web 正式入口经真实 core-api 与真实上游走通三来源搜索、页签、详情与播放器入口并截取 light／dark／200% 截图；Android TV API34 arm64 AVD 正式 native 包 light／dark `providers` 各 25 项（遥控进页签、西饭／河马详情、第 1 集真实播放／暂停／seek／恢复、返回焦点、分源历史）、强杀重启 `providers-resume` 16 项（西饭与河马各自续播已提交位置）、`provider-settings` light／dark 各 10 项与 200% 字号 9 项通过；`cargo xtask ui test` 桌面／TV 完整套件、`cargo xtask verify --quick --target desktop`、`cargo xtask check --target tv`、`cargo xtask security`、`cargo xtask test` Rust 套件与 OpenSpec strict 通过。限制：本机 macOS 当前无活动 GUI 会话，原生 macOS 播放／历史／重启未复跑（历史 macOS 证据见下）；当前真实红果 `/api/v1/play/info` 对抽样真实剧集返回 `PLAYBACK_SOURCE_EMPTY`，真实红果搜索后的播放／历史／重启未在当前环境复验；真实签名第三方插件、平台 HLS 解码、物理电视、TalkBack 全量与长时间播放未验。

### TV v4 组件化重设计

2026-12-09 `be61550`，API34 arm64 AVD、当前 Android TV APK、真实上游：真实首页、搜索、中文输入提交、详情、播放时钟、暂停、seek、前后台、下一集、分层 Back 与观看记录通过；TalkBack 语义套件通过；重启续播经手工观察通过。中文 IME 候选、完整 TalkBack 播报、长播、macOS 已登录流程、物理遥控／硬解／4K 未验。自动 resume 套件曾因旧“我的”页面定位失败，不能用手工观察替代自动化通过。

2026-12-11 API34 arm64 200% 字号：浅深色首页、单集真实播放、暂停／恢复、非零本地检查点恢复与播放设置展示取得部分证据；同集时间回退原因未明，自动切集和长播未通过，真实搜索失败（同机接口 HTTP 444）。六档全量组件套件未通过，中文 IME 候选与完整 TalkBack 仍开放。

2026-12-13 `5e7190d7d`，API34 arm64 AVD，本地 0.1.11（debug 签名）覆盖 0.1.10 并保留数据：真实首页、搜索建议、详情、第 1 集续播、暂停时钟稳定、seek、下一集、自动连播、1080P 选项切换后继续播放、选集／播放设置、分层 Back、强杀重启后续播第 2 集 `00:13`、130%／200% 首页与深色首页通过；收藏／追更／预约的未登录空态正常。长播约 23 分钟后自动切第 22 集报 `VIDEO_UNKNOWN_ERROR`，重试两次仍失败，选集第 23 集与稍后重选第 22 集可播，连续 30 分钟未达成。搜索提交仍因上游 HTTP 444 失败，中文 IME 候选与完整 TalkBack 仍未取得证据。

2026-12-13 另建干净 API34 arm64 AVD（`hongguo-tv-api34-clean`，`-wipe-data`）首装官方 release APK：版本 0.1.11／build 12，真实首页与第 1 集播放通过。同一 AVD 30 分钟窗口播到第 17 集，第 10 集约 17 分钟 logcat 显示 `MediaHTTPConnection readAt 524288/32768 => unexpected end of stream` → `NuCachedSource2 -1010`／`VIDEO_UNKNOWN_ERROR`；重试后恢复，未达成无中断 30 分钟。已在该 AVD 用官方 `0.1.10 → 0.1.11` 覆盖升级成功（versionCode 11→12），升级后继续观看第 1 集剩余 `00:02` 保留；干净安装与 release→release 升级均已验。游客观看记录进入管理后出现全选、删除所选、清空本机记录与逐条移除；本轮只验证选择／完成保留记录，删除、清空与部分失败重试未执行。工作区已加三层缓解：播放器对 `VIDEO_UNKNOWN_ERROR` 在 `1.2s` 后自动 `refresh` 一次、`read_range_with_retry` 对 `Transport`／`InvalidMedia`／`MediaChanged` 重试一次、`refresh` 重新取模型和签名地址；`pnpm check`／`lint`／`build`、`ui:test` 与截断范围单测通过。带修复的 debug 包复验：再次出现同一 `readAt 524288`／`-1010` 后，日志为 `播放媒体失败，自动重试 {"revision":1}`，随后继续播放并自动切到第 3／6／9 集；20 分钟窗口只出现这一次媒体错误且无错误卡。代理层重试仍由截断范围单测覆盖，本机未单独观测到它阻止该次错误。TV 首页“今晚，想看什么”由横向 shelf 改为页内纵向网格（`layout="page"`、`viewport="parent"` 的 6 列换行，分页尾整行）；实机滚动到第 2、3 行只出现页面纵向滚动条，没有横向滚动。同日 TV 视觉打磨：header 页签改为无底色文本，当前项白字加文字宽度下划线、非当前项 muted；遥控左右落在页签上即切换页面，不再有独立焦点胶囊；页签行高 56、间距 32。海报卡标题预留两行基线，焦点改为整卡 `tvFocusClass('row')` 背景、应用内白色描边加封面 `group-focus` 轻抬；继续观看卡封面放大到 96×128、标题两行；首屏 hero 增加品牌色“今日精选”眉题、单行简介与“N 部剧”计数；详情当前集在浅色按钮下加品牌色下划线。API34 AVD 上真实首页、网格焦点、继续卡焦点、详情当前集与播放器截图均与 UIAutomator 焦点一致；页签左右各一次直接切到找剧、榜单并返回，页面下移再上回不误切页；页内网格由页面 `onScrollEnd` 回报滚动锚点，详情返回后同一海报仍在原位置；全量 `ui:test` 通过，改动后的 TV visual sweep 复验通过。物理遥控绘制、其他 DPI／字号与 TalkBack 焦点／视觉复查未验。

2026-12-18 `aa2f3d4`，Android TV API36 x86_64 AVD `hongguo-tv-api36-x86_64`（1920×1080／320 dpi，即 960×540 dp，软件 GPU）：生产 TSX 配合显式 HTTP／媒体 fixture，浏览在 light／dark／130%／200% 四档各 `76/76`，播放四档各 `32/32`；覆盖 DPAD、IME composition、模态与返回焦点、200% 文本布局、播放、暂停、seek、设置和选集。独立 T0 安装包门禁通过 light／dark 各 `13/13`、bridge `1/1`。产物在 `artifacts/browsing/tv/`、`artifacts/playback/tv-apk/` 与 `artifacts/tv-emulator/`，宿主、命令、APK 摘要和边界见 [兼容性记录](../openspec/changes/archive/2026-12-21-adopt-nsh-longbridge-design-system/compatibility.md#android-tv-0100-宿主验收2026-12-18)。这是真实 Android 宿主与解码器的 fixture 验收，不代表真实上游、物理电视硬解或 TalkBack；macOS 0.10 真实数据桌面流程仍阻塞 5.3。

2026-12-20 工作区（基线 `a2cc77cde`）：Web harness 真实 API `cargo xtask ui capture --target all` 通过，桌面 1180／1440 × light/dark（1180 reduced motion）与 TV 960×540 light/dark（reduced motion）共 69＋57 张截图，English 布局与 Preview 回归通过；API34 arm64 AVD `cargo xtask tv browsing --profile all` 四档各 76 项通过，临时应用语言 zh-CN 已恢复（`artifacts/browsing/tv/`）。macOS 原生可见宿主因锁屏未运行；物理电视、TalkBack 与真实上游未验。

2026-12-20 追加（基线 `2d3c73e60`）：当前工作区 native debug TV APK 在 API34 arm64 AVD 经真实 Xifan／Hema 上游通过 `providers` 25 项与 `providers-resume` 16 项，真实完成聚合搜索、来源页签、详情、首集解码播放、暂停／seek、分层 Back、分源历史与强杀重启续播；真实红果搜索／详情可用但 `play/info` 失败。证据在 `artifacts/playback/native-business-tv/providers-*.log`、`native-providers-*.png`、`providers-manifest.json`；临时应用 locale 已清，模拟器已停止。

### 详情、演员与相关

2026-12-20 工作区（基线 `a2cc77cde`）：Web harness 真实匿名流程 `cargo xtask host live-discovery web --anonymous-live` 通过（`artifacts/live-discovery/2026-12-20T09-58-06-551Z`，light/dark 走通聚合搜索→日历真实条目→详情→演员→演员作品→分层返回，无业务写操作且搜索记录持久化）；当前真实上游该条目不返回相关作品或第二可播季。Web 夹具矩阵 `cargo xtask host detail-extras web` 4/4 通过（`artifacts/detail-extras-ui/web/2026-12-20T09-48-07-464Z`，1180/1440 × light/dark，演员与相关分层返回、后段条目、空/长数据、季切换与只读演员）；TV 适配器 `cargo xtask tv rankings run --suite detail-extras --profile all` 通过（`artifacts/rankings-ui/android-real-adapter/2026-12-20T10-08-58-695Z`，API34 arm64 AVD `hongguo-tv-api34-arm64`，light/dark/large-text 分别 53/53/54 项，恢复清理无错误）。修复了 fixture 的 `provider_id` 兼容、隔离 TV 工程 locale 复制与中文应用 locale、证书 BuildConfig 引号，以及 1.3 字号下演员作品卡超出可视区（紧凑海报卡也受视口高度约束）。限制：macOS 原生可见宿主因锁屏未运行；物理电视、TalkBack 与真实多季/相关上游数据未验。

### 基础组件还原

2026-12-18 工作区 `9998b5e2f` 同步清理 TV／桌面常态来源标签：首页、续播、详情、记录和搜索结果不再重复标注来源；单来源隐藏筛选，多来源收敛为官方 Select，异常保留就地恢复入口。两端类型／构建和来源选择、取消、返回焦点回归通过；Web 生产页使用本机 Rust API 的真实精选、续播和详情数据，检查了两端首页浅深色及桌面详情返回。多来源同 ID 隔离与停用恢复由显式 fixture 覆盖，未新增原生设备或真实多来源账号验收。

2026-12-18 工作区 `9998b5e2f` 上实施 TV「反色轻抬」：动作与选项反色并轻抬 1.04，整行反色不缩放，海报只描封面边缘，输入／滑杆保留各自语言，原生层只绘制阅读提示。顶部频道按实页反馈保留文字与当前项短下划线，移入焦点才显示底片，不使用勾选或常驻填色。Web 实页通过本机 Rust API 读取真实精选与续播数据，浅深色检查了按钮、续播富文本和海报焦点；UI 业务组合另覆盖选择、禁用、只读、错误及弹层返回。Android TV API34 AVD 使用生产入口与包内 Rust，`cargo xtask tv business settings` 在 light／dark／130% 字号以及对应无障碍模式各通过 16 项，共 96 项；包摘要、截图和辅助功能树位于 `artifacts/native-settings-tv/`。验收临时设置应用语言为 zh-CN，结束后恢复。两端 `check`／`build`、业务组合回归及定向 tooling 检查通过。未逐项验收物理电视遥控、完整播放器和所有真实账号状态；本轮结果不扩大这些验收范围。

NSH 0.10.0 与 Longbridge `abffc03` 已接入。生产 NSH 依赖回到 crates.io，提交的锁文件由 `cargo xtask deps check` 守卫；0.9 的临时 wasm32 Git pin、补丁配置和生成工具已删除。`SettingsRow` 采用官方 `Item` 部件，“关于”以同一套设置行、值列和细分隔线列出版本、官网、开源许可、社区与反馈问题（官网、社区、反馈问题与 MIT 许可均为真实 HTTPS 链接，值本身即链接按钮，经 `openUrl` 打开）；TV 的“关于”因此不再是无动作的只读阅读区域。独立 Web probe 在 0.10.0 上确认禁用 `Select` 与 AlertDialog 初始取消焦点通过；菜单关闭后选中的焦点恢复和 `DataTable` 在焦点交给 Button 后仍抢 Enter 均失败，继续作为上游阻塞。兼容性与验证边界见 [compatibility](../openspec/changes/archive/2026-12-21-adopt-nsh-longbridge-design-system/compatibility.md)。

2026-12-22 追加（关于页链接）：工作区在 Android TV API36 x86_64 AVD 用生产入口与包内 Rust，`cargo xtask tv business settings --profile light` 常规与无障碍模式各通过 17 项（版本／官网／开源许可／社区／反馈问题可读，DPAD 从“关于”进入 GitHub Issues 链接，再依次到 GitHub、MIT、官网，返回分类；截图 `artifacts/native-settings-tv/native-settings-about-{top,end}-light.png`）；桌面与 TV 的 `cargo xtask ui test --target all --filter settings` 覆盖四条真实 HTTPS 链接（含仓库 LICENSE）经 `openUrl` 打开及失败提示。每行只把值文字本身做成官方 `link` variant 的链接按钮（`role="link"`、常驻下划线，不再另设“打开”按钮），文字取与版本号一致的 `muted-foreground`（本主题 `primary` 与正文色接近，仅靠颜色和悬停下划线看不出是链接），TV 焦点仍反色为背景色文字。限制：仅模拟器 debug 包，物理电视遥控与真实系统浏览器打开未逐项验收。

### 播放缓存维护与播放诊断

2026-12-23 工作区实现播放缓存维护与本机播放诊断；未执行真实桌面／TV 入口和真实可播放来源的宿主验收，状态保持“已实现待真实验收”。

- 缓存：`MediaStore` 暴露实时预算字节与 entries 快照，手动清理与后台 janitor 共用 `readers == 0` 且超过 15 分钟 `IDLE` 的资格；HTTP `GET /api/v1/play/cache`、空对象 `POST /api/v1/play/cache/clear` 与 native-bridge 同语义，未配置播放服务返回 `501 CORE_NOT_IMPLEMENTED`，响应 `no-store`。桌面与 TV “本机数据”页共用真实占用、可清理条目数与禁用／清理／失败重试，没有确认框、容量滑杆或持久容量设置。fixture／Rust 测试覆盖预算回落、刚发布无读者不清理、活跃读者保活、并发准备不受影响、无关目录不触碰及 HTTP/native parity；真实宿主边界未验：实际准备媒体后的占用显示、持有有效 handle 清理后继续 Range/seek、空闲无读者条目清理，以及历史／账号／设置不变。
- 诊断字段与来源：`PlayInfo.content_length_bytes` 只对已知完整总长的单个表示提供，HLS／分段缺失；平均码率仅在字节长度与正时长同表示可得时按 `bytes × 8 ÷ duration` 计算，缺失统一显示 `—`，宿主显式 0 丢帧显示 0。首帧只接受宿主独立的“首帧已呈现”信号，`onLoad` 仅记录宿主加载；丢帧只取宿主显式累计计数。NSH 0.10.1 `<Video>` 只提供 `onLoad`／`onProgress`／`onBuffer`／`onError`／`onEnd`，没有首帧或丢帧事件：app 通过可选 `nsh.host` 事件通道（`playback-telemetry`）消费宿主遥测，事件通道存在但平台不发送时字段保持缺失；本次未升级 `.nsh-version`，各真实平台（Android／iOS／macOS／Windows／Linux／Web）首帧与丢帧的可得性仍取决于宿主视频适配层是否实现该事件，当前均未观测。
- 展示与隐私：共享设置诊断面板新增“播放诊断”小节（最近 5 条本机会话、切换、缺失 `—`、空态、错误阶段与稳定码），面板在宿主无法上报时仍显示本机摘要，发送行仍只在 `diagnosticsAvailable()` 时出现；播放器内实时诊断半透明浮层可随事件更新并滚动阅读——使用比设置页小一级的字号、更紧的内边距与间距和约 328 的宽度，960×540 下常规字号完整读数无需滚动；桌面从播放控制条 `player-diagnostics-open` 按钮打开，TV 在 `player-more` 播放设置面板内进入（TV 为可聚焦阅读区域）；浮层覆盖画面时收起播控与右侧交互栏——关闭／Back／Escape 返回入口（TV 回到播放设置并聚焦诊断行、桌面回到控制条）且不改变播放或快捷键。摘要使用独立于 `Preferences` 的版本化设备存储、字段白名单和本地脱敏截断，不上传、不改变 `diagnostics-reporting` 同意门槛；fixture 测试覆盖持久化、淘汰、损坏／版本不符、脱敏、开关上报不自动上传、桌面与 TV 播放器入口、焦点返回及 TV 200% 字号布局。真实宿主边界未验：正式入口下实际起播后的摘要时点、播放器实时浮层与设置摘要一致、各平台实际可得字段与无记录空态。

2026-12-21 追加（NSH 0.10.1 升级）：tag `v0.10.1`（`b799cb0`，2026-12-18 发布的 0.10 线补丁版，190 个 cherry-pick 压成一个提交，无新增／变更 API）升入 `.nsh-version`、`Cargo.toml` 四个 `nsh-*` 精确版本、`Cargo.lock`（8 个 `nsh-*` crate 与传递的 `quickjs-jit 0.15.0 → 0.15.1`）、`tooling/tv-toolchain.json`（version／commit／embedding SHA256，Android embedding 摘要 `0ca6a19943dd2a2bbde5deb31962554875a0c6e41e157e8a350dc4931d68b888` 由本机按官方 `nsh-embed-android.zip` 计算，且同法复算 0.10.0 与仓库既有摘要一致）及文档／规范中的现行版本号；`nsh-icon`／`nsh-icon-lucide` 保持 `=0.2.3`（上游 host 的服务条件是 `^0.2`），`nsh-longbridge` 保持 `abffc03`。

工程门禁（本机 Linux x86_64，CLI `nsh 0.10.1 (b799cb0)`）：`cargo xtask doctor`、`doctor --target tv`、`setup`（三端 `nsh check`／`nsh build` 无类型错误）、`check`、`build`、`lint`、`security`（advisories／bans／licenses／sources 全通过）、`deps check`（11 个 NSH 包单一 crates.io 来源）、`fmt --check`、`codegen --check`、`i18n check`、`workflows --check`、`cargo test -p xtask`（164/164）与 `ui test`（desktop／TV headless，0 失败）。

真实宿主（生产入口，网络仅由 shell fixture／验收 fixture 替代）：Linux GTK——Ubuntu 26.10 GNOME Wayland、`GDK_BACKEND=x11` 的 `--target linux` 宿主打开 `apps/desktop/App.tsx`，探针 `1/1` 通过；窗口 visible／focused／normal，`bounds` 与 `contentBounds` 均 1180×780，应用控件行 `{x:1044,y:8,width:136,height:32}` 未隐藏未裁切，无 `window-edge`／`window-resize-*`，截图 `artifacts/nsh-0.10.1-linux/chrome.png`。Android TV——API36 x86_64 AVD（`HONGGUO_TV_ABI=x86_64`）上 `cargo xtask tv browsing browsing --profile standard` 真实宿主生产入口 `76/76` 通过（DPAD、IME composition、typed 搜索建议、演员路由与返回焦点、错误重试，截图 `artifacts/browsing/tv/`）；`HONGGUO_RUNTIME_MODE=t0 cargo xtask package --target tv` 后 `cargo xtask tv emulator` 通过：独立 T0 APK SHA256 `346d6e35deea30027c6782d7cf9df3d95bda713c2bebbf926075b831c1e7f823`，light／dark 各 `13/13`，headless bridge `1/1`，覆盖内置 Rust bridge、打包媒体首帧、播放／暂停／seek／切源、home 恢复、activity 重建与系统 Back；`tooling/tv-toolchain.json` 的 0.10.1 embedding 摘要即由该打包下载并校验通过。边界：Linux 仅内容表面，未验 CSD 阴影／圆角与窗口外缩放边真实指针；Android TV 用 fixture 数据（非真实上游账号与播放）；macOS、Windows 与物理电视未复跑。0.10.1 未修复的三条上游阻塞（禁用 `Select` 仍可提交、`DataTable` 焦点交给 Button 后仍抢 Enter、菜单关闭后选中焦点恢复）经 tag 源码比对保持不变。`cargo xtask test` 的 TV 端有一条既有失败 `TV host focus events own editing, dismissal and queued return cancellation`（`id:suggestion-drama:123` 未出现）；已在干净 master worktree（`4e68d007`）配 0.10.0 CLI 复现同样失败，确认与本升级无关，未在本轮修复。

2026-12-25 追加（NSH 0.11.0 升级）：tag `v0.11.0`（`02c8f4f`）升入 `.nsh-version`、`Cargo.toml` 五个 `nsh-*` 精确版本、`Cargo.lock`、三端 `nsh.json`（`>=0.11, <0.12`）与 `nsh.lock`、`tooling/tv-toolchain.json`（version／commit／embedding SHA256 `b241c14a66efad45cc1ae0eab13db18245f201ba8e853934e26f4dd0cce7820b`）及文档／规范中的现行版本号。官方 UI 库更名为 `nsh-ui`（`native-shell/nsh-ui`，crate `0.2.0`；上游尚无 `v0.2.0` tag，按审核提交 `eecc489` 固定 Git 来源），TSX import、`nsh.json`／`nsh.lock`、`tooling/deny.toml` 的 `allow-git`、`cargo xtask deps check` 与兼容 fixture 同步迁移（fixture 目录保留历史路径）；`nsh-icon`／`nsh-icon-lucide` 升到 `=0.2.6`，锁文件带 checksum 校验。适配 0.11 行为变化：`NavPage` 显式 `animation='slide'`（0.11 的 NavStack 默认不再滑动）、输入控件关闭 `autoCorrect`（0.11 Windows 默认开启自动纠错）、TV 显式 `android.minSdk 26`／`targetSdk 35`（避开 0.11 默认 36）。`.agents/skills` 同步上游 v0.11.0 的 `nsh`、`nsh-design-guides`，以 `nsh-ui` skill 替换 `nsh-longbridge`，`skills-lock.json` 记录对应 commit 与内容哈希。

工程门禁（本机 Linux x86_64，CLI `nsh 0.11.0 (02c8f4f)`）：`cargo xtask deps check`、`doctor`、`check`、`build`、`lint`、`security`（advisories／bans／licenses／sources 全通过）、`fmt --check`、`codegen --check`、`i18n check`、`workflows --check`、`cargo test -p xtask`、`cargo xtask test --rust` 通过，三端 `nsh check` 无类型错误。未验：原生可见宿主（macOS／Windows／Linux GTK／Android TV 真机或 AVD）、真实播放与发布打包本轮未复跑。

2026-12-28 追加（NSH 0.11.1 升级）：tag `v0.11.1`（`9b9260c`，2026-12-26 发布的 0.11 线补丁版，官方说明不增删 API）升入 `.nsh-version`、`Cargo.toml` 五个 `nsh-*` 精确版本、`Cargo.lock` 与 `tooling/tv-toolchain.json`（version／commit／embedding SHA256 `9102f125ad1effbe613f8ba07bb566d066819c179c7f1775907211337ca4e2c8`，与官方 `nsh-embed-android.zip` 资产摘要一致）及文档／规范中的现行版本号。`Cargo.lock` 中 9 个 `nsh-*` crate 同为 0.11.1；SVG 栈随上游换成 resvg／usvg 0.51.0，新增 `filtra` 四个 crate 与 `fearless_simd`，`harfrust` 0.12.0→0.16.2、`read-fonts` 0.41.0→0.47.0、`skrifa` 0.44.0→0.50.0。`nsh-icon`／`nsh-icon-lucide` 保持 `=0.2.6`，`nsh-ui` 保持审核提交 `eecc489`；四端 `nsh.json`（`>=0.11, <0.12`）／`nsh.lock` 与上游 `nsh`／`nsh-design-guides` skill 文件在 0.11.1 均未变。`tooling/deny.toml` 复核新版本许可：`filtra*`、`fearless_simd` 与升级后的 SVG／字体依赖均声明 MIT 或 Apache-2.0，已在全局 allow 列表内，按版本钉住的例外条目本身未变，只同步版本注释。本机由旧 CLI 生成的 `apps/*/target/describe/*-describe` 描述二进制被复用时会报 `described by nsh 0.11.0`，移走该二进制与 `.nsh/rust-describe/.built` 记录后重建即恢复。

工程门禁（本机 Linux x86_64，CLI `nsh 0.11.1 (9b9260c)`）：`cargo xtask deps check`、`doctor`、`setup`（harness／desktop／tv／mobile 四端 `nsh check` 与 `nsh build` 通过）、`build`、`lint`、`security`（advisories／bans／licenses／sources 全通过）、`fmt --check`、`codegen --check`、`i18n check`、`workflows --check`、`cargo test -p xtask`、`cargo xtask test --rust` 通过；TSX 套件 `cargo xtask test --target harness`／`desktop`／`tv`／`mobile` 通过。`cargo xtask check` 的 Rust clippy 步骤命中既有 `crates/http-api/tests/library.rs:40` 的 `clippy::mem_replace_with_default`，在干净 `HEAD`（`2504018`）worktree 复现，与本次升级无关，该命令此步未通过。未验：原生可见宿主（macOS／Windows／Linux GTK／Android TV 真机或 AVD）、真实播放与发布打包本轮未复跑；`doctor --target tv` 因本机 `android` runtime component 未安装且本轮 `nsh component add` 下载超时未通过。

### 桌面 native

2026-12-09 `be61550`，macOS arm64 正式入口、包内 Rust、真实上游：真实搜索、详情、排行榜、上新日历、设置与游客播放（进度、暂停、seek、切集）通过，同会话观看记录正确。

2026-12-11 已修复全屏停播：全屏过渡期间 NSH 短暂报告 `background` 被误判为真实后台；修复后只有真实失焦或进入后台才暂停。macOS 真机全屏进度、退出继续、窗口失焦暂停／恢复与线上 `720P` 切换通过。正式 ad hoc 包 `0.1.10` 完成正常退出重启续播（第 2 集 `01:16`）与 10 分钟跨 4 集连续播放（第 5 集 `02:33`）。仍未验：强杀重启续播、最小化／隐藏后的媒体释放、30 分钟以上长播、失败恢复、旧 409 解释与首帧截图。Windows 已用 `0.1.11` 正式安装器完成静默安装、启动、退出和卸载，应用数据保留；2026-12-15 手动验证 SmartScreen 放行、应用内更新和 N-1 升级通过。

2026-12-17，NSH 0.10.0 的 target linux 临时探针在 Ubuntu GNOME Wayland、`GDK_BACKEND=x11`／XWayland 的 GTK 宿主打开生产入口 `apps/desktop/App.tsx`（仅网络由 shell fixture 替代），1/1 通过。窗口 visible／focused／normal，`bounds` 与 `contentBounds` 均为 1180×780；内容表面只有一套应用按钮（`{x:1044,y:8,width:136,height:32}`），无 `window-edge` 或八条 `window-resize-*`；截图 `artifacts/nsh-0.10.0-linux/chrome.png`。这确认了真实 GTK 窗口、生产入口与应用按钮共存；截图未独立证明 CSD 阴影／圆角和窗口外缩放边命中，也未执行真实鼠标缩放，Linux 安装／更新仍未验。

2026-12-22 追加（Linux 窗口边界）：本机 Ubuntu GNOME Wayland、`GDK_BACKEND=x11` 的 target linux GTK 宿主打开生产入口 `apps/desktop/App.tsx`（仅网络由 shell fixture 替代），临时 ignored 探针 2/2 通过（light／dark）：窗口 visible／focused／normal，`bounds` 与 `contentBounds` 均 1180×780，应用控件行 `{x:1044,y:8,width:136,height:32}`，`window-edge` 位于 `{x:0,y:0,width:1180,height:780}` 且未隐藏未裁切，无 `window-resize-*`；截图 `artifacts/window-edge-linux/2026-12-22/chrome-{light,dark}.png`，最外层像素采样为 `#e5e5e5`（light）与 `#2f2f2f`／`#232323`（dark，随半透明 border token 底色），确认应用自绘 1 point 边界已画出。限制：仅内容表面截图，GTK CSD 阴影／圆角与真实鼠标缩放未验。

2026-12-13 `5e7190d7d`，官方 macOS ad hoc `0.1.11`／build 12 装入本机，设置关于页版本正确。解锁后在已登录账号下，真实首页、继续观看、排行榜、上新日历、详情／选集、演员页与搜索联想加载通过；搜索提交仍被上游 HTTP 444 拒绝，桌面错误态只显示“重试”而未显示错误说明。双击标题栏可缩放窗口，红绿灯正常显示。经明确授权后，《重生之涅槃蔷薇》完成首帧、暂停、seek、下一集与自动切集；第一次强杀重启时详情提示“账号有 1 项待同步”，从 `00:10` 而非本地 `00:53` 恢复，同步完成后的第二次强杀从第 3 集 `01:08` 恢复并在首页显示第 3 集剩余 `01:01`；最小化后检查点停在第 3 集 `01:43` 超过 2 分钟，恢复窗口后继续播放并自动切到第 4 集。30 分钟长播通过（第 4→26 集，约 30 分 11 秒，无失败）。自动切集会替换播放器路由，整页滑动来自页面栈过渡；工作区已让播放器页不走该过渡、其他页面动画保留，新构建包实机自动切到第 27 集后布局稳定；`pnpm check`、`pnpm lint` 与 `pnpm ui:test`（85 项，40 通过／0 失败）通过。

2026-12-21 追加（macOS 原生真实数据桌面流程）：`2d3c73e60` + 工作区，macOS arm64、NSH 0.10.0，原生 `macos-host` 通过 Web harness 正式桌面入口连接保留账号真实 core-api，完成首页／发现、搜索「战神」→真实详情 `authorized-follow-target`→返回恢复查询与结果、排行榜、上新日历、账号摘要／四类入口、21 条历史／1 条收藏与设置页；关闭重开原生应用后登录态与历史／收藏仍保留（`artifacts/real-account/macos-flow-*.png`、`MacNativeFlow.test.tsx`）。同时修复离开日历／追更／详情后进入其他页面时误弹“当前预约／追更列表尚未刷新”的离页 stale 提示；失败／重试由 SharedApplication 与既有回归覆盖，未向真实账号流注入失败。限制：Android TV 原生、物理电视、读屏、真实播放与 macOS 后台／失焦未覆盖。

### 历史、续播与观看统计

2026-12-21 追加（NSH 0.10.1 后续，[resume-direct-to-player](../openspec/changes/archive/2026-12-21-resume-direct-to-player/proposal.md)）：首页“继续第 N 集”与精选播放改为导航前解析续播目标，保存集可用时直达播放器（无记录取首个未锁定集），保存集缺失／锁定或解析读取失败回退详情并保留“原观看集已不可用”提示，不迁移旧进度；详情路由 `autoplay` 与自动播放 effect 删除，选集分段改为派生值，“定位当前集”按钮与文案移除。同时清理仓库内 effect／组件体写 signal 的同类模式（状态控制器加 `untracked`、`CardControls` 注册只写注册表、`SettingsRow` 布局度量后置）。验证：共享桌面 `SharedBrowsing` 106 项（97 通过／0 失败／9 skipped）与定向 `home source` 回归通过，本仓库 TSX 的 `a signal was written in ...` debug 告警为 0；完整日志仍有 251 条同类告警全部来自 pinned 官方 Rust 组件内部（`nsh-longbridge` `abffc03` 的 toast 89／alert 43／dialog 22／item 18／alert_dialog 12，`nsh-base` 0.10.1 toast 67），上游最新 `nsh-longbridge` 仅部分修复 dialog／toast，`nsh-base` 未修，未改审核 pin 或补丁官方 crate。边界：真实上游账号与原生可见宿主未在本次复跑，不替代真机验收；未 commit／push／release。

2026-12-20 工作区（基线 `2d3c73e60`）：真实 Hema 播放 `cargo xtask host live-playback web --anonymous-live --provider hema` 通过（`artifacts/live-history/2026-12-20T12-31-59-598Z`：真实搜索→详情→首帧播放→暂停／seek／切集→返回→重启 Rust API→续播；`playbackCheckpoint` 与 `playbackResume` 均为 `3.3152s`／`hema:41000594748:620646330`，`apiRestartVerified=true`，无播放失败或清理错误；首帧与阶段截图在同目录）。Web 视觉矩阵 `cargo xtask ui capture --target all` 通过（桌面 69 张、TV 57 张：1180/1440 × light/dark、1180 reduced motion、TV 960×540 light/dark 含播放器／选集／设置，`artifacts/ui/web/`，manifest `failures: []`）；`cargo xtask host player web` 3/3、`host media web` 1/1、`host controls web` 2/2 通过（reduced-motion 窄布局、错误重试、媒体不重挂载与面板焦点）。TV API34 arm64 AVD `hongguo-tv-api34-arm64` 上 `cargo xtask tv browsing player --profile all` 通过：light/dark/130%/200% 各 32 项（`artifacts/playback/tv-apk/`，含播放／暂停／seek／设置／选集／锁定后继／分层 Back；临时字体与夜间模式已恢复，应用 locale 已清）。本轮修复了窄布局错误态媒体控制层空白区域拦截重试按钮点击（错误态对空白区域透传指针）、桌面深色选集号未与浅色一致补零、TV/桌面选中态改为高对比实底、暗色选集面板空季时回退剧名、暗色侧板标题与浅色统一字号、浅色当前集强化实底、舞台右侧操作栏遮罩加深、集号网格滚动边缘淡化、播放器夹具的 provider／category 查询响应与旧标题断言，并移除过期 TV failure 截图。独立视觉复审首轮 FAIL（TV 选集／设置选中填色与面板背景几乎同色，P1）；修复后同一 reviewer 复看结论 PASS WITH MINOR ISSUES，确认全部修复；仅剩 1180 桌面暗色侧板第 4 行集号在滚动折叠处部分可见（可滚动提示，非阻塞）。限制：macOS 原生可见宿主因锁屏未运行，交互全屏未观察单列未验收；Android TV APK 失败态截图与当前 macOS 播放器视觉未单列；物理电视硬解／长播、TalkBack、独立原生业务与当前真实红果播放未验。

2026-12-20 工作区（基线 `a2cc77cde`）：正式 Web harness 入口经真实 Rust API 与真实 Hema 上游播放 `cargo xtask host live-history web --anonymous-live --provider hema` 通过（`artifacts/live-history/2026-12-20T11-29-04-354Z`，light/dark 两轮：首播累计 `36,896/36,899ms`，两次播放 `78,780/78,785ms`，API 重启后统计与历史保持一致，重置统计后 `0` 且两条历史条目保留；真实播放、暂停／续播、重启续播、单条移除、所选删除、清空、取消、重开与键盘管理焦点均通过，无播放失败或清理错误）。修复了 Web 开发 API CORS 未允许 `DELETE`、真实浏览器小数时间戳产生非整数统计批次（`watch-statistics.ts` 与回归测试），以及 1.3 字号下演员作品卡超出视口。限制：Desktop native 与 Android TV 真实播放统计／历史管理未在本轮观察（macOS 锁屏；TV 仅 fixture 浏览验收），物理电视、TalkBack 与长列表真实数据未验。

### 游客历史与账号

2026-12-21 工作区（基线 `2d3c73e60`）：Web harness 正式入口（隔离 capture 项目＋显式合成已登录账号／片库／追更／预约边界数据）完成账号片库视觉矩阵：桌面 1180／1440 × light/dark、TV 960×540 light/dark 与 200% 字号，覆盖同步失败／重试、游客记录合并确认、收藏长列表（24 条）与清空本机确认、追更长列表、预约待上线／已上线长列表（`artifacts/account-library-ui/web/{desktop,tv}/` 共 28＋28 张，manifest 记录来源与边界）。矩阵发现并修复 TV 历史／追更／预约封面占位在 200% 字号下竖排换行，改用紧凑图标占位。三端 `cargo xtask check`／`build` 与 `cargo xtask ui test --target all` 通过。限制：Desktop native（macOS 锁屏）、Android TV 已登录宿主（AVD 无登录会话，未授权云写）、读屏与跨设备冲突未验；夹具矩阵不替代 7.2 真实云写验收。

2026-12-21 追加（真实保留账号，授权后）：Web harness 正式入口连接本机保留账号的真实 core-api 数据目录，完成收藏取消→sync idle→重启 core-api 后保持取消→重新收藏恢复；本机清空收藏后显式同步／拉取保持隐藏不复活，再重新收藏恢复；真实日历待上线条目 `authorized-reservation-target` 预约→重启保留→取消→读回空表；真实 ongoing 剧集 `authorized-follow-target` 追更添加→追更列表观察→打开真实详情并返回→同库重启 core-api 后仍存在→UI 取消→列表空。追更真实验收发现 de971 旧 `/reading/user/subscribe/delete/v` 在当前上游静默失效，已切换并验证当前 App `relation/get_user_action` + `do_action` 协议；同时修复核心客户端追更／通知／预约卡片校验漏掉 `provider_id` 导致真实快照被拒、以及从详情返回追更页首帧误报 stale。最终重启复核 21 条历史、1 条原收藏、0 预约、0 追更，恢复基线；收藏／追更阶段未复制凭据、未退出登录，截图与摘要已去敏（`artifacts/real-account/`）。追加退出验证：按用户指示临时备份登录凭证，UI 退出后账号记录不进入游客库、session payload 清空；恢复凭证重登后 21 条历史与 1 条收藏完整保留，临时备份已删除。guest import／跨设备冲突仍未验。

2026-11-16 真实 Chromium 流程完成播放、删除、重播和重启恢复，但浏览器 Checkbox 驱动超时使整轮失败；Desktop native、当前 TV 包、完整焦点与后台仍未整体验收。2026-12-09 macOS／TV 真实账号观察了登录、收藏和同步的部分路径；云同步冲突、手机验证、游客合并和跨设备覆盖未验。

### Status Agent MCP

2026-12-15 阿里云 VPS、真实上游与 Magpie：`https://status.example.invalid/mcp` 使用独立 Bearer；`get_status`、`list_checks`、`get_check`、`query_logs` 四个只读工具真实调用通过，library 已同步给 Codex。维护者页面改为 `/login` 会话 Cookie，状态 JSON 仍接受脚本 Basic 凭证；探针保持公开。24 小时观察、第三方 SaaS uptime 与异地备份仍未验。

### 官网与状态服务

官网已删除状态路由、状态组件、状态链接和状态 API 构建变量，首页、下载、导航与页脚都不面向用户暴露状态服务。2026-12-23 对源码 `d25e7a1ab` 的既有 GitHub Pages 发布及线上静态页只读复核：首页／下载无状态入口，旧 `/status/` 为 404，四个平台下载链接可达；此结果只关闭官网发布缺口，不代表品牌授权、安装／播放或状态服务连续 24h 观察通过。

2026-12-24 用户纠正：撤回本批对官网品牌展示的错误范围扩张，恢复原页头30×30、页脚34×34图标及 favicon，沿用原 `public/brand/app-icon.png`；专为文字降级新增的禁图标产物测试及构建步骤已撤回。README保留原居中88×88图标，只修正引用路径。恢复原有展示不代表已核实法律授权或已部署；官网0.3重新保持未完成，9项归档为173/194、21项未完成，历史5项另计。最新验证见[交付记录](../openspec/changes/archive/2026-12-24-pr-delivery.md)。

历史独立功能验收曾确认0.3字标降级分支的实现，不能作为恢复图标后的新验收或继续勾选0.3的依据；当时发现既有390宽菜单内链接聚焦后按Escape关闭菜单但焦点落到BODY的P2。因此旧记录的“键盘返回可用”仅指当时自测导航及Escape关闭，不代表完整焦点恢复通过。该既有问题未扩大修复，原始证据与指纹见[实施记录](../openspec/changes/archive/2026-12-23-task-completion.md)。

状态服务已部署在阿里云 Ubuntu 24.04，systemd active／enabled、仅监听 loopback，OpenResty 提供 HTTPS；Askama 登录页与运维页已替换浏览器原生 Basic 弹窗，JSON 与页面由会话保护，`/healthz`、`/readyz` 公开，MCP 独立 Bearer。真实 Chromium 验收了 6 个步骤、336 个 7 天历史桶、深浅主题、键盘提示和 390／768／1024／1440 无横向溢出。此前 GitHub 清单曾因 transport 失败使真实状态保持 `degraded`；2026-12-15 最终 MCP 复核为 `operational`、`stale=false`、`decode_verified=false`。状态会随每轮 canary 变化，一次复核不替代 24 小时观察；媒体段可获取仍不等于解码或播放通过。

SQLite 每日在线备份并保留 14 天，完整性检查与独立恢复演练通过；工作站每 5 分钟检查 `/readyz`，停服 502 与恢复 200 已记录。仍缺升级后 24 小时、第三方 SaaS uptime、异地备份与完整上游告警演练；客户端实际播放验收单列如下，当前 macOS 原生与正式 release APK 仍未验。

2026-12-20：`v0.1.14` 发布资产从本机 UTC+8 网络经 GitHub Release 实际下载（macOS aarch64、Windows setup／zip、Linux x86_64、Android TV arm64 APK，以及两份 manifest／SHA256SUMS）；全部 SHA256 与清单一致，记录在 `artifacts/release-v0.1.14-verification.txt`。仅验证下载与校验和，未独立核验出口 IP 地区，不宣称安装或播放通过。

客户端实际播放验收单独记录：当前工作区 native debug TV APK 在 API34 arm64 AVD（`emulator-5554`）经真实 Xifan／Hema 上游通过 `providers` 25 项与强杀重启 `providers-resume` 16 项（真实聚合搜索、来源页签、详情、首集解码播放、暂停／seek、分层 Back、分源历史、重启续播；`artifacts/playback/native-business-tv/providers-{light,resume-light}.log`、`native-providers-*.png`、`providers-manifest.json`，APK SHA256 见 `installed-native.json`）。真实红果搜索／详情可用但 `play/info` 失败，未用 fixture 替代。Web harness 真实 Hema 播放与 TV 播放器四档矩阵见[历史、续播与观看统计](#历史续播与观看统计)；当前 macOS 原生与正式 release APK 播放未验，网页／canary 媒体段不替代解码验收。

### 平台、发行与安全

- 当前产品版本 `0.1.12` / build 13；macOS 为 ad hoc 签名。2026-12-11 已在真机用正式 `0.1.9 → 0.1.10` 通过安装、应用内下载／校验、退出后换入、强杀回执与立即重启；该证据早于 NSH 0.10。新工具链显式传 `--sign -`，并在立即安装失败时保留暂存包，不重新调用退出安装；这两条改动仍须 macOS 真机复验。`v0.1.11` 已于 2026-12-12 发布，真机安装与应用内更新尚未记录。Developer ID／公证不作为 MVP 条件。2026-12-14 工作区（基于 `97f2f1f`）在 Windows x64 用正式 `0.1.11` 安装器完成静默安装、启动、正常退出和卸载，开始菜单／桌面入口与应用注册项清理，`%APPDATA%`／`%LOCALAPPDATA%` 应用数据保留；安装包未签名，2026-12-15 手动验证 SmartScreen 放行、应用内更新和 N-1 升级通过。Linux 真机安装、应用内更新和 N-1 升级未验；2026-12-17 的 target linux 生产入口探针已在本机 GTK/XWayland 宿主确认应用按钮行、无应用缩放层和窗口边（见桌面 native），2026-12-22 已恢复应用自绘 1 point 窗口边界（见桌面 native 追加），但 CSD 阴影、圆角与窗口外缩放边命中仍未验。
- TV 的未知来源授权、系统安装／拒绝、真机安装器和进程重启升级未验；打开安装器不算成功。2026-12-13 官方 release APK 在验收 AVD 上因既有 `0.1.10` 为 debug 签名而 `INSTALL_FAILED_UPDATE_INCOMPATIBLE`；干净 AVD 首装与 `0.1.10 → 0.1.11` 覆盖升级／历史保留通过。未知来源安装与真机安装器仍未验。
- 2026-12-11 根工作区 `pnpm security` 退出 0：`cargo deny` 的 advisories／bans／licenses／sources 均 ok，`pnpm audit --audit-level moderate` 无已知漏洞。Gitleaks、SPDX SBOM、构建证明与 NOTICE 已接入 CI／发布工作流；2026-12-12 `v0.1.11` 发布工作流在 GitHub Actions 成功，资产含 `sbom/`、`THIRD_PARTY_NOTICES.md` 与签名更新元数据。完整 NOTICE 待核对，NSH 生成宿主锁仍未纳入同一策略。

### 界面文案与语言

2026-12-17 工作区（基 `e44769056`）接入 `nsh/i18n`，`packages/app/locales/` 维护 zh／en 目录并同步到三端；设置外观页可切换跟随系统／简体中文／English，默认跟随系统并持久化；日期／数字用 `Intl` 且内容时间固定 `Asia/Shanghai`；状态保存本地化描述符，错误按稳定 code 映射，Rust 保持语言中立；硬编码中文扫描与本地化回归已接入验证；资料内容与品牌名不翻译。真实宿主验收：macOS arm64 生产入口 `apps/desktop/App.tsx`（native Rust、真实上游）走通中英文切换、首页／搜索／详情及宿主存储重挂载后的语言恢复；Android TV API34 arm64 AVD 当前工作区 debug APK（原生 Rust、真实上游）走通中英文切换、强杀重启持久化、首页／搜索／详情、真实视频播放器中英文控件与恢复跟随系统；`cargo xtask ui test` 英文布局回归覆盖 desktop／tv 设置、导航／顶栏、首页、详情、播放器控件与搜索空／错状态，英文侧栏标签改为省略号并保留完整名称／tooltip。未验：Desktop 自动化窗口非聚焦、播放启动未复走（既有 macOS 播放证据见桌面 native），TV 仅模拟器 debug 包且系统语言 en-US，物理电视／真实遥控／硬解／4K 未验。

## 不提供与待核对

- 离线下载／任务管理（待核对）：未确认创建、暂停、恢复、离线播放和仅 Wi-Fi 行为；不以预取或更新包代替离线能力。
- TV 系统首页频道／外部卡片（待核对）：当前宿主只有 Leanback launcher，缺原始行为依据，不凭猜测补频道。
- 刷剧／频道推荐（用户取消）：正式入口、页面和播放器嵌入已移除；Rust `FeedResult` 核心保留，仅供其他能力使用。
- 社交能力（用户排除）：评论、回复、弹幕、剧评和点赞及其入口／设置均不实施。
- 支持／打赏／应用推荐（用户排除）：入口、信息页与未配置占位均已移除。

## 更新规则

只在功能状态、验收边界或公共契约变化时更新本页。每批最多更新相关状态行和一行证据摘要（日期、源码 SHA、宿主、结果、未验限制），不追加日期进度、测试计数、run ID、截图清单或失败重试过程。原始证据放忽略的 `artifacts/` 或 GitHub Release／issue；内部重构、同条件重跑和替换实现不更新本页。
