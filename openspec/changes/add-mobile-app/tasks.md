# Tasks

日常移动端开发与测试统一使用 Web harness，复用生产移动端页面、主题与真实 Rust core；各功能切片先通过 Web 回归。Android 原生能力按需在 AVD 专项验证，真机仅在第 9 节最终验收阶段使用。以下新增命令参数为待实现契约，不表示当前已可用。

## 1. M0 能力验证 spike

- [ ] 1.1 对比 Android 宿主路线：用最小 TSX 手机包分别走自建 Gradle 宿主（参照 `apps/tv/android`，`NshView` + mixed Rust）与 `nsh package --target android`，记录 mixed Rust、更新安装、Sentry、通知/前台服务、签名与更新清单的接入成本；把选定路线与未验限制写入 design.md 的开放问题结论并附构建/启动证据。
- [ ] 1.2 验证玻璃材质分档：在 Android 13+、12、8–11 手机 AVD 运行最小页面，观察 `glassEffect` / `glassTintColor` / `backdropFilter` / 不透明回退的实际观感、截图与滚动帧率，并对照参考尺寸（58dp 胶囊、6dp 底距、22dp 侧距、388dp 最大宽）；记录是否需要 `ShaderEffect` WGSL 或单个原生组件，真机复核留到最终验收。
- [ ] 1.3 验证视频宿主：在 Android 手机 AVD 播放本地 fixture 与真实可播源，检查 `<Video>` 的播放、暂停、seek、切集、横竖屏、全屏系统栏、屏幕常亮、后台暂停与 MediaSession/画中画可行性；记录编码支持与性能限制，并决定是否触发 A+ 原生视频组件。
- [ ] 1.4 验证竖向整屏翻页与手势仲裁：先在 Web 手机视口验证布局与手势状态机，再在 AVD 对比 `Scroll` 的 `pagingEnabled`/`snapToOffsets` 与 `Carousel`，检查跟手、吸附、回收、保留上一帧与预加载；用 `PanResponder` 验证单击、双击、长按横滑、竖向滑动、双指与滚动的仲裁；记录选定实现并在 AVD 录屏/截图。
- [ ] 1.5 验证系统集成：在 Android 手机 AVD 检查 `Haptics`、`BackHandler` 预测性返回、`supportedOrientations`、`statusBar` 隐藏与恢复、安全区 `env(safe-area-inset-*)`；记录 API、ABI、观察结果与失败项。
- [ ] 1.6 汇总结论与 go/no-go：把 M0 结果、被选实现、风险更新与任何 A+ 单组件原生化方案写入 design.md 与证据目录；若出现红线不达标，给出不改业务层的替代方案与复验计划。

## 2. 目标与工程基础设施

