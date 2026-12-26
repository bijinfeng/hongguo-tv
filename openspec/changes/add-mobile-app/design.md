# Design

## Context

动机与范围见 `proposal.md`；行为契约见 `specs/`。以下只记录影响实现路线的现状、调研结论与决策。

### 当前仓库

- 产品工程由 Cargo 工作区、NSH 0.11 TSX 与 Rust 组成；`tooling/xtask` 是唯一工程入口（当前 `Target` 为 `Harness`／`Desktop`／`Tv`；`packages/ui/src/foundation.ts` 的 `ProductTarget` 为 `'desktop' | 'tv'`，`UiTarget` 目前按 `platform.os === 'android'` 推断 TV）。
- `packages/app/src/shared/` 持有共享业务、store、写队列与导航契约；`src/desktop/` 与 `src/tv/` 拥有各自 App、Pages、导航策略、页面与播放器编排，目标层可依赖 shared，shared 不可反向依赖目标层。
- `packages/ui` 只保留红果业务组合；基础控件来自锁定版本 `nsh-ui`；主题源为 `theme.json`（桌面）与 `theme.tv.json`（TV）；`DESIGN.md` 规定颜色角色、字级、间距、动效与不复制官方 token 的规则；已有 `cinemaBackdropFilter = 'blur(20px)'`。
- Rust 侧 `core`、`provider-*`、`library`、`media`、`network`、`native-bridge`、`playback-host`、`updater` 承载业务与持久状态。共享播放页使用 NSH `<Video>`（`controls={false}` + 自绘控件）。
- Android TV 宿主是自建 Gradle 工程（`apps/tv/android`）：`NshView` embedding + mixed `libnsh.so` + `apps/tv/native` crate；`tooling/tv-toolchain.json` 固定 NSH 版本、embedding 校验和、JDK／SDK／NDK；`tooling/xtask/src/tv.rs` 负责下载校验、生成宿主资源、打包与 AVD 验收。
- 产品范围：`README.md` 与 `docs/PRODUCT.md` 当前排除手机与平板；`PRODUCT.md` 已排除评论、回复、弹幕、剧评、点赞等社交入口与“刷剧”页；离线下载与 DLNA 投屏仍属“待核对”，不作为已确认设计。

### NSH 0.11 可用移动能力（来自本仓生成的类型声明，类型存在不等于运行时已验）

- `nsh/mobile`：`TabBar`（系统 tab bar，iOS 26 Liquid Glass / Android Material 3）、`Haptics`（selection/impact/notification）、`BackHandler`（含 Android 预测性返回 `progress` 事件）、`AppSettings`。
- 样式：`ViewStyle` 支持 `glassEffect: "none" | "regular" | "clear" | ... interactive"`、`glassTintColor`、`backdropFilter`。文档口径：iOS 26+/macOS 26+ 原生 Liquid Glass；Android 13+ 渲染匹配的玻璃材质；其他平台回退到 `backdropFilter`。设计指南明确：Android 13+ 用 `glassEffect` + `glassTintColor` + `backdropFilter`；Android 12 用模糊；Android 8–11 不透明；不叠两层玻璃，不在玻璃上盖不透明底色。
- 着色器：`Shader`、`ShaderEffect`（WGSL `shade`，可 `sample_content`／`sample_backdrop`）、`ScreenEffect`。
- 交互与动画：`PanResponder`、`View` 触摸／响应者事件、`Animated`（原生运行）；`Scroll` 支持 `pagingEnabled`／`snapToInterval`／`snapToOffsets`，另有 `nsh/base` `Carousel`。
- 页面能力：每页 `statusBar`（前景色／隐藏／动画）与 `AndroidNavPageHostProps.supportedOrientations`；`platform.os`／`platform.version`（Android 为 API level）／`platform.idiom`。

### 参考项目（OOIUa/hongguoandroid，v0.9.3；行为参考，不复制代码）

