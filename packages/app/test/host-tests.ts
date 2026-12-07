import { test } from 'nsh/test';

/**
 * Which declarations a run executes.
 *
 * A suite mixes two kinds of assertion. `shared` is page behavior any engine proves; `native`
 * needs the native lifecycle, window, audio channel or Android platform. CI runs each exactly
 * once: the `ui` job runs `shared` (on the headless engine — no browser, 120 declarations in
 * 3.8 s against 4.5 min in Chromium), and each app's own entry runs `native`.
 *
 * The mode is what to run, not where. The engine is the caller's choice (`nsh test --target`),
 * because the screenshot suites need Chromium while behavior does not: `ui:test` runs `shared`
 * on headless and the screenshot sweep on the browser independently.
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
