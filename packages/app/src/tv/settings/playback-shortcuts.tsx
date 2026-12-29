import { t, type TranslationKey } from 'nsh/i18n';
import { SettingsDivider, SettingsRow, SettingsSection } from '../../../../ui/src/tv';
import type { PlaybackShortcutAction } from '../../settings';

const remoteShortcuts: {
  action: PlaybackShortcutAction;
  label: TranslationKey;
  value: TranslationKey;
}[] = [
  { action: 'toggle', label: 'settings.shortcuts.toggle', value: 'settings.shortcuts.tvPlayPause' },
  {
    action: 'seekBack',
    label: 'settings.shortcuts.seekBack',
    value: 'settings.shortcuts.tvRewind',
  },
  {
    action: 'seekForward',
    label: 'settings.shortcuts.seekForward',
    value: 'settings.shortcuts.tvFastForward',
  },
  { action: 'reveal', label: 'settings.shortcuts.reveal', value: 'settings.shortcuts.tvDown' },
];

/** The TV remote's fixed media keys are a read-only guide, not desktop key capture. */
export function PlaybackShortcuts() {
  return (
    <SettingsSection title={t('settings.shortcuts.title')} testID='settings-shortcuts-editor'>
      <SettingsRow
        label={t('settings.shortcuts.tvReadOnly')}
        description={t('settings.shortcuts.tvReadOnlyDescription')}
      />
      <Each of={remoteShortcuts} key={(item) => item.action}>
        {(item) => (
          <>
            <SettingsDivider testID={`settings-shortcuts-${item().action}-divider`} />
            <SettingsRow label={t(item().label)} value={t(item().value)} />
          </>
        )}
      </Each>
    </SettingsSection>
  );
}
