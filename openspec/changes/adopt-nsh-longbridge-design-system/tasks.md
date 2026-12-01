# Tasks

## 1. Baseline and compatibility gate

- [x] 1.1 Record the current dirty files, active OpenSpec changes, `.nsh-version`, generated NSH types, and UI coverage matrix; verify the baseline report names unrelated work and does not alter the working tree.
- [ ] 1.2 Pin a reviewed `nsh-longbridge` repository commit/version and build a minimal Button/Input/Dialog/Select TSX spike against the project NSH version; verify the spike with generated types, `nsh check`, `nsh build`, and a documented API/commit matrix.
- [x] 1.3 If the spike needs an unpublished NSH API, inspect the released tags and the user-authorized official nightly snapshot by revision and source; record the actual build blocker when neither provides the required API, without modifying upstream source.
- [ ] 1.4 Add the official dependency and lock entries only after the compatibility gate passes; verify all target manifests resolve one compatible NSH version and `pnpm security` reports the new license/source state.
- [ ] 1.5 Record the official Apache-2.0 license and dependency provenance in the repository's third-party notices; verify the notice is included in the source and release checklist without changing unrelated license entries.
- [ ] 1.6 Adopt the user-authorized official nightly CLI and runtimes, align Cargo version requirements, version checks, CI installers and Android embedding checksum, and forward the new ViewRef method; verify setup, three-target check/build, tooling tests and security, and record the full verify result and the separate official-component probe failures. Deferred until an official NSH release is compatible; the interim nightly wiring was intentionally reverted.

## 2. Official theme and design source

- [ ] 2.1 Rewrite the component and token sections of `DESIGN.md` around the official seed, semantic, component-token, size, state, focus, motion, overlay, and accessibility rules; verify no old desktop 32/40/60 or TV 32/36/40 base-control table remains.
- [ ] 2.2 Update the design-token generator to emit the official token names and derived defaults, with a narrowly named red-product extension block for brand, cinema, Chinese labels, and content semantics; verify unknown or arbitrary base-control overrides fail deterministically.
- [ ] 2.3 Regenerate `theme.json`, `theme.tv.json`, and generated type tokens from `DESIGN.md`; verify `pnpm design:codegen --check`, generator tests, and light/dark token snapshots pass for desktop and TV.
- [ ] 2.4 Update `packages/ui/README.md`, component coverage, and design handoff docs to describe the official library as the base source and list only red-product extensions; verify every documented import and token command matches the repository.

## 3. Foundation adapter and basic controls

- [ ] 3.1 Replace the local foundation geometry and variant helpers with official size, token, and state mappings while preserving the `@hongguo/ui` package-root exports; verify type checking catches removed arbitrary color/radius/padding props.
- [ ] 3.2 Migrate Button, IconButton, Input, TextInput, Field, SearchField, Checkbox, Switch, Slider, Tabs, ChoiceGroup, and Select adapters; verify each controlled value, event payload, disabled/loading/invalid behavior, focus semantics, and test IDs with targeted UI tests.
- [ ] 3.3 Migrate Dialog, AlertDialog, SidePanel, Popover, Menu, Tooltip, Toast, Pagination, Progress, Skeleton, Avatar, Badge, Card, and Separator adapters; verify open/close reasons, focus restoration, reduced motion, accessibility names, and light/dark rendering with the shared official tokens.
- [ ] 3.4 Remove duplicate local basic drawing, old variant aliases from new call sites, and page-level base-control geometry overrides; verify `rg` finds no forbidden second size system or direct page styling of official base parts.
- [ ] 3.5 Run the UI package's component tests and all three target `check`/`build` commands after the foundation migration; verify failures are classified against the compatibility baseline before proceeding.

## 4. Red product extensions

- [ ] 4.1 Rebase `CardControls`, `RemoteFocusScope`, `RemoteKeyboard`, source-focus recovery, and native modal adapters on the official controls; verify TV direction movement, confirm editing, Back/Escape dismissal, disabled recovery, and single-focus ownership.
- [ ] 4.2 Rebase `CinemaButton`, `CinemaSlider`, `CinemaSelect`, `CinemaControls`, `CinemaStage`, episode controls, and cinema semantic tokens on the official token/state rules; verify media identity, preview/apply/cancel, buffering/pending, and readable names remain product-owned.
- [ ] 4.3 Rebase `Cover`, `PosterCard`, `ContinueCard`, `RankingCard`, `SeasonChoice`, `DateChoice`, `RadarTable`, `SettingsRow`, `ActionRow`, and navigation combinations without changing business state owners; verify existing fixtures and source-identity/focus-return tests pass.
- [ ] 4.4 Update extension API docs and coverage matrix to distinguish official primitives from red-product combinations; verify no extension exposes arbitrary base-control styling or imports app/network/storage code.

## 5. Page and host migration

- [ ] 5.1 Reflow desktop and harness shell, title bar, rail, settings, search, dialogs, and content pages to official dimensions and typography; verify 1180×780 and 1440×1000 light/dark screenshots show no old geometry assumptions.
- [ ] 5.2 Reflow TV shell, navigation, grids, detail, settings, and playback around official sizes plus red-product remote compositions; verify 960×540 logical layout, safe area, 100/130/200% text, DPAD, IME, and native modal focus on the API34 emulator.
- [ ] 5.3 Run real-data desktop flow checks for search, discovery, detail, rankings, calendar, account, library, and settings; verify data, navigation, persistence, failure, retry, and source restoration are unchanged.
- [ ] 5.4 Run the real-data TV flow checks for search→detail→playback→return and account/library/settings actions; verify remote focus, media session, pending/error states, and physical-TV limitations are recorded separately.
- [ ] 5.5 Update `VALIDATION.md`, feature ledger, and affected OpenSpec handoffs with source, platform, host, command, evidence path, and unverified boundaries; verify no headless or fixture result is reported as real-host acceptance.

## 6. Integration and delivery checks

- [ ] 6.1 Run `pnpm design:check`, `pnpm ui:icons:check`, `pnpm ui:check`, `pnpm ui:test`, and target check/build suites; verify no generated drift, icon path changes, skipped target, or unexplained regression remains.
- [ ] 6.2 Run `pnpm verify` and `pnpm security` after all dependency and theme changes; verify any pre-existing failures are reproduced on the clean baseline and documented rather than hidden.
- [ ] 6.3 Perform a final review of the official API lock, third-party notices, `DESIGN.md`, package docs, and OpenSpec task/spec consistency; verify the change is ready for a focused commit and does not include unrelated dirty files.

## Workflow follow-up

- Archive the change only after implementation, review, required checks, and real-host evidence satisfy the repository's engineering rules.
- Keep the compatibility spike blocker visible if neither a released NSH version nor the user-authorized nightly supports the pinned official library; do not claim full adoption until that gate passes.
