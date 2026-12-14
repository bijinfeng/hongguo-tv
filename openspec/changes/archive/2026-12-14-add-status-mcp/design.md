# Design

## Context

status 为单进程 axum/Tokio 服务，SQLite runs 表保存 14 天快照，journald 接收 tracing。公开历史为聚合桶，无法查询单轮；没有可供 agent 检索的运行事件。动机见 proposal.md。

## Goals / Non-Goals

只读查询必须复用现有数据并保守报告过期/无数据。服务中不引入 agent 调度、系统日志读取、SQL/命令执行、管理写操作或 MCP Logging 通知。

## Decisions

- 固定官方 rmcp 3.13.0，关闭默认 features，只选 server、macros 和 transport-streamable-http-server。Tower service 挂在精确 /mcp 路径；无状态请求/JSON 返回适合有界读取，无需独立进程。
- MCP_TOKEN 未配置则路由不挂载；配置时至少 32 个 ASCII 可见字符。对每次请求校验独立 Bearer token（ring 恒定时间校验），有 Origin 时仅允许配置的 MCP_ORIGINS。公开 CORS 和私有 MCP 路由分开。
- get_status 返回新鲜快照和服务版本/实例/数据库健康；list_checks 支持时间、step、outcome 和游标；get_check 按持久 id 读取。query_logs 查询 SQLite events 的允许字段，时间范围最多 14 天、limit 默认 50 上限 200，分页稳定；无任意 SQL 或文件路径。
- 现有 runs.id 是持久 run_id；新检查在开始时写入带 running 状态的记录，成功时在同一事务更新快照与步骤事件。历史旧行保留 ID 和 JSON，进行允许字段投影，不信任自由文本。失败启动/存储和生命周期产生结构化事件；所有持久事件带 build_id、instance_id、request_id，检查事件另有 run_id。仅存受控消息、步骤、数值、稳定枚举及错误码，不存原始错误/上游 detail。
- SQLite 使用现有连接；阻塞 MCP 查询通过 spawn_blocking 执行，存储语句参数化。事件按 14 天和条数清理，每次查询另有限时限量，响应体亦有限制。journald 仍为启动前错误/存储不可用的运维依据。

## Risks / Trade-offs

- 同进程故障导致 MCP 一并不可达 → 独立外部 uptime 不变。
- SQLite 写入失败使日志无法落盘 → tracing 输出固定错误码，不能伪装空结果。
- 私有 token 是运维配置而非交互 OAuth → 文档仅支持可发送 Bearer header 的客户端；公网必须由 VPS 提供 HTTPS。
- 旧记录无事件 → 保留检查查询，不伪造历史日志。

## Migration Plan

事务化 CREATE TABLE/INDEX IF NOT EXISTS，为 runs 追加必要的可空元数据字段并保留旧行。默认不开 MCP，升级无凭证不会扩大访问面。配置 token/origins 后重启并验证正式 HTTP MCP 流程。旧二进制可忽略新增表/列回滚；备份/真实 VPS 验收另行记录。
