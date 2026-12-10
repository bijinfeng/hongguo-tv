# UI package rules

Read this package's [README](README.md), the relevant root [DESIGN](../../DESIGN.md) sections, [component-design](../../docs/design/component-design.md), and use the `nsh` / `nsh-design-guides` skills. Import from the package root; internal modules import their owner directly, never the package entry.

What automation does not own: adapt only at real input and host boundaries; keep one shared API for desktop and TV; do not add business requests, persistent settings, account or media state. A behavior change needs the preview page, a regression test, and the host evidence the Web host cannot prove. Keep `CardControls`, `SourceFocus` and `FocusedRemovalRoot` semantics and their host regressions.

Imports, icons, official-component re-exports and layout tokens are checked by `tooling/test/ui-package.test.mjs`, `tooling/src/boundaries.mjs` and the layout contract; do not restate those rules here.
