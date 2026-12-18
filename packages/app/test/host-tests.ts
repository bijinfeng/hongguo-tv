import { test } from 'nsh/test';

/**
 * Which declarations a run executes.
 *
 * `shared` belongs to the common headless suites, including simulated lifecycle, audio and focus.
 * `native` keeps product assembly and host-specific contracts in the app's own entry. It does not
 * select a rendering engine: `nsh test` there is also headless unless a target is requested.
 *
 * The mode is what to run, not where. The engine is the caller's choice (`nsh test --target`),
 * because only screenshots or actual host observations need a graphical target. An engine's
 * injected lifecycle or window state is not evidence about a real system window.
 *
 * `all` is the default so a local `nsh test` still covers the complete suite.
 */
export type TestMode = 'all' | 'shared' | 'native';

export function hostTests(mode: TestMode = 'all') {
  return {
    /** Runs in `all` and `native`; the `ui` job leaves it to the app's own entry. */
    native: mode === 'shared' ? test.skip : test,
    /** Runs in `all` and `shared`; a native-only entry leaves it to the `ui` job. */
    shared: mode === 'native' ? test.skip : test,
  };
}
