# 当前验收状态

更新：2026-12-08。完整 MVP 尚未完成。验收规则唯一来源为 [ENGINEERING §9](./ENGINEERING.md#9-安全测试与可观测性)，实现缺口维护在[功能台账](./feature-ledger.md)，本页只维护当前验收矩阵、开放失败与证据索引。

正式入口的真实数据／实际流程是功能验收依据；合成数据只记边界回归。工程门禁、局部真实流程、恢复诊断与整体验收分开记账，保留全部失败。逐轮运行正文在 [history](./history/README.md)，本页不追加过程叙事。

2026-11-26 起 Web 不再是产品端（官方产品已有 Web），原 `apps/web` 改名 `apps/harness`。本页与历史记录里的「Web 轮次」「Web fixture」「Web 套件」指的都是这个无头 Chromium 验收宿主；其源码、命令与产物路径按当时名称保留，不改写，向下按「宿主」读即可。

2026-11-27 起 MVP 验收宿主收窄为两种：桌面为 macOS 真机，TV 为 Android TV AVD 模拟器。2026-12-02 起 TV 不限制 ABI：固定 API34 arm64 AVD 与 API36 x86_64 AVD 的结果都算模拟器验收，记录实际 API／ABI 即可；ABI 不作为通过门槛。物理电视（真实遥控、硬解、4K、真实 overscan、观看距离）与 Windows／Linux 真机安装升级改为平台限制，仍在本页保留事实与原因，但不再是 MVP 验收条件。规则见 [ENGINEERING §9](./ENGINEERING.md#验收宿主矩阵)。TV 的 DPAD／媒体键／系统 IME 由模拟器注入，属于 MVP 范围，不因「非物理设备」回到待验收。

## 状态总览

| 范围                     | 状态             | 未验要点                                                                   |
| ------------------------ | ---------------- | -------------------------------------------------------------------------- |
| 工程门禁                 | 本轮迁移未通过   | 官方弹层焦点回归未过；全量 verify 未覆盖本轮源码                           |
| 宿主内容发现／详情       | 部分验收         | 分类／榜单／日历／推荐、真实切季逐项待验                                   |
| 取源协议（共享 core）    | 已修复、部分验收 | TV 当前包首帧／进度／后台通过；Desktop 仍待验                              |
| 宿主真实播放             | 部分验收         | TV 播放／续播与账号同步通过；Desktop 待验                                  |
| Desktop native（macOS）  | 部分验收         | 旧 409 未解释；续播入口、全屏、后台、稳定性                                |
| TV v4组件化重设计        | 已实现、部分验收 | 中文 IME 候选、读屏与官方焦点缺陷仍开放                                    |
| TV native                | 部分验收         | 当前包播放／续播、账号通过；完整 IME、长播待验                             |
| 游客历史 E1              | 部分验收 12／13  | 完整管理流程／长列表、Desktop native 仍待验                                |
| 基础组件／还原           | 部分验收         | 全状态截图、人工 IME、读屏、大字、逐帧动效、返回文字态真机视觉             |
| 首页加载／占位           | 部分验收         | 失败／隐藏分支、读屏、真实慢网、正式宿主                                   |
| 排行榜／榜单雷达         | 部分验收         | 真实账号流程、读屏、真实时延                                               |
| 账号／云同步／个人记录   | 已实现待真实验收 | TV 账号播放／同步已验；游客合并、其他端登录待验                            |
| 我的账号页面构图         | 已实现待正式验收 | TV 已登录同步／返回已验；Desktop 与完整读屏待验                            |
| 账号追更／预约／更新提醒 | 已实现待真实验收 | 真实账号变化、预约写读、已读、重启、owner 隔离                             |
| 观看统计                 | 部分验收         | Desktop／TV、重启恢复、重置、账号切换                                      |
| 设置／维护／更新         | 部分验收         | 真实播放偏好、签名升级、诊断／许可、设置页分类标签与整页滚动的真实宿主视觉 |
| TV 诊断上报              | 部分验收         | 业务失败实际上报、未捕获异常进程收敛                                       |
| 平台与发行               | 首发完成         | macOS 签名公证、N-1 升级、SBOM                                             |
| 安全                     | 根门禁通过       | 宿主锁文件不在根图；chrono unmaintained 例外                               |

平台限制项（不计入上表状态，不阻塞 MVP）：物理 Android TV 的真实遥控、硬解、4K、overscan 与观看距离；Windows／Linux 真机安装与升级。两者的事实和原因见「未验与阻塞」对应小节。

## 未验与阻塞

### 工程门禁

当前使用 NSH 0.8.1（`98b97b1`），稳定 HEAD `bf6e67c0a` 加工作树迁移。三端 check／build、格式、lint、设计漂移与发行元数据通过；`pnpm verify` 工具 247/247、Rust 434 通过／1 既有跳过，业务 harness 184/185、Desktop 268/269、TV 198 通过／1 失败／2 既有跳过，唯一业务失败均为官方 AlertDialog 默认取消焦点，故完整 verify 未通过。`pnpm security` 通过。Web 完整回归 53/53 通过（Google Chrome for Testing 158.0.8127.107）。日志在 `artifacts/nsh-0.8.1-2026-12-04/{verify-stable-final,security-rebased-final,ui-test-cft158-final}.log`；官方纯组件失败与版本来源见[兼容性记录](../openspec/changes/adopt-nsh-longbridge-design-system/compatibility.md)。0.8.0 及更早结果只覆盖对应源码。

2026-12-03 scripts 清理：入口从 48 个减为 38 个，合并 10 个纯别名；CI、发布工作流、当前规范和活跃计划已同步使用统一入口，原生专项职责未删除。工具／工作流门禁回归 50/50，`pnpm release check`、`pnpm codegen --check`、`pnpm design:codegen --check`、lint、格式及活跃 OpenSpec 严格校验通过。以下历史证据中的旧命令保留原样，当前用法见 [开发运行手册](./development.md)。日志在 `artifacts/tooling/scripts-cleanup-2026-12-03/`；本轮未重跑原生安装、完整 verify 或远端发行流程。

2026-12-02：依赖接入基线已对齐 NSH `0.8.0`（`9a8afff`）与官方图标包 0.2.3，当时全量门禁通过；这份基线不覆盖后续基础组件与页面迁移。当前源码已删除重复基础组件，从 UI 包根直接转出官方 API；三端 check／build 与定向雷达表回归已执行，组件板弹层焦点仍有开放失败，本轮 `pnpm verify` 未通过，已逐项修复本地接线回归并分端复跑。版本、命令、纯官方复现与限制见 [Longbridge 兼容性记录](../openspec/changes/adopt-nsh-longbridge-design-system/compatibility.md)。

- Rust 显式联网 probe 跳过 1 项，headless 有 warning。
- 门禁只覆盖本机工作树的根工作区，不含签名、安装、升级与真实流程。
- 历史版 `ui:test` 的 `overlay dialog and side panel dismiss through native back` 在 0.7.0 与 0.7.2 下都失败（找不到 `id:gallery-panel-close`），与当时升级无关，且不在 `pnpm verify` 范围内。当前 Web 入口的自有 SidePanel 回归已通过；这不关闭原生焦点限制。

### 验收宿主内容发现／详情

`apps/harness` 在 macOS 图形宿主及 Chromium 的部分真实搜索、详情／相关返回已有证据；演员／相关共享页面 fixture 4/4 通过。

- 演员、完整分类／分页／榜单／日历／推荐、真实切季／自动续季等逐项待验。
- 2026-11-16 正式匿名演员／相关流程因 macOS 锁屏停在首页；旧合成宿主通过不计功能已验收。

### 验收宿主真实播放

最新 Chromium 浅色三次真实播放有进度增长，暂停稳定、恢复增长，季状态同步。

- 后续详情／系列超时使整轮失败，深色与后续清空未执行；播放稳定性、真实后台等未关闭。
- 2026-12-03 当前源码的无头 Chromium 播放器宿主回归：`player-host.mjs web` 2／2（reduced motion false／true，浅深与 24 集分段／锁定集截图），`player-media-host.mjs web` 1／1（自制媒体暂停／seek／选项／完成，两个稳定 Video host，6 次历史写入）；TV `PlayerAcceptance` 32／32 × 浅／深／130%／200%。这些是当前源码的宿主回归与视觉证据，不是真实官网播放、macOS 交互全屏或真实账号流程。

### 取源协议（跨端共享 Rust core）

2026-11-24 修复 Mobile-v5 签名缺项后，真实取源恢复。核心证据：`playback_probe --live` 对「重生」「甜宠」「逆袭」「穿越」四个真实搜索入口均取得模型并准备出媒体（HEVC 1080P／720P，3.94–10.16 MB）；正式 `GET /api/v1/play/info` 返回 `ok:true`／`hevc`／`1080P`，媒体代理 Range 为 `206` + `video/mp4`，下载整文件经 `ffprobe`（HEVC 1920×1080 + AAC 91.37 秒）与 `ffmpeg -f null` 全片解码无错误。

- 修复前同一入口在「重生」上 9 路来源全部 `PLAYBACK_SOURCE_EMPTY` 并失败；`video_tab` 在修复后仍为空，实际取得模型的是 v5，因此不能把结论外推到其它来源。
- 这是取源与媒体准备证据。各宿主播放器首帧、进度、暂停恢复与后台仍分别按 harness／Desktop／TV 小节验收，不因本条视为播放已通过；硬解与物理设备限制单列。
- 本机未执行三端 UI 实看；结论限于上述命令与 HTTP 入口。
- 2026-12-03 上游官网详情改为 3 集预览且 `vid_list` 为 `v1_...` 网页 ID；当前源码在官网目录不完整时用独立匿名身份补全数字目录，只接受身份一致、集数完整、`vid_index` 连续、数字 VID 唯一的目录，再保留官网元数据。匿名目录请求使用 `api5-normal-sinfonlineb.fqnovel.com`，账号写路径仍使用原 `lq` 宿主。
- 2026-12-04 实测确认可用的目录路径是 `POST /novel/player/multi_video_detail/v1`（与 `OOIUa/hongguo-android` 一致）；上游 `b8ff3da` 使用的 `multi_video_detail/preload/v1` 在本机只返回 HTTP 200 空正文，两者请求体和匿名身份形状相同。切换到 `/v1` 后「重生」「甜宠」「逆袭」分别补全 81／97／134 集，fixture 与 catalog 回归通过。
- 同一路径的播放准备与媒体验证：「重生」第 1 集经正式 `GET /api/v1/play/info` 返回 `ok:true`、`hevc`、`720P`（可选 360P–1080P）；媒体代理 Range 为 `206` + `video/mp4`，整文件 3,724,902 字节，`ffprobe` 为 HEVC 720×1280 + AAC、109.8 秒，`ffmpeg -f null` 全片解码无错误。`playback_probe --live` 对「甜宠」「逆袭」也分别准备出 1080P／720P HEVC 媒体。
- 首次 `play/info`（API 刚启动、身份尚未就绪）曾返回 504 且 6 个来源均 `PLAYBACK_TIMEOUT`；同一请求立即重试 3.5 秒成功。这是冷启动身份时序限制，不能据此宣称稳定。
- 以上是取源与媒体准备证据，不是各宿主播放器的首帧、进度、暂停恢复或硬解验收。官网网页播放器仍被登录弹窗阻止；`fallback-play-info` 可匿名取得 360p H.264/AAC 直链，真实 Chrome 播放有进度、`ffmpeg` 全片解码无错误，但这只是公开兜底，不是 App 的正式播放链路。

### Desktop native

MVP 桌面验收平台为 macOS 真机（见 [ENGINEERING §9](./ENGINEERING.md#验收宿主矩阵)），以下 Linux 记录作为平台限制保留，不阻塞 MVP。

正式入口真实搜索／详情成功；最新同账号同剧实际播放 8→87 秒、暂停后恢复至 160 秒，SQLite 进度和同步 ACK 已观察。

- 旧 409 仍未解释，首帧截图／远端原始进度回读未验。
- 随后重开遇到热更新后进程存活但零窗口，未能观察续播入口。
- 完整管理、后台、全屏、稳定性继续待验；这些需在 macOS 真机上补齐才算 MVP 通过。
- **NSH 0.7.0 的 Linux `lifecycle()` 恒报 `background` 使数据页停在骨架屏（Linux 平台限制，不阻塞 MVP）**：上游已修并合入 `main`（[#3239](https://github.com/longbridge/nsh/issues/3239)／PR [#3252](https://github.com/longbridge/nsh/pull/3252)），并随当前 `.nsh-version` 0.8.1 发布——0.7.1／0.7.2 的发布树里 `lifecycle()` 仍只读宿主隐藏窗口、与 0.7.0 逐字节相同，0.8.1 起已含修复，**待 Linux 真机复验**。macOS 按整个应用计算不受影响，Windows 有同类缺陷（[#3287](https://github.com/longbridge/nsh/issues/3287)／[#3300](https://github.com/longbridge/nsh/pull/3300)）。定位过程与逐条核对见[平台限制排查归档](./history/2026-11-27/linux-platform-limits.md)。
- **Linux 隐藏标题栏时 GTK 窗口按钮在浅色下不可见（Linux 平台限制，已报上游 [#3381](https://github.com/longbridge/nsh/issues/3381)）**：浅色字形纯白 `#ffffff` 落在 `#f9f9f9` 栏面，对比度 1.05:1；深色 9.1:1 且有实心圆底。上游修复 PR [#3399](https://github.com/longbridge/nsh/pull/3399) 已合入 `main` 并自动关闭该 issue，但**同样不在 0.7.2**：issue 关闭不等于已发布。像素测量与最小复现见[平台限制排查归档](./history/2026-11-27/linux-platform-limits.md)。
- **Linux 的 GTK 窗口按钮尺寸与间距不可由应用调整（官方结论，[#4927](https://github.com/longbridge/nsh/issues/4927)，已关闭 Done）**：`titleBar.height` 只把按钮重新居中、不改变其大小，控件不带 size request，唯一的水平内距是硬编码常量；`controlsOffset` 在 Linux 无效，caption 按钮仅 Windows。官方明确不再提供度量 API。因此 Linux 改为无边框窗口（运行时 `frame: "none"`）并由应用自绘最小化／最大化／关闭按钮（各标 `desktop={{ windowControl }}`）与八条缩放边（`desktop={{ windowResize }}`），macOS／Windows 仍保留原生控件。实现与真机复验状态见活跃 OpenSpec `desktop-window-chrome`；自绘按钮在浅深两色的真机复验待完成。
  补充：`frame: "none"` 单独并不移除 GTK 控件。`nsh-platform-linux` 的 `chrome::apply_title_bar` 只要 `titleBar.style === "hidden"` 就无条件往 `GtkOverlay` 加一对 `gtk::WindowControls`，**不读 `frame`**，只有非 hidden 分支才 `remove_overlay`。所以只设 `frame: "none"` 会让 GTK 覆盖控件与自绘按钮重叠（已在真实窗口观察到，即本轮报障）。修复为运行时同时把 `titleBar.style` 报成 `default`（NSH 走 `show_header` 分支移除覆盖层），`frame: "none"` 仍保证窗口无装饰、无系统标题栏；真机复验待完成。
- **2026-12-04 Linux 客户端真实播放已跑通，但依赖临时绕过上述 `lifecycle()` 缺陷**：在 NSH 0.7.2 Linux 宿主上，先用临时放开 `seasons.ts`／`season-detail.ts`／`Detail.tsx`／`Player.tsx` 的 `lifecycle()` 守卫，再以真实 `nsh test --target linux --foreground` 驱动产品入口。真实搜索「重生」→ 详情补全 81 集 → 第 1 集播放：画面出画，进度 `0→3s`，暂停后 `3→3s` 稳定，恢复后到 `5s`。截图与日志在 `artifacts/linux-playback/2026-12-04/`；临时守卫改动已还原。**不能据此说 Linux 正式客户端开箱可播**：该轮未绕过时详情／选集不加载，原因即上述 NSH 0.7.2 的 `lifecycle()` 平台缺陷；该缺陷已随当前 `.nsh-version` 0.8.1 修复，开箱详情／选集与播放仍**待 Linux 真机复验**。
- 该轮播放器显示的媒体为真实上游 HEVC 源；`play/info` 冷启动首次曾 504、重试成功的问题见下方取源协议记录。首帧画面、暂停／恢复已观察，但没有做长时间播放、切集、后台或硬解验收。

### TV native

TV 的 MVP 验收宿主为 Android TV AVD 模拟器，API／ABI 需记录、但不作为通过条件；物理电视相关项记为平台限制。

C3.1 的固定 API34 模拟器三组真实观看／切集／后台／重启续播有证据，包含有限重试恢复。

- 仅对应当时 APK 和所列操作；当前包完整新功能／E1 主链、纯遥控全流程／长播未验。
- 物理电视上的真实遥控、硬解、4K、overscan 与观看距离未验，按平台限制记录，不阻塞 MVP。

### TV v4 组件化重设计

2026-12-06 精选与顶部导航。三端 check／build、lint、设计生成校验、TV 资源测试 8/8、Web 预览定向 1/1 通过。Web 使用合成数据，在 1057×878 实测浅深色键盘高亮、首张海报和靠右操作的轮廓。Android TV API34 arm64、1920×1080、2 GiB／2 核，以正式 APK 和真实目录／本机观看记录观察浅深色导航、推荐操作、继续观看和退出弹层，首页详情与续看详情的返回来源通过 10/10，130% 字号顶部几何通过 3/3。截图见 `artifacts/ui/tv-home-focus-2026-12-06/`。本批未复验物理电视、读屏、200% 字号或实际播放。

精选复修覆盖右侧独立详情按钮、顶部纯图标方形焦点和封面独立焦点框。Web 使用合成数据实测浅深色。API34 arm64 正式 APK 使用真实目录与本机观看记录核对浅色画面，默认字号顶部几何 3/3，右键进入同卡详情和返回精确来源等实际流程 11/11。截图见 `artifacts/ui/tv-home-refined-2026-12-06/`。本次复修未覆盖物理电视与读屏。

2026-12-07 精选滚动区域贴到界面左右和底边，内容保持安全区。1057×878 应用内预览实测在内容右侧空白处滚动，导航保持固定；960×540 Chromium 浅深色整页套件 2/2，新增滚动边界和导航几何检查。NSH headless 几何和主题 3/3。API34 arm64 正式本地 debug APK 设置回归 96/96，覆盖遥控和无障碍点击后返回首页、恢复顶部焦点，测试的首页滚动位置为零。截图见 `artifacts/ui/tv-home-scroll-2026-12-07/`。

2026-12-07 TV 续看横卡。1057×878 应用内预览检查浅深色与两个键盘焦点，Chromium 整页 2/2、来源恢复 4/4，Web 使用合成数据。API34 arm64 本地 debug APK 使用真实目录与本机观看记录核对长剧名和排内对齐，遥控进入同卡详情及返回来源 11/11。截图见 `artifacts/ui/tv-continue-card-2026-12-07/`。物理电视、读屏与真实续播首帧待复验。

续看横卡高亮复修在浅深色 Web 预览检查正文和箭头悬停时整卡填色、续播整卡焦点和详情独立焦点。API34 arm64 本地 debug APK 的真实记录来源回归 11/11，整卡与箭头焦点截图同上。

2026-12-07 精选横排海报铺满封面框。1057×878 Web 预览使用合成目录检查浅深色、封面焦点和详情返回。API34 arm64 本地 debug APK 使用真实目录复验首排填充及遥控聚焦，截图见 `artifacts/ui/tv-home-poster-fill-2026-12-07/native-home-posters.png`。

共享海报铺满规则已覆盖各页面及播放器加载海报。TV 与桌面 Chromium 浅深色整页套件各 2/2，使用合成数据。在 TV 预览核对精选、榜单、找剧、续看和详情的图片填充。API34 arm64 本地 debug APK 使用真实目录核对榜单首排，截图见 `artifacts/ui/shared-poster-fill-2026-12-07/`。

2026-12-07 TV 顶部频道使用填色焦点。Web 浅深色核对焦点填色、当前频道底色及确认切换。API34 arm64 本地 debug APK 使用真实目录验证右键移动焦点和确认后切到找剧，截图见 `artifacts/ui/tv-nav-fill-2026-12-07/`。顶部布局自动化未返回结果，本次使用模拟器实测。

2026-12-07 TV 顶部频道改用中号，续看剧名单行省略，紧凑海报焦点框贴边。Web 浅深色检查海报焦点及导航尺寸，TV 布局断言 2/2、Android 主题资源断言 8/8。API34 arm64 本地 debug APK 使用真实目录和本机记录核对长剧名及遥控聚焦，截图见 `artifacts/ui/tv-density-2026-12-07/native-poster-focus.png`。

2026-12-07 桌面滚动续载与 TV 方向键预取。Web 预览实测两端分页重试按钮的右箭头位于文字右侧。桌面找剧的 Web 和 macOS 图形宿主均通过两档窗口、浅深主题 4/4，其中 macOS 1180 浅色首次超时，定向复跑通过。TV Web 浅深整页 2/2、搜索续页 1/1。API34 arm64 模拟器通过找剧 25/25 和红果榜分页 13/13，覆盖失败原位重试、空游标页、追加后进入新海报、终点保留焦点。三端 check／build 与 TV 本地打包、安装通过。分页回归使用合成 HTTP，证据见 `artifacts/category-ui/` 和 `artifacts/rankings-ui/android-real-adapter/2026-12-07T05-29-59-628Z/`。正式服务分页与物理遥控待验。

2026-12-06 找剧与上新页。Web 在 1057×878 用合成数据实测精选与内容区往返、找剧顶部→筛选→海报及确认进入详情，预览定向 1/1 通过。Android TV 使用同一 API34 arm64 AVD，分类遥控回归浅色、深色、130%、200% 共 100/100，日历原生适配器浅色、深色、130% 共 112/112。两套回归使用合成 HTTP，覆盖分页失败恢复及详情／安排返回，截图见 `artifacts/category-ui/tv/` 与 `artifacts/calendar-ui/android-real-adapter/`。正式 APK 已安装并观察真实目录首屏与海报焦点，截图见 `artifacts/ui/tv-discover-2026-12-06/`。物理遥控、读屏和真实预约写入待验。

2026-12-06 TV 后续页面收尾。浅深浏览器整页套件覆盖搜索、日历、详情、设置、播放器与选集，加入游客直接打开登录及取消返回、搜索清空、设置恢复默认、观看统计、记录清空和播放设置。截图见 `artifacts/ui/tv-final-2026-12-06/`。API34 arm64 的遥控定向使用合成 HTTP／媒体，搜索联想 25/25、日历 112/112、演员与相关作品 54/54、130% 字号的详情与选季 33/33、播放器 32/32。正式本地 debug APK 的设置套件在浅色、深色、130% 字号下各跑遥控和无障碍操作两组，共 96/96。真实登录、在线升级、物理遥控及 TalkBack 播报仍待用对应设备及服务验收。

已完成并保留证据的范围：三端工程门禁（Rust 420、Web 178、Desktop 259、TV 189／191）、token 几何由 `layout-contract` 在真实应用上断言、Android 20 个页面／子视图与八组同源组件的浅深及大字矩阵、播放器与浏览的原生焦点回归、200% 追加交互、原生组件六组 139 项、正式设置与信息页 140 项（当时含随后排除的两个附属页）、Gboard 中文候选、TalkBack 外框让出。

2026-11-27 起支持与打赏、应用推荐由用户排除，设置的第二个信息页不再存在，视觉扫描从 20 屏减为 18 屏；按当前源码的 TV 视觉矩阵已于 2026-12-02 在 x86_64 模拟器重跑通过，旧截图不作为新源码的证据。

开放：上游真实 `/play/info` 在正式入口曾播放失败，未取得首帧；账号写读仅覆盖局部；完整 TalkBack 播报与遍历、其他 IME、逐帧动效未验；4K 输出与物理设备按平台限制记录。

2026-12-02 在同一 x86_64 API36 AVD、NSH 0.7.2 上复核 2026-11-30 的失败：

- **播放设置面板焦点已修**：面板内容增加 `focus-entry-playback-settings`，清晰度当前值带 `focus-entry-quality-*` 标记；Sheet 打开后遥控落在真实控件上，倍速与清晰度两行均可进入、选择后焦点留在所选 chip，面板不关闭。`test:tv-player` 由 26 项扩为 32 项，浅色、深色、130%、200% 各 32／32 通过（含真实倍速／清晰度选择；200% 下接受该行可达的 1.5×／2×，1.5× 由其他 profile 覆盖）。浏览套件浅色、深色、130%、200% 各 76／76；130% 下清空后的空态可能被键盘遮挡，断言改为已挂载且关键词消失。
- **深色媒体「下一集」失败的根因更正**：不是 Escape 焦点本身，而是测试在选集 Sheet 的 300ms 关闭动画内立即发媒体键，按键落在正在关闭的原生 Dialog；测试改为等待关闭后再发键，深色同样 32／32 通过。后续详情断言不再跑错屏幕。
- **搜索结果分页按钮焦点已修**：`LoadMore` 在 pending 时不再把按钮设为不可聚焦，重复按压由内部守卫拒绝；重试落地后遥控仍留在「加载更多」/「重试加载更多」动作上，不再掉到键盘列。浏览套件中假设首条结果与页尾动作同时可见的断言改为先把首条结果滚回视口。`test:tv-browsing` 浅色与深色各 76／76 通过。
- **联想与分类套件**：`test:tv-browsing suggestions` 浅色 25／25；`test:tv-browsing category` 浅色与深色各 25／25。分类断言已按行内 chips（不是弹层）和二维虚拟网格调整：返回筛选先回浏览根、未入视口的选项用稳定 ID 断言、后段卡片用 `focusIn` 定位，未放宽产品选择与分页语义。
- **原生组件套件**：`test:tv-components` 六个 profile 全部通过：浅色／深色 × 100%／130%／200%，最后一组关闭系统动画并读回 reduced motion；五组各 23／23，reduced 组 24／24。覆盖弹层初始／返回焦点、pending／恢复、长中文 InputConnection、遥控字母／数字、设置错误旁恢复与来源焦点。仍不覆盖人工 IME 候选、TalkBack 与真实业务。
- **Calendar 真实适配层套件通过**：`calendar-tv-remote.mjs run` 在 API36 x86_64 AVD 通过 6 个 profile（24／16／20／16／20／16 项）。修正了隔离宿主与当前产品的偏差：复用 `apps/tv/nsh.lock` 和图标依赖、补 `app_name`／Sentry DSN／`tv_cinema_focus`、日历入口改为「找剧 → 上新日历」、游客库 owner 与账号 fixture 对齐；130% 下详情首屏外的选集改用已挂载节点断言。仍为合成 GET fixture，不代理真实日历或预约验收。
- **系列／季真实适配层套件通过**：`seasons-tv-remote.mjs run` 在 API36 x86_64 AVD 的浅色／深色／130%／200% 四档均为 details 33、mismatch 25、player-browse 53／53／53／51 项。修正隔离宿主复用 `apps/tv/nsh.lock`（否则 nsh-icon 重解析到 nsh-core 0.8）、Sentry 依赖正则兼容 `sentry-android-core`；播放器「选集」面板的紧凑季 chips 增加 `player-season-*` 稳定 ID，验收改由真实遥控遍历，并用已保存的 `video_id` 而非状态文案证明浏览另一季不改变实际播放身份；大字下换行 chips 与详情选季用几何方向键。仍为合成 GET fixture，不宣称真实账号切季或真实媒体通过。
- **TV 页面视觉矩阵通过**：`visual:tv --android` 在 API36 x86_64 AVD 完成浅色／深色 18 屏与组件板，共 56 张截图；`calendar-more` 曾因 footer 上下 padding 被车道裁掉 0.5 点，去掉 footer 外层 padding 后 `clipped=false`，整套通过。视觉入口复用 `apps/tv/nsh.lock`，把图标组件锁定到 0.2.2，避免重新解析到依赖 nsh-core 0.8 的 0.2.3。截图只证明当前源码在模拟器上的绘制，不替代功能、读屏、IME 或真实数据验收。
- **独立 T0 安装包**：`test:tv-emulator` 通过；NSH bridge headless 1／1，浅色／深色各 13／13。覆盖 bridge/disposal、内置媒体准备、播放／暂停、暂停时钟静止、seek、来源切换、surface 重建、Home／恢复、activity 重建与回 TV Home；APK SHA256 `3180b20ade13e3ae308d0d45e614b06b8dad41e8954ec1c649dea3ddffa47164`。T0 内置视频与合成媒体不代替真实内容播放。
- **设置／更新弹窗**：`test:tv-updates` 浅色、深色、130% 各 9／9 通过。更新入口按当前 TV 导航从「我的 → 登录账号／账号与同步 → 应用更新」进入；更新弹窗的主操作增加 `focus-entry-update-primary`，打开后焦点落在「检查更新／再次检查」而不是标题栏关闭按钮。
- **原生启动重试已通过**：`test:tv-native-retry` 的 synthetic failed-open 场景在浅色、深色、130% 三组均确认「观看记录暂时无法读取，请重试」可见、重试获得焦点，DPAD 确认后进入共享 App 的「去找剧」。此前失败是 stub session 的 `/api/v1/library` 响应缺 `favorites`，库快照校验把首页推到错误态；补齐空收藏后通过。该套件仍只证明合成 core session 的启动/重试通道，不代真实账号或业务数据。
- **原生业务主链被上游详情挑战页阻塞**：`test:tv-native-business` 的 native watch 阶段已通过真实搜索与结果焦点，但真实详情页只读到搜索摘要（标题、50 集、开始观看按钮），详情元数据请求失败并显示「详情加载失败：内容数据暂时无法读取」；`series_detail_probe --anonymous-live` 对当前 4 个真实 series 均返回 `InvalidData`。直接请求 `/detail?series_id=…` 得到的是约 186 KB 的 JS 挑战页，不含 `loaderData`／`seriesDetail` 数据，因此不是 DTO 字段校验或模拟器问题；native watch 停在 6 项，不能宣称原生观看主链通过。核心现已把带 `data-sdk-glue-default` 的挑战页归类为 `VerificationRequired`，界面显示「内容来源需要验证」，不再误报 `InvalidData`；没有执行或绕过挑战。下一步处理上游匿名详情的挑战/风控路径，或改用具备正常详情响应的授权来源。

以上三项修复已在 x86_64 API36 AVD 通过；按 2026-12-02 口径，TV 模拟器验收不限制 ABI，固定 API34 arm64 AVD 可作为补充复核，不再是前提。

逐项设备读数、运行计数、失败原始证据与排查过程见[验收详情归档](./history/2026-11-27/tv-v4-acceptance-detail.md)。

### 游客历史 E1

管理实现与写屏障已接；共享 History 管理回归 headless 25／25 通过（唯一跳过项是 TV 目标的 `detail return restores…`，原因与替代覆盖见[功能台账](./feature-ledger.md)）；冻结源码 `pnpm verify` 通过；验收宿主有真实记录、取消／单删／所选删／清空、部分跨重启证据；真实键盘管理有局部证据。

- 管理切片当前 12／13；后续运行的播放错误和详情超时保留。
- 完整真实焦点／长列表／后台、Desktop native／当前 TV 包未整体验收。

### 桌面发现页与公共外框

2026-12-07 PR #50 合并前复验。雷达表格字号与行高规范 5/5，桌面与 TV 的账号合并确认框在 headless 各通过 1/1，覆盖默认取消、Escape、确认与回到片库。桌面 1440 × 1000 Chromium 浅深色扫描使用页面返回按钮从设置切回发现，再打开播放器，两组通过。账号和片库均用合成数据。

2026-12-07 公共外框对齐与侧栏间距。标题栏从 64 收到 48（一行控件：32 搜索 + 上下各 8），`titleBar.controlsOffset` 置为距左 16、距上 17：原生 14 高红绿灯在 48 内居中，可见圆点距上 18，左缘与侧栏 `space('md')` 同轴。macOS 原生标题栏检查浅深 × 1180／1440 四组通过，`titleBar()` 实测 `height:48,left:84,insetLeft:96,insetRight:12`，内容左缘等于官方避让内距。侧栏行内左右收到 `space('sm')`（图标 29.5、文字 52.5），行背景仍是 16–160；底边留 `space('xs')`，账号入口固定 28 头像且按钮与头像同尺寸，悬停不再出现 48 圆底。headless 公共外框（标题栏搜索高度、品牌唯一性、布局契约）3 组通过，契约断言账号 28、左右外缘与底部 8 内距。截图在 `artifacts/ui/chrome-alignment/`（含 hover 与浅深）。限制：本机 macOS 图形宿主未做 VoiceOver、系统大字号；箭头键盘与真实账号头像未在 28 尺寸下复验；Web 宿主本轮只跑 headless 契约，未跑 Chromium 截图扫描。

2026-12-07 桌面片库密度。合成数据 Web 预览在 900、1057、1440 宽度实测发现分别为四、五、七列，1057 宽度下发现与找剧均为五列，封面约 147 × 199、列距 16。浅深色检查了边缘与键盘焦点，详情返回后恢复原卡片。macOS 宿主验证找剧的五列占位与成品几何一致。TV 的 960 × 540 预览验证找剧默认六列。三端 check／build、设计生成校验通过。桌面 Web 整页扫描在 1180 宽度两组通过，1440 宽度两组完成发现、找剧和搜索后在设置返回超时。1440 宽度的找剧定向回归浅深色 2/2 通过，覆盖筛选、续页失败重试和焦点恢复。此轮使用合成目录。

2026-12-04：发现页、公共标题栏／侧栏／内容容器完成视觉调整，待用户确认后再继续下一页。三端 check／build、设计生成校验、工具定向 7/7、首页来源与标题栏回归 9/9、两端 Web UI 53/53 通过；最终桌面源码另复验 27/27。macOS 正式入口使用包内 Rust、真实目录及已有记录，已观察浅深主题、原生排序菜单与详情返回焦点。评审后去掉侧栏分割线，改用圆角区分内容区，并复验底部账号和设置的直接入口及方形快捷按钮。浏览器空态／分页失败／重试是合成边界证据。截图、实际窗口尺寸、检查分组与限制见[本轮记录](./history/2026-12-04/desktop-discovery-polish.md)。本轮未验证真实播放、读屏、系统大字号或 TV 原生，不覆盖其他开放问题。

2026-12-05。macOS 验收宿主补齐正式入口的自定义标题栏配置。修复前系统标题栏比内容顶部多占 32 points，修复后在 1180 和 1440 points 宽度实测额外高度为 0，原生红绿灯与搜索框同排。三端 check／build 通过。找剧整链路复跑通过 2/4，另两项在前台聚焦阶段超时。标题栏定向检查通过，截图位于 `artifacts/ui/titlebar-2026-12-05/`。

### 桌面找剧与搜索

2026-12-07 桌面错误 Toast。合成目录在 1057 × 878 Web 预览实测发现续页失败、Toast 自动消失与原位重试，重试后由 18 部追加到 28 部。找剧 Web 浅深色定向 2/2，通过筛选、提示消失后重试与来源焦点恢复。macOS 1180 浅色定向 1/1，验证原生 Toast 和重试，自动消失在 Web 验证。TV Web 预览核对分页错误与重试同在页尾。三端 check／build、lint 与设计生成校验通过。截图见 `artifacts/ui/desktop-error-toast-2026-12-07/`。

2026-12-05。三端 check／build、设计生成校验、桌面 Web UI 27/27 与桌面 headless 分类／搜索各 7/7 通过。找剧占位的首行列数、位置和宽度与成品通过实测断言。macOS 图形宿主用合成数据跑通分类和搜索联想各 4/4，覆盖两档窗口、浅深主题、减少动态、分页重试与来源焦点。浏览器另检查筛选空态、分页提示与按钮同排及清空记录确认。截图位于 `artifacts/ui/web/desktop/`、`artifacts/category-ui/macos/` 和 `artifacts/typed-search-ui/macos/`。

真实数据 Web 预览已加载目录并切换至漫剧，生成的预览网络配置只允许环回地址，界面出现 CDN 封面回退。顶部放大镜与回车承担不同动作，输入关键词后点击放大镜只将焦点交还输入框，这项交互待确认。正式 macOS 真实数据流程、VoiceOver、系统大字号和 TV 原生未在本轮复验。

### 桌面上新日历

2026-12-05。三端 check／build 与设计生成校验通过。macOS 图形宿主在 1180×780 与 1440×1000、浅深两色共 4/4 场景通过，直接断言上新安排有可见的正文区域且预约按钮未被裁切。桌面 headless 的日历、返回和预约用例 13/13，日期控件 4/4，长公告／空日期 2/2 通过。浏览器以合成数据复验新剧筛选、分页失败与重试以及 Escape 恢复预告卡片焦点。截图位于 `artifacts/calendar-ui/macos/desktop/`。

macOS 正式开发入口用包内 Rust 加载真实排期。已上线卡片进入详情后返回，Enter 重开同一部剧。切到 12 月 6 日后打开安排、展开长公告、滚动、收起并用 Enter 重开原卡片。1180 点宽窗口首次进入时，日期栏在布局完成后自动居中显示当前选中的「今天」，整个日期项位于可见区内。真实截图位于 `artifacts/ui/calendar-polish-live-2026-12-05/`，首屏日期定位见 `calendar-date-reveal.png`。真实账号预约写入、系统大字号、读屏和 TV 原生待复验。

日期栏补验中，macOS 正式入口 1180×780 的真实排期 15 项均完整可见。28 日长排期用例在 macOS 与浏览器浅深主题各 2/2，验证切到「新剧」再切回仍可见选中日期。桌面日历宿主回归 10/10、日历业务回归 13/13、日期控件 4/4 通过。当前真实日期栏截图见 `artifacts/ui/detail-calendar-polish-2026-12-05/calendar-native.png`。

### 桌面观看记录

2026-12-05。三端 check／build、lint 与设计生成校验通过。桌面 headless 记录与收藏管理 25/25、统计来源焦点 1/1、日历回归 13/13，共 39/39。macOS 图形宿主两档窗口的合成数据用例共 2/2，覆盖有数据的统计、批量勾选、确认弹窗与 Escape 取消、收藏。确认弹窗仍有 Longbridge 既有诊断警告，取消和来源焦点回归通过。浏览器另核对深色管理与浅色收藏空态。

macOS 正式开发入口用包内 Rust 只读核对真实观看记录、进度和统计空周期，统计可收起。真实账号的删除和统计重置待验。截图位于 `artifacts/ui/history-polish-2026-12-05/`。

### 桌面追更

2026-12-05。三端 check／build、lint 与设计生成校验通过。追更定向回归桌面 13/13、TV 15/15，覆盖详情返回、确认取消后焦点落点、刷新恢复和未确认写入。macOS 图形宿主用合成数据在 920×720 浅色、1440×973 深色复验 2/2，覆盖加载、长剧名、摘要缺失、刷新失败与恢复、取消后空态。正式 macOS 开发入口读取真实账号，当前追更列表为空。真实账号追更写入、系统大字号、读屏和 TV 原生待验。截图见 `artifacts/ui/following-polish-2026-12-05/`。

Chrome for Testing 的桌面预览键盘补验 2/2。取消第一条后，Enter 操作下一条，清空后再次按 Enter 激活「去找剧」。补验时 macOS 会话锁屏，原生窗口无法进入活跃状态，原生键盘补验待完成。

### 桌面更新提醒

2026-12-05。三端 check／build、lint 与设计生成校验通过。桌面和 TV 通知状态回归各 6/6。macOS 图形宿主在 920×720 浅色与 1440×920 深色通过合成场景 2/2，覆盖未读数、单条和批量标为已读、缺摘要、长剧名、保留旧列表的刷新失败和恢复后空态。正式 macOS 开发入口读取真实账号，当前提醒列表为空。真实账号已读写入、原生键盘、系统大字号、读屏和 TV 原生待验。截图见 `artifacts/ui/notifications-polish-2026-12-05/`。

Chrome for Testing 键盘补验 2/2。详情返回触发刷新，刷新期间单条「标为已读」仍显示为可按，按下无写入。刷新完成后，未读详情返回再按 Enter 也未执行已读操作，焦点的具体落点待确认。直接完成单条已读后按 Enter 可打开同一条提醒的详情。macOS 补验遇到锁屏，未取得原生键盘结果。

### 桌面我的账号

2026-12-05。三端 check／build、lint、定向格式与设计生成校验通过。macOS 图形宿主用合成数据在 920×720 浅色、1440×920 深色通过 2/2，覆盖游客页、扫码状态、手机号字段可见、短信二次验证、已登录同步入口、合并确认及 Escape 取消。桌面账号定向回归 10/11、TV 11/12，两端唯一失败均为 Longbridge 已知的合并确认默认取消焦点。正式 macOS 开发入口只读核对已登录身份、同步状态、预约入口和返回。真实扫码、短信登录、退出、同步或合并写入以及系统大字号和读屏未在本轮复验。截图见 `artifacts/ui/account-polish-2026-12-05/`，均使用合成账号。

窄宽补验使用 720×650 浅色和 1180×780 深色。两个分区在窄窗口换行，宽窗口并列，地区菜单可打开、选择中国香港并更新表单。Chrome for Testing 两档均通过 Escape 关闭后按 Enter 重开菜单和登录弹窗。macOS 补验时处于锁屏状态，进程内绘制和指针选择可观察，两处键盘焦点恢复待解锁后复验。地区菜单截图见同目录 `country-web-{light,dark}.png`。

### 桌面预约

2026-12-05。三端 check／build、lint、定向格式和设计生成校验通过。桌面与 TV 的预约回归各 15/15，覆盖分组、身份缺失、精确取消、详情来源恢复及迟到写入。macOS 图形宿主在 920×720 浅色和 1440×920 深色完成合成场景 2/2，覆盖长标题、状态切换、详情返回、刷新失败后禁用取消、恢复后取消及空态入口跳转。正式 macOS 开发入口读取真实账号，待上线和已上线列表均为空。真实账号写入、系统大字号、读屏和 TV 原生未在本轮复验。截图见 `artifacts/ui/reservations-polish-2026-12-05/`。

键盘补验在 Chrome for Testing 的两档窗口均通过。从状态组用方向键和 Enter 切到已上线，详情返回后用 Enter 重开同一剧目，确认取消后用 Tab 到达空态入口并打开上新日历。写入记录仅含原预约的单次取消。macOS 已观察状态切换和详情返回后重开，确认取消后的原生空态键盘路径待解锁复验。

### 桌面设置

2026-12-05。三端 check／build、lint、定向格式和设计生成校验通过。桌面设置 9/9、TV 设置 8/8 和更新相关定向回归 9/9。macOS 图形宿主在 880×700 浅色和 1440×920 深色通过合成场景 2/2，覆盖主题菜单、倍速选择、应用更新说明、下载进度、待安装状态、恢复默认确认与 Escape 取消、关于和许可。正式 macOS 开发入口已只读核对主题、播放偏好、更新区和返回。真实下载与安装、系统大字号和读屏未在本轮复验。截图见 `artifacts/ui/settings-polish-2026-12-05/`。

macOS 键盘补验在 600×680 浅色和 1180×780 深色通过。600 点宽窗口的主题控件折到标签下方，关闭恢复默认确认后按 Enter 可再次打开。600 点宽 headless 注入保存失败后，原行的「重试保存」未裁切，重试提交同一个偏好值并清除错误。

### 桌面剧集详情

2026-12-05。三端 check／build、lint 和设计生成校验通过。macOS 正式入口用包内 Rust 打开真实排期中的《极品皇太子第2季》，检查详情、集数区间菜单及返回日历后按 Enter 重开同一部剧。截图见 `artifacts/ui/detail-calendar-polish-2026-12-05/`。真实播放、账号写入、系统大字号、读屏和 TV 原生未在本轮复验。

演员作品、相关剧、切季和返回用例在浏览器 4/4 通过。macOS 两档浅深均取得通过结果，其中 1180 点宽复验 2/2 覆盖 780 点返回后拉宽、按 Enter 重开同一部相关剧。合成请求记录只含读取。Web 的待上线、不可用和详情读取失败重试 4/4，桌面详情定向 20/20、选季 3/3、预约 7/7。另一次账号导入回归仍未默认聚焦「取消」。宿主证据见 `artifacts/detail-extras-ui/` 和 `artifacts/seasons-ui/`。

600×780 的 macOS 正式入口补验 1/1。真实长简介展开后完整显示，收起后恢复原高度。收起状态下播放、收藏、追更均处于信息区内且无裁切，追更自动换行。截图为同目录的 `detail-narrow-collapsed.png` 和 `detail-narrow-expanded.png`。本项验证使用点击和辅助功能名称断言。

### 桌面演员作品

2026-12-05。三端检查和构建、定向 lint 与设计生成校验通过。macOS 图形宿主在 1180×780 与 1440×1000 的浅深组合通过详情、演员作品末项和键盘返回 4/4。另以合成 HTTP 响应确认加载占位、失败重试、空作品与头像占位。截图见 `artifacts/detail-extras-ui/macos/2026-12-05T13-06-49-582Z/` 和 `artifacts/ui/actor-works-2026-12-05/`。

真实数据 Web 预览从《七年不过一盏灯》进入苏语桐的作品列表，打开《心动的起点》后返回。预览的网络配置拦截外部图片域名，头像和海报显示占位。真实头像和封面仍待 macOS 正式入口复验。

macOS 图形宿主以合成简介验证三行折叠、Enter 展开、空格收起、焦点保留和辅助功能展开状态。短简介完整显示。展开前后截图见 `artifacts/ui/actor-works-2026-12-05/bio-{collapsed,expanded}.png`。

### 桌面播放器

2026-12-05。三端 check／build、lint 和设计生成校验通过。macOS 和 Web 的播放器布局及错误恢复各 2/2，通过 1440 点宽窗口和关闭「安静观看」的 600 点宽窗口验证。原生全屏可打开选集侧板、识别当前集、按 Escape 关闭侧板并返回窗口。合成媒体回归在 macOS 和 Web 验证了暂停、定位、倍速、音量、切集、播完与重播。清晰度菜单验证了展开与关闭。

macOS 正式入口用包内 Rust 搜索并播放真实剧集《重生1978：这个女知青我不要了》。实际画面出画，进度到 00:01 / 01:37，暂停后保持稳定。打开并关闭倍速菜单后返回详情。系统浅色下的播控条、选集栏与菜单已复验。另一次从上新日历进入《极品皇太子第2季》后，取源返回 `UNSUPPORTED_CONTENT_TYPE`，界面显示播放失败。真实片源的全屏连续播放、清晰度切换、读屏与 TV 原生未在本轮复验。截图见 `artifacts/ui/player-polish-2026-12-05/`。

真实片源全屏补验已进入系统全屏，进度停在 00:01 / 01:14，12 秒内未继续。重新运行时 macOS 测试窗口未取得键盘焦点，首轮全屏停播的原因仍待定位。Chrome for Testing 的合成媒体复验通过，从「自动」选中 480P，确认播放请求携带该档位、画面恢复并继续计时，也验证了后续切集、播完和重播。真实清晰度切换仍待复验。日志见 `.local/player-fullscreen-readback.log`、`.local/player-fullscreen-readback-primary.log` 和 `.local/player-quality-readback.log`。

同日布局重排。Chrome for Testing 的最终源码在 1440 与 600 点宽窗口通过 2/2，验证标题在画面上方，宽窗选集首段全可见，窄窗选集排到画面下方。合成媒体通过暂停、480P 切换、定位、切集和重播回归。macOS 已观察新版布局和全屏选集，正式入口真实短剧出画、暂停、菜单与返回通过，随后调整了画面高度和控件分组。最终源码的 macOS 重跑在窗口未获得键盘焦点时停止。TV 播放器定向用例与三端 check／build、lint、设计生成校验通过。最终浏览器截图见 `artifacts/ui/player-reflow-2026-12-05/`。

2026-12-08。窗口模式播放改为沿用公共外壳：普通播放显示标题栏与侧栏并使用应用背景，影院黑色只留在媒体画面及其补边；安静观看仍由用户选择（默认关闭，已保存的开启值继续生效），开启后才收起外壳，且没有系统窗口控件的宿主不再为它预留那条空标题栏行。桌面 Web 宿主播放器 3/3（合成 503 媒体）通过：默认、显式关闭（减少动态）、显式开启三态分别断言侧栏与画面起点（0／48 点），设置持久化回归 1/1 确认开启值会被读回。页面扫描 4 组按普通窗口外壳断言。desktop check／build、lint 与桌面 Web UI 套件（22／8／121／15／16／82，0 失败）通过；本轮未跑 TV 目标（上一轮 check 因 `nsh-core` 0.7.2／0.8.1 依赖冲突阻塞）。真实媒体播放、macOS 原生全屏与 TV 真机布局未复验；截图见 `artifacts/playback/player-web/`。

### 基础组件／还原

**NSH 0.8.1 当前证据（2026-12-04）**：基础组件直接使用锁定 Longbridge，重复基础组件和薄包装已删除；保留现有大布局与登录空态。下方 0.8.0／更早轮次为历史范围，不覆盖本段结果。

- Web：桌面业务 22、TV 业务 24、桌面四档页面、TV 浅深扫描和两端预览共 **53/53**；浏览器为官方 Chrome for Testing 158.0.8127.107。系统 Chrome 158 启动 SIGBUS 与旧 Chromium 148 失败单独保留；本次同主版本浏览器无这两类失败。截图／来源清单在 `artifacts/ui/web/{desktop,tv}/`，完整日志 `artifacts/nsh-0.8.1-2026-12-04/ui-test-cft158-final.log`。
- TV 正式入口：最终 APK SHA-256 `5484cd330f06670a699b601ec1a39adee0ff5b058fb8bbd0482ec496f3e4fb64`，API34 arm64、1536 MiB／2 cores、常驻可操作 AVD；包内 Rust／真实上游／真实媒体，无 adb reverse。浅色、深色、130% 字号的搜索→详情→播放／暂停／seek／媒体键切集→分层返回→重启续播，加真实已登录账号／收藏往返／同步共 **180/180**；6 次媒体落盘与 2 次同步后账号 SQLite 检查通过。账号入口返回焦点已修复，收藏测试恢复原状态，未退出或清库。播放 pending／错误重试等边界另由当前 0.8.1 的三端业务回归覆盖（如 `late episode selects its segment; missing episode offers explicit restart and playback errors retry`）；这些是合成边界证据，不计入上述真实流程通过数，也不声称真实媒体断网恢复通过。
- TV 设置：0.8.1 的同一 TSX bundle／libnsh.so、IME 修复前 APK `c887831…`，浅／深／130%／200% × 遥控／无障碍入口 **128/128**。最终包仅改 EditText 方向路由，差异核对见 `tv-ime-payload.json`。系统 IME 的实测抢键是本项目 `TvRemote` 问题，已按 WindowInsets 判断可见性修复；最终包 Gboard 方向、实际确认输入、Back 隐藏并保留草稿、退出编辑 **11/11**。仅验证英语 Gboard，中文候选选择仍未验；API26–29 保持原路径且未设备验证。
- TV 200% 字号：最终正式 APK 的深色系统 IME 11 项、真实播放 18 项、重启续播 7 项，共 **36/36**。初次续播失败因脚本只检查当前视口，未滚动到卡片页尾；最终脚本通过真实 DPAD 滚动到“选集与详情”，原续播／媒体进度断言全部保留且通过，无产品改动。`native-200-final.log` 保留初次失败，`native-200-resume-final.log` 为修正后的 7/7；独立测试 APK 编译与 Android Lint 通过，截图已核看，`native-200-restoration.json` 确认字号 1.0／浅色已还原。
- TV 真实错误恢复：空关键词搜索发现区在实际 strict-DNS 故障下显示加载失败；恢复网络后以 DPAD 确认重试加载真实推荐。未修改关键词、未添加搜索历史。不是关键词搜索重试，也不是媒体错误恢复证据。
- macOS 正式包补验：解除锁屏后，CUA 已观察真实账号会话、续播出画、第 2 集 34→53 秒并暂停、全屏进入／Escape 退出后焦点回到全屏触发器、第 3 集实际出画并推进、自动连播至第 4 集。账号观看记录出现第 4 集约 14 秒；只读账号 SQLite 确认位置 14.652879748 秒、16 条记录、outbox=0。自动连播偏好 on→off→菜单正常 Quit→重启仍 off，随后已恢复 on，登录状态保留。观察摘要及正式包二进制／bundle SHA 见 `desktop-cua-live.json`，原生截图保留在本次 Codex 会话。该正式包早于下述首页来源修复，不能证明修复后行为。重启后后台窗口的片库读取未启动，已请求手动保持前台；连续播放穿过全屏切换、后台／失败重试仍未取得通过证据。
- 首页来源恢复：精选的观看／详情、续播以及桌面推荐卡原先把来源恢复接回全局 `restoreFocus()`，形成重复调度而无法定位来源。现改为持有实际触发器的 ViewRef；TV 续播与详情分别保留引用，官方组件原样使用。修复前桌面 0/4，修复后三端各 4/4，覆盖返回后 Enter 重开同一动作／内容（`home-source-before.log`、`home-source-final.log`）。修复后完整 verify 的三端 check／build、格式、lint、工具 247/247、Rust 434 通过／1 既有跳过；harness 188/189、desktop 272/273、TV 202 通过／1 失败／2 既有跳过，仍仅失败于官方 AlertDialog 默认 Cancel（`verify-home-source-final.log`）。Web 与原生复验进行中，前述 53/53 与 180/180 仍只覆盖修复前源码。
- macOS：正式 `apps/desktop/App.tsx`、真实 native core／网络，以官方原生 test API 完成首页、发现、搜索、详情、来源返回后 Enter 重开、榜单、日历、设置、账号页和观看记录页读取；`native-desktop-browsing-final.log` 1/1。窗口截图可见但始终报告 `focused=false`，CUA 返回 `cgWindowNotFound`；系统 console session 的 `CGSSessionScreenIsLocked=true` 已确认锁屏（`macos-session-lock.json`），需解锁后继续前台验收；账号为未登录读取，设置未改值。因此不覆盖正式已登录账号、持久偏好、前台连续播放／全屏与完整失败重试，任务 5.3 保持未完成。初次测试误用 TV 设置分类选择器的失败保留，最终脚本改按桌面实际平铺设置访问。

TV 日志／APK 与测试源码摘要索引：`artifacts/nsh-0.8.1-2026-12-04/tv-native-evidence.json`，细节见 `account-ime-fixed.log`、`native-matrix-ime-fixed.log`、`settings-matrix-final.log`、`ime-confirm-final.log` 与 `native-ime-offline/dns-discovery-result.json`。11 项 IME 图片在 `artifacts/native-account-tv/2026-12-04T12-17-49-655Z/light/`。测试后主题／字号／网络均恢复，保留用户已登录会话与同一模拟器。旧失败日志不覆盖为通过。

仍开放：官方 AlertDialog／Menu／Select／DataTable 独立缺陷（见兼容性记录）、中文 IME 候选、完整 TalkBack 播报与遍历、macOS 上述真实流程；物理 TV 与 Windows／Linux 按平台限制记录。相关任务保留原验收要求，尚未归档。

预览工具栏改用官方 Tabs 分组：左侧页面／业务组合，右侧桌面／TV 单选与主题按钮。生成入口 check／build、工具测试 3/3、Web 切换旅程 1/1、lint 和格式检查通过；1057×878 浅深预览已观察。日志与旅程截图见 `artifacts/ui/web/preview-toolbar/`。仅影响开发预览，不涉及原生产品壳层。

2026-12-03，rebase 到 `ad5ce9c39` 后的 [CI #158](https://github.com/bijinfeng/hongguo-tv/actions/runs/47089770099)：workspace 因三端首次同时 clone Longbridge 到共享模块缓存而失败，已改为首端完成后并行其余端；Linux 搜索重试用例因加载提示早于 HTTP 分发而过早断言计数，已等待第二次请求实际发出再测试后台取消。新增初始化顺序、后续并发与失败汇总回归 2/2；本机 macOS arm64 全量 `pnpm verify` 的格式、lint、契约、三端 check／build 通过，工具 246/246、Rust nextest 422 通过／1 既有跳过，harness 184/185、Desktop 268/269、TV 197 通过／1 失败／2 既有跳过，原有业务用例数不变。三端仍仅失败于官方 AlertDialog 的导入确认默认取消焦点，完整门禁不通过；未 skip、未修改官方行为。日志 `/tmp/hongguo-ci-fix-verify.log`；修复后的 Linux／冷缓存 CI 与原生验收仍待远端验证。

图标接入已删除本地 `icon.tsx` 包装及导出，25 个源码／示例文件直接使用 `nsh-icon` 的 `Icon`；保留已有 Lucide 常量、语义颜色和显式尺寸 token。三端 NSH check／build、lint／包边界、UI 包规范测试 5/5、主题生成器测试 7/7、桌面标题栏与 TV 入口定向回归 6/6 通过。本轮浏览器连接不可用，未取得新的真实宿主视觉证据；不覆盖原有平台与真实业务验收限制。日志见 `artifacts/ui/icon-removal-2026-12-03/`。

2026-12-03 开发入口收敛：六个 `dev:web*`／平台／fixture 别名已移除，真实 Web 数据并入 `ui:preview --data live`，原生统一为 `dev --target desktop|tv [--data live|fixture]`，保留 `dev:api`。参数、共享环境与原生启动清理定向回归 19/19，lint／包边界与格式通过。真实模式的预览、Rust `/healthz` 与匿名搜索推荐均为 HTTP 200，CORS 回显配置的精确预览 Origin；主动停止本次 API 后，预览以失败退出并关闭其宿主端口，未回退合成数据。TV fixture 预览与合成接口也为 HTTP 200，停止后清理端口。预览按端口／数据模式隔离生成目录。证据在 `artifacts/ui/web/dev-entry-consolidation-2026-12-03/`；该轮只验入口、数据接线和生命周期，没有重跑完整 UI 矩阵、原生 IME／DPAD／媒体或真实播放流程。

2026-12-03 局部排版优化：保留标题栏／侧栏结构与页面区域顺序，统一壳层表面和导航对齐，收紧首页推荐与找剧间距；账号、设置和榜单共用内容列边距，账号入口行统一前后沿，身份卡按内容自然增高，榜单横幅收紧为 128 高。TV 续播使用官方 Card／Content／Footer 归组，首页和“我的”复用；续播与详情保持独立目标，加载占位同步调整。三端 NSH check／build、lint／包边界、定向格式与 diff 检查通过；账号入口、设置返回、密集榜单筛选、未知集数／时长和续播进入播放器定向共 9/9。合成 HTTP 的 Web 入口已观察桌面 1180×780／1440×1000 代表页面浅深、TV 960×540 内容区的续播卡浅深及详情返回来源。登录空态未改，未恢复完整回归或重新进行原生 IME／DPAD、读屏、真实播放和跨平台窗口验收；旧应用包观察不覆盖当前源码。日志见 `artifacts/ui/web/layout-polish-2026-12-03/`。

2026-12-03 日常 UI 工具收敛为 Web `ui:preview`／`ui:test`，复用生产 TSX；已删除 `ui:check`、`ui:icons*`、`ui:host:*`、`visual:tv` 和重复 SVG 资源链。下文旧命令仅是历史证据。普通三端 check／build、设计漂移、lint、工具定向测试 8/8、格式和本变更 OpenSpec 严格校验通过；没有升级依赖。

新入口使用本地合成 HTTP，最新完整 `pnpm ui:test` **53/53 通过**：桌面业务 22/22、TV 业务 24/24、桌面页面 4/4（1180×780／1440×1000 浅深）、TV 页面 1/1（960×540 浅深），两端初始预览切换各 1/1。本地预览去掉挂载前强制浅色，尊重应用异步恢复的保存／系统主题；测试先明确切到浅色，再断言深色背景确实不同且返回页面后保持一致，已核看截图。没有 skip 或自动重试；此前 Chrome 启动 SIGBUS 仍是历史失败，本轮未出现。日志见 `artifacts/ui/longbridge-final-2026-12-03/hongguo-followup-ui.log`，页面、来源清单与预览浅深截图见 `artifacts/ui/web/{desktop,tv}/`。

本轮从干净 HEAD `a1c1d1d03` 执行完整工程门禁：三端 check／build、格式、lint／包边界、工具 246/246、Rust 422 通过／1 既有跳过；业务测试 harness 184/185、Desktop 268/269、TV 197 通过／1 失败／2 既有跳过，唯一失败仍是官方 AlertDialog 默认取消焦点，因此 `pnpm verify` 未通过。`pnpm security` 通过，未发现已知漏洞；设计漂移与发行元数据检查通过。随后仅修改预览生成器及其旅程断言，工具定向 3/3、lint 与格式通过，未修改产品或依赖，也未重复上游失败用例。任务 6.2 表示门禁已执行并归类，不表示官方行为修复。完整日志见 `artifacts/ui/longbridge-final-2026-12-03/`。

2026-12-06 测试入口去重与 Web 共享套件：每个 App 只保留一个 `App.test.tsx` 与一个 `Preview.tsx`，删除 110 个重复/无引用的测试入口与预览页；共享套件通过 `host.params.preview` 挂载，`host:'web'` 把生命周期、窗口、音频、Android 平台和宿主通道用例报告为 skipped。抽出 `following-caption`、`reservation-labels`、`title-bar-metrics` 三个纯模块，并新增 `@hongguo/ui/foundation` 子路径导出，使测试 bundle 不再求值 `nsh-icon`／`nsh-longbridge`。`ui:test --filter` 已接入本地迭代。

验证：三端 check／build、格式、lint／包边界、工具测试通过；原生 desktop 274（271 通过，3 个既有失败）、TV 205（202 通过，1 个既有失败，2 跳过）、harness 5/5。Web 宿主：Business 22/22、Pages 4/4、SharedCalendar 10 通过／5 跳过、SharedSeasons 63 通过／19 跳过、SharedApplication 5 通过／1 失败／2 跳过、SharedRankings 12 通过／1 失败／3 跳过；SharedBrowsing 与 Preview 仍受本机 Chrome SIGBUS 和 Web 行为差异影响，未作为门禁。`settings: failed saves`（headless-only `modules` 替身）、`season status`、`detail-follow`、`suggestion` 键盘顺序、`history-manage` 原生视图、`recent keywords` 清空对话框、账号导入确认、日历预约、虚拟化返回／回收路径、桌面分类占位列宽和 TV 安全框几何均已 gate 为 native-only，Web 上报告 skipped。`rankings namespaces` 在 Chrome for Testing 下 13/13 通过，确认此前失败是本机 Chrome 环境问题。本机 Chrome 的 `SIGBUS` 在改用 Chrome for Testing 158 后消失，说明它是环境问题而非产品回归；设置页的 `app.scroll('id:settings-content')` 在 Web 上不移动内容；页面 sweep 改为先聚焦行再按 `pagedown`（必要时回退到直接滚动），四条桌面 sweep 已 4/4 通过。行为套件改跑 headless 引擎、截图按视口×外观拆成独立文件并行后：`pnpm ui:test --target desktop` **65 秒**（268 项，184 通过／84 跳过／0 失败）、`--target tv` **39 秒**（265 项，181 通过／84 跳过／0 失败）；同一套件此前在 Chromium 上串行 13 分钟。截图套件仍走 Chrome for Testing 148，单文件最慢 31 秒。原生 entry 以 `native` 模式跑另一半：desktop 245 项（115 通过、127 跳过、3 个既有失败）、TV 195 项（102 通过、92 跳过、1 个既有失败）、harness 5/5。原生 entry 仍保留，用于覆盖这些跳过的原生行为；Web 结果不替代真实宿主验收。

原生 entry 已切换为 `native` 模式（`packages/app/test/host-tests.ts`）：desktop 249 项中 115 通过、131 跳过、3 个既有失败；TV 205 项中 108 通过、96 跳过、1 个既有失败；harness 5/5。desktop Web 复跑 271 项中 197 通过、82 跳过、0 失败（`shared()` 改造后）。不带模式的本机 `nsh test` 仍是 `headless`，两半都跑。

CI 已接入 `ui` job：`tooling/src/ci-paths.mjs` 新增 `ui` 维度，应用入口/预览页/harness 输入触发该 job，原生 crate 不触发；`ci.yml` 的 `ui` job 固定 Chrome for Testing 148.0.7778.96、安装 clang/llvm、缓存 wasm 运行时，先编译两端原生 bundle 再跑 `ui:test --target all`。`required` 同时校验 `ui` 的 success／skipped。CI 路径回归 17/17、门禁回归 12/12、工具测试 249/249、lint/格式通过。该 job 尚未在远端实际运行：Chrome for Testing 148.0.7778.96 的 linux64 包已确认可下载（HTTP 200），但 Ubuntu 上的 wasm 编译、浏览器共享库和缓存命中未在本机验证；冷启动耗时与 Linux 浏览器行为待首个 PR 观察。首个 PR 观察后按实际情况调整超时与缓存键。
本次只验证工具收敛、自有组合和 Web 绘制，没有重跑原生 IME、DPAD、Back、弹层、媒体或真实数据流程；这些仍按原有定向宿主入口验收。移除重复官方测试不表示修复下述上游开放问题。

Web 工具链修正：此前通过记录在命令外手工提供了 NDK clang／llvm-ar，直接执行 `pnpm ui:preview` 仍会误用不支持 WASM 的 Apple clang，导致 `zstd-sys` 编译失败。现已在共享构建环境中选择兼容工具，仅注入 WASM 目标变量；本机未手工设置编译器变量的 `pnpm ui:preview` 已完成 runtime 重编译和 TSX 构建，默认 8798 服务启动并返回 HTTP 200。工具回归 11/11、共享环境与 Git hook 回归 15/15、lint 与格式检查通过；日志在 `artifacts/ui/web/tooling-evidence/wasm-*.log`。本次未重跑完整 Web UI 矩阵，既有 Chrome 启动 SIGBUS 限制仍保留。

重复基础实现与同名薄包装已删除，包根直接导出 Longbridge。返回、日期、选季、设置入口和搜索建议使用原样官方 Button；选季长状态放在按钮外自然增高，按钮保持官方高度；搜索框采用 InputGroup，影院控件采用官方深色 ThemeScope。侧栏与内容列共用宽度 owner，不保留旧的多处 176／17／34 几何。源码归属见[覆盖矩阵](./design/component-implementation.md)。桌面整页排版已通过下述 Web 绘制矩阵，TV 完整输入、真实流程与宿主验收仍未完成。阻塞按子任务记录，不阻止无依赖工作推进；原有验收条件仍约束最终归档。

**开放问题：官方弹层焦点、Select 禁用与 Web DataTable 键盘焦点行为。** NSH 0.8.0 的纯官方焦点 headless 两项要求均失败，API34 原生两项中默认 Cancel 焦点失败、菜单返回通过；Select 在打开后禁用仍能提交列表选项，headless 与 API34 均失败。当前已升级正式版 0.8.1，CLI、Cargo 与 Android runtime 对齐，三端 check/build、Rust／工具测试和安全检查通过；本轮独立复跑与历史平台结果分别见[兼容性记录](../openspec/changes/adopt-nsh-longbridge-design-system/compatibility.md)。编译通过不关闭行为问题，不修改官方实现或加补丁绕过；0.8.1 完整 verify、原生业务及独立 APK 的最终验收结果待完成。迁移未完成、未归档。

2026-12-03 工作区源码（HEAD `fecd7d526` 加未提交迁移）的工程证据：三端 check／build、UI check、格式、lint／包边界、设计漂移、42 个 Lucide 来源哈希及发行元数据检查通过；Desktop 图标依赖声明已统一精确固定为 `=0.2.3`，解析结果未变；随后 Desktop check／build 与安全门禁重新通过。任务 6.1 的三端执行与失败归类已完成，四项组件失败有纯官方复现，勾选不代表行为全通过。最新 `pnpm verify`：工具测试 242/242，Rust 421 过／1 既有跳过；业务 headless：harness 184/185、desktop 268/269、TV 197 过／1 失败／2 既有跳过，各端唯一失败仍是账号导入确认默认取消焦点，因此完整 verify 不通过。`pnpm ui:test --target desktop`／`--target harness` 各 16/20，`--target tv` 为 17/21；四个失败是 AlertDialog 初始取消焦点、菜单与 Popover 返回焦点、Select 禁用后提交，不 skip。Select 夹具改用官方 `onOpen` 后禁用，不再依赖 400ms 定时器；遥控滑条禁用回滚独立执行并通过。选季组合 8/8；日期、搜索建议、标题栏和日历定向回归通过。组件板 macOS 窗口几何测试显式设置窗口尺寸并断言模态关闭前后宽度一致，避免引擎视口与原生窗口默认尺寸漂移被误报为丢失 testID。

Android 原生基础行为：在 `apps/tv/.nsh/OfficialBasicNative.test.tsx` 生成 `registerComponentTests('../BaseComponentsPreview.tsx', { target: 'tv', host: 'android' })` 的薄入口，运行 `nsh test .nsh/OfficialBasicNative.test.tsx --target android`，固定 API34 arm64 的最新结果为 **12/14**；两项失败是默认 Cancel 焦点与 Select 禁用后提交。受控输入、搜索、遥控键盘、Checkbox／Switch、选择组、普通 Select、滑条确认／取消、禁用回滚和影院组合通过。Android 使用设备实际窗口与真实时钟，仍是合成组件状态与网络隔离；不代表人工中文 IME、读屏、真实服务或独立安装包验收。生成入口与日志保留在下方证据目录。

独立 TV APK：#52 后当前源码正式打包、Android Lint、安装与 APK／bytecode SHA 校验通过，固定 NSH 0.8 embedding。API34 arm64 在浅色、深色、130% 字号三档，真实搜索→详情→播放→第 2 集→分层返回→观看记录，以及杀进程重启续播 **75/75 通过**（各档 watch 18、resume 7）；三档各两次 SQLite 检查点核对全部通过。浅色第 2 集 UI 保存位置 22 秒，SQLite 为 22.968 秒，重启解码推进后落盘 26.13 秒；其他档结果在对应 checkpoint JSON。覆盖真实中文 InputConnection、首帧与时间推进、暂停／seek、Home／前后台恢复和来源焦点，浅色与 130% 深色播放器截图已核看。验收脚本按当前 UI 修复控制层隐藏后的遥控唤回、已有历史下显式选第 1 集，以及历史 `mm:ss` 文案；未清库或更改产品行为。证据为 `artifacts/playback/native-business-tv/`，日志汇总在 `artifacts/ui/longbridge-rebased-2026-12-04/`，实际 API34 arm64、AVD 1536 MiB／2 cores，无 adb reverse／电脑 API。按用户要求，各次 TV 测试复用常驻 AVD；运行配置和系统主题／字号已还原。真实账号、完整人工 IME／TalkBack、长播与物理 TV 仍未由本套件证明，任务 5.4 保持部分验收。

独立原生设置：2026-12-03 在 API34 arm64 从当前源码复跑 `pnpm test:tv-native-business settings`，正式打包、Android Lint、安装与 bundle SHA 校验均通过，绕开详情／播放前置条件。浅色、深色、130% 字号下，遥控入口与无障碍点击入口共 6/6 组，每组 16 项通过；覆盖当前设置分类、关于只读区域确认不触发动作、滚动、播放／外观阅读、返回来源与首页位置保持。验收适配当前主干已有分类，不再寻找早已不存在的支持／推荐页；已聚焦节点不再因重复 `ACTION_FOCUS` 返回 false 被误报。证据为 `artifacts/native-settings-tv/`，日志见 `artifacts/ui/longbridge-final-2026-12-03/hongguo-final-tv-settings.log`；已核看浅色关于页与 130% 深色播放设置截图。这是当前源码的本地正式入口 debug APK 与真实原生适配器，未改偏好值，不代表完整 TalkBack、账号或真实播放验收。运行配置、浅深模式与系统字号均已还原。

TalkBack 共存与原生语义：2026-12-04，测试 APK 的 `assembleDebugAndroidTest`／`lintDebug` 通过；在同一 API34 arm64 AVD、已安装的正式业务 APK 上，启用实际 TalkBack 服务后执行 `am instrument -w -e suite talkback dev.hongguo.tv.test/dev.hongguo.tv.T0Acceptance`，**12/12 通过**。UiAutomation 使用 `FLAG_DONT_SUPPRESS_ACCESSIBILITY_SERVICES`，检查前后均确认 spoken-feedback 服务仍开启；覆盖设置入口与两项开关的名称、checkable 语义、无障碍焦点转移及 Back，不改应用偏好。服务配置已按运行前值恢复，AVD 保持运行。日志及配置还原证据在 `artifacts/ui/longbridge-rebased-2026-12-04/talkback/`。这不证明实际语音播报、完整 TalkBack 遍历或中文 IME 候选操作通过，任务 5.2 保持部分验收。

TV 搜索建议：当前源码 `pnpm test:tv-browsing suggestions` 在 API34 arm64 的浅色、深色、130%／200% 四档 **100/100** 通过。覆盖原生输入、建议类型路由、遥控遍历、错误重试、Back 先关建议、详情与演员返回来源，以及更新的遥控／指针意图胜过旧焦点恢复；已核看 200% 深色截图。证据为 `artifacts/typed-search-ui/tv/`，日志见 `artifacts/ui/longbridge-final-2026-12-03/hongguo-final-tv-suggestions.log`。使用当前 APK 的真实原生适配器和 adb reverse 合成 HTTP，不代表真实目录／独立离线安装／完整人工 IME 验收；退出时还原运行配置、系统主题／字号并移除本次 reverse。

真实绘制与流程必须分开：Web fixture 浅深主题扫描已通过；固定 API34 arm64、960×540、100% 字号的 `pnpm visual:tv --android` 原生浅深扫描也通过，删除雷达自绘单元格后已复跑，包含 56 张页面／组件板图片；最后复跑的入口几何断言确认两种主题的实际根尺寸均为 960×540 points。`--conservative` 的 200% 字号、保守安全区浅深扫描另有 56 张，通过播放器动作完整边界断言；动作行允许换行，保留原样官方 Button。返回操作依次关闭选集、隐藏控制层、退出播放器，随后回到浏览页，避免从仍挂载的底层场景直接跳转。这两组扫描没有再出现销毁后读取信号的绑定错误。证据位于忽略目录 `artifacts/tv-visual/android/`、`artifacts/tv-visual/android-conservative/`。这是合成服务／合成媒体证据，不能替代真实账号、目录和播放验收。

独立日历 Android 开发宿主：`node tooling/src/calendar-tv-host.mjs focus` 来源关闭／确认重开 1/1；`live` 浅色、深色、130% 字号 3/3，核看公告与列表截图。验收生成器已复用正式 TV 依赖与主题，账号、日历和榜单的独立宿主同步补齐官方库声明；日历入口与公告选择器对齐当前页面，合成游客记录归属与账号保持一致。证据为 `artifacts/calendar-ui/android-dev-host-focus/`、`android-dev-host-live/`，设备状态还原记录无错误；仅覆盖生产 TSX 与合成 HTTP，不是独立 APK、真实预约或完整原生遥控桥验收。日历相关 headless 13/13、fixture／TV 工具回归 12/12、UI 所有权／主题回归 13/13；已有夹具边界警告保留。

分页边界测试逐层检查根页面、列表、页尾与按钮，并实际滚动到页尾；原生分数 DPI 坐标只容许 f32 运算精度，不再把 SDK 严格交集比较产生的数微点误差当作可见裁切。`layout-geometry` 的四项回归包含四边 0.01pt 与 18pt 真实裁切负例，均通过。

`pnpm visual:tv --android --matrix` 的 720p 100／130／200% 与 1080p 130／200% 五档通过，共 140 张图片；完整矩阵仍失败。4K override 档先报导航没有原生视图，单档复查又无法显示榜单内容；新增入口几何断言后确认应用实际根尺寸为 **480×270 points**，失败截图仅 1920×1080 像素，未达到预期 960×540 points，不能作 4K 页面验收。保留此宿主尺寸问题，不改官方控件来适配错误窗口；入口断言允许整数 DPI 带来的不足 2pt 舍入差。矩阵与失败证据位于 `artifacts/tv-visual/android-matrix/` 和 `artifacts/tv-visual/android-4k-retry-matrix/`；页面扫描失败时会尝试保存现场图片。原始检查日志保留在 `artifacts/longbridge-direct/continuation-2026-12-03/`，不提交产物。

Desktop 同源 Web 分类流程：`node tooling/src/browsing-host.mjs web category`，使用现有 NDK 的 clang／llvm-ar 构建，1180×780、1440×1000 浅深四组通过；覆盖筛选、分页错误／重试、追加记录、返回和来源焦点恢复。图片为 `artifacts/category-ui/web/`，已核看浅深布局。这是合成 HTTP 与浏览器证据，不代表 macOS 窗口或真实服务验收。

桌面整页矩阵：`pnpm visual:tv --web --desktop` 四组全部通过，共 68 张图片，覆盖 1180×780／1440×1000 浅深主题的首页、找剧、榜单、雷达、详情、日历、观看记录、追更、通知、搜索、账号、设置各段、历史确认弹窗和播放器。断言壳层与动作在视口内，设置内容通过实际滚动抵达；已核看关键截图。证据为 `artifacts/desktop-visual/web/manifest.json` 与同目录图片，数据为现有合成 HTTP／媒体，复用生产组件，不是平行设计稿。满足桌面重排任务 5.1，不能代替真实 macOS／真实数据任务 5.3。静态 Web 宿主的 `Tokens` 不支持警告保留，页面主题来自生成 JSON。

本轮整页复核修复两项：标题栏在安静观看时稳定隐藏其内容，保留输入框所有者，播放器不残留深色背景上的顶栏；两端搜索建议回归各 4/4。雷达表删除自绘表头／单元格，使用官方默认绘制、列内距与列宽 API；精确字符串身份、列替换、空表、较后行和过期来源回归三端各 3/3。单独 Web HTTP 雷达旅程仍未全过：较后行详情返回已可执行，但“账号返回后 Enter 激活刷新”分支会再次进入既选详情，独立保留失败；没有 skip 或把它算成真实流程通过。对应截图见 `artifacts/radar-ui/web/desktop/`；本轮完整日志统一留在 `artifacts/longbridge-direct/continuation-2026-12-03/page-follow-up/`。最新 Web 定向旅程仍失败于相同分支；仅含官方 DataTable／Button 的正向 probe 同样失败，明确记录为表格在按钮取得焦点后继续激活旧行。独立源码、命令和结果见[兼容性记录](../openspec/changes/adopt-nsh-longbridge-design-system/compatibility.md#当前行为阻塞基础组件删除与直接接入后)；没有加入应用侧焦点补丁。

2026-12-04 已 rebase 到 `origin/master` 的 `01ba654c4`（#52，App 完整目录修复），保留 Longbridge 迁移提交和未提交改动；当前 HEAD `aca5753f9`。目录相关 Rust 定向测试 86/86 通过；后续三端 check／build、lint／包边界、定向格式通过，Rust 工作区 nextest 433 通过／1 既有跳过，doc tests 通过。未重复官方 NSH 已确认失败用例，未宣称完整 verify 通过。正式 `series_detail_probe --anonymous-live 7682645700781296665` 对先前失败的同一候选返回身份匹配、102 集、16 条相关作品；先前 `v1_…` 网页 ID 解析失败已由主干的匿名 App 数字目录补全解决，数字 ID、完整性和身份校验保留。日志见 `artifacts/ui/longbridge-rebased-2026-12-04/`。协议读取与宿主验收分开：本轮 TV 首帧、切集、返回及持久化见上方独立 APK 记录，Desktop 与真实账号等其余范围保持待验。

迁移前真实发现预检（不覆盖 #52 后源码）：`node tooling/src/live-discovery-host.mjs macos --anonymous-live` 经正式 Rust API 得到真实匿名搜索结果，但候选 `series_id=7682645700781296665` 的 `/series/seasons` 返回 HTTP 504，未启动原生 UI 旅程，也未进入播放。证据 `artifacts/live-discovery/2026-12-03T14-09-14-738Z/result.json` 明确为 `passed:false`、`cleanupErrors:[]`；未替换响应。macOS 合成分类宿主另在首组等待 `main.focused` 时超时，已停止余组，未取得原生输入验收；日志见 `artifacts/ui/longbridge-final-2026-12-03/hongguo-final-macos-category.log`。

迁移前历史预检（不覆盖 #52 后源码）：`node tooling/src/live-history-host.mjs web --anonymous-live`（NDK 编译器仅经 `CC_wasm32_unknown_unknown`／`AR_wasm32_unknown_unknown` 提供给 WASM 目标）。真实匿名搜索五页均 HTTP 200，但 50 次候选详情请求全部 HTTP 502／`UPSTREAM_INVALID_DATA`，未找到该流程需要的两个可播放短剧，浏览器旅程尚未开始；没有替换响应或写入观看记录。另对首个候选单独请求系列／季元数据以核对服务返回的类型，同样得到 502／相同代码，不能据此构造可播放候选。证据为 `artifacts/live-history/2026-12-02T17-17-48-635Z/result.json` 与 `artifacts/live-history/typed-preflight-2026-12-03/`，运行配置哈希已还原、清理无错误。完整目录与当前真实播放结果以上方 #52 后验收为准；系列元数据问题另列，组件夹具不能替代真实流程。

影院控件 Android 宿主：`node tooling/src/player-controls-host.mjs android`，普通／减少动效两组均通过，覆盖进度预览与提交、音量、速度、选集、禁用动作和控件显隐，并核看浅深图片。预览入口遗漏的五处字符串图标已改为官方 Lucide 常量，最新运行无 SVG 来源警告。证据为 `artifacts/playback/controls-android/`；该预览验证组件，不验证真实解码、目录或历史写入。媒体身份、待播／错误状态与业务 owner 的 headless 回归通过，内容卡片、日期、选季、榜单和雷达的既有来源／身份／焦点回归也通过，分别满足扩展层任务 4.2／4.3；完整业务宿主任务仍保持未完成。

标题栏窗口控制避让：2026-12-04 的原生回归复现初始化时误走 Web 分支，内容从 32pt 开始、系统左侧控制区实际为 77pt。现按桌面能力选择原生 TitleBar，由官方组件持续管理窗口控制区，产品只在其内容层保留主题间距；不再在组件创建时用尚未就绪的 `windowState()` 决定永久分支，也不覆盖官方避让内距。`registerTitleBarHostTests` 在 macOS 的 1180／1440 浅深四组通过，同时断言实际窗口宽度、左右边界和不重复加内距；Web 回退及标题栏既有回归 4/4、生产壳层原生搜索内容保留 1/1 通过，三端 check／build 和 lint 通过。浅深截图在 `artifacts/titlebar-window-controls/after/`、`product/`，属于原生 UI 与合成业务状态证据，未更新已有安装包；Windows／Linux 未做真机回归。

macOS 当前产物：2026-12-04，#52 后源码重新执行 `pnpm package --target desktop`，原生 check／build、release runner 与应用打包通过（日志 `/tmp/hongguo-current-macos-package.log`）。CUA 通过 `apps/desktop/.nsh/out/红果.app` 已取得真实窗口、原生可访问树与截图，先前 `cgWindowNotFound` 不再是当前阻塞。使用现有已登录账号和真实服务，已观察分类筛选、搜索、完整详情、视频首帧与时间推进、暂停、返回详情／分类来源；排行榜推荐榜切热播榜后真实条目更新，日历进入「许你向阳」详情并返回原卡片焦点，账号与收藏读取、真实播放生成的 `01:28` 观看记录、设置深色绘制均有本会话观察。退出重开后账号与深色主题保留，随后主题已还原为原浅色。截图在本会话 CUA 输出中，未另存本地图片；来源与限制见 `artifacts/ui/longbridge-rebased-2026-12-04/macos-native-observations.json`。

macOS 原生媒体回归：播放器宿主脚本现在对 macOS 显式传入 `--foreground`；CLI 默认后台运行不能证明受前台生命周期保护的播放流程。`player-media-host.mjs macos` 在用户确认的连续前台时段完整通过：自制媒体实际解码、暂停、seek、倍速、下一集、播完重播、6 次进度写入与两次资源释放；trace 严格核对恰好两个稳定 Video 节点，未删除资源所有权断言。原生 Video 的 `testID` 不提供可查询节点，因此 UI 断言改查已启用的进度控件与真实时钟，节点身份仍由 native trace 证明；真实历史脚本同样不再把内部 Video 查询作为就绪条件，并改用当前搜索框回车提交。证据为 `artifacts/ui/longbridge-rebased-2026-12-04/macos-player-media-exclusive.log` 和 `artifacts/playback/media-macos/`。早先失败原文保留；临时只读日志确认过 `active:true`、媒体已加载且无错误，但生命周期转为 `inactive` 后按产品约定暂停，诊断代码已还原，未放宽前后台保护。无业务的官方原生窗口最小诊断另通过正常／全屏及 active 动作检查（`native-lifecycle-probe.log`），不等于产品全屏已验收。以上媒体是合成素材与持久化 stub，不能替代真实服务及独立客户端验收。

macOS 真实 HTTP 旅程：搜索按钮旧定位修正后，`live-history-host.mjs macos --anonymous-live` 已进入真实搜索、详情和播放页，原生初始窗口记录 `focused:true`；仍失败于播放就绪条件，尚未完成后续历史管理。该次记录为 `artifacts/live-history/2026-12-04T06-45-35-911Z/`，`passed:false`、`cleanupErrors:[]`，未覆盖后续 Video 查询修正。真实预检的 48 个候选中有 36 个系列请求成功，另一次 `seasons_probe --anonymous-live` 返回 15 个可播系列项和已确认后继；说明系列接口并非整体不可用。系列／季服务读取代码与当前 `origin/master` 相同，迁移未修改协议；此前具体详情的失败仍保留，不以其他候选成功覆盖。

macOS 开放问题：部分真实详情的系列／季元数据仍显示加载失败；产品全屏曾显示完整影院画面，随后观察到普通窗口恢复和切集点击无响应，原因未定，不列为已确认 NSH 缺陷。重启后的账号同步后来已显示「已同步」，观看记录与续播尚未完成后续核对；CUA 连接重置中断了该短流程，不能据此认定记录丢失或完整闭环通过。业务切集、资料库等动作存在 `lifecycle() === 'active'` 条件，不能仅凭被前台切换中断的自动化点击判为产品缺陷。未执行退出登录、游客导入或记录删除。任务 5.3 保持部分验收；完整人工 IME、读屏、逐帧动效和其余真实业务仍待验。Windows／Linux、物理 TV 与 4K 的边界继续按验收宿主矩阵记录，不以旧截图覆盖当前源码。
迁移前桌面证据（远端 PR #48，原记录保留，不覆盖当前官方组件源码）：

- **桌面宿主 1180×780 与 1440×1000 浅深复验**（2026-12-03，Ubuntu GNOME Wayland，GTK Linux 宿主）：`pnpm dev:desktop` 打开真实入口，系统 `color-scheme` 切换浅深；GNOME portal 与 `grim` 都无法抓取该合成器，改用 XWayland `xwd` 取窗口。1180 浅色实测页面 `#ffffff`、侧栏/标题栏 `#f9f9f9`、继续观看卡 `#e9eaea`，深色页面 `#000000`、chrome `#101111`、卡片 `#232525`；1440 两色保持同一阶梯，内容边距进入 48 档，海报网格 5 列。侧栏与标题栏连续、无分隔线，胶囊导航选中态可辨。限制：Linux 生命周期仍使数据停在骨架态，1440 的内容卡是骨架表面；真实加载后的 card 阶梯沿用 1180 的既有观察，不把骨架态计为真实数据通过。截图在 `artifacts/visual-system/2026-12-03/`（不入库）；TV 未在本机观察，仍为 pending。

### 目标级 CI 选择

`tooling/src/target-ownership.mjs`、`tooling/src/ci-paths.mjs` 与 `ci-gate` 回归已覆盖 Desktop-only、TV-only、共享、文档、未知路径、Git 范围失败以及 pull request／merge queue／push 的 entry 矩阵。目标-only scope 只证明 job 选择和工程命令边界；它不替代对应端的真实宿主、账号、媒体、读屏或物理 TV 验收。迁移区旧混合页面仍按共享影响处理，直到完成目录迁移。

2026-12-01 的本地 scope dry-run（pull request event）输出如下：Desktop-only 选择 `desktop`（macOS／Linux）；TV-only 选择 `tv`（macOS）；两端混合选择两个目标；`packages/app/src/shared/store.ts` 与未登记的旧混合页面均回退 `rust`／Desktop／TV／security 完整矩阵。该结果验证选择器和 entry matrix，不代表 GitHub runner 已实际执行这些 job。

2026-12-01 的目标页面组合批次已提交（`1aaaf20`）：Desktop／TV 各自拥有 Browse、Home、Discover、Search、Calendar、Rankings／Radar、账号／片库／设置、详情／演员和播放器季／选集组合入口；NavStack、Store、来源恢复和业务身份仍由共享层持有。NSH 0.7.2 对齐后，Desktop／TV check、build、headless 测试以及 `pnpm verify` 均通过；`pnpm security`、`pnpm test:tooling`（232／232）和 OpenSpec 严格校验通过。未取得本轮真实 macOS／API34 TV 宿主、真实账号／媒体流程或物理 TV 首帧证据，不能据此宣称产品验收通过。

本轮目标测试结果：Desktop 269／269 通过；TV 198／198 通过、2 项既有跳过；harness 185／185 通过。新增兼容修复覆盖 NSH 0.7.2 的 `ViewRef.selectAll` 转发、显式 Search layout，以及详情页用户选择的选集区间保持。

### 首页加载／占位（共享 UI）

统一为静帧骨架模型，含 `skeleton`／`skeleton-surface` token 与 `SkeletonBlock`／`SkeletonRegion`；当批三端应用回归与宿主 fixture 截图见[批次记录](./history/2026-11-17/home-loading-unification.md)。

- fixture 未制造继续观看失败与精选区隐藏。
- 读屏实际播报、真实慢网／失败、正式 harness／Desktop 宿主截图未验证；骨架高度差只有视觉复核，未逐像素测量。遥控输入由模拟器覆盖；物理设备按平台限制记录。
- Desktop 上骨架屏永不退出的成因不是本节的加载态缺陷，而是 NSH 0.7.0 的 Linux `lifecycle()` 恒为 `background` 使读取从未发起，见[Desktop native](#desktop-native)；这是 Linux 平台限制，该修复已随当前 `.nsh-version` 0.8.1 发布，Linux 重新观察**待真机复验**，macOS 真机验收不受影响。

### 排行榜／榜单雷达（统一设计）

桌面使用来源 Tabs 与官方表格。TV 使用按钮切换榜单来源和雷达视图，雷达列宽按可用空间分配，整行接收遥控焦点。早期 macOS 与 TV 视觉捕获见[批次记录](./history/2026-11-17/rankings-radar-unified-design.md)。

- 2026-12-06 TV 视觉调整。Chrome for Testing 158 的浅深色整页截图套件 2/2，NSH headless 榜单与雷达定向 7 通过、2 项原生生命周期用例跳过。API34 arm64 模拟器使用真实 Android 遥控适配器与合成 HTTP 数据，雷达浅色、深色、130% 字号各 44/44，红果榜深色筛选 25/25、浅色分页 13/13。覆盖长列表移焦、详情按剧目还焦、刷新失败时旧数据仍可见及重试。三端 check／build、格式、lint、设计生成校验通过。截图在 `artifacts/ui/web/tv/` 和 `artifacts/rankings-ui/android-real-adapter/2026-12-06T10-55-52-170Z/`。正式入口的真实账号、真实上游时延、TalkBack 与物理遥控待验。
- TV 飙升榜随排序显示热度增量、收藏增量或热度增长率。API34 arm64 深色雷达合成回归 48/48，覆盖三种列切换和收藏增量原值。证据在 `artifacts/rankings-ui/android-real-adapter/2026-12-06T13-05-52-067Z/`。

- 2026-12-05 桌面视觉调整。三端 check／build、设计生成校验、桌面榜单和雷达定向用例 15/15 通过。桌面 Web 套件通过 27/27，随后在当前预览复验长筛选、分页重试、演员作品、雷达详情重试和快照刷新失败的合成场景。macOS 两档窗口定向检查 2/2，截图在 `artifacts/ui/rankings-polish-2026-12-05/`。原有完整 macOS 套件仍在不透明筛选 ID 与原生表格单元格定位处失败，正式入口真实账号数据、读屏和系统大字号未在本轮复验。雷达横向翻列会把剧名带出视野，固定剧名列待交互确认。

- 2026-12-02 `rankings-tv-remote.mjs run` 在 API36 x86_64 AVD 通过：浅色、深色、130% 三档的九组 suite 为 21／23／13／14／12／14／19／44／54 项（130% 选择器 25 项；后两项为雷达与详情），`player` suite 三档各 32／32。覆盖导航入口 `nav-rank`、海报网格、动态子榜／面板、分页失败与终页焦点交还、迟到结果不抢新输入、长列表与密集筛选、雷达详情／增长视图／部分刷新／缓存告警，以及真实媒体 fixture 的播放器回归。
- 雷达详情返回曾丢失表格来源：页面重跑后旧来源闭包持有已销毁实例的表 ref。表 ref 现按 `RadarController` 保存，返回时由当前挂载的表格恢复；macOS harness radar 4／4 与 TV 雷达 44／44 同时通过。长列表返回在来源位于车道边缘时按产品规则居中，验收要求同一阅读区域、完整焦点环与同一身份。
- 2026-11-19 `--anonymous-live` 对 `all/ranklist_hot_play_sc`、`ranklist_celebrity/ranklist_actor_fans`、`series_album/series_album_new_rank` 解析出 10／20／10 条真实条目；本机 Rust API + macOS 宿主以真实数据渲染（真实剧名、简介、`8907万热度`、`逆袭·全319集` 元信息、四行服务端分组名），截图 `artifacts/rankings-live/desktop/`；字段映射归[功能台账](./feature-ledger.md)。
- 宿主截图：TV `pnpm visual:tv --web` 960×540dp 浅／深（`artifacts/tv-visual/web/tv-rankings-{light,dark}.png`，viewport 记在同目录 `manifest.json`，source `f5cd6e8`）；桌面现存 `artifacts/rankings-ui/web/desktop/`，`artifacts/radar-ui/` 与 macos 目录已不在本机，原 radar 4／4 截图不可复现。
- 本机 `cargo nextest` 全量并行时 `lifecycle_tests::a_directory_alias_reopen_waits_for_the_original_session_to_drain` 偶发失败（单独运行 50／50 通过），属既有目录锁时序不稳定，与榜单链路无关。

- 正式入口真实账号流程；读屏播报；真实慢网与真实上游时延。
- 桌面列窗口在真实列宽下的可读性；TV 官方榜首屏密度。

### 账号／云同步／个人记录

正常 Desktop 私有目录保留凭证，关闭重开无需扫码；真实云端历史拉取及收藏添加／重开／同步／取消往返已验，前序扫码与退出证据另存。

- 账号播放／进度上传整轮仍未通过；本轮仅原生 AX 交互，截图权限不足。
- TV 正式入口用户已完成登录；身份、同步状态、重启持久与收藏往返见本页 TV v4 项。短信验证码曾进入 MFA，查询遇到过期；用户最终采用的登录方式未单独留证，不宣称短信／MFA 全流程通过。游客合并未授权；跨设备冲突、追更写入、完整预约及统计仍未完整验收。

### 我的账号页面构图

桌面与 TV 构图、深浅色、登录弹窗已截图并完成四轮视觉复评；过程、评语与三端账号回归见[门禁与发布记录](./history/2026-11-20/gate-and-release.md)。

- TV 本轮已观察真实登录后的账号与同步状态，证据见 TV v4 项；真实账号系统大字及完整同步仍待验，模拟遥控已覆盖，物理遥控按平台限制记录。旧构图评审使用合成服务响应。
- 2026-12-06 TV「我的」改用片库侧栏与续看并排，账号页和个人列表使用浅深语义底色。Chrome for Testing 158 浅深整页套件 2/2，覆盖游客登录弹窗、观看统计及清空确认，截图在 `artifacts/ui/tv-mine-2026-12-06/`。API34 arm64 深色遥控浏览套件 76/76，覆盖从「我的」打开观看记录。NSH headless 的已登录账号返回焦点用例 1/1。以上使用合成数据，本轮的真实账号、物理遥控和读屏待验。

### 账号追更／预约／更新提醒

追更与预约真实来源比较、预约身份／分页／失败对账、通知本机持久化、HTTP/native parity、已登录 loopback 正向／未确认 parity、core-client scope fencing、Desktop／TV 共享列表和首次加载／返回焦点回归通过。

- TV 正式入口的单条预约写入／列表／重开／取消／刷新为空见本页 TV v4 项；追更写入、单条／全部已读、owner 隔离及 harness／Desktop 对应完整流程仍待验，合成回归不替代真实验收。

### 观看统计

独立 owner／epoch SQLite、批次幂等／重置围栏、真实 Player advancing stream 接入、History 共享页面、HTTP/native parity、三端 check、core／app 边界回归、完整 verify 通过；真实宿主浅色首播约 30.6 秒已产生统计并在面板显示。

- 正式宿主整轮因后续上游 `/play/info` 重播失败而未通过。
- Desktop／TV、跨主题／重启恢复、重置后不删历史、账号切换尚未验收；合成数据不作为功能通过依据。

### 设置／维护／更新

设置页已实现主题、自动播放、记住位置、默认倍速、安静观看、账号入口、应用更新（仅宿主有 updater）与恢复默认；偏好经 NSH Storage 本机持久化；桌面经 NSH `installOnQuit` 暂存安装。

- 三端 app settings 回归各 4／4；三端套件 233（Web）／244（Desktop）／246（TV，1 跳过）在 `f5cd6e8` 源码上通过（`870f7e5` 提交说明另记「Web 142, Desktop 149, TV 151」，与本批口径不同且无留存日志可仲裁；当前工作树的套件总数本次未留存，不以任一旧数代当前值），`pnpm check`、`pnpm build`、`cargo nextest` 408／408 通过。
- 截图由三端设置宿主脚本（`nsh test … --target <web／macos／android>`，`tooling/src/settings-host.mjs:41`；Android 由设备自报尺寸，脚本不设窗口，`:15`）在 2026-11-17 生成，存于 `artifacts/design/settings/`；该目录当前不在本机，截图不可复现；同年 11-19 的 TV 960×540dp 浅／深设置页见 `artifacts/tv-visual/web/tv-settings-{light,dark}.png`。共享更新状态回归 7／7（含暂存、提前重启失败仍保留暂存、回执只报告一次）。
- 语言／缓存／预取／诊断／许可无真实数据源不展示。
- 模拟器上的设置与遥控操作、安静观看／自动播放／续播行为的真实播放实看、macOS 正式签名升级仍开放。物理 Android TV 与 Windows／Linux 桌面真机按平台限制记录。
- 桌面真实「准备安装 → 退出 → 下次启动为新版本」、强杀后回执报告「上次更新未完成」、立即重启失败后退出仍完成换入均未验。
- 离线剧集能力待核对，不以预取代证。

### TV 诊断上报

TV 设置页「诊断数据 → 发送诊断数据」默认关闭；打开后宿主以官方 `io.sentry:sentry-android-core:8.65.1` 初始化上报，创建／搜索记录／播放准备三类失败经 `diagnostics.report` 交给宿主。事件字段固定为 `category`／`code`／`operation` 加发行版标识，脱敏在 TSX 侧完成（URL 查询串与片段、Bearer／JWT、邮箱、手机号）；DSN 经 `TV_SENTRY_DSN` 注入，不进仓库。

- 工程门禁：`pnpm verify` 退出码 0（Web 255／Desktop 257／TV 182 项 NSH 测试，TV 1 项历史跳过；含本轮新增脱敏、旧偏好兼容与宿主通道用例）；`pnpm security` 退出码 0（cargo-deny advisories／bans／licenses／sources 全 ok）。
- TSX→宿主契约（TV 入口 `apps/tv/App.test.tsx`，用真实 category 失败路径，不是 mock）：未同意时零 `diagnostics.report`；同意后一次失败恰好一条上报，`category=catalog`、`operation=加载分类`，序列化结果不含 `http://`、`sign=` 或 `/api/v1/`，且 `category-error` 恢复界面照常出现。
- 2026-11-24 API 34 arm64 模拟器（`hongguo-tv-api34-arm64`）：同意关闭时启动无 `cache/sentry`、无 SDK 初始化；打开开关后 SDK 初始化，`.options-cache/release.json` 为 `"0.1.5+6"`、`environment.json` 为 `"production"`；重启后已存同意自动重放，`cache/sentry` 重新出现。直接向 DSN 端点投递 envelope 返回 `200` 与 event id，Sentry 问题列表出现对应条目（`HONGGUO-TV-1`）。
- **未验证**：引擎致命错误经 `NshView` 转发到 Sentry 的设备侧证据；后端不可达时用户可见行为不变；未捕获异常被 SDK 接管后的进程收敛。这三项需要能精确注入网络故障的环境（当前模拟器无 root，`/etc/hosts` 与 iptables 均不可用），保留为未验项与平台限制，不阻塞 MVP。ANR 与 NDK 崩溃不在本变更范围。
- 真机踩到的两处与设计不符已在 `openspec/changes/add-diagnostics-reporting/design.md` 更正：纯 Java `io.sentry:sentry` 在 Android 上拒绝初始化；`sentry-android` 的 `SentryInitProvider` 会绕过同意，须以 `io.sentry.auto-init=false` 关闭。
- 2026-12-01 本机 x86_64 API 36 TV 模拟器（debug 包，`TV_SENTRY_DSN` 指向本机不可达端口）复核换用 `sentry-android-core` 后：同意关闭时启动无 `cache/sentry`；开关打开后 `cache/sentry/<hash>/.options-cache/` 生成，`release.json` 为 `"0.1.5+6"`、`environment.json` 为 `"production"`，`sdk-version.json` 的 `packages` 只有 `io.sentry:sentry` 与 `io.sentry:sentry-android-core`（无 ndk／replay），说明伞包移除后初始化路径不变。应用内事件投递与 Sentry 服务端收件未在本轮重测，沿用 2026-11-24 的 arm64 结论。
- 桌面 `nsh.json` 未声明 `capabilities`，而 NSH 一旦出现该块就默认拒绝未列出的能力；因此诊断宿主测试注册在 TV 入口（TV 已有完整能力白名单），桌面 manifest 保持原样，不为其引入能力收紧风险。

### 平台与发行

2026-11-20 首次正式发布 `v0.1.0`；2026-11-21 从 master 发布 `v0.1.1`（源码 `722cbd8`，run 44764824518）。两次的 `quality`／`security` 前置 job 均通过，两端构建成功；`v0.1.1` 的产物已下载实测：APK 证书 `8d34d7e8…` 与 `tooling/release-policy.json` 一致（`CN=Hongguo TV Release`），两端 SHA-256 与各自清单一致，两份更新清单的 Ed25519 签名以配置公钥验签通过。发布细节与逐项未验见[门禁与发布记录](./history/2026-11-20/gate-and-release.md)。

- 2026-12-01 TV 包体（arm64 release，同一源码、同一工具链，仅改 Gradle 打包与诊断依赖）：APK 46.50 → 19.42 MiB；`libnsh.so` 从原样存储（42.72 MiB）改为压缩存储（17.21 MiB）；`classes.dex` 1.75 → 1.08 MiB，伞包移除后 `libsentry.so` 与 Kotlin stdlib 类消失。代价是安装后占用从 52.6 增至 71.6 MiB（APK＋安装器解压副本）。x86_64 debug 包同样下降（51.4 → 22.8 MiB）。两个 `.so` 的 `PT_LOAD` 对齐均为 `0x4000`，`zipalign -c -P 16 4` 与 `apksigner verify` 通过；安装后在 API 36 x86_64 模拟器冷启动渲染首页。**限制**：release 包只用本机自签测试证书验证，未走正式发行签名；arm64 包只在 x86_64 模拟器上经 NDK translation 启动，未经原生 arm64 设备运行（本机无法启动该 AVD），安装后占用数字取自 x86_64 debug 近邻包。

- Windows／Linux 实际安装、正式签名／公证／SBOM、无 Go 干净环境未完成；这些不阻塞 MVP，但也不得宣称两平台已支持。2026-11-22 接入两平台的工程门禁：ci.yml entry 在 windows-2025／ubuntu-24.04 跑桌面行为测试，release-preview 的 `windows-preview`／`linux-preview` 产出未签名预览 ZIP／归档；两者首次流水线运行与产物真机验收均未完成。
- **桌面发布流水线已扩到三平台（2026-11-24，仅源码改动，尚未跑过发布）**：`release-publish.yml` 的 `desktop` 改为 macOS／Windows／Linux 矩阵，各平台产 `<os>-<arch>` 命名的归档，由新增 `desktop-manifest` job 生成一份三平台 `latest.json`；新增 `tooling/src/desktop-archive.mjs` 按 `nsh-updater` 暂存规则复核归档（单一顶层目录、可执行文件、`nsh/app.json` 的应用 ID），preview 与 publish 共用。**证据只到工具层**：`update-manifest` 回归 7 项全部通过（本机装的是 NSH 0.6.1、仓库固定 0.6.0，固定版本那条断言只在把 `.nsh-version` 临时指向 0.6.1 时通过；已还原为 0.6.0，CI 装固定版本不受影响），`desktop-archive` 2 项通过；校验器对真实 `apps/desktop/.nsh/out/红果.tar.gz` 通过；用临时密钥对三平台归档（真实 Linux 包 + 合成的 macOS／Windows 包）跑通「生成记录 → 壳层签名 → 复验」，并确认删掉 Windows 平台键后即使签名正确仍被拒绝。**Windows runner 打包、三平台同时发布、Windows／Linux 真机安装与 N-1 → N 升级均未验，按平台限制记录；不宣称两平台已支持，也不阻塞 MVP。**
- **Linux x64 源码构建与打包已在本机 Ubuntu 26.04（GTK 4.22／WebKitGTK 6.0 2.52）通过**（2026-11-23）：`pnpm setup:workspace`、`pnpm check --target desktop`、`pnpm build --target desktop`、`pnpm package:desktop` 均退出码 0，产出 `apps/desktop/.nsh/out/红果` 与 `红果.tar.gz`；包内 `App` 的 `ldd` 无缺失库，启动后真实 GTK 窗口渲染出侧边栏与首页骨架，并在 `~/.local/share/dev.hongguo.desktop/` 建立 `guest.sqlite3`／`account.sqlite3`／`watch-statistics.sqlite3` 与媒体 lease 目录；`strace` 记录到 DNS 与多条 443 外连，说明 native core 的真实上游请求已发出。**限制：本机无 GTK 开发头文件，构建借用 `/tmp` 之外的隔离 sysroot（解包的 `libgtk-4-dev`／`libwebkitgtk-6.0-dev`／GStreamer dev 包）而非系统安装，因此该结论不等于「干净宿主按文档可构建」；安装包交互（桌面文件安装、启动器、N-1 升级）、真实数据能否在界面完成加载、以及窗口装饰仍未验收。**
- **桌面默认窗口尺寸此前缺失，本次修正**：`apps/desktop/nsh.json` 未配置 `"window"`，NSH 的 Linux 宿主回退到其内部 `390×844` 手机尺寸（`nsh-platform-linux-0.6.0/src/app.rs:207`），与 DESIGN「390px 窄窗口已退出产品范围／正式桌面按 1180×780、1440×1000 检查」冲突。已按 1180×780 写入 `window.defaultSize`，打包后 `app.json` 携带该值，X11 实测窗口尺寸由 390×844 变为 1180×780。**该尺寸只在 X11／XWayland 量化确认；GNOME Wayland 原生窗口未取得窗口几何证据。**
- **Linux 窗口无边框／阴影：0.6.1 未改变，且原先的 Yaru 归因被受控实验证伪**（Linux 平台限制，不阻塞 MVP）。`nsh-platform-linux` 的 `src/system.rs`（运行时改写 `gtk-application-prefer-dark-theme`／`gtk-interface-color-scheme` 处）在 0.6.0 与 0.6.1 之间 md5 一致；该 crate 两版唯一源码改动是 `src/native.rs` 的视频 `paused` 状态。0.6.1 打包后窗口仍报 `Theme parser error: Failed to import resource:///com/ubuntu/themes/Yaru/4.0/gtk.css`，`_GTK_FRAME_EXTENTS` 仍为 `25,25,25,25`。**该警告不影响装饰绘制**：PyGObject 探针执行与 NSH 相同的两个 `set_property`（报该警告）与不执行（不报）两种模式，其窗口 `xwd` 输出逐字节相同（450×387，md5 一致）。**真正待判的是合成器**：本机 X 会话 `_NET_WM_CM_S0` 为 `not found`（无合成器），16/24 位 `xwd` 的 25px 边距区读到纯黑且不含 alpha，因此**窗口装饰在本机仍未取得通过或失败的可靠视觉证据**。下一步：在带合成器环境（GNOME Wayland 原生会话或 Xvfb+picom）取 32 位 ARGB 截图判定，再决定是否需报 NSH 上游。
- **NSH 0.6.1 升级的影响面已逐项核查**（2026-11-23，本机 Ubuntu 26.04）：`.nsh-version`、`Cargo.toml` 三个 `nsh-*`、`tooling/tv-toolchain.json`（version+commit `2f51d86`）、CLI 与 `Cargo.lock` 五处一致。`Cargo.lock` 仅 8 个 `nsh-*` 包换版本号与 checksum，**无新增／删除包，第三方依赖未动**。`pnpm verify` 退出码 0：245 项 NSH 测试全过（web 75.6s／desktop 785.2s／tv 675.5s），`release:check` 返回 ok；`pnpm security` 退出码 0。`nsh-updater` 源码与 0.6.0 完全相同（仅 `Cargo.toml` 版本行），更新清单签名格式不变。**未验证／受影响项**：①本机无 `~/.nsh/runtime/android`，TV 打包与真机验证未做；②`packages/app/test/history-management.tsx:481` 那条仅为 TV 跳过的用例在 0.6.1 下**仍失败**（临时启用后 177/178，`id:history-fixture-detail-return` 5s 未出现；`active:true` 已能正确上报，但详情面板仍未切换），跳过标记保留；③Windows／Linux 真机安装与 N-1 升级仍未验。
- macOS 为 ad hoc 签名，无 Developer ID／公证，按已确认决定由用户手动放行；MVP 发行验收需在 macOS 真机上补齐签名路径。
- `v0.1.0` 的 tag 在功能分支上，不符合发布规范；`v0.1.1` 是第一个从 master 发布的版本。
- **N-1 → N 桌面升级已在真实宿主机通过**（2026-11-21，本机 `/Applications/红果.app`）：机器上原装 `0.1.0`（build 1），经应用内更新路径升级后 `Contents/Info.plist` 为 `0.1.1`（build 2），`updates/` 目录 mtime 与换入时刻一致（08:49），`update-expected-version` 回执已被启动流程消费（读一次即删，符合 `apps/desktop/native/src/updates.rs` 的 `confirm`），升级后的 `0.1.1` 新进程正常启动并成为活动窗口（pid 40300）。服务端侧同步核对：`releases/latest` 302 到 `v0.1.1`，`latest.json` 返回 version `0.1.1`、URL 与 sha256 均指向该 Release。**该结论只覆盖 macOS arm64 与应用内更新路径；强制终止后回执报「上次更新未完成」、立即重启失败后退出仍完成换入两条分支仍待补，Windows／Linux 升级按平台限制记录。**
- `release-signing` environment 保护为空，发布 job 不挂 environment；无 SBOM／provenance／NOTICE。

### 安全

2026-12-02：NSH 0.8 根依赖图的 `pnpm security` 通过（advisories／bans／licenses／sources 全 ok，pnpm audit 无已知漏洞）。已移除不再适用的 ttf-parser 与 curve25519-dalek 4 advisory 例外；chrono unmaintained 例外继续保留。官方图标包的许可证例外限定到精确版本；Longbridge Git 来源获准且由 lock 固定提交，重复版本警告仍保留。策略以 `tooling/deny.toml` 和[依赖检查](./dependencies/native-release-security.md)为准。

- `pnpm security` 只按根工作区跑 `cargo deny --locked --config tooling/deny.toml check`（`tooling/src/cli.mjs:357-360`，cwd 固定为仓库根），NSH 生成宿主锁文件（`apps/*/.nsh/rust/Cargo.lock`，含 bincode 1.3.3、syntect、two-face）不在其范围。
- 两条 advisory（chrono 0.4.45 RUSTSEC-2026-0543、ttf-parser 0.25.1 RUSTSEC-2026-0192）均无修复版本，到期 2027-02-28；根门禁按精确版本例外放行，`v0.1.0` 即在该策略下发布，宿主锁文件仍未纳入同一策略。
- 单独 `pnpm audit --audit-level moderate` 此前实测 exit 0（见[依赖检查](./dependencies/native-release-security.md)「尚未完成的验证」）；SBOM／provenance／NOTICE 与 Gitleaks 均未接入 `.github`（`grep -rIl` 为空）。

## 开放问题与下一步

| 问题                                 | 证据／影响                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | 下一步                                                                                                                                                                                                                                                 |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 原生 409／PLAYBACK_IDENTITY_MISMATCH | `desktop-native-2026-11-15T10-19-31Z/` 及 `account-live/public-media-probe-diagnostic-2026-11-15.log`                                                                                                                                                                                                                                                                                                                                                                                                                         | 保留身份校验；用已有诊断区分来源；后来的成功不解释旧失败                                                                                                                                                                                               |
| 真实详情／系列超时                   | 最新 Web 轮次 `2026-11-15T09-27-22-243Z/` 在管理后打开保留项详情超时                                                                                                                                                                                                                                                                                                                                                                                                                                                          | 最小复现并区分上游／产品／环境，针对受影响路径补验                                                                                                                                                                                                     |
| 真实播放间歇失败                     | `2026-11-15T08-21-31-073Z/` 和 `08-29-22-483Z/`，后者一次 UI 重试恢复但整轮仍失败                                                                                                                                                                                                                                                                                                                                                                                                                                             | 保留原始失败与安全诊断，单列恢复路径；不宣称稳定性通过                                                                                                                                                                                                 |
| 封面加载与 UI 证据不足               | 最新 Web 历史和失败详情仍有灰占位，原生错误页焦点仍在搜索框                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | 补实际成功加载与错误／重试焦点观察；不从 JSON 或静态图推断                                                                                                                                                                                             |
| E1／平台剩余流程                     | 当前通知变更任务除 4.3 外已完成；三端 NSH 检查／构建／测试及通知功能／UI 审查通过                                                                                                                                                                                                                                                                                                                                                                                                                                             | 按端补正式入口真实流程；账号通知 4.3 仍开放，不自动关闭 E1                                                                                                                                                                                             |
| 供应链与发行阻塞                     | 根 `pnpm security` 通过，但两条 advisory 无修复版本、宿主锁文件不在根图；Windows／Linux 无安装包                                                                                                                                                                                                                                                                                                                                                                                                                              | 按依赖责任处理并保留门禁；macOS 与 TV 模拟器的签名、安装与升级通道按 §9 矩阵验收；两平台桌面按平台限制记录                                                                                                                                             |
| Linux 窗口无边框／阴影               | 0.6.1 未修复（`system.rs` 与 0.6.0 逐字节相同）；Yaru 归因已被受控实验证伪；本机无合成器，装饰未取得可靠视觉证据                                                                                                                                                                                                                                                                                                                                                                                                              | 平台限制，不阻塞 MVP；如需支持该平台，在带合成器环境取 32 位 ARGB 截图后报 NSH 上游                                                                                                                                                                    |
| TV 套件 flaky，根因未定              | `apps/tv` 下 `nsh test`（headless）连跑四次得到 11／0／0／10 个失败。抓到的一次失败是 `Error: rowCoverSize is not defined` at `packages/app/src/pages/Following.tsx:367`，而该文件的 `import { rowCoverSize } from '../business-row'` 在第 7 行，模块本身是无依赖的纯函数。这两个文件当时都是**工作区里他人未提交的改动**（`M Following.tsx`、`?? business-row.ts`）。CI 上同批次还报 `no pressable view matches id:nav-history`，因为 TV 导航只有 `nav-home`／`nav-discover`／`nav-rank`／`nav-mine`，桌面才有 `nav-history` | 未修，且不该由本轮修：先确认 `business-row.ts` 提交后是否复现。若仍 flaky，再查打包器对新模块的加载顺序。`nav-history` 那 9 项是共享套件缺 target 分支，需逐项判定该走 TV 层级还是只在桌面跑                                                           |
| 本机 web target 编不了 TV crate      | `apps/tv` 下 `nsh test --target web` 必然失败，`mio` 报 `crate::sys::*` unresolved（`UdpSocket::from_raw_fd` 类型不符等 48 处）。`cargo build -p hongguo-tv-native`（host target）38s 通过，连编两次稳定，所以 `mio 1.2.5` 与锁版本都无罪。`nsh.json` 只有 `"rust": "native"`，NSH 生成的 web crate 无条件依赖该 crate，`native-bridge` → `http-api` → `tokio/net` 因此进了 wasm；NSH 没有按 target 限定依赖的配置项                                                                                                          | 无需修：`nsh test` 不带 `--target` 就是 headless，走 host 编译，TV 套件正常跑（196 项约 20s）。**不要用 `--target web` 跑 `apps/tv`**；`apps/harness` 的 web target 正常（`UiPreview.test.tsx` 3s 通过）。本机若报 `mio` 先查是否误加了 `--target web` |

### 在本机跑各端套件

| 端      | 命令                          | 说明                                                            |
| ------- | ----------------------------- | --------------------------------------------------------------- |
| harness | `cd apps/harness && nsh test` | headless；也可 `--target web`                                   |
| desktop | `cd apps/desktop && nsh test` | headless                                                        |
| TV      | `cd apps/tv && nsh test`      | headless，走 host target。**不要加 `--target web`**，见上一条   |
| 单文件  | `nsh test App.test.tsx`       | 只跑一个文件；与跑整个目录的结果不必一致，判断 flaky 要连跑多轮 |
| 并行度  | `nsh test -j 1`               | 默认按核数并行，每个文件一个引擎。限制并行度可排除资源竞争      |

`nsh test` 会先跑该目录 Rust crate 的 `cargo test`。`apps/tv` 首次编译约 40s，之后增量。CI 里 `nsh test` 前会先跑 `pnpm setup:runtime`，因为它直接跑测试、跳过了 `nsh check`／`build` 这两个本来会写 `runtime.generated.json` 的命令。

## 证据索引

下表指向保留的历史章节；artifact 在忽略目录中，换机器时可能不可用。缺失产物时保持证据不可复现／待补，不凭文字继承通过。

| 证据                                                                                                               | 来源与限制                                                                                                                       |
| ------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| [门禁与发布记录](./history/2026-11-20/gate-and-release.md)                                                         | 2026-11-20 工程门禁、master CI、首次发布产物实测与账号页构图评语；当前状态见本页矩阵                                             |
| [账号会话批次](./history/2026-11-15/account-session.md)                                                            | 真实扫码／同库恢复／退出的局部成功、账号历史整轮失败、游客公开路径与浅深色四图；工程门禁另记，不代证完整账号验收                 |
| [账号片库同步批次](./history/2026-11-15/account-library-sync.md)                                                   | 正常应用目录持久登录、真实云端历史及收藏往返已验；离线回归单列，播放、游客合并与平台视觉仍开放                                   |
| [账号追更批次](./history/2026-11-15/account-follow.md)                                                             | 固定协议、scope／凭证／失响应审查与正式共享入口；合成边界、真实只读及授权云写分开记账                                            |
| [账号更新提醒批次](./history/2026-11-16/account-notifications.md)                                                  | 真实来源协议与本机通知工程实现、三端 UI／状态回归；未替代正式账号变化、已读、重启和 owner 隔离验收                               |
| [账号预约批次](./history/2026-11-16/account-reservations.md)                                                       | 两组预约读取、item／series 身份、失败对账和共享 UI 的工程／源码审查；真实列表、云写、宿主和物理 TV 仍待验                        |
| [原生核心收尾审查](./history/2026-11-16/native-core-review.md)                                                     | C3.3 完整 verify、codegen、OpenSpec strict 与安全门禁结果；Desktop C3.2、物理 TV、安全发行仍待验                                 |
| [观看统计批次](./history/2026-11-16/account-watch-statistics.md)                                                   | 独立存储、真实 Player 采集、共享 History UI、完整 verify 和三端回归；真实播放、重启／重置和物理 TV 仍待验                        |
| [详情演员与相关作品批次](./history/2026-11-16/detail-actors-related.md)                                            | Web fixture 4/4、TV 输入适配 light/dark/1.3 通过；正式匿名 Web 因锁屏未进入搜索，不能代替真实验收                                |
| [排行榜与雷达统一设计批次](./history/2026-11-17/rankings-radar-unified-design.md)                                  | 原型桌面／TV 与产品端统一结构、macOS 宿主 radar 4／4 与 rankings 8／8、TV 视觉捕获 2／2；真实流程、物理 TV 与读屏仍未验          |
| [首页加载态统一批次](./history/2026-11-17/home-loading-unification.md)                                             | 静帧骨架状态模型、共享原语与 token、三端构建与组件回归；宿主 fixture 浅深色／TV 首屏 4／4；失败路径、读屏与正式宿主仍未验        |
| [返回动作文字化](./history/2026-12-08/back-button-quiet-text.md)                                                   | 2026-12-08 共享 `BackButton` 页头文字化；check／build 与 Web settings 套件通过；真实 macOS／TV 视觉与悬停待验                    |
| [设置页整页滚动](./history/2026-12-08/settings-page-scroll.md)                                                     | 2026-12-08 桌面设置页改由 `PageScroll` 承载整页；settings Web 套件与页头在滚动区断言通过；真实宿主滚动与视觉待验                 |
| [设置分类标签](./history/2026-12-08/settings-tabs.md)                                                              | 2026-12-08 桌面设置改为官方 line Tabs 单类内容；settings Web 套件通过；真实宿主标签吸顶、键盘与视觉待验                          |
| [设置页还原批次](./history/2026-11-17/settings-page.md)                                                            | 单列设置页与真实偏好、NSH Storage 持久化、当批源码三端套件与 Web／macOS／Android TV 模拟器截图；物理端、真实播放与签名升级仍待验 |
| [最新播放与最终工程检查](./history/2026-11-15/VALIDATION.md#实际播放进度确认--2026-11-15局部真实流程)              | Web 真实轮次失败、原生 409、一次原生诊断恢复、实际图像复核与最终 verify；诊断不算完整验收                                        |
| [播放状态与早期失败](./history/2026-11-15/VALIDATION.md#播放状态与原始失败诊断--2026-11-15真实复验未通过)          | 合成四态、搜索 504、只读准备 probe、磁盘不足和前序工程失败分开保留                                                               |
| [真实键盘管理](./history/2026-11-15/VALIDATION.md#e1-真实键盘取消与阅读锚点增量--2026-11-15仍为-713)               | 浅深各 10 段走完但发生播放重试，passed=false；合成长列表／锚点另记                                                               |
| [早期完整 Web 历史主链](./history/2026-11-15/VALIDATION.md#e1-chromium-真实主链终轮与清理复审--2026-11-15仍为-713) | 当轮 18 段真实流程与持久快照通过，仅对应其源码及范围，不能覆盖后来的失败                                                         |
| [详情真实流程](./history/2026-11-15/VALIDATION.md#真实数据验收标准与详情正向补验--2026-11-15)                      | 正式入口真实搜索／相关返回；演员、切季及平台边界分别保留                                                                         |
| [TV 独立真实业务](./history/2026-11-15/VALIDATION.md#c31--tv-原生官网观看与持久续播)                               | 固定 API34、当时 APK、无电脑 API／reverse、三组 watch18＋resume7 及 SQLite，含有限重试；非物理 TV                                |
| [旧工程／T0／迁移前结果](./history/2026-11-15/VALIDATION.md)                                                       | 只保留当时平台、入口、源码与数据来源，不能当作当前产品已验收                                                                     |
| [组件还原与覆盖](./design/component-implementation.md)                                                             | 当前公共实现及已知限制；逐轮审查从该页进入历史，不重复维护全局完成状态                                                           |

## 后续怎样更新

只更新受影响范围的状态与未验要点；一个结果只维护一处，不向 README、路线、每份设计交接同步长篇叙事。需要保留新完整运行记录时放在 `docs/history/` 的对应批次文件或忽略的 artifact，并从本页链接。证据关联源码身份、入口／包、真实／合成数据来源、平台、时间、操作、结果和限制。

产品／契约／共享控件／宿主变化后按影响更新适用证据；纯文档整理不重跑产品构建，也不改写 OpenSpec 任务或验收结论。下一开发批次遵循[实施路线](./implementation-roadmap.md)。
