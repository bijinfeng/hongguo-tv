# Proposal

## Why

NSH distinguishes a focused window (`active`), a visible window without focus (`inactive`), and a genuinely hidden or minimized app (`background`). The application currently treats `inactive` as leaving in many unrelated paths, so switching to another window cancels quote/login flows, invalidates accepted writes, disables actions, stops observers, drops loaded resources and pauses playback even though the app is still visible and in use.

## What Changes

- Establish one shared visibility vocabulary: a window is visible while its lifecycle is `active` or `inactive`; only `background` is hidden. Page, visit and account ownership remain separate from keyboard/window focus.
- Preserve visible unfocused work: reads, optional polling, accepted mutations, login attempts, enabled actions, resource identity and the player remain alive while the window is `inactive`. Real background may suspend optional reads and polling, but MUST NOT retroactively invalidate an accepted write or an already-started login attempt.
- Keep focus-sensitive work foreground-only: keyboard and remote shortcuts, focus acquisition/restoration, and automatic next-season authorization still require an active window and never steal focus.
- Split personal-page completion ownership from focus ownership so queued mutation completion and layout measurement survive losing focus, while focus restoration waits or is discarded according to the existing newest-intent guard.
- Make the player continue on `inactive` and pause/checkpoint/release only on real `background` or leaving the page. Preserve the current default background-pause behavior; this change does not add a background-playback preference.
- Add lifecycle regression coverage for inactive, background, page leave and account/owner changes across state controllers, player and visible UI flows.

## Capabilities

### New Capabilities

- `window-visibility-semantics`: shared desktop/TV rules for distinguishing visibility from focus, preserving accepted work across visibility changes, and keeping focus-only actions foreground-bound.

### Modified Capabilities

- `adaptive-player`: a visible inactive window continues playback without pausing, checkpointing or releasing media; real background keeps the existing pause/checkpoint/release behavior.
- `account-session`: QR and phone login attempts survive window inactive and background transitions and are cancelled only by explicit user action, method/flow replacement, leaving the account flow or expiry.
- `typed-search-interaction`: losing window focus alone does not cancel or clear owned typed suggestions; dismissal, background, navigation and disposal retain their cancellation boundaries.
- `watch-statistics`: actual advancing playback in a visible active or inactive window counts toward watch time; background remains excluded while default background playback is paused.

## Impact

Affects `packages/app` store wiring, follow/reservation/notification and library observers, account flow, personal-list ownership, detail/player actions, actor resources, navigation suggestion ownership, player lifecycle and watch statistics, plus shared/desktop/TV tests and feature documentation. No public HTTP/native contract or persistent format changes are required. `add-background-playback` builds on this change and must be implemented after it.
