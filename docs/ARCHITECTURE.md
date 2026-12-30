# 多端工程架构

本文只维护稳定的分层、依赖、状态所有权、宿主边界和关键架构取舍。页面契约见[FEATURES](./FEATURES.md)，实现状态见[功能台账](./feature-ledger.md)，需求演进见 OpenSpec。

## 核心决策

一个仓库、Cargo 工作区、Desktop／Android TV／Android 手机三个产品目标，外加一个不发行的验收宿主。手机目标正在实现，尚未完成真机验收；已接入独立更新清单与手机 Android 宿主，完成度以功能台账为准。NSH TSX 负责界面，Rust 负责内容、账号、媒体和持久化；Go 不在目标产品的开发、CI 和发行依赖中，Node／pnpm 仅隔离在 `apps/site` 与 `services/status/web`。

| 边界       | 决策                                                                                                                                       |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| 页面与业务 | `packages/app` 共享业务模型与命令；Desktop／TV／Mobile 各自拥有页面树、导航呈现、输入状态与弹层生命周期                                    |
| 基础组件   | `packages/ui` 共享中性控件、设计基础和确实一致的行为；差异化复合 UI 按端归属，不为统一 API 强行合并交互                                    |
| 核心协议   | `crates/core` 只拥有 DTO、wire schema 和协议常量，不包含可执行逻辑；通用 SPI、校验与错误语义在 `crates/provider-runtime`，平台实现各自独立 |
| 验收宿主   | Rust HTTP 适配层调用同一 core；`apps/harness` 承载真实 API 页面回归与浏览器证据，不是发行端                                                |
| 原生       | Desktop mixed 与 Android/JNI 调用共享 native bridge；业务进程内运行，媒体字节不经 TSX 复制                                                 |
| 编排与缓存 | `cargo xtask` 由轻量 CLI、executor、scheduler 和独立 `xtask-host` 分层编排各语言工具；任务按资源权重调度并复用 Cargo／NSH 缓存             |

## 目录与依赖

```text
apps/desktop|tv|mobile/    薄产品入口、NSH 清单与宿主装配（Mobile 另有 apps/mobile/android 手机宿主）
apps/harness/              无头浏览器验收宿主，不含 Rust crate，不发行
apps/site/                 GitHub Pages 静态官网与下载页
packages/app/              页面、共享业务、导航与媒体状态
packages/ui/               公共控件、主题、图标和动效
packages/core-client/      平台无关 CoreClient、HTTP/native transport
packages/contracts/        生成 wire DTO 及尚未迁移的兼容类型
crates/core/               仅 wire：DTO、枚举、schema、协议常量，无可执行实现
crates/provider-runtime/   通用 Provider SPI、请求校验、错误语义与运行时默认值，无平台实现
crates/provider-hongguo/   内置红果 Provider：目录、Passport、播放取源与解析
crates/provider-plugin/    第三方声明式／远程 Provider 运行时
crates/provider-host/      Provider registry、聚合搜索与生命周期装配
crates/network/            共享网络守卫
crates/library/            SQLite 历史、收藏、迁移与写队列
crates/media/              MP4/CENC 媒体准备与读取
crates/radar/              雷达实现
crates/watch-statistics/   观看统计实现
crates/diagnostic/         状态诊断实现
crates/http-api/           HTTP 路由、来源策略、OpenAPI 导出
crates/native-bridge/      原生会话、取消／销毁与媒体监听
crates/updater/            独立发行清单验签／下载，不调用内容服务
services/core-api/         Tokio 进程、loopback 监听及关闭，只服务验收与 http-preview
services/status/           VPS 状态 canary、维护者页面、SQLite 证据、只读 API 与 MCP
tooling/                   工程编排及其回归，不进入 UI bundle；`xtask` 负责轻量命令，`xtask-host` 隔离 UI／TV／发布重依赖
contracts/                 OpenAPI 与去敏 fixture 说明
docs/                      按任务导航、契约与当前状态
```

App／UI／Client 为源码依赖，harness→API 为网络调用，bridge→协议与实现 crate 为进程内调用。harness 注入 HTTP transport，原生入口打开生成的原生会话并注入结构化 native transport；adapter 共用 CoreClient 及错误／取消语义。原生媒体需要 URL 时只开放必要 loopback 媒体路由，业务调用不必绕回 HTTP。

