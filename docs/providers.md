# 内容源、线路与第三方插件

本文记录内容源抽象中长期稳定的身份、边界和生命周期。页面状态归 `packages/app`，控件与焦点归 `packages/ui`，持久状态和网络执行归 Rust；当前实现范围以代码和 [OpenSpec 变更](../openspec/changes/archive/2026-12-20-add-pluggable-content-providers/) 为准。

## 术语

| 术语       | 含义                                                                                       |
| ---------- | ------------------------------------------------------------------------------------------ |
| Provider   | 一个稳定的内容平台命名空间，例如 `hongguo` 或第三方 `provider_id`；历史、收藏和详情不跨域  |
| Route      | Provider 内的一种读取方式，例如 App、网页、SDK、远程服务或声明式 HTTP；线路不产生新平台    |
| Resolver   | 在同一 Provider 内把剧集解析为宿主可播放媒体；不能按标题跨平台替换身份                     |
| ContentRef | `provider_id + kind + native_id` 的复合身份，原生 ID 按不透明有界字符串保存                |
| Plugin     | 宿主可安装的 Provider 包；当前接受签名 manifest 描述的远程或声明式插件，远程插件可解析播放 |

当前内置 `hongguo`、`xifan`（西饭）和 `hema`（河马）：`hongguo` 把既有 App／网页解析器、播放取源、兼容规则和默认来源声明封装为完整注册项；`xifan` 与 `hema` 是按参考项目支持的多来源能力独立实现的额外来源，只声明搜索、详情、选集和 MP4 播放解析，其他能力保持未声明。省略 `provider_id` 的旧请求由 host 读取注册项声明的默认 Provider，而不是读取平台常量；`hongguo-core` 不保存平台常量、默认来源或旧数据补齐规则。项目的分层和数据源抽离参考了同类开源项目的产品思路；西饭与河马的接口适配和解析按公开协议独立实现，没有复制其 GPL 代码、文案、夹具或数据结构，本仓库代码仍按根许可证发布。

## 代码分层

| Package / crate                                                                                       | 职责                                                                                                                               |
| ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `hongguo-core`（`crates/core/`）                                                                      | 仅 wire：DTO、枚举、schema、plugin manifest 数据和协议常量；不含 `impl`、请求校验、错误语义、SPI、I/O 或平台策略                   |
| `hongguo-provider-runtime`（`crates/provider-runtime/`）                                              | 通用运行时：目录与播放 SPI、`ProviderRegistration` 注册契约、输入校验与归一化、错误码/文案、内容身份与描述符验证；不含任何平台实现 |
| `hongguo-playback-host`（`crates/playback-host/`）                                                    | Provider 无关的播放会话、任务去重、取消、候选校验和媒体准备；不包含红果或插件的取源逻辑                                            |
| `hongguo-provider-hongguo`（`crates/provider-hongguo/`）                                              | 内置红果插件包：自有 descriptor、registration、目录与播放 backend、账号 Passport，以及红果专用旧请求／原生 ID 策略                 |
| `hongguo-provider-xifan`（`crates/provider-xifan/`）                                                  | 内置西饭来源：独立 descriptor／registration、搜索／详情／选集／播放解析、高亮标签清理、锁定集拒绝与媒体白名单                      |
| `hongguo-provider-hema`（`crates/provider-hema/`）                                                    | 内置河马来源：独立 descriptor／registration、带站点头的 POST 搜索、`__NEXT_DATA__` 详情解析、免费章节播放与媒体白名单              |
| `hongguo-provider-plugin`（`crates/provider-plugin/`）                                                | manifest 验签与安装记录、声明式 HTTP／远程服务 backend、远程播放解析                                                               |
| `hongguo-provider-host`（`crates/provider-host/`）                                                    | Provider 无关的不可变 registry、聚合搜索、cursor 与插件生命周期；只使用注入的注册项，不导入或构造具体平台实现                      |
| `hongguo-plugin-author`（`crates/plugin-author/`）                                                    | 仅本地开发使用：manifest 校验、Ed25519 签名和开发密钥生成；不进入产品运行时、不持有宿主安装状态                                    |
| `hongguo-network`（`crates/network/`）                                                                | 外部 Provider 与插件的共享 HTTPS 网络守卫、域名固定、重定向和响应边界                                                              |
| `hongguo-library`、`hongguo-media`、`hongguo-radar`、`hongguo-watch-statistics`、`hongguo-diagnostic` | SQLite／迁移／写队列、MP4 媒体准备、雷达、观看统计和状态诊断的独立实现                                                             |
| `hongguo-http-api`、`hongguo-native-bridge`、`hongguo-core-api`                                       | HTTP／native／进程装配；目录通过 `provider-host`，账号、播放、存储、媒体等按入口注入对应实现 crate，不能假设 `core` 内含业务服务   |