- Kotlin + Jetpack Compose + Material 3 + Media3 ExoPlayer；minSdk 26 / targetSdk 36；约 184 个 `.kt/.java` 源文件；**GPL-3.0-only**（本仓库 MIT）。
- 信息架构：四个一级入口（首页/发现/片单/我的）；二级页含搜索、榜单、演员榜、上新日历、详情、播放器、片单子频道（概览/追更/收藏/历史，可排序）、我的预约、下载管理、观看统计、设置（主题、播放、账号、存储、下载、关于/更新）。
- 布局：三套风格（暖白精修/沉浸暗场/内容卡片）× 外观模式（跟随系统/浅色/深色）+ 底栏样式（经典/液态玻璃，未选时 HyperOS 默认玻璃，其余默认经典）。暖白与内容卡片信息架构相近（搜索→推荐→继续观看→频道页签→海报网格），差异主要是密度与卡片形态；沉浸暗场是全屏竖向自动试看 feed，本质等同本仓已取消的“刷剧”页。
- 液态玻璃实现（`HyperOsNavigation.kt`）：悬浮胶囊高 58dp、底距 6dp、左右 22dp、最大宽 388dp；页面内容通过 `GraphicsLayer` 每帧录制作玻璃背景；API 33+ 用 `RenderEffect` 模糊（6.5dp）+ AGSL `RuntimeShader`（9.5dp 斜面、15dp 折射、斜向高光边），API 31–32 用模糊 + 饱和度矩阵，API < 31 不透明回退；选中指示器静止为药丸，拖动/长按膨胀 4.5dp 形成采样未模糊背景的水晶水滴（折射、色散、菲涅尔边），带越界橡皮筋；拖动底栏切换时按 tab 触发触感；播放器上覆时改用专门渐变填充。
- 交互要点：底栏横向拖动切换；频道页签随 pager 位置插值；继续观看横滑进度卡；播放器竖屏上/下滑切集、单击显隐、双击暂停、长按 2× + 横滑预览、长按下滑锁倍速、双指清屏、横屏两侧亮度/音量（可配置）、横屏横滑 seek（可关）、锁定、超过 30 集分段选集、0.5–3× 无级倍速（三种弹窗样式）、画幅三档、竖屏模糊背景、默认静音、自动连播/预加载、离线缓存、DLNA 投屏、后台播放通知、应用内更新多线路。

## Goals / Non-Goals

**Goals:**

- 新增 `mobile` 产品目标（首期 Android 手机），最大化复用共享业务、Rust 核心、写队列、账号隔离、来源与播放进度语义。
- 一套适合触摸与竖屏的移动布局 + 液态玻璃悬浮材质；四 tab 外壳与分层返回。
- 把液态玻璃、触摸播放器、方向与系统栏、宿主能力可用性做成可验证契约，M0 先证伪再铺页面。
- 独立应用标识、签名／更新清单、官网下载入口与 CI／AVD 验收。

**Non-Goals:**

- 不在首期做 iOS（路线不堵死，但需 macOS/Xcode 与独立签名体系）。
- 不照搬参考项目三套布局、沉浸暗场刷剧 feed、默认静音；不实现已排除的评论、弹幕、剧评、社交入口。
- 不在首期纳入离线下载、DLNA 投屏；不承诺未验证的后台播放、画中画、系统亮度/音量调节。
- 不用 Kotlin/Compose 重写一套客户端；不新建第二套业务状态、网络层或持久存储。

## Decisions

### 1. 沿用 NSH TSX + Rust，新增第三个产品目标 `mobile`

- `apps/mobile`：NSH 清单（独立 `id` `dev.hongguo.mobile`、`theme.mobile.json`、`timeZones`、网络白名单与宿主能力）+ TSX 入口 + Android 宿主 + `native` mixed crate。
- `packages/app/src/mobile/`：App、Pages、导航策略（`navigation.ts`）、Home/Discover/Detail/Player/Library/Mine/Settings/Account 编排；共享层不出现目标布尔分支。
- `packages/ui`：`ProductTarget` 增加 `'mobile'`；`UiTarget` 不再由 OS 推断（生产入口显式提供）；新增 `theme.mobile.json` 与移动端业务组合（玻璃底栏、触摸播放器控件层等）。
- 备选：原生 Kotlin/Compose 紧贴参考项目，但与 Rust 核心、持久化、来源和账号割裂，双份实现与验收，且 GPL 限制下等于重写；WebView 壳无法提供原生播放与后台。保留 **A+ 逃生口**：M0 若证明 NSH 玻璃或视频能力不足，只把单个组件下沉到 Android 宿主原生视图，业务仍在 TSX/Rust。

