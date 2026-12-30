# 工程工具链与交付规范

本文维护长期工程要求，不复制版本号、完整命令和 CI 内部实现。实际值以版本文件、`tooling/tools.json`、`tooling/xtask` 和 `.github/workflows/` 为准；运行方法见[开发运行手册](./development.md)，当前结果见[功能台账](./feature-ledger.md)。

## 工具链与版本

`cargo xtask` 提供统一入口，各语言工具保留自身职责。开发机和 CI 使用相同的版本文件、参数与报告格式。

| 范围         | 版本／配置入口                                                  | 约束                                                                                                        |
| ------------ | --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Node／pnpm   | `apps/site/.node-version`、`services/status/web/.node-version`  | 仅隔离的站点与 status Web 测试使用；各自维护锁文件，不进入产品工作区                                        |
| NSH          | `.nsh-version`                                                  | CLI、runtime 与首方 Rust `nsh-*` 依赖同版本；使用 crates.io 标准依赖                                        |
| Rust         | `rust-toolchain.toml`、`Cargo.toml`、`Cargo.lock`               | 固定工具链与依赖；Edition 2024、resolver 3；应用锁文件提交                                                  |
| 格式与 lint  | `dprint.json`、`clippy.toml`、`rustfmt.toml`                    | 官方 NSH／Cargo 工具优先；dprint 仅补足 NSH 尚未提供的非 Rust 格式化；Git hooks 由 `cargo xtask hooks` 管理 |
| 原生辅助工具 | `tooling/tools.json`                                            | cargo-deny、llvm-cov、fuzz、扫描与发布工具锁定版本和摘要                                                    |
| 契约         | Rust DTO／路由 + 生成的 OpenAPI／TS types                       | 生成器锁定版本；离线导出，不启动真实服务                                                                    |
| Android      | Gradle Wrapper、`tooling/tv-toolchain.json`、SDK／NDK／JDK 清单 | TV 与手机宿主（`apps/tv/android`、`apps/mobile/android`）共用固定版本；不允许 `latest` 或动态 `+`           |

版本文件是工具链要求，不代表所有平台已验收。`cargo xtask setup` 只准备所选目标；`cargo xtask tools install` 把固定版本辅助工具安装到用户工具目录并校验官方摘要；Rust 由 rustup 管理，仓库允许用户固定的定制 Cargo，只要它使用仓库要求的 rustc／rustfmt／clippy。不替换用户默认编译器、不改 shell 配置、不自动接受 SDK 许可。`doctor` 按 `desktop/tv/ci` profile 报告缺失项、实际版本、目标 triple、SDK 路径和修复命令，支持 JSON 与非零退出码；缺失目标必须失败或明确未支持，不能跳过。

**官方工具优先。** 能用官方工具完成的能力 MUST 使用官方工具：TS/TSX 类型与未使用检查使用 `nsh check` 自带的 TypeScript 编译器，Rust 格式化、lint、测试和文档测试分别使用 `cargo fmt`、`cargo clippy`、`cargo test`，不引入 Oxlint、`cargo-nextest` 等重复运行器。只有官方工具链没有等价能力时才引入固定版本第三方工具：`dprint` 负责 NSH 尚无官方命令的 TS／JSON／TOML／Markdown 格式化，`cargo-deny`、`cargo-llvm-cov`、`cargo-fuzz` 与发布、安全扫描工具负责 Cargo／NSH 未内置的供应链、覆盖率、模糊测试和发布能力；版本、来源与摘要统一由 `tooling/tools.json` 管理。

**NSH 上游判定。** 一个修复是否可用，只认“该修复的提交是目标 tag 的祖先”，并对 tag 源码树核对修复代码和测试；release notes、issue 状态和 PR 合并状态都不算。nsh 的 release notes 由 `main` 生成，发行 tag 却打在 `release/<minor>` 分支，两者可以长期分叉。用 `gh api repos/longbridge/nsh/compare/<fix-sha>...<tag>` 检查 `behind_by=0`，再核对 tag 源码。

