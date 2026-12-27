import { View } from 'nsh';
import { t } from 'nsh/i18n';
import { Button } from 'nsh-ui';
import {
  ConfirmDialog,
  focusClass,
  Notice,
  RemoteTextEntry,
  SettingsDivider,
  SettingsRow,
  SettingsSection,
  SettingsToggleRow,
  SidePanel,
  space,
  UiText,
} from '../../../../ui/src/index';
import { resolveText } from '../../i18n';
import {
  createProvidersController,
  joinList,
  permissions,
  trustDescription,
} from './providers-controller';

import type { Store } from '../../store';

/** Content-source inventory and plugin lifecycle inside the shared settings panel. */
export function SettingsProviders(props: { store: Store }) {
  const controller = createProvidersController(props);
  const {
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
    displayName,
    openInstall,
    closeInstall,
    submitInstall,
    setEnabled,
    confirmEnable,
    confirmRemove,
    retryInfo,
    enableDescription,
  } = controller;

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
          class={focusClass('primary')}
          variant='default'
          size='sm'
          testID='settings-provider-add'
          ref={(ref) => {
            refs.addButton = ref;
          }}
          disabled={submitting()}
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
                      class={focusClass()}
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
                      class={focusClass()}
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
                      class={focusClass()}
                      variant='ghost'
                      size='sm'
                      testID={`settings-provider-${id()}-remove`}
                      disabled={busy()}
                      onPress={() => {
                        dialogError.set(undefined);
                        notice.set(undefined);
                        refs.removeFocusId = id();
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
        initialFocus={() => refs.manifestInput?.focus()}
        returnFocus={() => {
          const source = installTarget() ? refs.updateButtons.get(installTarget()) : refs.addButton;
          source?.focus();
        }}
        footer={
          <View class='flex-row justify-end' style={{ gap: space('sm') }}>
            <Button
              class={focusClass()}
              variant='ghost'
              onPress={closeInstall}
              accessibilityLabel={t('sources.install.cancelLabel')}
            >
              {t('sources.action.cancel')}
            </Button>
            <Button
              class={focusClass('primary')}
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
          activation={tv() ? 'confirm' : 'direct'}
          placeholder={t('sources.install.manifestPlaceholder')}
          disabled={submitting()}
          autoCorrect={false}
          invalid={!!formError()}
          maxLength={512 * 1024}
          testID='settings-provider-manifest'
          inputRef={(ref) => {
            refs.manifestInput = ref;
          }}
        />
        <RemoteTextEntry
          label={t('sources.install.signatureLabel')}
          value={signature()}
          onChange={({ value }) => signature.set(value)}
          activation={tv() ? 'confirm' : 'direct'}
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
            tv={tv()}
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
          if (!open) {
            enableTarget.set('');
            dialogError.set(undefined);
          }
        }}
        returnFocus={() => {
          const source = refs.detailButtons.get(enableTarget() || refs.enableFocusId);
          source?.focus();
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
          if (!open) {
            removeTarget.set('');
            dialogError.set(undefined);
          }
        }}
        returnFocus={() => {
          const id = removeTarget() || refs.removeFocusId;
          const source = provider(id) ? refs.detailButtons.get(id) : refs.addButton;
          source?.focus();
        }}
        onConfirm={() => void confirmRemove()}
      />
    </SettingsSection>
  );
}