### 2. Android 宿主与打包路线在 M0 对比决定

- 自建 Gradle 宿主（参照 `apps/tv/android`，`NshView` + mixed `libnsh.so`）便于控制更新安装、Sentry、通知／前台服务、下载、投屏与系统能力，并与 TV 复用 embedding 校验流程。
- `nsh package --target android` 维护面小，适合最小验证或纯 TSX 产物；自定义系统服务与更新安装的接入成本未知。
- 决策：M0 两条都产出最小包，以“能否接入更新安装、通知/后台服务、Sentry、mixed Rust、签名与更新清单”为判据选一条；后续以选定路线固化 `cargo xtask package --target mobile`。

### 3. 一套移动布局 + 液态玻璃，不做三套布局与刷剧 feed

- 参考项目暖白与内容卡片共享同一信息架构，合并为：首页（搜索入口、今日推荐、继续观看横滑、频道页签、海报网格）、发现（分类、筛选、双列结果、榜单/日历入口）、片单（概览/追更/收藏/历史及管理）、我的（账号、预约、统计、设置、更新）。
- 沉浸暗场 feed 对应本仓已取消的“刷剧”页，不实现。
- 表面规则：玻璃只给浮动层；内容卡片/列表/设置行保持不透明；底栏提供玻璃（默认）/经典开关并持久化；`DESIGN.md` 增加移动端章节与玻璃 token 语义。主题不复制官方组件 token。
- 选择理由：一套布局保持触摸一致性、降低设计/验收成本，并让玻璃只在少量浮层出现，利于对比度与性能。

### 4. 材质按宿主能力分档，优先官方玻璃 API

- API 33+：`glassEffect` + `glassTintColor` + `backdropFilter`（NSH 渲染磨砂材质与折射边）。
- API 31–32：`backdropFilter` 模糊 + 染色；API 26–30：不透明经典表面，不提供虚假玻璃开关。
- 尺寸参数参考胶囊 58dp 高、底距 6dp、侧距 22dp、最大宽 388dp，但实现与验收以 NSH 实际渲染为准。页面滚动容器底部按浮层高度 + 间距 + 安全区预留清除高度。
- 高保真（水滴透镜、斜面折射）：先在 M0 评估官方 `glassEffect` 是否足够；不足时优先 `<ShaderEffect>` WGSL（`sample_backdrop`）局部实现；仍不足才按 A+ 在宿主放一个原生玻璃组件。**不搬运**参考项目的 AGSL 源码。
- 性能约束：不对整页逐帧录制；玻璃只出现在固定悬浮层；减少动态时取消扩张/脉动等装饰动效；开发期在 AVD 留帧率与截图证据，最终验收再补真机证据。

### 5. 播放器复用共享 `<Video>` 与业务会话，移动端只加布局与手势层

- 继续使用共享 `MediaView`（NSH `<Video>`）、`media-session`、进度/统计与写队列；`mobile/Player.tsx` 注入移动布局，手势层用 `PanResponder` + `Animated` 或分页 `Scroll`/`Carousel`（M0 demo 决定）。
- 竖屏整屏翻页优先原生滚动分页／吸附（跟手、吸附、回收）；若无法满足保留上一帧、预加载或与 `<Video>` 协调，再自绘翻页。手势仲裁显式定义方向阈值与阶段锁，且核心操作始终保留按钮/面板入口。
- 分批：P0（单击、双击、上下滑切集、进度拖动实时预览、选集分段、0.5–3× 倍速、锁定、失败重试、横竖屏/系统栏）；P1（长按 2× + 横滑预览、长按锁倍速、画幅三档、连播/预加载开关、清晰度）；P2（亮度/音量侧滑、横屏自定义手势、双指清屏、模糊背景、刻度尺/单手竖滑倍速样式）。P1/P2 中依赖系统能力或高成本体感的项在能力确认后实施。
- 方向与系统栏通过页面 `supportedOrientations` 与 `statusBar` 控制；退出恢复进入前状态。后台播放、媒体通知、画中画、屏幕常亮作为宿主能力门控：先验证 Android 前台服务／MediaSession／PiP 成本与共享暂停、检查点、恢复语义，再决定纳入批次，未验证前不显示入口。

