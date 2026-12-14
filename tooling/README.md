# Tooling

`tooling/src` contains the Node entry points and shared helpers behind `pnpm` commands. Product
behavior belongs in `*.test.tsx`; a Node entry is justified only for build/release work, real
I/O that a test stub cannot provide (images, sockets, media), or device/host orchestration.

New manual entries must be listed here. `tooling/test/tooling-inventory.test.mjs` fails when a
`tooling/src/*.mjs` file is missing from this page, when this page names a file that no longer
exists, or when a `package.json` script points at a missing entry.

## Everyday commands

| Command                                                                                        | Entry                             | What it does                                                                                                                                                                                                                  |
| ---------------------------------------------------------------------------------------------- | --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm setup:workspace`, `doctor`, `check`, `build`, `test`, `fmt`, `lint`, `verify`, `package` | `cli.mjs`                         | Dispatches workspace setup, Rust/NSH checks, builds, tests, formatting, release gates and packaging.                                                                                                                          |
| `pnpm dev`, `pnpm dev:api`, previews                                                           | `dev.mjs`                         | Starts the loopback Rust API, native host or development-only fixture preview. Fixture mode is not acceptance evidence.                                                                                                       |
| `pnpm ui:test`, `pnpm ui:preview`                                                              | `ui-components.mjs`, `ui-web.mjs` | Parses target/filter/browser options, generates one NSH project per product, and runs the shared suites (headless) or screenshot suites (Web). `ui-web.mjs` also owns the local fixture proxy and `pageEntry`/`previewEntry`. |
| `pnpm coverage:ui`                                                                             | `ui-coverage.mjs`                 | Runs each app entry with coverage and JUnit output and requires both reports.                                                                                                                                                 |
| `pnpm codegen`, `pnpm design:codegen`                                                          | `codegen.mjs`                     | Generates the typed core client and `tokens.generated.ts` from their sources.                                                                                                                                                 |
| `pnpm fuzz`                                                                                    | `cli.mjs`                         | Runs the core fuzz targets.                                                                                                                                                                                                   |

## Repository gates

| Entry                | What it does                                                                                                   |
| -------------------- | -------------------------------------------------------------------------------------------------------------- |
| `agent-contract.mjs` | Checks docs links, app manifests, single-test-entry rules, forbidden dependencies and tracked generated paths. |
| `boundaries.mjs`     | Enforce package/target import boundaries and the path-to-target ownership table.                               |
| `ci-paths.mjs`       | Decides which CI jobs a changed path can reach.                                                                |
| `nsh-pin.mjs`        | Pins the crates.io `nsh-*` set to one upstream revision.                                                       |
| `lefthook.mjs`       | Runs Lefthook without its implicit stash and dispatches the whole-tree `hooks:check` gate.                     |
| `process.mjs`        | Shared process spawning, cancellable acceptance commands, and the Web/WASM toolchain environment.              |

## Release and updates

| Entry                    | What it does                                                                                                                                              |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `release.mjs`            | Release metadata, tag checks, artifact records and publication verification.                                                                              |
| `update-manifest.mjs`    | Build and verify update manifests and the desktop archive shape the updater stages.                                                                       |
| `windows-installer.mjs`  | Stages the NSH Inno Setup output as a release installer and verifies its identity: `node tooling/src/windows-installer.mjs --out DIR --destination FILE`. |
| `host-suite.mjs updates` | Runs the real macOS updater flows on a native host.                                                                                                       |
| `tv-updates.mjs`         | Runs the TV APK update/install flows on the pinned emulator and restores device state.                                                                    |
| `tv-host.mjs`            | Resolve the TV host environment, enforce strict Gradle verification, select one ready AVD, and run the packaged APK emulator gate.                        |
| `tv-preview-keys.mjs`    | Web-host key mapping for the TV preview.                                                                                                                  |

## Fixtures

Fixtures are read-only unless a suite explicitly exercises a writer. They never contact a real
account, source or player.

| Entry                                                                                         | What it serves                                                                                                                                                                                       |
| --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `browsing-fixture.mjs`, `calendar-fixture.mjs`, `rankings-fixture.mjs`, `seasons-fixture.mjs` | JSON/media fixtures for the shared pages and host suites. `browsing-fixture.mjs` also owns actor/detail edge responses; `rankings-fixture.mjs` owns the Web visual fixture's detail recovery faults. |
| `player-fixture.mjs`                                                                          | Original media bytes and explicit playback stubs for decoder/input acceptance.                                                                                                                       |
| `fixture-server.mjs`                                                                          | Loopback server lifecycle and the shared cover images.                                                                                                                                               |

## Host and device acceptance

These commands need a real platform host or device. They are not replaced by headless tests;
they record the platform-specific evidence that headless cannot.

| Command / entry                                                             | What it proves                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm test:tv <suite>`                                                      | Runs one TV host suite without running the others. Suites are `emulator`, `browsing` (optional `player`/`suggestions`/`category`), `components`, `calendar` (optional `all`/`live`/`focus`), `startup` (optional `host`/`remote`), `business` (optional `playback`/`settings`), `retry`, and `updates`. The dispatcher is `tv-host.mjs`; the suites are `tv-browsing.mjs`, `tv-components-native.mjs`, `calendar-tv-host.mjs`, `native-startup-host.mjs`, `tv-native-business.mjs`, and `tv-updates.mjs`. |
| `calendar-tv-remote.mjs`, `rankings-tv-remote.mjs`, `seasons-tv-remote.mjs` | Run the isolated production Java adapter against catalog fixtures on the TV host.                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `host-suite.mjs titlebar`                                                   | Runs the native title-bar suite on a real macOS window at the recorded sizes/appearances.                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `host-suite.mjs smoke`                                                      | Opens the real desktop entry on macOS; refuses to run without an explicit host-private-data acknowledgement.                                                                                                                                                                                                                                                                                                                                                                                              |
| `live-discovery-host.mjs`, `live-history-host.mjs`                          | Real anonymous upstream reads/persistence through the production Rust API. Never substituted with fixtures.                                                                                                                                                                                                                                                                                                                                                                                               |
| `live-browser-wrapper.mjs`, `dev.mjs`                                       | Browser origin setup for live Web runs; `dev.mjs` also owns best-effort cleanup of every owned host process.                                                                                                                                                                                                                                                                                                                                                                                              |
| `host-suite.mjs rankings/detail-extras/seasons/player/controls/media`       | Rankings, detail extras, seasons, player shell/controls and generated-media decoder suites on their real Web/macOS/TV hosts.                                                                                                                                                                                                                                                                                                                                                                              |

Examples: `pnpm test:tv emulator`, `pnpm test:tv browsing player`, `pnpm test:tv calendar focus`,
`pnpm test:tv startup remote`, `pnpm test:tv business settings`.

## Shared host scaffolding and historical entries

`host-suite.mjs` is the shared runner and the dispatch point for fixture-backed page/player host
suites. Its subcommand selects the suite; the host and flags follow as before.

## Rule of thumb

- A test that can run as `*.test.tsx` belongs in `apps/*/App.test.tsx` or `ui:test`, not in a new
  Node wrapper.
- A Node script that only writes a temporary entry and calls `nsh test` is a wrapper, not
  coverage; register the suite instead.
- Keep a Node entry only when it owns a process, device, real network/media fixture, or
  screenshots that `nsh test` cannot produce by itself.
- Prefer `network` stubs in tests. Use a live server only when the test needs real image decoding,
  sockets, byte ranges, timing or a real platform host.
