# Proposal

## Why

Agent 目前只能读取公开快照或依靠 SSH 查看粗粒度日志，难以按失败步骤、时间和检查轮次定位异常。给现有 status 增加有界、鉴权的只读 MCP，使人工排查和自动巡检共用真实证据。

## What Changes

- 集成官方 rmcp 的 Streamable HTTP `/mcp`，默认关闭，独立凭证鉴权。
- 提供 get_status、list_checks、get_check、query_logs 四个只读工具。
- 为检查轮次和结构化事件增加关联 ID、版本和实例信息；SQLite 保留事件，journald 继续接收运行日志。
- 增加分页、时间/步骤/结果筛选、载荷上限、脱敏与兼容迁移验证；补充部署和 agent 使用说明。

## Capabilities

### New Capabilities

- `status-agent-observability`: Agent 通过鉴权 MCP 查询新鲜状态、逐轮检查和关联日志。

### Modified Capabilities

无。公开站点 API 与客户端诊断契约保持兼容。

## Impact

影响 services/status、Cargo.lock、部署配置、第三方声明及功能台账。继续使用一个 Rust 二进制和 SQLite；不新增客户端 UI、系统 journal 权限、写操作或后台监控调度。
