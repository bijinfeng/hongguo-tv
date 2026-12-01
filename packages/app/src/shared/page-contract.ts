import type { JSX } from 'nsh';
import type { Route, Store } from '../store';

/**
 * Shared contract passed into target-specific page composition. It carries the existing store and
 * lifecycle guards; it does not create a second controller or own any business state.
 */
export type SharedPageContext = {
  store: Store;
  active: () => boolean;
  onNavigate: () => void;
  focusGuard: () => boolean;
};

/** A source restore callback owned by the mounted store's navigation map. */
export type SourceRestore = Parameters<Store['rememberSource']>[0];

/** The stable identity contract used by shared collection and detail actions. */
export type BusinessIdentity = `${string}:${string}` | string;

/**
 * The navigation stack owns route lifetime; each target owns the view tree rendered for a route.
 * Keeping this callback in the shared contract prevents the shell from importing either target.
 */
export type TargetRouteRenderer = (route: Route, active: boolean) => JSX.Element | undefined;
