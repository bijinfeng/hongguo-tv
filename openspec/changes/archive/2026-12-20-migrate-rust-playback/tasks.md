# Tasks

## 1. 行为基线与定稿映射

- [x] 1.1 在 `contracts/fixtures/playback/` 固化去敏模型／质量／编码／错误向量及固定上游来源矩阵，记录已核对文件与 SHA；对照原型桌面播放器、TV 控制层／定位／面板逐项写入 DESIGN 的 B 映射和动效清单，核对无演示成功状态或未实现 API 假设。
- [x] 1.2 核对并保留并行改动和 A 的 6.2 缺口，运行 doctor 与现有定向播放／library／导航基线；记录实际结果及宿主配置，确认测试不运行 Go、不读取 legacy 数据、不自动操作原生 Chrome／全屏。

## 2. Rust 播放解析与身份

- [x] 2.1 新增 core 播放请求／结果／脱敏错误及严格输入验证，覆盖大字符串 ID、content type、quality、codec 和模型视频身份不匹配；离线测试证明非法参数在网络前失败、bytevc2 不被当成可播 HEVC，文档明确兼容边界。
- [x] 2.2 实现实例级匿名设备身份注册与缓存，隔离账号 cookies，保留单次并发注册、revision fencing、有限刷新与冷却；loopback 测试覆盖并发、取消、失败冷却、迟到旧身份及数量／TTL 限制，不记录真实设备标识。
- [x] 2.3 实现固定来源矩阵中的 video_tab、registered legacy 与 single 请求／响应适配，并将签名／模型行为与去敏向量对照；逐来源 loopback 测试验证请求字节、视频身份、响应限制、超时、codec／quality 和错误脱敏，不允许 fixture 跳到公网。
- [x] 2.4 连接来源顺序、媒体准备成功后才记成功的规则及总预算，覆盖空响应恢复、业务拒绝不绕过权限、停滞来源后可用来源、最后 owner 取消和并发租约；单测确认旧结果不能发布为当前集，补充 core 播放边界文档。

## 3. 媒体读取与生命周期

- [x] 3.1 实现已授权可用源的准备和稳定表示，校验长度／格式／强 validator，限制初始化 16 MiB、块 512 KiB、准备并发 2；慢源测试覆盖错误 Content-Range、ETag 改变、重定向、截断及忽略 Range，失败不发布可用资源。
- [x] 3.2 实现有界完整文件准备与取消清理，单文件及缓存总额各 512 MiB，禁止无界内存缓冲；测试超限、部分文件、读取失败、取消和权限边界，所有媒体样本使用自制或合法授权材料，不能用样本成功代替官网成功。
- [x] 3.3 实现不透明随机句柄、24 项容量、15 分钟闲置过期、活跃读租约和退出释放，临时目录限定在本应用；并发测试验证活跃资源不被删、最后 owner 释放、失效 token 和路径穿越不触及网络／任意文件，记录清理规则。

## 4. HTTP 与生成契约

- [x] 4.1 将播放服务装配至实际 web-api binary，初始化失败不 ready；新增 play/info 和必要的幂等资源释放，按真实服务更新 capability。HTTP／进程测试覆盖输入、脱敏错误、未装配、取消与关闭，不改变游客历史或账号协议。
- [x] 4.2 实现媒体 GET／HEAD 及同源策略，复用 ByteRange；实际字节集成测试覆盖 200、闭区间／开放／后缀 206、416、HEAD 无 body、正确长度／Content-Range、CORS 暴露、no-store、未知／过期 token 和中途断开释放。
- [x] 4.3 执行 codegen，提交 OpenAPI 和 generated.ts，PlayInfo 改为生成类型；同步 core-client 的质量／错误／释放和同源媒体 URL 校验，运行 codegen --check、三端 check/build 与客户端协议回归，文档保留账号兼容 DTO 的实际状态。

## 5. 定稿播放器与共享会话

