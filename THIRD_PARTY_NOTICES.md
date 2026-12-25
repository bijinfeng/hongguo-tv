# 第三方声明

本文件记录随本项目源码或二进制分发、但不是本项目自有代码的来源与许可要求。

## 迁移期行为参考（已退役，不再分发）

迁移期曾以 [`aston314/hongguo-tv`](https://github.com/aston314/hongguo-tv) 固定提交
`de9712bf358dcbdf8a188e26cba711e3e5354e8a` 的 Go 源码作为只读行为参考。该快照与
`legacy:*` 链路已于 2026-12-10 从本仓库移除，不再随本项目分发；当前及历史文档中的
`upstream/...` 路径默认指该外部提交下的文件，另行标注提交的向量按标注。需要复核时按对应提交读取，不重新引入 Go 构建。

## Mobile-v5 播放取源

`crates/provider-hongguo/src/playback/sign_v5.rs`、`crates/provider-hongguo/src/playback/provider/mobile_v5.rs` 与
`crates/provider-hongguo/src/playback/sign_v5/tables.rs` 实现了红果移动端 v5 播放取源协议。

- 协议形状、互操作常量（magic、key、SBox、hash 表、F13 seed 与初值）以及固定测试向量，
  来自 [`aston314/hongguo-tv@de9712bf`](https://github.com/aston314/hongguo-tv/tree/de9712bf358dcbdf8a188e26cba711e3e5354e8a) 的
  `core/cmd/hongguotv/playback_v5_{sign,carrier,constants}.go` 与 `testdata/signing-v5-*.json`；
  该上游文件标注 `SPDX-License-Identifier: GPL-3.0-only`，其自身又源自
  [`N3urda/hongguoTV`](https://github.com/N3urda/hongguoTV) commit `18c37c2`。
- 2026-12-18 的 MyDouyin 兼容 V5 设备信封与签名布局参考
  [`aston314/hongguo-tv`](https://github.com/aston314/hongguo-tv) 的 PR #124（`cb9ed0ef`）与
  PR #125（`be0e38a5`）；该 profile 的 V5 字段基于
  [`margbug01/MyDouyin`](https://github.com/margbug01/MyDouyin) 提交
  `fe6d00e4c8d74cb9c3afd9e1d2a5671d719e8d56`（Apache-2.0），许可证副本见
  [`licenses/Apache-2.0-MyDouyin.txt`](./licenses/Apache-2.0-MyDouyin.txt)。
- 本项目的 Rust 代码是在阅读上述实现后编写，**不是** clean-room 复现，因此
  **不能**仅凭仓库根目录的 LICENSE 推定该部分为宽松许可。
- 公开发行前，上述 GPL-3.0-only 部分的许可归属与再分发义务必须由项目所有者或法务确认；
  Apache-2.0 部分不得移出其许可证和版权声明。在此之前，把本项目整体按宽松许可对外声明
  是不安全的。

测试向量 `crates/provider-hongguo/src/playback/sign_v5/vectors-*.json` 由参考实现以合成身份、合成
process nonce 与合成 nonce 生成，不含真实注册身份、账号凭据、媒体地址或内容密钥。
其中 `vectors-wire.json` 取自上游 `bc2e41c`（2026-11-23）修复后的
`testdata/signing-v5-wire.json`，用于把 `manifest_version_code` 与字段 21 的 `738`
固定在回归测试里；该 fixture 在更早版本中来自
[`jackotom/hongguo-drama`](https://github.com/jackotom/hongguo-drama)
`b20413b2d46a3d0e5d51e22694cb121477ce1d5d` 的已验证 SDK 封装。

## App 匿名搜索协议参考

`crates/provider-hongguo/src/playback/public_search.rs` 与 `public_sign.rs::sign_search` 实现固定端点的
匿名 App 短剧搜索。协议形状与互操作字段的只读参考如下：

- [`beilunyang/openhongguo@cac5dbc`](https://github.com/beilunyang/openhongguo/tree/cac5dbc0e1150c0f93e309d8de68bb483f50f499)
  （Apache-2.0）的 `sdk/catalog.go`、`internal/protocol/app.go` 与相关测试：`tab_type=11`、
  `count=20`、`offset`／`search_id`／`passback`、`search_tabs` 响应与跨页去重。
- [`jackotom/hongguo-drama@46e0cd7`](https://github.com/jackotom/hongguo-drama/tree/46e0cd766ed25cfb96c34b11905394cf311c6111)
  （GPL-3.0）的 `src/native/app-source.js` 与 `src/native/hongguo-app-search.js`：固定 UA／版本
  参数、v5 签名头集合和续页游标行为。

搜索路径新增的 Rust 代码由本项目编写，未逐行复制上述源码、注释或测试数据；但签名复用了上一节
已列明 GPL-3.0 归属的 Mobile-v5 实现，因此整条搜索路径不能视为 clean-room，也不能仅凭仓库
根目录的 LICENSE 推定宽松许可。发行前仍需按上一节的要求确认许可归属与再分发义务。

## 图标

界面图标来自 Lucide 1.43.0，经官方 `nsh-icon` 0.2.6 与 `nsh-icon-lucide` 0.2.6
（绘制包 Apache-2.0、图标集 ISC AND MIT，<https://github.com/native-shell/nsh-icon>）绘制；
图标集内容按 ISC 许可，许可证见 [`packages/ui/assets/lucide/LICENSE`](./packages/ui/assets/lucide/LICENSE)。
三个入口使用 crates.io 发布包与 checksum，不维护本地 fork。设计稿原型中的第三方资源许可证见对应目录内 LICENSE。

## NSH UI

三个入口锁定官方 `native-shell/nsh-ui`（原名 `nsh-longbridge`）的 Apache-2.0 源码提交
`eecc489a88380abb39e5d07a77f4a8a261301714`（crate `nsh-ui` 0.2.0）。来源为
[官方仓库](https://github.com/native-shell/nsh-ui/tree/eecc489a88380abb39e5d07a77f4a8a261301714)，
通过各端 `nsh.json`、`nsh.lock` 及 native Cargo/根 lock 管理，不修改上游源码。
分发时保留上游 Apache-2.0 LICENSE；实际发布证据另按发行门禁记录。

## TV 诊断上报（Sentry SDK）

`apps/tv/android/app/build.gradle` 引入 `io.sentry:sentry-android-core:8.65.1`（MIT，Sentry，
<https://github.com/getsentry/sentry-java>）。使用 core 而不是伞包 `sentry-android`：NDK、
ANR、Session Replay、Tracing 与 Session 在初始化时都已关闭，伞包只会额外带入未使用的原生
崩溃库和 Kotlin stdlib。该 SDK 的运行时依赖是 androidx 库，因此
`apps/tv/android/gradle.properties` 的 `android.useAndroidX` 为 `true`；NSH 的
`nsh-classes.jar` 不含任何 `androidx/` 引用，开启它只影响依赖解析。

`gradle/verification-metadata.xml` 记录本次新增组件的 SHA-256。manifest 声明
`io.sentry.auto-init=false`，SDK 只在用户打开诊断开关时初始化。

不使用 ANR、Session Replay、Tracing、Profiling 或 NDK 崩溃能力（初始化时显式关闭）。
分发时随包保留 MIT 许可证文本。

## Status MCP

`services/status` 使用官方 [`modelcontextprotocol/rust-sdk`](https://github.com/modelcontextprotocol/rust-sdk)
的 `rmcp` 与 `rmcp-macros` 3.13.0（crate 声明 Apache-2.0），以及其 Cargo.lock 固定的运行依赖。
SDK 根 LICENSE 包含许可迁移说明：新代码按 Apache-2.0，未授权重许可的历史贡献仍按 MIT。
完整原文保存在 [`services/status/licenses/rmcp-LICENSE`](./services/status/licenses/rmcp-LICENSE)，随 status 发行归档提供；仅使用协议/宏/Streamable HTTP，不分发其文档或示例。
