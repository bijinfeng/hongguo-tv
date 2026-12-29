import { cleanup, effect, lifecycle, signal, untracked, View, type ViewRef } from 'nsh';
import { t } from 'nsh/i18n';
import { Button } from 'nsh-ui';
import {
  ConfirmDialog,
  Notice,
  RemoteTextEntry,
  SettingsDivider,
  SettingsRow,
  SettingsSection,
  SettingsToggleRow,
  SidePanel,
  space,
  tvFocusClass,
  UiText,
} from '../../../../ui/src/tv';
import { resolveText } from '../../i18n';
import { windowFocused } from '../../window-visibility';
import {
  createProvidersController,
  joinList,
  permissions,
  trustDescription,
} from '../../pages/settings/providers-controller';

import type { Store } from '../../store';

/** TV owns remote editing, provider confirmations, disclosures and source focus. */
export function SettingsProviders(props: { store: Store; active?: () => boolean }) {
  const controller = createProvidersController(props);
  const {
    formError,
    submitting,
    dialogError,
    notice,
    busy,
    provider,
    info,
    displayName,
    retryInfo,
    enableDescription,
  } = controller;
  const active = () => props.active?.() !== false;
  const expanded = signal('');
  const installOpen = signal(false);
  const installTarget = signal('');
  const manifest = signal('');
  const signature = signal('');
  const approveKeyChange = signal(false);
  const enableTarget = signal('');
  const removeTarget = signal('');
  const refs: {
    addButton?: ViewRef;
    manifestActivation?: ViewRef;
    updateButtons: Map<string, ViewRef>;
    detailButtons: Map<string, ViewRef>;
  } = { updateButtons: new Map(), detailButtons: new Map() };
  let editorRevision = 0;
  let actionRevision = 0;
  let disposed = false;
  let returnFrame = 0;
  type ReturnKind = 'install' | 'enable' | 'remove';
  type ReturnPlan = {
    kind: ReturnKind;
    id: string;
    owns: () => boolean;
    source?: ViewRef;
    fallback?: ViewRef;
    ready: boolean;
  };
  let returnPlan: ReturnPlan | undefined;
  const invalidateReturn = () => {
    cancelAnimationFrame(returnFrame);
    returnFrame = 0;
    returnPlan = undefined;
  };
  const returnOwned = (plan: ReturnPlan) =>
    !disposed && returnPlan === plan && active() && plan.owns()
    && !installOpen() && !enableTarget() && !removeTarget();
  const returnSource = (plan: ReturnPlan) => {
    const current = provider(plan.id);
    const plugin = !!current && !(info(plan.id)?.builtin ?? current.trust === 'builtin');
    const source = plan.id
      ? plugin
        ? (plan.kind === 'install' ? refs.updateButtons : refs.detailButtons).get(plan.id)
        : undefined
      : refs.addButton;
    // A reused id is not the captured view. Only the still-mounted local source survives.
    if (source && source === plan.source && (!busy() || (plan.id && plan.kind !== 'install'))) {
      return source;
    }
    if (!busy() && plan.fallback && refs.addButton === plan.fallback) return plan.fallback;
    return undefined;
  };
  const scheduleReturn = () => {
    const plan = returnPlan;
    if (!plan) return;
    if (!returnOwned(plan)) {
      invalidateReturn();
      return;
    }
    if (!plan.ready || !windowFocused(lifecycle())) return;
    cancelAnimationFrame(returnFrame);
    returnFrame = requestAnimationFrame(() => {
      returnFrame = 0;
      if (!returnOwned(plan)) {
        if (returnPlan === plan) invalidateReturn();
        return;
      }
      if (!windowFocused(lifecycle())) return;
      const source = returnSource(plan);
      if (!source && busy()) return;
      invalidateReturn();
      source?.focus();
    });
  };
  const captureReturn = (kind: ReturnKind, id: string) => {
    invalidateReturn();
    if (disposed || !active()) return;
    returnPlan = {
      kind,
      id,
      owns: props.store.focusGuard(),
      source: id
        ? (kind === 'install' ? refs.updateButtons : refs.detailButtons).get(id)
        : refs.addButton,
      fallback: refs.addButton,
      ready: false,
    };
  };
  const finishReturn = (kind: ReturnKind) => {
    if (returnPlan?.kind !== kind) return;
    returnPlan.ready = true;
    scheduleReturn();
  };
  effect(() => {
    // Foreground resumption may finish a close, but never refreshes its captured input intent.
    lifecycle();
    active();
    busy();
    props.store.providers();
    untracked(scheduleReturn);
  });
  const openInstall = (target = '') => {
    if (disposed || !active() || busy()) return;
    invalidateReturn();
    editorRevision++;
    installTarget.set(target);
    manifest.set('');
    signature.set('');
    approveKeyChange.set(false);
    controller.resetInstallFeedback();
    installOpen.set(true);
  };
  const closeInstall = () => {
    if (!installOpen()) return;
    captureReturn('install', installTarget());
    editorRevision++;
    installOpen.set(false);
    controller.resetInstallFeedback();
  };
  const submitInstall = async () => {
    if (!active() || !installOpen()) return;
    const owner = editorRevision;
    const accepted = await controller.submitInstall({
      providerId: installTarget() || undefined,
      manifest: manifest(),
      signature: signature(),
      approveKeyChange: approveKeyChange(),
    });
    if (!accepted || disposed || owner !== editorRevision || !active()) return;
    captureReturn('install', installTarget());
    editorRevision++;
    installOpen.set(false);
    manifest.set('');
    signature.set('');
    approveKeyChange.set(false);
  };
  const setEnabled = async (id: string, enabled: boolean) => {
    if (disposed || !active() || busy()) return;
    invalidateReturn();
    const owner = ++actionRevision;
    if (!enabled) return controller.disable(id);
    if (await controller.prepareEnable(id) && owner === actionRevision && active()) {
      enableTarget.set(id);
    }
  };
  const openRemove = (id: string) => {
    if (disposed || !active() || busy()) return;
    invalidateReturn();
    actionRevision++;
    controller.resetActionFeedback();
    removeTarget.set(id);
  };
  const closeEnable = () => {
    if (!enableTarget()) return;
    captureReturn('enable', enableTarget());
    actionRevision++;
    enableTarget.set('');
    controller.resetActionFeedback();
  };
  const closeRemove = () => {
    if (!removeTarget()) return;
    captureReturn('remove', removeTarget());
    actionRevision++;
    removeTarget.set('');
    controller.resetActionFeedback();
  };
  const confirmEnable = async () => {
    const owner = actionRevision;
    const id = enableTarget();
    if (
      active() && await controller.confirmEnable(id) && !disposed && owner === actionRevision
      && active()
    ) {
      captureReturn('enable', id);
      enableTarget.set('');
    }
  };
  const confirmRemove = async () => {
    const owner = actionRevision;
    const id = removeTarget();
    if (
      active() && await controller.confirmRemove(id) && !disposed && owner === actionRevision
      && active()
    ) {
      captureReturn('remove', id);
      removeTarget.set('');
      expanded.set('');
    }
  };
  effect(() => {
    if (active()) return;
    untracked(() => {
      closeInstall();
      closeEnable();
      closeRemove();
    });
  });
  cleanup(() => {
    disposed = true;
    invalidateReturn();
    editorRevision++;
    actionRevision++;
    refs.addButton = undefined;
    refs.updateButtons.clear();
    refs.detailButtons.clear();
  });

  return (
    <SettingsSection title={t('settings.panel.providers')} testID='settings-providers'>
      <View
        class='flex-row justify-end'
        style={{
          paddingVertical: space('md'),
          paddingHorizontal: space('md'),
        }}
      >
        <Button
          class={tvFocusClass('primary')}
          variant='default'
          size='sm'
          testID='settings-provider-add'
          ref={(ref) => {
            refs.addButton = ref;
          }}
          disabled={busy()}
          onPress={() => openInstall()}
          accessibilityLabel={t('sources.add')}
        >
          {t('sources.add')}
        </Button>
      </View>

      <If when={props.store.providerState() === 'loading' && !props.store.providers().length}>
        <UiText role='meta' tone='muted'>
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
          cleanup(() => {
            refs.detailButtons.delete(id());
            refs.updateButtons.delete(id());
          });
          return (
            <>
              <SettingsDivider testID={`settings-provider-${id()}-divider`} />
              <View testID={`settings-provider-${id()}`}>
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
                  <View
                    class='flex-row flex-wrap items-center'
                    style={{
                      paddingHorizontal: space('md'),
                      gap: space('sm'),
                    }}
                  >
                    <Button
                      class={tvFocusClass()}
                      variant='ghost'
                      size='sm'
                      testID={`settings-provider-${id()}-details`}
                      ref={(ref) => {
                        refs.detailButtons.set(id(), ref);
                      }}
                      onPress={() => expanded.set(expanded() === id() ? '' : id())}
                      accessibilityLabel={expanded() === id()
                        ? t('sources.details.collapseLabel', { name: value().display_name })
                        : t('sources.details.expandLabel', { name: value().display_name })}
                    >
                      {expanded() === id()
                        ? t('sources.details.collapse')
                        : t('sources.details.show')}
                    </Button>
                    <Button
                      class={tvFocusClass()}
                      variant='ghost'
                      size='sm'
                      testID={`settings-provider-${id()}-update`}
                      ref={(ref) => {
                        refs.updateButtons.set(id(), ref);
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
                      class={tvFocusClass()}
                      variant='ghost'
                      size='sm'
                      testID={`settings-provider-${id()}-remove`}
                      disabled={busy()}
                      onPress={() => openRemove(id())}
                      accessibilityLabel={t('sources.action.removeLabel', {
                        name: value().display_name,
                      })}
                    >
                      {t('sources.action.remove')}
                    </Button>
                  </View>

                  <If when={expanded() === id()}>
                    <>
                      <SettingsDivider testID={`settings-provider-${id()}-permissions-divider`} />
                      <View
                        testID={`settings-provider-${id()}-permissions`}
                        style={{
                          paddingTop: space('sm'),
                          paddingHorizontal: space('md'),
                          gap: space('sm'),
                        }}
                      >
                        <View class='flex-row flex-wrap' style={{ gap: space('md') }}>
                          <View class='flex-1' style={{ minWidth: 160, gap: space('xxs') }}>
                            <UiText role='meta' tone='muted'>
                              {t('sources.detail.publisher')}
                            </UiText>
                            <UiText role='body'>{value().publisher}</UiText>
                          </View>
                          <View class='flex-1' style={{ minWidth: 160, gap: space('xxs') }}>
                            <UiText role='meta' tone='muted'>
                              {t('sources.detail.signature')}
                            </UiText>
                            <UiText role='body'>
                              {trustDescription(current(), value().trust)}
                            </UiText>
                          </View>
                        </View>
                        <View class='flex-row flex-wrap' style={{ gap: space('md') }}>
                          <View class='flex-1' style={{ minWidth: 160, gap: space('xxs') }}>
                            <UiText role='meta' tone='muted'>
                              {t('sources.detail.domains')}
                            </UiText>
                            <UiText role='body'>
                              {joinList(current()?.network_domains ?? [])
                                || t('sources.detail.domainsNone')}
                            </UiText>
                          </View>
                          <View class='flex-1' style={{ minWidth: 160, gap: space('xxs') }}>
                            <UiText role='meta' tone='muted'>
                              {t('sources.detail.permissions')}
                            </UiText>
                            <UiText role='body'>
                              {joinList(permissions(current()))
                                || t('sources.detail.permissionsNone')}
                            </UiText>
                          </View>
                        </View>
                        <If when={current()?.fingerprint}>
                          <View style={{ gap: space('xxs') }}>
                            <UiText role='meta' tone='muted'>
                              {t('sources.detail.fingerprint')}
                            </UiText>
                            <UiText role='meta'>{current()!.fingerprint!}</UiText>
                          </View>
                        </If>
                      </View>
                    </>
                  </If>
                </If>
              </View>
            </>
          );
        }}
      </Each>

      <If when={props.store.providerState() === 'ready' && props.store.providers().length === 0}>
        <UiText role='meta' tone='muted'>
          {t('sources.empty')}
        </UiText>
      </If>

      <SidePanel
        open={installOpen()}
        title={installTarget()
          ? t('sources.install.updateTitle', { name: displayName(installTarget()) })
          : t('sources.add')}
        testID='settings-provider-install'
        onOpenChange={(event) => {
          if (!event.open) closeInstall();
        }}
        initialFocus={() => {
          if (!disposed && active() && installOpen() && windowFocused(lifecycle())) {
            refs.manifestActivation?.focus();
          }
        }}
        returnFocus={() => finishReturn('install')}
        footer={
          <View class='flex-row justify-end' style={{ gap: space('sm') }}>
            <Button
              class={tvFocusClass()}
              variant='ghost'
              onPress={closeInstall}
              accessibilityLabel={t('sources.install.cancelLabel')}
            >
              {t('sources.action.cancel')}
            </Button>
            <Button
              class={tvFocusClass('primary')}
              loading={submitting()}
              disabled={submitting()}
              testID='settings-provider-install-confirm'
              onPress={() => void submitInstall()}
              accessibilityLabel={installTarget()
                ? t('sources.install.confirmUpdate')
                : t('sources.install.confirmInstall')}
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
          placeholder={t('sources.install.manifestPlaceholder')}
          disabled={submitting()}
          autoCorrect={false}
          invalid={!!formError()}
          maxLength={512 * 1024}
          testID='settings-provider-manifest'
          activationRef={(ref) => {
            refs.manifestActivation = ref;
          }}
        />
        <RemoteTextEntry
          label={t('sources.install.signatureLabel')}
          value={signature()}
          onChange={({ value }) => signature.set(value)}
          placeholder={t('sources.install.signaturePlaceholder')}
          disabled={submitting()}
          autoCorrect={false}
          invalid={!!formError()}
          maxLength={2048}
          testID='settings-provider-signature'
        />
        <If when={!!installTarget()}>
          <SettingsToggleRow
            label={t('sources.install.allowKeyChange')}
            description={t('sources.install.allowKeyChangeDescription')}
            checked={approveKeyChange()}
            disabled={submitting()}
            rowTestID='settings-provider-key-change-row'
            testID='settings-provider-key-change'
            onChange={(checked) => approveKeyChange.set(checked)}
          />
        </If>
        <If when={!!formError()}>
          <Notice error message={resolveText(formError())} />
        </If>
      </SidePanel>

      <ConfirmDialog
        open={!!enableTarget()}
        testID='settings-provider-enable-confirm'
        title={t('sources.enable.title', { name: displayName(enableTarget()) })}
        description={enableDescription(enableTarget())}
        confirmLabel={t('sources.enable.confirm')}
        pending={busy()}
        error={resolveText(dialogError())}
        onOpenChange={({ open }) => {
          if (!open) closeEnable();
        }}
        returnFocus={() => finishReturn('enable')}
        onConfirm={() => void confirmEnable()}
      />

      <ConfirmDialog
        open={!!removeTarget()}
        testID='settings-provider-remove-confirm'
        title={t('sources.remove.title', { name: displayName(removeTarget()) })}
        description={t('sources.remove.description')}
        confirmLabel={t('sources.remove.confirm')}
        destructive
        pending={busy()}
        error={resolveText(dialogError())}
        onOpenChange={({ open }) => {
          if (!open) closeRemove();
        }}
        returnFocus={() => finishReturn('remove')}
        onConfirm={() => void confirmRemove()}
      />
    </SettingsSection>
  );
}
