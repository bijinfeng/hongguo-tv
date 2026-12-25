# Spec Delta

## MODIFIED Requirements

### Requirement: Player follows the approved target layout

Desktop SHALL present a video stage and episode sidebar using the approved prototype. TV SHALL present an aspect-preserving cinema stage with its control layer and episode panel. Mobile SHALL present a portrait touch stage with floating controls and episode panels, plus a landscape full-screen stage; mobile interactions are defined in `mobile-player-interaction`. Shared controls MUST use the application's theme and target sizes; unavailable interaction services MUST NOT show fabricated success.

#### Scenario: Watching portrait media

- **WHEN** a portrait episode plays on desktop, TV or mobile
- **THEN** it preserves its aspect ratio, keeps the picture unobstructed by inactive controls and provides the target's reachable controls and episode selection

#### Scenario: Interface state changes

- **WHEN** controls, pause, progress or panels change within the same episode
- **THEN** the current video host and media position remain intact

#### Scenario: Mobile full-screen rotation

- **WHEN** playback is shown on a phone in portrait or landscape
- **THEN** the chosen stage fits the orientation with reachable touch controls, and rotating does not replace the current media owner or lose position

### Requirement: Controls remain operable on each input target

Available controls SHALL support play/pause, clamped seeking, next available episode, volume, supported rate and quality selection. Keyboard, remote and touch input MUST remain operable with visible focus or press states. Fullscreen entry and exit SHALL preserve the active media host, position and controls; unavailable host capabilities MUST be represented honestly. Mobile gestures MUST retain reachable button or panel alternatives and MUST NOT require hover.

#### Scenario: User changes playback options

- **WHEN** a supported volume or rate control changes on any target
- **THEN** the host applies that value without recreating the current video

#### Scenario: User changes quality

- **WHEN** the user selects another available quality for the current episode
- **THEN** playback preserves a valid position and only the newest representation can become active

#### Scenario: Last episode is reached

- **WHEN** the current episode has no next available episode
- **THEN** the next action is disabled and completion does not start a locked or unrelated episode

#### Scenario: Touch user plays and selects

- **WHEN** a mobile user plays, pauses, seeks, changes speed or selects another episode by touch
- **THEN** each action is reachable through visible controls, keeps the media position rules above and reflects the real playback state

### Requirement: Appearance and motion retain control usability

Player controls SHALL remain readable and operable in both appearances, at supported desktop sizes, TV system font scaling and phone system font scaling. Reduced motion SHALL remove nonessential movement while preserving focus, touch states and immediate state feedback. Unsupported narrow desktop layouts MUST NOT be introduced; phone layouts use phone viewports and safe areas, with floating player chrome governed by `liquid-glass-material`.

#### Scenario: Large text and reduced motion

- **WHEN** the user operates the player with a supported increased system text size and reduced motion
- **THEN** available controls remain identifiable, reachable and within the visible player area without unnecessary animation
