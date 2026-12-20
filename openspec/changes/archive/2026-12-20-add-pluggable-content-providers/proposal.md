# Proposal

## Why

当前目录、播放、历史和页面交互都把红果官网/App 协议与十进制 ID 当成全局事实。只要增加一条官方 App、网页、第三方 SDK 线路，或接入另一个短剧平台，身份、分页、历史、播放回退和 UI 就会出现第二套分支。应在更多页面和数据面继续堆叠之前，抽出平台、线路与取源器边界。

## What Changes

- 引入 `provider_id + native_id` 的持久化内容身份，旧游客历史、收藏与检查点迁移为 `hongguo`，保留原时间戳和恢复位置。
- 区分 Provider（平台）、Route（同一平台的取数线路）与 Resolver（剧集取源器）。App、网页、SDK、远程服务是红果 Provider 内的线路，不成为会复制搜索结果和观看记录的独立平台。
- 建立 Provider registry 和能力片段：`detail`、`episodes`、`playback.resolve` 为必需，`search`、`browse`、`suggestions`、`seasons`、`rankings`、`calendar`、`account`、`share_resolve` 按需实现；不支持的能力返回明确 `unsupported`，不得以空列表伪装成功。
- 把页码 `offset` 改为绑定 Provider、能力、查询条件和有效期的不可伪造 cursor；聚合搜索保留每个 Provider 的独立 cursor，并允许部分成功。
- 播放只允许在同一 Provider 内按线路回退，禁止按标题自动跨平台换源。插件输出规范化媒体候选；MP4 先落地，HLS 等媒体种类在第二个真实平台需要时进入同一宿主校验与投递边界。
- 外部插件先支持声明式 HTTP Provider 与远程 Provider 服务，使用版本化 JSON 契约、签名 manifest、显式权限和宿主网络/媒体校验；WASM 沙箱后置，原生动态库不作为公开插件 ABI。
- 页面交互按 Provider 设计：搜索的“全部/指定来源”、分组结果、来源标识、逐来源续页和部分失败；浏览页的来源切换与能力缺失降级；详情、历史、续播和播放错误保留 Provider 身份；设置中管理内容源与第三方插件。
- 保留现有红果页面语义和兼容字段，新增字段由 Rust 生成 OpenAPI/TypeScript；不自动合并不同平台的同名剧，也不把通用账号协议、DRM 绕过、插件市场或首版 Android TV 本地 WASM 运行时纳入承诺。

## Capabilities

### New Capabilities

- `provider-registry`: Provider/Route/能力描述、命名空间、注册与启停、wire 兼容和本地身份迁移。
- `provider-catalog`: Provider 限定的搜索、详情、选集、浏览、不可伪造 cursor、聚合部分成功与结果来源。
- `provider-playback`: 同一 Provider 内的线路选择、取源候选、媒体种类、回退预算、取消和脱敏错误。
- `provider-plugins`: 声明式 HTTP/远程服务插件契约、manifest、签名、版本、权限、信任边界与安装生命周期。
- `provider-browsing`: 搜索来源选择与分组、来源标识、部分失败、能力缺失降级、历史/播放连续性、插件管理界面及桌面/TV 交互。

### Modified Capabilities

- `catalog-query`: 红果网页查询由单例目录改为红果 Provider 的受控线路，响应和持久化身份带 Provider 限定。
- `guest-history`: 历史记录、移除和检查点使用 Provider 限定身份，数据库迁移保留旧红果记录。
- `series-seasons`: 季关系和后继确认限定在同一 Provider，禁止跨平台推断。
- `search-continuation`: 续页使用 Provider 独立 cursor，聚合搜索允许多来源独立追加和部分失败。
- `typed-search-suggestions`: 建议按 Provider 能力读取并返回来源限定身份；原红果建议约束继续有效。

## Impact

- Rust：`crates/core` 只扩展 wire DTO、枚举、schema 与协议常量；通用 SPI、校验、错误语义和媒体候选进入 `crates/provider-runtime`，平台与能力实现分别进入 `provider-hongguo`、`provider-plugin`、`provider-host`、`network`、`library`、`media` 等独立 crate；`http-api`、`native-bridge`、`services/core-api` 只做装配。
- 契约与客户端：`packages/contracts`、`packages/core-client`、生成的 OpenAPI/TypeScript；旧字段在迁移期保持可读，新客户端必须使用 Provider 限定身份。
- 页面：共享 `packages/app` 与 `packages/ui` 的搜索、发现/分类/榜单/日历、详情、历史、设置和播放器；桌面与 TV 共用状态和语义，仅布局与输入适配不同。
- 数据：SQLite library 升级到 v5，历史、收藏、同步队列与季元数据的主键/记录须带 Provider；迁移失败保留原库和备份。
- 兼容与安全：现有红果测试基线保持；新增第二个真实 Provider 作为抽象验收，不先冻结第三方插件协议。参考项目 `jackotom/hongguo-drama` 为 GPL-3.0，只参考架构，不复制实现。插件不得绕过登录、付费、地区、DRM 或平台访问限制。