### 6. 独立发行通道

- 应用 `id` `dev.hongguo.mobile`；API 26+；首发 arm64-v8a；独立 APK、独立 release key（或复用现有发行证书但独立清单，M0/实施前确认）、`mobile-latest.json`（schema 仿 TV：versionCode、packageName、minSdk、abis、signingCertificateSha256、校验和等）与官网独立手机卡片。
- 验收：先通过 Web harness 手机视口的布局与业务回归，再通过 Android 手机 AVD（API 36 及必要旧档）的宿主专项，最终在真机复核安装／更新、玻璃、触摸、播放、返回与生命周期；真机仅在最终验收阶段使用。记录源码 SHA、宿主、API、ABI、视口、外观、locale、数据来源与未验限制，Web 或 AVD 通过不能代替真机通过。

### 7. 工程接入与边界

- `tooling/xtask`：`Target::Mobile`、`mobile` 宿主打包/验收、边界检查、`design_tokens`（`theme.mobile.json`）、`ui preview/test --target mobile`、`i18n sync/check`（四 app）、`deps check`（四 lockfile）、`product_rules`/`agent_contract`、`ci.rs` 的 Mobile-only 分类与目标 job、`hosts.rs`。
- `nsh.json` 能力声明沿用白名单最小化原则；网络域名按真实来源补齐。
- 功能级规格（观看统计、播放诊断、缓存维护等）在对应移动端功能切片完成时更新目标枚举，避免本变更一次性改写未实现的契约。

### 8. 移动端日常在 Web 开发与测试，真机留到最终验收

- 开发与 AI Agent 的统一入口为 `cargo xtask ui preview --target mobile`、`cargo xtask ui test --target mobile` 与按需 `cargo xtask ui capture --target mobile`；通过现有 `apps/harness` 显式选择 Mobile，复用 `packages/app/src/mobile` 的生产页面、导航、播放器控件与移动主题，不另造手机演示页或 Web 业务状态。
- Web 预览与测试自动启动真实 Rust core，产品页连接真实上游，覆盖搜索→详情→播放→返回→重启续播及片库／账号写入。fixture 只覆盖失败、极值、竞态与宿主边界，不能替代真实流程或静默回退为合成数据。
- 手机视口固定为 390×844 与 360×800，并覆盖横屏、触摸输入、中英文、浅深色、减少动态与放大字号；页面、导航、面板、手势状态机、加载／空／错／重试和持久化语义先在 Web 回归。浏览器无法覆盖的输入或媒体能力明确记录限制。
- 日常 Web 命令不要求 Android SDK、adb、AVD 或连接真机；Mobile 的 CI 行为回归使用同一 Web 入口。Android 原生构建继续保留 check／build 门禁，玻璃实际渲染、原生解码、系统栏、预测性返回、触感与生命周期按需在 AVD 专项验证，不让每次页面改动依赖设备。
- Web 缺失的系统能力按真实能力门控隐藏或回退；测试可显式注入宿主边界，但不得把触感、玻璃、旋屏、后台或安装成功伪装为已验证。最终真机验收在 Web 回归与 AVD 专项通过后进行，缺少设备则保留待验状态。

## Risks / Trade-offs

