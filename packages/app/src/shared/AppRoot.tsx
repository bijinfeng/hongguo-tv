import { cleanup, effect, keymap, type ImageAsset, type JSX } from 'nsh';
import type { ProductTarget } from '@hongguo/ui';
import { createUpdates, type UpdateAdapter, type Updates } from '../updates';
import { createStore, type FocusSource, type Store } from '../store';
import type { TargetPolicy } from '../navigation-policy';
import type { PlaybackCommandSource } from '../playback';

export type AppProps = {
  updates?: UpdateAdapter;
  logoMark: ImageAsset;
  subscribePlayerCommands?: PlaybackCommandSource;
  subscribeFocus?: FocusSource;
  policy?: TargetPolicy;
  onShutdown?: (drained: Promise<void>) => void;
  onReady?: () => void;
};

/** One business owner per mount; the product entry supplies the view tree. */
export function AppRoot(
  props: AppProps & {
    target: ProductTarget;
    render: (store: Store, updates: Updates | undefined) => JSX.Element;
  },
) {
  const store = createStore(
    props.target,
    props.subscribePlayerCommands,
    props.subscribeFocus,
    props.policy,
  );
  const updates = props.updates
    ? createUpdates(props.updates, store.prepareUpdate, {
        autoCheck: () => store.settings.loaded() && store.settings.autoCheckUpdates(),
      })
    : undefined;
  // A saved preference loads after the service probe; catch up once it decides checking is on.
  effect(() => {
    if (!updates || !store.settings.loaded() || !store.settings.autoCheckUpdates()) return;
    if (updates.phase() === 'idle') void updates.check();
  });
  cleanup(() => {
    const drained = store.shutdown();
    props.onShutdown?.(drained);
  });
  keymap.bind(
    { tab: store.noteFocusIntent, 'shift+tab': store.noteFocusIntent },
    { when: 'always', passThrough: true },
  );
  props.onReady?.();
  return props.render(store, updates);
}
