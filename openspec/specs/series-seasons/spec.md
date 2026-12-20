# series-seasons Specification

## Purpose
Provide verified public season relationships to all hosts so viewers can choose a related season and continue watching without mistaking trailers, unconfirmed identities or malformed results for playable successors.

## Requirements

### Requirement: Complete public season selector

The service SHALL return bounded ordered supported season summaries from the same Provider, with provider-qualified exact identities, official labels and explicit playback/upcoming status. Upcoming trailers SHALL not expose a playable video, and reservation eligibility SHALL use the season's Provider-qualified series identity without claiming an anonymous account has reserved it.

#### Scenario: Upcoming trailer has a video ID

- **WHEN** a row has a subscribe item and trailer video/episode fields
- **THEN** it is upcoming and unplayable, its playable video is absent, and a valid reservation item enables only the same-Provider season identity

#### Scenario: Season identity from another provider

- **WHEN** a relation response contains a playable season whose Provider differs from the requested series
- **THEN** it is rejected and cannot appear as a related or successor season

### Requirement: Confirmed nearest successor

The next-season service SHALL confirm the requested current season locally or through one reciprocal sibling read in the same Provider before choosing the nearest higher playable season. Unknown, conflicting or ambiguous relationships SHALL fail instead of inferring a current season or selecting arbitrary content. It MUST NOT search another Provider for a similarly titled successor.

#### Scenario: Current season is omitted

- **WHEN** a relation page omits the requested series but has playable siblings
- **THEN** one reciprocal page confirms the requested Provider-qualified identity and season number before any next result is returned

#### Scenario: Only another provider has the successor

- **WHEN** the same Provider has no confirmed higher season but another Provider has a similar title
- **THEN** no successor is returned and the other Provider is not queried

### Requirement: Shared bounded anonymous reads

HTTP and native SHALL share strict Provider-qualified identity validation, sanitized failure categories and read-only semantics. Requests SHALL use the selected Provider's fixed official endpoints, finite response/time/raw-row bounds, no credentials/history/media side effects, and cancellation SHALL stop pending reads and retries.

#### Scenario: Cancel a pending relation

- **WHEN** a call is cancelled or its native session closes during either relation read
- **THEN** it terminates cancelled without late output or additional history/media writes

#### Scenario: Caller selects an endpoint

- **WHEN** a relation request supplies an arbitrary URL, Provider or route destination
- **THEN** it is rejected before network access
