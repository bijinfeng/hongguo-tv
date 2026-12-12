/** Optional window controls supplied by the Desktop player, absent on TV and Web. */
export type PlayerWindow = {
  fullScreen: () => boolean;
  toggleFullScreen: () => void;
  restore: () => void;
};
