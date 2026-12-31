# Tooling

`tooling/xtask` is the single engineering entry point for the product workspace; run it as
`cargo xtask <command>`. The default `xtask` binary is a lightweight router for checks and
static repository work. Commands that need UI, TV, device, live or release code are delegated to the
separate `xtask-host` package, so those dependencies are not linked into every local check. Node and
pnpm are isolated to `apps/site` and the status Web UI test.

Task scheduling defaults to the `balanced` profile and the Cargo alias keeps the runner's cold-start build at two jobs. Use `cargo xtask --profile low-memory <command>` on a constrained machine, `--profile throughput` on a dedicated CI runner, or `--jobs N` for an explicit task limit. `verify --plan` is handled by the lightweight router and prints the stages and resource classes without starting them.

Official toolchains come first: `nsh check`/`build`/`test` own TSX diagnostics and behavior tests,
`cargo fmt`/`clippy`/`test` own Rust, and no Oxlint or `cargo-nextest` is installed. `dprint` remains
only because NSH has no official formatting command; its version and digest are pinned in
`tooling/tools.json` alongside the other tools Cargo and NSH do not provide.

Product behavior belongs in `*.test.tsx`; add a script only for build or release work, real I/O
that a test stub cannot provide (images, sockets, media), or device and host orchestration.

## Everyday commands

| Command                                                                   | What it does                                                                                                          |
| ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `cargo xtask setup`, `doctor`, `prepare`                                  | Prepare targets, report missing or mismatched tools, or only write runtime configuration.                             |
| `cargo xtask tools install`, `tools version <name>`, `tools path <name>`  | Install, read or locate a pinned tool from `tooling/tools.json`.                                                      |
| `cargo xtask fmt [--check]`, `lint`                                       | dprint + rustfmt, package boundaries and agent contract checks; `nsh check` covers TSX.                               |
| `cargo xtask check`, `build`, `test`                                      | Clippy, NSH check/build and the Rust/TSX suites; `test --target` is target-only and `test --rust` is workspace Rust.  |
| `cargo xtask test --rust`                                                 | Run only the Rust workspace suites.                                                                                   |
| `cargo xtask verify [--quick]`, `verify --all`, `verify --plan`           | Repository quality gate; `--plan` prints stages, `--all` adds the isolated site and status Web suites.                |
| `cargo xtask security`                                                    | Runs `cargo deny --locked --config tooling/deny.toml check`.                                                          |
| `cargo xtask coverage ui`, `coverage rust`                                | Collect UI or Rust coverage and JUnit reports.                                                                        |
| `cargo xtask codegen [--check]`                                           | Regenerate or verify the OpenAPI and TypeScript contract files.                                                       |
| `cargo xtask deps check`                                                  | Validate the Cargo and NSH lockfiles.                                                                                 |
| `cargo xtask i18n sync`, `i18n check`                                     | Sync the canonical locale catalogs or verify parity, app copies and untranslated copy.                                |
| `cargo xtask fuzz`                                                        | Run a bounded fuzz smoke test.                                                                                        |
| `cargo xtask ci jobs`, `ci gate`                                          | Compute CI scope outputs or evaluate the required job against them.                                                   |
| `cargo xtask hooks install`, `hooks check`, `hooks run`                   | Manage and run the read-only Git hooks (`pre-commit`, `commit-msg`, `pre-push`).                                      |
| `cargo xtask workflows --check`                                           | Validate workflow permissions, action pins, node-free product jobs and version drift.                                 |
| `cargo xtask dev --target desktop`, `dev --target tv`                     | Start the real bundled Rust core or the TV host in development mode.                                                  |
| `cargo xtask api`                                                         | Start the loopback Rust API.                                                                                          |
| `cargo xtask ui preview`, `ui test`, `ui capture`                         | Web UI preview (TV remote overlay on TV switch), headless suites, or explicit Web captures against the real Rust API. |
| `cargo xtask package --target desktop`, `package --target tv [--preview]` | Package a desktop or TV release; Windows previews use the isolated preview identity.                                  |

## xtask modules

