# Spec Delta

## Purpose

Define how the application separates window visibility from keyboard focus so desktop and TV users can switch windows or hide the app without losing accepted work or unrelated loaded state.

## ADDED Requirements

### Requirement: Window lifecycle distinguishes visibility from focus

The application SHALL treat `active` and `inactive` as visible window states and `background` as the only hidden state. Losing focus alone MUST NOT be treated as leaving the page, hiding the window or changing the current owner.

#### Scenario: Another application takes focus

- **WHEN** the window lifecycle changes from `active` to `inactive` while the page remains present
- **THEN** the page remains visible and owned, and visibility-dependent reads, actions and state remain available

#### Scenario: The window is hidden or minimized

- **WHEN** the window lifecycle becomes `background`
- **THEN** the application may suspend optional reads and polling, but MUST retain page and owner ownership until navigation or disposal

#### Scenario: The page leaves

- **WHEN** navigation removes the page or the account owner changes
- **THEN** that page or owner loses ownership independently of window focus

### Requirement: Accepted work survives visibility changes

After the user starts a mutation or login attempt, losing window focus or entering real background SHALL NOT cancel it, invalidate it or turn it into an unknown outcome. Only explicit cancellation, navigation or flow replacement, owner change or expiry SHALL revoke accepted work; late results MUST remain bounded by their original ownership.

#### Scenario: User switches windows during a library mutation

- **WHEN** the user starts a follow, reservation, notification or favorite action and then changes the window lifecycle to `inactive` or `background`
- **THEN** the accepted mutation settles normally and is not reported as cancelled or unknown solely because of visibility

#### Scenario: Login continues while another window is used

- **WHEN** a QR or phone login attempt is pending and the window becomes `inactive` or `background`
- **THEN** the attempt remains owned and can complete after returning unless it expires or the user cancels or replaces it

#### Scenario: Optional read cancels in real background

- **WHEN** an optional read or poll is pending and the window becomes `background`
- **THEN** that optional work may be cancelled, and its late result cannot alter a newer page or owner state

### Requirement: Visible inactive surfaces keep actions and observers

While the window is visible and inactive, the active page SHALL retain enabled actions, resource identity, completed content, library/account observation and user-initiated retry paths. Real background MAY pause optional polling, but returning MUST recover without discarding already completed state.

#### Scenario: Detail and player actions lose focus

- **WHEN** the window becomes `inactive` on a detail or player surface
- **THEN** favorite, follow, reservation and related actions remain available while that page remains active

#### Scenario: A loaded actor or library view loses focus

- **WHEN** a visible actor, history or account surface loses window focus
- **THEN** its loaded identity and observation state remain usable without an unrelated refetch on return

#### Scenario: Optional observation resumes

- **WHEN** a background-suspended library or account observation returns to a visible lifecycle
- **THEN** observation resumes and cannot publish a stale result for another owner

### Requirement: Focus-sensitive work remains foreground-bound

Keyboard and remote shortcuts, focus acquisition or restoration and automatic next-season authorization SHALL require an active window and current ownership. Work that completes while the window is inactive MUST NOT steal focus from the system or another application.

#### Scenario: Delayed focus restoration completes while inactive

- **WHEN** a previously queued focus restoration belongs to a visible page but the window is `inactive`
- **THEN** it MUST NOT move system focus, and it may run later only if it is still owned and a newer user intent has not superseded it

#### Scenario: Final episode ends while inactive

- **WHEN** the final episode of a season ends while the window is not active
- **THEN** automatic next-season authorization does not occur

#### Scenario: User returns and focus is still owned

- **WHEN** the window returns to `active` and the same page and focus intent are still current
- **THEN** eligible focus restoration may proceed without stealing focus from a newer choice