**NSH 依赖来源。** 首方 `nsh-*` 必须从 crates.io 解析到 `.nsh-version` 的同一版本；`nsh-icon`／`nsh-icon-lucide` 按独立版本发布，`nsh-ui`（原名 `nsh-longbridge`）固定到经审核的 Git 提交。`Cargo.lock` 与 `fuzz/Cargo.lock` 是实际来源证据，`cargo xtask deps check` 拒绝重复的 NSH crate、Git patch 和版本混用；不得用根 `.cargo/config.toml` 把整个上游改回 Git。Desktop 与 Harness 原生 crate 的开发依赖显式锁定 `nsh-dev`，使 NSH 从应用锁文件初始化的测试宿主也使用同一版协议；该依赖不进入生产构建。生成的 UI 验收项目复用 Harness 原生装配及 `apps/harness/target` 编译缓存，不重新解析独立的共享宿主。升级时同步仓库清单、Cargo 依赖和锁文件，由常规 `cargo --locked` 门禁验证锁定结果。

## TypeScript、NSH 与 UI

| 职责           | 工具                                            | 要求                                                               |
| -------------- | ----------------------------------------------- | ------------------------------------------------------------------ |
| JS/TS 静态规则 | `nsh check` + Rust boundaries／agent contract   | 官方 TypeScript 编译器负责类型与未使用检查；边界检查负责导入规则   |
| 全仓格式       | dprint + rustfmt（`cargo xtask fmt`）           | 只读检查与显式写入分离；格式化不改变运行语义                       |
| NSH 类型与编译 | `nsh check`、`nsh build`                        | 每个产品入口和验收宿主都用自身生成类型；两者同时必需，警告必须处理 |
| 行为测试       | `nsh test`；`node --test` 仅限隔离的 status Web | 各入口装配、模拟网络、状态／生命周期回归                           |
| 边界检查       | Rust boundaries／agent contract                 | 禁止 Node／原生模块进入错误环境、npm 别名与反向依赖                |

NSH overrides 使用其实际 globals（含 `If/Each`），不启用 React hooks、React runtime 或 DOM 规则。产品工程不再包含 Node 工程脚本；隔离的站点与 status Web 各自维护 Node 配置。共享 TSX 包通过相对路径导入源码，不先用普通 TS 编译器降级 JSX，以免丢失 NSH 响应式转换；类型检查在应用上下文执行。

`packages/app` 的公开出口指向 `src/index.tsx`，正式页面与业务只在 `src/`；测试目录仅供显式验收入口使用，状态夹具调用生产控制器，宿主测试加载生产页面；页面回归默认走真实 Rust API，边界用例显式注入受控响应，不维护第二套业务实现。测试出口存在或夹具通过，不代表真实接口、独立安装包或完整功能已验收。

**UI 边界。** 官方基础组件直接从 `nsh-ui` 导入，产品与测试代码不通过 `packages/ui` 二次转出官方组件；`packages/ui` 只拥有红果自己的组合控件、语义封装和设计辅助，不持有业务请求或持久状态。保留一个 UI package：`src/index.tsx` 只导出中性值、被动显示与确实一致的 primitive，Desktop／TV／Mobile 交互控件从各自目标入口导入；内部模块直接导入所属 owner，不循环回引包入口。端型主题由 app 的 `nsh.json` 选择（`theme.json`／`theme.tv.json`／`theme.mobile.json`，只维护红果自有语义与少量布局度量，官方组件 token 由 `nsh-ui` 派生），尺寸由各自 owner 从官方 seed 推导。共享 API 描述值、事件或真实宿主能力，不读取产品身份，也不靠 `tv`／`mobile` 标志和 renderer 字典保留 universal presenter。目标端分别拥有输入、焦点、编辑和弹层生命周期；少量 JSX 重复优于混合交互 owner，业务 controller 不复制。

