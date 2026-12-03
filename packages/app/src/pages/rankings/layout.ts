/**
 * The row focus-ring safe area: `outline-2` plus `outline-offset-4` needs 6 outside the control,
 * kept at 8 for rounding. Rows carry it as their own leading/trailing gutter, so a focused row's
 * outline stays inside the scroller without pushing the hairline inboard of the hero.
 */
export const RANKING_ROW_SAFE = 8;
