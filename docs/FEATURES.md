# 页面与功能契约

本页只保留跨页面、无法只靠函数名看出的长期约束。字段、缓存、状态机和布局细节以实现及模块 README 为准；TV 尺寸、焦点和动效见[TV 设计](./design/tv-redesign.md)，当前完成度和证据见[功能台账](./feature-ledger.md)，需求演进见 OpenSpec。合成数据验证边界，不是功能验收。

## 全局规则

- Desktop、TV 与 Mobile 共享业务和持久状态；`packages/app/src/mobile/` 独立组织首页／发现／片单／我的四个一级入口及二级路由，不导入 Desktop／TV 页面。Mobile 正在实现，已接入独立 APK／更新清单、自定义 Android 宿主与移动页面；当前覆盖和未验边界见功能台账及 [`add-mobile-app`](../openspec/changes/add-mobile-app/tasks.md)。
- 移动端日常页面与行为回归使用 Web harness 的生产 Mobile 编排、移动主题与真实 Rust core／上游；fixture 仅覆盖失败、极值、竞态与宿主边界。Web 不支持的材质、触感、系统栏和媒体能力不得计为 Android 已验，AVD 专项通过后才使用真机最终验收。

- `packages/app` 拥有页面状态、导航、请求和业务动作；`packages/ui` 只拥有控件、主题、图标和动效。`crates/core` 只拥有 DTO、wire schema 和协议常量；可执行 SPI、请求校验和错误语义在 `crates/provider-runtime`，内容、账号、媒体和持久状态分别在 `crates/provider-hongguo`、`crates/library`、`crates/media` 等实现 crate。页面不复制同类控制器。
- 列表只用稳定业务 ID 定位，返回先恢复阅读锚点，再恢复来源卡片与焦点。迟到响应、旧 owner、旧 revision 和较新的用户输入都不能覆盖当前意图。
- 窗口可见性、焦点和页面／账号所有权分别判断：`active` 有焦点，`inactive` 可见但失焦，只有 `background` 隐藏。失焦不取消已接受的写入、登录、读取和观察，不禁用当前页面动作或丢弃已加载身份；真实后台可暂停可选读取／轮询，但已接受写入和登录仍按原 owner／流程完成。离页、流程替换、显式取消、到期和 owner 变化继续使对应工作失效。
- 焦点获取／恢复、键盘与遥控快捷键、自动下一季授权只在 `active` 执行。可见 inactive 中的 mutation 完成和布局测量继续，排队焦点等待窗口重新 active 并复核原 visit／scope／最新意图。
- 浏览、详情、预取和媒体准备不写观看历史；只有实际开始播放并形成连续进度后才写。账号写入失败不乐观伪装成功，也不自动重放有副作用的 POST。
- 加载、空、失败、stale、pending、partial 和 unresolved 必须分别表达；错误保留可用旧数据，重试绑定原目标与游标。游客与账号的 owner、存储和同步状态隔离。
- 控件反馈由公共 Button／CardControls／PosterCard／Notice 等承担；页面不覆盖基础颜色、圆角、内距和焦点语言。首次内容动效按 `DESIGN.md`，减少动态时取消位移。
- TV 同一控件只保留一层「反色轻抬」焦点：动作反色并放大 1.04，整行反色不缩放；导航和已有选中表面的选项不重复添加勾选，保留选择语义及复选框自身状态。海报只抬封面并贴边描边，输入保留错误边界，滑杆改变轨道和滑块。减少动效去掉缩放与过渡。普通标题、图片和容器不进入动作焦点。
- 本机设置由 `packages/app/src/settings.ts` 拥有：读取按字段校验，缺失或非法值回落默认值且旧设置 JSON 仍可读取；语言偏好默认跟随系统，可选跟随系统、简体中文或 English，切换立即生效并持久化，重置恢复默认设置。默认清晰度可选自动、480P、720P 或 1080P，当前来源不提供所选档位时回退自动；记住音量默认开启，播放器调整结束后写回，关闭时每次从 80% 开始；快进快退步长可选 5、10、15 或 30 秒，默认 10 秒；自动播放下一集与自动播放下一季分别控制同季连播和跨季连播，两者默认开启。读取失败时不得把默认值写回存储。

## 搜索、详情与系列

### 搜索与内容发现

搜索、联想、历史、分类和分页共用 `packages/app` 的状态与 `crates/core/src/catalog/` 的 wire 契约；红果的请求整形与解析在 `crates/provider-hongguo/src/catalog/`。搜索历史只读写本机真实记录；筛选、分页和来源切换各自保留 cursor 与取消边界。结果摘要缺少内容类型时只能单向补全，不能据此猜测可播放身份。

### 详情、演员与相关作品

