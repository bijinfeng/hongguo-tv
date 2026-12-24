# Proposal

## Why

The product currently pauses playback when the app enters real background, which is appropriate as the default but prevents desktop users from continuing a short drama while the window is minimized or hidden. A separate, explicit desktop preference can preserve the default while allowing intentional background playback, without confusing true background with the visible-but-unfocused state fixed by `restore-focus-visibility-semantics`.

## What Changes

- Add a persisted `backgroundPlayback` playback preference, default off, shown only on desktop in Settings → Playback and reset by Restore Default Settings. Older stored preferences missing the field load as off.
- When the preference is on and playback is intended (preparing, buffering or playing rather than paused, completed or failed), entering real `background` keeps the current media lease, audio and playback position running instead of pausing and releasing them. Returning to the app does not reprepare the same representation.
- Preserve the existing behavior when the preference is off: inactive continues normally, while real background pauses, checkpoints and releases media; returning prepares a paused playback owner.
- Respect playback boundaries in background: same-season `autoplayNext` may continue to the next unlocked episode, while `autoplayNextSeason` never authorizes a season change outside the foreground. Paused, completed or failed sessions never start playing again because the window was hidden.
- Keep media progress and watch statistics tied to actual advancing playback, including intentional background playback. Host suspension or throttling produces no invented progress; returning shows the real paused, completed or recoverable failure state.
- Limit the feature and its settings/capability/preview assembly to desktop. TV has no background-playback feature; retain its existing leave-app pause, saved progress, return/resume and diagnostic behavior as compatibility constraints.

## Capabilities

### New Capabilities

- `background-playback`: the desktop preference, its default/persistence/reset behavior, real-background continuation and release rules, return continuity, episode-boundary behavior and honest host failure states.

### Modified Capabilities

- `adaptive-player`: backgrounding pauses and releases by default, but continues the current media when the user has enabled background playback and playback is active.
- `watch-statistics`: intentional background playback that continues advancing counts as actual playback time; paused, buffered, suspended or finished intervals do not.

## Impact

Affects `packages/app` shared playback preferences, desktop settings composition, desktop player lifecycle and media lease, progress/statistics collection, localization and tests, plus `docs/FEATURES.md` and `docs/feature-ledger.md`. No TV background settings, capability adapter or preview entry is included. Shared target guards and TV absence/pause/resume regressions protect the existing TV behavior rather than add a TV feature. The desktop host/video adapter may need a small capability fix if a supported desktop host suspends `<Video>` when its window is hidden; no core API, HTTP/native contract or database migration is expected. This change depends on `restore-focus-visibility-semantics`.