- [x] 5.1 在 ui 增加本批播放器的有限控件／进度／面板 variants 及 cinema 角色，内部预览覆盖浅深、focus／selected／disabled／error 和减少动态效果；实际 harness（无头 Chromium／HTTP 宿主）／macOS／TV 观察尺度后再铺页面，运行三端 check/build，不能创建另一套播放器主题。
- [x] 5.2 按原型组合桌面画面＋选集栏、TV 等比影院＋控制层／面板，使用 24／12 集分段及面板四列；宿主截图核对定稿，行为测试覆盖长选集、锁定集、跨段、面板焦点与返回来源，控件／面板更新不重挂载 Video。
- [x] 5.3 接通真实准备／缓冲／播放／暂停／完成／失败及重试、有效 seek、下一集、volume／rate／quality；覆盖会话 owner／revision、换集与质量切换期间旧请求和迟到媒体事件，保持正确位置、串行进度及错误重试，无实际播放零写入。
- [x] 5.4 实现 TV hidden／controls／seek-preview／episode-panel 状态、自动隐藏条件、确认提交／返回取消和媒体键；扩展 Android 业务测试覆盖遥控、进度预览、面板关闭、输入编辑不被抢键及来源焦点，不能用 T0 按钮路径替代。
- [x] 5.5 使用各宿主公开能力接通全屏与恢复，保持视频宿主／位置／来源焦点，覆盖后台暂停、重建与恢复不自动播放；在隔离宿主完成可做的自动化，交互全屏未观察时单列未验收，不自动打开用户原生 Chrome 或进入全屏。
  - 2026-12-20：Web 无宿主窗口模式，不渲染全屏按钮；macOS 使用公开窗口 `fullScreen`/恢复前一 placement（`packages/app/src/shared/player-window.ts`、`player-window.test.ts`），App/PlayerHost 覆盖全屏保持视频宿主与位置、Escape 恢复来源焦点、后台释放并恢复为暂停 owner 且不写历史。macOS 原生交互全屏因本机锁屏未观察，单列未验收；未自动操作用户原生 Chrome 或全屏。

## 6. 端到端验收与交接

- [x] 6.1 运行完整 pnpm verify、codegen --check、原型行为回归及 OpenSpec strict；依赖若有变化运行 security 并分别记录既有 NSH 阻塞与新增问题，不通过删除测试、放宽许可或静默跳过工具使门禁变绿。
- [x] 6.2 通过 Rust 实际进程与 harness／macOS 完成真实搜索→详情→可用选集播放→暂停／seek／切集→返回→重启服务续播，记录首帧、实际播放与 Rust 历史一致性；fixture 和自制媒体不能替代真实观看，失败明确保留，不依赖 Go。
  - 2026-12-20：`cargo xtask host live-playback web --anonymous-live --provider hema` 通过（`artifacts/live-history/2026-12-20T12-31-59-598Z`）：真实 Hema 搜索→详情→首帧播放→暂停/seek/切集→返回→重启 Rust API→续播；`playbackCheckpoint` 与 `playbackResume` 均为 `3.3152s`／`hema:41000594748:620646330`，`apiRestartVerified=true`，无播放失败或清理错误；首帧及阶段截图在同目录。限制：Web harness 验证，macOS 原生可见宿主因锁屏未运行，未依赖 Go 或合成媒体。
- [x] 6.3 实际 harness／macOS 浅深、正式桌面尺寸、字号和减少动态效果，以及 TV 模拟器业务播放器三组矩阵通过；逐项核对定稿及动效，并完成独立视觉复审与材料修复；模拟器注入的遥控属本项验收，电视硬解／长播与独立原生业务按平台限制分别记录。
  - 2026-12-20：Web 视觉矩阵 `cargo xtask ui capture --target all` 通过（桌面 69 张、TV 57 张，1180/1440 × light/dark、1180 reduced motion、TV 960×540 light/dark 含播放器/选集/设置，`artifacts/ui/web/`，manifest `failures: []`）；`cargo xtask host player web` 3/3、`host media web` 1/1、`host controls web` 2/2 通过（reduced-motion 窄布局、错误重试、媒体不重挂载、面板焦点）。TV API34 arm64 AVD `hongguo-tv-api34-arm64` 上 `cargo xtask tv browsing player --profile all` 通过：light/dark/130%/200% 各 32 项（`artifacts/playback/tv-apk/`，含播放/暂停/seek/设置/选集/锁定后继/分层 Back；临时字体与夜间模式已恢复，应用 locale 已清）。独立视觉复审与修复记录见功能台账；macOS 原生可见宿主因锁屏未运行，交互全屏、物理电视硬解／长播、TalkBack 与独立原生业务保持未验。
