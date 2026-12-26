# Proposal

## Why

用户希望在现有桌面与 Android TV 客户端之外新增手机端 App，布局与交互参考 OOIUa/hongguoandroid（有个果），主题采用液态玻璃。当前产品范围明确排除手机和平板，仓库没有触摸、竖屏、移动播放器、移动端导航与发行通道。预研确认：继续使用 NSH TSX + Rust 新增第三个产品目标 `mobile`，可以零重写复用业务状态、账号、片库、来源、媒体与持久化核心，并通过 NSH 的移动端能力与玻璃材质／着色器实现液态玻璃。

## What Changes

- 新增第三个产品目标 `mobile`（`Target::Mobile`、`ProductTarget` 增加 `'mobile'`、`apps/mobile` 薄入口、`packages/app/src/mobile` 编排、`packages/ui/theme.mobile.json` 与移动端业务组合）。首期仅 Android 手机（API 26+，arm64-v8a 首发），iOS 后置并单独立项。
- 手机外壳采用四个一级入口：首页、发现、片单、我的；触摸优先的移动布局覆盖现有共享功能（首页、发现、搜索、榜单、上新日历、详情、播放、片单、我的、账号、设置、观看统计、更新），业务、写队列、来源、账号隔离与播放进度语义不变。按现有产品边界继续排除评论、评论回复、弹幕、剧评、点赞等社交入口与“刷剧”页。
- 液态玻璃作为悬浮层材质：仅用于底部导航胶囊、播放器控制层、Sheet、倍速卡、折叠头、Dialog/Toast；内容卡片、列表行与设置行保持不透明。Android 13+ 使用系统玻璃材质，Android 12 使用模糊回退，Android 8–11 使用不透明经典底栏；保留「玻璃（默认）/ 经典」底栏偏好与内容底部清除高度。
- 触摸播放器：核心交互（单击显隐、双击暂停、竖屏上／下滑切集、进度拖动与实时预览、选集、0.5–3× 倍速、锁定、失败重试、横竖屏与系统栏管理）；进阶交互（长按 2× 与横滑预览、长按锁倍速、画幅三档、亮度／音量侧滑、双指清屏、模糊背景、倍速弹窗样式）按宿主能力分批加入，未提供的能力不显示虚假入口。
- 范围边界：离线下载与 DLNA 投屏后置并需单独确认范围；后台播放、通知媒体控制、画中画与屏幕常亮先验证宿主能力再纳入；参考项目的默认静音与三套布局不照搬；参考项目为 GPL-3.0-only，只作布局与交互行为参考，不复制代码或资源。
- 工程与发行：新增 Android 手机宿主、独立应用 `id` `dev.hongguo.mobile`、独立更新清单 `mobile-latest.json` 与官网手机下载入口；`cargo xtask`、边界检查、CI 目标矩阵、主题 token、i18n 同步与 Web 手机视口开发／测试同步接入。日常移动端开发与行为回归使用 Web harness，复用生产移动端页面、主题与真实 Rust core；原生能力按需用 Android 手机 AVD 验证，真机仅在最终验收阶段使用。产品范围与架构文档同步更新。

## Capabilities

### New Capabilities

- `mobile-phone-app`: Android 手机产品目标的四 tab 外壳、触摸页面布局、返回分层、外观模式、共享功能范围、宿主能力门控与独立发行／更新通道。
- `liquid-glass-material`: 液态玻璃仅用于悬浮层的适用范围、按 Android API 分档的材质与降级、玻璃／经典底栏偏好、可读性与性能约束。
- `mobile-player-interaction`: 手机播放器的触摸手势、核心与进阶控件、选集与倍速、锁定、横竖屏／系统栏管理和宿主能力缺失时的诚实表达。

### Modified Capabilities

- `target-ui-composition`: 共享业务所有权、端型页面编排、显式源码归属与独立目标验收从 Desktop／TV 两端扩展到 Desktop／TV／Mobile 三端。
- `adaptive-navigation`: 导航按所选产品目标提供移动端底部 tab 外壳、触摸可操作与系统返回手势分层，以及移动端外观／动态约束。
- `adaptive-player`: 播放器目标布局与控制输入扩展到手机竖屏／横屏，外观、减少动态与系统字号适配包含手机。
- `visual-surface-system`: 表面阶梯与主题校验扩展到移动端主题；悬浮玻璃层由 `liquid-glass-material` 约束。
- `app-localization`: 翻译目录单一来源、生成副本、布局适配与验收扩展到 mobile。
- `nsh-official-project-conventions`: 第四个应用 `apps/mobile` 的 NSH 目录布局、锁文件校验、原生 crate、检查／构建门禁与 CI 缓存。
- `target-scoped-ci`: 增量分类加入 Mobile-only 分类，目标门禁与选择输出加入 `mobile` 目标 job。
- `official-site`: 下载页读取并校验 `mobile-latest.json`，提供手机平台卡片并如实标注未验状态。
- `native-core-session`: 原生业务会话与媒体隔离边界适用于 Android 手机宿主，验收区分模拟器与真机。
- `official-ui-foundation`: 官方组件基础契约、主题源与预览扩展到移动端主题。

## Impact

Affects `tooling/xtask`（目标、边界、CI、主题 token、i18n、打包与验收）、`packages/app`（新增移动端编排，共享层保持业务所有权）、`packages/ui`（目标类型、`theme.mobile.json`、移动端业务组合）、新增 `apps/mobile`（NSH 入口与 Android 宿主），以及 `apps/site`、`README.md`、`docs/PRODUCT.md`、`docs/ARCHITECTURE.md`、`docs/FEATURES.md`、`docs/feature-ledger.md`、`docs/ENGINEERING.md`、`docs/development.md`、`docs/RELEASE.md`、`DESIGN.md`。复用现有 Rust `core`／`provider-*`／`library`／`media`／`network`／`native-bridge`／`playback-host`／`updater`，不改 HTTP／native 业务契约、数据库 schema 或现有持久记录格式。其他按目标枚举 Desktop／TV 的功能级规格（如观看统计、播放诊断、缓存维护）在对应移动端功能切片实现时更新，不在本变更中一次性改写。
