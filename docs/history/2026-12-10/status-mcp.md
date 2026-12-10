# Status MCP 本地验收 — 2026-12-10

本记录仅对应本轮源码、Linux 本地宿主和当时真实网络，不是当前实施指令，也不代表 VPS 或正式发行通过。当前状态见[功能台账](../../feature-ledger.md#status-agent-mcp)，接口/部署契约见[服务说明](../../../services/status/README.md#agent--mcp)。

## 源码与宿主

- 当前主项目工作区直接实现，无临时实现分支；基线 HEAD `e4d94fa51b24e76e6ac02f8d68faa62243747708` 加本轮未提交改动。Cargo.lock/产品版本/服务源码的组合指纹为 `354bdc0d959fd795b3214cb12f1b3c8e316c6511589be41657708cd0903ad90a`，逐文件 SHA256 见忽略的 `artifacts/status-mcp-2026-12-10/source-manifest.json`。验收运行的是 Cargo 构建的正式 `hongguo-status` 入口，不是 fixture 服务。
- Linux x86_64，产品身份 `0.1.9+10`；该次源码尚未提交。Rust 与 pnpm 依仓库固定工具链，官方 SDK 固定 rmcp/rmcp-macros 3.13.0。
- 开始时 available 约 7.5 GiB，构建并发 `CARGO_BUILD_JOBS=2`。另有独立工作在默认 target 验证，未中断它；本轮使用独立缓存。发现 `/tmp` 是 tmpfs 后，将约 4.3 GiB 构建缓存移至忽略的 `.local/status-mcp/target`，原临时路径用符号链接保持，available 恢复约 5.9 GiB 后完成增量验证。无模拟器、adb 或 Gradle 操作。

## 工程验证

以下命令均通过，完整输出已复制到忽略的 `artifacts/status-mcp-2026-12-10/`。Cargo 命令/子进程使用本轮独立 CARGO_TARGET_DIR 和并发限制。

| 命令                                                                   | 实际结果                                                                                            | 输出                               |
| ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | ---------------------------------- |
| `pnpm check:status`                                                    | 通过                                                                                                | `check.log`                        |
| `pnpm test:status --locked`                                            | 10/10，无失败/跳过；包含真实 HTTP 官方 MCP 客户端的当前协议与 2025-11-25 两种连接                   | `test.log`                         |
| `cargo clippy -p hongguo-status --all-targets --locked -- -D warnings` | 通过，服务零警告                                                                                    | `clippy.log`                       |
| `cargo build -p hongguo-status --locked`                               | Linux 本机 debug 二进制构建通过                                                                     | `build.log`                        |
| `pnpm security`                                                        | advisories/bans/licenses/sources 全部 ok；pnpm audit 无已知漏洞，保留既有重复依赖/未使用 patch 警告 | `security.log`                     |
| `pnpm codegen`、`pnpm codegen --check`                                 | 通过，无已提交 OpenAPI/TS 契约漂移；MCP Schema 由 rmcp 宏生成                                       | `codegen.log`、`codegen-check.log` |
| `pnpm --filter @hongguo/site test`                                     | 14/14                                                                                               | `site-test.log`                    |
| `node --test tooling/test/release-tag.test.mjs`                        | 2/2                                                                                                 | `release-test.log`                 |
| 定向 Oxfmt、`rustfmt --check`、`git diff --check`                      | 通过                                                                                                | `format.log`；其余无输出成功       |
| `openspec validate add-status-mcp --strict`                            | 通过                                                                                                | CLI 成功                           |
| `sh -n services/status/deploy/install.sh`、发布 workflow YAML 解析     | 通过；安装脚本仅在首次创建配置文件，升级不覆盖已有配置                                              | CLI 成功                           |

回归覆盖：旧 runs 表幂等迁移与历史 ID 保留、无旧日志补造、步骤/结果筛选、稳定分页、无数据与过期、秘密 detail/未知字段投影、无记录/存储故障、时间/页数/游标限制、事件关联与 14 天/容量清理、检查/事件事务回滚、SQL 超预算中断与 guard 清理、默认关闭、Bearer/Origin/Host 拒绝、合法 Origin、16 KiB 输入限制、公开 API/CORS 独立，以及四个工具的只读声明和输出 Schema。

## 真实使用流程

从正式二进制启动服务，DATA_DIR 指向独立验收数据目录，token 在运行中随机生成且未输出或保存到文档。通过 HTTP MCP 初始化/发现四个工具，等待本次进程启动后新完成的检查，再依次查询 get_status、list_checks、get_check 与 query_logs；未将重启时读入的旧快照算为新检查。

- 数据来源：生产 core 客户端连接真实内容站、目录、详情、播放取源、媒体 Range 与 GitHub 分发；无合成数据或代理 fixture。
- 本次新轮次 `run_id=2`，六个步骤均为 `ok`，整体 `operational`；get_check 与 get_status 的检查 ID 一致。
- query_logs 返回同一 run_id 的 8 条事件：开始、6 个步骤、完成；包含版本、实例、请求关联信息。步骤结果无上游 URL、原始错误或正文。
- `/readyz=200`，未提供 MCP 凭证的请求为 401；查询后正常 SIGTERM 结束，保留验收数据库用于检查。
- 去敏结果见 `artifacts/status-mcp-2026-12-10/evidence.json`；服务输出 `service.log`，运行摘要 `live.log`，源码和实际二进制身份 `source-manifest.json`。

## 提交前独立基线复验

MCP 从尚未合并的 NSH 升级分支分离，独立基于 master `bdc9b78cf83ed0c72d2e0ddb57309beec5b46df7`；未带入 NSH 版本、根 Cargo.toml、核心实现或许可例外变更。锁文件冲突按 master 的依赖图重新解析，最终源码组合指纹 `89e2f37302dceef0cd73a4398b691738641f8a3aff84870cba5a5f097d81945d`。

该基线重新执行 status check、10/10 回归、Clippy（-D warnings）、本机 build 与 pnpm security，均通过。正式二进制连接真实上游，等待该进程的新轮次 `run_id=1`，六步全部 ok，四个 MCP 工具查询与 8 条关联事件一致，readyz=200、未鉴权=401。独立证据/日志/逐文件与二进制 SHA256 保存在 `artifacts/status-mcp-2026-12-10/master/`；首次实现基线的证据保留原目录。

## 限制

未执行全量 `pnpm verify`、musl 交叉构建/发行归档、VPS 安装升级、systemd/journald 或反向代理/公网 HTTPS 连接，也未验长期定时巡检和外部告警。`get_status` 的数据库健康只验证可读性，不证明写入/备份可恢复。MCP 与服务共享故障域；仍需独立外部 uptime。媒体 Range 成功不证明完整解码、实际客户端播放或其他地区的网络可达性。
