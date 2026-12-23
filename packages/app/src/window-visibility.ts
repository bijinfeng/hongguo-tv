/**
 * NSH reports three window lifecycles: `active` (focused), `inactive` (visible but another
 * window or app has focus) and `background` (hidden, minimized or covered). Visibility, focus and
 * page/owner ownership are separate decisions; callers choose the predicate that names their work.
 */
export type WindowLifecycle = 'active' | 'inactive' | 'background';

export type WindowVisibilityState = {
  focused?: boolean;
  minimized?: boolean;
  visible?: boolean;
  placement?: { mode?: string };
};

/** A window is visible while it is active or inactive; only `background` hides it. */
export function windowVisible(lifecycle: string): boolean {
  return lifecycle !== 'background';
}

/** Keyboard/remote input and focus acquisition are valid only while the window has focus. */
export function windowFocused(lifecycle: string): boolean {
  return lifecycle === 'active';
}

/**
 * Real hidden/minimized state. A macOS fullscreen transition can briefly report `background`
 * while the window still has focus and owns a full-screen placement; that is not hidden.
 */
export function reallyBackground(
  lifecycle: string,
  window?: WindowVisibilityState | null,
): boolean {
  if (window?.focused === true && window.placement?.mode === 'fullScreen') return false;
  if (lifecycle === 'active') return false;
  if (lifecycle === 'inactive') {
    return window?.minimized === true || window?.visible === false;
  }
  return true;
}
