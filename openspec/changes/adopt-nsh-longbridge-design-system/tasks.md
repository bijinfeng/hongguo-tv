# Tasks

## 1. Baseline and compatibility gate

- [x] 1.1 Record the current dirty files, active OpenSpec changes, `.nsh-version`, generated NSH types, and UI coverage matrix; verify the baseline report names unrelated work and does not alter the working tree.
- [x] 1.2 Pin a reviewed `nsh-longbridge` repository commit/version and build a minimal Button/Input/Dialog/Select TSX spike against the project NSH version; verify the spike with generated types, `nsh check`, `nsh build`, and a documented API/commit matrix.
- [x] 1.3 If the spike needs an unpublished NSH API, inspect the released tags and the user-selected NSH release by revision and source; record the actual build blocker if the chosen release lacks the required API, without modifying upstream source.
- [x] 1.4 Add the official dependency and lock entries only after the compatibility gate passes; verify all target manifests resolve one compatible NSH version and `pnpm security` reports the new license/source state.
- [x] 1.5 Record the official Apache-2.0 license and dependency provenance in the repository's third-party notices; verify the notice is included in the source and release checklist without changing unrelated license entries.
- [x] 1.6 Adopt the user-selected NSH 0.9.0, align Cargo/runtime requirements and Android embedding checksum, use the official nsh-icon/nsh-icon-lucide 0.2.3 releases without a local fork, and verify setup, three-target check/build, tooling tests, full verify and security. Compatibility evidence is recorded in `compatibility.md`.

## 2. Official theme and design source

- [x] 2.1 Rewrite the component and token sections of `DESIGN.md` around the official seed, semantic, component-token, size, state, focus, motion, overlay, and accessibility rules; verify no old desktop 32/40/60 or TV 32/36/40 base-control table remains.
- [x] 2.2 Update the design-token generator to emit the official token names and derived defaults, with a narrowly named red-product extension block for brand, cinema, Chinese labels, and content semantics; verify unknown or arbitrary base-control overrides fail deterministically.
- [x] 2.3 Regenerate `theme.json`, `theme.tv.json`, and generated type tokens from `DESIGN.md`; verify `pnpm design:codegen --check`, generator tests, and light/dark token snapshots pass for desktop and TV.
- [x] 2.4 Update `packages/ui/README.md`, component coverage, and design handoff docs to describe the official library as the base source and list only red-product extensions; verify every documented import and token command matches the repository.

## 3. Foundation adapter and basic controls

- [x] 3.1 Delete duplicate basic components and same-name thin wrappers from `packages/ui`; re-export official components directly and migrate consumers to official APIs; keep only official-missing components and business combinations, and verify deleted adapters and legacy props cannot return.
- [ ] 3.2 Migrate callers to official Button (including iconOnly), Input, Field, Checkbox, Switch, Slider, Tabs, RadioGroup, ToggleGroup, and Select APIs; retain only SearchField, RemoteTextEntry and RemoteSlider business compositions; verify each controlled value, event payload, disabled/loading/invalid behavior, focus semantics, and test IDs with targeted UI tests.
- [x] 3.3 Compose official Dialog, AlertDialog, Popover, DropdownMenu, Tooltip, Toaster, Pagination, Progress, Skeleton, Avatar, Badge, Card and Separator directly; retain only the asynchronous confirmation and edge-panel business compositions (the panel now wraps the official Sheet, whose root draws nothing and forwards no host props, so `testID` sits on `SheetContent`); verify open/close reasons, focus restoration, reduced motion, accessibility names, and light/dark rendering with the shared official tokens. Retained hand-written `Notice`/`InlineStatus` moved onto official Alert/AlertTitle/AlertDescription/AlertAction, with the loading state using the official Spinner (turns under reduced motion and reports busy).
- [x] 3.4 Remove duplicate local basic drawing, old variant aliases from new call sites, and page-level base-control geometry overrides; verify `rg` finds no forbidden second size system or direct page styling of official base parts.
- [x] 3.5 Run the UI package's component tests and all three target `check`/`build` commands after the foundation migration; verify failures are classified against the compatibility baseline before proceeding.

## 4. Red product extensions

- [ ] 4.1 Rebase `CardControls`, `RemoteFocusScope`, `RemoteKeyboard`, source-focus recovery, and native modal adapters on the official controls; verify TV direction movement, confirm editing, Back/Escape dismissal, disabled recovery, and single-focus ownership.
- [x] 4.2 Rebase `CinemaButton`, `CinemaSlider`, `CinemaSelect`, `CinemaControls`, `CinemaStage`, episode controls, and cinema semantic tokens on the official token/state rules; verify media identity, preview/apply/cancel, buffering/pending, and readable names remain product-owned.
- [x] 4.3 Rebase `Cover`, `PosterCard`, `ContinueCard`, `RankingCard`, `SeasonChoice`, `DateChoice`, `RadarTable`, `SettingsRow`, `ActionRow`, and navigation combinations without changing business state owners; verify existing fixtures and source-identity/focus-return tests pass.
- [x] 4.4 Update extension API docs and coverage matrix to distinguish official primitives from red-product combinations; verify no extension exposes arbitrary base-control styling or imports app/network/storage code.

## 5. Page and host migration

