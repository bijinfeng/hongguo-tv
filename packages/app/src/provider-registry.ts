import { cleanup, effect, signal, untracked } from 'nsh';
import type {
  captureRequest,
  ProviderCapabilities,
  ProviderDescriptor,
  ProviderList,
  ProviderPluginChange,
  ProviderPluginChangeResult,
  ProviderPluginInfo,
} from '../../core-client/src/index';
import { errorMessage } from './error-messages';
import { type LocalizedText, resolveText } from './i18n';

export type ProviderRegistryState = 'idle' | 'loading' | 'ready' | 'error';

/** Host-owned source metadata. Search and settings read this one snapshot. */
export function createProviderRegistry(
  request: ReturnType<typeof captureRequest>,
  active: () => boolean,
  changed: () => void = () => {},
) {
  const providers = signal<ProviderDescriptor[]>([]);
  const details = signal<Record<string, ProviderPluginInfo>>({});
  const state = signal<ProviderRegistryState>('idle');
  const error = signal<LocalizedText | undefined>(undefined);
  const actionState = signal<'idle' | 'loading' | 'error'>('idle');
  const actionError = signal<LocalizedText | undefined>(undefined);
  let abort: AbortController | undefined;
  let actionAbort: AbortController | undefined;
  let revision = 0;
  let actionRevision = 0;
  let started = false;
  let disposed = false;

  const read = async () => {
    if (disposed) return;
    const owner = ++revision;
    abort?.abort();
    actionAbort?.abort();
    const controller = new AbortController();
    abort = controller;
    state.set('loading');
    error.set(undefined);
    try {
      const list = await request<ProviderList>('/api/v1/providers', controller.signal);
      if (owner !== revision || controller.signal.aborted || disposed) return;
      if (!Array.isArray(list?.providers)) throw new Error('来源列表数据无效');
      const seen = new Set<string>();
      const valid = list.providers.filter((provider) => {
        if (
          !provider
          || typeof provider.provider_id !== 'string'
          || !provider.provider_id
          || typeof provider.display_name !== 'string'
          || !provider.display_name
          || typeof provider.enabled !== 'boolean'
          || typeof provider.capabilities !== 'object'
          || seen.has(provider.provider_id)
        ) {
          return false;
        }
        seen.add(provider.provider_id);
        return true;
      });
      if (!valid.length) throw new Error('来源列表为空');
      providers.set(valid);
      state.set('ready');
      changed();
    } catch (failure) {
      if (owner !== revision || controller.signal.aborted || disposed) return;
      console.warn('来源列表加载失败', failure);
      state.set('error');
      error.set(errorMessage(failure, 'errors.operation.sourceLoad'));
    } finally {
      if (owner === revision && !disposed) abort = undefined;
    }
  };

  effect(() => {
    if (!active()) return;
    untracked(() => {
      if (started) return;
      started = true;
      void read();
    });
  });
  cleanup(() => {
    disposed = true;
    revision++;
    actionRevision++;
    abort?.abort();
    actionAbort?.abort();
  });

  const loadInfo = async (providerId: string) => {
    if (disposed) return;
    const controller = new AbortController();
    try {
      const info = await request<ProviderPluginInfo>(
        `/api/v1/providers/${encodeURIComponent(providerId)}`,
        controller.signal,
      );
      if (controller.signal.aborted || disposed) return;
      if (!info?.provider || info.provider.provider_id !== providerId) {
        throw new Error('来源详情数据无效');
      }
      details.update((current) => ({ ...current, [providerId]: info }));
      return info;
    } catch (failure) {
      if (!controller.signal.aborted && !disposed) console.warn('来源详情加载失败', failure);
      throw failure;
    }
  };

  const change = async (next: ProviderPluginChange) => {
    if (disposed) throw new Error('应用已关闭');
    const owner = ++actionRevision;
    actionAbort?.abort();
    const controller = new AbortController();
    actionAbort = controller;
    actionState.set('loading');
    actionError.set(undefined);
    try {
      const result = await request<ProviderPluginChangeResult>(
        '/api/v1/providers/change',
        controller.signal,
        next,
      );
      if (owner !== actionRevision || controller.signal.aborted || disposed) {
        throw new Error('操作已取消');
      }
      if (result?.provider_id !== next.provider_id && !result?.provider) {
        throw new Error('内容源操作数据无效');
      }
      if (result.provider) {
        details.update((current) => ({
          ...current,
          [result.provider_id]: result.provider!,
        }));
      } else {
        details.update((current) => {
          const copy = { ...current };
          delete copy[result.provider_id];
          return copy;
        });
      }
      actionState.set('idle');
      await read();
      return result;
    } catch (failure) {
      if (!controller.signal.aborted && !disposed) {
        actionState.set('error');
        actionError.set(errorMessage(failure, 'errors.operation.sourceAction'));
      }
      throw failure;
    } finally {
      if (owner === actionRevision) {
        actionAbort = undefined;
      }
    }
  };

  const enabled = () => providers().filter((provider) => provider.enabled);
  const searchable = () =>
    enabled().filter((provider) => provider.capabilities.search && providerHasRoute(provider));
  return {
    providers,
    info(providerId: string) {
      return details()[providerId];
    },
    state: () => state(),
    error: () => resolveText(error()),
    actionState: () => actionState(),
    actionError: () => resolveText(actionError()),
    enabled,
    searchable,
    descriptor(providerId: string) {
      return providers().find((provider) => provider.provider_id === providerId);
    },
    supports(providerId: string, capability: keyof ProviderCapabilities) {
      const provider = providers().find((item) => item.provider_id === providerId);
      return !!provider?.enabled && provider.capabilities[capability];
    },
    reload: read,
    loadInfo,
    change,
  };
}

function providerHasRoute(provider: ProviderDescriptor) {
  return provider.routes.some((route) => route.enabled);
}

export type ProviderRegistry = ReturnType<typeof createProviderRegistry>;
