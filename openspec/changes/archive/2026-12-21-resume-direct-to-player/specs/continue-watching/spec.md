# Spec Delta

## Purpose

Keep resume faithful to the selected drama's saved episode while opening playback directly: navigation resolves the playable target first, and an unavailable saved episode falls back to detail recovery without moving old progress to another episode.

## MODIFIED Requirements

### Requirement: Resume uses the selected drama's progress

The resume action SHALL resolve the playable episode before navigating and use only the selected drama's saved episode and position when that episode remains available and unlocked. When the saved episode is available, resume SHALL open the player directly on that episode without routing through or displaying the detail page. A missing, locked or unavailable saved episode, or a detail read performed for resolution that fails, SHALL open the detail page with an explicit available-episode recovery path and without autoplaying another episode. A completed episode MUST NOT be resumed at its end as though it were unfinished, and an old position MUST NOT be transferred to a different episode. A superseded resolution MUST NOT navigate after a newer user navigation.

#### Scenario: Resuming a saved second episode

- **WHEN** the user chooses resume for a drama saved at episode two and fifteen seconds while that episode is still available and unlocked
- **THEN** the player opens directly on episode two without showing the detail page or adding a detail route to the back stack
- **AND** when playback becomes available it restores fifteen seconds according to the existing playback policy

#### Scenario: A fresh play action has no saved episode

- **WHEN** the user starts playback for a drama with no saved episode record
- **THEN** the player opens directly on the first unlocked episode
- **AND** no detail page is shown first

#### Scenario: The saved episode is no longer available

- **WHEN** resolution finds no available unlocked episode matching the saved record
- **THEN** the detail page opens, makes that limitation clear and allows choosing another available episode
- **AND** it does not autoplay and does not transfer the old position into a different episode

#### Scenario: Resolution cannot read details

- **WHEN** the detail read used to resolve the resume target fails
- **THEN** navigation falls back to the detail page, which exposes its own retry state
- **AND** no other episode is started with the saved position

#### Scenario: Navigation intent changes before resolution finishes

- **WHEN** the user opens another page, goes back or starts another playback while resume resolution is in flight
- **THEN** the superseded resolution does not navigate or start playback
