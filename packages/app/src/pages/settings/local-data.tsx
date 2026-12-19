import { signal, type ViewRef } from 'nsh';
import { t } from 'nsh/i18n';
import { Button } from 'nsh-longbridge';
import { ConfirmDialog, focusClass, SettingsRow, SettingsSection } from '../../../../ui/src/index';

import type { Store } from '../../store';

/** Reset is the only local-data action we can confirm; no cache capacity is invented. */
export function SettingsLocalData(props: { store: Store }) {
  const settings = props.store.settings;
  const confirm = signal(false);
  const pending = signal(false);
  const failed = signal(false);
  let source: ViewRef | undefined;
  return (
    <SettingsSection title={t('settings.localData.title')}>
      <SettingsRow label={t('settings.localData.reset')} testID='settings-local-data-row'>
        <Button
          class={focusClass()}
          variant='ghost'
          size='sm'
          testID='settings-reset'
          ref={(ref) => {
            source = ref;
          }}
          disabled={settings.isDefault()}
          onPress={() => {
            failed.set(false);
            confirm.set(true);
          }}
          accessibilityLabel={t('settings.localData.reset')}
        >
          {t('settings.localData.reset')}
        </Button>
      </SettingsRow>
      <ConfirmDialog
        open={confirm()}
        testID='settings-reset-confirm'
        title={t('settings.localData.resetTitle')}
        description={t('settings.localData.resetDescription')}
        confirmLabel={t('settings.localData.reset')}
        pending={pending()}
        error={failed() ? settings.error() : undefined}
        onOpenChange={({ open }) => confirm.set(open)}
        returnFocus={() => source?.focus()}
        onConfirm={() => {
          pending.set(true);
          settings.reset();
          void settings.flush().then(() => {
            pending.set(false);
            const failure = settings.error();
            failed.set(!!failure);
            if (!failure) confirm.set(false);
          });
        }}
      />
    </SettingsSection>
  );
}
