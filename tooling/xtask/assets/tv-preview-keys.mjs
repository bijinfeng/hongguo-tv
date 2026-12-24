const stop = 'button, a[href], :is([role="button"], [role="link"])[tabindex]';
const overlaySelector =
  '.nsh-modal, .nsh-dialog-backdrop, [role="dialog"], [role="alertdialog"]';
const ownsArrows =
  'input, textarea, select, [contenteditable], [role="combobox"], [role="listbox"], [role="menu"], [role="slider"], [role="tablist"], [role="radiogroup"]';
const surfaceSelector = '[data-testid="app-tv"], [data-testid="business-gallery"]';
const chromeSelector = '[data-testid="preview-toolbar"], [data-testid="preview-remote"]';
const directions = {
  ArrowUp: ['top', 'bottom', 'left', 'right', -1],
  ArrowDown: ['bottom', 'top', 'left', 'right', 1],
  ArrowLeft: ['left', 'right', 'top', 'bottom', -1],
  ArrowRight: ['right', 'left', 'top', 'bottom', 1],
};
const playerLabels = [
  '显示播放控制',
  '确认播放位置',
  'Show playback controls',
  'Confirm playback position',
];
const mediaCommands = {
  rewind: 'seek-back',
  forward: 'seek-forward',
  toggle: 'toggle',
  next: 'next',
};
const mediaKeys = {
  MediaPlayPause: 'toggle',
  MediaPlay: 'play',
  MediaPause: 'pause',
  MediaStop: 'pause',
  MediaTrackNext: 'next',
  MediaRewind: 'seek-back',
  MediaFastForward: 'seek-forward',
};

function displayed(element) {
  if (!(element instanceof Element) || !element.getClientRects().length) return false;
  const style = getComputedStyle(element);
  return style.display !== 'none' && style.visibility !== 'hidden';
}

