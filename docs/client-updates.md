# 原生客户端更新

桌面使用 NSH updater；TV 使用独立 Rust updater 与 Android PackageInstaller。两端只读取公开 GitHub Releases，不依赖业务 API、Pages 或客户端 token。

## 界面与状态所有权

没有独立的更新页：设置页「应用更新」分区在一级菜单内完成全部操作（桌面原位内联，TV 打开共享弹窗），账号页的「应用更新」入口在 TV 打开同一弹窗、在桌面转到设置分区。共享文案与主动作映射在 app 的 `updates-flow.ts`，弹窗与内联块复用同一状态机。应用根持有更新控制器，下载与安装能力归宿主；下载中可显式取消，取消会删除局部文件、下次从头开始，关闭弹窗或离开分区则不自动取消。行内按钮保留一个稳定主动作，下载读数变化不重新创建按钮。验收宿主不注入更新能力，不显示入口。

TV 启动自动检查发现可安装更新（available）或已就绪未安装（ready）时自动弹出该弹窗；正在播放时延迟到退出播放再弹，同一会话只自动弹一次，关闭后不再重复。不自动下载，弹窗内由用户决定；桌面自动检查后只在设置分区显示状态，不弹窗。

编码前动效清单：按钮沿用共享 fast 100ms 颜色／按下反馈；弹窗复用 NSH Dialog 的承载、关闭与来源恢复（reduced motion 去掉自定义过渡）；设置分区状态与下载字节原位变化，不对每次进度做动画，不增加音效或循环装饰。系统授权与安装使用真实 Android 界面。

## 安装边界

桌面只在 NSH shellInfo 确认正式安装后自动检查。下载与安装使用同一已检查候选，准备好后不再检查覆盖 NSH 的全局目标。不支持自动替换时打开公开 Release。开发宿主不显示「已是最新版本」。

桌面装分两段（NSH 0.7.0 `installOnQuit`）：点「准备安装」时保存进度、写入期望版本回执，再由 NSH 解包并校验暂存的应用——包无效在这一步失败，仍可回到下载或重试。退出应用时才做换入，这一步只重命名，因此不打断观看；用户也可以点「立即重启更新」提前完成，失败时重新暂存、更新仍会在退出后生效。暂存无法取消，准备完成后界面必须说明「退出应用后完成」，不能暗示还有放弃路径。启动时回执被消费一次：实际版本匹配记「应用已更新」，不匹配记「上次更新未完成」，两种都只显示到用户下一次操作。

TV 在 Rust 中对原始字节做域分隔 Ed25519 验签，再核对应用、稳定渠道、固定 tag URL、版本代码、SDK、ABI、证书、大小与 SHA256。下载限长、HTTPS、限制 GitHub 资产跳转、原子暂存；恢复时重新验签、核对实际 build 与 APK 摘要。Android 再核对 APK 的 package/versionCode/versionName/minSdk、完整 signer 集合、当前安装证书和 native ABI，向 PackageInstaller 流式写入时再次验摘要。只允许私有 NSH updates/update.apk 路径。

下载前检查空间，写入失败清理局部文件；取消等待本次下载收尾，不能把局部包交给安装器。安装前排空进度写入并重试失败记录，保存失败不安装。授权拒绝、系统取消和安装失败保留校验后的包，旧版和游客库不删除。安装失败还可显式重新下载，避免损坏包只能重复安装。系统安装回调落盘；只有实际安装版本匹配预期 build 才算成功。

成功回执只消费一次；下一次已暂存候选优先于旧成功状态。桌面异步操作结束后仅在没有新输入意图时恢复主按钮焦点；TV 宿主识别公开 `navigation-primary-*` 身份，在新页面内容到达且可操作时交接焦点，后续遥控输入优先。入口和返回的 Android 验收使用原生焦点与 DPAD 确认。

TV 自定义打包必须保留 NSH 输出的 `capabilities.json`，与 `bundle.nshc`／`app.json` 一起装入 APK。`app.json` 仅保存应用 ID，不携带能力声明；打包会逐字节回读三份文件，拒绝漏装或旧 bundle。

