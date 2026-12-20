# Design

## Context

动机与范围见 `proposal.md`，行为契约见 `specs/`。本设计只补充实现取舍和落地顺序。

拆分前的实现基线（用于说明动机）已核对：

- `crates/core/src/catalog/client.rs` 的 `CatalogClient` 固定 `https://hongguoduanju.com`；`SearchQuery` 只接受 `source=web`；`Drama`/`Episode` 使用裸字符串 ID，多个校验路径假定十进制。
- `crates/core/src/playback/provider.rs` 的 `PlaybackSource` 是固定枚举；`playback/service.rs` 的 `prepare` 固定三组来源预算。它们是红果内部线路，不是跨平台抽象。
- `crates/core/src/library/store.rs` 当前 `history(series_id PRIMARY KEY)`；v4 还有收藏、同步队列、隐藏记录、季元数据等以 `series_id` 为键的表。`migration.rs` 已具备 v4 备份和事务迁移方式。
- `crates/http-api`、`crates/native-bridge` 与 `services/core-api` 各自装配单份 `CatalogClient`/`PlaybackService`，没有 Provider registry；`Capabilities` 只有四个布尔值。
- `packages/app/src/store.ts` 的搜索首屏和续页硬编码 `source=web`，并以 `series_id` 去重；搜索结果、详情、历史和播放入口都假定单一平台。页面状态、焦点恢复和 TV/桌面分叉已经存在，可复用，不应重写第二套导航状态。
- `packages/app/src/pages/settings/content.tsx` 已有共享设置面板模型；桌面使用 tabs，TV 使用左侧 rail。内容源插件管理应进入这个模型，而不是新建独立页面体系。

并行变更约束：

- `openspec/changes/migrate-rust-playback` 正在完成 Rust 播放、媒体和播放器；本设计必须复用它的播放会话/媒体事实源，不另建播放状态。
- `openspec/changes/migrate-account-library-sync` 正在推进账号库同步；本设计只在本地身份上加 Provider 维度，不把非红果 Provider 偷偷塞进旧账号同步协议。

参考项目 `jackotom/hongguo-drama` 的事实：

- 它把红果、西饭、河马等平台并列，并用前缀区分来源；App/网页/SDK 在同一个平台命名空间下切换。
- `source-packs` 是签名、受控的取源策略包，不是任意代码插件；自定义源主要是 MacCMS JSON/XML 和直链媒体。
- 项目为 GPL-3.0，本仓库为 MIT；只参考架构和数据模型，不复制代码、文案或实现。

## Goals / Non-Goals

**Goals:**

- 让内容身份、搜索、分页、播放、历史和 UI 都不再假定红果或十进制 ID。
- 用同一套 Provider/Route/Resolver 边界承接官方 App、网页、SDK 和第三方插件。
- 保持当前红果单平台行为、历史、播放、页面导航和 TV 交互可用，并让多来源能力在只有一个 Provider 时不增加无意义控件。
- 在引入外部代码前，先由第二个真实平台验证内部抽象；插件协议不能先于真实实现冻结。
- 让来源选择、结果分组、部分失败、能力缺失和插件权限对用户可见、可恢复、可键盘/遥控操作。

**Non-Goals:**

- 不自动把不同平台的同名剧合并成一条记录，不做标题/时长/集数推断的跨平台换源。
- 不建立通用账号协议；红果 Passport、扫码、短信登录等账号能力保持 Provider 可选能力，后置实现。
- 不绕过 DRM、付费、登录、地区限制或平台访问限制，不把受限内容包装成可播。
- 不在首个交付承诺插件市场、后台自动更新、任意 JS 执行、Android TV 本地 WASM 运行时或原生动态库 ABI。
- 不以插件替换现有设计系统；桌面/TV 的共享状态、主题、动效和焦点规则仍由 `packages/app`/`packages/ui` 拥有。

## Decisions

### 1. Provider、Route、Resolver 三层，App/网页/SDK 是线路

领域模型：

- `Provider`：平台命名空间。稳定 `provider_id`、显示名、协议版本、信任状态、启用状态、能力集合和线路集合。
- `Route`：同一 Provider 内的取数线路。稳定 `route_id`、kind（`web`/`app`/`sdk`/`remote`/`declarative`）、优先级、可用性、预算。线路不能拥有自己的内容命名空间。
- `Resolver`：把 provider-qualified 剧集解析成媒体候选的线路集合，属于 `playback.resolve` 能力。
- `ContentRef`：`{ provider_id, kind, native_id }`。`kind` 至少区分 series、episode/video、actor；内部主键和持久化都用它。

