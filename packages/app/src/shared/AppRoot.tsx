import { cleanup, effect, type ImageAsset, type JSX, keymap, untracked } from 'nsh';
import { type ProductTarget, UiTarget } from '../../../ui/src/index';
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
      autoUpdate: () => store.settings.loaded() && store.settings.autoUpdate(),
      updateContentTiming: () => store.settings.updateContentTiming(),
    })
    : undefined;
  // The saved switch can arrive after the service probe; let the controller own phase decisions
  // so this effect depends only on the preference, not on every update phase it triggers.
  effect(() => {
    if (!updates || !store.settings.loaded() || !store.settings.autoUpdate()) return;
    untracked(() => void updates.resumeAutoUpdate());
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
  return (
    <UiTarget.Provider value={() => props.target}>{props.render(store, updates)}</UiTarget.Provider>
  );
}
