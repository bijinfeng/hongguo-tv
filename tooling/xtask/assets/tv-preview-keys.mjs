const stop = 'button, a[href], :is([role="button"], [role="link"])[tabindex]';
const dialog = '[role="dialog"], [role="alertdialog"]';
const ownsArrows =
  'input, textarea, select, [contenteditable], [role="combobox"], [role="listbox"], [role="menu"], [role="slider"], [role="tablist"], [role="radiogroup"]';
const directions = {
  ArrowUp: ['top', 'bottom', 'left', 'right', -1],
  ArrowDown: ['bottom', 'top', 'left', 'right', 1],
  ArrowLeft: ['left', 'right', 'top', 'bottom', -1],
  ArrowRight: ['right', 'left', 'top', 'bottom', 1],
};

function outsideScrollLane(candidate, bounds, current, surface) {
  for (
    let parent = candidate.parentElement;
    parent && parent !== surface;
    parent = parent.parentElement
  ) {
    if (parent.contains(current)) break;
    const { overflowX, overflowY } = getComputedStyle(parent);
    const canScrollX = /auto|scroll/.test(overflowX);
    const canScrollY = /auto|scroll/.test(overflowY);
    if (!canScrollX && !canScrollY) continue;
    const view = parent.getBoundingClientRect();
    if (canScrollX && (bounds.left >= view.right || bounds.right <= view.left)) return true;
    if (canScrollY && (bounds.top >= view.bottom || bounds.bottom <= view.top)) return true;
  }
  return false;
}

function revealFocus(next) {
  next.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
  const style = getComputedStyle(next);
  const reserve = parseFloat(style.outlineWidth) + Math.max(0, parseFloat(style.outlineOffset));
  if (!reserve) return;
  const bounds = next.getBoundingClientRect();
  for (let parent = next.parentElement; parent; parent = parent.parentElement) {
    if (parent.scrollHeight <= parent.clientHeight) continue;
    if (!/auto|scroll/.test(getComputedStyle(parent).overflowY)) continue;
    const viewport = parent.getBoundingClientRect();
    if (bounds.bottom + reserve > viewport.bottom)
      parent.scrollTop += bounds.bottom + reserve - viewport.bottom;
    else if (bounds.top - reserve < viewport.top)
      parent.scrollTop += bounds.top - reserve - viewport.top;
    break;
  }
}

/** The TV preview moves between visible controls before NSH's window scroll handler. */
export function createHost() {
  document.addEventListener('keydown', (event) => {
    const direction = directions[event.key];
    if (
      !direction ||
      event.defaultPrevented ||
      event.isComposing ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    )
      return;

    const current = event.composedPath()[0];
    if (!(current instanceof HTMLElement) || !current.matches(stop) || current.closest(ownsArrows))
      return;
    const app = current.closest('[data-testid="app-tv"]');
    if (!app) return;
    const overlay = current.closest(dialog);
    const surface = overlay ?? app;
    const continuationLane =
      event.key === 'ArrowRight'
        ? current.closest('[data-testid="home-catalog-shelf"]')
        : event.key === 'ArrowDown'
          ? current.closest('[data-testid="category-results"], [data-testid="ranking-results"]')
          : null;
    const [far, near, crossStart, crossEnd, sign] = direction;
    const from = current.getBoundingClientRect();
    let next;
    let bestLane = Infinity;
    let bestDistance = Infinity;
    for (const candidate of (continuationLane ?? surface).querySelectorAll(stop)) {
      if (
        candidate === current ||
        candidate.closest('[inert], [aria-hidden="true"], :disabled, [aria-disabled="true"]')
      )
        continue;
      if (
        !candidate.getClientRects().length ||
        getComputedStyle(candidate).visibility !== 'visible'
      )
        continue;
      if (candidate.closest(dialog) !== overlay || candidate.closest(ownsArrows)) continue;
      const bounds = candidate.getBoundingClientRect();
      const gap = sign * (bounds[near] - from[far]);
      if (gap < -1 || !bounds.width || !bounds.height) continue;
      if (outsideScrollLane(candidate, bounds, current, surface)) continue;
      const lane =
        bounds[crossStart] < from[crossEnd] && bounds[crossEnd] > from[crossStart] ? 0 : 1;
      const offset =
        Math.abs(bounds[crossStart] + bounds[crossEnd] - from[crossStart] - from[crossEnd]) / 2;
      const distance = Math.max(0, gap) + (lane ? offset * 2 : offset / 1000);
      if (lane > bestLane || (lane === bestLane && distance >= bestDistance)) continue;
      next = candidate;
      bestLane = lane;
      bestDistance = distance;
    }
    if (!next) {
      if (continuationLane) {
        event.preventDefault();
        event.stopPropagation();
      }
      return;
    }
    next.focus({ preventScroll: true });
    if (document.activeElement !== next) return;
    event.preventDefault();
    event.stopPropagation();
    revealFocus(next);
  });
  return { call() {} };
}