UI 使用同一份生产 TSX：`cargo xtask ui preview` 为 Web 开发预览，`cargo xtask ui capture` 按需生成 Web 截图；`cargo xtask ui test` 中 Desktop／TV 使用 headless，Mobile 页面使用 Web。三者均启动真实 Rust API；页面回归读取真实上游数据，只有失败、极值、竞态等边界用例显式注入网络桩；`--target desktop|tv|mobile` 选择布局，未传则测试全部目标。测试使用独立 `.local/data/ui-test`，Desktop／TV 报告在 `artifacts/ui/headless/<target>/`，Mobile 报告在 `artifacts/ui/web/mobile/`；每套测试的宿主与数据来源写入 manifest。Desktop／TV 页面巡检保留一个默认字号／外观代表场景，Mobile 按手机视口、横屏、语言、外观、减少动态与字号展开矩阵。`ui capture` 使用独立 `.local/data/ui-capture`，产物在 `artifacts/ui/web/<target>/`；不重跑共享状态套件，不进入 CI 门禁。每个 App 只有一个产品测试入口 `App.test.tsx`，保留独有装配与宿主契约；Desktop／TV 共享夹具通过其 `Preview.tsx` 按 `host.params.preview` 挂载，不把这些桌面／TV 夹具移作 Mobile 页面。真实窗口、Android 输入、IME 和媒体能力由显式宿主专项验收，不重复官方组件和图标的通用测试。

Mobile 日常 Web 开发、测试与截图不依赖 Android SDK、adb、AVD 或真机；使用移动端生产页面、主题与现有 Rust core。单独运行 Mobile 时，纯共享业务回归通过 `SharedBusiness` 在 headless 执行；与其他目标同轮运行时共用已有 `SharedCore`，不重复注册。Web 的可信指针操作只证明点击流程，当前不证明触摸手势。Android 原生 check／build 保留独立 Mobile CI job，玻璃、原生解码、旋屏、系统栏、触感与生命周期按需在 AVD 验证；Web 回归和 AVD 专项通过后才进入最终真机验收。运行入口及当前限制见[开发运行手册](./development.md)。

应用图标只用 Lucide 官方 SVG：调用方从 `nsh-icon-lucide` 导入常量，直接使用 `nsh-icon` 的 `<Icon icon={Search} />`；不保留 `packages/ui` 图标包装或名称表，业务页面和各端入口不复制图标路径。四个 app 的 `nsh.json` 声明官方包精确版本，来源和 checksum 由 `nsh.lock`／`Cargo.lock` 管理；新增 Rust 依赖执行 `cargo xtask security`。不维护与产品并行的 HTML/CSS 实现，视觉真相是 `DESIGN.md` 与产品代码；浏览器只作为生产 NSH 的验收宿主。

**界面文案与 locale。** 唯一编辑源是 `packages/app/locales/*.yml`（`_version: 2`，`zh`/`en` 并排、key 全局唯一、参数 `%{name}` 两侧一致）；`cargo xtask i18n sync` 生成并提交 `apps/desktop|tv|mobile|harness/locales/`，`cargo xtask i18n check` 在 `verify` 的只读阶段校验副本漂移、多余文件与个人目录完整度，并扫描 `packages/app/src`、`packages/ui/src` 的未翻译中文，禁止直接修改 app 副本。`nsh check` 依据各 app 的 `locales/` 生成 `translations.d.ts`，缺 key 或参数不匹配必须清零；`cargo xtask ui test` 生成的验收项目也复制目录、声明 `timeZones: ["Asia/Shanghai"]` 并复用 `apps/harness/native` 与 `apps/harness/target`。TSX 只在渲染或计算期调用 `t()`；持久状态保存 `LocalizedText` 描述符（`packages/app/src/i18n.ts`），错误通过稳定 code 映射（`error-messages.ts`），缺失内容标题和演员名经 `content-labels.ts` 本地化。扫描实现与回归在 `tooling/xtask/src/i18n.rs`（`cargo test -p xtask` 与 `cargo xtask i18n check`），仅豁免品牌、诊断日志、内部抛错与内容分类词；新增界面文案必须走目录。

### 桌面与 TV 测试成本与分层

纯状态、组件受控值、布局几何与合成接口竞态由 `shared` headless 套件负责；两端产品入口不重复注册已有共享覆盖的用例。`native` 是产品入口的用例归属，不是渲染模式；未传 `nsh test --target` 时仍是 headless。模拟生命周期、音频事件、窗口状态和焦点恢复能在 headless 证明的部分只测一次，不能据此宣称真实系统行为已验收。