- [x] 2.1 接入 `Target::Mobile`、`ProductTarget` 增加 `'mobile'`、`UiTarget` 显式目标，新建 `apps/mobile` 骨架（`nsh.json` 使用 `dev.hongguo.mobile`、`nsh ">=0.11, <0.12"`、`theme.mobile.json`、`timeZones`、`native` crate、`App.tsx` 与入口）；验证 `nsh check`、`nsh build` 与 `cargo xtask build --target mobile` 通过。
- [x] 2.2 新增 `packages/ui/theme.mobile.json` 自有语义 token（内容字级、间距、触控尺寸、玻璃材质语义），接入 `design_tokens` 生成/漂移检查与主题约束测试；不复制或覆盖官方组件 token，验证 `cargo xtask lint` 与主题测试通过。
- [x] 2.3 `xtask` 边界检查登记 `apps/mobile`、`packages/app/src/mobile`、`packages/ui` 移动端组合为 Mobile 归属，共享层不得出现目标布尔分支；补边界单测并运行 `cargo xtask lint` 通过。
- [x] 2.4 将 `apps/mobile/locales` 纳入 `cargo xtask i18n sync|check` 的生成与漂移校验；验证同步后 `cargo xtask i18n check` 与 `nsh check` 通过且其他三端生成文件无差异。
- [x] 2.5 `cargo xtask deps check` 校验四个 `apps/*/nsh.lock` 与 `Cargo.lock`；把 `mobile` 接入 `ui preview`/`ui test`/`ui capture` 的手机视口（390×844、360×800 及横屏）、触摸输入与移动主题；验证 `cargo xtask deps check`、`cargo xtask ui preview --target mobile`、`cargo xtask ui test --target mobile` 最小套件和 `cargo xtask ui capture --target mobile` 截图入口可用。
- [x] 2.6 `ci.rs` 增加 Mobile-only 分类、scope 输出与 `mobile` 目标 job，`hosts.rs`/`product_rules`/`agent_contract` 的目标清单同步；Mobile 日常行为回归运行 `cargo xtask ui test --target mobile`，不依赖 adb、AVD 或真机，保留原生 check／build 与按需 AVD 专项；补范围分类测试并运行 tooling 测试与 `cargo xtask ci` 相关单测通过。
- [x] 2.7 接通 Web harness 的 Mobile 生产编排、导航、播放器控件、移动主题与真实 Rust core／上游，不复制页面或业务状态；宿主能力缺失时按契约隐藏或回退，fixture 只用于边界；验证在没有 Android SDK、adb、AVD 与真机的环境中仍可启动 Web 开发、测试和截图，并在命令帮助与开发文档中记录入口、数据来源与未验限制。
- [ ] 2.8 依据 `OOIUa/hongguo-android` v0.9.3 的暖白首页截图逐屏视觉比对；移动端页面不得复用 Desktop/TV 业务组合或 `packages/ui` 卡片、导航和按钮视觉。

## 3. 移动外壳、导航与外观

- [x] 3.1 实现 `packages/app/src/mobile/{App,Pages,shell}` 与 `mobile/navigation.ts`：四 tab（首页/发现/片单/我的）、二级页路由、页面状态保留与返回分层（浮层→播放器→详情→二级→tab→根确认）；补导航策略与返回分层测试并通过 `cargo xtask ui test --target mobile --filter navigation`。
- [ ] 3.2 接入系统返回与预测性返回（`BackHandler`/NavStack）、安全区与状态栏前景随外观变化；在 Android 手机 AVD 验证返回分层、刘海/手势条避让与系统栏，补回归测试并通过。
- [ ] 3.3 实现外观模式（跟随系统/浅色/深色）持久化、减少动态与系统字号适配；补设置持久化测试与 Web 手机视口浅深色回归并全部通过。
- [x] 3.4 实现移动端设置页骨架与共享设置元数据接线（外观、播放、账号、存储、关于、更新入口），下载与投屏类入口按范围不出现；补设置页回归并验证保存 owner 与其他端一致。
- [x] 3.5 更新 `DESIGN.md` 移动端章节与 `docs/ARCHITECTURE.md`/`docs/FEATURES.md` 的目标描述；验证相对链接、格式与主题漂移检查通过。

## 4. 液态玻璃材质与底栏

- [x] 4.1 在 `packages/ui/src/mobile/` 实现玻璃材质分档封装（API 33+ `glassEffect`+`glassTintColor`+`backdropFilter`；API 31–32 模糊+染色；API 26–30 不透明；为 iOS 预留分档），补分档纯函数单测并通过 `nsh check`。
- [ ] 4.2 实现玻璃/经典底栏：四 tab、点击与横向拖动切换、`Haptics` 反馈、选中指示器动效、底部清除高度与偏好持久化，样式切换不重挂载页面；补交互单测并在 AVD 录屏/截图验证。
- [ ] 4.3 将玻璃限定在约定浮层（底部胶囊、播放器控制层、Sheet、倍速卡、折叠头、Dialog/Toast），内容卡片/列表/设置行保持不透明；检查实际页面与源码断言无嵌套玻璃、无透明裸底；补组合测试。
- [ ] 4.4 验证可读性与减少动态：浅深色及明暗内容背景上的对比度、减少动态去装饰动效、触摸目标与可访问名称；补 Web 手机视口外观/无障碍回归，并在 AVD 补原生材质证据。
- [ ] 4.5 性能与分档专项验证：在 Android 13+、12、8–11 手机 AVD 记录滚动帧率、截图、玻璃行为与经典回退；若官方玻璃不达标按 M0 结论启用 `ShaderEffect` 或单原生组件并重新留证，结果记入 `artifacts/` 与功能台账；真机性能在最终验收复核。