能力采用能力片段而不是万能接口：

- 必需：`detail`、`episodes`、`playback.resolve`。
- 常用：`search`、`browse`、`suggestions`。
- 可选：`seasons`、`rankings`、`calendar`、`account`、`share_resolve`。

不支持的请求返回稳定的 `unsupported` 错误，不返回空数组。这样 UI 能区分“没有结果”和“这个来源没有这个能力”。

官方 App、网页和第三方 SDK 都作为同一 Provider 的 Route 适配器：

- 红果 Provider 内部保留现有网页、App 目录、播放协议和无状态目录合并行为。
- 某第三方 SDK 若能以 HTTP/远程服务调用，则作为 `sdk` 或 `remote` 线路接入。
- 必须把 SDK 原生代码放进客户端进程时，它是受信任的内置 Provider/适配器，或后续沙箱插件；不因此成为公开的本地代码 ABI。

替代方案“App/网页/SDK 各建一个 Provider”被否决：同一部剧会产生不同 ID、重复搜索结果、分叉历史和 UI 来源项，正好违背抽离数据源的目标。

### 2. 身份、DTO 与旧数据兼容

内部统一用 `ContentRef`。公开 DTO 在现有字段旁增加 `provider_id`：

- `Drama`：`provider_id` + 现有 `series_id`（native ID）。
- `Episode`：`provider_id` + 现有 `video_id`（native ID）；剧集仍归属于 series，但播放请求显式带 Provider。
- `ActorSummary`：`provider_id` + actor native ID。
- 搜索结果/浏览结果/收藏/历史条目/播放请求都带 Provider；聚合搜索还带组级 Provider。

规则：

- `native_id` 是不透明有界 UTF-8 字符串，默认上限 1–256 字符；Provider 自己声明更严格的格式。红果适配器内部继续执行 1–32 位十进制校验，但共享协议和 UI 不再全局假定数字。
- `Drama`/`Episode` 等 wire DTO 只用空字符串表示调用方未限定 Provider，不在反序列化时写入平台常量。`hongguo-provider-host` 的请求归一化层读取注册项声明的默认 Provider，产品装配中的红果注册项声明该默认值；`hongguo-library` 的读取兼容层继续把历史空值解析为 `hongguo`，从而兼容 v4 `entry_json`、旧 fixture 和旧客户端请求。
- 新响应序列化时始终写 `provider_id`。旧字段 `series_id`、`video_id`、`source=web`、`next_offset` 在迁移期保留，避免大爆炸式客户端迁移。
- 新请求省略 `provider_id` 时由 host 请求归一化层使用注册项声明的默认 Provider；当前产品装配的默认值仍是 `hongguo`。显式 `provider_id` 与 legacy `source` 冲突时拒绝，不猜。
- 去重键统一为 `(provider_id, kind, native_id)`。任何跨 Provider 标题去重、季关系、收藏/历史查找都不允许。

替代方案“只用全局唯一字符串 ID”被否决：会把平台、ID 格式和迁移策略重新压回一个字段，且无法验证来源；也容易让两个平台的同名 ID 碰撞。

### 3. 搜索 API、cursor 与聚合

保留现有单来源 API 作为兼容入口：

- `GET /api/v1/search?q=&offset=&source=web[...]` 继续表示红果网页搜索，返回现有 `SearchResult`，新增 `provider_id=hongguo`。
- 新增 `GET /api/v1/search?q=&provider_id=...` 表示单 Provider 搜索；`offset` 只在红果 web 兼容线路使用。
- 新增 `GET /api/v1/search/aggregate?q=&providers=all|xifan,hema` 返回聚合组：

```text
AggregateSearchResult {
  groups: [
    {
      provider_id, display_name, route_id?,
      items: Drama[],
      has_more: bool,
      next_cursor?: string,
      state: "ok" | "partial" | "failed" | "unsupported",
      error?: ProviderFailure
    }
  ]
}
```

`route_id` 只用于诊断和错误恢复，不作为普通用户来源名。

分页不用跨 Provider 的 offset：

- cursor 是 128-bit 随机不透明 ID；host 在内存中保存有界 continuation 状态（初始上限 2048 条、15 分钟 TTL、单条 64 KiB）。
- cursor 状态绑定 `provider_id`、能力、规范化 query/filter、创建时间和线路私有 continuation；如果线路失效，cursor 明确失败，UI 提供重新从第一页开始，不静默换页。
- 客户端不得拼接、转换或跨 Provider 使用 cursor；`next_cursor` 为空表示该组终止。
- 旧红果 `next_offset` 和 `source=web` 仍由兼容适配器产生，新客户端只依赖 cursor。

