import { cleanup, effect, locale, signal } from 'nsh';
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

/** The target editor submits a snapshot; the registry remains the committed provider owner. */
export interface ProviderInstallDraft {
  providerId?: string;
  manifest: string;
  signature: string;
  approveKeyChange: boolean;
}

/**
 * Provider requests, validation and feedback only. Targets own drafts, disclosures, dialogs,
 * editing and focus. Invalidating feedback never cancels an already committed registry change.
 */
export function createProvidersController(props: { store: Store }) {
  const formError = signal<LocalizedText | undefined>(undefined);
  const submitting = signal(false);
  const actionPending = signal(false);
  const dialogError = signal<LocalizedText | undefined>(undefined);
  const notice = signal<LocalizedText | undefined>(undefined);
  const loaded = new Set<string>();
  let disposed = false;
  let installRevision = 0;
  let actionRevision = 0;
  const busy = () =>
    submitting() || actionPending() || props.store.providerActionState() === 'loading';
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
    const providers = props.store.providers();
    for (const id of loaded) {
      if (!providers.some((value) => value.provider_id === id)) loaded.delete(id);
    }
    for (const value of providers) {
      if (loaded.has(value.provider_id)) continue;
      loaded.add(value.provider_id);
      void props.store.loadProviderInfo(value.provider_id).catch(() => {
        loaded.delete(value.provider_id);
      });
    }
  });
  cleanup(() => {
    disposed = true;
    installRevision++;
    actionRevision++;
  });

  const resetInstallFeedback = () => {
    installRevision++;
    formError.set(undefined);
    notice.set(undefined);
  };
  const resetActionFeedback = () => {
    actionRevision++;
    dialogError.set(undefined);
    notice.set(undefined);
  };
  const submitInstall = async (draft: ProviderInstallDraft): Promise<boolean> => {
    if (disposed || busy()) return false;
    if (!draft.manifest.trim()) {
      formError.set(text('sources.install.manifestRequired'));
      return false;
    }
    if (!draft.signature.trim()) {
      formError.set(text('sources.install.signatureRequired'));
      return false;
    }
    const owner = ++installRevision;
    const target = draft.providerId;
    const change: ProviderPluginChange = {
      action: target ? 'update' : 'install',
      ...(target ? { provider_id: target } : {}),
      manifest: draft.manifest,
      signature: draft.signature,
      approve_key_change: target ? draft.approveKeyChange : false,
      approve_permissions: false,
    };
    submitting.set(true);
    formError.set(undefined);
    try {
      const result = await props.store.changeProvider(change);
      if (disposed || owner !== installRevision) return false;
      const current = result.provider;
      notice.set(
        target
          ? current?.pending_consent || !current?.provider.enabled
            ? text('sources.notice.updatedPending', { name: nameParam(result.provider_id) })
            : text('sources.notice.updated', { name: nameParam(result.provider_id) })
          : text('sources.notice.installed', { name: nameParam(result.provider_id) }),
      );
      return true;
    } catch (failure) {
      if (!disposed && owner === installRevision) {
        formError.set(
          errorMessage(
            failure,
            target ? 'errors.operation.sourceUpdate' : 'errors.operation.sourceInstall',
          ),
        );
      }
      return false;
    } finally {
      if (!disposed) submitting.set(false);
    }
  };
  const prepareEnable = async (id: string): Promise<boolean> => {
    if (disposed || busy()) return false;
    resetActionFeedback();
    const owner = actionRevision;
    actionPending.set(true);
    try {
      if (!info(id)) await props.store.loadProviderInfo(id);
      return !disposed && owner === actionRevision && !!provider(id);
    } catch (failure) {
      if (!disposed && owner === actionRevision) {
        notice.set(errorMessage(failure, 'errors.operation.sourceDetails'));
      }
      return false;
    } finally {
      if (!disposed) actionPending.set(false);
    }
  };
  const disable = async (id: string) => {
    if (disposed || busy()) return;
    resetActionFeedback();
    const owner = actionRevision;
    const name = nameParam(id);
    actionPending.set(true);
    try {
      await props.store.changeProvider({
        action: 'disable',
        provider_id: id,
        approve_permissions: false,
        approve_key_change: false,
      });
      if (!disposed && owner === actionRevision) {
        notice.set(text('sources.notice.disabled', { name }));
      }
    } catch {
      // The registry owns the sanitized action failure and committed provider state.
    } finally {
      if (!disposed) actionPending.set(false);
    }
  };
  const confirmEnable = async (id: string): Promise<boolean> => {
    if (!id || disposed || busy()) return false;
    const owner = ++actionRevision;
    const name = nameParam(id);
    actionPending.set(true);
    dialogError.set(undefined);
    try {
      await props.store.changeProvider({
        action: 'enable',
        provider_id: id,
        approve_permissions: true,
        approve_key_change: false,
      });
      if (disposed || owner !== actionRevision) return false;
      notice.set(text('sources.notice.enabled', { name }));
      return true;
    } catch (failure) {
      if (!disposed && owner === actionRevision) {
        dialogError.set(errorMessage(failure, 'errors.operation.sourceEnable'));
      }
      return false;
    } finally {
      if (!disposed) actionPending.set(false);
    }
  };
  const confirmRemove = async (id: string): Promise<boolean> => {
    if (!id || disposed || busy()) return false;
    const owner = ++actionRevision;
    const name = nameParam(id);
    actionPending.set(true);
    dialogError.set(undefined);
    try {
      await props.store.changeProvider({
        action: 'remove',
        provider_id: id,
        approve_permissions: false,
        approve_key_change: false,
      });
      if (disposed || owner !== actionRevision) return false;
      notice.set(text('sources.notice.removed', { name }));
      return true;
    } catch (failure) {
      if (!disposed && owner === actionRevision) {
        dialogError.set(errorMessage(failure, 'errors.operation.sourceRemove'));
      }
      return false;
    } finally {
      if (!disposed) actionPending.set(false);
    }
  };
  const retryInfo = (id: string) => {
    if (disposed) return;
    loaded.delete(id);
    void props.store
      .loadProviderInfo(id)
      .then(() => {
        if (!disposed) loaded.add(id);
      })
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
    formError: () => formError(),
    submitting: () => submitting(),
    dialogError: () => dialogError(),
    notice: () => notice(),
    busy,
    provider,
    info,
    displayName,
    resetInstallFeedback,
    resetActionFeedback,
    submitInstall,
    prepareEnable,
    disable,
    confirmEnable,
    confirmRemove,
    retryInfo,
    enableDescription,
  };
}

export type ProvidersController = ReturnType<typeof createProvidersController>;