- [NSH 0.11 手机宿主与玻璃运行时成熟度未知，本仓仅有 TV 宿主实证] → M0 用最小包在 Android 手机 AVD 验证玻璃、`<Video>`、翻页、返回、方向与系统栏；不通过则走 A+ 单组件原生替换，业务层不动；真机差异在最终验收复核。
- [Web 与 Android 的材质、输入及媒体能力存在差异] → Web 负责日常布局与业务回归，AVD 负责开发期原生专项，真机负责最终验收；各层分别记录证据与未验限制，不能相互替代。
- [玻璃在低端机掉帧或耗电] → 仅用于少量悬浮层；按 API 分档；不做整页录制；提供经典底栏；减少动态降级；记录真实帧率证据。
- [参考项目 GPL-3.0-only] → 仅参考行为与布局思路；不复制代码、资源、字符串或着色器；用 NSH 官方 API 或自写 WGSL 重新实现。
- [Android `<Video>`（MediaPlayer 适配）与参考项目 Media3 在格式/性能上可能有差距] → M0 用真实源验证常见编码、横竖屏、seek 与切集；不足时按 A+ 替换移动端视频组件，保持共享播放会话契约。
- [范围蔓延] → 按 `docs/PRODUCT.md` 排除社交与刷剧；下载/投屏后置并单独立项；后台播放/画中画/亮度音量以能力验证为门槛。
- [目标从两端变三端导致 xtask/边界/CI 回归] → 共享层禁止端型分支；移动端编排放 `src/mobile`；先完成工具链与边界检查再接页面；CI 增量选择以测试锁定。
- [背景播放/通知/PiP 需要 Android 前台服务与 MediaSession] → 先做能力 spike 与共享生命周期契约验证；未通过时不暴露入口，默认暂停/检查点/恢复行为不变。
- [独立签名与更新运维成本] → 在发行前明确钥匙与 `release-policy` 条目；清单生成与校验沿用 TV 的 golden fixture 与验签流程。

## Migration Plan

1. M0 spike 在 Web 验证布局与手势状态机，在 AVD 验证宿主路线、玻璃材质与降级、`<Video>`、竖屏分页、原生手势、返回/触感/方向/系统栏、后台/PiP 能力；产出 go/no-go 与被选路线，不依赖真机。
2. M1 接入 `mobile` 目标与工具链，先打通 Web 手机视口预览、测试与截图，再落地四 tab 外壳、玻璃/经典底栏、主题与返回分层，以及首页/发现/搜索/详情/播放器基础；后续切片持续通过同一 Web 回归入口。
3. M2 完成片单、我的、设置、账号、观看统计、榜单、日历、更新等共享功能的手机布局与真实数据流程。
4. M3 落地播放器核心与进阶手势、横竖屏/系统栏、按能力门控的宿主增强；下载/投屏另行立项。
5. M4 完成签名、更新清单、官网手机下载页、CI 门禁与真机验收。
6. 回滚：移动端是新增目标，未完成前不进入发行配置；各切片可独立回退，不影响 Desktop/TV 现有目标与数据。

## Open Questions

- Android 宿主最终路线（自建 Gradle 宿主 vs `nsh package --target android`）——M0 对比后确定，不改变规格与任务拆分。
- 手机 release 签名使用独立密钥还是复用现有发行证书但拆清单——发行前确认。
- 玻璃高保真实现（官方 `glassEffect` / `ShaderEffect` WGSL / 单个原生组件）——M0 观感与性能对比后确定，不改变“仅悬浮层使用、按 API 分档、经典可切”的契约。
- 竖屏整屏翻页采用原生分页滚动还是 `PanResponder` 自绘——M0 demo 后确定。

- 2026-12-26 现场试用修订：用户要求取消暖白／暖夜与砖橙，改用桌面中性色（`#FFFFFF`/`#F4F4F5`、`#0A0A0A`/`#171717`）与玫红强调（`#E11D48`/`#BE123C`/`#FF9FB0`）；玻璃按 NSH 官方 Liquid Glass 指引以 `glassEffect`+`glassTintColor` 为主，Web／旧系统用中性模糊回退，移除叠加渐变与重阴影。
