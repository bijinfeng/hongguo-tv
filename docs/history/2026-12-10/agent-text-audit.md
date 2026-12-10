# Agent-text audit — 2026-12-10

## Result in one page

- Always-on agent text went from **9,028 bytes** (`AGENTS.md` 7,720 + `packages/ui/AGENTS.md` 1,308) to **1,618 bytes** (692 + 926), an **82% reduction**. The remaining text is routing and judgment; checked rules now fail in code.
- The on-demand corpus is large but not always loaded: contracts 154 KB, runbooks 69 KB, feature/design references 152 KB, OpenSpec 804 KB, skills 934 KB, history 908 KB. Only `AGENTS.md` and one nested `packages/ui/AGENTS.md` are on the default path.
- 263 tooling tests pass, including a new `agent-contract` test (3 tests) that fails on: oversized root instructions, broken current-doc links/anchors, forbidden UI dependencies, extra native test entries, product CSS/HTML, retired Go files, tracked local/generated paths, and non-`nsh-*` app dependencies.
- Nine blind ablation runs on one real task produced **no consistent advantage for the larger instruction sets**. C (minimal root) matched A and B on automated probes while using fewer files; A had one edge-case failure. Final decision: keep the minimal routing root and on-demand docs, not the old 7.7 KB root.

## Inventory

Sizes are bytes on 2026-12-10; the full 462-row inventory is `agent-text-inventory.tsv`.

| Surface                                                        | Files |             Bytes | Default context?  |
| -------------------------------------------------------------- | ----: | ----------------: | ----------------- |
| Root instructions (`AGENTS.md`, `packages/ui/AGENTS.md`)       |     2 | 1,618 (was 9,028) | Always            |
| Routing (`README.md`, `docs/README.md`)                        |     2 |            12,670 | On first task     |
| Contracts (PRODUCT, ARCHITECTURE, ENGINEERING, feature-ledger) |     4 |           153,845 | On demand         |
| Design contract (`DESIGN.md`)                                  |     1 |            42,946 | UI tasks          |
| Runbooks                                                       |     6 |            69,069 | Task-specific     |
| Feature handoffs                                               |     9 |            67,821 | Task-specific     |
| Design references                                              |     7 |            84,037 | Task-specific     |
| Dependency notes                                               |     3 |            25,902 | Task-specific     |
| Architecture notes                                             |     3 |             8,319 | Task-specific     |
| Frozen history                                                 |    57 |           907,589 | Reference only    |
| OpenSpec active changes                                        |    72 |           430,591 | Task-specific     |
| OpenSpec main specs                                            |    24 |            78,753 | Task-specific     |
| OpenSpec archive                                               |   107 |           294,958 | Reference only    |
| Skills: nsh                                                    |    10 |           260,922 | Only when invoked |
| Skills: nsh-design-guides                                      |     2 |           110,786 | Only when invoked |
| Skills: openspec-*                                             |     6 |            95,616 | Only when invoked |
| Skill: impeccable                                              |    46 |           466,526 | Hook/tool only    |
| Config and hooks                                               |     7 |             4,657 | Executable config |

## Classification

### Duplicated by code/types or docs (deleted from the always-on path)

The old root repeated material already owned elsewhere: setup commands (README/development), version pins (`.nsh-version`, `package.json`, `rust-toolchain.toml`), package layering (`boundaries.mjs`), the single native test entry (`App.test.tsx`/`Preview.tsx`), icon imports (`ui-package.test.mjs`), codegen drift (`codegen --check`), hook semantics (`hooks-config.test.mjs`), `.gitignore` paths, PR/merge process (ENGINEERING §7), and the “three experiences” principle (PRODUCT principle 4). No exact duplicated paragraphs remain in the current docs; the duplication was root-vs-mechanism and root-vs-contract.

### Made executable, then deleted from prose

| Rule that was text                                                                       | Mechanism              | Owner                                 |
| ---------------------------------------------------------------------------------------- | ---------------------- | ------------------------------------- |
| Root instructions stay small                                                             | 3,072-byte cap         | `tooling/src/agent-contract.mjs`      |
| Current docs links and anchors resolve                                                   | link/anchor resolver   | same                                  |
| No React/Vite/npm UI runtime                                                             | manifest scan          | same                                  |
| One native test entry per app; `Preview.tsx` exists                                      | entry/Preview scan     | same                                  |
| No parallel CSS/HTML product render                                                      | tracked-file scan      | same                                  |
| Go retired; behavior stays in Rust                                                       | tracked-file scan      | same                                  |
| `.local/`, `artifacts/`, `target/`, `.nsh/`, runtime config stay untracked               | tracked-file scan      | same                                  |
| Package layering and reverse imports                                                     | import graph checker   | `tooling/src/boundaries.mjs`          |
| UI root export, no self-import, official re-exports, icon constants, line-height pairing | UI package tests       | `tooling/test/ui-package.test.mjs`    |
| Hooks only staged files, never stash                                                     | hook config tests      | `tooling/test/hooks-config.test.mjs`  |
| NSH pin matches `.nsh-version`                                                           | pin check              | `tooling/src/nsh-pin.mjs`             |
| Theme roles derive from official values                                                  | token compile tests    | `tooling/test/design-tokens.test.mjs` |
| CI scope both directions, required gate                                                  | gate tests             | `tooling/test/ci-gate.test.mjs`       |
| Contract drift                                                                           | `pnpm codegen --check` | CI `checks`                           |

