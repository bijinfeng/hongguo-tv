import { currentWindow, isAvailable } from 'nsh/desktop';
import { createPlayerWindowFrom, type PlayerWindow } from '../shared/player-window';

export function createPlayerWindow(): PlayerWindow | undefined {
  return createPlayerWindowFrom({ available: isAvailable, window: currentWindow });
}