## 验证

可复现命令：

```sh
pnpm verify
pnpm test:desktop-updates
pnpm test:tv-updates
pnpm security
```

- Rust updater 4/4：精确原始字节和域分隔签名、错误身份／URL／证书／ABI／大小、流式下载／坏哈希／截断／取消、重启重新验签与已安装缓存清理。下载 response seam 只用于测试；生产不能注入本地 URL、公钥或 API origin。
- 共享更新状态测试 8/8 通过（2026-11-22 重设计后，全量套件）：失败观看写入重试、不让旧失败集覆盖新集、初始化／检查重试、离页下载、迟到进度隔离、取消与手动下载、保存失败阻止安装、实际安装确认与下一候选优先、桌面暂存与提前重启失败后仍保留暂存、回执只在启动时报告一次、TV 弹窗承载完整流程且关闭不取消下载。单项快速重跑时历史写入夹具偶发库读取竞态，在本次改动前的 HEAD 以相同条件复现，与本重设计无关。headless 不代表系统安装完成，也不覆盖真实退出换入。
- macOS 图形原生宿主浅深各 1 个流程通过；合成 adapter 覆盖可更新／下载／准备好／保存失败和 hover，按主按钮连续启动下载与安装前保存（设置一级内联流程）。截图在 `artifacts/client-updates/macos/`，只验证实际页面与交互，不代表 NSH 正式更新替换通过。
- TV 生产入口独立 debug APK 重设计后模拟器验收 9/9（light／dark／1.3 字号三轮，`artifacts/client-updates/tv/`）：实际 Android 版本桥接、非法私有路径拒绝且不创建 session、合成回执不能冒称成功／实际版本匹配只消费一次、账号页入口打开更新弹窗并显示真实版本、检查结果对当前 Release 状态诚实（无可用 Release 报可重试失败；已有旧 Release 报「已是最新版本」）、弹窗主按钮原生聚焦、遥控 BACK 关闭弹窗并恢复入口焦点。该模拟器状态下主机焦点引擎拒绝外部 ACTION_FOCUS 且吞页面内方向键（摘除本次新增根弹窗的对照构建同样复现，非本次回归），脚本重试后以系统指针点击兜底激活，真实遥控走查确认弹窗可开、可关、焦点恢复。启动自动弹出、真实升级路径尚未验收；测试 `adb install -r` 保留应用数据并恢复主题／字号，没有把打开安装器或模拟回执计为真实升级。
- 圆角、字阶、间距、对齐和浅深表面复用既有主题与控件，并检查上述实屏；hover 已在 macOS 观察，键盘和遥控主动作通过。页面入场与按钮反馈复用共享动效，进度原位变化；静态截图不证明逐帧动效、减少动态或 VoiceOver／TalkBack 人工验收。

当前源码验证结果与开放问题统一见 [功能台账](./feature-ledger.md)，旧运行细节按批次保存在历史／artifact，不继续在根文档追加完整日志。更新专项日志和截图保存在 ignored `artifacts/client-updates/`，不会进入源码或 Release。

## 正式发布通道

