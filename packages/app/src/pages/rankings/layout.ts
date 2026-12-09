/**
 * The TV row focus-ring safe area: `outline-2` plus `outline-offset-4` needs 6 outside the control,
 * kept at 8 for rounding. The TV list is its own scroller, so each row carries that leading/trailing
 * gutter; desktop rows span the page column like the filter band above them, and the list widens by
 * the same gutter instead so a focused row's outline still stays inside it.
 */
export const RANKING_ROW_SAFE = 8;