聚合执行：

- 最多 8 个启用 Provider，并发查询；每 Provider 独立 deadline（初始 8–12 秒），整页总 deadline 15 秒。
- 每个 Provider 的失败被收敛为 `ProviderFailure`（`unsupported`/`timeout`/`unavailable`/`invalid_response`/`access_denied`/`rate_limited`/`plugin_error` 等），不丢弃其他组。
- 全部失败返回聚合失败；部分成功返回 `groups`，不得把失败组显示成空结果。
- 续页按组单独请求，只带该组 cursor；不得为了补一组而重刷其他组。
- 组内按 Provider 原始顺序去重；不同 Provider 的相同 native ID 或相同标题保留为不同结果。

搜索建议的交互取舍：

- 在“全部来源”模式下，搜索框下方优先显示最近搜索和发现内容，不把某一个平台的 suggestions 冒充全平台建议。
- 选中具体 Provider 后，使用该 Provider 的 `suggestions` 能力；无该能力时不显示建议区，或显示明确的不可用状态。
- 这避免为了“全部”而先做一套跨 Provider 建议聚合协议；未来可在不改变身份模型的前提下扩展。

### 4. Provider registry 与运行时装配

按“协议数据在 core、通用运行时有独立 package、平台实现各自独立、host 只做组装”拆层：

- `hongguo-core` 只保存 DTO、枚举、Provider/Route/ContentRef、能力与插件 manifest 等 wire 数据以及协议常量；不包含 `CatalogBackend` SPI、请求校验、错误语义、默认来源、存储迁移或 I/O，也不引用任何实现 crate。
- `crates/provider-runtime` 是独立通用运行时，持有 `CatalogBackend`、`PlaybackBackend`、`ProviderRegistration` SPI、查询与身份校验、错误码/文案和播放请求；不得引用红果、插件运行时或具体平台协议。
- `crates/playback-host` 是独立的通用播放宿主，持有任务去重、取消、候选身份校验、媒体准备和 opaque handle 发布；只依赖通用运行时与媒体层，不得包含任何平台解析或业务实现。
- `crates/provider-hongguo` 是独立 crate，持有现有 `CatalogClient`、网页目录、App 目录和播放线路，并由自己的 `registration()` 完整声明 descriptor、`hongguo.web`／`hongguo.app`、`CatalogBackend`、`PlaybackBackend`、默认来源和旧请求／原生 ID 策略；它不依赖 provider host。后续平台按同一模式新增 `crates/provider-<id>`。
- `crates/provider-plugin` 是独立的插件运行时 package，负责声明式 HTTP、远程服务、安装记录与插件 backend。
- `crates/provider-host` 只消费注入的 `ProviderRegistration`，保存不可变描述符、能力、线路优先级和启用状态；请求使用一个快照，启停时原子替换快照。它不依赖、不构造也不按 ID 特判任何具体平台，默认来源、legacy search 和更严格的 native ID 规则均由注册项或 backend 声明。
- 内置 Provider 默认启用；外部 Provider 默认停用，只有用户显式启用后才进入 registry。
- 重复 Provider/route ID、无效 descriptor、协议版本不兼容在初始化阶段失败，不发布 ready。
- `services/core-api`、HTTP 和 native bridge 的目录查询共享 `hongguo-provider-host` 的同一 registry snapshot；装配入口把各 Provider crate 导出的 `ProviderRegistration` 注入 host，账号、库、媒体等能力也由入口注入各自实现 crate，不再假定 `hongguo-core` 内含业务服务，也不各自构造唯一目录客户端。
- 新增内置平台时只新增独立 provider crate 并导出完整注册工厂，再在应用装配入口注入 host；不修改 host 的平台分支、`hongguo-core` 的协议类型或页面层。
- 顶层 `Capabilities` 保留旧布尔值作为兼容摘要，但必须由 registry 的实际可用能力推导；状态接口新增 Provider 列表。`GET /api/v1/providers` 提供 UI 所需的显示名、启用状态、能力、版本、publisher、签名/信任状态；敏感域名、secret 和内部健康细节只在本地设置详情中按需返回。

配置与插件状态：

- 内置启用状态和外部 Provider 安装记录由 Rust 持久化在应用私有目录，权限 0600/0700。
- 插件 manifest 不含 secret；用户提供的远程服务 token/header 使用 host-owned secret 引用，首版存应用私有配置文件，后续可迁移系统 keychain，不写入日志/数据库普通列。
- 状态/错误只暴露脱敏类别，不暴露 token、私有 endpoint、cookie 或插件内部堆栈。