- HTTP／native 的 `GET /api/v1/series/detail` 共用 `crates/core/src/catalog/series_detail.rs` 的 DTO，红果身份校验、请求与 HTML 解析由 `crates/provider-hongguo/src/catalog/series_detail.rs` 实现。完整响应和延迟 JSON 使用有界载荷；演员与相关原始数组超限时失败，不截断后当作完整结果。
- 演员只有存在合法 `actor_id` 时才提供作品入口；无编号姓名是普通文本。演员按 ID 或姓名去重，相关作品按精确系列 ID 去重并排除当前作品及不支持类型。
- 完整详情缓存按来源、所选季和内容类型区分。缺少扩展数组时补取完整详情，已读空数组视为完整结果；切季、来源变化、后台和卸载拒绝旧回包。
- 页面实现位于 `packages/app/src/`；演员作品的 wire 身份在 `crates/core/src/catalog/actor_works.rs`，红果页面解析在 `crates/provider-hongguo/src/catalog/actor_works.rs`。进入演员或相关作品只浏览，不准备媒体、不写历史。

### 系列与季

- `packages/app/src/seasons.ts`、`season-detail.ts` 和 `packages/ui` 的 `SeasonPicker`／`SeasonChoice` 分别拥有浏览选择、详情缓存和受控控件；核心只在 `crates/core/src/catalog/seasons.rs` 定义 wire，红果在 `crates/provider-hongguo/src/catalog/seasons.rs` 校验身份并解析真实季关系。
- 自动下一季只接受完整 selector 中唯一紧邻的 `season_index=current+1`。紧邻季待上线或禁播时停留，不跳到更后的可播季；关系不完整时明确失败。
- 浏览季与播放季分离。再次确认当前季、暂停、选季、切集、定位、重播和离页都撤销待完成的后继；失焦或后台撤销待完成的自动下一季授权。实际播放必须由媒体连续前进证明，可见 inactive 不停止当前媒体和同季连播。

## 日历与排行榜

### 新剧与上新日历

- `packages/app/src/calendar.ts` 拥有模式、日期、人群、双游标和缓存；wire 契约在 `crates/core/src/catalog/calendar.rs`，红果响应解析在 `crates/provider-hongguo/src/catalog/calendar.rs`。
- 默认日期首次读取省略日期和预约游标，取得日期后续页固定到同一天；已上线与待上线使用独立游标。空但前进的页可继续，停滞游标失败。
- 未上线项只展示公开安排；预约 item ID 不是 series ID，不发播放、详情、预约或历史写请求。新剧人群筛选与日历筛选是两套语义，日历不补造人群筛选。

### 排行榜

