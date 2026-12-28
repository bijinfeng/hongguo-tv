# 发行、更新与依赖

本页维护稳定发行通道、客户端更新、元数据、安全门禁和依赖边界。当前安装／升级结果与开放缺口见[功能台账](./feature-ledger.md)；命令参数和工作流细节以 `tooling/xtask`、`tooling/tools.json` 与 `.github/workflows/` 为准。

## 发行通道

- Android 手机目标 `dev.hongguo.mobile` 使用独立 APK、独立应用标识与独立更新清单 `mobile-latest.json`，由发布流水线的 `mobile` job 构建和签名；官网只在清单通过校验后展示手机下载卡片，并如实标注未完成真机验收。当前真机安装／升级与系统安装授权仍未验收，不能把 TV APK 或 Web 结果当成手机版通过。
- 产品版本唯一编辑源是 `product-version.json`。正式通道只生成 stable：桌面产出 macOS arm64、Windows x64、Linux x64 归档，Windows 另产出一个按用户安装的 Inno Setup 安装器；TV 产出 Android arm64 APK。同一发布还上传 status 二进制、更新清单、签名、release record 和 SHA256SUMS。
- 发布输入必须是确定的源码 SHA 和指向该 SHA 的 tag。不存在时只创建新 tag ref；已存在但指向其他提交时拒绝；不改写已发布 tag。
- 预览渠道使用独立应用身份、预览签名和独立 Release，不能让预览包覆盖 stable。流水线存在不等于平台受支持。
- 发布前从同一源码 SHA 复用成功 CI；该 SHA 的 CI 仍在运行时等待其完成，只有不存在 CI 记录时才执行完整验证；已完成的 CI 失败直接阻断发布。网络查询失败阻断发布，不能当作验证通过。

## 桌面更新

桌面使用 NSH updater 和 `installOnQuit`，只读取公开 GitHub Releases；正式安装环境开启自动更新后，会自动检查、下载、保存进度并暂存安装包，重启仍由用户点击触发。

- 安装阶段保存进度，由 NSH 解包并校验暂存应用；同一个回执记录待安装版本和签名清单中的更新说明，包无效在该阶段失败，可回到下载或重试。
- 手动下载完成后只显示“安装并重启”一个操作：一次点击由控制器连续完成保存进度、暂存与重启，不再停在“下载完成”“更新已下载，可以安装”等中间状态。自动更新在暂存后停在“立即重启更新”，退出应用时安装。
- 真正换入发生在退出应用时，只做重命名；用户也可选择“立即重启更新”。暂存完成后不能取消。
- NSH 0.10 起，立即安装失败也保留已验证的暂存更新；应用不清除回执、不重新暂存，仍提示退出时安装。
- 启动时回执只消费一次：实际版本匹配转为“更新完成”并保留本版公告，不匹配显示“上次更新未完成”。公告首次自动展示一次；关闭后侧栏不保留完成入口，本版说明仍随已安装回执保存。设置 → 关于的“何时显示更新内容”可切换关闭、更新前和更新后：关闭时不显示更新说明也不弹公告，更新前在关于页展示候选版本的说明，更新后（默认）在安装完成后的首次启动展示一次公告。`.nsh-updater-staged-*` 由 NSH 清理，本仓不自行删除。
- 桌面 updater 支持 zstd 差异补丁：发布流程从上一 tag 对应的已发布 Release 下载三个桌面归档，`cargo xtask release desktop` 调用 NSH 官方 `nsh-updater` crate 的 `delta` API（`base`、`tree`、`make`，与 `nsh update-manifest --previous` 同一实现）生成补丁，并在签名 `latest.json` 的平台项写入 `deltas`（`from`、旧文件清单摘要 `base`、补丁 `url`／`size`／`sha256` 与重建结果摘要 `result`）。客户端仅在运行版本精确匹配 `from` 时使用补丁；基文件、补丁或结果校验失败时自动回退为完整归档。未识别 `deltas` 的旧客户端继续下载完整归档。
- 补丁超过新归档 90% 时 NSH 不生成该差异项，发布仍提供完整归档。差异补丁只覆盖 macOS、Windows 和 Linux 桌面归档，TV APK 不参与。
- `cargo xtask release desktop --previous-dir <目录>` 输入前一版本归档，参数可重复。目录中的 `hongguo-desktop-<version>-<platform>` 归档直接按公开归档名读取并解析版本，不受 `nsh update-manifest --previous` 按应用显示名匹配归档前缀的限制（`nsh` 0.11.1 仍没有覆盖该匹配名的参数，非 ASCII 应用名会静默跳过补丁）；缺少匹配归档、重复版本／平台或版本不早于当前版本时失败。发布工作流上传生成的 `.patch`，并在发布前、回读后及匿名下载校验中逐一核对签名清单引用的补丁字节。