| Module                                                       | Responsibility                                                                                     |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| `cli.rs`, `main.rs`, `verify_plan.rs`                        | clap command surface, lightweight dispatch, scheduling profile and verify planning.                |
| `process.rs`, `executor.rs`, `scheduler.rs`                  | Workspace context, process execution, cancellation and resource-aware task scheduling.             |
| `tool_manifest.rs`                                           | Lightweight parsing and validation of the pinned tool manifest.                                    |
| `tooling/xtask-host/src/tools.rs`, `doctor.rs`               | Pinned tool manifest, installation, version checks and `doctor` reports.                           |
| `format.rs`, `lint.rs`, `boundaries.rs`, `agent_contract.rs` | Formatting, import boundaries and repository contract checks; `nsh check` owns TSX diagnostics.    |
| `design_tokens.rs`                                           | Theme token and product surface rules.                                                             |
| `deps.rs`, `codegen.rs`                                      | Cargo/NSH lockfile policy and OpenAPI/TypeScript contract generation.                              |
| `i18n.rs`                                                    | Locale catalog parsing, sync/check across apps and the hardcoded Chinese scan.                     |
| `tooling/xtask-host/src/build.rs`                            | `check`, `build`, `test`, `coverage`, `verify`, `security` orchestration.                          |
| `ci.rs`, `workflows.rs`                                      | CI path classification, required gate evaluation and workflow invariants.                          |
| `hooks.rs`                                                   | Managed Git hooks; validation is read-only and never rewrites the index or worktree.               |
| `tooling/xtask-host/src/{dev,ui,hosts,fixtures}.rs`          | Development hosts, Web UI suites, host suites and boundary fixtures.                               |
| `tooling/xtask-host/src/live.rs`, `live/`                    | Real anonymous upstream discovery/history hosts and the Rust browser wrapper.                      |
| `tooling/xtask-host/src/tv.rs`, `tv/`                        | Android TV environment, emulator, host and device acceptance suites.                               |
| `tooling/xtask-host/src/release.rs`                          | Version sync, metadata, release records, update manifests, archive/installer checks and packaging. |
| `tooling/xtask-host/src/main.rs`                             | Heavy host runner; it imports the lightweight core modules and owns the heavy command graph.       |

## Release and updates

| Command                                                                                        | What it does                                                                                         |
| ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `cargo xtask release check`, `release sync`, `release version`                                 | Validate or synchronize `product-version.json` with every app manifest; print a release field.       |
| `cargo xtask release metadata`, `release record`, `release candidate`, `release verify-record` | Build and verify release records, checksums and candidate descriptors.                               |
| `cargo xtask release notes --file <path>`                                                      | Validate the single git-cliff Markdown artifact (size and user-facing structure).                    |
| `cargo xtask release desktop`, `release tv`, `release verify`                                  | Build signed update manifests and verify desktop/TV release assets.                                  |
| `cargo xtask release verify-archive`, `release stage-installer`                                | Check the staged desktop archive shape and recompile the Windows installer with localized languages. |

## Fixtures

Product pages and the `ui test` suites read the real upstream through the Rust API. Fixtures are
read-only unless a suite explicitly exercises a writer; they cover failure, extreme, race and
host-boundary cases, never stand in for a passing real flow. The fixture server and browsing,
calendar, rankings, seasons and player fixtures live in `tooling/xtask/src/fixtures/`.

`apps/harness/native` anchors NSH acceptance hosts to the workspace Cargo lock. Generated UI
projects reuse that assembly and `apps/harness/target`; the empty registry adds no business API.

## Reusing local and CI work

`ui test` batches generated `*.test.tsx` paths by product and host. Desktop/TV each use one
headless `nsh test` invocation. Standalone Mobile uses two invocations instead of three:
`SharedBusiness` runs once headless, while `Pages` and `LocalizationEn` share one Web run.
When Mobile runs alongside Desktop/TV, the existing `SharedCore` covers pure business state
and Mobile only needs the Web group; shared suites are not registered twice. `ui capture`
continues to use one Web invocation per product and forwards the selected browser.
Suite registration, selection and screenshot paths are unchanged. Each group receives
`--filter`; only headless groups receive `--jobs`. Test manifests retain per-suite host/input
and result records. A failed combined run conservatively marks only its group's suites as
not passed and records the product, affected suite names and process error; another group's
successful result is preserved. NSH's inherited output provides test diagnostics.
Capture keeps screenshots and its manifest even when the combined command fails.

