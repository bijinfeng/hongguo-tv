import { currentWindow, isAvailable, type WindowMode } from 'nsh/desktop';
import type { PlayerWindow } from '../shared/player-window';

export function createPlayerWindow(): PlayerWindow | undefined {
  if (!isAvailable) return undefined;
  const window = currentWindow();
  let previousMode: WindowMode = 'normal';
  const fullScreen = () => window.state()?.placement.mode === 'fullScreen';
  const restore = () => {
    if (fullScreen()) window.setMode(previousMode);
  };
  return {
    fullScreen,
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
