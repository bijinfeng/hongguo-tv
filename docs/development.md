# 开发运行手册

本文件只维护可执行的环境、运行与诊断方法。工具与工程要求见 [ENGINEERING](./ENGINEERING.md)，当前结果见 [功能台账](./feature-ledger.md)，版本以仓库版本文件为准。

## 环境准备

安装 [Rust/rustup](https://rust-lang.github.io/rustup/installation/) 和[官方 NSH CLI](https://nsh.dev/zh-CN/docs/getting-started/)。macOS／Linux 按仓库版本安装 NSH：

```sh
curl -fsSL https://nsh.dev/install.sh -o /tmp/nsh-install.sh
NSH_VERSION="v$(cat .nsh-version)" sh /tmp/nsh-install.sh
npm install --global pnpm@11.1.3
pnpm install --frozen-lockfile --ignore-scripts
pnpm setup:workspace
pnpm setup:tools
pnpm hooks:install
pnpm doctor:workspace
```

Windows 按官方 PowerShell 安装说明设置 NSH_VERSION，其余 pnpm 命令相同。`NSH_BIN` 可指定 CLI；setup 校验版本、生成各端类型及连接配置，保留合法已有配置与 `.local/data/`。Rust 工具使用 `~/.cargo/bin`，工程子进程继承工具路径，无需改 shell 配置；辅助工具版本与摘要见 `tooling/tools.json`。

桌面需要目标系统 SDK（macOS 为 Xcode CLT）。TV 另需 [Android 宿主说明](../apps/tv/android/README.md)中的固定 JDK、SDK／NDK、Rust targets、NSH runtime 和 ready 设备；使用 `pnpm doctor:workspace --target tv` 检查。NSH runtime 可按需运行 `nsh component add web android`。

### Web runtime 编译工具

Web runtime 需要支持 `wasm32` 后端的 clang 和 llvm-ar；Apple clang 不具备该后端。共享构建环境依次检测 PATH、Homebrew LLVM 和仓库固定版本的 Android NDK，并只设置 WASM 目标的编译器变量，不修改原生 CC／AR 或 shell 配置。显式的 `CC_wasm32_unknown_unknown`／`AR_wasm32_unknown_unknown`（也支持目标名中的连字符形式）优先。

没有兼容工具时可安装 LLVM（macOS：`brew install llvm`）或显式设置这两个变量；原生构建不要求安装 WASM 编译器。

## 运行模式与数据

**开发在 web 端，验收在真实端。** 两端的界面开发与状态核对走 `apps/harness`（浏览器里跑同一份产品代码），原生能力验收使用 `desktop`／`tv` 的真实宿主。日常 UI 预览与渲染测试统一使用 NSH Web，不依赖本机桌面窗口或 Android 设备。

```sh
pnpm ui:preview              # 真实 Rust core：页面可切换桌面／TV 与浅深主题
pnpm ui:test                 # 合成数据自动回归；截图在 artifacts/ui/web/
pnpm ui:test --filter 日期   # 只跑名称匹配的用例，本地迭代用
pnpm coverage:ui             # 三端入口 headless 覆盖率与 JUnit，报告在 coverage/ui/
```

`ui:*` 命令不单独测试官方基础组件或图标；`coverage:ui` 只采集 headless TSX 覆盖，且 NSH 只记录入口工程内的源码，`packages/app`、`packages/ui` 不在 LCOV 中，不代表 Web 渲染或原生宿主已验收。原生 IME、DPAD、Back、弹层和媒体能力仍按下文定向验收。Web 工具链要求见上文。

原生宿主专项验收使用：

```sh
pnpm dev --target desktop           # 默认真实包内 Rust；pnpm dev 默认桌面
pnpm dev --target tv                # 真实 TV 宿主
pnpm dev --target tv --data fixture # 原生宿主接合成服务
```

`ui:preview` 始终构建并启动 loopback Rust API，配置预览 URL 的精确 Origin，退出时一并停止；不伪造业务响应，也不接受切换数据源。预览中的业务组合样例是组件板，不是产品页数据。`ui:test` 固定使用合成 HTTP，不接受真实模式。不同预览端口使用独立的生成目录；`--port` 默认 8798。TV 预览同时切端型和主题，harness 不进发行包。

TV 产品页可在控件获得焦点后用四向键跨区移动，按 Enter 确认。输入框和有自身方向键语义的复合控件由各自组件处理，Tab 仍可按原顺序访问。Android TV 的按键路径使用原生适配器验收。

`ui:test --browser /path/to/chromium` 将浏览器路径传给官方 `nsh test --browser`，验收 manifest 记录其路径和版本；路径含空格时加引号。未指定时沿用 NSH 的系统浏览器选择。无效路径直接失败，不切换到其他浏览器或跳过测试。每个 App 只有一个 `App.test.tsx`；`nsh test` 不再按套件并行启动多个客户端，共享套件通过 `Preview.tsx` 的 `host.params.preview` 挂载。

`pnpm dev:api` 单独启动 loopback Rust API（验收宿主与 http-preview 使用）。Desktop／TV 的 dev 和 package 默认使用包内 Rust，不要求电脑 API 或 adb reverse。

`dev` 的 `--data live|fixture` 默认真实数据；`--data fixture` 用本地合成服务启动同一原生入口，仅作边界回归，不作为真实功能验收。`dev:web*`、`dev:desktop`／`dev:tv`、`dev:fixture:*` 别名已移除；Web 统一使用 `ui:preview`，原生统一使用 `dev --target desktop|tv`。

`HONGGUO_RUNTIME_MODE=native|http-preview|t0` 显式选择模式；未设置时 Desktop／TV 为 native，验收宿主（`apps/harness`）恒为 http-preview。显式提供 `HONGGUO_CORE_ORIGIN` 也会选择 http-preview，不能同时指定 native／t0。HTTP preview 打包必须提供精确 origin，不回退默认地址。

```sh
HONGGUO_RUNTIME_MODE=http-preview pnpm dev --target tv
HONGGUO_CORE_ORIGIN=http://127.0.0.1:18997 pnpm package --target desktop
HONGGUO_RUNTIME_MODE=t0 pnpm package --target tv
```

setup/check 保留合法已有 runtime 配置，dev/package 每次覆盖为本次选择；原生包不继承旧电脑地址。打包清理本入口 `.nsh/out`，防止探针素材残留。`runtime.generated.json` 不入库，同一入口默认只运行一个会话。

HTTP preview 使用独立 `.local/data/rust`；native 使用宿主私有 app data；不读旧客户端数据。直接启动 Rust binary 必须提供 `--data-dir`。不兼容／坏库启动失败并保留原文件，不删除数据绕过错误。原生失败不清库、不回退外部服务；正常卸载先收集最终 checkpoint、排空所属写队列，再关闭会话；强杀只保障已提交记录。

HTTP 开发 API 仅监听 loopback，校验精确 Host／Origin，不能直接暴露到公网。HTTP dev 拥有并清理本次 API／TV reverse；native／T0 只拥有宿主进程。具体装配与资源边界见 ARCHITECTURE。

## 定向验证

check／build／test 可加 `--target harness|desktop|tv`，默认三个工程；`dev`／`package` 只接受 `desktop|tv`，Web 预览使用 `ui:preview`，harness 不发行。开发中运行改动层的专项检查；批次代码稳定后由一个执行者运行完整 verify，详见[批次流程](./implementation-roadmap.md#每批怎样执行)。纯文档调整只检查格式、链接和适用的 OpenSpec，不重跑产品构建。

本地预检用 `pnpm verify:quick`：默认跑 doctor、格式、lint、契约／主题／依赖生成检查、发布版本检查和 tooling 测试；加 `--target harness|desktop|tv` 时再跑 workspace Clippy 与对应 NSH 类型检查。它不跑 `build` 或三端行为套件，不能替代完整 verify，适合 PR 迭代和低内存机器。

真实匿名流程使用现有工具，不注入合成响应或直接伪造观看记录：

```sh
node tooling/src/live-discovery-host.mjs macos --anonymous-live
node tooling/src/live-history-host.mjs macos --anonymous-live
node tooling/src/live-history-host.mjs web --anonymous-live
```

macos 参数在 `apps/harness` 里用原生窗口跑 HTTP 入口，不是 Desktop native；web 参数用 Chromium 和精确 Origin。历史来自实际媒体进度并核对持久结果；每段结果和整轮结果分别记录，重试恢复不抹去原失败。当前证明了哪些流程，查功能台账，勿从命令存在推断通过。

真实 runner 每次 API 启动保留独立 stderr，附件位置在 `result.json` 的 `apiStarts[].diagnostics`。诊断只记安全阶段／来源／错误分类；内部来源失败可能随后恢复，不等于最终播放失败。原生专项诊断需 `NSH_VERBOSE=1`，默认 NSH test 隐藏原生 stderr。不得记录签名媒体 URL、凭据或原始敏感错误；准备成功也不代替实际解码／播放。

### TV 定向验证

先执行 doctor 并确认唯一目标设备；SDK、设备或目标身份缺失须失败，不能让固定 CLI 误选另一台设备。doctor 通过不等于解码、遥控或安装通过。

```sh
pnpm doctor:workspace --target tv
adb devices -l
pnpm dev --target tv
pnpm check --target tv
pnpm build --target tv
pnpm package --target tv
```

宿主模式与安装包边界见 [Android 宿主](../apps/tv/android/README.md)；各专项命令能证明什么、不能证明什么见该 README。T0 内置视频不能代替真实媒体，headless 不能代替 Android 输入，HTTP fixture 不能代替 native 独立业务。

`test:tv-native-business` 重新打包并核对实际安装 APK／bytecode，使用 Android TV AVD 模拟器（API34 arm64 或 API36 x86_64，记录实际 API／ABI）、真实目录／媒体和宿主 SQLite。分阶段强停后取新 SQLite／WAL／SHM 快照，检查实际时钟增长、暂停稳定、定位和重启持久化；播放错误有限重试且保留原失败。正常／失败／SIGINT／SIGTERM 恢复所属配置，SIGKILL 不保证清理；不把强停测试用于用户正在观看的会话。当前结果和重试边界在功能台账。

## 重任务与内存

按设备实际可用内存决定并发度，不把低内存工作站的限制套到性能足够的机器：

- 运行前查 `free -h` 和目标磁盘；以 `available` 为准，不以主机总内存推断。低于约 3 GiB 时不要启动新的重任务，先停模拟器、Gradle daemon 和日志采集。
- TV AVD 内存按宿主分级：内存紧张的机器用 `-memory 1536 -cores 2`；内存充足（可用 ≥ 8 GiB）的机器可用默认值或更高。同一任务复用一个带可操作窗口的常驻模拟器，正常结束、失败或任务暂停时不自动执行 `adb emu kill`。仅在用户要求关闭、模拟器自身故障／硬件配置必须重启，或实际可用内存不足需要释放时关闭；保留应用数据与登录状态。
- 低内存机器同一时刻只跑一个重任务（模拟器、Gradle、Rust/Node 全量构建、`pnpm verify`、TV 验收套件），不要并行开多个后台测试或构建。内存充足时可并行构建与模拟器，但同一测试套件和 adb 设备仍串行，避免结果互相污染。
- 测试期间不要开实时 `adb logcat`；失败后用 `adb logcat -d > 文件` 一次性取日志。内存充足的机器也优先用文件采集，避免日志缓冲无界增长。
- 低内存机器为重任务限内存：`NODE_OPTIONS=--max-old-space-size=1536`、`GRADLE_OPTS='-Dorg.gradle.jvmargs=-Xmx1024m -Dorg.gradle.workers.max=1'`、`CARGO_BUILD_JOBS=2`；内存充足时按需放宽，但要留下可诊断的失败输出。
- TV 验收在低内存机器上先不启模拟器 `pnpm package:tv`，再启动 AVD 跑 instrumentation；不要一边打包一边跑模拟器测试。内存充足时可按正常流程执行。
- 中断或失败时先清理本轮残留的构建、验收和日志进程（Gradle daemon、tv-browsing、`adb logcat`）；qemu 按上述常驻规则处理。确认可用内存后再继续；把实际 API／ABI、输入配置、内存条件和限制写进验收记录。

## 发行与迁移对照

版本唯一编辑源为 `product-version.json`。`pnpm release check|sync|metadata|record|verify-record` 的参数、工作流、签名和晋级规则见[分发方案](./github-delivery-and-updates.md)、[发行摘要](./release-metadata-validation.md)及[客户端更新](./client-updates.md)，不在此复制发布流程。

Go 迁移链已退役，不再提供 `legacy:*` 脚本；新工程只使用 Rust／Node／NSH／pnpm，不执行 Go，不读取旧客户端数据。固定行为参考按外部提交追溯，见 [PRODUCT](./PRODUCT.md#evidence-on-hand)。

macOS 桌面打包通过 `packageCargoEnv` 对 runner profile 设置 `CARGO_PROFILE_RUNNER_STRIP=none`；这是规避当前锁定的 NSH/Rust 组合将 proc-macro dylib 裁成非法 Mach-O 的必需覆盖，不要删除。