- `packages/app` 内部分层：共享业务状态、动作和请求控制器留在中性模块，Desktop／TV／Mobile 页面编排分别归 `src/desktop/`、`src/tv/`、`src/mobile/`。`src/pages/` 和 `src/shared/` 的路径名称本身不构成中性证明：它们只能承载领域模型、契约、被动显示或确实一致的机制，不承接目标端页面树和交互生命周期。页面组合官方控件与对应目标的 `packages/ui` 控件。目标归属和 CI 分类以 [`boundaries.rs`](../tooling/xtask/src/boundaries.rs)、[`ci.rs`](../tooling/xtask/src/ci.rs) 为准。
- 导航语义由显式注入的 `TargetPolicy` 决定，`src/navigation-policy.ts` 只定义上下文、决策与通用前置顺序，不保留按产品身份分派的兼容工厂。三端 `navigation.ts` 创建唯一业务 store；各端 `presentation.ts` 拥有宿主焦点、refs、实际来源登记、延迟恢复、退出／更新弹层及移动页签。store 仅持有不透明来源令牌与路由／意图围栏，并通过语义端口请求呈现动作。
- 生产入口分别以相对路径导入 `packages/app/src/desktop/index`／`packages/app/src/tv/index`／`packages/app/src/mobile/index`，各自拥有 App 和路由映射；根出口仅提供中性 API，不重导出端型页面。共享 AppRoot／NativeApp 拥有单次挂载的业务与 Core 生命周期，通过 renderer 注入端型视图；测试与交互预览按目标导入对应入口。目标层可依赖 shared，shared 不可反向依赖目标层，各目标不可互相依赖。
- 业务 controller 只暴露可响应的数据、验证后的命令和生命周期契约，不持有目标 JSX、视图 refs、手势／按键绑定、布局测量和弹层开关。目标 presenter 自己拥有这些状态；登录成功、取消、页面返回、Dialog 关闭与焦点恢复分别表达，不以同一回调混用。路由活跃性由路由实例身份提供，不按同名路由推断。
- 跨端复用不以 JSX 比例为目标。共享模块不通过产品身份开关或不断扩大的组件字典容纳三套交互；少量目标端 JSX 重复可以接受，播放／认证／持久化业务 owner 仍只有一套。共享 UI 产品分派已无存量额度：门禁同时约束 import 方向、产品分派、核心 controller 的 UI 依赖和生产入口依赖图，不允许通过新增豁免恢复混合所有者。
- 播放业务由 `src/shared/player/session.ts` 统一拥有媒体 lease、进度、统计和连播；目标 presenter 仅注入实际宿主能力与导航命令。更新和账号归属切换通过独立生命周期暂停契约停止播放，不借用会受焦点或弹层阻挡的输入命令。三端 `Player.tsx` 独立拥有页面树与交互：Desktop 的窗口／键鼠／侧栏，TV 的全屏舞台／遥控分层／焦点，Mobile 的手势／控制层／倍速卡／Sheet。媒体 adapter 和只读诊断 HUD 不创建业务 owner，也不接管目标端的弹层、导航或焦点恢复；生产依赖图禁止任何端重新依赖已退役的共享播放页。
- `packages/ui/src/index.tsx` 只导出中性值、被动显示与确实一致的 primitive；Desktop／TV／Mobile 交互控件从各自目标入口导入。中性根不依赖或重导出目标控件，目标入口使用显式中性 allowlist；通用 List 回收／读取锚点机制不依赖 Drama 或产品身份，卡片、viewport、测量和输入策略由目标端拥有。
- 入口仅负责 mount、配置和平台能力注入；共享包不反向导入 `apps/*`，不在模块顶层启动宿主。
- UI 不请求业务接口；core-client 不依赖 NSH、Node 或宿主生成模块。原生 Session 的打开／关闭由装配层拥有。
- contracts 只承载 wire DTO，不包含 UI 状态或接口实现。产品 TS/TSX 包使用相对路径导入源码，不依赖 npm `exports` 或 `workspace:*`；包边界由 Rust `xtask` 检查。
- Node 只进入隔离的 `apps/site` 与 `services/status/web`；NSH 及原生导出只进入对应 UI／宿主层。边界由 Rust boundaries／agent contract 检查，TS/TSX 类型与未使用检查由官方 `nsh check` 负责。
- Rust 成员共享根锁文件；mixed runner 的实际依赖解析与宿主打包必须核验，安装成功不代表运行兼容。

## 页面与持久状态

每次挂载独立创建 store、NavStack、查询／library 资源和来源 Map；不在模块级共享导航或账号可变状态。页面草稿、浏览季、媒体身份、来源和焦点分别拥有，较新操作取消旧请求，迟到响应不能覆盖当前意图。

列表使用稳定身份和 ID＋offset 锚点，返回先恢复位置，再在当前行恢复有效焦点；来源失效回退可用入口。覆盖页保留必要布局但退出焦点候选，避免虚拟列表回收后丢失上下文。

Rust 拥有持久历史和目标账号状态，TSX 消费已提交快照并派生显示。实际开始播放后才串行保存紧凑进度 DTO，验证 owner 和媒体 revision；浏览、准备失败、未加载媒体不写观看记录。删除／清空、旧 checkpoint 失效、关闭排空与部分失败由同一所有者协调。具体不变量见[历史存储](../crates/library/README.md)和对应活跃变更。

