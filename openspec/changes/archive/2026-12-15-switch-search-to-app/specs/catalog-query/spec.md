# Spec Delta

## MODIFIED Requirements

### Requirement: Anonymous paginated search

The system SHALL default to the fixed anonymous App search, accept 1–80 Unicode-character terms and offsets 0–100000, and use opaque App cursors for continuation. Responses SHALL contain items, has_more, next_offset and source. App and website diagnostics MUST remain distinct; unsupported sources, mismatched cursors or malformed pagination SHALL fail explicitly.

#### Scenario: Normalized App page

- **WHEN** an App page contains duplicate series, 19-digit numeric IDs, `video_data` arrays and objects, highlighted titles, `1003` creator albums and other content families
- **THEN** results contain only unique valid `1004` drama rows with exact string IDs and supported titles
- **AND** the response carries the reported `next_offset`, an opaque cursor when more results exist, and `source=app`

#### Scenario: Normalized website page

- **WHEN** an explicit website diagnostic page contains duplicate series, numeric 19-digit IDs, actor rows and invalid IDs
- **THEN** results contain only unique valid drama rows with exact string IDs, and next_offset equals the consumed page number

#### Scenario: App continuation

- **WHEN** a ready App result with more pages is continued
- **THEN** the request sends `source=app` and the same opaque cursor unchanged, rather than a caller-supplied page offset
- **AND** a cursor from another term, a cursor combined with a nonzero offset, or a non-advancing page is rejected as invalid

#### Scenario: Empty or final page

- **WHEN** rows are empty or the App reports no further page
- **THEN** items is an array, has_more is false and no continuation cursor is emitted

#### Scenario: Website diagnostics

- **WHEN** a caller explicitly requests `source=web`
- **THEN** the page keeps website offset semantics for diagnostics and is never used as an automatic product fallback

#### Scenario: Invalid query or pagination

- **WHEN** the term is empty or overlong, offset is malformed or out of range, source is unsupported, or page metadata mismatches
- **THEN** input errors return a stable validation code without a request, while invalid upstream metadata returns a stable upstream-data error

### Requirement: Bounded isolated transport

Directory requests SHALL use fixed production hosts without account credentials, redirects or caller-selected origins. Search bodies SHALL be bounded to 4 MiB and detail bodies to 12 MiB; each attempt SHALL time out within five seconds and the operation within twelve seconds. Dropping a pending operation SHALL cancel its owned work.

#### Scenario: App identity and signature boundary

- **WHEN** an App search is sent
- **THEN** it uses only a registered anonymous device identity and fixed App parameters, with no account Cookie, Authorization header or persistent identity
- **AND** every attempt carries the complete required signature headers and the fixed endpoint

#### Scenario: Verification challenge and malformed response

- **WHEN** the App returns 401/403 or the website returns a verification-required 403, redirect, malformed JSON or oversized body
- **THEN** the system returns a stable sanitized error and does not expose the response body, credentials or requested URL

#### Scenario: Transient failure, empty body or cancellation

- **WHEN** a transport, read or 5xx failure occurs
- **THEN** no automatic replay occurs; only an empty successful App body may be retried, within the operation deadline
- **AND** dropping a pending operation prevents retries and releases the pending response

#### Scenario: Transient failure or cancellation

- **WHEN** a website diagnostic transient attempt fails
- **THEN** at most one retry uses the same encoded query and page
- **AND** dropping a pending website operation prevents retries and releases the pending response
