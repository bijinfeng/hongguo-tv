# provider-registry Specification

## Purpose
Define stable Provider and Route identities, capability facts, registration and compatibility so content, persistence and UI never assume one platform's protocol or identifier format.

## Requirements

### Requirement: Protocol-only shared core

`hongguo-core` SHALL contain only shared wire DTOs, enums, schema metadata and protocol constants. It MUST NOT implement the Provider SPI, request validation, errors, default Provider selection, persistence migration, I/O or platform behavior. Generic executable runtime SHALL live in `hongguo-provider-runtime`; each platform and capability implementation SHALL live in its own package and compose through the host.

#### Scenario: Adding a platform implementation
- **WHEN** a new built-in or external platform is added
- **THEN** its protocol mapping, validation and runtime behavior are added to a provider package rather than `hongguo-core`, and the shared DTO contract changes only when the wire protocol itself changes

#### Scenario: Core boundary regression
- **WHEN** source and manifest checks inspect `hongguo-core`
- **THEN** implementation dependencies, trait or function bodies, default Provider constants and upstream protocol markers fail the boundary check

### Requirement: Self-contained Provider packages

Each built-in or external Provider implementation SHALL declare its descriptor, catalog and playback adapters, default identity policy and legacy request behavior in its own package. The host SHALL consume only injected registration contracts and MUST NOT depend on, construct or branch on a concrete Provider identity.

#### Scenario: Built-in package registration
- **WHEN** the built-in hongguo package is composed into an application entry
- **THEN** its registration supplies the descriptor, catalog backend, playback backend, default identity and legacy policy without host-side hongguo branches

#### Scenario: Another package provides legacy behavior
- **WHEN** a non-hongguo package declares legacy search, stricter native identity or actor normalization
- **THEN** the host applies those declared rules without consulting a hard-coded platform list

#### Scenario: External plugin shadows a built-in package
- **WHEN** a manifest attempts to install under an already composed built-in Provider ID
- **THEN** installation is rejected before persisting a conflicting record

### Requirement: Provider-qualified content identity

Every series, episode/video and actor identity crossing a transport, persistence or page boundary SHALL carry a stable `provider_id`, a content kind and the exact `native_id`. `native_id` SHALL be an opaque bounded UTF-8 string, not inferred numeric, and the same value under two providers SHALL identify different content.

#### Scenario: Non-numeric native identity
- **WHEN** a provider returns a native ID containing letters and punctuation within its declared bound
- **THEN** the system preserves it exactly through list, detail, history and resume

#### Scenario: Shared native value
- **WHEN** two enabled providers return the same native ID
- **THEN** they remain distinct items and no history, favorite or season lookup crosses providers

### Requirement: Provider descriptor and capability truth

The registry SHALL expose each Provider's stable ID, display metadata, protocol version, enabled state, trust state, routes and capabilities. `detail`, `episodes` and `playback.resolve` are required; `search`, `browse`, `suggestions`, `seasons`, `rankings`, `calendar`, `account` and `share_resolve` are optional. Unsupported capabilities SHALL return `unsupported`, and reported availability MUST reflect a usable route.

#### Scenario: Detail-only provider
- **WHEN** a provider implements detail, episodes and playback but not search
- **THEN** search is reported unavailable and a search request returns `unsupported` rather than an empty result

#### Scenario: Runtime capability loss
- **WHEN** the last route for a capability is disabled or fails validation
- **THEN** status stops reporting that capability as available while stored records remain intact

### Requirement: Routes preserve Provider identity

Routes SHALL be declared within one Provider and SHALL NOT create a new content namespace. Each route SHALL have a stable route ID, kind, priority and availability. Route selection or fallback MAY change only within the same Provider; an unqualified legacy route reference SHALL map to the hongguo web route during migration.

#### Scenario: Web to App handoff
- **WHEN** the hongguo web route fails and its App route returns the same native series
- **THEN** the item and its history remain one provider-qualified entry and no second source is presented

#### Scenario: Cross-provider route result
- **WHEN** a route returns another provider's identity
- **THEN** the response is rejected as invalid data and is never displayed or persisted as the selected content

### Requirement: Deterministic registry lifecycle

Registration SHALL complete before readiness and reject duplicate Provider or route IDs, malformed descriptors and incompatible protocol versions. A request SHALL use one immutable registry snapshot. Disabled providers MUST NOT be queried, but their persisted records MUST NOT be deleted.

#### Scenario: Duplicate registration
- **WHEN** two providers or routes claim the same stable ID
- **THEN** initialization fails before readiness and no partial registry serves traffic

#### Scenario: Disable a provider
- **WHEN** a user disables a provider
- **THEN** new search, read and playback calls exclude it while its stored history remains unavailable instead of reassigned

### Requirement: Legacy identity compatibility

During migration, an absent `provider_id` on legacy requests and stored records SHALL mean `hongguo`. Request and storage compatibility layers SHALL perform this normalization; shared wire DTOs MUST NOT embed the `hongguo` default or execute fallback policy. Existing hongguo native IDs, timestamps and resume positions SHALL be preserved. New responses SHALL include provider identity even while legacy fields remain readable.

#### Scenario: Upgrade existing history
- **WHEN** a version 4 library contains numeric series IDs and timestamps
- **THEN** migration assigns `hongguo` while preserving every ID, last-played time and checkpoint

#### Scenario: Legacy client call
- **WHEN** an old client omits `provider_id`
- **THEN** it retains hongguo behavior under the existing contract and receives provider-qualified records where the new contract supports them

### Requirement: Honest registry status

Status SHALL report enabled providers, per-capability availability and sanitized route health without credentials, cookies, endpoint secrets or plugin internals. A legacy top-level capability boolean MUST be derived from actual available providers, not from route existence alone.

#### Scenario: No usable playback route
- **WHEN** every enabled provider lacks a usable playback route
- **THEN** status reports playback unavailable and playback requests return a classified failure rather than fabricated success
