# 内容源、线路与第三方插件

本文记录内容源抽象中长期稳定的身份、边界和生命周期。页面状态归 `packages/app`，控件与焦点归 `packages/ui`，持久状态和网络执行归 Rust；当前实现范围以代码和 [OpenSpec 变更](../openspec/changes/add-pluggable-content-providers/) 为准。

## 术语

| 术语       | 含义                                                                                       |
| ---------- | ------------------------------------------------------------------------------------------ |
| Provider   | 一个稳定的内容平台命名空间，例如 `hongguo` 或第三方 `provider_id`；历史、收藏和详情不跨域  |
| Route      | Provider 内的一种读取方式，例如 App、网页、SDK、远程服务或声明式 HTTP；线路不产生新平台    |
| Resolver   | 在同一 Provider 内把剧集解析为宿主可播放媒体；不能按标题跨平台替换身份                     |
| ContentRef | `provider_id + kind + native_id` 的复合身份，原生 ID 按不透明有界字符串保存                |
| Plugin     | 宿主可安装的 Provider 包；当前接受签名 manifest 描述的远程或声明式插件，远程插件可解析播放 |

当前内置的 `hongguo` 把既有 App／网页解析器包装成线路。省略 `provider_id` 的旧请求由 host 请求归一化层解析为内置来源；`hongguo-core` 不保存平台常量、默认来源或旧数据补齐规则。项目的分层和数据源抽离参考了同类开源项目的产品思路，但没有复制其 GPL 代码、文案或数据结构；本仓库代码仍按根许可证发布。

## 代码分层

| Package / crate                                                                                       | 职责                                                                                                                             |
| ----------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `hongguo-core`（`crates/core/`）                                                                      | 仅 wire：DTO、枚举、schema、plugin manifest 数据和协议常量；不含 `impl`、请求校验、错误语义、SPI、I/O 或平台策略                 |
| `hongguo-provider-runtime`（`crates/provider-runtime/`）                                              | 通用运行时：目录与播放 SPI、输入校验与归一化、错误码/文案、内容身份与描述符验证；不含任何平台实现                                |
| `hongguo-playback-host`（`crates/playback-host/`）                                                    | Provider 无关的播放会话、任务去重、取消、候选校验和媒体准备；不包含红果或插件的取源逻辑                                          |
| `hongguo-provider-hongguo`（`crates/provider-hongguo/`）                                              | 内置红果实现：目录客户端、网页／App 解析、账号 Passport、红果播放取源与签名、descriptor 和 `PlaybackBackend` 适配器              |
| `hongguo-provider-plugin`（`crates/provider-plugin/`）                                                | manifest 验签与安装记录、声明式 HTTP／远程服务 backend、远程播放解析                                                             |
| `hongguo-provider-host`（`crates/provider-host/`）                                                    | 不可变 registry、聚合搜索、cursor、插件生命周期与内置／插件 backend 组合                                                         |
| `hongguo-network`（`crates/network/`）                                                                | 外部 Provider 与插件的共享 HTTPS 网络守卫、域名固定、重定向和响应边界                                                            |
| `hongguo-library`、`hongguo-media`、`hongguo-radar`、`hongguo-watch-statistics`、`hongguo-diagnostic` | SQLite／迁移／写队列、MP4 媒体准备、雷达、观看统计和状态诊断的独立实现                                                           |
| `hongguo-http-api`、`hongguo-native-bridge`、`hongguo-core-api`                                       | HTTP／native／进程装配；目录通过 `provider-host`，账号、播放、存储、媒体等按入口注入对应实现 crate，不能假设 `core` 内含业务服务 |

增加内置平台时应新增独立 `crates/provider-<id>`，在 `hongguo-provider-host` 的组合入口注册 descriptor、目录 backend 和可选播放 backend；wire 类型从 `hongguo-core` 引入，SPI、校验和错误语义从 `hongguo-provider-runtime` 引入，由 `hongguo-playback-host` 统一执行播放会话与媒体准备。外部平台优先走 `hongguo-provider-plugin`，无需把平台代码编译进 core 或页面包。省略 `provider_id` 的兼容归一化、旧 SQLite 行的来源补齐和旧 JSON 迁移都在 host／library 实现层；core 只声明可选字段及空默认值，不包含 `hongguo` 常量或默认策略。`hongguo-core` 的 boundary test 会拒绝 runtime 依赖、trait、业务函数、Provider/地址实现标记，并只允许审查过的 wire 反序列化辅助函数。

## 当前能力边界

- 远程插件可执行 `search`、`detail`、`episodes` 和 `playback_resolve`。播放能力必须至少有一条远程线路；解析结果中的 Provider、剧集和视频身份必须与请求完全一致。
- 插件播放候选可声明 MP4 或 HLS。宿主当前只投递 MP4；HLS 会保留到宿主并明确返回 `PLAYBACK_UNSUPPORTED_MEDIA_KIND`，不会假装成功。声明式 HTTP 尚未实现播放解析，只声明 `playback_resolve` 而没有远程线路的 manifest 会被拒绝。
- 插件候选只能返回宿主私有的媒体地址、可选质量和普通 AVC／HEVC codec；不接受自定义 header、cookie、本地路径、任意代理或 CENC key。宿主按 manifest 域名策略校验初始地址和每一跳 redirect，再准备稳定媒体。
- `browse`、`suggestions`、`seasons`、`rankings`、`calendar`、`account` 和 `share_resolve` 仍会在插件安装时被拒绝，而不是显示为空成功。
- 支持两类插件：按版本化协议返回规范化数据的远程服务，以及只执行有界 HTTP 模板和字段映射的声明式 JSON／XML Provider。
- 不加载第三方 `.so`、`.dll`、`.dylib`，不执行任意本地脚本，也不让插件直接访问 UI、SQLite、文件系统、播放器或宿主凭据。
- App、网页和 SDK 都可以作为 Route 来源；新增平台优先实现 Provider 插件，而不是改搜索页、历史表或播放器来判断平台。