与端型无关的状态／控制器、纯包业务、校验与格式化回归以及控件预览由 `SharedCore` 在每轮 `ui test` 中执行一次；单端运行也保留该套件。实际桌面与 TV 页面组合、导航和布局仍按端覆盖；真实入口的未知字段与日历页验收随各端 `SharedApplication` 执行，TV 集合夹具随 TV `SharedBrowsing` 执行。`apps/harness/App.test.tsx` 只保留验收宿主入口冒烟，不再重复注册产品共享套件。共享注册函数由唯一入口拥有，禁止父套件和产品入口重复注册同一子套件。只有需要真实渲染、系统窗口、IME、设备输入或媒体的断言才进入相应高成本专项；同一行为不再在 headless、浏览器和设备逐层复跑，专项只补充该层独有证据。

支持 `--profile` 的浏览、榜单、季选择与独立业务验收，常规 profile 为 `standard`：默认字号的深浅色。字号专项显式使用 `--profile large-text`；支持双倍字号的浏览与季选择专项使用 `--profile extra-large-text`；`--profile all` 才展开完整矩阵。独立播放与播放器专项默认只跑一次 `light`，保留时钟、续播与持久化检查；主题和字体变化由相关界面专项覆盖。日历保留一个原生大字代表场景。真实 Android 输入、IME、音频焦点和独立持久化的证据不能用 headless 替代。

每次修改选择相关模块及最低可证明层级，公共布局变化补字号专项，宿主或媒体变化补对应原生流程；全矩阵留给相关集成或发行验收。删除用例前必须指出已有的替代覆盖；单纯比较主题 token 不同、重复官方控件实现或在每个主题下重跑相同状态机不能替代视觉审阅。合成边界、工程门禁与真实设备结果分别记录。

## Rust 与核心测试

Rust 检查覆盖 core、HTTP 层、core-api、native bridge 及实际宿主成员，不用空 crate 通过检查来声称核心和原生工程完备。

- 格式 `cargo fmt --all -- --check`；编译 `cargo check --locked`；Clippy `--all-targets -- -D warnings`；测试用官方 `cargo test`（`--all-targets` 与 `--doc` 分列）；覆盖率用 cargo-llvm-cov；供应链用 cargo-deny；协议与媒体解析用 cargo-fuzz；unsafe／JNI／原生播放器引入后加目标化 Miri／sanitizer。
- 根 `[workspace.lints]` 统一约束，成员显式继承。公共接口有文档；非 FFI 模块不随意使用 unsafe。生产代码的 panic／unwrap、锁持有时间、阻塞操作和 Drop 路径列入 review；FFI 对 panic、跨线程回调和销毁竞态必须有测试。
- `--all-targets` 指当前 triple 下的库、二进制、测试和 examples，不代表所有平台；不一律加 `--all-features`，避免同时启用互斥平台特性。可移植 crate 与平台宿主分别检查，平台组合显式列入矩阵。
- NSH mixed 原生类型需要编译并 describe crate 才能生成；bootstrap／CI 先跑原生描述，再跑 TSX 检查。生成 runner 的依赖解析必须核实锁定方式和一致性；未解决前不能开启正式 native release。

重写按行为对齐：核心先建立去敏 golden vectors 与合成媒体 fixtures，样本标记来源 SHA、输入和预期输出；默认测试直接消费样本，不编译或运行旧实现。必须覆盖：

- 签名与参数规范化：固定时钟／随机源，字段顺序、编码、字节结果和错误输入。
- 媒体与流式：任意偏移、分片边界、Range/ETag、206/416、断流、取消、有界内存。
- 账号与会话：扫码状态机、恢复／过期／取消，多账号上下文不共享凭据或缓存。
- 存储：原子写入、失败不发布状态、并发进度排序、崩溃恢复、迁移与备份。
- HTTP／native adapter：相同用例和错误码，取消／超时／销毁不因调用方式漂移。
- core-api：会话隔离、慢客户端、限流、媒体流回压、服务关闭与恢复。

Tokio 测试覆盖任务取消与关闭顺序；适合的解析／序列化性质用 proptest，不可信协议和媒体解析用 cargo-fuzz；复杂共享状态确有需要时再加 Loom。不能用“没有数据竞争”替代进度覆盖、重复关闭、回调／销毁竞态和事务次序的集成场景。Miri／sanitizer 只覆盖适用模块，不是旧 `-race` 的一对一替代。

