# Spec Delta

## Purpose

Make Provider choice, provenance and partial availability understandable and operable across desktop and TV without presenting one platform's internal routes as separate content sources.

## ADDED Requirements

### Requirement: Visible Provider provenance

Cross-provider surfaces SHALL show the Provider display name on search results, discovery items, details, history and favorites. Routes of the same Provider SHALL NOT appear as separate sources. Accessible names SHALL include the Provider when duplicate titles could otherwise be confused, and native IDs or route names MUST NOT be used as ordinary user labels.

#### Scenario: Duplicate titles across providers
- **WHEN** aggregate search shows similarly titled dramas from two Providers
- **THEN** each card or group exposes its Provider so the viewer can distinguish them

#### Scenario: Same Provider on web and App routes
- **WHEN** one platform is reachable through both web and App routes
- **THEN** each drama appears once and no web/App duplicate source is shown

### Requirement: Search source selection

Search SHALL offer an `all` choice plus every enabled search-capable Provider. With more than one available Provider, `all` SHALL be the initial aggregate choice. Changing the source choice SHALL cancel superseded reads, retain the submitted term and reset stale results, and the choice SHALL remain stable for the mounted application session.

#### Scenario: Switch from all to one provider
- **WHEN** the viewer selects one Provider while an aggregate search is pending
- **THEN** the old aggregate response cannot publish and the submitted term is searched only in that Provider

#### Scenario: Selected provider becomes disabled
- **WHEN** the selected Provider is disabled or removed
- **THEN** search falls back to an available choice with a visible notice and never shows that Provider's cached results as current

### Requirement: Grouped results and independent continuation

Aggregate search SHALL group results by Provider in a deterministic order. Each group SHALL show its Provider label, ordered items, own continuation state and its own load-more action. Duplicate removal SHALL occur only inside a group; loading more in one group MUST NOT replace, reorder or block another group.

#### Scenario: Load more in one group
- **WHEN** the viewer continues Provider B while Provider A already has results
- **THEN** A's items, cursor and focus source remain intact and only B appends

#### Scenario: Same native ID in two groups
- **WHEN** two Providers return the same native ID string
- **THEN** both remain visible as distinct Provider-qualified items

### Requirement: Partial failure and recovery

When one Provider fails, its successful peers SHALL remain usable. A failure SHALL be shown inline with the Provider name, a human-readable reason and a retry that requests only that Provider and its unchanged cursor. When every Provider fails, the page SHALL show an aggregate failure with per-Provider statuses rather than a normal empty state.

#### Scenario: One group fails
- **WHEN** Provider A succeeds and Provider B fails
- **THEN** A remains browsable while B shows its own failure and retry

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
- **WHEN** the TV layout uses supported increased text size and the user navigates source, group and load-more controls by remote
- **THEN** every control remains reachable and its focus remains visible without overlap

### Requirement: No implicit cross-provider merge

The UI MUST NOT merge same-titled works across Providers, silently substitute a Provider on failure, or convert a cross-platform result into one history entry. It MAY offer an explicit comparison or alternate-source action only when the resulting identity remains visibly distinct and user-selected.

#### Scenario: Playback fails and another platform has the title
- **WHEN** the selected Provider cannot play the episode
- **THEN** the UI does not automatically open the other platform's similarly titled drama

#### Scenario: Same drama on two platforms
- **WHEN** the viewer opens and saves progress for each Provider separately
- **THEN** two independent history entries exist and each resumes only its own Provider