替代方案“每个进程/每个 transport 自建 registry”被否决：HTTP/native 状态会漂移，插件启停和 capability 也会不一致。

### 5. 播放只做同 Provider 线路回退

`PlaybackRequest` 增加 `provider_id`，历史检查点也带 Provider。解析流程：

1. 验证 Provider、内容族、series/video native ID、质量和 codec。
2. 在选中 Provider 的 resolver route 中按优先级/预算尝试；每次模型返回都验证 series/video/Provider 身份。
3. 同 Provider 可回退：网页 → App → SDK/remote 等，具体顺序由 Provider 声明。红果先保留现有 `PlaybackSource` 家族和 8/14/8 预算，避免改变已验收行为。
4. 访问拒绝、地区限制、DRM/付费拒绝、身份不匹配、配置错误停止回退；空响应、可恢复 transport、媒体准备失败可按预算继续。
5. 候选只有经过 host 媒体校验和准备后才变成可播；客户端只拿本地 opaque 媒体句柄，不拿上游 URL。

媒体候选抽象：

- `PlaybackCandidate` 绑定请求中的 Provider、series、video 和产生它的 route，包含 `MediaKind`、host-only `MediaRepresentation`（地址、可选 codec、高度和宿主媒体准备可能使用的 key）及候选声明的质量集合。
- 插件候选不接受自定义 header、cookie、本地路径、任意代理或 CENC key；宿主以 Provider 的网络策略校验地址和 redirect。地址不进入客户端响应或普通诊断。
- MP4 保留 Range/完整文件的既有媒体投递；有限 VOD HLS 由宿主懒加载并改写主/子播放列表、分片、初始化段与 AES-128 密钥，客户端只拿根句柄派生的不透明路径。
- 直播、SAMPLE-AES/DRM、未知 URI 标签和超限资源明确失败；字幕、转码和平台解码器差异不在此变更承诺范围。
- 插件返回的媒体 URL 仍由 host 做 HTTPS/域名/私网/redirect/大小/超时校验；不允许插件提供本地路径或任意代理目标。

替代方案“失败后按标题找另一个平台”被否决：标题、集数、剪辑版本、地区版权都不能证明作品身份；自动替换会产生错误的续播和历史。

### 6. Library v5：Provider-qualified 本地事实

SQLite 从 v4 升到 v5，迁移在一个 `IMMEDIATE` 事务内完成，先做与现有 v4 相同的完整性/owner 检查和备份：

- `history` 改为 `(provider_id, series_id)` 复合主键，`entry_json` 保持可读；旧行填 `hongguo`。
- `favorites`、`sync_outbox`、`sync_hidden`、`guest_import_watermark`、`sync_backfill`、`sync_metadata` 等含 series 身份的表增加 `provider_id`，旧行填 `hongguo`，对应唯一键改成复合键。
- `recent_searches` 是 query 维度，不增加 Provider；搜索词可跨来源复用。
- 迁移保留时间戳、完成状态、集数、位置、时长和原始 native ID；不导入任何旧客户端数据，不删除未知 Provider 行。
- 新写入非 `hongguo` Provider 的本地历史/收藏可以保存在本地；旧账号同步队列不接受它们，UI 不得声称这些记录已云同步。等 `migrate-account-library-sync` 明确扩展 Provider 后再接远端。
- 迁移失败保留 v4 原库和 `.before-v5-<nonce>.sqlite3` 备份；v5 是向前迁移，不回滚删除列。旧版本应用拒绝打开 v5 并保留文件。

`LibraryChange`/`Progress`/`Remove` 增加可选 `provider_id`；wire 层把缺省表示为空字符串，由 `hongguo-library` 的兼容归一化层解析为历史 `hongguo`，返回的 `Drama`/`Entry` 总带 Provider。移除和清空只影响指定 Provider 的选定条目，不能删除同名 native ID 的其他 Provider 记录。

### 7. 外部插件：声明式 HTTP、远程服务优先，WASM 后置

插件 manifest 的稳定字段（版本化 JSON，签名覆盖安装字节）：

- `manifest_version`：基础目录能力使用 v1；新增声明式播放映射的 manifest 使用 v2，宿主兼容读取两者
- `plugin.host_protocol_min/max`：声明宿主协议兼容范围
- `provider`：稳定 ID、显示名、能力、线路
- `plugin`：版本、publisher、签名 key/fingerprint、host 兼容范围
- `permissions`：网络域名、能力、可选插件配置项
- `routes`：declarative 模板或 remote base URL