增加内置平台时应新增独立 `crates/provider-<id>`，由它导出返回 `ProviderRegistration` 的工厂，完整描述 descriptor、目录 backend、可选播放 backend、默认来源和该平台需要的旧请求／原生 ID 策略；HTTP、native 和开发 API 的装配入口只负责注入这些注册项。`hongguo-provider-host` 不依赖、不导入也不按 Provider ID 特判具体实现，只按通用声明执行校验、分页、生命周期和聚合。wire 类型从 `hongguo-core` 引入，SPI、注册项、校验和错误语义从 `hongguo-provider-runtime` 引入，由 `hongguo-playback-host` 统一执行播放会话与媒体准备。外部平台优先走 `hongguo-provider-plugin`，无需把平台代码编译进 core 或页面包。旧 SQLite 行的来源补齐和旧 JSON 迁移留在 library 实现层；core 只声明可选字段及空默认值，不包含 `hongguo` 常量或默认策略。`hongguo-core` 的 boundary test 会拒绝 runtime 依赖、trait、业务函数、Provider/地址实现标记，并只允许审查过的 wire 反序列化辅助函数。

## 当前能力边界

- 当前内置来源：`hongguo`（默认，具备完整浏览、账号和播放能力）、`xifan`（西饭）、`hema`（河马）。`xifan` 与 `hema` 只声明 `search`、`detail`、`episodes`、`playback_resolve`；`browse`、`suggestions`、`seasons`、`rankings`、`calendar`、`account`、`share_resolve` 为 false，目录调用返回 unsupported，不伪装为空成功。
- 内置西饭：剧集 ID 为 `xifan:<source>:<duanjuId>`，分集为 `xifan:<source>:<duanjuId>:<episodeId>`；搜索使用 Provider 私有页游标，详情与播放都校验 `source`/`duanjuId` 身份。只有 `unlock === true` 的分集可播；`playUrl` 的 302 跳转只允许落在宿主媒体 allowlist `dj.youlishipin.com` 与 `*.heytapdownload.com`，由宿主按 Range 准备 MP4，锁定集返回 `PLAYBACK_ACCESS_DENIED`。
- 内置河马：剧集 ID 为 `hema:<bookId>`，分集为 `hema:<bookId>:<chapterId>`；搜索固定向站点 POST JSON 并携带 `pname`/`Origin`/`Referer`，详情读取页面内 `__NEXT_DATA__` JSON 而不执行脚本，并校验 `bookId` 与章节归属。只有精确字符串 `isCharge === "0"` 的章节可播，优先 `mp4720p` 再 `mp4`，媒体 allowlist 为 `cbread.cn` 与 `*.cbread.cn`；其他章节返回 `PLAYBACK_ACCESS_DENIED`。
- 西饭与河马当前只交付 MP4；不把 HLS 字段当成 MP4 或静默切换容器。内置客户端固定生产 origin、禁用重定向与代理、限制响应大小和请求超时，不发送账号、Cookie、历史或宿主凭据，也不绕过登录、付费、地区或平台访问限制。
- 远程插件可执行 `search`、`detail`、`episodes` 和 `playback_resolve`；`detail` 可内嵌有序 `episodes`，省略时宿主再调用 `episodes` 操作补齐，不会把缺失选集当作完整成功。声明式插件可在受限 HTTP 模板后配置 `search`、`detail`（必须含 `episodes` 映射）与 `playback` 字段映射。声明 `playback_resolve` 时必须至少有一条实现播放操作的远程或声明式线路。
- 播放解析必须核对响应中的剧集和视频身份；远程协议还携带 Provider 身份，声明式结果由宿主绑定已批准的 Provider。候选数组最多 16 项，URL 通过校验后才进入宿主媒体准备。
- 插件播放候选可声明 MP4 或有限 VOD HLS。HLS 主播放列表、子播放列表、分片、初始化段和 AES-128 密钥都由宿主懒加载并改写为不透明句柄；播放器拿不到上游地址。直播/无 `ENDLIST`、SAMPLE-AES/DRM、未知带 URI 标签、单个超过 64 MiB 或会话累计超过 512 MiB 的资源会明确失败。HLS 是否需要额外解码器由平台播放器决定，宿主不转码。
- 插件候选只能返回宿主私有的媒体地址、可选质量和普通 AVC／HEVC codec；不接受自定义 header、cookie、本地路径、任意代理或 CENC key。宿主按 manifest 域名策略校验初始地址和每一跳 redirect，再准备稳定媒体。
- `browse`、`suggestions`、`seasons`、`rankings`、`calendar`、`account` 和 `share_resolve` 仍会在插件安装时被拒绝，而不是显示为空成功。
- 支持两类插件：按版本化协议返回规范化数据的远程服务，以及只执行有界 HTTP 模板和字段映射的声明式 JSON／XML Provider。
- 不加载第三方 `.so`、`.dll`、`.dylib`，不执行任意本地脚本，也不让插件直接访问 UI、SQLite、文件系统、播放器或宿主凭据。
- App、网页和 SDK 都可以作为 Route 来源；新增平台优先实现 Provider 插件，而不是改搜索页、历史表或播放器来判断平台。