core-api 与媒体测试默认使用本地 fixture server，不连接真实上游、不使用真实账号、不产生账号副作用。真实内容验证单独执行并记录边界。Go 已退役；目标环境不安装 Go，setup、完整检查和两端打包在 PATH 不含 Go 的环境执行。

## Android 与 TV

TV 工程包含真正可重复构建的原生宿主，而不止 `--target android` 别名。

- 提交 Gradle Wrapper、精确 AGP／Kotlin 版本、依赖锁定与校验；JDK／SDK／build-tools／NDK／CMake 按实际需求列入目标清单。Kotlin／Android 代码启用 Android Lint 和对应静态检查／格式规则，新增原生代码时立即接入。
- Rust Android target、NDK linker、JNI／NSH embedding 的工具版本和 ABI 显式指定；归档 Rust native library 与 Android 宿主产物的来源及校验值。
- Android 主题资源由 `tooling/xtask/src/tv.rs` 的 `write_tv_theme_resources` 投影：逻辑尺寸写 dp，RGBA 转 Android ARGB，只输出宿主引用的颜色角色；不改主题 token，也不恢复带 `px` 的旧尺寸假设。
- TV 验收使用 Android TV AVD：固定 API34 arm64 或本机可运行的 API36 x86_64 均可，记录实际 API／ABI，ABI 不作为门槛。物理电视的真实遥控、硬解、surface／音频焦点、厂商安装器与存储行为按平台限制记录，不阻塞 MVP。
- Android API 26 是当前 NSH 范围下限；min／target SDK 与分发渠道分别管理，不能把最低运行版本当成 target SDK。armv7 只在可构建且通过真实 32 位运行环境验收后发布。

验收按层级执行，低层通过不推出高层通过：

| 层级                 | 执行时机                              | 必须覆盖                                                                                      |
| -------------------- | ------------------------------------- | --------------------------------------------------------------------------------------------- |
| 公共自动化           | 每个 PR                               | Rust 协议／存储／并发、契约一致、共享状态、各入口 check/build、既有行为回归                   |
| Android 编译与包校验 | TV／核心／共享依赖变更的 PR           | 实际宿主与 Rust target、Android Lint／原生测试、ABI、manifest、版本及依赖边界                 |
| TV 模拟器            | Android 输入／导航／生命周期变更的 PR | D-pad／确认／返回、焦点、系统输入法、安装冷启动、后台恢复；固定 TV 镜像，不用手机镜像替代     |
| 平台限制核对         | 无                                    | 物理电视的真实遥控、硬解、surface／音频焦点、厂商安装器与存储行为；记录事实与原因，不阻塞 MVP |

TV 必测场景：仅用方向／确认／返回完成搜索、详情、播放、选集和设置；长按／连发不重复提交，输入法编辑不触发页面导航。焦点可见，弹层内限制焦点，关闭后回入口；返回列表保留卡片和滚动位置，追加／回收列表不丢焦点；返回逐层处理，最后回电视桌面。720p／1080p 检查文字与边缘裁切、深浅主题、较大字体和减少动态效果。暂停／seek／连续切集、自动下一集、末集结束、失效媒体、缓冲取消和旧回调不覆盖；画面比例正确，记录首帧结果。Home／返回应用、休眠唤醒、进程被杀、电视重启、断网／恢复和存储不足不能误播、丢已确认进度或清账号。冷启动、首帧、遥控响应与内存记录设备和网络条件，不使用无来源的跨设备统一性能数字。

### 焦点标记契约

`focus-entry-*` 表示内容的一次入口交接：最新可见区域的首个可操作子项取得初始焦点，保留仍被遮挡的来源；初次原生布局期间保持该身份，新按键／指针意图立即撤销；不缩窄全局候选，不形成模态焦点陷阱。阅读区域必须有可访问名称、启用、不可点击；长正文包含实际可滚动视口，短正文以公共 `testID="focus-region-*"` 加入无点击的阅读停靠点。TSX 同时声明 `focusable`，但当前 NSH 0.9 Android 仍未将其映射为原生 View 焦点；API30+ 要求精确 `role="region"`，API26–29 只接受显式标记。阅读区域取得焦点后，方向键先滚动，边缘再导航；确认键没有点击动作。标记改变时同步更新宿主、测试与页面引用。

