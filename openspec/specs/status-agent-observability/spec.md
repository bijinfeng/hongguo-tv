# status-agent-observability Specification

## Purpose

让授权 Agent 在不获得系统命令、数据库写入或上游秘密的条件下，通过标准 MCP 读取 status 的真实状态、逐轮检查与关联运行事件，并能区分异常、过期、无数据和查询失败。

## Requirements

### Requirement: Authenticated read-only MCP
The status service SHALL use the official Rust MCP SDK for a Streamable HTTP endpoint at /mcp. It SHALL disable this endpoint without MCP_TOKEN, validate a Bearer token on every request, restrict supplied Origin headers to MCP_ORIGINS, and expose only four read-only tools.

#### Scenario: Disabled or unauthorized
- **WHEN** MCP is unconfigured or a request lacks valid credentials
- **THEN** the endpoint is absent or rejects the request before dispatching any tool

#### Scenario: Authorized discovery
- **WHEN** an authorized MCP client initializes and lists tools
- **THEN** it discovers get_status, list_checks, get_check and query_logs without exposing management actions

### Requirement: Truthful status and check queries
The tools SHALL return freshness, vantage and runtime identity with status, and support bounded inspection of persisted checks by time, step, outcome and stable id. Missing records, invalid input and storage failures SHALL be distinguishable. Legacy checks SHALL remain readable after upgrade.

#### Scenario: Stale or empty status
- **WHEN** no completed check exists or its timestamp is stale
- **THEN** get_status reports no_data or unknown with freshness metadata rather than operational

#### Scenario: Filtered history
- **WHEN** a client filters failed media checks and follows pagination
- **THEN** each matching persisted check is returned once in stable order with its id and measured step results

### Requirement: Correlated safe events
The service SHALL persist bounded structured lifecycle and diagnostic events for 14 days with build_id, instance_id and request_id, and run_id for check events. query_logs SHALL filter by time, level and run_id. Credentials, upstream URLs, bodies and arbitrary error text SHALL never enter tool output or stored events.

#### Scenario: Failed check investigation
- **WHEN** a scheduled check finishes with a failed step
- **THEN** its persisted step event and check share a run_id and expose step, latency, HTTP status and stable error code

#### Scenario: Legacy free text
- **WHEN** an old snapshot contains arbitrary detail text or unknown fields
- **THEN** MCP returns only the documented safe projection without that text

### Requirement: Bounded compatible operation
Queries SHALL validate ranges and cursors, cap pages at 200 items and windows at 14 days, and bound response sizes. They SHALL NOT start upstream checks, execute commands or mutate operational state. Operator status APIs SHALL retain their own authentication independently of MCP; documented public health probes and deployment without MCP configuration SHALL remain compatible.

#### Scenario: Excessive or malformed query
- **WHEN** input exceeds a query limit or has an invalid cursor
- **THEN** the tool rejects it with an actionable error without an unbounded scan or output

#### Scenario: Independent operator and probe access
- **WHEN** an authorized operator requests status JSON or an unauthenticated monitor requests a documented health probe with MCP enabled
- **THEN** each retains its existing response and authentication semantics without requiring the MCP credential, and the official website exposes no status entry