## Manifest 与生命周期

manifest 必须声明 manifest schema 版本、协议版本、稳定 `provider_id`、显示名、发布者、插件版本、Ed25519 公钥、宿主协议范围、能力、线路和网络域名。宿主兼容 schema v1 与 v2；声明式播放映射要求 v2，使旧宿主可以按版本明确拒绝而不是把新字段误当成目录操作。安装校验原始 manifest 字节的 detached signature，并记录签名密钥指纹。

生命周期由 Rust 拥有并持久化：

1. 安装先验签和校验协议、能力、线路、域名，成功后被加入设置列表但保持停用。
2. 启用前必须确认当前权限哈希；权限或线路范围变化后再次停用，等待重新确认。
3. 更新可替换已安装 manifest；签名密钥变化必须显式确认，否则拒绝。
4. 停用立即把 Provider 排除在新搜索和读取之外。
5. 移除删除安装记录，但不删除或改派已有观看记录、收藏；这些记录显示来源不可用。

设置页的“内容源”沿用现有设置页 tabs、TV 左侧 rail、`SettingsSection`、`SettingsRow`、`ConfirmDialog` 和 `SidePanel`。添加／更新使用同一面板粘贴签名清单与签名，不虚构平台文件选择器。启用确认只展示发布者、签名、域名和能力；实现细节留在本文。停用或移除当前搜索来源后搜索回退到全部来源并显示就地提示；来源详情加载失败、签名无效和网络错误使用稳定错误码映射的本地化恢复文案。

## 插件作者本地校验与签名

