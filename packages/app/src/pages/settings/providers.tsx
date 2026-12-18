import { locale, effect, signal, token, View, type ViewRef } from 'nsh';
import { t, type TranslationKey } from 'nsh/i18n';
import { Button, type InputRef } from 'nsh-longbridge';
import {
  ConfirmDialog,
  Notice,
  RemoteTextEntry,
  SettingsRow,
  SettingsSection,
  SettingsToggleRow,
  SidePanel,
  UiText,
  space,
  focusClass,
} from '@hongguo/ui';
import { errorMessage } from '../../error-messages';
import { resolveText, text, type LocalizedText } from '../../i18n';

import type { Store } from '../../store';
import type {
  ProviderCapabilities,
  ProviderPluginChange,
  ProviderPluginInfo,
  ProviderTrust,
} from '@hongguo/core-client';

const trustLabel: Record<ProviderTrust, TranslationKey> = {
  builtin: 'sources.trust.builtin',
  verified: 'sources.trust.verified',
  unsigned: 'sources.trust.unsigned',
  untrusted: 'sources.trust.untrusted',
};

const capabilityLabel: Record<keyof ProviderCapabilities, TranslationKey> = {
  account: 'sources.capability.account',
  browse: 'sources.capability.browse',
  calendar: 'sources.capability.calendar',
  detail: 'sources.capability.detail',
  episodes: 'sources.capability.episodes',
  playback_resolve: 'sources.capability.playback',
  rankings: 'sources.capability.rankings',
  search: 'sources.capability.search',
  seasons: 'sources.capability.seasons',
  share_resolve: 'sources.capability.share',
  suggestions: 'sources.capability.suggestions',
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
const joinList = (values: string[]) => values.join(listSeparator());

const capabilities = (value: ProviderCapabilities) =>
  (Object.entries(value) as [keyof ProviderCapabilities, boolean][])
    .filter(([, enabled]) => enabled)
    .map(([key]) => t(capabilityLabel[key]));

const permissions = (value?: ProviderPluginInfo) =>
  (value?.permissions ?? []).map((permission) => {
    const label = permissionLabel[permission];
    if (label) return t(label);
    if (permission.startsWith('network:'))
      return t('sources.permission.network', {
        domain: permission.slice('network:'.length),
      });
    return permission;
  });

const trustDescription = (value?: ProviderPluginInfo, fallback?: ProviderTrust) => {
  if (value?.builtin || fallback === 'builtin') return t('sources.trust.builtin');
  const trust = value?.provider.trust ?? fallback ?? 'untrusted';
  const fingerprint = value?.fingerprint;
  const label = t(trustLabel[trust]);
  return fingerprint
    ? t('sources.trust.fingerprint', { trust: label, fingerprint: fingerprint.slice(0, 16) })
    : label;
};

/** Content-source inventory and plugin lifecycle inside the shared settings panel. */
export function SettingsProviders(props: { store: Store }) {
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
  let addButton: ViewRef | undefined;
  let manifestInput: InputRef | undefined;
  let enableFocusId = '';
  let removeFocusId = '';
  const updateButtons = new Map<string, ViewRef>();
  const detailButtons = new Map<string, ViewRef>();
  const loaded = new Set<string>();
  const tv = () => props.store.target === 'tv';
  const busy = () => props.store.providerActionState() === 'loading';
  const provider = (id: string) =>
    props.store.providers().find((value) => value.provider_id === id);
  const info = (id: string) => props.store.providerInfo(id);
  const nameParam = (id: string): string | LocalizedText =>
    provider(id)?.display_name ??
    info(id)?.provider.display_name ??
    (id || text('sources.defaultName'));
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
    manifestInput = undefined;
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
    manifestInput = undefined;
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
      manifestInput = undefined;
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
      enableFocusId = id;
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
    removeFocusId = id;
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

  return (
    <SettingsSection title={t('settings.panel.providers')} testID="settings-providers">
      <View class="flex-row justify-end" style={{ paddingVertical: space('md') }}>
        <Button
          class={focusClass('primary')}
          variant="default"
          size="sm"
          testID="settings-provider-add"
          ref={(ref) => {
            addButton = ref;
          }}
          disabled={submitting()}
          onPress={() => openInstall()}
          accessibilityLabel={t('sources.add')}
        >
          {t('sources.add')}
        </Button>
      </View>

      <If when={props.store.providerState() === 'loading' && !props.store.providers().length}>
        <UiText role="meta" tone="muted">
          {t('sources.loading')}
        </UiText>
      </If>
      <If when={props.store.providerState() === 'error'}>
        <Notice
          error
          message={props.store.providerError()}
          retry={props.store.reloadProviders}
          retryLabel={t('sources.retryLoad')}
        />
      </If>
      <If when={props.store.providerActionState() === 'error'}>
        <Notice error message={props.store.providerActionError()} />
      </If>
      <If when={!!notice()}>
        <Notice message={resolveText(notice())} />
      </If>

      <Each of={props.store.providers()} key={(value) => value.provider_id}>
        {(value) => {
          const id = () => value().provider_id;
          const current = () => info(id());
          const builtin = () => current()?.builtin ?? value().trust === 'builtin';
          const pending = () => current()?.pending_consent === true;
          const error = () => current()?.last_error;
          return (
            <View
              testID={`settings-provider-${id()}`}
              class="border-t"
              style={{
                borderTopColor: token('divider-subtle'),
                paddingBottom: space('sm'),
                gap: space('xs'),
              }}
            >
              <If
                when={builtin()}
                else={
                  <SettingsToggleRow
                    label={value().display_name}
                    description={t('sources.plugin.meta', {
                      publisher: value().publisher,
                      version: value().version,
                      trust: trustDescription(current(), value().trust),
                    })}
                    checked={value().enabled}
                    disabled={busy()}
                    tv={tv()}
                    rowTestID={`settings-provider-${id()}-row`}
                    testID={`settings-provider-${id()}-toggle`}
                    onChange={(enabled) => void setEnabled(id(), enabled)}
                  />
                }
              >
                <SettingsRow
                  label={value().display_name}
                  description={`${value().publisher} · v${value().version}`}
                  value={t('sources.builtin.status')}
                  testID={`settings-provider-${id()}-row`}
                />
              </If>

              <View class="flex-row flex-wrap items-center" style={{ gap: space('xxs') }}>
                <Each of={capabilities(value().capabilities)} key={(label) => label}>
                  {(label) => (
                    <View
                      class="rounded-full bg-muted"
                      style={{
                        paddingHorizontal: space('sm'),
                        paddingVertical: space('xxs'),
                      }}
                    >
                      <UiText role="meta">{label()}</UiText>
                    </View>
                  )}
                </Each>
              </View>

              <If when={pending()}>
                <Notice message={t('sources.pendingConsent')} />
              </If>
              <If when={!!error()}>
                <Notice
                  error
                  message={t('sources.lastError', { code: error()!.code })}
                  retry={() => retryInfo(id())}
                  retryLabel={t('sources.retryState')}
                />
              </If>

              <If when={!builtin()}>
                <View class="flex-row flex-wrap items-center" style={{ gap: space('sm') }}>
                  <Button
                    class={focusClass()}
                    variant="ghost"
                    size="sm"
                    testID={`settings-provider-${id()}-details`}
                    ref={(ref) => {
                      detailButtons.set(id(), ref);
                    }}
                    onPress={() => expanded.set(expanded() === id() ? '' : id())}
                    accessibilityLabel={
                      expanded() === id()
                        ? t('sources.details.collapseLabel', { name: value().display_name })
                        : t('sources.details.expandLabel', { name: value().display_name })
                    }
                  >
                    {expanded() === id()
                      ? t('sources.details.collapse')
                      : t('sources.details.show')}
                  </Button>
                  <Button
                    class={focusClass()}
                    variant="ghost"
                    size="sm"
                    testID={`settings-provider-${id()}-update`}
                    ref={(ref) => {
                      updateButtons.set(id(), ref);
                    }}
                    disabled={busy()}
                    onPress={() => openInstall(id())}
                    accessibilityLabel={t('sources.action.updateLabel', {
                      name: value().display_name,
                    })}
                  >
                    {t('sources.action.update')}
                  </Button>
                  <Button
                    class={focusClass()}
                    variant="ghost"
                    size="sm"
                    testID={`settings-provider-${id()}-remove`}
                    disabled={busy()}
                    onPress={() => {
                      dialogError.set(undefined);
                      notice.set(undefined);
                      removeFocusId = id();
                      removeTarget.set(id());
                    }}
                    accessibilityLabel={t('sources.action.removeLabel', {
                      name: value().display_name,
                    })}
                  >
                    {t('sources.action.remove')}
                  </Button>
                </View>

                <If when={expanded() === id()}>
                  <View
                    testID={`settings-provider-${id()}-permissions`}
                    class="border-t"
                    style={{
                      borderTopColor: token('divider-subtle'),
                      paddingTop: space('sm'),
                      gap: space('sm'),
                    }}
                  >
                    <View class="flex-row flex-wrap" style={{ gap: space('md') }}>
                      <View class="flex-1" style={{ minWidth: 160, gap: space('xxs') }}>
                        <UiText role="meta" tone="muted">
                          {t('sources.detail.publisher')}
                        </UiText>
                        <UiText role="body">{value().publisher}</UiText>
                      </View>
                      <View class="flex-1" style={{ minWidth: 160, gap: space('xxs') }}>
                        <UiText role="meta" tone="muted">
                          {t('sources.detail.signature')}
                        </UiText>
                        <UiText role="body">{trustDescription(current(), value().trust)}</UiText>
                      </View>
                    </View>
                    <View class="flex-row flex-wrap" style={{ gap: space('md') }}>
                      <View class="flex-1" style={{ minWidth: 160, gap: space('xxs') }}>
                        <UiText role="meta" tone="muted">
                          {t('sources.detail.domains')}
                        </UiText>
                        <UiText role="body">
                          {joinList(current()?.network_domains ?? []) ||
                            t('sources.detail.domainsNone')}
                        </UiText>
                      </View>
                      <View class="flex-1" style={{ minWidth: 160, gap: space('xxs') }}>
                        <UiText role="meta" tone="muted">
                          {t('sources.detail.permissions')}
                        </UiText>
                        <UiText role="body">
                          {joinList(permissions(current())) || t('sources.detail.permissionsNone')}
                        </UiText>
                      </View>
                    </View>
                    <If when={current()?.fingerprint}>
                      <View style={{ gap: space('xxs') }}>
                        <UiText role="meta" tone="muted">
                          {t('sources.detail.fingerprint')}
                        </UiText>
                        <UiText role="meta">{current()!.fingerprint!}</UiText>
                      </View>
                    </If>
                  </View>
                </If>
              </If>
            </View>
          );
        }}
      </Each>

      <If when={props.store.providerState() === 'ready' && props.store.providers().length === 0}>
        <UiText role="meta" tone="muted">
          {t('sources.empty')}
        </UiText>
      </If>

      <SidePanel
        open={installOpen()}
        title={
          installTarget()
            ? t('sources.install.updateTitle', { name: displayName(installTarget()) })
            : t('sources.add')
        }
        testID="settings-provider-install"
        onOpenChange={(event) => {
          if (!event.open) closeInstall();
        }}
        initialFocus={() => manifestInput?.focus()}
        returnFocus={() => {
          const source = installTarget() ? updateButtons.get(installTarget()) : addButton;
          source?.focus();
        }}
        footer={
          <View class="flex-row justify-end" style={{ gap: space('sm') }}>
            <Button
              class={focusClass()}
              variant="ghost"
              onPress={closeInstall}
              accessibilityLabel={t('sources.install.cancelLabel')}
            >
              {t('sources.action.cancel')}
            </Button>
            <Button
              class={focusClass('primary')}
              loading={submitting()}
              disabled={submitting()}
              testID="settings-provider-install-confirm"
              onPress={() => void submitInstall()}
              accessibilityLabel={
                installTarget()
                  ? t('sources.install.confirmUpdate')
                  : t('sources.install.confirmInstall')
              }
            >
              {installTarget()
                ? t('sources.install.confirmUpdate')
                : t('sources.install.confirmInstall')}
            </Button>
          </View>
        }
      >
        <RemoteTextEntry
          label={t('sources.install.manifestLabel')}
          value={manifest()}
          onChange={({ value }) => manifest.set(value)}
          activation={tv() ? 'confirm' : 'direct'}
          placeholder={t('sources.install.manifestPlaceholder')}
          disabled={submitting()}
          invalid={!!formError()}
          maxLength={512 * 1024}
          testID="settings-provider-manifest"
          inputRef={(ref) => {
            manifestInput = ref;
          }}
        />
        <RemoteTextEntry
          label={t('sources.install.signatureLabel')}
          value={signature()}
          onChange={({ value }) => signature.set(value)}
          activation={tv() ? 'confirm' : 'direct'}
          placeholder={t('sources.install.signaturePlaceholder')}
          disabled={submitting()}
          invalid={!!formError()}
          maxLength={2048}
          testID="settings-provider-signature"
        />
        <If when={!!installTarget()}>
          <SettingsToggleRow
            label={t('sources.install.allowKeyChange')}
            description={t('sources.install.allowKeyChangeDescription')}
            checked={approveKeyChange()}
            disabled={submitting()}
            tv={tv()}
            rowTestID="settings-provider-key-change-row"
            testID="settings-provider-key-change"
            onChange={(checked) => approveKeyChange.set(checked)}
          />
        </If>
        <If when={!!formError()}>
          <Notice error message={resolveText(formError())} />
        </If>
      </SidePanel>

      <ConfirmDialog
        open={!!enableTarget()}
        testID="settings-provider-enable-confirm"
        title={t('sources.enable.title', { name: displayName(enableTarget()) })}
        description={enableDescription(enableTarget())}
        confirmLabel={t('sources.enable.confirm')}
        pending={busy()}
        error={resolveText(dialogError())}
        onOpenChange={({ open }) => {
          if (!open) {
            enableTarget.set('');
            dialogError.set(undefined);
          }
        }}
        returnFocus={() => {
          const source = detailButtons.get(enableTarget() || enableFocusId);
          source?.focus();
        }}
        onConfirm={() => void confirmEnable()}
      />

      <ConfirmDialog
        open={!!removeTarget()}
        testID="settings-provider-remove-confirm"
        title={t('sources.remove.title', { name: displayName(removeTarget()) })}
        description={t('sources.remove.description')}
        confirmLabel={t('sources.remove.confirm')}
        destructive
        pending={busy()}
        error={resolveText(dialogError())}
        onOpenChange={({ open }) => {
          if (!open) {
            removeTarget.set('');
            dialogError.set(undefined);
          }
        }}
        returnFocus={() => {
          const id = removeTarget() || removeFocusId;
          const source = provider(id) ? detailButtons.get(id) : addButton;
          source?.focus();
        }}
        onConfirm={() => void confirmRemove()}
      />
    </SettingsSection>
  );
}
