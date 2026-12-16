# Spec Delta

## MODIFIED Requirements

### Requirement: Search results can continue in order

The application SHALL offer continuation for each ready Provider group with more results and an advancing cursor. An unqualified legacy hongguo search SHALL retain App cursor semantics; an explicit website diagnostic search SHALL retain consumed-page offset semantics. Aggregate continuation MUST retain the query and that Provider, append distinct identities only within the group, and allow at most one pending continuation per group.

#### Scenario: Append the next App page

- **WHEN** a viewer requests more results from a ready App search
- **THEN** the request uses the opaque cursor unchanged and the App source
- **AND** existing results remain in place, duplicate identities are omitted and newly encountered dramas follow them

#### Scenario: Append the next website page

- **WHEN** a viewer requests more results from a ready hongguo website search
- **THEN** the request uses the consumed-page offset and website route
- **AND** existing results remain in place, duplicate identities are omitted and newly encountered dramas follow them

#### Scenario: Terminal or invalid continuation

- **WHEN** a Provider reports no further page or a cursor fails to advance
- **THEN** no automatic request loop occurs, only that group stops continuing, and a nonadvancing cursor is surfaced as an explicit failure without replacing usable results

### Requirement: Failed continuation preserves usable results

The application SHALL retain each group's existing results, cursor and reading position while that group's continuation is pending or fails. A visible retry MUST request the same Provider and cursor; a failed page MUST NOT be counted as consumed and MUST NOT trigger refetch of successful groups.

#### Scenario: Retry a failed page

- **WHEN** a continuation fails and the viewer retries
- **THEN** the group's existing results remain usable and the same Provider and cursor are requested once again

#### Scenario: Another group succeeds

- **WHEN** one Provider's continuation fails while another Provider's continuation succeeds
- **THEN** the successful group appends normally and the failed group retains its own prior items and retry state

### Requirement: Continuations belong to their search lifetime

Changing query, source choice, explicit refreshing the search or removing the application MUST cancel its pending continuations. Late responses MUST NOT mutate another query, refreshed result set, source choice or mounted application.

#### Scenario: Change query while a page is pending

- **WHEN** a viewer submits a different query before the previous continuation finishes
- **THEN** only the new query's results and continuation states are visible even if the old transport ignores cancellation

#### Scenario: Change source choice while a page is pending

- **WHEN** a viewer changes from all Providers to one Provider during continuation
- **THEN** every superseded group's pending page is cancelled or ignored and no old group appears in the filtered result set

### Requirement: Appended results preserve approved browsing interaction

Continuation SHALL reuse the approved shared controls and desktop grid or TV shelf. Appending and returning from details MUST preserve stable Provider-qualified drama identity, usable keyboard or remote focus, the originating group and reading position. Loading and error states MUST remain accessible without adding explanatory labels unrelated to the task.

#### Scenario: Open and return to an appended drama

- **WHEN** a viewer opens an appended drama from one Provider group and returns to search
- **THEN** the same Provider-qualified result remains selected and that group's visible position and focus are restored
