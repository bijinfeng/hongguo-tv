import { reduceMotion } from 'nsh';
import { space } from '../foundation';

const tvSpacingSteps = {
  page: 'lg',
  section: 'xl',
  heading: 'md',
  control: 'sm',
  content: 'xs',
} as const;

export type TvSpacingRole = keyof typeof tvSpacingSteps;

export const tvSpace = (role: TvSpacingRole) => space(tvSpacingSteps[role]);

/** TV focus roles: the component that owns the state chooses its own visual language. */
export type TvFocusRole =
  | 'action'
  | 'primary'
  | 'secondary'
  | 'icon'
  | 'chip'
  | 'row'
  | 'back'
  | 'key'
  | 'player'
  | 'avatar'
  | 'slider'
  | 'input';

const TV_FOCUS_RESET = 'focus:outline-0 focus:ring-0 focus-visible:outline-0 focus-visible:ring-0';

const TV_FOCUS_FILL =
  `group/tv-focus ${TV_FOCUS_RESET} focus:bg-foreground focus:text-background focus:border-foreground focus-visible:border-foreground active:opacity-85`;

const TV_FOCUS_CLASSES: Record<TvFocusRole, string> = {
  action: TV_FOCUS_FILL,
  primary: `${TV_FOCUS_FILL} focus:ring-2 focus:ring-background focus:ring-inset`,
  secondary: TV_FOCUS_FILL,
  icon: TV_FOCUS_FILL,
  chip: TV_FOCUS_FILL,
  row: TV_FOCUS_FILL,
  back: TV_FOCUS_FILL,
  key: TV_FOCUS_FILL,
  player: TV_FOCUS_FILL,
  avatar: TV_FOCUS_FILL,
  slider: TV_FOCUS_RESET,
  input:
    `${TV_FOCUS_RESET} focus:outline-2 focus:outline-foreground focus:outline-offset-0 focus:border-foreground focus-visible:outline-2 focus-visible:outline-foreground focus-visible:outline-offset-0 invalid:border-destructive invalid:focus:border-destructive invalid:focus:outline-destructive`,
};

/**
 * TV focus visuals: the component changes itself instead of drawing a detached ring.
 * Android remote focus sets `focus:` (not `focus-visible` when the D-pad adapter moves it);
 * the Web TV preview uses the same classes so both hosts show one language.
 */
export function tvFocusClass(role: TvFocusRole = 'action') {
  return `${TV_FOCUS_CLASSES[role]} ${
    role === 'row' || role === 'input' || role === 'slider' || reduceMotion()
      ? ''
      : 'focus:scale-[1.04] transition-transform duration-100'
  }`;
}

/** Descendants follow the remote control's foreground without a product context. */
export const tvFocusTextClass = () => 'group-focus/tv-focus:text-background';