- [x] 5.1 Reflow desktop and harness shell, title bar, rail, settings, search, dialogs, and content pages to official dimensions and typography; verify 1180×780 and 1440×1000 light/dark screenshots show no old geometry assumptions.
- [ ] 5.2 Reflow TV shell, navigation, grids, detail, settings, and playback around official sizes plus red-product remote compositions; verify 960×540 logical layout, safe area, 100/130/200% text, DPAD, IME, and native modal focus on the API34 emulator.
- [ ] 5.3 Run real-data desktop flow checks for search, discovery, detail, rankings, calendar, account, library, and settings; verify data, navigation, persistence, failure, retry, and source restoration are unchanged.
- [x] 5.4 Run the real-data TV flow checks for search→detail→playback→return and account/library/settings actions; verify remote focus, media session, pending/error states, and physical-TV limitations are recorded separately.
- [x] 5.5 Update `feature-ledger.md`, feature ledger, and affected OpenSpec handoffs with source, platform, host, command, evidence path, and unverified boundaries; verify no headless or fixture result is reported as real-host acceptance.

## 6. Integration and delivery checks

- [x] 6.1 Run `pnpm design:codegen --check`, Web `pnpm ui:test`, and regular target check/build suites; verify no generated drift, skipped product layout, or unexplained app-owned regression remains. Official basic-control probes run on dependency upgrades rather than as routine UI tests. Note: on NSH 0.9.0 the headless behavior suites (`Business`/`Shared*`) pass, but every Web host (`ui:preview`, `ui:test --target web`) fails to build because `nsh-testing 0.9.0` fails to compile for wasm32 (`Screen::chain` is gated to non-wasm). Worked around by pinning the crates.io `nsh-*` set to the unreleased upstream fix (`4a665bc`, #5115); `ui:preview` starts and serves HTTP 200, and the reruns pass: `ui:test` 83 tests (39 passed, 0 failed, 44 skipped; desktop 71 and tv 57 screenshots, `failures: []`), native `pnpm test --target desktop` 118 passed/0 failed, `--target tv` 103 passed/0 failed. These ran as separate commands because a single `pnpm verify` ran out of memory on this 11 GiB machine. After rebasing onto `master` (`bdc9b78`, which had rewritten `Calendar`/`Rankings` and removed the `Radar` page) the same gates were re-run: `fmt:check`/`lint`/`check`/`build` exited 0, `pnpm test:tooling` 261 (259 passed, 0 failed, 2 skipped), `ui:test` exited 0 (83 tests: 39 passed, 0 failed, 44 skipped), `pnpm test --target desktop` exited 0 (240 tests: 117 passed, 0 failed, 123 skipped). The `--target tv` re-run first aborted at compile because the concurrent untracked `services/status/src/evidence.rs` reads `u64` columns (`r.get(1)`/`r.get(10)`) that do not implement `FromSql` (`error[E0277]`, exit 1); once that unrelated change compiled, the re-run passed: `196 tests: 103 passed, 0 failed, 93 skipped` (exit 0), matching the pre-rebase run. See `compatibility.md`.
- [x] 6.2 Run `pnpm verify` and `pnpm security` after all dependency and theme changes; verify any pre-existing failures are reproduced on the clean baseline and documented rather than hidden. Note: `pnpm verify` has an exit-0 record (`0.1.9` build 10) and every stage of it is green on the final tree, but it was not re-run as a single command after the hand-written component migration — those stages were re-run separately (see 6.1) because one `pnpm verify` exhausted this host's memory; `pnpm security`'s Rust `cargo deny` passes but its JS `pnpm audit --audit-level moderate` step exits 1 on 3 moderate `css-what` advisories under `apps/site > astro > svgo` (`pnpm-lock.yaml` unchanged, so unrelated to this change), documented in `feature-ledger.md`.
- [x] 6.3 Perform a final review of the official API lock, third-party notices, `DESIGN.md`, package docs, and OpenSpec task/spec consistency; verify the change is ready for a focused commit and does not include unrelated dirty files.

- [x] 6.4 Consolidate routine UI work to Web `ui:preview` and `ui:test`, remove duplicate icon resources and command chains, retain app-owned combination tests and targeted native acceptance, and verify the new preview and both product layouts.

- [x] 6.5 Consolidate development aliases: real-data Web preview uses `ui:preview --data live`, native development uses `dev --target desktop|tv --data live|fixture`, and `dev:api` stays standalone. Verify argument rejection, both Web data modes, real-core Origin and unexpected-exit cleanup; native input/media acceptance remains separate.

## Workflow follow-up

- [ ] Remove the temporary wasm32 pin once NSH ships a release carrying the fix (#5115, commit `4a665bc`). Removal is: confirm the fix is an ancestor of the new release tag (per `ENGINEERING.md`), move `.nsh-version` past 0.9.0, delete the `wasmFixes` row in `tooling/src/nsh-pin.mjs` and its guard test, re-run `pnpm deps:pin` (the config falls back to tag pinning) and regenerate `Cargo.lock` / `fuzz/Cargo.lock`, then drop the "wasm32 缺陷与临时 pin" section in `compatibility.md` and lift the Web-host block noted in 6.1/5.5. Recorded in `compatibility.md`.
- Track official component and real-service failures separately; continue every independent implementation and validation task. A blocked subtask does not block the whole migration, and its original acceptance criteria remain required before archive.
- Archive the change only after implementation, review, required checks, and real-host evidence satisfy the repository's engineering rules.
- Keep the compatibility spike blocker visible if the user-selected NSH release does not support the pinned official library; do not claim full adoption until that gate passes.