macOS 使用 Xcode CLT／SDK 与签名工具；Windows 使用匹配的 MSVC／SDK 与 `tooling/tools.json` 固定的 Inno Setup `7.1.1`；Linux 固定 GTK 与系统库基线。宿主编译和安装包冒烟在本平台执行，交叉编译不能替代安装验证。

## 命令与 CI

命令责任由 `tooling/xtask` 与 `tooling/xtask-host` 定义；前者只链接轻量检查和调度代码，后者承载 UI／TV／设备／实时宿主与发行逻辑。常用入口与参数见[开发运行手册](./development.md)。所有命令必须有稳定退出码、清晰阶段／目标日志，不能“没安装工具就跳过并返回通过”；调用系统命令时使用参数数组和明确 cwd。

`cargo xtask verify` 是产品完整门禁：doctor→格式→lint→契约／依赖／发布版本／workflow 检查→check→build→test→ui test（`--target harness` 只覆盖 harness 入口）；不默认要求其他操作系统的 SDK，CI 汇聚所有支持目标的结果才构成全产品门禁。`verify --quick` 只做本地预热，不跑 build 或行为套件，不能作为合并或发布证据；`verify --all` 额外显式覆盖隔离的 `apps/site` 与 status Web。`security`、`package`、`release` 的边界以 xtask 实现为准。`coverage ui` 只汇总入口 headless TSX 覆盖和 JUnit，workspace 模块不进入 LCOV，不是产品总覆盖率或宿主验收。

`apps/site` 在自身目录内使用 `pnpm fetch:releases`／`check`／`test`／`build`，与独立 `Site` CI 保持同一门禁；站点构建读取并校验发布清单，不在浏览器运行时抓取版本元数据，也不承载或链接内部状态页。`services/status` 使用 `cargo clippy/test -p hongguo-status`、`node --test services/status/web/test/*.test.mjs` 和实际二进制／HTTP 验证；Askama 登录页、运维页、CSS、JavaScript 与 favicon 编译进二进制，会话 Cookie、公开探针与独立 Bearer MCP 分别验收。本地 fixture、构建通过或一次真实 canary 成功都不能替代 VPS 安装、外部 uptime、备份恢复与连续巡检。

CI 由 `.github/workflows/` 和 `cargo xtask ci jobs`／`cargo xtask ci gate` 实现。原则：

- 只有可证明无产品影响的路径（`docs/`、`design/`、`openspec/`、`upstream/`、根级声明文档）跳过产品构建；其他变更按范围触发，无法判定时回退完整矩阵。
- `services/status` 的独立 Web runner 只在 status 服务或 Web 测试变化时运行；状态服务源码仍同时进入 Rust workspace 门禁。
- `required` 同时校验两个方向：应跑的 job 必须成功，不适用 job 必须 skipped；实际跑了但 scope 判定不需要也算失败。
- PR 的 macOS runner 若在 `MACOS_QUEUE_TIMEOUT_SECONDS`（默认 600 秒）内仍未分配，`macos-queue` 会取消该矩阵行并显式记为跳过；`required` 只接受这种带标记的取消，其他 entry 失败仍阻塞。
- 已接通并验收的目标才宣称受支持；支持目标失败不能用 allow-failure。新增目标先完成工作流和验收，再加入矩阵。
- Actions 固定完整 commit SHA，默认 `contents: read`；非信任 PR 不获得签名／部署密钥，不通过 `pull_request_target` 执行其代码。
- Rust 缓存只由 master 写入；缓存键包含 OS／架构、编译器、锁文件、features／target，不缓存账号数据或签名材料。缓存路径和键的代次变更必须同步断言产物位置。

失败报告区分工具缺失、编译、行为、网络与设备故障；重试有上限，不能反复重跑掩盖不稳定测试。CI 上传按语言区分的测试／覆盖率、NSH 构建日志、安装冒烟日志与必要截图。

## 验收与安全

