# 首期功能台账

当前实现台账（2026-12-10）。验收要求见 [ENGINEERING §9](./ENGINEERING.md#9-安全测试与可观测性)，实际通过范围见本文「未验与阻塞」各节与「证据索引」。合成回归不计真实功能验收。

行为基线：固定外部提交 `de9712bf358dcbdf8a188e26cba711e3e5354e8a`（`aston314/hongguo-tv`）。Go 源码快照已于 2026-12-10 退役，上游指针均相对该提交的 `core/cmd/hongguotv/`。批次见[实施路线](./implementation-roadmap.md)，设计见[页面地图](./design/ui-map.md)。状态只代表新工作区，不继承原型或旧链路的成功。

状态取值：“待核对、待实现、已实现待真实验收、已验收、平台不适用”。任务勾选数不代表功能完成率。

MVP 验收宿主按 [ENGINEERING §9](./ENGINEERING.md#验收宿主矩阵)：桌面只认 macOS 真机，TV 只认 Android TV AVD 模拟器；TV 的 API／ABI 需记录，但 ABI 不作为通过门槛。物理电视（真实遥控、硬解、4K、overscan、观看距离）与 Windows／Linux 真机安装升级是平台限制，保留在证据里但不阻塞 MVP；各缺口小节仍照实写出这些未验事实。

MVP 的 macOS 发行包使用 ad hoc 签名，不要求开发者账号、Developer ID、公证或 stapling；首次启动由用户手动放行。ad hoc 包的安装、启动与更新仍须在 macOS 真机验收；Developer ID／公证／stapling 只作为后续增强，不阻塞 MVP。

基础 UI 正在迁移到官方 Longbridge（NSH 0.9.0）：重复基础组件与同名薄包装已删除，调用处使用官方 API；Web 两端 53/53 通过，TV 正式 APK 的真实搜索／播放／重启续播、已登录账号／收藏／同步、设置与系统 Gboard 方向／确认输入已验。中文 IME 候选、完整 TalkBack、macOS 已登录账号／持久偏好／前台播放与官方组件缺陷仍开放。兼容性与真实服务阻塞按子任务记录，其余工作继续推进。当前证据、上游弹层焦点／Select 禁用阻塞与宿主限制见 [功能台账](#基础组件还原)。

2026-11-26 起 Web 不再是产品端，原 `apps/web` 改名 `apps/harness`；本文与历史记录里的「Web 轮次」「Web fixture」「Web 套件」指的都是这个无头 Chromium 验收宿主，其源码、命令与产物路径按当时名称保留，向下按「宿主」读即可。

## 状态总览

| 功能／页面                     | 批次／端             | 状态                  | 证据                                                                                                                                                                                               |
| ------------------------------ | -------------------- | --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TV v4组件化重设计              | TV／共享组件         | 已实现待完整真实验收  | [设计](./design/tv-redesign.md)、[实施映射](../openspec/changes/compose-tv-v4-from-shared-components/design.md#实施映射与功能保留)、[当前验收](#tv-v4-组件化重设计)                                |
| 首页续播                       | A／三端              | 部分验收              | app/testing、[功能台账](#未验与阻塞)                                                                                                                                                               |
| 搜索／结果／追加               | A 首批、D 分页／三端 | 已实现待真实验收      | contracts/fixtures/catalog、app/testing                                                                                                                                                            |
| 联想／热搜／搜索历史           | D／三端              | 已实现待真实验收      | catalog suggestions fixtures、HTTP/native、Host／TV 验收                                                                                                                                           |
| 演员作品                       | D／三端              | 已实现待真实验收      | catalog actor-works fixture、HTTP/native、共享 Host／TV 验收                                                                                                                                       |
| 分类／筛选                     | D／三端              | 已实现待真实验收      | category-state／SourceControls／Host／TV 分类 fixture                                                                                                                                              |
| 加载／占位（共享 UI 状态）     | —／三端              | 已实现待真实验收      | [批次记录](./history/2026-11-17/home-loading-unification.md)、ui:test、宿主 fixture                                                                                                                |
| 表面阶梯／浮层／字体／图标     | A／桌面、TV          | 已验收（桌面宿主）    | [功能台账](#基础组件还原)；2026-12-03 Linux 桌面 1180／1440 浅深，TV 视觉矩阵另行记录；2026-12-09 Linux 窗口外壳（自绘最小化／最大化／关闭 + 八条缩放边）浅深真机复验，[功能台账](#desktop-native) |
| 排行榜（红果榜）               | D／三端              | 已实现待真实验收      | [批次记录](./history/2026-11-17/rankings-radar-unified-design.md)、rankings fixtures；2026-12-10 起不再提供榜单雷达                                                                                |
| 新剧／上新日历                 | D，预约写入 E／三端  | 部分验收              | calendar controller／Host／真实 HTTP 宿主／TV 输入适配                                                                                                                                             |
| 详情／选集／演员／相关         | A/D／三端            | 已实现待真实验收      | [详情演员与相关作品批次](./history/2026-11-16/detail-actors-related.md)、series-detail fixture                                                                                                     |
| 系列／季／自动下一季           | D／三端              | 已实现待真实验收      | seasons 状态／缓存／控件、HTTP Host／TV 验收                                                                                                                                                       |
| 播放／切集／进度／后台         | B／三端，C 原生      | 部分验收              | app playback/library、PlayerMediaHost、[功能台账](#未验与阻塞) B4b                                                                                                                                 |
| 倍速／音量／清晰度／全屏／偏好 | B/F／适用端          | 部分验收              | PlayerMediaHost；宿主上的暂停／seek／质量证据                                                                                                                                                      |
| 历史／续播／管理／清空         | A 展示、E 管理／三端 | 已实现待真实验收      | `crates/core/tests/library.rs`、app/testing、live-history-host                                                                                                                                     |
| 观看统计                       | E／三端              | 部分验收              | [观看统计批次](./history/2026-11-16/account-watch-statistics.md)                                                                                                                                   |
| 收藏                           | E／三端              | 已实现待完整验收      | [真实证据](./history/2026-11-15/account-library-sync.md)                                                                                                                                           |
| 追更                           | E／三端              | 已实现待真实验收      | [追更记录](./history/2026-11-15/account-follow.md)                                                                                                                                                 |
| 更新提醒                       | E／三端              | 已实现待真实验收      | [更新提醒批次](./history/2026-11-16/account-notifications.md)                                                                                                                                      |
| 预约                           | E／三端              | 已实现待真实验收      | [预约批次](./history/2026-11-16/account-reservations.md)                                                                                                                                           |
| 扫码／手机／验证               | E／三端              | 部分验收              | [真实证据](./history/2026-11-15/account-session.md)                                                                                                                                                |
| 我的账号页面构图               | E／桌面、TV          | 已实现待正式验收      | 四轮视觉复评（PASS 8.17）、三端 NSH 回归；[记录](./history/2026-11-20/gate-and-release.md)                                                                                                         |
| 恢复／退出／切号／同步／合并   | E／三端              | 已实现待真实验收      | [会话](./history/2026-11-15/account-session.md)、[同步证据](./history/2026-11-15/account-library-sync.md)                                                                                          |
| 设置／外观／播放偏好           | F／三端              | 部分验收              | [设置页批次](./history/2026-11-17/settings-page.md)                                                                                                                                                |
| 诊断／更新／版本／许可         | F/G／适用端          | 部分验收              | 共享更新状态回归 8／8；TV 模拟器弹窗验收 9／9（light/dark/large）；启动自动弹出真机待验                                                                                                            |
| Status Agent MCP               | 独立 VPS 服务        | 已实现待 VPS 真实验收 | 本地 Linux 正式入口真实六步检查与四个 MCP 工具通过；[状态与限制](#status-agent-mcp)                                                                                                                |
| TV 遥控／媒体键／返回／输入    | A 输入；B 播控／TV   | 部分验收              | T0Acceptance／BrowsingAcceptance／PlayerAcceptance；[功能台账](#tv-遥控媒体键返回输入)；模拟器覆盖，物理遥控为平台限制                                                                             |
| 原生业务 bridge／独立安装      | C／Desktop/TV        | 部分验收              | [原生收尾审查](./history/2026-11-16/native-core-review.md)、native-bridge／mixed tests                                                                                                             |
| 隔离／发行                     | G／各端              | 部分验收              | [门禁与发布记录](./history/2026-11-20/gate-and-release.md)、安全／安装／无 Go 构建；macOS 与 TV 模拟器为 MVP 验收端                                                                                |
| 刷剧／频道推荐                 | 不提供独立页面／三端 | 不提供                | contracts/fixtures/feed、feed_probe；旧 UI 证据仅作历史                                                                                                                                            |
| 社交能力                       | 不实施               | 不提供                | 仅保留源码事实与历史验证                                                                                                                                                                           |
| 离线下载／任务管理             | F／能力适用端        | 待核对                | 原行为、文件／离线读取／任务取消待核对                                                                                                                                                             |
| 支持／打赏／应用推荐           | 不实施／三端         | 不提供                | 用户排除；入口、信息页与未配置占位均已移除                                                                                                                                                         |
| TV 系统首页频道／外部卡片      | F／TV                | 待核对                | 真实 TV 系统能力待验                                                                                                                                                                               |

## 上游指针与状态所有者

供追溯使用；日常按状态与缺口判断，不需要读本表。

| 功能／页面                     | 上游行为指针                                                                                                | 状态所有者与契约                                                     |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| 首页续播                       | guest_history.go、ui/watching-return.js                                                                     | Rust library；app 导航                                               |
| 搜索／结果／追加               | search_web.go、search_web_test.go、ui/pagination.js                                                         | core catalog SearchResult；app 查询／锚点                            |
| 联想／热搜／搜索历史           | hongguo_client.go::SearchSuggestions、search_discovery.go、search_history.go                                | Rust catalog／history；app 草稿／读写队列                            |
| 演员作品                       | hongguo_client.go::ActorWorks、main.go::actorWorks、ui/app.js                                               | core catalog 演员身份／作品；app 导航                                |
| 分类／筛选                     | ui/search-discovery.js、ui/index.html                                                                       | core 查询语义；app 筛选                                              |
| 加载／占位（共享 UI 状态）     | 无上游页面指针（跨区域数据状态）                                                                            | app 区域状态判断；ui SkeletonBlock／SkeletonRegion                   |
| 排行榜（红果榜）               | lists.go::RankList、rank_badge.go                                                                           | Rust RankResult；app 动态选择／游标／来源                            |
| 新剧／上新日历                 | lists.go::NewSeries/SubscriptionList(calendar)、lists_test.go 独立游标                                      | Rust typed new/calendar；app 模式／日期／游标／来源                  |
| 详情／选集／演员／相关         | hongguo_client.go::SeriesDetail、search_web.go、ui/app.js::renderDetailActors                               | core 独立 SeriesDetail；app 选集／完整元数据／来源                   |
| 系列／季／自动下一季           | series_seasons.go、seasons.go、ui/next-season-hint.js                                                       | Rust 系列契约；app 浏览／媒体独立身份                                |
| 播放／切集／进度／后台         | player_actions.go、minireel_range.go、ui/playback-recovery.js                                               | core play／media；app playback session                               |
| 倍速／音量／清晰度／全屏／偏好 | ui/playback-settings.js、ui/playback-pointer.js                                                             | core 解析／偏好；app 播控／host                                      |
| 历史／续播／管理／清空         | guest_history.go、library.go、guest_history_test.go                                                         | Rust SQLite Library／HistoryChange                                   |
| 观看统计                       | watch_statistics.go、ui/watch-statistics.js                                                                 | Rust 独立 SQLite 按 owner／epoch 累计／重置；app Player 采集与展示   |
| 收藏                           | library.go、library_test.go、cloud_test.go                                                                  | core library／account；app 操作                                      |
| 追更                           | follow.go、follow_test.go                                                                                   | core account online follow；app 共享列表／详情                       |
| 更新提醒                       | crates/core/src/account/notifications.rs、packages/app/src/notifications-state.ts                           | core 按 owner 保存本机快照差异；app 共享控制器／列表                 |
| 预约                           | lists.go、lists_test.go、series_seasons.go                                                                  | core account；共享日历／季入口／预约列表                             |
| 扫码／手机／验证               | account_qr.go、account_phone.go、account_mfa_regression_test.go                                             | core 凭据／会话；共享 Dialog 表单                                    |
| 我的账号页面构图               | 原型 desktop.html／tv.html 账号页、账号页组件拆分 app/pages/account                                         | app/pages/account（身份卡、内容卡、片库区、登录弹窗）＋ ui/ActionRow |
| 恢复／退出／切号／同步／合并   | account.go、cloud.go、guest_history.go、cloud_test.go                                                       | core 私有会话／owner 库；TSX 原子切换                                |
| 设置／外观／播放偏好           | packages/app/src/settings.ts、pages/SettingsPage.tsx＋pages/settings/*、packages/ui/src/settings-row.tsx 等 | NSH Storage 本机偏好；页面状态归 app                                 |
| 诊断／更新／版本／许可         | playback_diagnostics.go、ui/updates.js、ui/third-party-licenses.txt                                         | core／host；app 状态                                                 |
| TV 遥控／媒体键／返回／输入    | ui/numeric-keypad.js、ui/number-input.js、ui/index.html                                                     | Android TvRemote／app 导航                                           |
| 原生业务 bridge／独立安装      | runtime.go 仅行为对照                                                                                       | native-bridge→core；host 生命周期                                    |
| 隔离／发行                     | 上游仅行为参考，遵守本项目 ENGINEERING                                                                      | 会话隔离；签名／升级 host                                            |
| 刷剧／频道推荐                 | lists.go::Recommendations/parseFeedDramas、discussion_test.go、ui/app.js                                    | Rust FeedResult 核心保留；app 刷剧状态、页面及播放器嵌入分支移除     |
| 社交能力                       | discussion.go、video_likes.go、hongguo_client.go::SeriesDetail、ui/index.html                               | 上游存在；本产品不消费                                               |
| 离线下载／任务管理             | README.md 范围声明；minireel.go 与 ui/episode-prefetch-settings.js 仅证明缓存预取                           | 离线契约与状态所有者未确认                                           |
| 支持／打赏／应用推荐           | ui/recommended-apps.js、ui/index.html                                                                       | 不消费；用户排除                                                     |
| TV 系统首页频道／外部卡片      | ui/index.html、上游 Android 宿主（待专项定位）                                                              | Android adapter；app 带来源路由                                      |

## 状态更新规则

真实／合成、入口／平台和源码范围按[工程验收标准](./ENGINEERING.md#9-安全测试与可观测性)分别判断；验证结果及开放失败只维护在本文「未验与阻塞」。

每次只更新受影响行的当前实现／缺口与证据入口，不追加日期进度。共享控件归 ui，业务归 app，持久状态归 Rust；设计与 API 链接其唯一来源。历史阶段记录见[台账快照](./history/2026-11-15/feature-ledger.md)，不能覆盖表中当前状态。

## 未验与阻塞

### 工程门禁

当前使用 NSH 0.9.0（`24aaed6`），升级改动为分支 `feat/nsh-0.9-design-system`（PR #85，基于 `master` `bdc9b78`）。2026-12-10 `pnpm verify` 有一次退出 0 的记录：格式、Oxlint、包边界、契约与设计生成、三端 check／build 通过；业务 harness 5/5、Desktop 247 项（118 通过／129 跳过）、TV 196 项（103 通过／93 跳过）；`pnpm release check` 返回 `0.1.9` build 10。手写组件迁移补齐后按阶段分次复跑（日志在 `artifacts/ui-migration-2026-12-10/`），未再单次跑完 verify（本机内存不足），分阶段结果见[兼容性记录](../openspec/changes/adopt-nsh-longbridge-design-system/compatibility.md)。2026-12-11 复跑 `pnpm security` 退出 0：Rust `cargo deny` 与 JS `pnpm audit --audit-level moderate` 均无已知问题（此前 `apps/site` 的 `css-what` 告警不再复现）；`nsh-testing 0.9.0` 的 wasm 编译缺陷（`Screen::chain` 仅非 wasm 编译）使任何 Web 宿主（`ui:preview` 与 `ui:test --target web`）在 0.9.0 下都无法构建，已用根 `.cargo/config.toml` 把 crates.io `nsh-*` 全量 pin 到上游未发布修复 `4a665bc`（#5115）解除，`ui:preview` 实测启动并 HTTP 200，`ui:test` 复跑通过（83 项：39 通过／0 失败／44 跳过）；headless 行为套件不受影响。版本、命令与阻塞见[兼容性记录](../openspec/changes/adopt-nsh-longbridge-design-system/compatibility.md)；升级前的 0.8.1 门禁与 Web 完整回归 53/53 只覆盖对应旧源码。

2026-12-04 的旧源码（稳定 HEAD `bf6e67c0a` 加工作树）曾在三端业务各失败 1 项，均为官方 AlertDialog 默认取消焦点；2026-12-07 的 `onOpen` 焦点回落后，当前业务确认流程通过。官方裸组件 probe（AlertDialog 默认焦点、Select 禁用后提交、Web DataTable 焦点）仍失败，不能据此宣称上游缺陷已修复；版本、复现与边界见[兼容性记录](../openspec/changes/adopt-nsh-longbridge-design-system/compatibility.md)。0.8.0 及更早结果只覆盖对应源码。

- Rust 显式联网 probe 跳过 1 项，headless 有 warning。
- 门禁只覆盖本机工作树的根工作区，不含签名、安装、升级与真实流程。

### 验收宿主内容发现／详情

`apps/harness` 在 macOS 图形宿主及 Chromium 的部分真实搜索、详情／相关返回已有证据；演员／相关共享页面 fixture 4/4 通过。TV 正式入口已观察真实中文查询、追加分页、故障注入重试与第二页精确来源恢复（x86_64 模拟器浅／深各 76／76），见 [功能台账](#tv-v4-组件化重设计)；TV 模拟器不限制 ABI，官网 core probe 不代替正式入口验收。

- 联想／热搜／搜索历史：共享联想、三种动作、防抖／组合输入与 100／80 字／UTF16 边界已接，三端 fixture 通过；人工 IME 与辅助技术待验。
- 分类／筛选：三维分类 UI 与分页／来源／清除、动态选项、键盘有合成回归，TV 正式入口已有真实筛选与恢复证据（浅／深各 25／25）；完整真实分页与关键词组合仍开放。
- 演员作品：共享作品 UI 已实现待真实验收；82 项虚拟列表、精确来源与较新用户焦点通过 fixture；非官网演员页 UI 与全网全集待验。
- 完整分类／分页／榜单／日历／推荐、真实切季／自动续季等逐项待验。

### 验收宿主真实播放

最新 Chromium 浅色三次真实播放有进度增长，暂停稳定、恢复增长，季状态同步。当前源码的无头 Chromium 播放器宿主回归（`player-host.mjs web` 2／2、`player-media-host.mjs web` 1／1）与 TV `PlayerAcceptance` 32／32 × 浅／深／130%／200% 是宿主回归与视觉证据。

- 后续详情／系列超时使整轮失败，深色与后续清空未执行；播放稳定性与真实后台未关闭，也不等于真实官网播放、macOS 交互全屏或真实账号流程。

### 取源协议（跨端共享 Rust core）

可靠目录路径为 `POST /novel/player/multi_video_detail/v1`；官网 3 集预览时用独立匿名身份补全数字目录，只接受身份一致、集数完整、`vid_index` 连续、数字 VID 唯一的目录，再保留官网元数据。`playback_probe --live` 对「重生」「甜宠」「逆袭」「穿越」四个真实入口均取得模型并准备出 HEVC 媒体；正式 `GET /api/v1/play/info` 返回 `ok:true`，媒体代理 Range 为 `206` + `video/mp4`，`ffprobe` 与 `ffmpeg -f null` 全片解码无错误。

- 修复前同一入口在「重生」上 9 路来源全部 `PLAYBACK_SOURCE_EMPTY`；`video_tab` 修复后仍为空，取得模型的是 v5，不能外推到其它来源。
- 这是取源与媒体准备证据，不视为各宿主播放器首帧／进度／暂停恢复或硬解通过；硬解与物理设备限制单列。
- `play/info` 冷启动（身份未就绪）首次曾 504，重试才成功，不能据此宣称稳定。官网网页播放器仍被登录弹窗阻止；`fallback-play-info` 只是公开兜底，不是 App 正式播放链路。
- 取源已新增 [Mobile-v5 链路](./playback-v5.md)（独立身份槽，确认 HTTP 200 空正文时轮换一次）。

### Desktop native

MVP 桌面验收平台为 macOS 真机（见 [ENGINEERING §9](./ENGINEERING.md#验收宿主矩阵)），以下 Linux 记录作为平台限制保留，不阻塞 MVP。

2026-12-09 当前源码 `be61550d2`：正式桌面入口（包内 Rust、真实上游）在 macOS 完成只读浏览（首页、搜索“重生”、详情、返回重开、排行榜、日历、设置、账号、观看记录）和游客真实播放（第 1 集 3→6 秒、暂停 6→6、恢复 8 秒、seek 8→18 秒、下一集重新起播 3 秒、同会话记录“看到 00:08”）。账号页显示“还未登录”，没有登录、云写或游客合并。全屏进入后画面仍在但进度停在 00:18，三十秒内不推进，和 2026-12-05 的观察一致；重启续播、清晰度切换、后台、长播和真实失败恢复仍未验。命令、截图与限制见[本轮记录](./history/2026-12-09/macos-live-playback.md)。

2026-12-11 已定位并修复全屏停播：全屏过渡期间 NSH 会短暂报告 `background`，但窗口同时为 `fullScreen`、可见且有焦点；播放器误把它当成真实后台并暂停。修复增加模式切换保护窗，只有窗口真实失焦或进入后台才暂停。macOS 真机窗口与本地真实媒体探针已验证全屏进度 3→6 秒、退出后继续到 10 秒，后台释放回归仍通过。屏幕解锁后，正式入口线上剧目探针通过：全屏 `00:06→00:12`、退出后继续到约 `00:16`；真实清晰度列表含 `360P/480P/540P/720P/1080P`，选择 `720P` 后进度继续到约 `00:19`，无播放错误。另用真实窗口焦点验证：切到 Finder 后进度停在 `00:04` 并显示“播放”，切回后手动恢复至 `00:06`，无失败。证据见[全屏修复记录](./history/2026-12-11/macos-fullscreen-playback.md)与[窗口失焦记录](./history/2026-12-11/macos-background-playback.md)。

2026-12-11 正式安装包 `0.1.10`（ad hoc）完成 macOS 真机优雅退出重启续播：详情页从约 `00:44` 起播并推进到 `01:16`，`Cmd+Q` 后本地记录保留第 2 集 `76.0` 秒；重新打开并切到前台后，首页续播卡恢复 `第 2 集 · 01:16`，点击继续从 `01:16` 起播到 `01:18`，随后窗口失焦按策略暂停。记录见[重启续播验收](./history/2026-12-11/macos-live-restart-resume.md)。

2026-12-11 正式安装包 `0.1.10` 完成 macOS 真机 10 分钟连续播放：从第 2 集 `01:20` 起播，5 分钟后到第 4 集 `00:12`，10 分钟后到第 5 集 `02:33 / 02:34`，期间自动完成第 2 → 3 → 4 → 5 集切集，无“播放遇到问题”；结束时的暂停来自窗口失焦策略。本地进度写为第 5 集 `153.69` 秒，`sync_outbox` 随后清空并推进 `last_sync`。记录见[长播验收](./history/2026-12-11/macos-long-playback.md)。

此前同账号同剧实际播放 8→87 秒、暂停后恢复至 160 秒，SQLite 进度和同步 ACK 已观察。

- 旧 409 仍未解释，首帧截图／远端原始进度回读未验。
- 完整管理、最小化／隐藏后的媒体释放、30 分钟以上长播、强杀重启续播和失败恢复继续待验；10 分钟连续播放与自动切集、全屏、线上清晰度切换、窗口失焦暂停／恢复和正常退出重启续播已在 macOS 真机通过。
- 开箱详情／选集与播放本身未在 0.8.1 复验；长播、切集、后台、硬解均未验。
- **NSH Linux `lifecycle()` 平台缺陷已随 0.8.1 修复**（0.7.1／0.7.2 仍恒报 `background`，当前 `.nsh-version` 为 0.9.0），并已于 2026-12-09 在真机 Linux 宿主（Ubuntu GNOME，Wayland，`GDK_BACKEND=x11`）复验：真实入口数据页不再停在骨架屏，`app.texts()` 返回真实产品文案。macOS 按整个应用计算不受影响，Windows 有同类缺陷（[#3287](https://github.com/longbridge/nsh/issues/3287)）。定位过程见[平台限制排查归档](./history/2026-11-27/linux-platform-limits.md)。
- **Linux 隐藏标题栏时 GTK 窗口按钮在浅色下不可见**（[#3381](https://github.com/longbridge/nsh/issues/3381)，浅色对比度 1.05:1）；修复 PR 已合入上游 `main`，不在 0.8.1。**Linux 的 GTK 窗口按钮尺寸与间距不可由应用调整**（[#4927](https://github.com/longbridge/nsh/issues/4927)，已关闭 Done），因此 Linux 改为无边框窗口（运行时 `frame: "none"` 且 `titleBar.style` 报 `default`，NSH 走 `show_header` 移除 GTK 覆盖层）并由应用自绘最小化／最大化／关闭与八条缩放边，macOS／Windows 仍保留原生控件。无边框同时移除了 GTK CSD 的阴影、圆角与缩放边；应用现在在 Linux／Web 最外缘绘制 1 point `border` token 边补足可见轮廓（全屏不绘）。上游 [#5412](https://github.com/longbridge/nsh/issues/5412) 提案 `titleBar.controls: "app"`，在保留 CSD 的同时关闭 GTK overlay 控件；发布后按活跃 OpenSpec `desktop-window-chrome` 任务 6.2 迁回官方 frame，并删除自绘边界与缩放边。实现与复验状态见该变更。

2026-12-09 Linux 窗口外壳真机复验（NSH 0.8.1，`nsh test apps/desktop/.nsh/WindowChromeHost.test.tsx --target linux`）：浅深两组 **2 passed 0 failed**。自绘控件行 `id:window-controls`（浅深几何一致）与八条 `window-resize-*` 手柄齐备，与栏面对比度浅色 6.6:1／18.1:1／19.0:1、深色 7.3:1／14.6:1／15.4:1，右上角无 GTK 原生控件残留，窗口不再报告 `_GTK_FRAME_EXTENTS`；EWMH 驱动 `normal` 1180×780 → `maximized` 1863×1048 → `fullScreen` 1920×1080（手柄与控件行消失，符合设计）。截图 `artifacts/window-chrome/2026-12-09/chrome-{light,dark}.png`。同时复验 `lifecycle()`：数据页不停在骨架屏。

2026-12-11 Linux 窗口边缘复验（NSH 0.9.0，同一真实入口与命令）：浅深两组 **2 passed 0 failed**。`id:window-edge` 在两种主题下均为 `{x:0,y:0,width:1180,height:780}`，八条 `window-resize-*` 手柄几何不变；像素采样最外圈为 `#e5e5e5`（浅色）与 `#2f2f2f`／`#353535`（深色），证明 1 point `border` token 边实际绘制在最外缘。截图 `artifacts/window-chrome/2026-12-11/chrome-{light,dark}.png`。Web 共享套件同项 **1 passed 0 failed**，边缘填满 1180×780；Web 宿主浅深截图（fixture 数据）为 `artifacts/window-chrome/2026-12-11/web-{light,dark}.png`。未验：真实鼠标在 1px 边上的按压穿透（该边 `pointerEvents: "none"`；本机仍不能注入指针）。

- 限制：本机无可注入指针的工具。`nsh test --target linux` 的 `input::simulate` 不走平台窗口路径；`xdotool`（XTest）合成指针在本会话不投递给应用。因此**按下到达平台窗口按钮处理（任务 5.1）与每条边的实际缩放拖拽（5.2／5.3）仍需真鼠标人工确认**，本轮不记通过。

### TV native

TV 的 MVP 验收宿主为 Android TV AVD 模拟器，API／ABI 需记录、但不作为通过条件；物理电视相关项记为平台限制。C3.1 的固定 API34 模拟器三组真实观看／切集／后台／重启续播有证据。

- 仅对应当时 APK 和所列操作；当前包完整新功能／E1 主链、纯遥控全流程／长播未验。
- 原生业务 bridge／独立安装：默认原生入口、写队列关闭与显式 preview 已接，独立 T0 安装包在 x86_64 模拟器浅深各 13／13、bridge 1／1，C3.3 工程门禁与 strict 已完成；macOS 实际宿主与安全仍待验。
- 物理电视上的真实遥控、硬解、4K、overscan 与观看距离未验，按平台限制记录，不阻塞 MVP。

### TV 遥控／媒体键／返回／输入

A 浏览基线保留；B4c 生产 APK 的 DPAD／媒体键／硬件 Escape 已接，模拟器覆盖（`T0Acceptance`／`BrowsingAcceptance`／`PlayerAcceptance`）；物理遥控为平台限制，不阻塞 MVP。

### TV v4 组件化重设计

2026-12-09 TV 字号与控件契约恢复（rebase 前源码）。`DESIGN.md` 新增 `red-typography-tv`／`red-tv`，生成 `theme.tv.json`：导航 18／高 40、片名 14、辅助 12、区块 18、重点 28，控件 32／36／40，图标 16／18／20；顶部导航改用 `lg` 按钮和 18 标签，其余控件文字保持官方 14。设计生成检查、TV check／build／package 通过；tooling 258/258；TV native 195 项中 103 通过、92 跳过、0 失败（含 layout-contract 2/2）；Web 深色整页扫描 1/1，浅色轮在本机 Chrome SIGBUS 未执行。API34 arm64、1920×1080、density 320 的本地 debug APK 使用真实目录与本机观看记录核对首页、找剧、榜单、我的，截图见 `artifacts/ui/tv-type-compare/android/final-tv-*.png`。限制：Preview 套件本机 Chrome SIGBUS，未证明预览工具栏；130%／200% 字号、物理电视、读屏与真实播放流程未在本轮复验。

2026-12-09 TV 规范审计修复（rebase 前源码）。`back-button` 透明悬停色改用 `token('cinema-transparent')`；详情开始观看、关注、收藏、预约、刷新、Sheet 折叠行、搜索建议行和“新剧”图标按控件档位取尺寸；商业行、提醒、详情、日历、海报和骨架间距归到 `space()` 或角色行高。三端 check／build、fmt、lint 通过；tooling 258/258；TV native 195 项 103 通过／92 跳过／0 失败。修复后 Web Pages-dark 整页 1/1，Pages-light 在本机 Chrome SIGBUS 未执行；API34 arm64 正式 debug APK 实拍首页与详情见 `artifacts/ui/tv-type-compare/android/final-audit-*.png`。桌面商业行外间距由 20 收到 16，未在本轮做桌面视觉复验；130%／200%、物理电视、读屏与真实播放仍未复验。

2026-12-09 TV 焦点语言（当前工作树，未提交）。焦点改为控件自身变化：`tvFocusClass(role)` 为按钮、图标、chip、行、键盘、播放器、输入框提供 `focus:`（Web TV 预览同）填充／底片／放大；海报由 `PosterCard` 的 `focused` 信号给封面贴边描边并轻抬 1.05，标题不缩放；`TvRemote` 不再给 Button、EditText、range 和 CompoundButton 画环，海报也交给 CSS，仅保留续看／分屏／阅读停靠点的原生提示。二元设置改为 `SettingsToggleRow`：整行 Button 承担 switch 焦点和 checked 语义，右侧官方 Switch `focusable=false` 只做状态指示，确认键切换；桌面仍使用官方 Switch。`pnpm check --target tv` 通过，debug APK 打包通过（SHA256 `ccbec60643fe0017ba69881dd9b8355555919b4d0b9d9b51e938084d23668ac5`）。API34 arm64、1920×1080、density 320 真实宿主核对：首页主按钮放大、集数格填充且选中与焦点分离、我的行整行底片、搜索输入框自身加粗边界、播放器“选集”白底反色、海报贴边描边＋轻抬且标题不动、设置分类行底片、整行 Switch 行底片且确认键切换；浅色和深色各留一张设置行截图，见忽略的 `artifacts/ui/tv-focus-2026-12-09/`。原生 `native-business settings` 16/16 通过。TV settings Web 套件 8 项 7 通过、0 失败、1 跳过；desktop 10 项 9 通过、0 失败、1 跳过（跳过为既有失败保存/重试路径）。限制：键盘键因 Gboard 占用未复验；播放器进度条因无媒体未复验；未跑完整 `pnpm verify`／Web 全量 UI 回归，物理电视 3 米、TalkBack、减少动态未验。构建时固定 NSH git 源不可达，临时使用本机缓存的 0.8.1 crates.io 和本地 Longbridge 源完成 check／package，随后已恢复 `.cargo/config.toml` 与 `Cargo.lock`；因此这次 check／package 不能当作官方锁定源的门禁通过，锁定源构建仍待 GitHub 可达后复跑。

精选、顶部导航、找剧与上新、续看横卡、横排海报铺满、桌面滚动续载与 TV 方向键预取已完成 Web 与 API34 arm64 真机核对。三端 check／build、lint、设计生成校验、TV 资源测试通过；API34 arm64 正式／本地 debug APK 以真实目录与本机观看记录核对浅深色、默认与 130% 字号顶部几何、返回来源与遥控聚焦，设置回归 96/96。Web 预览与整页套件使用合成数据。

- 开放：上游真实 `/play/info` 在正式入口曾播放失败，未取得首帧；账号写读仅覆盖局部；完整 TalkBack 播报与遍历、其他 IME、逐帧动效未验；物理电视、200% 字号、读屏与真实播放未复验；4K 输出与物理设备按平台限制记录。
- 2026-12-11 API34 arm64／1920×1080／density 320：200% 浅深首页、单集真实播放、暂停／恢复、非零本地检查点恢复与播放设置展示取得部分证据；后续同集时间从 `01:37` 回到 `01:10` 原因未明，自动切集和长播未通过。AVD 启动时已清空数据，本批不含已登录验收。真实搜索失败，同机接口请求 HTTP `444` 支持上游限制判断。图库初始焦点与等待态已修复，合成组件套件首个 100% 浅色 profile 最多 20 项 PASS 后触发 120 秒总超时，清理后才出现 UiAutomation 断连；六档全量未通过，严格截图断言保留。详见[记录与限制](./history/2026-12-11/tv-200-percent-live.md)。
- 2026-12-09 当前源码 `be61550d2` 的 `native-business watch` 在固定 API34 arm64 浅色／深色／130% 各 18/18；自动 resume 旧断言因 APK 文案过期失败，当前宿主手工续播通过；TalkBack 语义 12/12，实际语音与完整遍历、深色／大字 resume、长播和中文 IME 候选未验。命令、APK SHA、截图与限制见[本轮记录](./history/2026-12-09/tv-native-business.md)。
- 逐项设备读数与排查过程见[验收详情归档](./history/2026-11-27/tv-v4-acceptance-detail.md)。

### 游客历史 E1

管理实现与写屏障已接；共享 History 管理回归 headless 25／25 通过（唯一跳过项是 TV 目标的 `detail return restores…`，原因与替代覆盖见[功能台账](./feature-ledger.md)）；冻结源码 `pnpm verify` 通过；验收宿主有真实记录、取消／单删／所选删／清空、部分跨重启证据；真实键盘管理有局部证据。

- 管理切片当前 12／13；后续运行的播放错误和详情超时保留。
- 完整真实焦点／长列表／后台、Desktop native／当前 TV 包未整体验收。

### 桌面发现页与公共外框

发现页与公共标题栏／侧栏／内容容器视觉调整已完成，待用户确认后再继续下一页：标题栏收到 48、侧栏行距与账号入口按 token 对齐，桌面片库在 900／1057／1440 宽度为四／五／七列。macOS 原生标题栏与整页浅深矩阵、桌面 Web 整页扫描通过；账户与片库多用合成数据。

- 真实播放、读屏、系统大字号、VoiceOver 与 TV 原生未复验；1440 宽度部分整页扫描曾超时。

### 桌面找剧与搜索

找剧占位列宽、错误 Toast、筛选与分页重试、搜索联想已接并有三端 check／build 与 macOS／Web 定向证据；真实数据 Web 预览已加载目录并切换至漫剧。

- 顶部放大镜与回车承担不同动作（输入后点击放大镜只交还焦点）待确认，界面出现 CDN 封面回退；正式 macOS 真实数据流程、VoiceOver、系统大字号和 TV 原生未复验。

### 桌面上新日历

macOS 图形宿主在 1180×780 与 1440×1000 浅深 4/4 通过；桌面 headless 日历／返回／预约 13/13、日期控件 4/4；正式 macOS 入口已用真实排期核对进入详情、返回原卡片、长公告与日期居中。

- 2026-12-10 桌面改为整页滚动并在接近页底时自动续页，列表末尾只保留失败或稀疏页的重试；TV 保持独立滚动车道。headless 桌面与 TV 各 10/10、HTTP terminal 8/8 通过。
- 2026-12-10 桌面日期条改为固定月份块加日号、等宽日期格，去掉常驻滚动条；下方日期行改为单行章节字号，模式切换改用官方 Tabs default 分段控件。headless 桌面与 TV 各 10/10、日期控件与日历 UI 回归通过；正式 live 预览在 1180 用真实 15 日期观察月份块单行、日期格 56×44、选中今天实底和官方分段切换，与参考设计稿在逻辑尺寸上对齐。
- Web 图形宿主 20/24：主流程与自动续页通过，`virtualized offscreen detail and cached date/mode scroll anchors` 四档失败——整页滚动后源卡片焦点与日期切换的缓存锚点没有稳定恢复。该场景待修，不能算桌面深度返回通过。
- 真实账号预约写入、系统大字号、读屏和 TV 原生待复验；其他平台完整流程、全天遍历及跨 owner／季预约仍开放。

### 桌面观看记录

桌面 headless 记录与收藏管理 25/25、统计来源焦点 1/1、日历回归 13/13（共 39/39）；macOS 图形宿主两档窗口合成用例 2/2。正式 macOS 入口用真实账号只读核对观看记录、进度和统计空周期。首页续播入口与宿主上的官网播放／重启续播已通过；2026-12-11 正式安装包正常退出重启后，首页卡片恢复第 2 集 `01:16`，点击继续从 `01:16` 起播到 `01:18`，详见[重启续播验收](./history/2026-12-11/macos-live-restart-resume.md)。强杀重启仍待观察。

- 真实账号的删除和统计重置待验；确认弹窗仍有 Longbridge 既有诊断警告。

### 桌面追更

追更定向回归桌面 13/13、TV 15/15；macOS 图形宿主合成场景 2/2、Chrome for Testing 键盘补验 2/2。正式入口读取真实账号，追更列表为空。

- 真实账号追更写入、系统大字号、读屏和 TV 原生待验。

### 桌面更新提醒

桌面和 TV 通知状态回归各 6/6；macOS 图形宿主合成场景 2/2、Chrome for Testing 键盘补验 2/2。正式入口读取真实账号，提醒列表为空。

- 真实账号已读写入、原生键盘、系统大字号、读屏和 TV 原生待验。

### 桌面我的账号

macOS 图形宿主合成场景 2/2（含游客页、扫码状态、短信二次验证、已登录同步入口、合并确认及 Escape 取消）；桌面账号定向回归 10/11、TV 11/12，两端唯一失败均为 Longbridge 已知的合并确认默认取消焦点。正式 macOS 入口只读核对已登录身份、同步状态、预约入口和返回。

- 2026-12-10 v0.1.9 正式 macOS 入口真实账号退出后重新登录，身份行显示真实昵称与头像，本机会话写入阅读接口返回的 `name`／`avatar`。升级前保存的会话不会在启动时刷新资料，仍显示 Passport 占位名和无头像，需要重新登录。
- 真实扫码、短信登录、同步或合并写入以及系统大字号和读屏未复验。

### 桌面预约

桌面与 TV 预约回归各 15/15；macOS 图形宿主合成场景 2/2 与 Chrome for Testing 键盘补验通过。正式入口读取真实账号，待上线和已上线列表均为空。

- 真实账号写入、系统大字号、读屏和 TV 原生未复验。

### 桌面设置

桌面设置 9/9、TV 设置 8/8 和更新相关定向回归 9/9；macOS 图形宿主合成场景 2/2、键盘补验通过。正式 macOS 入口已只读核对主题、播放偏好、更新区和返回。

- 真实下载与安装、系统大字号和读屏未复验。

### 桌面剧集详情

macOS 正式入口已核对详情、集数区间菜单与返回日历重开；演员作品、相关剧、切季和返回浏览器 4/4、macOS 两档浅深通过，桌面详情定向 20/20、选季 3/3、预约 7/7；600×780 窄窗长简介展开／收起补验 1/1。

- 真实播放、账号写入、系统大字号、读屏和 TV 原生未复验。
- 共享切季／严格紧邻后继已接，浏览隔离、迟到取消、同季确认与来源恢复有合成回归；TV 隔离适配层 details／mismatch／player-browse 四档字级通过，播放器面板紧凑季 chips 以 `player-season-*` 驱动；正式入口真实切季／自动续季待验收，账号预约仍开放。

### 桌面演员作品

macOS 图形宿主 4/4（详情、演员作品末项、键盘返回）与三行折叠／展开补验通过；真实数据 Web 预览已进入演员作品列表。

- 真实头像和封面仍待 macOS 正式入口复验。

### 桌面播放器

macOS 与 Web 播放器布局及错误恢复各 2/2；窗口模式沿用公共外壳，影院黑色只留在媒体画面，安静观看默认关闭且状态持久化。正式 macOS 入口已用真实剧集出画、暂停稳定、打开关闭倍速菜单后返回。

- 全屏只有窗口模式：宿主 `window` 不可用且 NSH 生成类型无元素级全屏 API（`apps/harness/.nsh/types/nsh/desktop.d.ts:564`），故不渲染常禁用的全屏按钮；退出全屏（按钮或宿主 Escape）后焦点回到触发器。
- 真实片源全屏连续播放与清晰度切换已在 macOS 真机通过；读屏与 TV 原生未复验，曾遇真实取源返回 `UNSUPPORTED_CONTENT_TYPE` 显示播放失败。

### 基础组件／还原

基础组件已直接使用锁定 Longbridge（`a430e34f`，NSH 0.9.0），重复基础组件与同名薄包装删除，调用处使用官方 API；手写 `Notice`／`InlineStatus` 改由官方 `Alert`／`AlertTitle`／`AlertDescription`／`AlertAction` 组合（等待态用官方 `Spinner`），`SidePanel` 改由官方 `Sheet` 组合，`Empty`／`Accordion` 已是官方组件，`Disclosure` 改为官方 `Accordion` 上的单节组合；保留现有大布局与登录空态。整体迁移未完成、未归档，任务 5.2／5.3／5.4 保持部分验收。

- Web 宿主（`pnpm ui:test`，desktop＋tv，生产 TSX 与合成数据）：headless 业务套件 `83 tests: 39 passed, 0 failed, 44 skipped`；生产页面截图 desktop 71 张、tv 57 张，`failures: []`；截图与清单在 `artifacts/ui/web/{desktop,tv}/`。
- TV 正式 APK（API34 arm64，1536 MiB／2 cores，真实上游与媒体，无 adb reverse）：浅／深／130% 字号搜索→详情→播放→分层返回→重启续播，加真实已登录账号／收藏往返／同步共 **180/180**。
- TV 设置入口与 IME **128/128**（浅／深／130%／200% × 遥控／无障碍），最终包 Gboard 方向、确认输入、Back 隐藏保留草稿 **11/11**；仅验证英语 Gboard，中文候选未验，API26–29 保持原路径未设备验证。200% 字号深色系统 IME、真实播放与重启续播共 **36/36**。
- 空关键词搜索发现区在实际 strict-DNS 故障下显示加载失败，恢复网络后 DPAD 重试加载真实推荐成功；不是关键词搜索重试或媒体错误恢复证据。
- macOS 正式包：CUA 观察真实账号会话、续播出画、切集、自动连播、观看记录与偏好持久化；重启后片库读取未启动。该包早于首页来源修复；前台连续播放、全屏与完整失败重试仍未取得通过证据。
- 首页来源恢复：精选／续播／推荐卡改为持有实际触发器的 ViewRef，修复重复调度；三端各 4/4。
- macOS 浏览套件 1/1（正式 `apps/desktop/App.tsx`、真实 native core／网络）；锁屏曾使 CUA 报 `cgWindowNotFound`，任务 5.3 保持未完成。

**开放问题**：官方 AlertDialog 默认取消焦点、Menu／Popover 返回焦点、Select 打开后禁用仍可提交、DataTable 键盘焦点，在 NSH 0.8.1 有纯官方复现；0.9.0 下因 `nsh-testing` 的 wasm 编译缺陷一度无法用 Web 宿主重测，该缺陷已由临时 pin 解除（`ui:preview` 实测可启动，`ui:test` 已复跑：业务套件 0 失败），但这些官方裸组件门槛在 0.9.0 下的复测结论尚未取得，不自动外推。中文 IME 候选、完整 TalkBack 播报与遍历、macOS 上述真实流程均未验。物理 TV（真实遥控／硬解／4K／overscan）与 Windows／Linux 按平台限制记录。编译通过不关闭行为问题，不加补丁绕过。

证据：兼容性记录 `openspec/changes/adopt-nsh-longbridge-design-system/compatibility.md`；APK 与日志索引 `artifacts/nsh-0.8.1-2026-12-04/tv-native-evidence.json`；组件来源归属见[覆盖矩阵](./design/component-implementation.md)。

开发入口已收敛为 Web `ui:preview`／`ui:test` 与原生 `dev --target desktop|tv [--data live|fixture]`，复用生产 TSX；`ui:check`／`ui:icons*`／`ui:host:*`／`visual:tv`／`dev:web*` 与重复 SVG 资源链已删除，图标直接用官方 Lucide 常量。`ui:preview` 固定走 Rust `/healthz` 与真实匿名搜索，不再提供 mock 数据入口；本地预览尊重应用恢复的保存／系统主题。

- 桌面整页 Web 合成矩阵（1180×780／1440×1000 浅深）通过，覆盖首页、找剧、榜单、详情、日历、观看记录、追更、通知、搜索、账号、设置与播放器；合成数据证据，不代替真实 macOS／真实数据。
- TV 合成服务视觉扫描（浅深、130／200% 字号）通过；4K override 档因宿主窗口尺寸（实际 480×270 points，未达预期 960×540）未取得 4K 页面验收，保留宿主尺寸问题，不改官方控件适配。
- 真实详情／系列（季）元数据仍曾显示加载失败（预检中 `/series/seasons` 返回 504／502）；macOS 前台连续播放／全屏曾出现切集无响应，原因未定，不列为已确认 NSH 缺陷。任务 5.3 保持部分验收。

### 目标级 CI 选择

`tooling/src/target-ownership.mjs`、`tooling/src/ci-paths.mjs` 与 `ci-gate` 回归已覆盖 Desktop-only、TV-only、共享、文档、未知路径、Git 范围失败以及 pull request／merge queue／push 的 entry 矩阵。目标-only scope 只证明 job 选择和工程命令边界；它不替代对应端的真实宿主、账号、媒体、读屏或物理 TV 验收。迁移区旧混合页面仍按共享影响处理，直到完成目录迁移。

### 首页加载／占位（共享 UI）

统一为静帧骨架模型，含 `skeleton`／`skeleton-surface` token 与 `SkeletonBlock`／`SkeletonRegion`；当批三端应用回归与宿主 fixture 截图见[批次记录](./history/2026-11-17/home-loading-unification.md)。

- fixture 未制造继续观看失败与精选区隐藏；TV 正式入口的网络时延注入、失败／重试与真实内容证据见 [功能台账](#tv-v4-组件化重设计)，其他平台与全部状态仍待验。
- 读屏实际播报、真实慢网／失败、正式 harness／Desktop 宿主截图未验证；骨架高度差只有视觉复核，未逐像素测量。遥控输入由模拟器覆盖；物理设备按平台限制记录。
- Desktop 上骨架屏永不退出的成因不是本节的加载态缺陷，而是 NSH 0.7.0 的 Linux `lifecycle()` 恒为 `background` 使读取从未发起，见[Desktop native](#desktop-native)；这是 Linux 平台限制，该修复已随 0.8.1 发布（当前 `.nsh-version` 为 0.9.0），并已于 2026-12-09 在真机 Linux 宿主复验数据页可正常加载，macOS 真机验收不受影响。

### 排行榜（红果榜）

桌面红果榜与找剧一样整页滚动：标题、筛选和条目一起移动，接近页底自动续页，失败或稀疏页在列表末尾重试；TV 保持独立滚动的筛选区和结果车道。2026-12-10 按产品决定移除榜单雷达的来源切换、雷达页面和前端测试，只保留红果榜；后端 radar API 暂留未用。早期雷达视觉捕获见[批次记录](./history/2026-11-17/rankings-radar-unified-design.md)。

- 2026-12-10 红果榜 headless 宿主 4/4、Web 宿主 1180-light 2/2（主流程与密集筛选）通过。
- 2026-12-10 修复 live 续页：真实上游要求续页携带有效根榜／子榜，首屏省略的服务端默认在续页补上；原先无 rank／rank_sub 的续页返回 `UPSTREAM_INVALID_DATA`。真实接口复核 `rank=all&rank_sub=ranklist_hot_sc` 续页 200；其余 Web 档位、macOS 与 TV 原生待复跑。
- 曾以真实匿名榜单接口（热播榜／演员粉丝／新剧榜）在 macOS 宿主渲染真实条目；行字段读 `title`／`video_desc`／`episode_cnt`／`sub_title`／`RecommendText`，来源不提供名次时按当前显示顺序补位次，来源提供 `rank` 时只用真实值；五轴演示评分已取消。
- 未验：正式入口真实账号流程、读屏播报、真实慢网与真实上游时延、真实列宽可读性、TV 榜首屏密度。
- 本机 `cargo nextest` 全量并行时目录锁时序用例偶发失败（单跑 50／50 通过），与榜单链路无关。

### 账号／云同步／个人记录

私有持久凭证、账号隔离、云历史／进度双写、outbox 与显式游客导入已接；正常 Desktop 私有目录保留凭证，关闭重开无需扫码，真实云端历史拉取及收藏添加／重开／同步／取消往返已验。

- 收藏：独立收藏、精确 series、本机清空与远端取消分离；macOS 桌面已验添加／重开／同步／取消往返，TV 正式入口已验添加／列表／重开／取消，完整视觉仍待验；点赞按用户决定排除。
- 扫码／手机／验证：Rust QR／手机号／MFA 状态与正式入口已接，Desktop 真实扫码成功；手机号／短信／MFA 完整链仍未验。
- 账号播放／进度上传整轮仍未通过；本轮仅原生 AX 交互，截图权限不足。
- TV 正式入口用户已完成登录；身份、同步状态、重启持久与收藏往返见本页 TV v4 项。短信验证码曾进入 MFA，查询遇到过期；用户最终采用的登录方式未单独留证，不宣称短信／MFA 全流程通过。游客合并未授权；跨设备冲突、追更写入、完整预约及统计仍未完整验收。

### 我的账号页面构图

桌面与 TV 构图、深浅色、登录弹窗已截图并完成四轮视觉复评；过程、评语与三端账号回归见[门禁与发布记录](./history/2026-11-20/gate-and-release.md)。

- TV「我的」用片库侧栏与续看并排，账号页与个人列表使用浅深语义底色；浅深整页套件 2/2，API34 arm64 深色遥控浏览 76/76，已登录账号返回焦点 1/1。
- 未验：真实账号系统大字与完整同步、物理遥控、读屏；旧构图评审使用合成服务响应。

### 账号追更／预约／更新提醒

追更与预约真实来源比较、预约身份／分页／失败对账、通知本机持久化、HTTP/native parity、已登录 loopback 正向／未确认 parity、core-client scope fencing、Desktop／TV 共享列表和首次加载／返回焦点回归通过。

- TV 正式入口的单条预约写入／列表／重开／取消／刷新为空见本页 TV v4 项；追更写入、单条／全部已读、owner 隔离及 harness／Desktop 对应完整流程仍待验，合成回归不替代真实验收。
- 追更正式真实列表／云写、更新提醒的真实账号变化／单条及全部已读／重启与 owner 隔离、预约季入口与跨 owner／跨端完整流程仍待验，不宣称系统推送。

### 观看统计

独立 owner／epoch SQLite、批次幂等／重置围栏、真实 Player advancing stream 接入、History 共享页面、HTTP/native parity、三端 check、core／app 边界回归、完整 verify 通过；真实宿主浅色首播约 30.6 秒已产生统计并在面板显示。

- 正式宿主整轮因后续上游 `/play/info` 重播失败而未通过。
- Desktop／TV、跨主题／重启恢复、重置后不删历史、账号切换尚未验收；合成数据不作为功能通过依据。

### 设置／维护／更新

设置页已实现主题、自动播放、记住位置、默认倍速、安静观看、账号入口、应用更新（仅宿主有 updater）与恢复默认；偏好经 NSH Storage 本机持久化；桌面经 NSH `installOnQuit` 暂存安装。TV 新布局保留同一偏好 owner，普通偏好保存失败可在原行重试；关于展示构建元数据与项目 MIT 许可，桌面与 TV 最后一节都是关于；语言／缓存／预取／诊断／许可无真实数据源不展示。

- 三端 app settings 回归各 4／4；共享更新状态回归 7／7（含暂存、提前重启失败仍保留暂存、回执只报告一次）。设置页截图见 `artifacts/tv-visual/web/tv-settings-{light,dark}.png`。
- 未验：模拟器设置与遥控操作、安静观看／自动播放／续播的真实播放实看、立即重启失败后回退到退出时安装。macOS ad hoc 包的安装与更新、桌面「准备安装 → 退出 → 下次启动为新版本」、强杀后回执报告「上次更新未完成」和“立即重启更新”已于 2026-12-11 在正式包 `0.1.9 → 0.1.10` 通过，见[更新验收](./history/2026-12-11/macos-adhoc-update.md)。物理 Android TV 与 Windows／Linux 桌面真机按平台限制记录。
- 离线剧集能力待核对，不以预取代证。

### TV 诊断上报

TV 设置页「诊断数据 → 发送诊断数据」默认关闭；打开后宿主以官方 `io.sentry:sentry-android-core:8.65.1` 初始化上报，创建／搜索记录／播放准备三类失败经 `diagnostics.report` 交给宿主。事件字段固定为 `category`／`code`／`operation` 加发行版标识，脱敏在 TSX 侧完成（URL 查询串与片段、Bearer／JWT、邮箱、手机号）；DSN 经 `TV_SENTRY_DSN` 注入，不进仓库。

- TSX→宿主契约（TV 入口 `apps/tv/App.test.tsx`，用真实 category 失败路径，不是 mock）：未同意时零 `diagnostics.report`；同意后一次失败恰好一条上报，`category=catalog`、`operation=加载分类`，序列化结果不含 `http://`、`sign=` 或 `/api/v1/`，且 `category-error` 恢复界面照常出现。
- 设备侧：同意关闭时启动无 `cache/sentry`、无 SDK 初始化；开关打开后 SDK 初始化，`.options-cache/release.json` 为 `"0.1.5+6"`、`environment.json` 为 `"production"`；重启后已存同意自动重放。直接向 DSN 投递 envelope 返回 `200` 与 event id，Sentry 出现对应条目。宿主仅依赖 `io.sentry:sentry-android-core`（无 ndk／replay）。
- **未验**：引擎致命错误经 `NshView` 转发到 Sentry 的设备侧证据；后端不可达时用户可见行为不变；未捕获异常被 SDK 接管后的进程收敛。需能精确注入网络故障的环境（当前模拟器无 root，`/etc/hosts` 与 iptables 均不可用），保留为未验项与平台限制，不阻塞 MVP。ANR 与 NDK 崩溃不在本变更范围。
- 设计更正：纯 Java `io.sentry:sentry` 在 Android 上拒绝初始化；`sentry-android` 的 `SentryInitProvider` 会绕过同意，须以 `io.sentry.auto-init=false` 关闭。
- 桌面 `nsh.json` 未声明 `capabilities`，而 NSH 一旦出现该块就默认拒绝未列出的能力；因此诊断宿主测试注册在 TV 入口（TV 已有能力白名单，含 `host` 诊断通道），桌面 manifest 保持原样，不为其引入能力收紧风险。

### Status Agent MCP

官方 rmcp 3.13.0 已接入同一 Rust 二进制；配置凭证才挂载 `/mcp`，四个工具只读，提供状态、逐轮检查与关联结构化事件。默认关闭、Bearer/Host/Origin 校验、旧库兼容迁移、事务提交、14 天保留与查询边界已实现。

2026-12-10 本地 Linux x86_64 正式入口连接真实上游，六个步骤均通过；HTTP MCP 可查询同轮结果及八条关联事件，readyz=200，未鉴权=401。官方客户端新旧协议的合成回归另行验证，不替代 VPS 使用证据。运行/工程证据与源码身份见[验收记录](./history/2026-12-10/status-mcp.md)，使用与部署见[服务说明](../services/status/README.md#agent--mcp)。

未验：VPS 安装/升级、systemd/journald、反向代理与公网 HTTPS、长期巡检；本轮未运行全量 pnpm verify，也未验证 musl 发行归档。MCP 随服务不可达，不能替代独立外部 uptime；媒体段成功不代表解码/完整播放通过。

### 平台与发行

`v0.1.0`（tag 在功能分支上，不符合发布规范）与 `v0.1.1`（master 首个发布，源码 `722cbd8`）均已发布并实测：APK 证书 `8d34d7e8…` 与 `tooling/release-policy.json` 一致（`CN=Hongguo TV Release`），两端 SHA-256 与清单一致，两份更新清单的 Ed25519 签名以配置公钥验签通过。发布细节见[门禁与发布记录](./history/2026-11-20/gate-and-release.md)。

- TV release 包已压缩（APK 46.50 → 19.42 MiB，`libnsh.so` 改压缩存储，`classes.dex` 1.75 → 1.08 MiB；代价是安装后占用 52.6 → 71.6 MiB）；`zipalign -c -P 16 4` 与 `apksigner verify` 通过。**限制**：只用本机自签测试证书，未走正式发行签名；arm64 包只在 x86_64 模拟器经 NDK translation 启动，未经原生 arm64 设备运行。
- 桌面发布流水线已扩到三平台（macOS／Windows／Linux 矩阵 + 三平台 `latest.json`，`tooling/src/desktop-archive.mjs` 复核归档）。**证据只到工具层**（`update-manifest` 7 项、`desktop-archive` 2 项通过；临时密钥跑通三平台归档签名与「删掉 Windows 平台键即拒」）。**Windows runner 打包、三平台同时发布、Windows／Linux 真机安装与 N-1 → N 升级均未验。**
- Linux x64 源码构建与打包已在本机 Ubuntu 26.04（GTK 4.22／WebKitGTK 6.0 2.52）通过：`pnpm check`／`build`／`package:desktop` 退出码 0，产出 `红果` 与 `红果.tar.gz`，`ldd` 无缺失库，GTK 窗口渲染首页骨架并发出真实上游请求。**限制**：构建借用 `/tmp` 外隔离 sysroot 而非系统安装，不等于「干净宿主按文档可构建」；安装包交互、真实数据界面加载与窗口装饰仍未验收。
- 桌面默认窗口尺寸已修正为 `window.defaultSize` 1180×780（此前 NSH Linux 宿主回退 390×844，与 DESIGN 冲突），X11 实测生效。**仅在 X11／XWayland 量化确认，GNOME Wayland 原生窗口未取得几何证据。**
- Linux 窗口无边框／阴影（Linux 平台限制，不阻塞 MVP）：0.6.1 未改变，Yaru 归因已被受控实验证伪；本机 X 会话无合成器，装饰未取得可靠视觉证据。如需支持该平台，在带合成器环境取 32 位 ARGB 截图后报 NSH 上游。
- macOS 为 ad hoc 签名，无 Developer ID／公证；按已确认决定，MVP 不要求开发者账号，首次启动由用户手动放行。2026-12-11 已在 macOS 真机用正式 `v0.1.9` → `v0.1.10` 通过 ad hoc 安装、应用内下载／校验、退出后换入、强杀回执与立即重启；仅“立即重启失败后回退到退出时安装”未人为制造故障。Developer ID／公证／stapling 只作为后续增强，不阻塞 MVP。
- N-1 → N 桌面升级已在真实宿主机通过（本机 `Applications/红果.app`，`0.1.9`→`0.1.10`，GitHub 正式归档与校验文件）。**本轮覆盖 macOS arm64 与应用内更新主路径、强杀回执、立即重启成功**；立即重启失败后的退出回退、Windows／Linux 升级仍按平台限制记录。详见[更新验收](./history/2026-12-11/macos-adhoc-update.md)。
- 2026-12-10 Go 迁移链与 `upstream/` 快照退役。在 PATH 完全不含 Go 的环境（Homebrew 目录排除 `go`／`gofmt`，`command -v go` 为空）、合并 NSH 0.9.0 + Rust 1.97 主干后，`pnpm setup:workspace`、`pnpm verify`、`pnpm package --target desktop`、`pnpm package --target tv` 均退出码 0；产出 `红果.app`、macOS 归档与 `红果.apk`。macOS release runner 需在打包命令（`tooling/src/process.mjs::packageCargoEnv`）保持 `CARGO_PROFILE_RUNNER_STRIP=none`，否则当前锁定的 NSH/Rust 组合会把 proc-macro dylib 裁成非法 Mach-O（`mis-aligned LINKEDIT string pool`）。**限制**：不是全新未安装 Go 的主机，只验证 PATH 中无 Go；打包仍为未签名开发包。日志：`.local/verify-merge-no-go.log`、`.local/package-merge-desktop.log`、`.local/package-merge-tv.log`。
- **未完成**：Windows／Linux 实际安装与真机验收、完整产品矩阵与 N-1 升级、SBOM；macOS Developer ID／公证／stapling 不作为 MVP 门槛，也不阻塞 MVP。不得宣称两平台已支持。`release-signing` environment 保护为空，发布 job 不挂 environment。

### 安全

NSH 0.9.0 根依赖图的 Rust 侧 `cargo deny` 通过（`advisories ok, bans ok, licenses ok, sources ok`，保留既有 duplicate／yanked 警告）。2026-12-11 复跑 `pnpm security` 整体退出 0：JS `pnpm audit --audit-level moderate` 当前无已知漏洞（2026-12-10 曾在 `apps/site > astro > svgo > css-what` 报 3 个 moderate，现未复现；锁定版本仍为 `css-what@8.1.0`）。依赖告警库会随时间变化，门禁结果按运行日期保留。策略以 `tooling/deny.toml` 和[依赖检查](./dependencies/native-release-security.md)为准。

- `pnpm security` 只按根工作区跑 `cargo deny --locked --config tooling/deny.toml check`（`tooling/src/cli.mjs:357-360`，cwd 固定为仓库根），NSH 生成宿主锁文件（`apps/*/.nsh/rust/Cargo.lock`，含 bincode 1.3.3、syntect、two-face）不在其范围。
- 保留 chrono unmaintained 例外（RUSTSEC-2026-0543，无修复版本，到期 2027-02-28）；ttf-parser 与 curve25519-dalek 4 例外已移除。官方图标包许可证例外限定到精确版本；Longbridge Git 来源获准且由 lock 固定提交，重复版本警告保留。NSH 0.9.0 升级复核：`webpki-roots =0.26.11` 例外所依赖的 `tokio-tungstenite` 已退出依赖图，该过期例外删除；复核后 `cargo deny` 仍 advisories／bans／licenses／sources 全 ok。宿主锁文件仍未纳入同一策略。
- 2026-12-11 已接入供应链门禁：CI 与发布前扫描完整提交历史（锁定 `gitleaks`），Release 生成 SPDX SBOM（锁定 `syft v1.57.2`）、为五个平台归档生成构建证明，并上传 `sbom.spdx.json` 与 `THIRD_PARTY_NOTICES.md`。本机已用 `gitleaks 8.30.1` 跑完整历史无泄漏、`actionlint 1.7.12` 通过、`syft` 扫描干净导出生成 SPDX-2.3（4989 packages）。**未完成**：工作流尚未在 GitHub Actions 实跑；`THIRD_PARTY_NOTICES.md` 仍是已核对组件的声明，不等于全量依赖许可证汇总；仓库根仍无 `LICENSE`，需项目所有者决定后方可公开发行。证据见[供应链门禁接入](./history/2026-12-11/supply-chain-gates.md)。

### 待核对与不提供项

- 离线下载／任务管理（待核对）：未定位离线剧集任务队列依据，不确认创建／暂停／恢复／离线播放／仅 Wi-Fi，不保留默认下载导航，不以预取／更新或应用下载当离线能力证明。已退役的固定参考只有 Go 核心与 Web UI，`ui/episode-prefetch.js` 与 `media_cache` 只证明切集预取／缓存；保持待核对，不新增占位入口或自造队列。
- TV 系统首页频道／外部卡片（待核对）：不要求浏览器支持。已退役的固定参考不含 Android 宿主、Manifest 或频道 Provider，本项目 TV 宿主只有 Leanback launcher，无系统频道实现；缺原始行为依据，不凭猜测补频道。
- 刷剧／频道推荐（用户取消）：已移除正式入口、频道页面和专用 UI 验收套件（范围见 [PRODUCT](./PRODUCT.md)）；Rust `FeedResult` 核心保留，app 刷剧状态、页面及播放器嵌入分支已移除。
- 社交能力（用户排除）：评论、回复、弹幕、剧评和点赞及其入口／设置均排除；不是不可实现，不再列为待迁移或缺失项。
- 支持／打赏／应用推荐（用户排除）：设置中两个入口、信息页与未配置态占位均已移除；上游 `ui/recommended-apps.js` 仅作行为参考，不消费其资产或安装流程。

## 开放问题与下一步

| 问题                                 | 证据／影响                                                                                                                                                                                                                                                                                             | 下一步                                                                                                                                              |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| 原生 409／PLAYBACK_IDENTITY_MISMATCH | `desktop-native-2026-11-15T10-19-31Z/` 及 `account-live/public-media-probe-diagnostic-2026-11-15.log`                                                                                                                                                                                                  | 保留身份校验；用已有诊断区分来源；后来的成功不解释旧失败                                                                                            |
| 真实详情／系列超时                   | 最新 Web 轮次 `2026-11-15T09-27-22-243Z/` 在管理后打开保留项详情超时                                                                                                                                                                                                                                   | 最小复现并区分上游／产品／环境，针对受影响路径补验                                                                                                  |
| 真实播放间歇失败                     | `2026-11-15T08-21-31-073Z/` 和 `08-29-22-483Z/`，后者一次 UI 重试恢复但整轮仍失败                                                                                                                                                                                                                      | 保留原始失败与安全诊断，单列恢复路径；不宣称稳定性通过                                                                                              |
| 封面加载与 UI 证据不足               | 最新 Web 历史和失败详情仍有灰占位，原生错误页焦点仍在搜索框                                                                                                                                                                                                                                            | 补实际成功加载与错误／重试焦点观察；不从 JSON 或静态图推断                                                                                          |
| E1／平台剩余流程                     | 当前通知变更任务除 4.3 外已完成；三端 NSH 检查／构建／测试及通知功能／UI 审查通过                                                                                                                                                                                                                      | 按端补正式入口真实流程；账号通知 4.3 仍开放，不自动关闭 E1                                                                                          |
| 供应链与发行阻塞                     | 2026-12-11 `pnpm security` 退出 0；Gitleaks／SBOM／provenance／NOTICE 已接入工作流但未在 GitHub Actions 实跑；chrono advisory 无修复版本、宿主锁文件不在根图；完整 NOTICE 与根 `LICENSE` 待确认；Windows／Linux 无安装包                                                                               | 实跑工作流并核对发布资产；确认许可证与完整 NOTICE；macOS 与 TV 模拟器的签名、安装与升级通道按 §9 矩阵验收；两平台桌面按平台限制记录                 |
| Linux 窗口无边框／阴影               | 0.6.1 未修复（`system.rs` 与 0.6.0 逐字节相同）；Yaru 归因已被受控实验证伪；本机无合成器，装饰未取得可靠视觉证据                                                                                                                                                                                       | 平台限制，不阻塞 MVP；如需支持该平台，在带合成器环境取 32 位 ARGB 截图后报 NSH 上游                                                                 |
| TV 套件 flaky，根因未定              | `apps/tv` headless 套件曾连跑四次得到 11／0／0／10 个失败；同批含共享套件缺 target 分支（`nav-history` 9 项：TV 导航只有 `nav-home`／`nav-discover`／`nav-rank`／`nav-mine`，桌面才有 `nav-history`）                                                                                                  | 未修，根因未定：逐项判定 `nav-history` 该走 TV 层级还是只在桌面跑，并确认共享套件在 TV 的模块加载顺序                                               |
| 本机 web target 编不了 TV crate      | `apps/tv` 下 `nsh test --target web` 必然失败：`nsh.json` 只有 `"rust": "native"`，NSH 生成的 web crate 无条件依赖该 crate，`native-bridge` → `http-api` → `tokio/net` 进了 wasm，`mio` 报 `crate::sys::*` unresolved（`UdpSocket::from_raw_fd` 类型不符等 48 处）；NSH 没有按 target 限定依赖的配置项 | 无需修：`nsh test` 不带 `--target` 即 headless，走 host 编译，TV 套件正常跑。**不要用 `--target web` 跑 `apps/tv`**；`apps/harness` web target 正常 |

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
| [2026-12-09 全量门禁](./history/2026-12-09/gate.md)                                                                | 当前源码完整 verify 结果、日志与限制；官方裸组件 probe 仍失败                                                                    |
| [macOS 正式桌面真实浏览与游客播放](./history/2026-12-09/macos-live-playback.md)                                    | 当前源码真实数据只读浏览、游客播放／暂停／seek／切集／同会话记录；全屏停播已修复，真实剧目与正常退出重启续播已在 2026-12-11 补验 |
| [TV 当前源码真实观看与重启续播](./history/2026-12-09/tv-native-business.md)                                        | API34 arm64 浅色 watch 18/18、手工续播；自动 resume 旧断言、深色／大字／IME／TalkBack／长播未验                                  |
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
