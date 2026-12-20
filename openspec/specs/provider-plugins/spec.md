# provider-plugins Specification

## Purpose
Define a versioned, permissioned and signed external Provider contract that keeps third-party platform code outside the core UI, database, player and credential boundary.

## Requirements

### Requirement: Versioned signed manifest

Every external plugin SHALL declare a protocol version, stable Provider ID, plugin version, publisher and signing identity, capabilities, routes, allowed domains, permissions and host compatibility. The host SHALL verify the manifest signature and reject unsigned, tampered or incompatible plugins before listing, enabling or invoking them. Unsigned development plugins MAY run only in an explicit debug mode.

#### Scenario: Tampered manifest
- **WHEN** a plugin manifest changes after signing
- **THEN** the host rejects it and does not invoke any route

#### Scenario: Unknown protocol version
- **WHEN** a plugin requires a protocol version the host does not implement
- **THEN** it is reported as incompatible rather than partially enabled

### Requirement: Declarative HTTP providers

A declarative plugin SHALL express bounded requests and field mappings without executable code. The host SHALL execute only allowlisted methods and domains and SHALL enforce validation, deadlines, response limits and media checks. A template MUST NOT access files, environment variables, the database or host credentials, and MUST NOT set arbitrary cookies or unrestricted headers.

#### Scenario: Template requests a private host
- **WHEN** a declarative route targets an undeclared or private address
- **THEN** the host rejects it before network access

#### Scenario: Valid JSON mapping
- **WHEN** an allowlisted JSON endpoint returns the declared fields within limits
- **THEN** the host normalizes the result and verifies its Provider and native identity

### Requirement: Remote provider services

A remote provider plugin SHALL communicate over HTTPS using versioned protocol operations and return normalized content, cursors, media candidates and structured errors. The host SHALL send only the operation, selected identity, query or cursor and necessary plugin configuration, and MUST NOT send host credentials, account sessions or local history. Remote service credentials MAY belong to that service and SHALL NOT be exposed to the host or other plugins.

#### Scenario: Remote identity mismatch
- **WHEN** a remote service returns a different Provider or native identity
- **THEN** the host rejects the response and does not merge it into the request

#### Scenario: Remote service unavailable
- **WHEN** an enabled remote provider cannot be reached within its budget
- **THEN** its group fails independently while other Providers remain usable

当前实现边界：远程服务和声明式 HTTP 都可实现目录操作及 `playback_resolve`。声明播放能力的插件必须至少有一条实现该操作的可用线路，否则安装被拒绝；声明式播放映射要求 manifest schema v2，宿主仍读取 v1 目录 manifest。播放响应最多包含 16 个候选，地址、可选质量和普通 codec 经严格校验后交给宿主；结果必须绑定请求中的 Provider、剧集和视频身份。媒体候选不携带自定义 header、cookie、本地路径或任意代理；声明式模板本身的请求 header 仍受宿主允许集合限制。宿主可投递 MP4 与有限 VOD HLS，HLS 子资源只经根句柄派生的受限路径访问；直播、SAMPLE-AES/DRM 和未知 URI 标签仍明确失败。

### Requirement: No ambient host authority

Plugins SHALL NOT access UI, the SQLite library, filesystem, media player, host credentials or arbitrary network destinations. They MAY return only bounded normalized content, cursors, media candidates and classified errors. Declared permissions SHALL be shown to the user before enablement. Plugins MUST NOT bypass login, payment, region, DRM or platform access restrictions.

#### Scenario: Plugin asks for filesystem access
- **WHEN** a manifest requests a filesystem or player-control permission
- **THEN** the host refuses installation because no such plugin permission exists

#### Scenario: Plugin returns host secrets
- **WHEN** a plugin response contains a cookie, authorization header or local path
- **THEN** the host removes or rejects it before the data reaches the client or storage

### Requirement: Safe install, update and removal

The host SHALL validate a plugin before installation, require explicit user consent to enable it, and require renewed consent when an update adds capabilities, domains or permissions. Updates SHALL be atomic with rollback on failure. Disabling or removing a plugin SHALL cancel new and pending plugin work, exclude it from browsing, and retain existing history as unavailable rather than deleting or reassigning it.

#### Scenario: Update adds a domain
- **WHEN** an installed plugin update adds a new network domain
- **THEN** the update remains disabled until the user approves the expanded permission

#### Scenario: Remove a plugin
- **WHEN** a user removes a plugin with saved history
- **THEN** the plugin no longer runs and its provider-labelled history remains intact but unavailable

### Requirement: Local code is sandboxed or absent

A local code plugin MAY run only in a sandbox with explicit capability imports and bounded CPU, memory and time; it MUST NOT receive ambient filesystem, network, database, UI, player or credential access. Native shared libraries SHALL NOT be loaded as third-party plugins. Built-in Providers MAY compile with the host under the host's normal release boundary.

#### Scenario: Native library package
- **WHEN** a user adds a `.so`, `.dll` or `.dylib` package as a third-party plugin
- **THEN** the host rejects it as an unsupported plugin kind

#### Scenario: Sandboxed code without network permission
- **WHEN** a local sandboxed plugin attempts an undeclared network request
- **THEN** the request is denied and the plugin receives a bounded error

### Requirement: Conformance and normalized failures

All plugin kinds SHALL pass the same conformance checks for capability truth, identity, pagination, errors and media safety. The host SHALL reject malformed, oversized or identity-inconsistent responses as `plugin_error` or `invalid_response`, and MUST NOT present partial data as a complete successful page.

#### Scenario: Non-advancing plugin cursor
- **WHEN** a plugin reports more results while returning its previous cursor unchanged
- **THEN** the host stops continuation with a stable cursor failure

#### Scenario: Additive response field
- **WHEN** a compatible plugin adds an unknown optional field to a response
- **THEN** the host ignores the additive field and preserves required behavior
