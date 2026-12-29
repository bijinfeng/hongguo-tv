# UI package rules

Read this package's [README](README.md), the relevant root [DESIGN](../../DESIGN.md) sections, [FEATURES](../../docs/FEATURES.md), and use the `nsh` / `nsh-design-guides` skills. Consumers import neutral primitives from the package root and target-owned controls from the concrete Desktop, TV or Mobile entry. Internal modules import their owner directly, never a package entry; the neutral root must not import or re-export a target owner.

What automation does not own: share neutral primitives and genuinely identical behavior, not whole interaction patterns. Desktop hover/keyboard, TV remote focus/editing and Mobile touch/sheets belong to their target owners; do not preserve a universal API by adding product flags or reading `UiTarget` in neutral controls. Shared APIs describe values, events or actual host capabilities, not product identity. UI owns no business requests, persistent settings, account or media state.

Preserve semantics when separating presenters: keep one actionable root, accessible names/states, cancellation and valid source restoration. Retain `CardControls`, `SourceFocus` and `FocusedRemovalRoot` where their behavior is needed, not as unconditional cross-target wrappers. A behavior change needs the preview page, a regression test, and the host evidence the Web host cannot prove.

Imports, icons, official-component re-exports and layout tokens are checked by `tooling/xtask/src/product_rules.rs`, `tooling/xtask/src/boundaries.rs` and the layout contract; do not restate those rules here.