游客／账号的会话、存储与缓存隔离是账号迁移前提。持久状态迁移尚未全部完成；不能从 bridge 已接通或兼容入口存在推断账号可用，缺口只在台账维护。

## 界面文案与 locale

界面文案的唯一维护源是 `packages/app/locales/`（`zh` 源与 `en` 并列）；`cargo xtask i18n sync|check` 将其同步生成到各 app 的 `locales/` 并做漂移与完整性校验。运行时使用 NSH 内置 `nsh/i18n`，语言偏好属于设置（默认跟随系统，可选简体中文／English），切换即时生效并持久化。日期、数字与时长由 `Intl` 按 `locale()`／`localeSettings()` 格式化，内容时间固定为 `Asia/Shanghai`（各 app 的 `nsh.json` 声明 `timeZones`）。

Rust 与 HTTP API 保持语言中立：上游内容字段（标题、演员名、简介、标签、上游分类名与发布时间文本）和品牌“红果／红果短剧”原样展示、不翻译。界面自行派生的标签（通知详情、季／集兜底、未命名标题与未知演员、固定分类维度／状态）由 TSX 依据结构化字段生成；后端错误按稳定 `code` 映射为当前语言文案，原始 `message` 只作日志或诊断，不作为产品文案。官网与状态服务不属于客户端文案目录。

## 产品装配与验收宿主

`desktop`／`tv`／`mobile` 是显式产品目标，不由 OS 名称推断。host 以输入、窗口、外链、更新和媒体等实际能力描述环境。Mobile Web harness 与 Android 入口导入同一生产编排与主题，连接同一 Rust core；Web 日常开发与测试不依赖 Android SDK、adb、AVD 或真机。原生材质、触感、系统返回和旋屏按需在手机 AVD 专项验证，真机留到最终验收。

| 端         | 核心与宿主责任                                                                           |
| ---------- | ---------------------------------------------------------------------------------------- |
| Desktop    | NSH mixed 链接 core，拥有初始化、平台私有数据、窗口、后台任务、关闭和更新                |
| Android TV | Android native library／JNI 与 NSH embedding，拥有遥控／媒体键、输入、surface 及生命周期 |
| 验收宿主   | 浏览器引擎内跑同一 `packages/app`，默认连 Rust HTTP API；仅边界用例显式使用 fixture      |

网络、数据库和媒体解析不阻塞 UI 线程；异步 runtime 由服务／宿主统一拥有。请求、播放会话、回调和写队列都有取消／关闭顺序，重复关闭幂等。

原生媒体监听随机 loopback 端口，保留 Host／Origin、会话授权、路径和 Range 校验；URL 由核心生成，不接受任意外部 scheme／host。核心与宿主共享进程，不能靠重启 sidecar 隔离故障；解析边界、fuzz 及 FFI 必须覆盖 panic 和资源释放。

`services/core-api` 只监听 loopback，为验收宿主与原生 `http-preview` 提供同一 HTTP 契约，不是可公网部署的服务。即使多用户共享一个进程，也按认证用户实例化独立上下文，不共享单账号全局状态。

