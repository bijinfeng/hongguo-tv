# 红果 · NSH

NSH TSX + Rust 的桌面和 Android TV 客户端，采用 pnpm／Cargo 工作区。两端共享业务与基础组件，按键鼠和遥控器适配界面，默认使用包内 Rust。MVP 的验收宿主是 macOS 真机与 Android TV AVD 模拟器（API／ABI 记录，ABI 不作为门槛），Windows／Linux 与物理电视按平台限制记录（见 [ENGINEERING §9](./docs/ENGINEERING.md#验收宿主矩阵)）。官方产品已有 Web 端，本仓库不重复实现：`apps/harness` 只是无头浏览器验收宿主，不是产品入口。

完整 MVP 尚未完成。当前实现、真实验收、开放失败和平台限制统一见[功能台账](./docs/feature-ledger.md)，下一批见[实施路线](./docs/implementation-roadmap.md)。

## 开始开发

先安装 Rust／rustup、Node／pnpm 和[官方 NSH CLI](https://nsh.dev/zh-CN/docs/getting-started/)。Node 接受 `package.json#engines` 的 `>=24.2 <27`（`import.meta.main` 与 `node:sqlite` 的门槛），`.node-version` 只钉 CI 安装的参考版本；pnpm、NSH 与 Rust 分别由 `package.json#packageManager`、`.nsh-version`、`rust-toolchain.toml` 管理。

```sh
pnpm install --frozen-lockfile --ignore-scripts
pnpm setup:workspace
pnpm setup:tools
pnpm hooks:install
pnpm doctor:workspace
```

```sh
pnpm ui:preview      # Web UI，真实 Rust API
pnpm ui:test         # 两端业务组合与页面自动回归
pnpm dev --target desktop  # 原生宿主，包内 Rust
pnpm dev --target tv       # 原生宿主，需要 Android TV 设备环境
pnpm dev:api          # 宿主验收用的 loopback Rust API
pnpm check --target desktop
pnpm build --target desktop
pnpm verify:quick --target desktop  # 本地预热；不跑三端 build/test
pnpm verify           # 完整工程门禁；不等于真实功能验收
pnpm security         # 安全门禁单列
```

安装细节、运行模式、定向验证和诊断见[开发运行手册](./docs/development.md)；完整工程约束见[ENGINEERING.md](./docs/ENGINEERING.md)。工具缺失必须失败；NSH 改动同时 check 和 build。

## 找到需要的文档

从[文档索引](./docs/README.md)按任务进入，不必每次通读历史。

| 要做的事               | 入口                                                                                          |
| ---------------------- | --------------------------------------------------------------------------------------------- |
| 确认产品范围           | [PRODUCT](./docs/PRODUCT.md)                                                                  |
| 理解依赖和状态所有权   | [ARCHITECTURE](./docs/ARCHITECTURE.md)                                                        |
| 修改界面或基础组件     | [DESIGN](./DESIGN.md)、[UI 包用法](./packages/ui/README.md)                                   |
| 查工程、安全与验收标准 | [ENGINEERING](./docs/ENGINEERING.md)                                                          |
| 判断做到了哪一步       | [功能台账](./docs/feature-ledger.md)                                                          |
| 开始下一批             | [实施路线](./docs/implementation-roadmap.md)、对应活跃 OpenSpec                               |
| TV 开发与设备验收      | [Android 宿主](./apps/tv/android/README.md)、[TV 定向验证](./docs/development.md#tv-定向验证) |
| 构建、更新和发行       | [GitHub 分发](./docs/github-delivery-and-updates.md)、[客户端更新](./docs/client-updates.md)  |
| 追溯旧结论和失败       | [历史索引](./docs/history/README.md)                                                          |

Go 迁移链与 `upstream/` 快照已退役；固定行为参考按 [PRODUCT 证据](./docs/PRODUCT.md#evidence-on-hand) 中的外部提交追溯。缓存、运行配置、产物和凭据不入库。安全、安装、签名与升级的剩余项以当前验收为准，不把预览包当作正式交付。