签名与信任：

- 使用 Ed25519 detached signature（仓库已有 `ring` 可用）；host 校验证书/公钥和 manifest 原始字节，签名失败不展示为可启用。
- 本地作者通过独立 `hongguo-plugin-author` 工具生成密钥、检查 manifest 并对最终字节签名；工具还可用宿主适配器和网络守卫显式探测搜索、两页续读、详情与播放候选，按宿主规则拒绝缺失或不推进的游标，输出不含媒体地址、游标内容或正文。该工具不链接进产品运行时，也不能替代媒体投递、安装和真实宿主验收。
- 内置 Provider 的信任根随应用发布；第三方首次安装采用显式 TOFU（展示 publisher/fingerprint），更新必须匹配同一 key，key 变化或新增权限要求重新确认。
- 签名只证明包完整性和发布者连续性，不等于内容合法；host 仍做网络、媒体和权限检查。

声明式 HTTP：

- manifest 声明 method、allowlisted host、路径/查询模板和 JSON/XML 字段映射；host 执行请求和映射，不执行任意脚本。
- 不允许模板读取文件、环境变量、SQLite、UI 或宿主凭据；header 只允许 host 允许的集合，secret 通过 host-owned 引用注入。
- 这是 MacCMS/简单 JSON API 的首选接入方式，开发和审计成本低。

远程 Provider 服务：

- 固定 HTTPS base URL，协议操作按实现进度逐步开放：当前包括 `search`、`detail`、`episodes` 和 `playback_resolve`；请求只带必要的 query、cursor、Provider/native ID、播放选项和插件配置。
- 响应必须带 Provider 身份、cursor 和规范化媒体候选；host 不发送账号 session、cookie、历史或宿主 secret。
- 远程服务自己的凭据属于该服务，不进入 host；host 只校验其返回的媒体候选。
- 播放解析可由远程线路或声明式 HTTP 模板实现；后者只映射响应字段并要求剧集／视频身份与请求一致。声明了 `playback_resolve` 却没有对应播放操作的 manifest 会被拒绝。两种线路返回的 HLS 候选都进入宿主校验、网络代理和平台播放能力边界，不能借契约可表示来声称任意 HLS 都可播。
- 远程不可用只影响该 Provider 组，不拖垮本地红果。

本地代码：

- WASM 后置，作为可选沙箱：显式 import 能力、CPU/内存/时间限制、无 ambient filesystem/network/DB/UI/player 访问。
- 首版不加载第三方原生动态库；`.so`/`.dll`/`.dylib` 不是插件格式。内置 Rust 实现随应用编译，不承诺跨动态库 ABI。
- 插件不能直接操作 UI、SQLite、文件系统、播放器或宿主凭据，只返回规范数据/候选/错误。

宿主网络与媒体边界：

- 所有插件请求走统一 HTTP client：HTTPS（测试仅显式 loopback）、无 proxy、域名 allowlist、拒绝 userinfo/fragment、解析并校验所有地址、防 DNS rebinding、redirect 逐跳校验、超时、响应大小和并发上限。
- 媒体候选走同一策略，且 prime/segment/playlist 的域名必须在 manifest 声明；不把上游 URL、cookie、签名参数或本地路径返回客户端。
- 解析响应有字节/嵌套/行数上限；错误只留稳定 code 和脱敏阶段，不记录 body。

替代方案：

- 原生动态库：ABI、崩溃隔离、Android/TV 架构和供应链风险过高，否决。
- 先做 WASM：安全模型和跨平台运行时工程量大，且没有第二个真实 Provider 前无法验证协议，后置。
- 任意 JS：需要完整 JS 运行时和权限模型，收益/风险比不如声明式 HTTP + 远程服务，首版不做。

### 8. 页面交互

#### 现有页面映射（原型约束）

Provider 能力必须嵌入现有信息架构，不新增一级导航，也不把已经存在的页面流程改写成另一套交互：

