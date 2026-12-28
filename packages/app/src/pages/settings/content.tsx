import { Database, Info, Monitor, Play, Server, ShieldCheck, UserRound } from 'nsh-icon-lucide';
import { type JSX, View } from 'nsh';
import { t, type TranslationKey } from 'nsh/i18n';
import { SettingsPanels } from '../../../../ui/src/index';
import { diagnosticsAvailable } from '../../diagnostics';
import { playbackDiagnosticsAvailable } from '../../playback-diagnostics';
import { SettingsAccount } from './account';
import { SettingsLocalData } from './local-data';
import { SettingsProviders } from './providers';

import type { Store } from '../../store';
import type { Updates } from '../../updates';
import type { LoginDialogProps } from '../account/login-contract';
import {
  PLAYBACK_QUALITIES,
  PLAYBACK_RATES,
  PLAYBACK_SEEK_STEPS,
  type PlaybackQuality,
  type PlaybackRate,
  type PlaybackSeekStep,
  type ThemeMode,
  type UpdateContentTiming,
} from '../../settings';
import type { LanguagePreference } from '../../i18n';

export type SettingsPanel =
  | 'appearance'
  | 'playback'
  | 'providers'
  | 'account'
  | 'local-data'
  | 'diagnostics'
  | 'about';

export const settingsPanels: { id: SettingsPanel; labelKey: TranslationKey; icon: string }[] = [
  { id: 'appearance', labelKey: 'settings.panel.appearance', icon: Monitor },
  { id: 'playback', labelKey: 'settings.panel.playback', icon: Play },
  { id: 'providers', labelKey: 'settings.panel.providers', icon: Server },
  { id: 'account', labelKey: 'settings.panel.account', icon: UserRound },
  { id: 'local-data', labelKey: 'settings.panel.localData', icon: Database },
  { id: 'diagnostics', labelKey: 'settings.panel.diagnostics', icon: ShieldCheck },
  { id: 'about', labelKey: 'settings.panel.about', icon: Info },
];

export function visibleSettingsPanels() {
  return settingsPanels.filter(
    (item) =>
      item.id !== 'diagnostics'
      || diagnosticsAvailable()
      || playbackDiagnosticsAvailable(),
  );
}

/** The short appearance choices both target layouts render with their own control. */
export const themeOptions: { value: ThemeMode; labelKey: TranslationKey }[] = [
  { value: 'system', labelKey: 'settings.theme.system' },
  { value: 'dark', labelKey: 'settings.theme.dark' },
  { value: 'light', labelKey: 'settings.theme.light' },
];

/** Language names come from each catalog, so Chinese stays readable in English too. */
export function languageOptions(): { value: LanguagePreference; label: string }[] {
  return [
    { value: 'system', label: t('settings.language.system') },
    { value: 'zh', label: t('language.name', { locale: 'zh' }) },
    { value: 'en', label: t('language.name', { locale: 'en' }) },
  ];
}

/** The same rates the player offers; each target chooses its control. */
export function playbackRateOptions(): { value: PlaybackRate; label: string }[] {
  return PLAYBACK_RATES.map((rate) => ({
    value: rate,
    label: t('settings.playback.rateOption', { rate }),
  }));
}

/** Quality choices use the player's automatic label and exact resolution labels. */
export function playbackQualityOptions(): { value: PlaybackQuality; label: string }[] {
  return PLAYBACK_QUALITIES.map((value) => ({
    value,
    label: value === 'auto' ? t('player.qualityAuto') : value,
  }));
}

/** Skip-interval choices use the same seconds unit as the player's seek controls. */
export function playbackSeekStepOptions(): { value: PlaybackSeekStep; label: string }[] {
  return PLAYBACK_SEEK_STEPS.map((seconds) => ({
    value: seconds,
    label: t('settings.playback.seekStepOption', { seconds }),
  }));
}

/** Release-note timing choices: off, before an update, or after it completes. */
export function updateContentTimingOptions(): {
  value: UpdateContentTiming;
  label: string;
}[] {
  return [
    { value: 'off', label: t('settings.updates.contentTimingOff') },
    { value: 'before', label: t('settings.updates.contentTimingBefore') },
    { value: 'after', label: t('settings.updates.contentTimingAfter') },
  ];
}

export type SettingsSectionProps = { store: Store; updates?: Updates };
export type SettingsSectionRenderer = (props: SettingsSectionProps) => JSX.Element;

/** Target pages supply only the controls that differ; common sections stay here. */
export type SettingsSectionRenderers = {
  appearance: SettingsSectionRenderer;
  playback: SettingsSectionRenderer;
  about: SettingsSectionRenderer;
  diagnostics: SettingsSectionRenderer;
};

export type SettingsContentProps = SettingsSectionProps & {
  panel: SettingsPanel;
  sections: SettingsSectionRenderers;
  sectionGap: number;
  openLogin?: boolean;
  loginDialog: (props: LoginDialogProps) => JSX.Element;
};

/** Shared settings state/content contract; target modules choose only presentation variants. */
export function SettingsContent(props: SettingsContentProps) {
  return (
    <SettingsPanels.Provider value={true}>
      <View style={{ gap: props.sectionGap }}>
        <If when={props.panel === 'appearance'}>
          {() => props.sections.appearance({ store: props.store, updates: props.updates })}
        </If>
        <If when={props.panel === 'playback'}>
          {() => props.sections.playback({ store: props.store, updates: props.updates })}
        </If>
        <If when={props.panel === 'providers'}>
          <SettingsProviders store={props.store} />
        </If>
        <If when={props.panel === 'account'}>
          <SettingsAccount
            store={props.store}
            updates={props.updates}
            openLogin={props.openLogin}
            active={() => props.panel === 'account'}
            loginDialog={props.loginDialog}
          />
        </If>
        <If when={props.panel === 'local-data'}>
          <SettingsLocalData store={props.store} />
        </If>
        <If when={props.panel === 'diagnostics'}>
          {() => props.sections.diagnostics({ store: props.store, updates: props.updates })}
        </If>
        <If when={props.panel === 'about'}>
          {() => props.sections.about({ store: props.store, updates: props.updates })}
        </If>
      </View>
    </SettingsPanels.Provider>
  );
}