## Manifest 与生命周期

manifest 必须声明协议版本、稳定 `provider_id`、显示名、发布者、插件版本、Ed25519 公钥、宿主协议范围、能力、线路和网络域名。安装校验原始 manifest 字节的 detached signature，并记录签名密钥指纹。

生命周期由 Rust 拥有并持久化：

1. 安装先验签和校验协议、能力、线路、域名，成功后被加入设置列表但保持停用。
2. 启用前必须确认当前权限哈希；权限或线路范围变化后再次停用，等待重新确认。
3. 更新可替换已安装 manifest；签名密钥变化必须显式确认，否则拒绝。
4. 停用立即把 Provider 排除在新搜索和读取之外。
5. 移除删除安装记录，但不删除或改派已有观看记录、收藏；这些记录显示来源不可用。

设置页的“内容源”沿用现有设置页 tabs、TV 左侧 rail、`SettingsSection`、`SettingsRow`、`ConfirmDialog` 和 `SidePanel`。添加／更新使用同一面板粘贴 manifest 与签名，不虚构平台文件选择器。启用确认展示发布者、签名、域名和能力，并明确插件不能读取本机历史、文件或账号凭据。

## 网络与数据安全

插件请求与远程 Provider 共用 `hongguo-network` 的网络守卫；`hongguo-core` 只定义可被这些实现引用的协议类型：

- 只允许 HTTPS 和 manifest 声明的域名，拒绝 userinfo、fragment、代理环境和未声明跳转目标。
- 每次 DNS 解析结果都会校验并固定，逐跳验证 redirect，阻止私网、loopback 和 DNS rebinding；loopback 只允许显式测试构造。
- 限制连接并发、请求头集合、响应字节数、deadline 和 redirect 次数。
- 远程协议只发送操作、查询／游标、必要身份和插件自己的配置，不发送账号、Cookie、历史或宿主凭据；播放请求只带内容族、质量和解码策略。
- 错误只保留稳定代码和脱敏消息，不把响应 body、URL 参数、token 或插件堆栈写入最近错误。
- 插件返回的媒体地址不进入客户端响应。宿主只发布随机的 `/minireel-proxy/media/<token>` 句柄，Range、大小、期限和释放仍由 `hongguo-media` 管理。

## 身份、聚合搜索和失败

搜索可以选“全部”或显式 Provider。每个启用来源有独立分组、组内去重、独立 cursor 和组级失败；一个来源超时或不可达不会把其他组变成全局空结果。相同原生 ID 在不同 Provider 下仍是不同内容。

详情、选集、历史和续播都保留 `provider_id`。不可用来源不会自动按同名剧切换到另一个平台；播放候选仍必须来自同 Provider 并由宿主校验。Library v5 使用 Provider 限定的复合身份，旧 v4 记录迁移为 `hongguo`。

## HTTP 与 native

HTTP 和 native bridge 共用同一个 `ProviderService` 与生命周期语义；通用播放服务持有同一个 registry 路由边界，只选择请求中的 Provider。内置红果与插件实现通过各自的 `PlaybackBackend` 接入，不回流到 `hongguo-core`：

- `GET /api/v1/providers`：确定顺序的来源列表和能力事实。
- `GET /api/v1/providers/{provider_id}`：本地设置详情，包含信任、指纹、域名、权限和最近脱敏错误，不返回 manifest 字节或签名。
- `POST /api/v1/providers/change`：安装、更新、启用、停用、移除。
- `/api/v1/search/aggregate` 与 `/api/v1/search/aggregate/continue`：分组搜索和组内续页。
- `GET /api/v1/play/info`：按 `provider_id`、剧集、视频和播放选项解析并准备媒体，只返回本地 opaque 句柄。
- `GET|HEAD /minireel-proxy/media/{token}`：按稳定表示读取完整或单个 Range；上游地址、签名参数和插件凭据不越过宿主。

错误码按层区分：无效请求 400，网络越界 403，身份冲突 409，不支持的媒体类型 422，超时 504；聚合搜索中的单个来源失败记录在该组，不让整个请求冒充成功空页。

## 验证入口

```sh
cargo test -p hongguo-provider-hongguo
cargo test -p hongguo-provider-runtime
cargo test -p hongguo-playback-host
cargo test -p hongguo-provider-plugin
cargo test -p hongguo-provider-host
cargo test -p hongguo-network
cargo test -p hongguo-library
cargo test -p hongguo-media
cargo test -p hongguo-core
cargo test -p hongguo-http-api
cargo test -p hongguo-native-bridge
pnpm ui:test --target desktop --filter "content sources install disabled"
pnpm ui:test --target tv --filter "content sources install disabled"
openspec validate add-pluggable-content-providers --strict --no-interactive
```

离线测试使用合成 manifest、签名和 loopback 上游，只证明协议、权限、网络守卫、播放装配和界面接线正确。真实第三方平台入口、真实签名插件、HLS 投递和物理 TV 仍需单独验收；fixture 通过不能替代真实用户流程。
