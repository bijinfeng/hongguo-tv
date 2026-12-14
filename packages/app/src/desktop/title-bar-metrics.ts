/**
 * The window's own title bar height. `apps/desktop/nsh.json` sets the same value as the window's
 * `titleBar.height`, so the system's controls are centred in this row and the first frame already
 * has no system title bar; both numbers must change together.
 *
 * The bar is one control row tall (48) rather than a page header: 32-point search plus 8 above and
 * below. `TitleBar` applies `titleBar.controlsOffset` only on macOS, pinning its controls to `16`
 * from the left (the rail's own gutter) and `17` from the top (where the 14-point buttons center in
 * this row), so the corner reads even and the controls' left edge sits on the rail's axis.
 *
 * Kept free of UI imports so the Web test entry can read it without pulling native modules.
 */
export const TITLE_BAR_HEIGHT = 48;