- 页面由 `packages/app/src/rankings.ts`、`packages/app/src/pages/rankings/` 和 Rust 契约/实现提供；wire 在 `crates/core/src/catalog/rankings.rs`，红果查询与解析在 `crates/provider-hongguo/src/catalog/rankings.rs`。桌面与 TV 共用控制器。
- 榜单、子榜和筛选使用服务端不透明 ID、标签和树，空字符串是合法选项。续页精确保留 offset、session 和有界唯一 shown ID。
- 演员与剧目按 `kind:id` 去重；演员进入作品，剧目进入详情。只有服务端提供正整数 `rank` 时才使用真实名次；整榜缺失时按当前显示顺序补位，并明确这不是官方名次。
- 榜单雷达已退出产品界面，只保留后端资料，见[后端保留能力](#后端保留能力)。

## 片库与账号记录

- `packages/app/src/library-state.ts` 拥有 Library 快照、读取状态、唯一写队列和播放 checkpoint；Rust 持久化、身份校验、压缩和旧 JSON 迁移在 `crates/library/`，`crates/core/src/library/` 只保留共享 DTO。读取与写入都必须复核 revision、owner 和 tail。
- 历史管理的删除、清空和重试只处理确认时捕获的精确 ID 与 guest owner。首项失败停止后续项，已完成项不回滚；`partial`、`unresolved` 与 `complete` 是不同终态。
- 正常关闭先封闭新写入、收集 checkpoint、排空队列再释放核心。强杀只保证已经提交的记录，不宣称完成 JS 清理。
- 收藏、追更、提醒、预约和观看统计是不同记录，分别由 `packages/app/src/detail-favorite.ts`、`follow-state.ts`、`reservation-state.ts`、`settings.ts` 与 `crates/library/`、`crates/provider-hongguo/src/account/`、`crates/watch-statistics/` 持有；`crates/core` 只保留跨端 DTO，请求校验与错误语义归 `crates/provider-runtime`。
- 收藏不借用历史进度；追更只读取真实 series status、最新观看集和更新频率；预约区分日历 item 与 series 身份；统计来自实际观看累计，不能由历史条数或当前位置推算。
- 登录前历史只有在用户显式确认后才合并，且保留游客原记录。切号、退出、同步失败和 owner 变化不得串数据。

## 播放

播放 wire DTO 在 `crates/core/src/playback/`，请求校验、错误码和媒体候选运行时在 `crates/provider-runtime/src/playback.rs`；红果播放身份、来源恢复和取源预算由 `crates/provider-hongguo/src/playback/` 实现，MP4/CENC 媒体准备与读取由 `crates/media/` 实现。宿主播放器与 UI 只消费准备好的媒体。Mobile-v5 是红果独立身份槽和第二条取源路径，失败与协议细节见[播放模块说明](../crates/provider-hongguo/src/playback/README.md)。

任何来源、清晰度或播放参数更新都必须保留精确剧集身份。显式业务拒绝、身份不匹配、存储失败和不支持的清晰度停止恢复；解析或媒体准备失败可以沿有限来源序列继续。

自动播放的边界按集和季分开：`autoplayNext` 只决定非末集结束后是否进入同季下一集，`autoplayNextSeason` 只决定完整季的末集结束后是否加载唯一紧邻的下一季；关闭同季连播不影响末集跨季，关闭跨季不影响同季连播。快进快退步长同时用于播放器控件、定位预览、桌面方向键和宿主播放命令。

播放器在可见 inactive 保持同一媒体、位置、lease 和诊断会话，实际前进样本继续累计观看时间。真实后台或离页默认暂停、保存实际位置并释放媒体，返回只准备暂停的 owner，不自动恢复。桌面窗口状态用于区分仍聚焦的 macOS 全屏过渡与真正隐藏／最小化；模拟生命周期回归不替代真实宿主验收。

后台播放仅属于桌面功能，不提供 TV 后台设置、能力适配或 Preview 入口；TV 保持离开应用暂停、保存进度、返回续播和诊断浮层。桌面后台播放偏好默认关闭，旧数据缺字段或类型错误回落关闭，恢复默认会清除此偏好，保存失败保留前值。普通设置保存不重放已回滚的失败意图；显式重试仅合入未被同字段新选择覆盖的失败值，并保留其他字段的最新有效值。明确接纳的重试成为当前编辑意图，写入等待期间的无关字段编辑保留该意图，同字段新选择或新重置可取代它；最新写入失败时仍回退到最后成功值。共享偏好由桌面使用，TV 运行时始终拒绝后台保留。桌面还必须经过宿主能力闸门：当前 macOS、Windows、Linux 均未完成隐藏媒体的真实验收，因此设置行禁用并说明不可用，现阶段不向用户承诺后台音频。

保留状态机仅为具备真实延续能力的桌面宿主开放：用户开启、页面仍拥有会话且正在准备／缓冲／播放时，隐藏保留媒体、lease 和诊断 owner，返回不重新准备；关闭偏好或离页恢复暂停／保存／释放。暂停、完成、失败或尚未开始的会话不会因隐藏而启动。后台同季下一未锁定集还需开启 `autoplayNext`，末集不在后台跨季，手动切集／seek／播放控制仍要求 focused 输入。进度只取媒体回调，统计只计不超过 5 秒间隔的真实前进样本，倍速不放大墙钟时长；无回调不补时，活动标识在无样本 5 秒后清除，媒体失败保留可恢复错误。宿主主动暂停的状态观测尚缺适配能力，是开放宿主闸门前必须补齐并验收的边界。

解除桌面能力闸门需逐宿主满足两个条件：内置媒体 owner 的真实 playing／paused／waiting／ended／failed 状态可被观察，并可在返回时重新对账；正式入口和真实来源证明隐藏／最小化后音频、媒体时间、lease 和返回无重取符合契约。保留当前内置 `<Video>` 时，NSH 0.10.1 没有公开该状态事件、查询或底层播放器句柄，应用层无法做附加式暂停观测，需上游提供正式能力后再接入。官方 `nativeComponent` 可以承载自有播放器，但会替换整个媒体宿主，属于另行设计的原生媒体实现，不是本变更内的最小观测适配；当前不引入该替换，也不因静态源码检查而开启任何宿主能力。

## 后端保留能力

榜单雷达后端在 `crates/radar/`，通过 `GET /api/v1/radar` 读取固定公开快照并维护私有缓存。它当前没有产品页面、导航或前端 controller；不要因后端存在而恢复入口。缓存损坏时保留原文件并明确失败，不读取旧客户端文件。

## 验证边界

正式入口、真实数据和实际宿主才形成功能验收；headless、fixture、静态截图和预览包只证明各自范围。各功能当前缺口和证据统一从[功能台账](./feature-ledger.md)进入。