- 桌面搜索：查询仍由现有标题栏搜索框提交；来源页签放在搜索页标题下方，使用现有分段 tabs 样式。结果使用同一内容列的单个 `PosterCard` 网格；`全部` 时来源交错并在卡片上显示小来源标，单来源时隐藏来源标。
- TV 搜索：沿用“左侧编辑区 + 右侧结果车道”；来源页签放在右侧结果区顶部，与“清除搜索”同一行；左侧保留搜索框、遥控键盘和最近搜索。右侧只显示一个结果网格、来源状态与一个加载更多动作。
- 观看记录/收藏：沿用现有桌面 tabs + 整行可点击的 `ResultCard`，以及 TV 顶部片库栏 + 列表；来源过滤放在 tabs/操作栏之后。来源 badge 是记录信息，不新增“继续观看”主按钮；不可用记录才提供到内容源设置的恢复动作。
- 内容源：作为现有设置的“内容源”面板进入，桌面沿用设置 tabs，TV 沿用左侧设置 rail；不增加侧栏或 TV 顶栏的一级“内容源”入口。
- 插件确认与安装：复用现有 `ConfirmDialog` 的遮罩、焦点恢复和确认语义。安装完成后 Provider 保持停用，用户在设置行中显式启用；不在安装按钮上同时完成“安装 + 启用”。
- 页面视觉、控件尺寸、字体、间距、焦点和动效继续取现有主题与组件 token；原型中的 Provider 标识只补充身份，不形成第二套设计系统。

#### 共享状态与控件

在 `packages/app` 增加 Provider 作用域状态，不让各页面复制：

- `providers()`：从 `GET /api/v1/providers` 读取的启用 Provider 与能力。
- `searchScope: 'all' | provider_id`；每个来源仍独立保存 `items/cursor/loading/error/generation`。多来源聚合请求一次返回全部来源，切换页签只切换可见投影，不重复请求；`全部` 时按来源顺序交错为一个网格，底部一个加载更多并发推进所有仍有下一页的来源，单来源页签只推进该来源。
- `pageScope: Map<section, provider_id>` 与每 Provider 的页面快照（选择器、已加载页、滚动锚点、焦点来源）。
- 所有异步操作带 generation/AbortController；query、Provider 或页面选择变化时取消旧组，迟到响应不得发布。

在 `packages/ui` 增加有限共享原语：

- `ProviderBadge`：在 `全部` 混合网格的卡片上显示来源文字，单来源页签不重复显示；不用颜色单独传达来源。
- `ProviderTabs`：桌面复用官方 `Tabs`/`TabsList`/`TabsTrigger` 分段样式；TV 用同一标签语义的官方 `Button` 下划线样式页签（`tvFocusClass`），因为官方 `Tabs` 的内部 roving 焦点在 Android TV D-pad 下不可达；只有一个搜索来源时不显示。
- `ProviderStatus`/`ProviderNotice`：在网格上方就地显示来源加载、部分失败、不可用、未启用与按来源重试；不为每个来源保留独立列表或独立加载更多。
- 设置中的 `PluginRow`/`PluginPermissions`：复用 `SettingsRow`、`SettingsSection`、`ConfirmDialog`。

不新增单独主题或布局系统；颜色、间距、字号、焦点环和 motion 都取现有 token。

#### 搜索

- 搜索页显示来源页签：`全部` + 所有启用且支持 search 的 Provider；只有一个搜索来源时不显示页签。
- 多来源查询使用聚合搜索接口一次取回全部来源；`全部` 只渲染一个结果网格，按来源顺序交错各来源结果并在卡片上显示来源标；选择单一来源后同一网格只显示该来源并隐藏来源标；切换页签复用结果、不重复请求。
- 底部只有一个“加载更多”：`全部` 时并发推进所有仍有下一页的来源，单一来源时只推进该来源。每个来源仍独立保存 cursor、loading、error 和 focus；某来源失败不替换其他来源结果，网格上方按来源名内联提示并只重试该来源。
- 同名剧不合并；去重只在同一来源内按 native ID 进行，跨来源相同 native ID 仍是不同卡片。
- 从详情返回时恢复当前来源页签、锚点和焦点；新查询失效时不恢复旧结果。
- 搜索建议：`全部` 模式不把单一平台建议冒充全平台建议；选中具体 Provider 时才请求其 suggestions。最近搜索仍全局可用。
- 空状态区分“这个关键词在当前范围没有结果”和“部分/全部来源失败或不可用”；不能用普通空状态掩盖失败。

#### 发现、分类、榜单、日历

- 页面数据的 Provider 是页面作用域，不是全局“当前平台”隐式状态。切换来源取消旧请求并切换该页面的选择器和快照；不把 A 的 filter ID 发给 B。
- 只有一个支持该页面的 Provider 时，页头显示来源标签，不显示一个没有选择意义的单选项。
- 多个 Provider 支持时，页头显示紧凑的来源选择。每个 Provider 保留上次已提交的选择器、已加载页、滚动位置和焦点；切回时恢复，除非有更新的用户输入。
- 选中的 Provider 不支持该页面时，显示“该来源暂不提供此页面”的命名状态和可用来源切换，不显示空列表。
- Home/发现页若同时展示多个 Provider 的内容，每个区块必须有来源标识；不将不同平台的同名内容拼成一个视觉卡片。
- 现有分类、榜单、日历、推荐、演员和季页面的内部选择器/分页语义不变，只加 Provider 维度和能力判断。

