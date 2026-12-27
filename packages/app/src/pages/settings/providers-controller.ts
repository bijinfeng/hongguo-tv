import { effect, locale, signal, type ViewRef } from 'nsh';
import type { InputRef } from 'nsh-ui';
import { t, type TranslationKey } from 'nsh/i18n';
import { errorMessage } from '../../error-messages';
import { type LocalizedText, resolveText, text } from '../../i18n';

import type { Store } from '../../store';
import type {
  ProviderPluginChange,
  ProviderPluginInfo,
  ProviderTrust,
} from '../../../../core-client/src/index';

const trustLabel: Record<ProviderTrust, TranslationKey> = {
  builtin: 'sources.trust.builtin',
  verified: 'sources.trust.verified',
  unsigned: 'sources.trust.unsigned',
  untrusted: 'sources.trust.untrusted',
};

const permissionLabel: Record<string, TranslationKey> = {
  'capability:account': 'sources.capability.account',
  'capability:browse': 'sources.capability.browse',
  'capability:calendar': 'sources.capability.calendar',
  'capability:detail': 'sources.permission.detail',
  'capability:episodes': 'sources.capability.episodes',
  'capability:playback_resolve': 'sources.permission.playback',
  'capability:rankings': 'sources.capability.rankings',
  'capability:search': 'sources.capability.search',
  'capability:seasons': 'sources.capability.seasons',
  'capability:share_resolve': 'sources.capability.share',
  'capability:suggestions': 'sources.permission.suggestions',
};

const listSeparator = () => (locale().startsWith('zh') ? '、' : ', ');
export const joinList = (values: string[]) => values.join(listSeparator());

export const permissions = (value?: ProviderPluginInfo) =>
  (value?.permissions ?? []).map((permission) => {
    const label = permissionLabel[permission];
    if (label) return t(label);
    if (permission.startsWith('network:')) {
      return t('sources.permission.network', {
        domain: permission.slice('network:'.length),
      });
    }
    return permission;
  });

export const trustDescription = (value?: ProviderPluginInfo, fallback?: ProviderTrust) => {
  if (value?.builtin || fallback === 'builtin') return t('sources.trust.builtin');
  const trust = value?.provider.trust ?? fallback ?? 'untrusted';
  const fingerprint = value?.fingerprint;
  const label = t(trustLabel[trust]);
  return fingerprint
    ? t('sources.trust.fingerprint', { trust: label, fingerprint: fingerprint.slice(0, 16) })
    : label;
};

type ProviderRefs = {
  addButton?: ViewRef;
  manifestInput?: InputRef;
  enableFocusId: string;
  removeFocusId: string;
  updateButtons: Map<string, ViewRef>;
  detailButtons: Map<string, ViewRef>;
};