`Publish release` 已将相同源码 SHA 的完整验证和安全检查设为签名构建前置依赖。TV 三个构建 workflow 共用工具准备：仓库 JDK 版本用于 NSH CLI，`TV_JAVA_HOME` 的 JDK 17 用于 Gradle，显式安装固定 SDK／NDK、Rust targets 和 NSH runtime；action 固定提交。准备方式遵循 [setup-java](https://github.com/actions/setup-java) 和 [sdkmanager](https://developer.android.com/tools/sdkmanager) 官方用法；首轮 GitHub runner 已实际运行，结果及环境修正见下文；静态检查不代替远端构建通过。

正式 workflow 在创建草稿前确保 tag 已指向源码 SHA：不存在时只创建新 ref，已存在时拒绝不同提交，不改写 tag，再用 `gh release create --verify-tag` 创建草稿。上传前仍复核 tag，避免依赖草稿阶段自动建 tag 的时机。实际 workflow 的 shell 已通过 5 种模拟 CLI 场景（首发／正确旧 tag／错误旧 tag／API 失败／并发建 tag 冲突）；这是本地控制流验证，未写入远端。命令语义见 [GitHub CLI](https://cli.github.com/manual/gh_release_create)。

2026-11-20 按精确版本补齐 `tooling/deny.toml` 例外后，根工作区 `pnpm security` 通过，`v0.1.0` 即在 `quality`／`security` 两前置 job 通过后签名构建；独立 `pnpm audit --audit-level moderate` 无已知漏洞。NSH CLI 生成的宿主工作区锁文件不在根门禁内，不能把根图结论外推成发行二进制已移除某依赖，分析与剩余范围见 [原生发行依赖检查](./dependencies/native-release-security.md)。签名 environment 的六个 secret 名称已只读确认，未输出或提交值。

TV 正式签名 N-1 → N、macOS ad hoc 包实际退出换入、Android 真正未知来源授权／系统安装／拒绝／进程重启升级、人工读屏和减少动态仍未验收；macOS Developer ID／公证不再作为 MVP 门槛。物理 TV／硬解／长播与 Windows／Linux 按平台限制记录。`v0.1.0`（2026-11-20）是首个公开 Release，同时是唯一一版；N-1 → N 升级、回执与真实安装仍未验，不能宣称自动更新端到端完成。`v0.1.0` 的 tag 指向 `f19a6af`，经 PR #1 squash 合并后不在 `master` 历史，内容已随 `0ecca76` 进入 `master`。

## 产物与候选边界

预览、正式候选和发布的 workflow 职责只在[GitHub分发](./github-delivery-and-updates.md)维护；不能由配置存在推导远端成功、签名或升级通过。

产物最少包含 APK、摘要、版本／build、源码 SHA、工具链／SDK／ABI 和已运行／未运行项目。源码、依赖、签名或包字节变化后旧证据不能继承。预览包名／签名隔离以实际产物为准，不假定 Debug 与正式包可互相覆盖。正式 N-1 → N 测试使用相同生产签名并保留数据，不能用卸载／清库修复升级。TSX 更新包不代替含 Rust／JNI 变更的完整 APK 升级；不新增独立 UI 热更新渠道。

系统安装只在包名、版本、ABI／minSdk、大小、哈希和签名身份均验证后开始；打开安装器不算成功，以重启后的实际安装版本确认。未知来源授权、拒绝／取消、厂商安装器、断网／空间不足与失败恢复按真实设备分别验证。

桌面暂存新增的未验项：真实「准备安装 → 退出 → 下次启动为新版本」，强杀或崩溃后回执留在磁盘、下次启动报告「上次更新未完成」，以及「立即重启更新」失败后退出仍能完成换入。`.nsh-updater-staged-*` 目录由 NSH 清理，本仓不再自行删除。

## 首轮 GitHub 构建（2026-11-14）

已推送确认的 46 个提交至 `2611c0b`，运行 [CI](https://github.com/bijinfeng/hongguo-tv/actions/runs/43588795384) 和 [Release preview](https://github.com/bijinfeng/hongguo-tv/actions/runs/43588833793)。CI 的 Linux／macOS Rust 矩阵通过，Windows 因 Unix 专用可变绑定触发 `unused_mut`；工作区测试因 runner 的 Cargo 不在 `~/.cargo/bin` 失败；TV 预览因 adb 未加入 PATH 失败。安全门禁仍按前述依赖策略失败。

修正使用跨平台目录构建绑定、通过 rustup 解析 Cargo 路径，以及在共享 TV action 显式安装 platform-tools 并导出 PATH。TV 预览改为包内 Rust 的原生业务入口，保留本地显式 T0 验证；两端预览均不读取生产签名 secrets、不创建 Release、不进入 stable。首轮 macOS 预览已成功；下载后回验 release.json 的源码 SHA、大小和 SHA256，解包确认 arm64 原生 bundle／应用身份／版本及有效 ad-hoc 签名。MVP 接受该 ad hoc 签名方式；它仍不是 Developer ID／公证的正式发行，不能这样宣称，详见功能台账。