#### 详情、历史与播放

- 详情页头显示 Provider badge；详情、季、演员和推荐保持同一 Provider。Provider 不支持演员/季时隐藏对应区块并给出能力说明，不显示空数据。
- 历史/收藏条目显示 Provider badge；可增加“全部来源”过滤。Provider 被停用/移除时，条目显示“来源不可用”，提供去设置启用或重试，不自动打开同名剧。
- 继续观看按 `provider_id + series_id + video_id` 恢复；播放器错误只提供重试、同 Provider 的其他线路或返回，不提供“换到另一个平台同名剧”的自动操作。
- 播放成功/失败都保持原详情来源；返回搜索/历史时恢复原组和焦点。失败不写新历史。

#### 内容源设置

- 设置新增“内容源”面板（桌面 tab、TV rail），与现有设置模型一致。
- 列表显示：显示名、内置/第三方、启用开关、能力摘要、版本、publisher、签名/信任状态、允许域名、权限、最近一次脱敏错误。
- 操作：添加（本地签名包或 HTTPS manifest URL；TV 使用可用的 host 选择器或 RemoteKeyboard URL 输入）、启用/停用、更新、移除、查看详情。
- 启用第三方前必须确认权限和网络域名；更新新增权限/域名必须重新确认；禁用立即从 registry 排除并取消 pending 请求；移除保留历史并明确显示“历史仍在，但来源不可用”。
- 插件错误只影响该行/该 Provider，不阻塞设置页；桌面键盘和 TV 遥控都能到达列表、详情、确认框和返回操作。

#### 焦点、无障碍与动效

- 来源页签、结果卡、加载更多、重试、设置行和确认框都使用语义控件；混合网格来源标文字、卡片 accessible name 与错误提示包含 Provider 名称，不能只靠颜色。
- 异步追加完成不抢焦点；如果当前焦点控件消失，回到来源页签或加载更多等稳定控件。TV 左右/确认/返回按现有 CardControls/RemoteFocusScope 规则处理。
- 支持系统字号放大、浅深色和 reduced motion；Provider badge 与错误提示在 200% TV 字号下仍可读，不新增高频动画。
- 首屏聚合加载显示一个整体加载状态，不堆叠多个大型 skeleton；来源重试和续页在网格上方/底部显示紧凑状态，不新增多份列表骨架。

### 9. 契约、HTTP/native 与生成

建议新增/调整的契约面：

- `GET /api/v1/providers`：启用/已安装 Provider 摘要。
- `GET /api/v1/providers/{provider_id}`：本地设置详情（权限、域名、最近错误；不含 secret）。
- `POST /api/v1/providers/change`：`install|enable|disable|update|remove` action，严格请求体上限、签名校验、用户确认版本；仅本地权威入口，不暴露 media listener。
- `GET /api/v1/search/aggregate`：聚合搜索组。
- 现有 `search`、`series/detail`、`series/seasons`、`series/next-season`、`search/suggestions`、`actors/works`、`category`、`lists/*`、`play/info`、`library` 增加可选 `provider_id`，省略时由 host 请求归一化层使用注册项声明的默认 Provider，library 兼容层按历史 `hongguo` 解释旧本地记录；core 不执行默认策略。
- 现有 `source=web` 兼容输入只在 hongguo web 线路解释；新客户端使用 `provider_id`。
- `GET /api/v1/status` 的 `capabilities` 增加 Provider 摘要/能力事实；旧布尔字段保留并由实际能力推导。

所有 DTO 由 Rust + utoipa 生成，更新 `packages/contracts` 与 `packages/core-client`。native bridge 复用同一 `provider-host` registry 和 HTTP-shaped request contract，不复制搜索/插件逻辑；media listener 仍只提供 opaque media。

### 10. 分阶段落地

阶段 1：红果 Provider 化（不改用户可见行为）

- 加身份模型、registry、Provider/route 描述、兼容字段和 v5 迁移。
- 把现有红果网页、目录、播放线路包成 hongguo route；搜索/详情/播放/历史回归。
- 只有一个 Provider 时 UI 不显示来源选择，仅显示来源 badge；这是第二个平台前的安全基线。