## Windows 安装器

Windows 安装器由 `nsh package --target windows` 生成的 Inno Setup 脚本编译，使用与应用相同的 `id`、`name`、`version`；CI 的编译器版本与下载摘要固定在 [tooling/tools.json](../tooling/tools.json)，由 `cargo xtask tools install --tool inno-setup` 安装。安装按当前用户写入 `%LOCALAPPDATA%\Programs\<name>`，不需要管理员权限，并建立开始菜单和系统卸载入口。

- 安装器语言固定为英文和简体中文：NSH 只生成单语脚本，发布时改用 Inno Setup 7 的 `ISCC /J tooling/inno/languages.iss` 重新编译同一脚本，语言包来自 Inno 7 自带的官方 `ChineseSimplified.isl`。`ShowLanguageDialog=auto` 只在系统语言无法匹配时询问，中文 Windows 直接显示中文。Inno 7.1.0 起才随包提供该翻译，6.x 仍会整页英文；2026-12-15 已在中文 Windows 上截图核对向导文案，并用 `/LANG=chinesesimplified` 静默安装验证。
- `cargo xtask package --target desktop` 在 Windows 上先检查 Inno Setup，再构建应用；构建后检查 `<name>-setup.exe` 和 `.iss` 中的应用身份与版本。缺少工具或产物直接失败。
- 发布资产使用 `hongguo-desktop-<version>-windows-x86_64-setup.exe`；`.zip` 仍是 NSH updater 的更新载荷，安装器不进入 `latest.json` 的平台表。
- Windows 预览构建使用 `cargo xtask package --target desktop --preview`，以 `dev.hongguo.desktop.preview` 和“红果预览”身份构建，与正式版分开安装和存储数据；预览 ZIP、安装器均列入预览记录与校验和。预览不修改已跟踪的 `apps/desktop/nsh.json`。
- 官网下载页从 `desktop-release.json` 读取安装器；旧版本没有该资产时仍展示便携 ZIP，不伪造链接。
- 安装器在接入 Windows 代码签名证书前是未签名的，SmartScreen 可能提示未知发布者。2026-12-14 已在 Windows x64 用正式 `0.1.11` 安装器通过静默安装、启动、正常退出和卸载，应用数据保留；2026-12-15 已手动验证 SmartScreen 放行、应用内更新和 N-1 升级。

## TV 更新

TV 使用 `crates/updater` 与 Android PackageInstaller。

- 开启自动更新后自动检查、下载并请求安装；系统授权和安装确认仍由 Android 处理，授权返回后继续自动安装。
- Rust 对原始 APK 字节做域分隔 Ed25519 验签，再核对应用身份、渠道、固定 tag URL、versionCode、SDK、ABI、证书、大小和 SHA256。下载限长、只允许 HTTPS、限制 GitHub 跳转、原子暂存。
- 重启恢复后重新验签并核对实际 build 与 APK 摘要。Android 再核对 package／versionCode／versionName／minSdk、完整 signer 集合、当前安装证书和 native ABI。
- 只有重启后的实际安装版本匹配预期 build 才算成功。打开安装器、系统授权通过或写入安装流都不等于安装完成。自定义打包必须保留并回读 NSH 的 `capabilities.json`、`bundle.nshc` 与 `app.json`。

## 手机更新

手机端使用独立应用标识 `dev.hongguo.mobile`、`mobile-latest.json` 与手机宿主安装桥。