- [x] 6.4 在功能台账追加实际源码、命令、截图／日志、成功／失败／未运行，更新功能台账与路线；确认未纳入凭据／生成目录／不相关改动，明确 C 原生业务与 A 剩余字体验收状态，不自动提交／推送／归档或发布。

## Workflow follow-up

- 本方案经 review 后使用 apply 实施；规划文件存在不代表播放已接通。
- 归档或同步主规格仅按用户指令执行，不自动归档 A、B 或其他变更。
- 原生独立业务按 C 批复用现有 TV T0 装配；真实电视、其他 OS 与正式发行各自保留验收线。

## B4b 阶段证据

- 5.3、6.1、6.4 的实现与验证见功能台账 B4b；Web 官网、Web/Android 合成解码与真实 Rust 重启历史分别记录。
- 两项新增视觉 P2 已修复并由同一 reviewer 复评分确认；整体 disposition 仍为 fix。5.1/5.2/5.4/5.5/6.2/6.3 保持开放，不以阶段提交认定 B 或完整 MVP 完成。
- 用户已授权分批本地提交；不推送、归档或发布。

## B4c 阶段证据

- 5.4 已通过最终生产页面 APK 的浅／深／1.3 字号各 24 项、浏览各 16 项和独立复审；夹具为自制媒体与显式 HTTP stub，不等于官网或原生独立业务。
- 公开 window fullscreen 的 headless 回归已增加，macOS 的真实交互和其余跨端缺口保持开放；本轮 CUA 仍报告 Mac 锁屏。完整 B／MVP 未完成，见功能台账 B4c。

## 宿主证据（2026-12-03）

当前源码（`c93f017`）在无头 Chromium 宿主上补齐 5.1／5.2 的缺失截图：

- `node tooling/src/host-suite.mjs player web` 2／2 通过（reduced motion false／true），写出 `artifacts/playback/player-web/player-{light,dark}.png`、`episodes-{light,dark}.png` 及 reduced-motion 两图；桌面画面＋选集栏、24 集分段（49–72 段、锁定 60）和恢复路径均在当前源码上渲染。
- `node tooling/src/host-suite.mjs media web` 1／1 通过（自制媒体暂停／seek／选项／完成，两个稳定 Video host，6 次历史写入），写出 `artifacts/playback/media-web/paused-{light,dark}.png`；证明控件／面板更新不重挂载 Video。
- TV 侧沿用当前源码的 `PlayerAcceptance` 32／32 × 浅色／深色／130%／200%：12 集面板、焦点／返回、媒体键、锁定后继与设置面板；模拟器注入的遥控属于本项验收。
- macOS 的交互全屏与真实官网播放未观察，仍由 5.5／6.2／6.3 保留，不因本轮 harness 截图勾选。5.3／5.4 已完成的前置证据继续有效。

## 播放器当前实现边界（2026-11-20）

- 控制层只保留 band／overlay 两种变体，不采用 TV 原型的 80／32 内距与 36／22 字号：DESIGN 每端只有一套字号档，TV 档即 title 20／meta 14（`packages/ui/theme.tv.json:22,25`），另加一套控制层字号没有 token 来源（`packages/ui/src/player.tsx:225-229`）。
- 面板遮罩为 `cinema/40`（DESIGN「遮罩使用 cinema/40」）；选集栏改为确定高度 `Math.min(552, windowSize().height)`，长季在栏内滚动而不是被裁掉；影院分支补 `flex-1 min-h-0` 后 25–48 段可见。
- 5.5 的全屏只有窗口模式：Web 宿主 `isAvailable` 为 false 且生成类型无元素级全屏（`apps/harness/.nsh/types/nsh/desktop.d.ts:564`），故 Web 不渲染全屏按钮；按钮与宿主 Escape 退出后焦点回触发器，离开播放器时不抢焦点。5.1／5.2／5.5 未勾选：缺少当前源码的宿主截图与真实交互全屏证据，6.2／6.3 的真实播放与视觉矩阵同样未做。
