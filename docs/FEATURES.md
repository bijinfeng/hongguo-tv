# 页面与功能契约

本页只保留跨页面、无法只靠函数名看出的长期约束。字段、缓存、状态机和布局细节以实现及模块 README 为准；TV 尺寸、焦点和动效见[TV 设计](./design/tv-redesign.md)，当前完成度和证据见[功能台账](./feature-ledger.md)，需求演进见 OpenSpec。合成数据验证边界，不是功能验收。

## 全局规则

- `packages/app` 拥有页面状态、导航、请求和业务动作；`packages/ui` 只拥有控件、主题、图标和动效。`crates/core` 只拥有 DTO、wire schema 和协议常量；可执行 SPI、请求校验和错误语义在 `crates/provider-runtime`，内容、账号、媒体和持久状态分别在 `crates/provider-hongguo`、`crates/library`、`crates/media` 等实现 crate。页面不复制同类控制器。
- 列表只用稳定业务 ID 定位，返回先恢复阅读锚点，再恢复来源卡片与焦点。迟到响应、旧 owner、旧 revision 和较新的用户输入都不能覆盖当前意图。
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
- 浏览季与播放季分离。再次确认当前季、暂停、选季、切集、定位、重播、离页、失焦和后台都撤销待完成的后继；实际播放必须由前台连续进度证明。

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

### 播放缓存与本机诊断

- 播放缓存占用来自当前进程 `crates/media` `MediaStore` 的真实预算计数与 entries：`GET /api/v1/play/cache` 返回 `{ used_bytes, reclaimable_entries }`，`POST /api/v1/play/cache/clear`（只接受空对象 `{}`）返回 `{ removed_entries, usage }`。HTTP 与 native-bridge 同语义，未配置播放服务返回显式 `501 CORE_NOT_IMPLEMENTED`。占用不扫描目录，也不把 512 MiB 预算上限当作容量展示；它是进程内实时占用，不是持久磁盘缓存总量。
- 手动清理复用后台 janitor 的同一资格：`readers == 0` 且距最后访问超过 15 分钟 `IDLE`；不提供 force，不取消准备、不打断正在播放或暂停的 handle 及其后续 Range/seek，不修改观看历史、收藏、账号、设置或统计；幂等并返回清理后的即时快照。桌面与 TV 共用“本机数据”页显示真实占用，仅在 `reclaimable_entries > 0` 时启用清理；不加确认框、容量滑杆或持久缓存设置。
- `PlayInfo.content_length_bytes` 为可选字段，只在宿主已知单个完整表示总长时由准备结果填充；HLS、分段或未知总长省略，响应不携带上游 URL 或路径。core-client 校验非负安全整数，畸形值按契约错误拒绝而不是截断猜测；旧宿主缺字段时视为缺失。
- 播放诊断的“平均码率”只在 `content_length_bytes` 与正时长可得且属于同一表示时计算：完整表示字节数 × 8 ÷ 时长，标签明确为平均编码码率而非传输速率；无单一总长（如 HLS）或时长未知时显示 `—`。
- 首帧耗时只由宿主独立的“首帧已呈现”信号触发，绑定当前表示；`onLoad` 仅是元数据就绪并只记入宿主加载，缓冲结束、进度或 0 均不得冒充首帧。首帧前暂停、切换或离开不产出首帧耗时。丢帧只显示宿主显式报告的当前会话累计计数，宿主报 0 才显示 0，未报告显示 `—`；宿主同时给出总帧数时可补充比例。平台缺能力时字段保持缺失且不阻断播放；不做实时 FPS、缓冲秒数、硬/软解、网络吞吐或新设置开关。
- 播放诊断会话由 `packages/app/src/playback-diagnostics.ts` 拥有，保留最近 5 条已结束或失败摘要并可切换。摘要独立于 `Preferences` 存于版本化设备存储 key（恢复默认设置不清除），按固定字段白名单序列化，错误消息经 `sanitizeDiagnosticText` 与本地脱敏截断；不保存媒体 URL、回环地址、本地路径、令牌、账号标识或内容标题，不上传也不调用 `diagnostics.report`，不改变 `diagnostics-reporting` 的同意门槛与失败上报链路。
- 设置页（桌面与 TV 共用）的“诊断数据”面板在宿主可上报或本机播放诊断可用时可见，“发送诊断数据”行仍只在 `diagnosticsAvailable()` 时出现；播放器提供只读实时“播放诊断”半透明浮层（影院暗色表面、模糊背景、圆角细边框，覆盖在画面上方并可在浮层内滚动）：桌面从播放控制条的诊断按钮打开，TV 在 `player-more` 的播放设置面板内进入。浮层采用比设置页更小一级的字号和更紧的间距，宽度收窄到约 328，常规字号下完整读数可在 960×540 内一次看全；打开时收起播控与右侧交互栏，摘要随 active session 更新，关闭/Back/Esc 只关闭诊断并把焦点交回入口（TV 回到播放设置并聚焦诊断行，桌面回到控制条入口），不改变播放状态或原有快捷键。

## 后端保留能力

榜单雷达后端在 `crates/radar/`，通过 `GET /api/v1/radar` 读取固定公开快照并维护私有缓存。它当前没有产品页面、导航或前端 controller；不要因后端存在而恢复入口。缓存损坏时保留原文件并明确失败，不读取旧客户端文件。

## 验证边界

正式入口、真实数据和实际宿主才形成功能验收；headless、fixture、静态截图和预览包只证明各自范围。各功能当前缺口和证据统一从[功能台账](./feature-ledger.md)进入。
