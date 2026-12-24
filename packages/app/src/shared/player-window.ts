/** The window modes the Desktop player enters and restores. */
export type PlayerWindowMode = 'normal' | 'maximized' | 'fullScreen';

/** The live window facts the Desktop player needs to distinguish hidden from fullscreen. */
export type PlayerWindowState = {
  focused?: boolean;
  minimized?: boolean;
  visible?: boolean;
  placement: { mode?: PlayerWindowMode };
};

/** The minimal native window surface the Desktop player drives; injected in headless tests. */
export type PlayerWindowPort = {
  available: boolean;
  window: () => {
    state: () => PlayerWindowState | null;
    setMode: (mode: PlayerWindowMode) => void;
  };
};

/** Optional window controls supplied by the Desktop player, absent on TV and Web. */
export type PlayerWindow = {
  fullScreen: () => boolean;
  state: () => PlayerWindowState | null | undefined;
  toggleFullScreen: () => void;
  restore: () => void;
};

/** Fullscreen restores the placement the player found; leaving playback restores it once. */
export function createPlayerWindowFrom(port: PlayerWindowPort): PlayerWindow | undefined {
  if (!port.available) return undefined;
  const window = port.window();
  let previousMode: PlayerWindowMode = 'normal';
  const fullScreen = () => window.state()?.placement.mode === 'fullScreen';
  const restore = () => {
    if (fullScreen()) window.setMode(previousMode);
  };
  return {
    fullScreen,
    state: () => window.state(),
    restore,
    toggleFullScreen() {
      if (fullScreen()) restore();
      else {
        previousMode = window.state()?.placement.mode ?? 'normal';
        window.setMode('fullScreen');
      }
    },
  };
}
