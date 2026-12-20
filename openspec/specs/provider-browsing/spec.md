# provider-browsing Specification

## Purpose
Make Provider choice, provenance and partial availability understandable and operable across desktop and TV without presenting one platform's internal routes as separate content sources.

## Requirements

### Requirement: Visible Provider provenance

Cross-provider surfaces SHALL show the Provider display name on mixed-Provider search results, discovery items, details, history and favorites. The active source tab identifies a single-Provider search result without repeating a badge on every card. Routes of the same Provider SHALL NOT appear as separate sources. Accessible names SHALL include the Provider when duplicate titles could otherwise be confused, and native IDs or route names MUST NOT be used as ordinary user labels.

#### Scenario: Duplicate titles across providers
- **WHEN** aggregate search shows similarly titled dramas from two Providers
- **THEN** each card in the shared all-sources grid exposes its Provider so the viewer can distinguish them

#### Scenario: Same Provider on web and App routes
- **WHEN** one platform is reachable through both web and App routes
- **THEN** each drama appears once and no web/App duplicate source is shown

### Requirement: Search source selection

Search SHALL offer an `all` tab plus a tab for each enabled search-capable Provider, defaulting to `all` when more than one exists. Source tabs SHALL switch the visible slice of the current aggregate result without refetching, retain the submitted term and stay stable for the mounted session. New multi-source queries SHALL read all enabled search-capable Providers through one aggregate request.

#### Scenario: Switch from all to one provider
- **WHEN** the viewer selects one Provider after an aggregate search resolved
- **THEN** the same term and aggregate answer stay loaded, only that Provider's results are shown in the shared grid, and no extra search request is sent

#### Scenario: Switch source while aggregate search is pending
- **WHEN** the viewer selects one Provider while the initial aggregate search is still pending
- **THEN** the selected tab stays active and, when the response resolves, only that Provider's slice is shown

#### Scenario: Selected provider becomes disabled
- **WHEN** the selected Provider is disabled or removed
- **THEN** search falls back to an available choice with a visible notice and never shows that Provider's cached results as current

### Requirement: Single-grid results and scoped continuation

Aggregate search SHALL render one result grid in deterministic Provider order. The `all` view SHALL interleave each Provider's ordered items and show Provider labels on cards; a single-Provider tab SHALL show only that Provider and hide card labels. Deduplication SHALL stay within a Provider. One load-more action SHALL continue every included ready Provider in `all`, or only the selected Provider, without replacing, reordering or blocking peers.

#### Scenario: Load more in all sources
- **WHEN** the viewer continues the shared grid while Providers A and B both have more results
- **THEN** A and B each request their own unchanged cursor, append only inside their own group, and appear interleaved in the same grid

#### Scenario: Load more in one selected source
- **WHEN** the viewer selects Provider B and requests more results
- **THEN** only B's cursor is requested and A's loaded items remain intact for when the viewer switches back

#### Scenario: Same native ID across providers
- **WHEN** two Providers return the same native ID string
- **THEN** both remain visible as distinct Provider-qualified cards in the all-sources grid and in their own source tabs

### Requirement: Partial failure and recovery

When one Provider fails, its successful peers SHALL remain usable in the shared grid. A failure SHALL be shown inline above the grid with the Provider name, a human-readable reason and a retry that requests only that Provider and its unchanged cursor. When every Provider in the current scope fails, the page SHALL show an aggregate failure with per-Provider statuses rather than a normal empty state.

#### Scenario: One source fails
- **WHEN** Provider A succeeds and Provider B fails in the all-sources view
- **THEN** A's cards remain in the shared grid while B shows its own failure and retry above it

#### Scenario: Retry a failed group
- **WHEN** the viewer retries Provider B after a failed page
- **THEN** only B is requested, its previous usable items remain and its failed page is not counted as consumed

### Requirement: Provider-scoped discovery pages

Discovery and browse pages with Provider-specific data SHALL offer a source choice when more than one Provider supports the page, limited to those Providers; with one available Provider they SHALL identify that source without a redundant selector. An unavailable capability SHALL produce a named unsupported state and a source switch, never a fabricated empty result. Switching SHALL cancel pending work and restore that Provider's last committed selection and position when one exists.

#### Scenario: Provider lacks rankings
- **WHEN** the viewer selects a Provider without ranking support on the rankings page
- **THEN** the page explains that this source does not provide rankings and offers an available source

#### Scenario: Only one provider supports the page
- **WHEN** only one enabled Provider implements rankings
- **THEN** the page identifies it as the source without showing a one-item source selector

#### Scenario: Switch back to a Provider
- **WHEN** the viewer returns to a previously used Provider on the same page
- **THEN** its last committed selector choices and scroll position are restored unless newer input supersedes them

### Requirement: Library and playback continuity

Details, history and resume SHALL retain the exact Provider-qualified identity. Any existing local favorite entry SHALL carry the same identity when that capability is available. A record from a disabled or unavailable Provider SHALL show an unavailable-source state with enable or retry actions and MUST NOT be reassigned to a same-titled drama elsewhere. Playback recovery MAY offer retry or another route only inside the same Provider.

#### Scenario: Open history from a disabled provider
- **WHEN** a saved entry belongs to a disabled Provider that has a same-titled drama elsewhere
- **THEN** the entry remains unavailable and no other Provider is opened automatically

#### Scenario: Playback route fallback
- **WHEN** a same-Provider route fails and another route may work
- **THEN** playback keeps the same history entry and exposes recovery without changing the platform

### Requirement: Content source management

Settings SHALL include a content-source panel listing built-in and installed Providers with enabled state, capabilities, version, publisher, signature status, allowed domains, permissions and latest sanitized error. It SHALL support add, enable, disable, update and remove with explicit consent. Disabling SHALL exclude the Provider from new browsing; removing SHALL retain its history as unavailable and explain that outcome.

#### Scenario: Install a third-party plugin
- **WHEN** the user adds a valid plugin
- **THEN** its Provider name, capabilities, publisher and requested permissions are shown before the user enables it

#### Scenario: Disable a provider
- **WHEN** the user disables an enabled Provider in settings
- **THEN** search and discovery stop using it immediately and pending calls are cancelled

### Requirement: Stable asynchronous interaction and focus

Provider reads SHALL expose independent loading, empty, partial, failure and unavailable states without replacing usable content. A late response MUST NOT change a newer query, filter, Provider selection or page. Focus SHALL remain on a stable control or move to a named result when appropriate, and desktop keyboard or TV remote focus MUST remain visible and reachable.

#### Scenario: Late response after source change
- **WHEN** an earlier Provider response arrives after the viewer changed source
- **THEN** it is ignored and the current selection, results and focus remain unchanged

#### Scenario: TV focus with large text
- **WHEN** the TV layout uses supported increased text size and the user navigates source tabs and the load-more control by remote
- **THEN** every control remains reachable and its focus remains visible without overlap

### Requirement: No implicit cross-provider merge

The UI MUST NOT merge same-titled works across Providers, silently substitute a Provider on failure, or convert a cross-platform result into one history entry. It MAY offer an explicit comparison or alternate-source action only when the resulting identity remains visibly distinct and user-selected.

#### Scenario: Playback fails and another platform has the title
- **WHEN** the selected Provider cannot play the episode
- **THEN** the UI does not automatically open the other platform's similarly titled drama

#### Scenario: Same drama on two platforms
- **WHEN** the viewer opens and saves progress for each Provider separately
- **THEN** two independent history entries exist and each resumes only its own Provider
