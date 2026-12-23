# Spec Delta

## MODIFIED Requirements

### Requirement: Resume and persistence reflect actual viewing

Progress SHALL be written only after actual playback and only for the selected drama, episode and current owner. Completed status, serial writes, retry and compact history records MUST remain effective. A visible inactive window SHALL continue the current playback state without pausing, checkpointing or releasing media. Real background or leaving the player SHALL pause, checkpoint and release by default without automatic restart; stale media events MUST NOT update another session.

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

#### Scenario: Window enters real background

- **WHEN** the window lifecycle becomes `background` under the default background-pause policy
- **THEN** playback pauses, checkpoints the actual position and releases its media lease
- **AND** returning prepares a paused owner without automatically resuming playback
