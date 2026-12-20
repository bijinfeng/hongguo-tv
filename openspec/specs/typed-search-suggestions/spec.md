# typed-search-suggestions Specification

## Purpose
Provide bounded anonymous suggestions for a typed search term, preserving the distinct meanings of drama, actor and keyword results and exposing one cancellable contract to native and HTTP clients without leaking private history or upstream payloads.

## Requirements

### Requirement: Anonymous bounded suggestion reads

The system SHALL accept a trimmed term of at most 100 Unicode characters and an optional Provider selection; the host compatibility layer SHALL resolve an omitted legacy selection to hongguo. Empty terms SHALL return an empty list without networking. Nonempty reads MUST validate input before networking and use only that Provider's declared public suggestion route with bounded responses.

#### Scenario: Private current term

- **WHEN** a valid nonempty term is requested for one Provider
- **THEN** only that term, the Provider's fixed public suggestion parameters and no cookies, authorization, local history or discovery registration are sent

#### Scenario: Invalid or empty input

- **WHEN** a read has an empty term, an overlong/control-containing term, an unsupported Provider, duplicate or unknown parameters, a nonempty GET body or an unsupported method
- **THEN** empty terms return no suggestions locally and invalid inputs fail before an upstream call

### Requirement: Suggestions preserve identity and bounded meaning

The system SHALL return at most ten deduplicated suggestions in the selected Provider's order, with typed drama/actor/keyword kinds, bounded plain text and exact Provider-qualified identities. Only a valid drama-name entry with explicit supported video_data SHALL contain a provider-qualified drama summary. Actors and keywords MUST NOT acquire playable series identities; unknown kinds SHALL degrade to keyword search.

#### Scenario: Mixed suggestions

- **WHEN** the upstream returns drama, actor, keyword, duplicate and malformed rows
- **THEN** valid rows preserve their distinct meanings, fallback display words, Provider and drama titles while invalid rows are omitted and output remains bounded

#### Scenario: Untrusted identity or optional metadata

- **WHEN** a keyword resembles a series ID, video_data is unsupported, Provider identity conflicts, or cover/metadata is unsafe
- **THEN** no series identity is inferred from the keyword and unsafe optional data is removed without inventing content

### Requirement: Common transport and cancellation semantics

HTTP and native suggestion reads SHALL expose the same generated success/error contract and Provider-qualified input validation. Cancellation or native owner closure MUST terminate pending owned work and prevent retries or persistent writes. Errors MUST be sanitized, and untrusted redirects MUST not be followed.

#### Scenario: Cancel pending read

- **WHEN** the owning request is dropped, cancelled, its Provider is disabled or its native session closes while a response is pending
- **THEN** pending work is cancelled, no retry follows and no history, registration or cache state is committed

#### Scenario: Equivalent failures

- **WHEN** a Provider route fails, times out, returns malformed data or requires verification
- **THEN** HTTP and native return the same structured error category without exposing upstream bodies, URLs or credentials

### Requirement: Suggestion failures are not empty success

Missing or malformed suggestion envelopes and explicit business failures SHALL NOT become an empty success. The system SHALL return a stable classified error and preserve the current typed suggestion result until the caller replaces or clears it.

#### Scenario: Malformed suggestion envelope

- **WHEN** a nonempty suggestion request receives a malformed or explicit business-failure response
- **THEN** the request fails with a sanitized category rather than reporting no suggestions
