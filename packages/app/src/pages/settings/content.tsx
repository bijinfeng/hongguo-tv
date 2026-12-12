import { Database, Download, Info, Monitor, Play, ShieldCheck, UserRound } from 'nsh-icon-lucide';
import { View, type JSX } from 'nsh';
import { SettingsPanels } from '@hongguo/ui';
import { diagnosticsAvailable } from '../../diagnostics';
import { SettingsAccount } from './account';
import { SettingsAbout } from './about';
import { SettingsLocalData } from './local-data';

import type { Store } from '../../store';
import type { Updates } from '../../updates';
import { PLAYBACK_RATES, type PlaybackRate, type ThemeMode } from '../../settings';

export type SettingsPanel =
  | 'appearance'
  | 'playback'
  | 'account'
  | 'updates'
  | 'local-data'
  | 'diagnostics'
  | 'about';

export const settingsPanels: { id: SettingsPanel; label: string; icon: string }[] = [
  { id: 'appearance', label: '外观', icon: Monitor },
  { id: 'playback', label: '播放', icon: Play },
  { id: 'account', label: '账号', icon: UserRound },
  { id: 'updates', label: '应用更新', icon: Download },
  { id: 'local-data', label: '本机数据', icon: Database },
  { id: 'diagnostics', label: '诊断数据', icon: ShieldCheck },
  { id: 'about', label: '关于', icon: Info },
];

export function visibleSettingsPanels(updates?: Updates) {
  return settingsPanels.filter(
    (item) =>
      (item.id !== 'updates' || !!updates) && (item.id !== 'diagnostics' || diagnosticsAvailable()),
  );
}

/** The short appearance choices both target layouts render with their own control. */
export const themeOptions: { value: ThemeMode; label: string }[] = [
  { value: 'system', label: '跟随系统' },
  { value: 'dark', label: '深色' },
  { value: 'light', label: '浅色' },
];

/** The same rates the player offers; each target chooses its control. */
export const playbackRateOptions: { value: PlaybackRate; label: string }[] = PLAYBACK_RATES.map(
  (rate) => ({ value: rate, label: `${rate}×` }),
);

export type SettingsSectionProps = { store: Store; updates?: Updates };
export type SettingsSectionRenderer = (props: SettingsSectionProps) => JSX.Element;

/** Target pages supply only the controls that differ; common sections stay here. */
export type SettingsSectionRenderers = {
  appearance: SettingsSectionRenderer;
  playback: SettingsSectionRenderer;
  updates: SettingsSectionRenderer;
  diagnostics: SettingsSectionRenderer;
};

export type SettingsContentProps = SettingsSectionProps & {
  panel: SettingsPanel;
  sections: SettingsSectionRenderers;
  sectionGap: number;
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
        <If when={props.panel === 'account'}>
          <SettingsAccount store={props.store} />
        </If>
        <If when={props.panel === 'updates' && !!props.updates}>
          {() => props.sections.updates({ store: props.store, updates: props.updates })}
        </If>
        <If when={props.panel === 'local-data'}>
          <SettingsLocalData store={props.store} />
        </If>
        <If when={props.panel === 'diagnostics'}>
          {() => props.sections.diagnostics({ store: props.store, updates: props.updates })}
        </If>
        <If when={props.panel === 'about'}>
          <SettingsAbout updates={props.updates} />
        </If>
      </View>
    </SettingsPanels.Provider>
  );
}
