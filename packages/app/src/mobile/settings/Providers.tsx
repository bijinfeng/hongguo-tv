import { cleanup, effect, signal, untracked, View } from 'nsh';
import { t } from 'nsh/i18n';
import { ChevronDown, ChevronUp, Plus, RefreshCw, Trash2 } from 'nsh-icon-lucide';
import {
  ConfirmDialog,
  MobileButton,
  MobileCardGroup,
  mobileColor,
  MobileSettingRow,
  MobileSheet,
  MobileSwitchRow,
  MobileText,
  Notice,
  RemoteTextEntry,
} from '../../../../ui/src/mobile';
import { resolveText } from '../../i18n';
import {
  createProvidersController,
  joinList,
  permissions,
  trustDescription,
} from '../../pages/settings/providers-controller';
import { SettingsGroupStack } from './common';
import type { Store } from '../../store';

function DetailItem(props: { label: string; value: string }) {
  return (
    <View style={{ gap: 2 }}>
      <MobileText role='caption' tone='muted' weight='semibold'>{props.label}</MobileText>
      <MobileText role='body'>{props.value}</MobileText>
    </View>
  );
}

/** Mobile content-source management: touch cards, native switches and a bottom install sheet. */
export function MobileProviders(props: { store: Store; active?: () => boolean }) {
  const controller = createProvidersController(props);
  const {
    formError,
    submitting,
    dialogError,
    notice,
    busy,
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
  let editorRevision = 0;
  let actionRevision = 0;
  const openInstall = (target = '') => {
    if (!active() || busy()) return;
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
    if (!accepted || owner !== editorRevision || !active()) return;
    editorRevision++;
    installOpen.set(false);
    manifest.set('');
    signature.set('');
    approveKeyChange.set(false);
  };
  const setEnabled = async (id: string, enabled: boolean) => {
    if (!active() || busy()) return;
    const owner = ++actionRevision;
    if (!enabled) return controller.disable(id);
    if (await controller.prepareEnable(id) && owner === actionRevision && active()) {
      enableTarget.set(id);
    }
  };
  const openRemove = (id: string) => {
    if (!active() || busy()) return;
    actionRevision++;
    controller.resetActionFeedback();
    removeTarget.set(id);
  };
  const closeEnable = () => {
    actionRevision++;
    enableTarget.set('');
    controller.resetActionFeedback();
  };
  const closeRemove = () => {
    actionRevision++;
    removeTarget.set('');
    controller.resetActionFeedback();
  };
  const confirmEnable = async () => {
    const owner = actionRevision;
    const id = enableTarget();
    if (active() && await controller.confirmEnable(id) && owner === actionRevision && active()) {
      enableTarget.set('');
    }
  };
  const confirmRemove = async () => {
    const owner = actionRevision;
    const id = removeTarget();
    if (active() && await controller.confirmRemove(id) && owner === actionRevision && active()) {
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
    editorRevision++;
    actionRevision++;
  });
  const inputStyle = () => ({
    minHeight: 44,
    borderRadius: 14,
    backgroundColor: mobileColor('secondary'),
    borderColor: mobileColor('border'),
  });
  return (
    <SettingsGroupStack testID='settings-providers-page'>
      <MobileButton
        variant='accent'
        size='md'
        icon={Plus}
        label={t('sources.add')}
        testID='settings-provider-add'
        disabled={submitting() || busy()}
        onPress={() => openInstall()}
        class='w-full'
      />

      <If when={props.store.providerState() === 'loading' && !props.store.providers().length}>
        <MobileCardGroup>
          <View style={{ padding: 18, alignItems: 'center' }}>
            <MobileText role='body' tone='muted'>{t('sources.loading')}</MobileText>
          </View>
        </MobileCardGroup>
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
            <MobileCardGroup testID={`settings-provider-${id()}`}>
              <View testID={`settings-provider-${id()}-row`}>
                <If
                  when={builtin()}
                  else={
                    <MobileSwitchRow
                      label={value().display_name}
                      description={t('sources.plugin.meta', {
                        publisher: value().publisher,
                        version: value().version,
                        trust: trustDescription(current(), value().trust),
                      })}
                      checked={value().enabled}
                      disabled={busy()}
                      onChange={(enabled) => void setEnabled(id(), enabled)}
                      testID={`settings-provider-${id()}-toggle`}
                    />
                  }
                >
                  <MobileSettingRow
                    label={value().display_name}
                    description={t('sources.builtin.meta', { version: value().version })}
                  />
                </If>
              </View>

              <If when={pending()}>
                <View style={{ paddingHorizontal: 14, paddingBottom: 12 }}>
                  <Notice message={t('sources.pendingConsent')} />
                </View>
              </If>
              <If when={!!error()}>
                <View style={{ paddingHorizontal: 14, paddingBottom: 12 }}>
                  <Notice
                    error
                    message={t('sources.lastError', { code: error()!.code })}
                    retry={() => retryInfo(id())}
                    retryLabel={t('sources.retryState')}
                  />
                </View>
              </If>

              <If when={!builtin()}>
                <View
                  style={{
                    borderTopWidth: 1,
                    borderColor: mobileColor('border'),
                    paddingHorizontal: 14,
                    paddingVertical: 10,
                    gap: 10,
                  }}
                >
                  <View class='flex-row flex-wrap items-center' style={{ gap: 8 }}>
                    <MobileButton
                      variant='soft'
                      size='sm'
                      icon={expanded() === id() ? ChevronUp : ChevronDown}
                      label={expanded() === id()
                        ? t('sources.details.collapse')
                        : t('sources.details.show')}
                      testID={`settings-provider-${id()}-details`}
                      accessibilityLabel={expanded() === id()
                        ? t('sources.details.collapseLabel', { name: value().display_name })
                        : t('sources.details.expandLabel', { name: value().display_name })}
                      onPress={() => expanded.set(expanded() === id() ? '' : id())}
                    />
                    <MobileButton
                      variant='soft'
                      size='sm'
                      icon={RefreshCw}
                      label={t('sources.action.update')}
                      testID={`settings-provider-${id()}-update`}
                      accessibilityLabel={t('sources.action.updateLabel', {
                        name: value().display_name,
                      })}
                      disabled={busy()}
                      onPress={() => openInstall(id())}
                    />
                    <MobileButton
                      variant='cream'
                      size='sm'
                      icon={Trash2}
                      label={t('sources.action.remove')}
                      testID={`settings-provider-${id()}-remove`}
                      accessibilityLabel={t('sources.action.removeLabel', {
                        name: value().display_name,
                      })}
                      disabled={busy()}
                      onPress={() => openRemove(id())}
                    />
                  </View>
                </View>

                <If when={expanded() === id()}>
                  <View
                    testID={`settings-provider-${id()}-permissions`}
                    style={{
                      borderTopWidth: 1,
                      borderColor: mobileColor('border'),
                      padding: 14,
                      gap: 12,
                    }}
                  >
                    <DetailItem
                      label={t('sources.detail.publisher')}
                      value={value().publisher}
                    />
                    <DetailItem
                      label={t('sources.detail.signature')}
                      value={trustDescription(current(), value().trust)}
                    />
                    <DetailItem
                      label={t('sources.detail.domains')}
                      value={joinList(current()?.network_domains ?? [])
                        || t('sources.detail.domainsNone')}
                    />
                    <DetailItem
                      label={t('sources.detail.permissions')}
                      value={joinList(permissions(current()))
                        || t('sources.detail.permissionsNone')}
                    />
                    <If when={!!current()?.fingerprint}>
                      <DetailItem
                        label={t('sources.detail.fingerprint')}
                        value={current()!.fingerprint!}
                      />
                    </If>
                  </View>
                </If>
              </If>
            </MobileCardGroup>
          );
        }}
      </Each>

      <If when={props.store.providerState() === 'ready' && props.store.providers().length === 0}>
        <MobileCardGroup>
          <View style={{ padding: 18, alignItems: 'center' }}>
            <MobileText role='body' tone='muted'>{t('sources.empty')}</MobileText>
          </View>
        </MobileCardGroup>
      </If>

      <MobileSheet
        open={installOpen()}
        onOpenChange={(open) => {
          if (!open) closeInstall();
        }}
        title={installTarget()
          ? t('sources.install.updateTitle', { name: displayName(installTarget()) })
          : t('sources.add')}
        closeLabel={t('sources.action.cancel')}
        testID='settings-provider-install'
        footer={
          <View class='flex-row' style={{ gap: 10 }}>
            <View class='flex-1'>
              <MobileButton
                variant='cream'
                size='lg'
                label={t('sources.action.cancel')}
                onPress={closeInstall}
                class='w-full'
              />
            </View>
            <View class='flex-1'>
              <MobileButton
                variant='accent'
                size='lg'
                loading={submitting()}
                disabled={submitting()}
                label={installTarget()
                  ? t('sources.install.confirmUpdate')
                  : t('sources.install.confirmInstall')}
                testID='settings-provider-install-confirm'
                onPress={() => void submitInstall()}
                class='w-full'
              />
            </View>
          </View>
        }
      >
        <View style={{ gap: 8 }}>
          <MobileText role='caption' tone='muted' weight='semibold'>
            {t('sources.install.manifestLabel')}
          </MobileText>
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
            inputStyle={inputStyle()}
          />
        </View>
        <View style={{ gap: 8 }}>
          <MobileText role='caption' tone='muted' weight='semibold'>
            {t('sources.install.signatureLabel')}
          </MobileText>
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
            inputStyle={inputStyle()}
          />
        </View>
        <If when={!!installTarget()}>
          <View testID='settings-provider-key-change-row'>
            <MobileCardGroup>
              <MobileSwitchRow
                label={t('sources.install.allowKeyChange')}
                description={t('sources.install.allowKeyChangeDescription')}
                checked={approveKeyChange()}
                disabled={submitting()}
                onChange={approveKeyChange.set}
                testID='settings-provider-key-change'
              />
            </MobileCardGroup>
          </View>
        </If>
        <If when={!!formError()}>
          <Notice error message={resolveText(formError())} />
        </If>
      </MobileSheet>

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
        onConfirm={() => void confirmRemove()}
      />
    </SettingsGroupStack>
  );
}
