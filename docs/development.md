# 开发运行手册

本文件只维护可执行的环境、运行与诊断方法。工具与工程要求见 [ENGINEERING](./ENGINEERING.md)，当前结果见 [功能台账](./feature-ledger.md)，版本以仓库版本文件为准。

## 环境准备

安装 [Rust/rustup](https://rust-lang.github.io/rustup/installation/) 和[官方 NSH CLI](https://nsh.dev/zh-CN/docs/getting-started/)。macOS／Linux 按仓库版本安装：

```sh
curl -fsSL https://nsh.dev/install.sh -o /tmp/nsh-install.sh
NSH_VERSION="v$(cat .nsh-version)" sh /tmp/nsh-install.sh
cargo xtask setup
cargo xtask tools install
cargo xtask hooks install
cargo xtask doctor
```

Windows 按官方 PowerShell 安装说明设置 `NSH_VERSION`，其余 `cargo xtask` 命令相同。`NSH_BIN` 可指定 CLI；setup 校验版本、生成各端类型及连接配置，保留合法已有配置与 `.local/data/`。Rust 工具使用 `~/.cargo/bin`，工程子进程继承工具路径，无需改 shell 配置；辅助工具版本与摘要见 `tooling/tools.json`。

升级 NSH 按同一官方入口设置新的 `NSH_VERSION`，不需要项目自带的下载器、复制二进制或以 `.cargo/config.toml` 为 Cargo 打补丁。CLI 按需通过 `nsh component add android web` 安装 runtime；仓库的 `cargo xtask deps check` 只核对生产依赖确实来自 crates.io 的同一版本。若 `nsh check` 报 `Rust crates were described by nsh <旧版本>`，移走该应用生成的 `target/describe/*-describe` 与 `.nsh/rust-describe/.built` 下对应记录后重跑，让它按新版本重建描述。

Windows 桌面安装器需要固定版本 Inno Setup 7.1.1，可运行 `cargo xtask tools install --tool inno-setup` 安装到工具目录。自定义安装位置需将 `ISCC.exe` 所在目录加入当前进程的 PATH。`cargo xtask package --target desktop` 在构建前检查编译器，构建后确认安装器文件存在且非空，并核对 `.iss` 的 `AppId`、`AppVersion`。便携 ZIP 和安装器的发行职责见[Windows 安装器](./RELEASE.md#windows-安装器)。

桌面需要目标系统 SDK（macOS 为 Xcode CLT）。TV 另需 [Android 宿主说明](../apps/tv/android/README.md)中的固定 JDK、SDK／NDK、Rust targets、NSH runtime 和 ready 设备；使用 `cargo xtask doctor --target tv` 检查。NSH runtime 可按需运行 `nsh component add web android`。

Web runtime 需要支持 `wasm32` 后端的 clang 和 llvm-ar；Apple clang 不具备该后端。共享构建环境依次检测 PATH、Homebrew LLVM 和仓库固定版本的 Android NDK，并只设置 WASM 目标的编译器变量，不修改原生 CC／AR 或 shell 配置。显式的 `CC_wasm32_unknown_unknown`／`AR_wasm32_unknown_unknown`（也支持目标名中的连字符形式）优先。没有兼容工具时安装 LLVM（macOS：`brew install llvm`）或显式设置这两个变量；原生构建不要求安装 WASM 编译器。

## 运行模式与数据

各端界面预览走 `apps/harness`（浏览器里跑同一份产品代码）；Desktop／TV 状态和行为回归默认 headless，Mobile 日常页面与行为回归使用 NSH Web，截图也走 Web。日常验证不依赖 Android SDK、adb、AVD 或真机。Mobile 正在实现，命令入口不代表流程已通过；`cargo xtask package --target mobile` 会构建 `apps/mobile/android` 自定义手机宿主（需 JDK 17／Android SDK／NDK，可用 `HONGGUO_MOBILE_BUILD_TYPE=release` 与 `HONGGUO_MOBILE_ABI`），原生能力按需在手机 AVD 专项验证，真机只用于最终验收。

```sh
cargo xtask ui preview              # 真实 Rust core；可切换桌面／TV 与浅深主题，切到 TV 启用遥控器，内置 mock 更新流程
cargo xtask ui test                 # 默认 Desktop／TV headless，Mobile Web；真实 Rust API
cargo xtask ui test --target desktop-tv # Desktop + TV 联合运行，共享套件只注册一次
cargo xtask ui test --suite Pages --suite SharedCore # suite 名是生成的 .test.tsx 文件名；重复值去重，按注册顺序运行
cargo xtask ui test --filter 日期   # 在默认全套件中筛用例名；有 --suite 时只筛选所选套件
cargo xtask ui test --target desktop --filter 观看记录 # 只验桌面相关行为
cargo xtask ui capture --target tv  # 按需 Web 截图，供效果审阅，不作为门禁
cargo xtask ui preview --target mobile # 生产手机编排、移动主题与真实 Rust core／上游
cargo xtask ui test --target mobile # Web 手机视口；不构建 APK、不连接 Android 设备
cargo xtask ui capture --target mobile # 390×844、360×800 与横屏，中英文／外观矩阵
cargo xtask coverage ui             # 入口 headless 覆盖率与 JUnit，报告在 coverage/ui/
```

Mobile 的 Web 入口与原生入口复用 `packages/app/src/mobile`，不维护另一套演示页面或业务状态。回归连接自动启动的 Rust core 与真实上游，fixture 只用于边界；来源不可用、媒体无法实际播放或写入未完成必须失败或记为未验。当前 NSH Web 测试步骤使用浏览器可信指针输入，不能据此宣称触摸手势已通过；触摸输入回归仍需补齐，原生玻璃、触感、预测性返回、系统栏与解码继续单列 AVD／最终真机证据。

`ui` 套件不单独测试官方基础组件或图标；`coverage ui` 只采集 headless TSX 覆盖，NSH 只记录入口工程内的源码，workspace 模块不在 LCOV 中，也不代表 Web 渲染或原生宿主已验收。原生 IME、DPAD、Back、弹层和媒体能力仍按下文定向验收。

桌面与 TV 共用的状态套件每轮只执行一次；单端运行仍包含它们，端型相关页面组合各自保留。`apps/*/App.test.tsx` 的 `native` 分类也默认 headless，只有显式 `nsh test --target macos|web|android` 才选择其他宿主。修改状态、竞态或模拟焦点逻辑时优先过滤 headless 用例；无需再跑整套窗口／设备矩阵。实际窗口、系统呈现、IME 和媒体变化才补对应专项，选择规则见[工程规范](./ENGINEERING.md#桌面与-tv-测试成本与分层)。

```sh
cargo xtask dev --target desktop    # 默认真实包内 Rust
cargo xtask dev --target tv         # 真实 TV 宿主
cargo xtask api                     # 单独启动 loopback Rust API
```

`cargo xtask ui preview`、`ui test` 与 `ui capture` 都构建并启动 loopback Rust API，配置宿主 URL 的精确 Origin，退出时一并停止。产品页读取当前真实上游数据；真实上游失败必须显示错误，不回退合成数据。只有失败、极值、竞态等边界用例显式注入网络桩，这些用例通过不能替代真实流程验收。预览中的业务组合样例是组件板，不是产品页数据。预览切到 TV 时自动显示可关闭的遥控器浮层，支持方向、OK、返回和媒体键；它不随产品浅深主题换肤，也不参与测试或截图。`ui preview` 注入仅预览可见的 mock 更新器（模拟 `0.1.18` → `0.1.19`），按真实更新控制器走检查、下载、保存、暂存／安装、权限、重启和本版公告；自动更新仍由真实的“自动更新”设置控制，“何时显示更新内容”也仍由真实的设置控制，可切换关闭、更新前和更新后查看更新说明与公告，刷新预览可回到未更新状态重新走流程。`ui test` 与 `ui capture` 不注入该 mock。`ui test` 与 `ui capture` 分别使用独立 `.local/data/ui-test`／`.local/data/ui-capture`，启动前清空，避免写入开发数据。不同预览端口使用独立的生成目录；`--port` 默认 8798。`ui test` 无需 Chromium 或 WASM 工具链，报告在 `artifacts/ui/headless/<target>/`；`ui capture` 显式生成 Web 截图至 `artifacts/ui/web/<target>/`，不重跑共享行为套件。指定浏览器使用 `ui capture --browser /path/to/chromium`，manifest 记录路径和版本；无效路径直接失败，不切换浏览器。截图是效果审阅材料，不作为 CI 门禁，也不能代表原生宿主的渲染结果。

`cargo xtask dev` 只启动真实包内 Rust 或真实 loopback API；`--data` 与本地合成服务切换已移除。Web 统一用 `cargo xtask ui preview`，原生统一用 `cargo xtask dev --target desktop|tv`。

`HONGGUO_RUNTIME_MODE=native|http-preview|t0` 显式选择模式；未设置时 Desktop／TV 为 native，验收宿主恒为 http-preview。显式提供 `HONGGUO_CORE_ORIGIN` 也会选择 http-preview，不能同时指定 native／t0。HTTP preview 打包必须提供精确 origin，不回退默认地址。

```sh
HONGGUO_RUNTIME_MODE=http-preview cargo xtask dev --target tv
HONGGUO_CORE_ORIGIN=http://127.0.0.1:18997 cargo xtask package --target desktop
HONGGUO_RUNTIME_MODE=t0 cargo xtask package --target tv
```

setup／check 保留合法已有 runtime 配置，dev／package 每次覆盖为本次选择；原生包不继承旧电脑地址。打包清理本入口 `.nsh/out`，防止探针素材残留。`runtime.generated.json` 不入库，同一入口默认只运行一个会话。HTTP preview 使用独立 `.local/data/rust`；native 使用宿主私有 app data；不读旧客户端数据。直接启动 Rust binary 必须提供 `--data-dir`。不兼容／坏库启动失败并保留原文件，不删除数据绕过错误。原生失败不清库、不回退外部服务；正常卸载先收集最终 checkpoint、排空所属写队列，再关闭会话；强杀只保障已提交记录。HTTP 开发 API 只监听 loopback，校验精确 Host／Origin，拥有并清理本次 API／TV reverse；native／T0 只拥有宿主进程。

## 定向验证

check／build／test 可加 `--target harness|desktop|tv|mobile`，省略时会选择四个工程（包括不发行的 Harness）；目标化 `test` 只跑对应 TSX 入口，Rust workspace 套件显式使用 `test --rust` 或不带目标的完整 `test`。`dev`／`package` 接受 `desktop|tv|mobile`，Web 预览用 `ui preview`，harness 不发行。开发中运行改动层的专项检查；批次代码稳定后由一个执行者运行完整 verify，要求见 [ENGINEERING：验收与安全](./ENGINEERING.md#验收与安全)。纯文档调整只检查格式、链接和适用的 OpenSpec，不重跑产品构建。

本地预检用 `cargo xtask verify --quick`：默认跑 doctor、格式、lint、契约与依赖检查、发布版本检查和 xtask 单测；加 `--target` 时再跑 workspace Clippy 与对应 NSH 类型检查。轻量静态命令和 `verify --plan` 不会加载 UI／TV／发布宿主；需要完整门禁时才由 `xtask-host` 接管。它不跑 build 或三端行为套件，不能替代完整 verify。

[`tooling/README.md`](../tooling/README.md) 按用途列出全部 xtask 子命令、fixture 和真机编排命令；新增子命令必须同步文档。能注册为 `*.test.tsx` 的行为不要新增独立脚本。

真实匿名流程使用现有工具，不注入合成响应或直接伪造观看记录：

```sh
cargo xtask host live-discovery macos --anonymous-live
cargo xtask host live-discovery web --anonymous-live
cargo xtask host live-history macos --anonymous-live
cargo xtask host live-history web --anonymous-live
cargo xtask host live-history web --anonymous-live --provider hema
cargo xtask host live-playback web --anonymous-live --provider hema
```

`macos` 在 `apps/harness` 里用原生窗口跑 HTTP 入口，不是 Desktop native；`web` 用 Chromium 和精确 Origin（Linux 可用 `HONGGUO_LIVE_BROWSER=/usr/bin/google-chrome` 指定浏览器）。`live-playback` 只验真实搜索→详情→播放／暂停／seek／切集→返回→重启 Rust API 续播，记录首帧、检查点与恢复位置，不覆盖历史管理／统计重置；`live-history` 的 `--provider` 可选 `hongguo|hema|xifan`（默认 `hongguo`）；真实红果播放已恢复，间歇性上游空响应仍按既有有限回退重试，也可用 `--provider hema` 或 `xifan` 做对照。历史来自实际媒体进度并核对持久结果；每段结果和整轮结果分别记录，重试恢复不抹去原失败。当前证明了哪些流程查功能台账，勿从命令存在推断通过。真实 runner 每次 API 启动保留独立 stderr，附件位置在 `result.json` 的 `apiStarts[].diagnostics`；诊断只记安全阶段／来源／错误分类。原生专项诊断需 `NSH_VERBOSE=1`。不得记录签名媒体 URL、凭据或原始敏感错误；准备成功也不代替实际解码／播放。

### TV 定向验证

先执行 doctor 并确认唯一目标设备；SDK、设备或目标身份缺失须失败，不能让固定 CLI 误选另一台设备。doctor 通过不等于解码、遥控或安装通过。

```sh
cargo xtask doctor --target tv
adb devices -l
cargo xtask dev --target tv
cargo xtask check --target tv
cargo xtask build --target tv
cargo xtask package --target tv
```

宿主模式与安装包边界见 [Android 宿主](../apps/tv/android/README.md)；各专项命令能证明什么、不能证明什么见该 README。T0 内置视频不能代替真实媒体，headless 不能代替 Android 输入，HTTP fixture 不能代替 native 独立业务。

TV 套件统一从 `cargo xtask tv <suite>` 进入；suite 为
`emulator|browsing|calendar|calendar-remote|rankings|seasons|startup|business|retry|updates`，子参数沿用原命令。

原生测试的默认矩阵与分层见 [桌面与 TV 测试成本与分层](./ENGINEERING.md#桌面与-tv-测试成本与分层)。例如 `cargo xtask tv browsing category --profile dark` 只验对应外观；需要双倍字号时显式运行 `cargo xtask tv browsing category --profile extra-large-text`。独立播放的常规验证使用 `cargo xtask tv business playback`；指定 `--profile all` 才在所有支持档位重复完整流程。

`cargo xtask tv business` 重新打包并核对实际安装 APK／bytecode，使用 Android TV AVD（API34 arm64 或 API36 x86_64，记录实际 API／ABI）、真实目录／媒体和宿主 SQLite。分阶段强停后取新 SQLite／WAL／SHM 快照，检查实际时钟增长、暂停稳定、定位和重启持久化；播放错误有限重试且保留原失败。正常／失败／SIGINT／SIGTERM 恢复所属配置，SIGKILL 不保证清理；不把强停测试用于用户正在观看的会话。当前结果和重试边界在功能台账。

## 重任务与内存

- 运行前查 `free -h` 和目标磁盘，以 `available` 为准。低于约 3 GiB 时不要启动新的重任务，先停模拟器、Gradle daemon 和日志采集。
- TV AVD 内存按宿主分级：内存紧张时用 `-memory 1536 -cores 2`；可用内存 ≥ 8 GiB 时可用默认值或更高。同一任务复用一个带可操作窗口的常驻模拟器；正常结束、失败或暂停时不自动 `adb emu kill`，只在用户要求、模拟器故障或内存不足时关闭，保留应用数据与登录状态。
- 低内存机器同一时刻只跑一个重任务（模拟器、Gradle、Rust／NSH 全量构建、`cargo xtask verify`、TV 验收套件）；内存充足时可并行构建与模拟器，但同一测试套件和 adb 设备仍串行。
- 测试期间不开实时 `adb logcat`；失败后用 `adb logcat -d > 文件` 一次性取日志。低内存时设置 `CARGO_BUILD_JOBS=2`、`GRADLE_OPTS='-Dorg.gradle.jvmargs=-Xmx1024m -Dorg.gradle.workers.max=1'`；运行隔离站点或 status Web 测试时再加 `NODE_OPTIONS=--max-old-space-size=1536`。内存充足时按需放宽。
- 低内存 TV 验收先不启模拟器运行 `cargo xtask package --target tv`，再启动 AVD 跑 instrumentation；中断或失败时清理本轮残留的构建、验收和日志进程。把实际 API／ABI、输入配置、内存条件和限制写进验收记录。
- Agent 低内存开发可固定使用 `HONGGUO_TASK_JOBS=1 CARGO_BUILD_JOBS=2`。前者限制 `cargo xtask` 在 check／build／test／verify 里同时启动的任务数，后者限制 Cargo 编译线程；未设置前者时，任务调度会复用 `CARGO_BUILD_JOBS` 作为并发上限。这样可以避免四个 NSH 任务和多个 Cargo 编译器同时占满内存，代价是耗时增加。
- `cargo xtask` 也提供统一的调度档位：`cargo xtask --profile low-memory verify --target desktop` 固定单任务低内存模式，`--profile balanced` 默认最多两个任务，`--profile throughput` 放开任务并发。`--jobs N` 可覆盖任务数；`HONGGUO_TASK_RESOURCE_UNITS` 可进一步限制资源权重，设备任务权重高于编译任务。
- 一轮变更只做一次完整门禁：开发阶段用 `cargo xtask verify --quick --target <target>` 和定向行为测试，pre-push 只执行 `verify --quick`，完整矩阵交给远端 required checks。不要在推送前再手动重复一遍完整 verify；PR／合并由远端 required checks 复用同一提交的结果。

## 发行与迁移对照

版本唯一编辑源为 `product-version.json`。`cargo xtask release check|sync|metadata|record|verify-record` 的参数、工作流、签名和晋级规则见[发行、更新与依赖](./RELEASE.md)。

Go 迁移链已退役，不再提供 `legacy:*` 脚本；新工程只使用 Rust／NSH／cargo xtask，Node／pnpm 只保留在隔离的 `apps/site` 与 `services/status/web`，不执行 Go，不读取旧客户端数据。固定行为参考按外部提交追溯，见 [PRODUCT](./PRODUCT.md#evidence-on-hand)。

macOS 桌面打包通过 `packageCargoEnv` 对 runner profile 设置 `CARGO_PROFILE_RUNNER_STRIP=none`；这是规避当前锁定的 NSH/Rust 组合将 proc-macro dylib 裁成非法 Mach-O 的必需覆盖，不要删除。
