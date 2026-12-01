# Adoption Baseline

Captured 2026-12-01 from `/Users/admin/Desktop/hongguo-tv` before implementation.

## Workspace

- Branch: `master`
- HEAD: `cca38480c feat(topbar): update title bar structure and add tests for desktop layout`
- NSH version: `.nsh-version` = `0.7.0`
- Existing dirty files: only the untracked OpenSpec directory for this change at capture time; no source edits were made by this implementation session.
- Existing worktree changes from prior sessions remain protected and were not reset, stashed, checked out, or overwritten.

## Active OpenSpec changes

The repository has multiple active changes, including `split-target-ui-selective-ci`, `visual-system-direction-c`, `compose-tv-v4-from-shared-components`, account migrations, playback migration, and this change. Their work is outside this change unless explicitly listed in its tasks.

## Generated NSH types

Generated type trees exist under the target `.nsh` directories, including:

- `apps/desktop/.nsh/types/nsh/`
- `apps/desktop/.nsh/test/.nsh/types/nsh/`
- `apps/harness/.nsh/types/nsh/`
- `apps/tv/.nsh/*/.nsh/types/nsh/`

The current generated API includes `nsh/base.d.ts`, `nsh/types.d.ts`, platform modules, and icon module declarations. These files are generated artifacts and are not edited directly.

## UI coverage source

The current shared component coverage matrix is `docs/design/component-implementation.md`. It records eight groups: foundation, buttons/selection, input/forms, navigation, overlays, content, viewing, and feedback. Current implementation lives in `packages/ui/src/`; product pages consume the package root rather than importing base controls directly.

## Baseline conclusion

The official-library migration starts from a clean source tree relative to this session, with existing OpenSpec and generated artifacts treated as read-only evidence. The compatibility spike must verify the official library against NSH 0.7.0 before any production dependency or design-token migration.