功能验收以正式入口中的真实数据和实际使用流程为主。匿名内容使用当前真实服务；观看记录使用实际播放产生的本机持久数据；账号能力按明确授权使用真实账号。合成数据仅用于失败、极值、竞态等边界测试和回归，其通过不能作为功能验收、完成状态或 MVP 完成的依据。缺少真实数据、真实接口不可用或未完成真实流程时，保持“已实现待真实验收”，不得以 fixture 成功替代。

记录分别列出真实流程、合成边界、工程门禁和平台限制，关联源码、入口、数据来源、时间、操作与结果。旧证据同样按此标准重新判断。真实接口返回成功只证明该次请求，不能替代用户操作后的可见结果与持久化结果；播放需观察真实媒体加载与进度增长，历史需由实际播放产生并核对重启后的持久结果。真实流程失败或受阻时保留失败证据；后续合成回归通过不改变该结论，重试恢复也须单列。`cargo xtask verify` 是工程门禁，通过不会把缺少真实流程证据的功能改为“已验收”。

### 验收宿主矩阵

MVP 的功能验收只在这两个宿主上成立，其余平台与设备按平台限制记录，不作为 MVP 完成条件：

| 端         | MVP 验收宿主                                                                                | 不在 MVP 验收条件内                                                   |
| ---------- | ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| 桌面       | macOS 真机，经正式入口、真实数据与实际播放完成流程                                          | Windows／Linux 真机安装、升级与宿主行为；两者仍保留 check／build 门禁 |
| Android TV | Android TV AVD 模拟器，经正式入口；API34 arm64 或 API36 x86_64 均可，ABI 不是验收条件       | 物理电视、真实遥控、硬解、4K、真实 overscan 与观看距离                |
| 验收宿主   | `apps/harness` 无头 Chromium，用于开发期视觉与真实 API 页面核对；边界用例可显式注入 fixture | 不能替代上述两个宿主的流程验收                                        |

TV 的遥控与输入验收在模拟器上完成：DPAD／媒体键／硬件 Escape／系统 IME 均由模拟器注入，属于 MVP 范围；“未在物理电视观察”只作为环境限制记录，不使已通过的模拟器流程回到待验收。桌面同理：macOS 真机通过即满足 MVP；Windows 另产出未签名安装器并已完成一次本机安装、启动和卸载冒烟，Windows／Linux 的签名、应用内更新与 N-1 升级仍不作为 MVP 验收条件。NSH 在 Linux 上的宿主缺陷只影响该平台，不构成 MVP 阻塞。

macOS MVP 发行包使用 NSH ad hoc 签名，不要求 Apple Developer 账号、Developer ID、公证或 stapling；首次启动由用户在系统设置中手动放行。ad hoc 包的安装、启动、应用内更新与 N-1 → N 仍须在 macOS 真机验收；Developer ID／公证只作为后续增强，不阻塞 MVP，也不得写成已通过。

测试分为纯逻辑、语言集成、跨语言契约、宿主／安装、真机与真实媒体五层。按保护对象另分三类：产品测试保护用户可感知行为或记录不变量（库写入、账号隔离、播放进度、发布签名），缺失会静默出错，必须留；契约与设计约束测试保护生成物、手写消费方和主题职责的一致性（`codegen`、`update-manifest`、`design-tokens`），漂移会让构建产出错误但自洽的结果，必须留；重构护栏保护工具链自身结构（参数解析、共享 runner、表驱动），删掉被测代码时不会失败，值得写但不该当作功能完成度证据，随重构一起删改。

关键不变量优先于全仓覆盖率：历史请求大小、实际播放后才写进度、异步旧响应不覆盖、进度串行写入、账号隔离、媒体 Range、宿主退出清理、FFI 所有权和升级兼容必须有测试。建立实际覆盖基线后，约束关键模块及变更覆盖回退；不为凑数字测试实现细节。

PR 使用 fuzz corpus 回归；定期运行限时 cargo-fuzz，nightly 与主 Rust 工具链分别锁定。加入 FFI 后增加目标化 Miri／sanitizer；不要求不兼容的原生 UI 依赖在 Miri 中运行。竞态、泄漏、崩溃和 fuzz 复现样本归档，修复后进入回归集。

