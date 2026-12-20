# search-continuation Specification

## Purpose
Viewers can continue an anonymous App search without losing usable results, their reading position or the selected drama. Continuations retain one query and source, and failures remain recoverable without introducing duplicates or stale data.

## Requirements

### Requirement: Failed continuation preserves usable results

The application SHALL retain each Provider group's existing results, cursor and reading position while a continuation is pending or fails. A failed Provider SHALL be named in the inline error and a visible retry MUST request only that Provider's same cursor; a failed page MUST NOT be counted as consumed and MUST NOT trigger refetch of successful groups.

#### Scenario: Retry a failed page

- **WHEN** a continuation fails and the viewer retries
- **THEN** the group's existing results remain usable and the same Provider and cursor are requested once again

#### Scenario: Another group succeeds

- **WHEN** one Provider's continuation fails while another Provider's continuation succeeds
- **THEN** the successful group appends normally and the failed group retains its own prior items and retry state

### Requirement: Continuations belong to their search lifetime

Changing query, explicit refreshing the search or removing the application MUST cancel pending continuations. Changing a source tab only changes the visible slice of the current aggregate answer; an in-flight continuation for another loaded source may settle into its own group for when that tab is selected again, and MUST NOT replace the selected view's results or focus. Late responses MUST NOT mutate another query, refreshed result set or mounted application.

#### Scenario: Change query while a page is pending

- **WHEN** a viewer submits a different query before the previous continuation finishes
- **THEN** only the new query's results and continuation states are visible even if the old transport ignores cancellation

#### Scenario: Change source tab while a page is pending

- **WHEN** a viewer switches from all Providers to one Provider during a continuation
- **THEN** the selected tab immediately shows only that Provider's items, no other Provider appears in the filtered grid, and a late page for another Provider cannot replace the selected view

### Requirement: Appended results preserve approved browsing interaction

Continuation SHALL reuse the approved shared controls and the desktop or TV result grid. Appending and returning from details MUST preserve stable Provider-qualified drama identity, the active source tab, usable keyboard or remote focus and reading position. Loading and error states MUST remain accessible without adding explanatory labels unrelated to the task.

#### Scenario: Open and return to an appended drama

- **WHEN** a viewer opens an appended drama from one Provider in the shared grid and returns to search
- **THEN** the same source tab and result remain selected and the visible position and focus are restored

### Requirement: Search results can continue in order

The application SHALL offer one visible load-more action for the current search scope. In all-sources view it SHALL continue every included ready Provider with more results and an advancing cursor; with one source selected it SHALL continue only that Provider. Legacy hongguo App cursor and diagnostic website offset semantics remain. Continuation MUST keep query and Provider, append unique identities per Provider, and allow at most one pending continuation per group.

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