The isolated site stage of `verify --all` reuses `apps/site/node_modules` only when the local
`node_modules/.xtask-site-dependencies` marker matches and pnpm's `.modules.yaml` and `.pnpm`
directory are present. The SHA-256 marker binds the exact `package.json` and `pnpm-lock.yaml`
bytes, actual Node/pnpm versions, OS/architecture, marker schema and strict install flags.
A first run, missing/corrupt marker, dependency change or toolchain change runs
`pnpm install --frozen-lockfile --ignore-scripts`. The old marker is removed before installation
and a new marker is published atomically only after success. It is local ignored state, not a
lockfile replacement or an integrity audit of manually modified dependencies; delete the marker
to force reinstallation. Release fetching, check, test and build always run. Node/pnpm stay in
the isolated site/status workflows, not product workspaces.

CI caches downloads independently of that local marker:

- Site caches the pnpm store by OS, architecture, pinned pnpm version, Node version file and
  lockfile; every run still performs the frozen, script-disabled install and all site gates.
- `setup-tv` caches Gradle's user-home wrapper and caches keyed by OS/architecture, Gradle JDK
  and Android Gradle/wrapper/verification inputs, not project outputs. Wrapper SHA-256 and
  strict dependency verification remain enabled. JDK distributions and the NSH Android runtime
  remain owned by setup-java and the official NSH action; pinned SDK/NDK provisioning is unchanged.
- Mobile CI caches only LLVM apt `.deb` downloads, keyed by runner image/architecture and
  package set. It never restores `/usr` or dpkg state: apt still refreshes signed indexes,
  resolves and verifies packages and installs them. The wasm target and platform gates remain.
  Cache misses or evictions affect reuse, not which checks run.

## Host and device acceptance

These commands need a real platform host or device. They are not replaced by headless tests;
they record the platform-specific evidence that headless cannot.

| Command                                                                                | What it proves                                                                                                        |
| -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `cargo xtask tv env`                                                                   | Print the pinned JDK, Gradle JDK, Android SDK/NDK, Rust targets and app/APK names.                                    |
| `cargo xtask tv emulator`                                                              | Run the packaged APK emulator acceptance gate on one ready Android TV AVD.                                            |
| `cargo xtask tv browsing`, `calendar`, `startup`, `business`, `updates`                | Run one TV host suite; `calendar-remote`, `rankings` and `seasons` cover the isolated Java adapter.                   |
| `cargo xtask host titlebar`, `smoke`                                                   | Native macOS title-bar suite and real desktop entry smoke.                                                            |
| `cargo xtask host live-discovery`, `live-history`, `live-playback`                     | Real anonymous upstream reads/persistence and playback restart/resume through the production Rust API (macos or web). |
| `cargo xtask host rankings`, `detail-extras`, `seasons`, `player`, `controls`, `media` | Rankings, detail extras, seasons, player shell/controls and generated-media decoder suites.                           |

Examples: `cargo xtask tv emulator`, `cargo xtask tv browsing player`,
`cargo xtask tv calendar focus`, `cargo xtask tv startup remote`,
`cargo xtask tv business settings`.

## Rule of thumb

- `nsh test` is headless unless `--target` selects a host. The `shared`/`native` declaration
  modes select ownership, not the renderer. Keep simulated lifecycle, audio and focus cases
  in shared suites; explicit host suites add only observations that need the real platform.
- `ui.rs` generates target-independent `SharedCore` once per invocation, including
  single-target runs. Pure package regressions in `packages/app/test/business` run once inside
  `SharedCore` instead of per-product shared suites; `apps/harness/App.test.tsx` keeps only the
  acceptance host entry smoke. Product-specific compositions still run for each selected layout.
  Register nested suites through their owner only, without repeating them in app entries.
- A test that can run as `*.test.tsx` belongs in `apps/*/App.test.tsx` or `ui test`, not in a new
  script.
- A script that only writes a temporary entry and calls `nsh test` is a wrapper, not coverage;
  register the suite instead.
- Keep a script only when it owns a process, device, real network/media fixture, or screenshots
  that `nsh test` cannot produce by itself.
- Page and visual suites start the real Rust API and read the real upstream. Use `network` stubs
  only for failure, extreme, race or other states real upstream cannot produce reliably; use a
  live server when the test needs real image decoding, sockets, byte ranges, timing or a platform
  host.
