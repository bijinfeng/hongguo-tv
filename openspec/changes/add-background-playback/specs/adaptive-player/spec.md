# Spec Delta

## MODIFIED Requirements

### Requirement: Resume and persistence reflect actual viewing

Progress SHALL be written only after actual playback for the selected episode and owner; completion, retry and serial writes remain. A visible inactive window SHALL not pause or release. On desktop, enabled background playback SHALL retain media and continue audio, position and progress while active; paused, completed or failed sessions MUST NOT start when hidden. Otherwise background or leaving pauses, checkpoints and releases without auto restart. Stale events MUST NOT update another session.

#### Scenario: Saved episode resumes after service restart

- **WHEN** the user restarts the service and resumes an unfinished available saved episode
- **THEN** it restores that episode and its valid saved position from Rust history

#### Scenario: User exits before playback

- **WHEN** the user returns before the host has actually played media
- **THEN** no new history is written and existing progress is unchanged

#### Scenario: Completed episode closes

- **WHEN** completion is followed by cleanup or a delayed progress callback
- **THEN** the completed checkpoint is not overwritten by an unfinished value

#### Scenario: Window loses focus while playing

- **WHEN** the window lifecycle changes from `active` to `inactive` while media is playing
- **THEN** playback continues with the same media and position, and no pause, release or representation refresh occurs

#### Scenario: Real background with background playback off

- **WHEN** the window lifecycle becomes `background` while `backgroundPlayback` is off
- **THEN** playback pauses, checkpoints the actual position and releases its media lease
- **AND** returning prepares a paused owner without automatically resuming playback

#### Scenario: Real background with background playback on

- **WHEN** the window lifecycle becomes `background` on desktop while `backgroundPlayback` is on and playback is preparing, buffering or playing
- **THEN** the media lease stays owned and audio, position and progress continue without a representation refresh
