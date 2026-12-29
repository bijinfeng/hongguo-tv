import { cleanup, effect, type ImageAsset, type JSX, untracked } from 'nsh';
import { createUpdates, type UpdateAdapter, type Updates } from '../updates';
import type { FocusSource, Store, TargetStoreOptions } from '../store';
import type { PlaybackCommandSource } from '../playback';

export type AppProps = {
  updates?: UpdateAdapter;
  logoMark: ImageAsset;
  subscribePlayerCommands?: PlaybackCommandSource;
  subscribeFocus?: FocusSource;
  onShutdown?: (drained: Promise<void>) => void;
  onReady?: () => void;
};

/** One business owner per mount; target creation and the entire view tree are explicit inputs. */
export function AppRoot<S extends Store>(
  props: AppProps & {
    createStore: (options: TargetStoreOptions) => S;
    render: (store: S, updates: Updates | undefined) => JSX.Element;
  },
) {
  const store = props.createStore({
    subscribePlayerCommands: props.subscribePlayerCommands,
    subscribeFocus: props.subscribeFocus,
  });
  const updates = props.updates
    ? createUpdates(props.updates, store.prepareUpdate, {
      autoUpdate: () => store.settings.loaded() && store.settings.autoUpdate(),
      updateContentTiming: () => store.settings.updateContentTiming(),
    })
    : undefined;
  // The saved switch can arrive after the service probe; the controller owns phase decisions.
  effect(() => {
    if (!updates || !store.settings.loaded() || !store.settings.autoUpdate()) return;
    untracked(() => void updates.resumeAutoUpdate());
  });
  cleanup(() => {
    const drained = store.shutdown();
    props.onShutdown?.(drained);
  });
  props.onReady?.();
  return props.render(store, updates);
}