`hongguo-plugin-author` 复用产品宿主的 manifest 校验器。它只验证最终 JSON 和签名，不请求插件声明的服务，也不能替代真实安装、接口响应或播放验收。仓库中有两个示例 manifest：[声明式 v2 示例](../crates/plugin-author/tests/fixtures/declarative-v2.json) 覆盖受限 HTTP 搜索、详情、选集和播放映射；[远程服务 v1 示例](../crates/plugin-author/tests/fixtures/remote-v1.json) 覆盖 HTTPS 远程协议、搜索、详情、选集与播放解析。示例里的全零公钥只用于未签名开发检查。远程服务协议 v1 的 JSON 请求信封为 `{protocol_version, provider_id, operation, payload}`，响应信封为 `{ok, data, error?}`；`operation` 为 `search`、`detail`、`episodes` 或 `playback_resolve`，`error.code` 为稳定脱敏代码（如 `denied`、`unsupported`、`timeout`、`invalid_response`），不携带宿主凭据、Cookie、账号或历史。

1. 生成只用于该插件的签名密钥。Unix 上新文件权限为 `0600`，已有文件不会被覆盖；命令只向标准输出打印可写入 manifest 的公钥。私钥文件不要提交、粘贴到 manifest 或分享。

   ```sh
   cargo run -p hongguo-plugin-author -- keygen --private-key /path/to/sample-signing-key
   ```

2. 把公钥写入 `plugin.public_key`，完成 manifest 后再检查结构和宿主权限规则。`--allow-unsigned` 是明确的本地开发开关，不是安装或启用凭据。

   ```sh
   cargo run -p hongguo-plugin-author -- check \
     crates/plugin-author/tests/fixtures/declarative-v2.json --allow-unsigned
   cargo run -p hongguo-plugin-author -- check \
     crates/plugin-author/tests/fixtures/remote-v1.json --allow-unsigned
   ```

3. 对文件当前字节签名并检查。签名不覆盖 JSON 等价重写：签名后重新格式化、改空格或改任何字段都会使签名失效。

   ```sh
   cargo run -p hongguo-plugin-author -- sign /path/to/manifest.json \
     --private-key /path/to/sample-signing-key > /path/to/manifest.sig
   cargo run -p hongguo-plugin-author -- check /path/to/manifest.json \
     --signature /path/to/manifest.sig
   ```

检查成功只输出 Provider ID、manifest schema 版本、信任状态、公钥指纹和线路数；失败不会回显私钥或完整 manifest。生成的签名和原始 manifest 再通过设置页安装与确认。

需要核对真实接口映射时，可显式探测搜索、详情或播放候选。至少提供 `--query` 或 `--series-id`；`--search-pages 2` 会把搜索续读到第二页，`--video-id` 必须与 `--series-id` 一起使用，`--quality` 只用于播放。探测会实际访问 manifest 声明的目录域名，并沿用宿主适配器的域名、私网、重定向、响应大小和超时限制；它不安装或启用插件，也不会发送本机历史、账号或凭据。

```sh
cargo run -p hongguo-plugin-author -- probe /path/to/manifest.json \
  --signature /path/to/manifest.sig --query "示例" --search-pages 2 \
  --series-id "series-1" --video-id "video-1"
```

续页检查沿用宿主规则：报告还有下一页时必须提供游标，继续页不能原样返回上一游标；不满足时返回 `PROVIDER_INVALID_DATA`。输出只包含各页数量、线路 ID、是否有下一游标、媒体容器／编码／清晰度提示和稳定错误码；响应正文、媒体地址、签名参数、游标内容、封面和标题不会进入结果。只要任一显式请求的操作没有可用结果，命令就以非零状态退出。播放候选只经过插件适配器的字段、身份和地址格式校验，不交给播放宿主做 DNS／重定向复核、媒体准备或字节读取；因此探测不验证 Range、HLS 投递、播放历史或页面流程，这些必须用真实宿主完成验收。

## 网络与数据安全

插件请求与远程 Provider 共用 `hongguo-network` 的网络守卫；`hongguo-core` 只定义可被这些实现引用的协议类型：