## 5. 移动端页面适配（共享功能）

- [x] 5.1 实现首页：搜索入口、今日推荐、继续观看横滑（进度）、频道页签、海报流及分页/刷新/空错态，接共享 catalog/library 状态；补首页回归并通过 `cargo xtask ui test --target mobile --filter home`。
- [x] 5.2 实现发现、榜单、上新日历与搜索：分类 chips、筛选面板、双列结果、联想/历史/热搜与返回恢复，复用共享模型；补回归并通过对应 `--filter discover|search|rankings|calendar`。
- [x] 5.3 实现详情页：封面、简介、演员、相关、选集/切季、收藏/追更/预约与管理，复用共享 Detail 状态；补详情/季回归并通过。
- [x] 5.4 实现片单：概览/追更/收藏/历史与管理（删除、清空、核对、失败恢复）、本机/账号合并，复用写队列；补片库与账号隔离回归并通过。
- [x] 5.5 实现我的、账号、预约与观看统计：账号卡、登录与恢复流程、预约、统计、退出/合并等按共享语义手机布局化；补账号与统计回归并通过。
- [ ] 5.6 在 Web 手机视口用生产布局与真实 Rust core／上游走通搜索→详情→播放→返回与重启续播流程，并覆盖片库／账号写入、加载／空／错／重试与迟到请求隔离；记录源码 SHA、宿主、视口、数据来源、截图与未验限制，浏览器无法播放的媒体如实记为未通过并补 AVD 专项，不以 fixture 冒充真实播放。

## 6. 手机播放器核心交互（P0）

- [x] 6.1 实现 `mobile/Player.tsx` 竖屏布局：舞台、顶部/底部控件层、选集与更多入口、加载/失败/重试与真实状态，复用 `MediaView`/media-session/statistics；补播放器布局回归并通过。
- [ ] 6.2 实现 P0 手势层：单击显隐、双击暂停、竖屏上/下滑切集（首末边界）、进度条拖动实时预览与松手保持原状态、手势与滚动/面板仲裁；补状态机单测并在 AVD 手势验收。
- [x] 6.3 实现选集面板（30 集分段、锁定/待上线不可播、返回分段保持）与 0.5–3× 倍速（步进与快捷值、不重建媒体）；补选集/倍速回归并通过。
- [ ] 6.4 实现锁定层、系统返回分层（面板→锁定/清屏→隐藏控件→离开）、失败重试、上一/下一集与音量/静音控件；在 AVD 验证并通过。
- [ ] 6.5 实现横竖屏与系统栏：按页面设置 `supportedOrientations`、横屏隐藏状态栏与导航栏、竖屏仅隐藏状态栏、退出恢复进入前状态、播放时保持常亮（宿主支持时）；在 AVD 旋转与返回验收。

## 7. 播放器进阶与宿主能力门控（P1/P2）

- [ ] 7.1 实现 P1：长按 2× + 横滑预览、长按下滑锁倍速、画幅三档（原比例/等比铺满/拉伸）、自动连播与下一集预加载开关、清晰度（真实可用时）；补状态机单测并在 AVD 验证。
- [ ] 7.2 按宿主能力门控 P2：横屏两侧亮度/音量仅在宿主提供系统能力时实现；双指清屏、模糊背景、刻度尺/单手竖滑倍速样式、横屏自定义手势按批次实现；未提供的能力不显示入口并补可用性测试。
- [ ] 7.3 后台播放/媒体通知/画中画按 M0 结论处理：若实施，需前台服务/MediaSession、暂停/检查点/恢复/账号隔离与失败态验证并按规格补测试；若不实施，保持默认暂停与进度保存并记录能力边界，不显示入口。

