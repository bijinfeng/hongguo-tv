import { cleanup, host, keymap, signal, Text, View, type ViewRef } from 'nsh';
import { Button } from 'nsh-ui';
import type {
  ProviderDescriptor,
  ProviderPluginChange,
  ProviderPluginChangeResult,
  ProviderPluginInfo,
} from '../../core-client/src/index';
import { SettingsProviders as DesktopProviders } from '../src/desktop/settings/providers';
import { SettingsProviders as TvProviders } from '../src/tv/settings/providers';
import type { Store } from '../src/store';

/** Actual target panels with a manually completed provider request for focus/lifetime edges. */
export function ProviderFocusStateFixture() {
  const target = host.params.target === 'tv' ? 'tv' : 'desktop';
  const active = signal(true);
  const mounted = signal(true);
  const alternateFocused = signal(false);
  const alternatePresses = signal(0);
  const changes = signal(0);
  const guardChecks = signal(0);
  const pending = signal<ProviderPluginChange | undefined>(undefined);
  const actionState = signal<'idle' | 'loading'>('idle');
  const plugin: ProviderDescriptor = {
    provider_id: 'focus-plugin',
    display_name: '焦点测试来源',
    publisher: 'Fixture',
    version: '1.0.0',
    enabled: false,
    trust: 'verified',
    protocol_version: 1,
    capabilities: {
      detail: true,
      episodes: true,
      playback_resolve: true,
      search: true,
      browse: false,
      suggestions: false,
      seasons: false,
      rankings: false,
      calendar: false,
      account: false,
      share_resolve: false,
    },
    routes: [{ route_id: 'focus-plugin.remote', kind: 'remote', priority: 1, enabled: true }],
  };
  const providers = signal<ProviderDescriptor[]>([plugin]);
  const details = signal<ProviderPluginInfo>({
    provider: plugin,
    builtin: false,
    installed: true,
    pending_consent: true,
    permissions: ['capability:search'],
    network_domains: [],
  });
  let intent = 0;
  let alternate: ViewRef | undefined;
  let complete: ((result: ProviderPluginChangeResult) => void) | undefined;
  const noteIntent = () => {
    intent++;
  };
  keymap.bind({ tab: noteIntent, 'shift+tab': noteIntent }, { when: 'always', passThrough: true });
  const completeChange = () => {
    const change = pending();
    const resolve = complete;
    if (!change || !resolve) return;
    complete = undefined;
    const removed = change.action === 'remove';
    const next = {
      ...details(),
      provider: { ...plugin, enabled: change.action === 'enable' },
      installed: !removed,
      pending_consent: change.action !== 'enable',
    };
    details.set(next);
    providers.set(removed ? [] : [next.provider]);
    actionState.set('idle');
    pending.set(undefined);
    changes.update((count) => count + 1);
    resolve({ provider_id: plugin.provider_id, removed, provider: next });
  };
  const store: Pick<
    Store,
    | 'providers'
    | 'providerInfo'
    | 'providerState'
    | 'providerError'
    | 'loadProviderInfo'
    | 'providerActionState'
    | 'providerActionError'
    | 'changeProvider'
    | 'reloadProviders'
    | 'focusGuard'
  > = {
    providers,
    providerInfo(id) {
      // Match the registry's keyed snapshot contract, including missing ids at runtime.
      const snapshot: Record<string, ProviderPluginInfo> = { [plugin.provider_id]: details() };
      return snapshot[id];
    },
    providerState: () => 'ready',
    providerError: () => '',
    async loadProviderInfo() {
      return details();
    },
    providerActionState: actionState,
    providerActionError: () => '',
    async changeProvider(change) {
      actionState.set('loading');
      pending.set(change);
      return new Promise<ProviderPluginChangeResult>((resolve) => {
        complete = resolve;
      });
    },
    async reloadProviders() {},
    focusGuard() {
      const owned = intent;
      return () => {
        guardChecks.update((count) => count + 1);
        return intent === owned;
      };
    },
  };
  cleanup(host.on('provider-focus-complete', completeChange));
  cleanup(host.on('provider-focus-native', () => alternate?.focus()));
  cleanup(host.on('provider-focus-intent', () => {
    noteIntent();
    alternate?.focus();
  }));
  cleanup(host.on('provider-focus-drop', () => providers.set([])));
  cleanup(host.on('provider-focus-active', (value) => active.set(value === true)));
  cleanup(host.on('provider-focus-mounted', (value) => mounted.set(value === true)));
  return (
    <View class='flex-1 bg-background p-6 gap-4' onTouchStartCapture={noteIntent}>
      <Button
        testID='provider-focus-alternate'
        ref={(ref) => {
          alternate = ref;
        }}
        onFocus={() => alternateFocused.set(true)}
        onBlur={() => alternateFocused.set(false)}
        onPress={() => {
          noteIntent();
          alternatePresses.update((count) => count + 1);
        }}
      >
        {'另一操作'}
      </Button>
      <Text testID='provider-focus-state'>
        {`active:${active()} mounted:${mounted()} alternate:${alternateFocused()} presses:${alternatePresses()} changes:${changes()} pending:${
          pending()?.action ?? 'none'
        }`}
      </Text>
      <Text testID='provider-focus-guards'>{`guards:${guardChecks()}`}</Text>
      <If when={mounted()}>
        <If
          when={target === 'tv'}
          else={<DesktopProviders store={store as Store} active={active} />}
        >
          <TvProviders store={store as Store} active={active} />
        </If>
      </If>
    </View>
  );
}
