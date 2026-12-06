/**
 * The window's own title bar height. `apps/desktop/nsh.json` sets the same value as the window's
 * `titleBar.height`, so the system's controls are centred in this row and the first frame already
 * has no system title bar; both numbers must change together.
 *
 * Kept free of UI imports so the Web test entry can read it without pulling native modules.
 */
export const TITLE_BAR_HEIGHT = 64;
