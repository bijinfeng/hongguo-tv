# catalog-query Specification

## Purpose
提供不依赖页面布局、账号凭据或旧 Go 运行时的目录查询能力，使桌面与 TV（以及验收宿主）能通过稳定的数据契约读取匿名搜索结果和剧集详情，并以可重复的离线样本验证兼容性与错误边界。

## Requirements

### Requirement: Anonymous paginated search

The host compatibility layer SHALL resolve unqualified legacy hongguo search to the anonymous App route. Provider-qualified requests SHALL use the selected Provider's search capability, and responses SHALL carry items, has_more, Provider identity and continuation. Unsupported routes, mismatched cursors or malformed pagination MUST fail explicitly.

#### Scenario: Normalized App page
- **WHEN** an App page contains duplicate series, 19-digit numeric IDs, `video_data` arrays and objects, highlighted titles, `1003` creator albums and other content families
- **THEN** results contain only unique valid `1004` drama rows with exact native IDs and `provider_id=hongguo`
- **AND** the response carries the reported `next_offset`, an opaque cursor when more results exist, and `source=app`

#### Scenario: Normalized website page
- **WHEN** a page contains duplicate series, numeric 19-digit IDs, actor rows and invalid IDs
- **THEN** results contain only unique valid drama rows with exact native IDs and `provider_id=hongguo`, and next_offset equals the consumed page number

#### Scenario: App continuation
- **WHEN** a ready App result with more pages is continued
- **THEN** the request sends `source=app` and the same opaque cursor unchanged, rather than a caller-supplied page offset
- **AND** a cursor from another term, a cursor combined with a nonzero offset, or a non-advancing page is rejected as invalid

#### Scenario: Empty or final page
- **WHEN** rows are empty, the App reports no further page, or a website page reaches totalPages
- **THEN** items is an array, has_more is false and no continuation cursor is emitted

#### Scenario: Website diagnostics
- **WHEN** a caller explicitly requests `source=web`
- **THEN** the page keeps website offset semantics for diagnostics and is never used as an automatic product fallback

#### Scenario: Invalid query or pagination
- **WHEN** the term is empty/overlong, offset is malformed/out of range, Provider or legacy source is unsupported, or page metadata mismatches
- **THEN** input errors return a stable validation code without a request, while invalid upstream metadata returns a stable upstream-data error

### Requirement: Detail and episode identity

The system SHALL accept provider-qualified series IDs, resolve legacy unqualified IDs to hongguo in the host compatibility layer, parse website router data without evaluating JavaScript, and verify returned series and Provider identity. It SHALL produce ordered episodes with exact string video IDs and accessible/locked semantics matching the fixed reference.

#### Scenario: Restricted episodes
- **WHEN** detail contains five video IDs and accessible_episode_cnt=3
- **THEN** episodes have one-based indexes and only the last two are locked

#### Scenario: Missing access count and malformed detail
- **WHEN** access count is absent/zero or larger than the video list
- **THEN** all listed episodes are accessible, matching reference behavior
- **AND** a missing/mismatched seriesDetail, mismatched Provider identity or truncated router JSON fails rather than returning an empty success

#### Scenario: Unsupported content family
- **WHEN** detail requests a creator-album content type
- **THEN** the request fails explicitly instead of being treated as an ordinary drama

### Requirement: Bounded isolated transport

Directory requests SHALL use each route's fixed production origin without credentials, redirects or caller-selected origins. Hongguo search and detail bodies SHALL remain bounded to 4 MiB and 12 MiB; each attempt SHALL time out within five seconds and the operation within twelve. App transport MUST NOT replay failures except an empty successful body; website diagnostics MAY retry once. Cancellation SHALL stop owned work and retries.

#### Scenario: App identity and signature boundary
- **WHEN** an App search is sent
- **THEN** it uses only a registered anonymous device identity and fixed App parameters, with no account Cookie, Authorization header or persistent identity
- **AND** every attempt carries the complete required signature headers and the fixed endpoint

#### Scenario: Verification challenge and malformed response
- **WHEN** the App returns 401/403 or the website returns a verification-required 403, redirect, malformed JSON or oversized body
- **THEN** the system returns a stable sanitized error and does not expose the response body, credentials or requested URL

#### Scenario: Transient failure, empty body or cancellation
- **WHEN** an App transport, read or 5xx failure occurs
- **THEN** no automatic replay occurs; only an empty successful App body may be retried, within the operation deadline
- **AND** dropping a pending operation prevents retries and releases the pending response

#### Scenario: Transient failure or cancellation
- **WHEN** a website diagnostic transient attempt fails
- **THEN** at most one retry uses the same encoded query and page
- **AND** dropping a pending website operation prevents retries and releases the pending response

### Requirement: HTTP and generated contract compatibility

The existing search/detail routes SHALL call the same reusable Rust provider catalog service available to future native adapters. Their success/error envelopes and schema SHALL be generated from Rust and SHALL carry Provider identity while retaining legacy fields during migration. Host/Origin, request-body and method restrictions SHALL remain intact, and capabilities without a usable Provider route SHALL remain unavailable.

#### Scenario: Directory route behavior
- **WHEN** a caller requests search or detail through an allowed authority/origin
- **THEN** it receives generated provider-qualified directory DTOs or a stable error envelope; wrong authority/origin is rejected before upstream access

#### Scenario: Honest capabilities and generation
- **WHEN** status and generated contracts are inspected
- **THEN** search and detail availability reflect enabled Providers, capabilities without a usable route remain false, and TypeScript imports use generated directory types

### Requirement: Offline compatibility evidence

Default directory tests SHALL run without Go, external network, live accounts or media. Synthetic fixtures SHALL identify the fixed reference SHA and source behaviors, including at least one non-numeric second-Provider identity, and include expected normalized output. Real Provider checks SHALL remain opt-in and report their own outcome separately from fixture results.

#### Scenario: Deterministic fixture regression
- **WHEN** default tests run in an offline environment
- **THEN** successful, empty, malformed, mismatch, pagination, timeout, cancellation, retry, legacy migration and second-Provider identity cases are tested against local data or a loopback fixture server

### Requirement: Hongguo detail input and DTO compatibility

The hongguo web route SHALL continue to accept only nonzero decimal series IDs of 1–32 digits, while other Providers MAY use bounded native strings. Detail responses SHALL retain the existing shared DTO fields and add Provider identity without removing legacy fields during migration.

#### Scenario: Legacy hongguo detail
- **WHEN** a legacy client requests a 19-digit hongguo series without `provider_id`
- **THEN** the request uses the hongguo web route and returns the same shared detail fields plus `provider_id=hongguo`

#### Scenario: Non-numeric hongguo ID
- **WHEN** the hongguo web route receives a non-decimal or zero series ID
- **THEN** it rejects the input before network access while another Provider may accept its own bounded native string