## 8. 发行、更新与官网

- [x] 8.1 配置手机 release 签名与 `tooling/release-policy.json`/toolchain 条目（确定独立密钥或复用证书方案），验证产物包名 `dev.hongguo.mobile`、版本、ABI（arm64-v8a）、最低 API 26 与证书摘要符合策略。
- [x] 8.2 生成并校验 `mobile-latest.json`（字段与签名语义参照 TV 清单），用 golden fixture 锁定字节/字段/签名验证；补生成与校验测试并通过。
- [ ] 8.3 实现手机宿主更新下载、校验与系统安装确认及失败恢复（沿用 TV `UpdateInstaller` 模式）；在 AVD 演练升级与校验失败并记录未验真机限制。
  - 已实现：`apps/mobile/android` 宿主 `UpdateInstaller`／`update.*` 桥、`crates/updater` `Channel::Mobile`、`apps/mobile/native` `MobileUpdater` 与 `apps/mobile/updates.ts` 适配器；本地 debug/release 宿主构建通过。
  - 已验（Android 35 arm64 手机 AVD）：自定义宿主启动/安全区、`update.info`、检查更新失败错误态与关于页更新面板；release 构建用临时证书验证。
  - 未验：真实下载、系统安装授权、成功升级、失败恢复与重启回执、真机验收；因此保持未勾选。
- [x] 8.4 `apps/site` 读取并校验 `mobile-latest.json`，新增独立的 Android 手机下载卡片与未验标注；补站点构建与清单校验测试并通过。
- [x] 8.5 回写 `README.md`、`docs/PRODUCT.md`、`docs/ARCHITECTURE.md`、`docs/FEATURES.md`、`docs/feature-ledger.md`、`docs/ENGINEERING.md`、`docs/development.md`、`docs/RELEASE.md` 与 `DESIGN.md` 的手机范围、目标矩阵、命令与未验边界；验证链接与文档检查通过。

## 9. 集成与验收

- [ ] 9.1 运行 `cargo fmt --check`、`cargo xtask check --target mobile`、`cargo xtask build --target mobile`、`cargo xtask ui test --target mobile`、`cargo xtask i18n check`、`cargo xtask deps check`、`cargo xtask lint`、相关 Rust 测试与 `openspec validate add-mobile-app --strict`，全部通过。
- [ ] 9.2 跑 Web 手机视口全量视觉与行为矩阵（390×844、360×800 及横屏；触摸输入；中英文；浅深色；减少动态；放大字号），使用真实 Rust core／上游覆盖关键流程与恢复，记录截图清单与数据来源，且不把其结果当作原生玻璃或真机验收。
- [ ] 9.3 用 Android 手机 AVD 完成宿主专项：API 36 玻璃、API 31 模糊回退、API 26 不透明回退，覆盖首页/发现/搜索/详情/播放（手势、旋屏、返回分层）、后台暂停与重启续播；记录源码 SHA、宿主、API、ABI、外观、locale、数据来源与未验限制。
- [ ] 9.4 逐条核对 spec 场景与实现，确认排除项（评论/弹幕/剧评/社交/刷剧）不出现、后置项（离线下载/DLNA 投屏）不出现、Desktop/TV 既有门禁不回归。
- [ ] 9.5 Web 回归与 AVD 专项通过后，才在真实 Android 手机上用独立安装的移动端入口与真实数据完成最终验收：安装／更新与失败恢复、四 tab 与返回、实际玻璃／回退和滚动性能、触摸手势、旋屏／系统栏、播放／后台暂停／重启续播；核对无电脑 API 与端口反转仍可独立运行。记录源码 SHA、设备、API、ABI、外观、locale、数据来源与未验限制；缺少真机或对应 API 档位时保持待验，不把 Web／AVD 成功计为真机通过。

## Workflow follow-up

- 完成评审与真实验收后归档本变更；仍按 Desktop/TV 枚举的功能级规格（观看统计、播放诊断、缓存维护等）在对应移动端功能切片实现时更新。
