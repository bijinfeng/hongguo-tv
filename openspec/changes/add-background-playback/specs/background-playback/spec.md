# Spec Delta

## Purpose

Let desktop viewers intentionally continue the current short-drama playback while the window is hidden or minimized, while keeping background pause as the safe default. This capability is desktop-only: TV has no background-playback settings, capability adapter or preview entry. Its existing leave-app pause, progress persistence, return/resume, diagnostics and visibility/focus behavior remain unchanged.

## ADDED Requirements

### Requirement: Desktop preference is explicit and durable

The system SHALL store background playback as a boolean playback preference whose default is off. A missing or invalid stored value MUST load as off, reset MUST restore off, and a save failure MUST keep the previous value and expose the row error. The preference SHALL appear only in desktop Settings → Playback and MUST NOT be offered on TV.

#### Scenario: First launch or upgrade from older settings

- **WHEN** the stored settings predate the preference or contain an invalid value
- **THEN** background playback is off and all other stored playback preferences remain intact

#### Scenario: User enables background playback and restarts

- **WHEN** the desktop viewer enables background playback and reopens the app
- **THEN** the setting remains enabled

#### Scenario: Restore default settings

- **WHEN** the viewer restores default settings
- **THEN** background playback returns to off without changing history, account data or other independent stores

#### Scenario: TV remains outside the desktop capability

- **WHEN** the viewer opens playback settings on TV
- **THEN** no background-playback control or capability is offered
- **AND** leaving the app pauses and saves actual progress, and the existing return/resume and diagnostic behavior remains available

### Requirement: Real background continues only active playback intent

When the preference is on, a desktop player that is preparing, buffering or actively playing SHALL retain its media and playback intent while the window lifecycle is `background`; audio, media time and progress checkpoints SHALL continue. Paused, completed, failed or idle sessions MUST NOT start playing because the window was hidden. With the preference off, real background SHALL keep the existing pause, checkpoint and release behavior.

#### Scenario: Window is minimized during playback

- **WHEN** the preference is on and the viewer minimizes or hides the window while playback is preparing, buffering or playing
- **THEN** the current media lease stays owned, audio and position continue, and no pause or release occurs

#### Scenario: Window is minimized while paused or completed

- **WHEN** the preference is on but playback is paused, completed, failed or never started
- **THEN** entering background does not start playback or acquire a new media lease

#### Scenario: Lost focus without hiding

- **WHEN** the window becomes `inactive` while remaining visible
- **THEN** playback continues regardless of the background-playback preference

#### Scenario: Preference is off

- **WHEN** the preference is off and the window becomes `background` during playback
- **THEN** playback pauses, checkpoints and releases media as before

### Requirement: Return keeps the same playback owner and honest state

Returning to an active window after retained background playback SHALL keep the same media owner and position without re-preparing it. Controls SHALL show the real playing, paused, completed or failed state. If the host suspends or fails media while hidden, recovery MUST use the existing paused/error/retry path and MUST NOT invent progress.

#### Scenario: Viewer returns after background playback

- **WHEN** playback continued for several seconds in background and the window becomes `active` again
- **THEN** the player shows the same media at the advanced position without another preparation request

#### Scenario: Host reports an error while hidden

- **WHEN** the media host fails during background playback
- **THEN** returning shows the recoverable failure state and retry remains available instead of pretending playback continued

#### Scenario: Host suspends without reporting progress

- **WHEN** the host freezes while hidden and resumes without advancing media time
- **THEN** no progress or statistics are fabricated and the player reconciles to the host's real state

### Requirement: Background episode boundaries respect foreground season rules

During background playback, episode completion MAY advance to the next unlocked episode in the same season only when `autoplayNext` is enabled. If it is off or no next episode exists, playback SHALL stop completed. `autoplayNextSeason` MUST NOT authorize a season change while the window is not active.

#### Scenario: Next episode autoplays in background

- **WHEN** the current episode ends in background with `backgroundPlayback` and `autoplayNext` enabled and an unlocked next episode in the same season exists
- **THEN** playback continues to that next episode without waiting for the window to return

#### Scenario: Automatic next episode is off

- **WHEN** the current episode ends in background and `autoplayNext` is off
- **THEN** playback stops as completed and does not start another episode

#### Scenario: Season finale ends in background

- **WHEN** the final episode of a season ends in background while `autoplayNextSeason` is on
- **THEN** no next-season playback starts; the session stops completed until the viewer returns to the foreground

### Requirement: Supported desktop hosts deliver real continuation

On every supported desktop host, enabling background playback SHALL produce actual continued audio and advancing media position while the window is hidden or minimized. If a host suspends the media element when hidden, the desktop host adapter SHALL provide the required continuation or the preference MUST NOT be presented as available there. TV and unsupported hosts SHALL keep the default pause behavior.

#### Scenario: Supported desktop host is hidden

- **WHEN** a supported desktop viewer hides or minimizes the app with background playback enabled
- **THEN** audio and media position actually continue and the media lease remains held

#### Scenario: Host cannot continue hidden media

- **WHEN** a desktop host suspends the media element and cannot provide continued audio or position
- **THEN** the product does not show background playback as an enabled working ability on that host

#### Scenario: TV leaves the app

- **WHEN** TV moves to background or another app takes over
- **THEN** playback pauses and releases media using the existing TV behavior