- 宿主位于 `apps/mobile/android`，通过 `update.info`／`update.allocate`／`update.permission`／`update.install` 暴露 Android `PackageInstaller`。安装前由宿主核对私有目录中的 APK、包名、versionCode、minSdk、ABI、当前签名证书、下载清单声明的证书与 SHA-256；会话结果通过非导出 Receiver 回传，只有重启后的实际版本匹配预期 build 才确认更新成功。
- Rust `crates/updater` 按 `Channel::Tv`／`Channel::Mobile` 共用同一验签、限长下载、流式 SHA-256、候选恢复与清理实现；手机清单固定在公开 GitHub Releases 的 `mobile-latest.json(.sig)`，不读取其他来源。手机原生模块以 `Channel::Mobile` 恢复和下载，`apps/mobile/updates.ts` 适配器向共享更新控制器提供检查、下载、取消、安装和权限入口。
- 手机设置与关于页在宿主提供更新适配器时显示“检查更新”、更新状态/操作和自动更新开关；宿主未提供适配器时不显示死入口。手机首次安装默认关闭自动更新，由用户显式开启后才自动下载；安装仍由 Android 系统确认。
- 手机更新清单与 TV 清单字段独立：`id`／`packageName` 为 `dev.hongguo.mobile`，资产为 `hongguo-mobile-<version>-android-arm64.apk`，minSdk 26、ABI 只有 `arm64-v8a`；`cargo xtask release mobile` 生成并签名，`release verify --mobile-dir` 回读校验。当前策略复用既有 release 证书与 manifest 签名密钥，但保持独立包名、APK、清单与信任条目；后续可独立轮换。
- 发布流水线将手机 APK、`mobile-latest.json`、`mobile-latest.json.sig`、`mobile-release.json` 和 `mobile-SHA256SUMS` 纳入发布资产、构建证明与回读校验；官网 `fetch:releases` 校验后生成独立 Android 手机下载卡片并标注尚未完成真机验收。
- 未验边界：已在 Android 35 arm64 手机 AVD 验证自定义宿主启动、系统栏/安全区、`update.info` 读取、检查更新失败时的真实错误态与关于页更新面板；尚未验证真实下载、系统安装授权、成功升级、失败恢复和重启回执，也未在真机验收。生产证书发布尚未实际跑通，本地 release 构建使用临时证书验证。

## 发行元数据

```sh
cargo xtask release check
cargo xtask release sync
cargo xtask release metadata --artifact <路径> --target <平台> --source-sha <SHA>
cargo xtask release record --input <candidate.json> --repository <owner/repo> --source-sha <SHA>
cargo xtask release verify-record --record <文件> --artifact-dir <目录> --repository <owner/repo> --source-sha <SHA>
```

发行记录至少包含产品版本、源码 SHA、NSH／Rust／xtask 工具版本、target／ABI／SDK、协议版本、构建 job、摘要和验收范围。清单签名、平台代码签名与供应链 provenance 分别验证，互不替代。Release 资产使用原始字节；日志、产物和映射公开前必须去敏。调试符号和 source map 按版本归档，不得包含凭据、私人路径或测试数据。

## 更新说明

发布工作流使用官方 `git-cliff-action`，从上一版本 tag 到本次源码 SHA 的 Conventional Commits 生成更新说明。`.cliff.toml` 按产品区域归类并跳过 `chore`、`docs`、`ci`、`test`、`refactor` 等内部提交。更新说明是面向用户的简体中文文案：条目只取自提交的 `Release-Note:` trailer，生成器不回退到提交标题，因此开发者写的英文标题不会进入说明；没有 trailer 的提交被跳过，没有条目的分组不输出。面向用户的 `feat`、`fix`、`perf` 提交必须写中文 trailer，例如：

```text
fix(history): preserve saved playback progress

Release-Note: 保存失败后不再覆盖已观看的进度
```

- `notes.md` 是唯一生成产物，不再维护平行的 JSON 或第二套渲染器。同一份 Markdown 同时写入签名更新清单和 GitHub Release 正文，桌面端使用 NSH 内置 `TextView` 展示。
- 发布前校验说明非空、包含用户可见分组与条目、每条都是中文且不超过 16 KiB；桌面签名清单与 TV 签名清单必须逐字包含同一份 Markdown。
- 发布后回读 GitHub Release 正文，必须与发布前生成的 `notes.md` 一致；回读的桌面与 TV 签名清单也必须绑定这份说明。

