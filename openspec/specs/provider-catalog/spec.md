# provider-catalog Specification

## Purpose
Provide provider-qualified search, detail, episodes and browsing with opaque continuation and honest partial success across multiple content sources.

## Requirements

### Requirement: Provider-qualified detail and episodes

The system SHALL read detail and ordered episodes only for the requested Provider, content kind and exact native ID, verify the returned identity and content family, and expose provider-qualified episode identities. It MUST NOT substitute another Provider, title or episode.

#### Scenario: Route returns another identity
- **WHEN** a detail route returns a series or episode identity different from the request
- **THEN** the result is rejected and cannot change the selected detail, episodes or history

#### Scenario: Non-numeric provider identity
- **WHEN** a Provider uses a bounded native series ID that is not decimal
- **THEN** detail and episodes preserve that exact ID and do not coerce it to a number

### Requirement: Search across enabled providers

Search SHALL accept a term and an explicit Provider selection of one, several or all enabled search-capable Providers. It SHALL preserve each Provider's order, deduplicate only within a Provider, and return Provider and route provenance. It MUST NOT title-merge or automatically deduplicate across Providers.

#### Scenario: Same title on two platforms
- **WHEN** two Providers return similarly titled dramas with different identities
- **THEN** both groups remain distinct and neither result stands for the other

#### Scenario: Duplicate within one Provider
- **WHEN** one Provider repeats a native series identity in a page
- **THEN** the first occurrence is kept and later duplicates are omitted without affecting other Providers

### Requirement: Opaque Provider-bound cursors

Every continuation cursor SHALL be opaque, integrity-protected and bound to its Provider, capability, normalized query or filters, and expiry. Clients MUST NOT construct or translate cursors. A cursor used with another Provider, query, filter or after expiry SHALL fail with a stable cursor error rather than restart or mix pages.

#### Scenario: Cursor crosses providers
- **WHEN** a cursor issued for Provider A is submitted for Provider B
- **THEN** the request fails as an invalid cursor and neither Provider appends a page

#### Scenario: Query changes during continuation
- **WHEN** a cursor is used after the term or filters change
- **THEN** it is rejected and cannot place old results into the new result set

### Requirement: Aggregate partial success

An aggregate request SHALL apply a deadline and failure budget per Provider and return successful Provider groups plus structured failures for failed groups. One failure MUST NOT discard other results, and all-Provider failure MUST NOT become an empty success. Retrying one group SHALL use only that Provider's cursor and MUST NOT refetch successful groups.

#### Scenario: One provider times out
- **WHEN** Provider A succeeds and Provider B times out
- **THEN** A's items and cursor are returned with B's sanitized failure and retry state

#### Scenario: Every provider fails
- **WHEN** all selected Providers fail
- **THEN** the response is an explicit aggregate failure rather than a ready empty list

### Requirement: Capability and filter validation

Browse and detail operations SHALL verify capability support and Provider-declared filter validity before network work. Unsupported capabilities and filters SHALL return classified errors, and no Provider's filter identifiers or cursor SHALL be sent to another Provider.

#### Scenario: Provider lacks browsing
- **WHEN** a caller browses a Provider that does not implement `browse`
- **THEN** it receives `unsupported` and no other Provider is queried implicitly

#### Scenario: Filter from another provider
- **WHEN** a caller supplies Provider A's filter identifier to Provider B
- **THEN** Provider B rejects it before network access

### Requirement: Verified route-normalized data

Each route adapter SHALL normalize Provider-specific payloads into the shared bounded contract without exposing raw responses. Every accepted result SHALL verify Provider, kind and native identity. A recoverable route failure MAY try another route in the same Provider; identity mismatch, policy denial or invalid input MUST NOT fall back.

#### Scenario: Malformed alternate route
- **WHEN** one route returns malformed data for a requested drama
- **THEN** it fails as a classified upstream-data error while an independent Provider group remains usable

#### Scenario: Same-provider route recovery
- **WHEN** a detail route is temporarily unavailable and another route of the same Provider returns the exact identity
- **THEN** the detail is accepted without changing its Provider identity

### Requirement: Bounded read privacy and cancellation

Catalog reads SHALL use only Provider-declared endpoints and the capabilities the caller selected, MUST NOT accept caller-supplied destinations, and MUST NOT read local history or host credentials unless an explicitly authorized account capability requires them. Reads SHALL have finite time and size bounds, and cancellation or replacement SHALL stop owned work without publishing late results or persistent writes.

#### Scenario: Caller supplies an upstream URL
- **WHEN** a request includes an arbitrary endpoint or media address
- **THEN** it is rejected before network access

#### Scenario: Cancelled aggregate search
- **WHEN** the caller cancels or replaces an aggregate search while one Provider is pending
- **THEN** no late group can mutate the new query and no history or search record is written