- 只允许 HTTPS 和 manifest 声明的域名，拒绝 userinfo、fragment、代理环境和未声明跳转目标。
- 每次 DNS 解析结果都会校验并固定，逐跳验证 redirect，阻止私网、loopback 和 DNS rebinding；loopback 只允许显式测试构造。
- 限制连接并发、请求头集合、响应字节数、deadline 和 redirect 次数。
- 远程协议只发送操作、查询／游标、必要身份和播放选项，不发送账号、Cookie、历史或宿主凭据；当前 schema 不包含插件配置或秘密字段，播放请求只带内容族、质量和解码策略。
- 错误只保留稳定代码和脱敏消息，不把响应 body、URL 参数、token 或插件堆栈写入最近错误。
- 插件返回的媒体地址不进入客户端响应。宿主只发布随机的 `/minireel-proxy/media/<token>` 根句柄；HLS 子资源只能经同一根句柄派生的 `/minireel-proxy/media/<token>/hls/<kind>/<resource>` 访问。Range、大小、期限、资源上限和释放仍由 `hongguo-media` 管理。

## 身份、聚合搜索和失败

搜索用来源页签切换“全部”与具体 Provider。`全部` 在一个结果网格中按来源顺序交错显示各来源结果，卡片带小来源标；切到单一来源后只显示该来源并隐藏来源标；切换页签复用当前聚合结果，不重复请求目录。底部只有一个“加载更多”：`全部` 时并发推进所有仍有下一页的来源，单一来源时只推进该来源。桌面来源页签复用官方 `Tabs`；TV 页签用同一标签语义的官方 `Button` 下划线样式，因为官方 `Tabs` 的内部 roving 焦点在 Android TV 遥控方向键下不可达。后端仍按来源独立读取、组内去重、独立 cursor 与组级失败；一个来源超时或不可达会在网格上方就地提示并按来源单独重试，不把其他来源结果变成全局空结果。相同原生 ID 在不同 Provider 下仍是不同内容。

详情、选集、历史和续播都保留 `provider_id`。详情页头与历史/收藏条目在存在多个来源时显示 Provider badge，历史/收藏可按“全部来源”过滤；来源被停用或移除时条目保留并显示来源不可用恢复动作。不自动按同名剧切换到另一个平台；播放候选仍必须来自同 Provider 并由宿主校验。Library v5 使用 Provider 限定的复合身份，旧 v4 记录迁移为 `hongguo`；前端 library 快照校验接受各 Provider 的非十进制不透明 ID，避免写入已落地却被客户端误判为无效快照。TV 图片网络能力与详情相关作品图片白名单包含内置西饭、河马的封面 CDN 主机。

## HTTP 与 native

HTTP 和 native bridge 共用同一个 `ProviderService` 与生命周期语义；通用播放服务持有同一个 registry 路由边界，只选择请求中的 Provider。内置红果、西饭、河马与插件实现通过各自的 `PlaybackBackend` 接入，不回流到 `hongguo-core`：`hongguo-core-api` 与 native `Session::initialize` 注入同一组三个内置注册项。

- `GET /api/v1/providers`：确定顺序的来源列表和能力事实。
- `GET /api/v1/status`：`data.capabilities` 的 `search`/`playback` 由当前实际可用 Provider 能力推导（未挂载播放服务或无可用播放线路时为 false），并附带 `data.providers` 来源事实；禁用 Provider 保留描述但不再计为可用。
- `GET /api/v1/providers/{provider_id}`：本地设置详情，包含信任、指纹、域名、权限和最近脱敏错误，不返回 manifest 字节或签名。
- `POST /api/v1/providers/change`：安装、更新、启用、停用、移除。
- `/api/v1/search/aggregate` 与 `/api/v1/search/aggregate/continue`：聚合搜索与按来源续页；客户端把当前范围投影为一个结果网格和一个加载更多动作。
- `GET /api/v1/play/info`：按 `provider_id`、剧集、视频和播放选项解析并准备媒体，只返回本地 opaque 句柄。
- `GET|HEAD /minireel-proxy/media/{token}`：按稳定表示读取 MP4；HLS 根路径使用 `{token}.m3u8`，子播放列表句柄同样带 `.m3u8`，媒体段只带白名单中的通用容器扩展名，便于平台播放器按 URL 识别媒体类型。HLS 分片、初始化段和密钥使用同一前缀下的受限子路径；代理只返回白名单中的媒体响应类型，上游地址、签名参数和插件凭据不越过宿主。

