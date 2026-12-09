# 当前源码全量门禁（2026-12-09）

当前源码 `be61550d20cd7566ab9b5bdd1554c6da86eff5ef`，干净工作树，macOS arm64 16 GiB。本记录只证明工程门禁；真实宿主、真实账号与官方裸组件行为分别判断。

## 结果

命令：

```sh
CARGO_BUILD_JOBS=2 NEXTEST_TEST_THREADS=2 NODE_OPTIONS=--max-old-space-size=1536 pnpm verify
```

退出码 0。格式、Oxlint、包边界、契约／设计生成、三端 check／build 均通过。

| 范围                 | 结果                                      |
| -------------------- | ----------------------------------------- |
| 工具测试             | 259/259                                   |
| Rust nextest         | 434 通过，1 项既有跳过                    |
| 业务 harness         | 5/5                                       |
| 业务 Desktop         | 246 项：118 通过，0 失败，128 跳过        |
| 业务 TV              | 195 项：103 通过，0 失败，92 跳过         |
| `pnpm release check` | `{"ok":true,"version":"0.1.8","build":9}` |

日志：`artifacts/alert-focus-2026-12-09/verify.log`。定向确认弹窗焦点复跑 5/5，桌面全量原生套件 246 项 0 失败，日志在同目录 `run-*.log`、`desktop-full.log`。

## 与 2026-12-04 旧结论的差异

2026-12-04 的旧源码在三端业务各失败 1 项，均为官方 `AlertDialog` 默认取消焦点。2026-12-07 的 `onOpen` 焦点回落后，当前业务确认流程通过；这不是上游默认行为修复。2026-12-09 复跑官方裸组件 probe，仍全部失败：`Focus.test.tsx` 0/2、`DisabledSelect.test.tsx` 0/1、`TableFocus.test.tsx --target web` 0/1。日志在 `artifacts/macos-live-2026-12-09/official-{focus,disabled-select,table-focus}.log`；Web probe 使用 NDK clang 的 wasm 目标编译。业务通过不能外推为官方 probe 通过。

## 限制

- 只覆盖本机工作树的工程门禁，不含签名、安装、升级、真实 macOS／TV 宿主流程或真实账号写操作。
- `pnpm verify` 不运行 `pnpm ui:test` 的 Web 共享套件和官方裸组件 probe；Web 53/53 的最近完整结果对应较早源码，需在受影响页面变更后按需重跑。
- 本轮没有修改产品源码；只更正了旧门禁结论并保留官方缺陷边界。
