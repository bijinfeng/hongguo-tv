<p align="center">
  <img src="./packages/ui/assets/brand/app-icon.png" width="88" height="88" alt="红果短剧图标">
</p>

<h1 align="center">红果短剧</h1>

<p align="center">在电脑和电视上发现短剧，接着上次看到的地方继续看。</p>

<p align="center">
  <a href="https://github.com/bijinfeng/hongguo-tv/releases/latest"><strong>下载最新版本</strong></a>
  ·
  <a href="https://github.com/bijinfeng/hongguo-tv/issues">问题反馈</a>
  ·
  <a href="./docs/feature-ledger.md">功能状态</a>
</p>

<p align="center">
  <a href="https://github.com/bijinfeng/hongguo-tv/releases/latest"><img alt="最新版本" src="https://img.shields.io/github/v/release/bijinfeng/hongguo-tv?display_name=tag&sort=semver"></a>
  <a href="./LICENSE"><img alt="MIT License" src="https://img.shields.io/github/license/bijinfeng/hongguo-tv"></a>
  <img
    alt="支持平台"
    src="https://img.shields.io/badge/platform-macOS%20%7C%20Windows%20%7C%20Linux%20%7C%20Android%20TV-2f81f7"
  >
</p>

## 红果是什么

红果短剧是一款使用 NSH TSX + Rust 构建的桌面与 Android TV 客户端。它把找剧、追剧和继续观看放在同一个界面里：桌面端适合键鼠操作，电视端为遥控器和远距离观看设计。

- **发现好剧**：首页推荐、搜索、分类筛选、排行榜和上新日历。
- **连续观看**：详情、选集、切季、自动连播、播放控制与进度恢复。
- **留住进度**：观看记录、收藏、追更、预约和观看统计；登录后可同步账号记录。
- **为大屏而生**：Android TV 端围绕遥控器设计，找剧、选集和播放都不依赖鼠标。

功能范围和当前验收状态以[功能台账](./docs/feature-ledger.md)为准。

## 下载

前往 [GitHub Releases](https://github.com/bijinfeng/hongguo-tv/releases/latest) 下载最新版本。

| 平台         | 安装包      | 说明                                                                     |
| ------------ | ----------- | ------------------------------------------------------------------------ |
| macOS arm64  | `.tar.gz`   | ad hoc 签名，首次打开需在“系统设置 → 隐私与安全性”中放行                 |
| Windows x64  | `setup.exe` | 按当前用户安装，无需管理员权限；暂未签名，SmartScreen 可能提示未知发布者 |
| Linux x86_64 | `.tar.gz`   | 桌面归档                                                                 |
| Android TV   | `arm64` APK | 安装时需允许未知来源                                                     |

> [!NOTE]
> 应用支持自动更新：开启后会自动下载并安装新版本，需要重启时由你确认；Android TV 与手机仍需系统安装授权。macOS 与 Windows 的安装、升级和失败回退仍在按真实设备逐项验收；Linux 真机安装与更新同样待验证；Android 手机更新通道已接入，但手机 AVD／真机升级验收尚未完成。

macOS 首次打开如果被系统拦截，可在“系统设置 → 隐私与安全性”中点击“仍要打开”。Windows 出现 SmartScreen 时，可选择“更多信息 → 仍要运行”。Android TV 需要先在系统设置中允许当前安装器安装未知应用。

## 当前状态

桌面端和 Android TV 的核心浏览、播放与续播流程已经可用，但并非所有功能都已完成真机验收。当前版本、已知限制、未验边界和开放问题统一记录在[功能台账](./docs/feature-ledger.md)，不在这里重复。

## 常见问题

**有 Web 版吗？**

本仓库只提供桌面和 Android TV 客户端，不重复实现官方已有的 Web 端。`apps/harness` 是验收用的无头浏览器宿主，不是产品入口。

**支持手机吗？**

Android 手机端正在实现，尚无经过真机验收的正式下载版本。手机端已接入独立 APK／`mobile-latest.json` 更新通道和自定义 Android 宿主，官网会在发布清单校验通过后展示手机下载卡片并标注未验状态；日常仍使用 Web 开发和测试，原生能力按需在 AVD 验证，真机仅用于最终验收。进度见[移动端任务](./openspec/changes/add-mobile-app/tasks.md)。平板与 iOS 不在首期范围内。

**为什么安装包没有签名？**

macOS 使用 ad hoc 签名，Windows 安装包暂未接入代码签名，因此系统可能显示安全提示。校验和与发行元数据可在对应 Release 中查看。

## 开发

<details>
<summary>本地开发与构建</summary>

项目使用 Cargo／NSH 工作区，产品工程统一由 `cargo xtask` 驱动。`apps/*` 是薄入口，`packages/app` 负责共享业务与页面状态，`packages/ui` 负责控件、主题和动效，Rust 核心与持久状态位于 `crates/`。Node／pnpm 只保留在隔离的 `apps/site` 与 `services/status/web` 测试中。

先安装 Rust／rustup 和[官方 NSH CLI](https://nsh.dev/zh-CN/docs/getting-started/)。NSH 与 Rust 分别由 `.nsh-version`、`rust-toolchain.toml` 管理，固定版本的辅助工具见 `tooling/tools.json`。

```sh
cargo xtask setup
cargo xtask tools install
cargo xtask hooks install
cargo xtask doctor
```

```sh
cargo xtask ui preview                  # Web UI，连接真实 Rust API；切到 TV 启用遥控器，内置 mock 更新流程
cargo xtask ui test                     # 默认 Desktop、TV、Mobile 页面回归
cargo xtask ui test --target desktop-tv # Desktop + TV 联合回归（共享套件只执行一次）
cargo xtask ui test --suite Pages --suite SharedCore # suite 名对应生成的 .test.tsx 文件名；重复值去重并按注册顺序运行
cargo xtask ui capture --target tv      # 按需生成 Web 截图，供效果审阅
cargo xtask dev --target desktop        # 桌面宿主
cargo xtask dev --target tv             # Android TV 宿主
cargo xtask api                         # 宿主验收用的 loopback Rust API
cargo xtask check --target desktop
cargo xtask build --target desktop
cargo xtask verify --quick --target desktop
cargo xtask verify
cargo xtask security
```

安装细节、运行模式、定向验证和诊断见[开发运行手册](./docs/development.md)，完整工程约束见[ENGINEERING](./docs/ENGINEERING.md)。工具缺失必须失败；NSH 改动同时 check 和 build。

</details>

## 文档

- [产品范围](./docs/PRODUCT.md)
- [架构与状态所有权](./docs/ARCHITECTURE.md)
- [界面设计](./DESIGN.md)
- [UI 组件用法](./packages/ui/README.md)
- [开发运行手册](./docs/development.md)
- [工程、安全与验收](./docs/ENGINEERING.md)
- [功能台账](./docs/feature-ledger.md)
- [发行、更新与依赖](./docs/RELEASE.md)
- [Android TV 宿主](./apps/tv/android/README.md)
- [活跃 OpenSpec](./openspec/changes)
- [文档索引](./docs/README.md)

## 反馈与贡献

遇到问题请提交 [GitHub Issue](https://github.com/bijinfeng/hongguo-tv/issues)，并附上系统版本、应用版本、复现步骤和相关日志。代码、文档和测试改进都欢迎。

## 许可证

本项目使用 [MIT License](./LICENSE)。
