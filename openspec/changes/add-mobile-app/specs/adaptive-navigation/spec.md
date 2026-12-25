# Spec Delta

## MODIFIED Requirements

### Requirement: Navigation follows the selected product target

The application SHALL provide a sidebar and search workspace for desktop, independently composed top navigation, content regions and a search page for TV, and a touch-first four-destination bottom tab shell (首页、发现、片单、我的) with full-screen secondary pages for Mobile. Target selection MUST be explicit and MUST NOT classify every Android environment as a TV or assume an OS name determines the target.

#### Scenario: Desktop and TV use their intended composition

- **WHEN** the user opens the desktop application, the TV application or the mobile application
- **THEN** each shows its corresponding navigation composition with home, catalog search or discovery, viewing history and account reachable
- **AND** choosing the same drama has the same business meaning on all targets

#### Scenario: Android is not an implicit target

- **WHEN** a product entry runs on Android as Mobile or as TV
- **THEN** it uses the navigation and input model of its selected product target rather than inferring TV from the operating system

### Requirement: Navigation restores task context

The application SHALL preserve search input, results, list position, episode segment and source control across detail navigation. Back SHALL dismiss the topmost owned overlay before returning to the source page and SHALL restore a valid source focus or selection without moving into hidden content. Mobile system back and predictive-back gestures SHALL follow the same layered order before leaving the root.

#### Scenario: Returning from a long result list

- **WHEN** the user opens a drama from a scrolled result list and returns
- **THEN** the original query, result identity, scroll position and drama focus or selection are restored

#### Scenario: Closing a navigation overlay

- **WHEN** the user presses Back or Escape while an overlay is open
- **THEN** only that overlay closes and focus returns to its trigger or the nearest valid control if that trigger no longer exists

#### Scenario: Mobile system back gesture

- **WHEN** a mobile user triggers system back while a sheet, panel, player, detail or secondary page is open
- **THEN** only the topmost layer closes or navigates back, and the source tab, scroll anchor and selection remain restorable

### Requirement: Input and focus remain operable

Every available action SHALL have an accessible name and visible focus or touch state, and support the target's touch, keyboard or remote controls. Focus and selection SHALL be distinguishable. Editing keys and active input-method composition MUST NOT trigger unrelated navigation; users MUST have a directional exit from TV input fields. Mobile controls MUST expose touch targets suitable for phone use, adapt to safe areas and system bars, and MUST NOT depend on hover or remote focus.

#### Scenario: Editing a TV search query

- **WHEN** the user edits a query with an active input method
- **THEN** composition and caret movement remain owned by the editor
- **AND** after editing the user can leave the field and reach search results with the remote

#### Scenario: Moving focus through available content

- **WHEN** the user moves keyboard or remote focus between navigation and content
- **THEN** the focused control remains visible and does not activate merely because it receives focus
- **AND** its focus indicator does not shift surrounding geometry

#### Scenario: Touch navigation on a phone

- **WHEN** the user taps or drags along the mobile bottom navigation and opens a secondary page
- **THEN** the selected destination and press state are visible, light haptic feedback accompanies selection changes where supported, and every primary destination is reachable by touch with an accessible name

### Requirement: Capability availability reflects reality

The application MUST NOT populate production views with design samples or simulate successful unsupported operations. Unavailable sections SHALL be omitted from active navigation or visibly unavailable without a dead route. Existing account and playback flows SHALL remain reachable and present recoverable service failures.

#### Scenario: Opening the first production browsing milestone

- **WHEN** recommendations, rankings or downloads have no implemented service
- **THEN** the application does not show fabricated content or successful actions for those capabilities
- **AND** search, history, account and existing playback entry paths remain available

### Requirement: Appearance and motion preserve usability

The application SHALL preserve readable hierarchy and visible control states in light and dark appearances at supported desktop sizes, on TV, and on phone portrait and landscape layouts. Reduced motion SHALL remove nonessential movement while retaining immediate state feedback and usable focus or touch state. Desktop narrow-window layouts remain outside the product shape; phone layouts are designed for phone viewports and safe areas, with glass and fallback governed by `liquid-glass-material`.

#### Scenario: Changing appearance with reduced motion

- **WHEN** the user views browsing content in either appearance on desktop, TV or a phone with reduced motion enabled
- **THEN** content hierarchy, focus, selection, touch states and unavailable actions remain distinguishable
- **AND** nonessential transitions are removed without delaying input or restoring focus to covered content

#### Scenario: Phone portrait and landscape browsing

- **WHEN** the user browses home, discovery or library on a phone in portrait or supported landscape orientation
- **THEN** content respects safe areas and system bars, primary controls stay reachable and text does not overlap adjacent controls
