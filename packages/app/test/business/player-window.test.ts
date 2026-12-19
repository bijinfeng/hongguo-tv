import { expect, test } from 'nsh/test';
import {
  createPlayerWindowFrom,
  type PlayerWindowMode,
  type PlayerWindowPort,
} from '../../src/shared/player-window';

function host(mode: PlayerWindowMode = 'normal', available = true) {
  const changes: PlayerWindowMode[] = [];
  let current = mode;
  const port: PlayerWindowPort = {
    available,
    window: () => ({
      state: () => ({ placement: { mode: current } }),
      setMode(next) {
        current = next;
        changes.push(next);
      },
    }),
  };
  return { port, changes, current: () => current };
}

export function registerPlayerWindowTests() {
  test('a Web player has no window controls and never opens a native window', () => {
    const web = host('normal', false);
    expect(createPlayerWindowFrom(web.port)).toBeUndefined();
    expect(web.changes).toEqual([]);
  });

  test('fullscreen restores the placement that existed before the player entered it', () => {
    for (const mode of ['normal', 'maximized'] as const) {
      const native = host(mode);
      const window = createPlayerWindowFrom(native.port);
      expect(window?.fullScreen()).toBe(false);
      window?.toggleFullScreen();
      expect(window?.fullScreen()).toBe(true);
      window?.toggleFullScreen();
      expect(window?.fullScreen()).toBe(false);
      expect(native.changes).toEqual(['fullScreen', mode]);
    }
  });

  test('leaving playback restores fullscreen once and does not overwrite a later host mode', () => {
    const native = host('maximized');
    const window = createPlayerWindowFrom(native.port);
    window?.toggleFullScreen();
    window?.restore();
    window?.restore();
    expect(native.changes).toEqual(['fullScreen', 'maximized']);
    window?.toggleFullScreen();
    native.port.window().setMode('normal');
    window?.restore();
    expect(native.port.window().state()?.placement.mode).toBe('normal');
    expect(native.changes).toEqual(['fullScreen', 'maximized', 'fullScreen', 'normal']);
  });
}