阶段 2：第二个真实平台（先内置，不先做插件）

- 选结构差异明显的平台（非十进制 ID、不同分页、可能 HLS）实现内置 Provider。
- 验证搜索→详情→选集→播放→历史→重启续播和来源切换；用真实数据/入口验收。
- 若该平台需要 HLS，使用宿主有限的 VOD HLS 投递并完成真实平台解码验收；不支持的特性保持明确失败。

阶段 3：聚合浏览和页面作用域

- 聚合搜索 API/UI、组级续页、部分失败、来源 badge、发现/分类/榜单/日历的 Provider 选择与状态恢复。
- 历史不可用来源、详情/播放返回来源和 TV 焦点矩阵。

阶段 4：第三方插件

- 先声明式 HTTP，再远程服务；manifest 签名/权限/安装启停/设置面板/一致性测试。
- 插件协议只在第二个真实 Provider 验证后冻结。WASM 后置。

阶段 5：后续能力

- 账号 Provider 能力、跨平台显式同作品映射、插件市场、下载、HLS 直播/DRM/字幕等高级特性、DASH 与 WASM 沙箱，分别以独立变更推进。

## Risks / Trade-offs

- [历史迁移失败或 ID 碰撞] → 先备份、事务迁移、v4 兼容读取、复合键迁移测试；未知 Provider 行保留，不做破坏性回滚。
- [cursor 存内存导致重启失效] → cursor 明确无效并回到第一页；不持久化上游 continuation，避免把临时分页状态写进用户库。
- [聚合搜索延迟/慢 Provider 拖慢整页] → 每 Provider 独立预算 + 总 deadline；组级失败/重试，不把慢来源变成全局错误。
- [多 Provider UI 复杂、TV 焦点易丢] → 单 Provider 隐藏来源选择；共享 Provider 原语；每页状态快照/generation；桌面和 TV 真实宿主验收。
- [插件供应链攻击] → 签名、显式权限、域名 allowlist、无 ambient 权限、宿主网络/媒体校验、TOFU + 权限变更确认；首版不加载原生库。
- [远程服务不可用] → Provider 组级失败，不影响内置来源；用户可停用/重试，不自动替换内容。
- [HLS 协议范围膨胀] → 只承诺有限 VOD、AES-128 和资源上限；直播、DRM/高级加密与字幕明确拒绝，平台解码另行真实验收。
- [和并行播放/账号迁移冲突] → 身份字段扩展而非另建模型；非红果记录不进入旧账号同步队列；按最新迁移版本协调，不声称并行变更已完成。
- [参考项目 GPL 污染] → 只抽象架构，不复制代码/夹具/文案；实现和测试从头编写，记录参考边界。
- [平台条款/版权风险] → 插件不得绕过登录、付费、地区或 DRM；真实 Provider 验收只使用允许的公开/授权数据，不把 fixture 当官网成功。

## Migration Plan

1. 固化现有红果行为矩阵：搜索、详情、季、播放、历史、TV/桌面焦点；记录当前 v4 数据库和 fixture 基线。
2. 实现 Provider/ContentRef/Route/registry 和兼容 DTO；先把现有 `CatalogClient`、`PlaybackService` 包成 hongguo Provider，保持现有路由行为。
3. 实现 v5 迁移、复合键历史/收藏/同步表适配；在旧库副本上验证迁移、失败保留、重开和回滚边界。
4. 增加 `provider_id` 到现有 HTTP/native 端点，由 host/library 兼容层解析省略值；生成 OpenAPI/TS，迁移 `core-client`/`app`；先验证单 Provider 无 UI 回归。
5. 接入第二个真实 Provider；以真实入口验收搜索、详情、选集、播放、历史和来源切换；决定是否启用 HLS。
6. 实现聚合搜索/组级 cursor/部分失败，再做页面来源选择、历史不可用状态和设置内容源面板；桌面/TV 分别验收。
7. 实现声明式 HTTP 插件和远程服务插件，完成签名、权限、网络/媒体边界和 conformance；最后才评估 WASM。
8. 回退：代码和生成契约按变更整体回退；数据库 v5 只向前兼容，旧版本拒绝打开并保留文件，不通过删除 Provider 列或用户历史回退。插件可停用/移除，历史和本地数据始终保留。

## Open Questions

- 第二个真实平台选哪一家？在阶段 2 依据允许的访问方式、ID/分页差异、HLS 需求和真实可验收性选择；该选择不改变 Provider/Route 契约，但会决定 HLS 投递是否进入阶段 2。