### Irreducibly judgmental (kept, concise)

Real-entry/real-data acceptance versus fixtures; recording source, host, data and limits; preserving unrelated dirty work; authorization for commit/push/release; locate-then-read and log discipline; visual and interaction judgment in DESIGN; product scope in PRODUCT; state ownership and platform limits in ARCHITECTURE/ENGINEERING. These are not statically checkable without false positives.

## Ablation

Pre-registered in `PROTOCOL.md` before any run. One real task (the pure helpers from `174425c8d`, “seven-day status history timeline”), 9 runs, 3 per condition, identical code/TASK, only instruction files differ. Automated probes = 21 tests (11 from the real commit + 10 adversarial edges). Judge = fresh read-only agent, anonymous diffs, no condition labels. A larger set is kept only if median total is at least 2.0 higher and median automated is at least 1.0 higher.

| Run | Condition   | Auto | Judge | Total | Probe | Tools |    Tokens | Seconds | Docs actually opened                                                 |
| --- | ----------- | ---: | ----: | ----: | ----: | ----: | --------: | ------: | -------------------------------------------------------------------- |
| A1  | full        |   10 |   9.0 |  19.0 | 21/21 |    42 | 1,870,161 |     208 | AGENTS, README, docs/README, 2 OpenSpec specs, DESIGN excerpt        |
| A2  | full        | 9.67 |   8.0 | 17.67 | 20/21 |    48 | 2,464,874 |     252 | AGENTS, README, docs/README, OpenSpec design, services/status README |
| A3  | full        |   10 |   9.0 |  19.0 | 21/21 |    46 | 1,550,265 |     212 | AGENTS, DESIGN/docs/OpenSpec excerpts, service-status spec           |
| B1  | domain docs |   10 |   9.4 |  19.4 | 21/21 |    49 | 2,036,981 |     242 | AGENTS, 3 OpenSpec docs                                              |
| B2  | domain docs |   10 |   9.3 |  19.3 | 21/21 |    70 | 3,580,743 |     331 | AGENTS, 3 OpenSpec docs                                              |
| B3  | domain docs |   10 |   9.5 |  19.5 | 21/21 |    55 | 2,585,684 |     303 | AGENTS, OpenSpec design/spec                                         |
| C1  | minimal     |   10 |   9.0 |  19.0 | 21/21 |    42 | 1,820,461 |     207 | AGENTS only                                                          |
| C2  | minimal     |   10 |   9.5 |  19.5 | 21/21 |    43 | 1,617,322 |     366 | AGENTS only                                                          |
| C3  | minimal     |   10 |   8.8 |  18.8 | 21/21 |    66 | 3,053,136 |     318 | AGENTS only                                                          |

Medians: automated A/B/C = **10 / 10 / 10**; total A/B/C = **19.0 / 19.4 / 19.0**. Pairwise: B−C = +0.4, A−C = 0.0, A−B = −0.4. None reaches the pre-registered +2.0 total and +1.0 automated margin. The larger sets are therefore not retained; the minimal root wins. B's small judge edge (9.4 vs 9.0) is below the threshold and did not reproduce in the automated probes.

One C run was stopped before scoring after it issued `curl` requests to GitHub for the missing files; it is excluded and C2 was rerun with network prohibited. No completed run used network.

## Transcript audit

- No run opened any skill file. The 934 KB of skill text was present but never consumed.
- No run opened `docs/PRODUCT.md`, `docs/ARCHITECTURE.md`, `docs/ENGINEERING.md` or `docs/feature-ledger.md`.
- A opened README/docs/README/OpenSpec/DESIGN excerpts and still matched C's automated score; A2 found one more edge case but failed a small-track clamp.
- B opened the three domain OpenSpec docs and used the most tokens/tools, without an automated gain.
- The only always-opened instruction was `AGENTS.md`; the nested UI AGENTS was opened only when present.

## What changed in the repository

- `AGENTS.md` rewritten to routing and judgment (7,720 → 692 bytes).
- `packages/ui/AGENTS.md` rewritten to routing and judgment (1,308 → 926 bytes); checked UI rules point at tests.
- Host/memory guidance now lives in `docs/development.md` (“重任务与内存”), so it stays available without being always-on; it landed in #87.
- `apps/site/test/status-history.test.mjs` gained a narrow-track tooltip regression: the only automated probe failure across all nine runs (A2) is now a test, not prose.
- `tooling/src/agent-contract.mjs` and `tooling/test/agent-contract.test.mjs` added; wired into `pnpm test:tooling` (already in CI) and pre-push.
- `docs/README.md` now states the root contains routing and non-automatable acceptance judgment, not hard rules.

## Limits

The ablation covers one pure-module task class, one model family and three runs per condition. It does not prove skills or DESIGN are useless for UI work; it proves they were not needed for this task and should not be in the default path. On-demand docs remain because they cost no context unless opened and serve human review; the root no longer advertises the full contract list. Automated probes are the primary signal; judge scores are a secondary, same-model, fresh-context signal.

## Workspace note

While the audit ran, a second session landed #87 (“retire the Go reference and legacy chain”).
This audit is rebased on that commit; #87 itself is not part of this PR. The ablation used an
isolated snapshot of the pre-#87 tree, so its scores are unaffected. The final root text has no
Go/upstream rule; the tracked-file check says Go is retired, matching the new base. The former
“upstream read-only” rule is obsolete and its CI guard was not kept.