function inChrome(element) {
  return !!element?.closest?.(chromeSelector);
}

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
export function createHost(player) {
  const root = player?.root;
  let remembered = null;
  let wasTv = false;

  function isTvMode() {
    return !!document.querySelector('[data-testid="preview-remote"]')
      || !!document.querySelector('[data-testid="app-tv"]');
  }

  function activeOverlay() {
    if (root) {
      for (let index = root.children.length - 1; index >= 0; index--) {
        const child = root.children[index];
        if (inChrome(child) || !displayed(child)) continue;
        if (
          child.matches('.nsh-modal, .nsh-dialog-backdrop, [role="dialog"], [role="alertdialog"]')
          || child.querySelector('.nsh-modal, .nsh-dialog-backdrop')
        ) {
          if (!child.inert && !child.closest('[inert]')) return child;
        }
      }
    }
    const overlays = [...document.querySelectorAll(overlaySelector)];
    for (let index = overlays.length - 1; index >= 0; index--) {
      const overlay = overlays[index];
      if (inChrome(overlay) || !displayed(overlay) || overlay.closest('[inert]')) continue;
      return overlay;
    }
    return null;
  }

  function visibleSurface() {
    for (const surface of document.querySelectorAll(surfaceSelector)) {
      if (inChrome(surface) || surface.closest('[inert]') || !displayed(surface)) continue;
      return surface;
    }
    return null;
  }

  function activeScope() {
    if (!isTvMode()) return null;
    return activeOverlay() ?? visibleSurface();
  }

  function enabled(element, scope) {
    if (!(element instanceof HTMLElement) || !scope?.contains(element) || inChrome(element)) return false;
    if (!element.matches(stop) || !displayed(element)) return false;
    if (
      element.closest(
        '[inert], [aria-hidden="true"], :disabled, [aria-disabled="true"], .nsh-inert',
      )
    ) {
      return false;
    }
    const bounds = element.getBoundingClientRect();
    return bounds.width > 0 && bounds.height > 0;
  }

  function firstUsable(scope) {
    for (const candidate of scope.querySelectorAll(stop)) {
      if (!enabled(candidate, scope) || candidate.closest(ownsArrows)) continue;
      return candidate;
    }
    return null;
  }

  function restoreFocus(scope = activeScope()) {
    if (!scope) return null;
    const current = document.activeElement;
    if (
      current instanceof HTMLElement
      && scope.contains(current)
      && current.closest(ownsArrows)
      && displayed(current)
    ) {
      return current;
    }
    if (enabled(current, scope)) return current;
    if (remembered && enabled(remembered, scope)) {
      remembered.focus({ preventScroll: true });
      if (document.activeElement === remembered) return remembered;
    }
    const first = firstUsable(scope);
    if (!first) return null;
    first.focus({ preventScroll: true });
    return document.activeElement === first ? first : null;
  }

  function stageAction(scope) {
    for (const candidate of scope.querySelectorAll('[role="button"]')) {
      const label = (candidate.getAttribute('aria-label') || candidate.textContent || '').trim();
      if (!playerLabels.some((known) => label.includes(known))) continue;
      if (!enabled(candidate, scope)) continue;
      return { element: candidate, label };
    }
    return null;
  }

  function sendPlayback(command) {
    player.hostEvent('player-command', command);
  }

  function pressKey(key) {
    const init = { key, code: key, bubbles: true, cancelable: true };
    window.dispatchEvent(new KeyboardEvent('keydown', init));
    window.dispatchEvent(new KeyboardEvent('keyup', init));
  }

  function move(current, directionName, scope) {
    const direction = directions[directionName];
    if (!direction) return false;
    const continuationLane =
      directionName === 'ArrowRight'
        ? current.closest('[data-testid="home-catalog-shelf"]')
        : directionName === 'ArrowDown'
          ? current.closest('[data-testid="category-results"], [data-testid="ranking-results"]')
          : null;
    const [far, near, crossStart, crossEnd, sign] = direction;
    const from = current.getBoundingClientRect();
    let next;
    let bestLane = Infinity;
    let bestDistance = Infinity;
    for (const candidate of (continuationLane ?? scope).querySelectorAll(stop)) {
      if (candidate === current || !enabled(candidate, scope)) continue;
      if (candidate.closest(ownsArrows)) continue;
      const bounds = candidate.getBoundingClientRect();
      const gap = sign * (bounds[near] - from[far]);
      if (gap < -1 || !bounds.width || !bounds.height) continue;
      if (outsideScrollLane(candidate, bounds, current, scope)) continue;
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
    if (!next) return false;
    next.focus({ preventScroll: true });
    if (document.activeElement !== next) return false;
    revealFocus(next);
    return true;
  }

  function moveDirection(directionName) {
    const scope = activeScope();
    if (!scope) return;
    const stage = stageAction(scope);
    if (stage) {
      if (directionName === 'ArrowLeft') {
        sendPlayback('preview-back');
        return;
      }
      if (directionName === 'ArrowRight') {
        sendPlayback('preview-forward');
        return;
      }
      if (directionName === 'ArrowUp' || directionName === 'ArrowDown') {
        restoreFocus(scope);
        pressKey(directionName);
      }
      return;
    }
    const before = document.activeElement;
    if (before instanceof Element && before.closest(ownsArrows)) {
      pressKey(directionName);
      return;
    }
    const current = restoreFocus(scope);
    if (!current) return;
    if (!(before instanceof HTMLElement && scope.contains(before) && enabled(before, scope))) {
      revealFocus(current);
      return;
    }
    move(current, directionName, scope);
  }

  function pressOk() {
    const scope = activeScope();
    if (!scope) return;
    const stage = stageAction(scope);
    if (stage) {
      const confirming = /确认|confirm/i.test(stage.label);
      sendPlayback(confirming ? 'confirm' : 'reveal');
      return;
    }
    const before = document.activeElement;
    if (before instanceof Element && before.closest(ownsArrows)) {
      pressKey('Enter');
      return;
    }
    const current = restoreFocus(scope);
    if (!current) return;
    if (!(before instanceof HTMLElement && scope.contains(before) && enabled(before, scope))) {
      revealFocus(current);
      return;
    }
    current.click();
  }

  function pressBack() {
    const scope = activeScope();
    if (!scope) return;
    const overlay = activeOverlay();
    if (!overlay) restoreFocus(scope);
    pressKey('Escape');
  }

  function keepRemoteInteractive() {
    const remote = document.querySelector('[data-testid="preview-remote"]');
    if (!remote) return;
    if (remote instanceof HTMLElement && remote.style.zIndex !== '1200') {
      remote.style.zIndex = '1200';
    }
    const hostRoot = remote.closest('.nsh-root') ?? root;
    for (let node = remote; node && node !== hostRoot; node = node.parentElement) {
      if (node instanceof HTMLElement && node.inert) node.inert = false;
      if (node.classList?.contains('nsh-inert')) node.classList.remove('nsh-inert');
    }
  }

  let focusFrame = 0;
  let focusForced = false;
  function scheduleFocus(force = false) {
    if (force) focusForced = true;
    if (focusFrame) return;
    focusFrame = requestAnimationFrame(() => {
      focusFrame = 0;
      const forced = focusForced;
      focusForced = false;
      keepRemoteInteractive();
      if (!isTvMode()) return;
      if (activeOverlay()) return;
      const scope = activeScope();
      if (!scope) return;
      const current = document.activeElement;
      if (!forced && current instanceof Element && inChrome(current)) return;
      if (current instanceof Element && current.closest(ownsArrows) && displayed(current)) return;
      if (current instanceof Element && scope.contains(current) && enabled(current, scope)) return;
      restoreFocus(scope);
    });
  }

  function run(action) {
    switch (action) {
      case 'up':
        moveDirection('ArrowUp');
        break;
      case 'down':
        moveDirection('ArrowDown');
        break;
      case 'left':
        moveDirection('ArrowLeft');
        break;
      case 'right':
        moveDirection('ArrowRight');
        break;
      case 'ok':
        pressOk();
        break;
      case 'back':
        pressBack();
        break;
      case 'rewind':
      case 'forward':
      case 'toggle':
      case 'next':
        sendPlayback(mediaCommands[action]);
        break;
      case 'focus':
        restoreFocus();
        break;
      default:
        break;
    }
  }

  function handle(name, args) {
    if (name !== 'preview.remote') return null;
    run(Array.isArray(args) ? args[0] : args);
    return null;
  }

  document.addEventListener(
    'focusin',
    (event) => {
      const target = event.target;
      if (!(target instanceof HTMLElement) || inChrome(target)) return;
      if (target.closest(surfaceSelector) || target.closest(overlaySelector)) remembered = target;
    },
    true,
  );

  document.addEventListener(
    'pointerdown',
    (event) => {
      const target = event.target;
      if (!(target instanceof Element) || inChrome(target)) return;
      const control = target.closest(stop);
      if (!control) return;
      if (control.closest(surfaceSelector) || control.closest(overlaySelector)) remembered = control;
    },
    true,
  );

  document.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.isComposing) return;
    const media = mediaKeys[event.key];
    if (media && isTvMode() && !event.altKey && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      event.stopPropagation();
      if (media === 'play') sendPlayback('play');
      else if (media === 'pause') sendPlayback('pause');
      else sendPlayback(media);
      return;
    }
    const direction = directions[event.key];
    if (!direction || !isTvMode()) return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const focus = document.activeElement;
    if (focus instanceof Element && inChrome(focus)) return;
    if (focus instanceof Element && focus.closest(ownsArrows)) return;
    const scope = activeScope();
    if (!scope) return;
    if (stageAction(scope)) return;
    const current = enabled(focus, scope) ? focus : restoreFocus(scope);
    if (!current || !move(current, event.key, scope)) return;
    event.preventDefault();
    event.stopPropagation();
  });

  if (root) {
    new MutationObserver((records) => {
      for (const record of records) {
        if (record.type === 'attributes') keepRemoteInteractive();
      }
      keepRemoteInteractive();
      const tv = isTvMode();
      if (tv && !wasTv) scheduleFocus(true);
      else scheduleFocus();
      wasTv = tv;
    }).observe(root, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['inert', 'style', 'class'],
    });
  }

  return { call: handle, post: handle };
}