发布流水线按以下顺序执行：受保护 tag → 复用或执行完整质量与兼容门禁 → 各平台原生构建 → 安装与升级冒烟 → 平台签名（MVP macOS 为 ad hoc） → 验签与最终产物冒烟 → SBOM／来源证明 → 草稿发布与验收 → 受保护环境发布。桌面／TV 完整产物链接匹配的 Rust 核心；用户不需要 Node、Rust 编译器、NSH CLI 或本地开发服务。签名与发布只在受保护环境使用短期凭据／受控密钥，开发与 PR 不自动部署或发布。

macOS MVP 使用 NSH ad hoc 签名，不要求 Apple Developer 账号、Developer ID、公证或 stapling；`cargo xtask package --target desktop` 在 macOS 调用 `nsh package --target macos --sign -`，确保应用有签名并生成更新归档。首次启动由用户在系统设置中手动放行。ad hoc 包的安装、启动、应用内更新与 N-1 → N 仍须在 macOS 真机验收；Developer ID／公证只作为后续增强，不阻塞 MVP，也不得写成已通过。NSH 更新清单签名、平台代码签名与供应链 provenance 分别验证，互不替代。

## 安全门禁

`cargo xtask security` 运行根 `cargo deny --locked --config tooling/deny.toml check`。例外按精确版本写入 [`tooling/deny.toml`](../tooling/deny.toml)，不扩大全局 `allow`；当前 chrono unmaintained 例外到期前需随 NSH 上游迁移处理。该检查只覆盖根 `Cargo.lock`，不覆盖 `apps/*/.nsh/rust/Cargo.lock`、隔离站点的 JS 依赖或最终安装包；不能从根图无漏洞推断发行二进制已移除某依赖。隔离的 `apps/site` 依赖由其自己的锁文件维护。

目录 HTTP 使用固定 `reqwest`／`rustls`，关闭默认 feature，使用 rustls-no-provider 与 ring；独立进程需显式安装 CryptoProvider，网络 client 构造失败不能发布 ready。游客历史使用固定 `rusqlite`／`libsqlite3-sys`，关闭默认 feature，只启用 bundled，不要求系统 SQLite。版本决定和例外以 `Cargo.toml`、`Cargo.lock`、`tooling/tools.json` 与 `tooling/deny.toml` 为准，本页不复制完整依赖表。

供应链门禁已接入 CI 与发布工作流：Gitleaks 扫描提交范围及完整历史；发布用 `tooling/tools.json` 锁定的 Syft 生成 SPDX SBOM，用 `actions/attest-build-provenance` 为桌面归档、TV APK 与 status 归档生成构建证明，并上传 `sbom.spdx.json` 与 `THIRD_PARTY_NOTICES.md`。仓库根已跟踪 MIT `LICENSE`。仍未完成：发布工作流尚未在 GitHub Actions 实跑；完整第三方 NOTICE 仍需核对；NSH 生成宿主锁未接入同一策略；Android `verification-metadata.xml` 只提供校验和锁定，尚未汇入 SBOM 或统一扫描。剩余缺口在功能台账维护。

## 当前边界

`v0.1.0`（2026-11-20）是首个公开 Release，当前工作区版本以 `product-version.json` 为准。macOS 为 ad hoc 签名；2026-12-11 已在真机用正式 `0.1.9 → 0.1.10` 通过安装、应用内下载／校验、退出后换入、强杀回执与立即重启，仅“立即重启失败后回退到退出时安装”未人为制造故障验证。2026-12-14 工作区（基于 `97f2f1f`）在 Windows x64 用正式 `0.1.11` 安装器完成静默安装、启动、正常退出和卸载，应用数据保留；Windows 应用内更新和 N-1 → N 未验。Linux 真机安装、应用内更新和 N-1 → N 未验。TV 未知来源授权、系统拒绝、厂商安装器、进程重启升级和真实网络未验。Android 手机宿主构建、更新清单与发布链路已接入，但手机 AVD／真机安装、升级和系统授权未验。N-1 → N、数据保留和恢复必须使用相同生产签名及真实安装包，不能由后续版本存在推断升级通过。
