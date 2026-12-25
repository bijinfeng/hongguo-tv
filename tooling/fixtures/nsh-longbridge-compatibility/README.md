# Official compatibility probe

Uses the unchanged official Button, Input, Select and Dialog with the NSH version
in the repository's `.nsh-version`. This is a build probe, not a product route.
The directory keeps its historical `nsh-longbridge` path; the dependency is now
`nsh-ui` from `native-shell/nsh-ui`.

From this directory, run `nsh check` and `nsh build`. The CLI generates `.nsh/types`
and the dependency lock. Source and results are recorded in the active OpenSpec
change's `compatibility.md`; generated `.nsh/` contents are ignored.

`nsh test Focus.test.tsx` separately checks the unchanged official alert's initial
Cancel focus and the menu's return focus. Both are positive requirements, not
expected-failure tests or skipped checks. The NSH 0.8.0 baseline failed both; the pinned
library's Cargo manifest documents that its own gallery uses an unpublished NSH
focus fix. Current-version results belong in `compatibility.md`; successful
compilation does not satisfy this behavioral gate.

`nsh test NativeFocus.test.tsx --target android` checks the focus requirements on
the pinned API34 emulator, using the actual device's platform and clock.

`nsh test DisabledSelect.test.tsx` and the same command with `--target android`
check that disabling an already opened official Select prevents stale item
activation from changing its controlled value. The fixture disables it in the
official `onOpen` lifecycle, without a timer, styles or business adapters. Results
belong in the change's `compatibility.md`; keep the positive requirements failing
until the official release satisfies them.

`nsh test TableFocus.test.tsx --target web` checks that Enter activates an official
Button after focus moves away from an official DataTable. The NSH 0.8.0 baseline
activated the previous table row. This isolates the radar return failure without
app navigation, services or business adapters; native platforms are not covered.