TV 独立运行不依赖电脑 API 或 adb reverse。默认 native，显式 HTTP preview 与 T0 的选择见[运行手册](./development.md#运行模式与数据)。MVP 的 TV 验收宿主是 Android TV AVD 模拟器；物理电视、硬解与 4K 按平台限制记录。Android TV／盒子复用 packages/app 与 packages/ui；最低运行范围 API26，target SDK 与渠道要求单独管理；arm64 是首批目标，armv7 须在真实 32 位环境验收后才声明支持。详细版本与构建入口见 [Android 宿主](../apps/tv/android/README.md)。

## 契约、数据与安全

Rust HTTP DTO 和路由是 OpenAPI／TypeScript wire types 的唯一编辑源；生成结果提交并检查漂移。NSH 原生 API 由真实 Rust 导出生成；HTTP／native 共用业务用例和契约场景，覆盖未知／缺失字段、错误码、取消、超时、载荷上限、媒体路径和 206／416。

目录查询／分页／演员／系列归 catalog，播放身份／来源恢复归 playback，有界媒体准备／流式读取归 media，SQLite 与提交快照归 library。具体协议预算、状态机和资源生命周期在模块 README／代码／活跃 spec 维护，不在总架构复制早期数值。

数据库有明确版本、原子提交和备份恢复；损坏／不兼容拒绝初始化，不读旧客户端 JSON、不删除数据绕过错误。阻塞 SQLite 操作放在专门执行上下文；失败不发布已提交快照。HTTP binary 显式接受数据目录，原生使用平台私有目录。

FFI／JNI 定义分配／释放方、线程、回调注销、取消与幂等销毁。Rust panic 不跨 ABI，裸指针不进入页面状态；只有必要 FFI 模块可包含经审查的 unsafe。密码学使用维护中的库，不自行实现底层算法。

配置分为产品默认、机器环境和临时连接；随机端口、绝对开发路径、凭据及 `.nsh/`、runtime 配置、缓存、截图不入库。每入口默认单会话；支持并行前先隔离生成／运行目录。

## 官网与状态服务

`apps/site` 是独立静态站，部署 GitHub Pages。下载页在构建时读取并校验 `latest.json`／`tv-latest.json`，页面直接链接签名清单中的 GitHub Release 资产；站点不提供浏览器“我的网络”检测，也不代理安装包。状态服务是维护者内部工具，不在官网、客户端或用户导航中出现，也不从官网链接；站点的构建和运行不读取状态 API。

`services/status` 在固定 VPS 上用同一份 Rust core 执行内容、目录、详情、播放取源、媒体 Range 和 GitHub Release API 清单检查，将受限证据写入 SQLite。GitHub 检查按最新 release 的资产 ID 下载两份清单，校验 tag、应用身份和两端版本；成功结果只缓存版本与时间 5 分钟，不保存 URL 或正文。同一二进制用 Askama 编译期模板渲染维护者登录页和运维页面，并编译 CSS、JavaScript 与 favicon；根路径同源展示当前结果和 7 天历史，暴露只读 `/api/status.json`、`/api/history.json`、`/api/incidents.json`、`/healthz` 与 `/readyz`，私有 `/mcp` 使用独立 Bearer token。页面设置 `noindex`、CSP 和禁止嵌入，但这不是授权边界：未登录页面跳到 `/login`，会话使用 HttpOnly/SameSite Cookie；状态 JSON 需要会话或 Basic 脚本凭证，静态 CSS/JS 不含数据。服务默认只监听 loopback，反向代理负责 TLS 并可再叠加 ACL；仅把 readiness/health 探针留给外部 uptime，并按 Host 保留 MCP 路由。

连续结果驱动组件状态机：单次失败先显示异常，连续失败才确认事件；恢复需要连续通过；维护窗口静默告警。incident、时间线和 5 分钟 rollup 持久化，告警按组件和事件去重，webhook 失败不回滚状态。SQLite 每日在线备份并做过独立恢复演练。监控点由配置标签表示，仅代表该 VPS 网络。媒体 Range 成功只表示源可取到字节，不解码、不播放、不持久化媒体，也不宣称所有用户可达。第三方 SaaS uptime、异地备份、升级后连续 24 小时观察仍属于部署验收，不由页面构建或本地 fixture 证明。

## 关键取舍

**统一 Rust 协议与可替换实现。** NSH TSX 负责界面；`crates/core` 只冻结跨实现共享的协议，红果、插件、库、媒体等实现各自成为可替换 crate，HTTP 与原生 bridge 作为外层装配。这样验收宿主与原生产品共享业务语义，同时避免 Go 服务／mobile binding 进入最终安装、正常开发和发行依赖。代价是实现拆分增加装配和依赖审查，必须补契约、存储、并发、平台宿主与真实流程验收；Go 只作迁移期参考。

**原生进程内会话。** Desktop 使用 NSH mixed，Android TV 使用 embedding／JNI，链接同一组 Rust 协议与实现 crate 并共用 native bridge。平台入口打开宿主会话，平台无关 transport 消费结构化接口；页面不直接拥有 FFI 对象或调用平台生成模块。相比 sidecar／Go mobile binding，进程内核心减少独立进程握手与发行组件；媒体字节通过受限 loopback 路由供原生播放器使用，不经 TSX／FFI 反复复制。代价是核心故障可能影响整个宿主，必须检查解析边界、panic 不跨 ABI、回调注销、请求取消和幂等销毁；只有证实需要故障隔离时再评估独立进程。

## 迁移与退出

Go 迁移链、旧启动／构建依赖与 `upstream/` 快照已退役；固定源码行为与去敏向量只作外部追溯，不进入新产品链接、编译或正常 CI。目标产品的 setup、verify、构建和发行配置不包含 Go。原 Node 网关的来源／路由／Range／断开行为转为 Rust 测试；旧 TSX 行为由共享 app 保留，不复制另一套旧界面。用户排除的社交能力不列迁移缺口。

每项迁移同时核对真实能力、现有 UI、契约与生命周期；默认真实数据回归验证页面，合成只保障边界，正式入口真实流程证明功能。必需行为仍由 Rust／新入口覆盖，原 harness／macOS 真实观看／历史回归、目标安装包及适用平台验收的开放缺口继续由功能台账维护，不因移除 Go 自动关闭。