/** Shared state and operations for every target's content-source settings view. */
export function createProvidersController(props: { store: Store }) {
  const expanded = signal('');
  const installOpen = signal(false);
  const installTarget = signal('');
  const manifest = signal('');
  const signature = signal('');
  const approveKeyChange = signal(false);
  const formError = signal<LocalizedText | undefined>(undefined);
  const submitting = signal(false);
  const enableTarget = signal('');
  const removeTarget = signal('');
  const dialogError = signal<LocalizedText | undefined>(undefined);
  const notice = signal<LocalizedText | undefined>(undefined);
  const refs: ProviderRefs = {
    enableFocusId: '',
    removeFocusId: '',
    updateButtons: new Map<string, ViewRef>(),
    detailButtons: new Map<string, ViewRef>(),
  };
  const loaded = new Set<string>();
  const tv = () => props.store.target === 'tv';
  const busy = () => props.store.providerActionState() === 'loading';
  const provider = (id: string) =>
    props.store.providers().find((value) => value.provider_id === id);
  const info = (id: string) => props.store.providerInfo(id);
  const nameParam = (id: string): string | LocalizedText =>
    provider(id)?.display_name
      ?? info(id)?.provider.display_name
      ?? (id || text('sources.defaultName'));
  const displayName = (id: string) => {
    const value = nameParam(id);
    return typeof value === 'string' ? value : resolveText(value);
  };

  effect(() => {
    if (props.store.providerState() !== 'ready') return;
    for (const value of props.store.providers()) {
      if (loaded.has(value.provider_id)) continue;
      loaded.add(value.provider_id);
      void props.store.loadProviderInfo(value.provider_id).catch(() => {
        loaded.delete(value.provider_id);
      });
    }
  });

  const openInstall = (target = '') => {
    refs.manifestInput = undefined;
    installTarget.set(target);
    manifest.set('');
    signature.set('');
    approveKeyChange.set(false);
    formError.set(undefined);
    notice.set(undefined);
    installOpen.set(true);
  };
  const closeInstall = () => {
    if (!installOpen()) return;
    refs.manifestInput = undefined;
    installOpen.set(false);
    formError.set(undefined);
  };
  const submitInstall = async () => {
    if (!manifest().trim()) {
      formError.set(text('sources.install.manifestRequired'));
      return;
    }
    if (!signature().trim()) {
      formError.set(text('sources.install.signatureRequired'));
      return;
    }
    const target = installTarget();
    const change: ProviderPluginChange = {
      action: target ? 'update' : 'install',
      ...(target ? { provider_id: target } : {}),
      manifest: manifest(),
      signature: signature(),
      approve_key_change: target ? approveKeyChange() : false,
      approve_permissions: false,
    };
    submitting.set(true);
    formError.set(undefined);
    try {
      const result = await props.store.changeProvider(change);
      const current = result.provider;
      notice.set(
        target
          ? current?.pending_consent || !current?.provider.enabled
            ? text('sources.notice.updatedPending', { name: nameParam(result.provider_id) })
            : text('sources.notice.updated', { name: nameParam(result.provider_id) })
          : text('sources.notice.installed', { name: nameParam(result.provider_id) }),
      );
      refs.manifestInput = undefined;
      installOpen.set(false);
      formError.set(undefined);
      manifest.set('');
      signature.set('');
      approveKeyChange.set(false);
    } catch (failure) {
      formError.set(
        errorMessage(
          failure,
          target ? 'errors.operation.sourceUpdate' : 'errors.operation.sourceInstall',
        ),
      );
    } finally {
      submitting.set(false);
    }
  };
  const beginEnable = async (id: string) => {
    dialogError.set(undefined);
    notice.set(undefined);
    try {
      if (!info(id)) await props.store.loadProviderInfo(id);
      refs.enableFocusId = id;
      enableTarget.set(id);
    } catch (failure) {
      notice.set(errorMessage(failure, 'errors.operation.sourceDetails'));
    }
  };
  const setEnabled = async (id: string, enabled: boolean) => {
    if (enabled) {
      await beginEnable(id);
      return;
    }
    notice.set(undefined);
    try {
      await props.store.changeProvider({
        action: 'disable',
        provider_id: id,
        approve_permissions: false,
        approve_key_change: false,
      });
      notice.set(text('sources.notice.disabled', { name: nameParam(id) }));
    } catch {
      // The shared provider action notice renders the sanitized store error above.
    }
  };
  const confirmEnable = async () => {
    const id = enableTarget();
    if (!id) return;
    dialogError.set(undefined);
    try {
      await props.store.changeProvider({
        action: 'enable',
        provider_id: id,
        approve_permissions: true,
        approve_key_change: false,
      });
      enableTarget.set('');
      notice.set(text('sources.notice.enabled', { name: nameParam(id) }));
    } catch (failure) {
      dialogError.set(errorMessage(failure, 'errors.operation.sourceEnable'));
    }
  };
  const confirmRemove = async () => {
    const id = removeTarget();
    if (!id) return;
    dialogError.set(undefined);
    refs.removeFocusId = id;
    try {
      await props.store.changeProvider({
        action: 'remove',
        provider_id: id,
        approve_permissions: false,
        approve_key_change: false,
      });
      removeTarget.set('');
      expanded.set('');
      notice.set(text('sources.notice.removed', { name: nameParam(id) }));
    } catch (failure) {
      dialogError.set(errorMessage(failure, 'errors.operation.sourceRemove'));
    }
  };
  const retryInfo = (id: string) => {
    loaded.delete(id);
    void props.store
      .loadProviderInfo(id)
      .then(() => loaded.add(id))
      .catch(() => {
        loaded.delete(id);
      });
  };
  const enableDescription = (id: string) => {
    const value = info(id);
    const domains = value?.network_domains ?? [];
    const requested = permissions(value);
    const trust = value ? trustDescription(value, value.provider.trust) : '';
    return [
      value?.provider.publisher
        ? t('sources.enable.publisher', { publisher: value.provider.publisher })
        : '',
      trust,
      domains.length ? t('sources.enable.domains', { domains: joinList(domains) }) : '',
      requested.length ? t('sources.enable.permissions', { permissions: joinList(requested) }) : '',
    ]
      .filter(Boolean)
      .join('\n');
  };

  return {
    expanded,
    installOpen,
    installTarget,
    manifest,
    signature,
    approveKeyChange,
    formError,
    submitting,
    enableTarget,
    removeTarget,
    dialogError,
    notice,
    refs,
    tv,
    busy,
    provider,
    info,
    nameParam,
    displayName,
    openInstall,
    closeInstall,
    submitInstall,
    beginEnable,
    setEnabled,
    confirmEnable,
    confirmRemove,
    retryInfo,
    enableDescription,
  };
}

export type ProvidersController = ReturnType<typeof createProvidersController>;