日志包含 `build_id`、`instance_id`、`request_id` 和稳定错误码，在 TSX／Rust 原生与 HTTP 调用中传递请求关联信息。默认不记录令牌、二维码凭据、签名媒体 URL 或完整账号数据。服务提供健康／就绪状态和优雅停止；客户端错误给出可行动恢复路径。建立初始化、首帧、切集、长播内存、会话恢复与媒体吞吐基线后设置回退阈值；发布前执行长播、弱网／断网恢复、关窗／后台恢复及存储／网络任务失败，记录结果而非仅保存截图。

依赖门禁按实际可达性、严重性与许可证政策处理；例外必须有责任人、原因和到期日。cargo-deny 负责 Rust；隔离站点的 JS 依赖由站点自己的锁文件维护，不进入产品供应链门禁；Android 依赖进入统一 SBOM／扫描流程；不重复堆叠用途相同的工具。secret scan 使用锁定版本的 Gitleaks，覆盖提交差异及首次发布前的历史；发布生成 SPDX SBOM 与构建 provenance，并上传第三方 NOTICE。已知缺口（NSH 宿主锁、发布工作流实跑与完整 NOTICE）只在[功能台账](./feature-ledger.md)维护。

## 文档与协作

目标采用短期功能分支与 PR 合并；当前分支／提交状态以 Git 为准。是否提交、推送、合并或发布遵守用户授权，不从流程建议推导授权。

- 使用 Conventional Commits；PR 标题是 squash 后进入 `master` 的提交标题。面向用户的 `feat`／`fix`／`perf` 提交用中文 `Release-Note:` trailer 写更新文案（见[更新说明](./RELEASE.md#更新说明)）。一个 PR 只对应一个用户问题、缺陷或可独立验收的技术目标；重构、依赖升级、格式化和无关清理分开。
- 优先使用 merge queue；受保护 `master` 由 required checks 决定，禁强推和删除。发布 tag 和正式产物锚定 squash 后进入 `master` 的确切 SHA。
- Git 钩子由 `cargo xtask hooks install|check|run` 管理：pre-commit 取代原先 lint-staged 自动格式化并重新暂存的做法，只读检查暂存内容，格式不符时直接失败并提示运行 `cargo xtask fmt`；commit-msg 校验 Conventional Commits，pre-push 运行 `cargo xtask verify --quick`，完整门禁由远端 required checks 负责。hooks 不执行 `git add`、不隐式 `--fix`、不批量 stash/reset。AI Agent 同样保留无关 dirty 改动、只提交本任务文件，并报告是否推送；不绕过 hooks／CI，不把模型自查当成人工 review。
- 交付源码在用户当前主项目工作区修改、验收和提交。临时目录只承载构建缓存或可再生验收产物；旧 worktree 的通过记录和构建缓存不能算交付证据。

文档职责与阅读入口见[docs/README](./README.md)。契约、当前状态和验收分别维护；产品不复制 API／状态机／任务，变更技术方案归 OpenSpec，只有重要架构取舍写入 [ARCHITECTURE](./ARCHITECTURE.md#关键取舍)。现行文档只维护长期事实；每批开发只为受影响状态行和一份证据摘要改文档，内部重构或同条件重跑不改文档。历史、证据和清理边界按[docs/README 维护规则](./README.md#维护规则)执行。

OpenSpec 格式校验不能证明实现或真实验收。同步主规范先核对重叠 delta 的最终语义；符合完成条件后再归档，不能因 tasks 已勾选批量归档。活跃变更不因文档整理被标记完成。

Agent 先用 `rg --files`／`rg -n` 定位，再读取完整相关函数或章节；同一上下文已读且未变的不重复读。单次工具可见输出默认约 3,000 token，按问题逐步展开；截断不算已读。检查保留退出码，完整日志放忽略的 `.local/` 或 `artifacts/`，会话只返回命令、结果、失败摘要及日志路径；不得用 `head`／`tail` 管道的成功掩盖检查失败。API／会话／工具返回先提取本次需要字段，不输出完整会话、OpenAPI、生成文件、媒体响应或图片 base64。批次结束只交接目标、源码／未提交归属、已验命令及证据、阻塞、下一步。