错误码按层区分：无效请求 400，网络越界 403，身份冲突 409，不支持的媒体类型 422，超时 504；聚合搜索中的单个来源失败记录在该组，不让整个请求冒充成功空页。

## 验证入口

```sh
cargo test -p hongguo-provider-hongguo
cargo test -p hongguo-provider-xifan
cargo test -p hongguo-provider-hema
cargo test -p hongguo-provider-runtime
cargo test -p hongguo-playback-host
cargo test -p hongguo-provider-plugin
cargo test -p hongguo-provider-host
cargo test -p hongguo-plugin-author
cargo test -p hongguo-network
cargo test -p hongguo-library
cargo test -p hongguo-media
cargo test -p hongguo-core
cargo test -p hongguo-http-api
cargo test -p hongguo-native-bridge
cargo xtask ui test --target desktop --filter "content sources install disabled"
cargo xtask ui test --target tv --filter "content sources install disabled"
cargo xtask ui test --target desktop --filter "invalid plugin signatures"
cargo xtask ui test --target tv --filter "TV provider settings remain reachable"
openspec validate add-pluggable-content-providers --strict --no-interactive
```

离线测试使用合成 manifest、签名、合成 JSON／HTML 与 loopback 上游，只证明协议、权限、网络守卫、解析、媒体策略与播放装配正确，不复制参考项目的 GPL 样本。2026-12-20 工作区真实数据证据：真实 `hongguo-core-api` 对真实上游返回红果／西饭／河马，聚合搜索 `重生` 三组均为 `ok` 且各自续页返回新一组结果，西饭与河马详情、选集、西饭经 302 的 MP4 与河马免费 MP4 的 Range `206`，以及两者锁定集 `403 PLAYBACK_ACCESS_DENIED` 均通过；桌面／TV Web 正式入口用真实 `hongguo-core-api` 与真实上游通过三来源搜索、来源页签、单网格、来源标、详情与播放器入口，并截取 light／dark／200% 搜索与详情截图（证据在 `artifacts/providers-native-2026-12-20/`）。Android TV API34 arm64 模拟器当前工作区正式 native 包：light 与 dark 的 `providers` 阶段各 25 项通过，覆盖遥控进入来源页签、西饭／河马单网格、详情、第 1 集真实播放、暂停、seek、恢复、返回焦点与历史分源；强杀重启后的 `providers-resume` 阶段 16 项通过，西饭与河马分别从历史恢复并续播各自的已提交位置；`provider-settings` 在 light／dark 各 10 项、200% 字号 `provider-settings-accessibility` 9 项通过；`cargo xtask ui test` 的桌面与 TV 完整套件、`cargo xtask verify --quick --target desktop`、`cargo xtask check --target tv`、`cargo xtask security` 与 OpenSpec strict 通过。限制：本机 macOS 当前无活动 GUI 会话，原生 macOS 播放/历史/重启未复跑（历史 macOS 证据另见台账）；当前真实红果 `/api/v1/play/info` 对抽样的多个真实剧集返回 `PLAYBACK_SOURCE_EMPTY`（502），因此真实红果搜索后的播放／历史／重启未在当前环境复验；西饭／河马真实全流程已验。真实签名第三方插件、平台 HLS 解码、物理电视、TalkBack 全量、长时间播放仍未验证；fixture 与 loopback 通过不能替代真实用户流程。
