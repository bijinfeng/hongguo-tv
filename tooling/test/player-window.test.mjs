import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

const desktopURL =
  'data:text/javascript,' +
  encodeURIComponent(`
    export let isAvailable = true;
    export const changes = [];
    let mode = 'normal';
    export function reset(next, available = true) {
      mode = next;
      isAvailable = available;
      changes.length = 0;
    }
    export const currentWindow = () => {
      if (!isAvailable) throw new Error('No native window');
      return {
        state: () => ({ placement: { mode } }),
        setMode(next) { mode = next; changes.push(next); },
      };
    };
  `);
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'nsh/desktop') return { url: desktopURL, shortCircuit: true };
    return next(specifier, context);
  },
});
const { createPlayerWindow } = await import('../../packages/app/src/desktop/player-window.ts');
const host = await import(desktopURL);

test('a Web player has no window controls and never opens a native window', () => {
  host.reset('normal', false);
  assert.equal(createPlayerWindow(), undefined);
  assert.deepEqual(host.changes, []);
});

test('fullscreen restores the placement that existed before the player entered it', () => {
  for (const mode of ['normal', 'maximized']) {
    host.reset(mode);
    const window = createPlayerWindow();
    assert.equal(window.fullScreen(), false);
    window.toggleFullScreen();
    assert.equal(window.fullScreen(), true);
    window.toggleFullScreen();
    assert.equal(window.fullScreen(), false);
    assert.deepEqual(host.changes, ['fullScreen', mode]);
  }
});

test('leaving playback restores fullscreen once and does not overwrite a later host mode', () => {
  host.reset('maximized');
  const window = createPlayerWindow();
  window.toggleFullScreen();
  window.restore();
  window.restore();
  assert.deepEqual(host.changes, ['fullScreen', 'maximized']);
  window.toggleFullScreen();
  host.currentWindow().setMode('normal');
  window.restore();
  assert.equal(host.currentWindow().state().placement.mode, 'normal');
  assert.deepEqual(host.changes, ['fullScreen', 'maximized', 'fullScreen', 'normal']);
});
