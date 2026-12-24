import { signal, View } from 'nsh';
import { t } from 'nsh/i18n';
import { Select, ToggleGroup, ToggleGroupItem } from 'nsh-longbridge';
import {
  SettingsSection,
  SettingsSectionHeadings,
  space,
  tvFocusClass,
  UiText,
} from '../../../../ui/src/index';
import { playbackDiagnosticRows } from '../../playback-diagnostics';
import {
  PlaybackDiagnosticsReadout,
  PlaybackDiagnosticsRule,
} from '../../playback-diagnostics-view';

import type { Store } from '../../store';

/** Local-only playback summaries shared by the desktop and TV diagnostics panels. */
export function SettingsPlaybackDiagnostics(props: { store: Store }) {
  const diagnostics = props.store.playbackDiagnostics;
  const selected = signal(0);
  const headings = SettingsSectionHeadings();
  const sessions = () => diagnostics.history();
  const index = () => Math.min(selected(), Math.max(0, sessions().length - 1));
  const current = () => sessions()[index()];
  const rows = () =>
    playbackDiagnosticRows(current(), (providerId) => props.store.providerName(providerId));
  const tv = () => props.store.target === 'tv';
  const multiple = () => sessions().length > 1;
  const select = (value: string) => {
    const next = Number(value);
    if (Number.isInteger(next) && next >= 0 && next < sessions().length) selected.set(next);
  };
  const sessionSwitcher = (
    <View
      testID='settings-playback-diagnostics-session-row'
      class='flex-row flex-wrap items-center'
      style={{ gap: space('sm') }}
    >
      <UiText role='meta' tone='muted'>
        {t('settings.diagnostics.playback.session')}
      </UiText>
      <If
        when={tv()}
        else={
          <Select
            value={String(index())}
            onChange={(event) => select(event.value ?? '')}
            testID='settings-playback-diagnostics-session'
            style={{ minWidth: 200 }}
            accessibilityLabel={t('settings.diagnostics.playback.session')}
            items={sessions().map((_session, sessionIndex) => ({
              value: String(sessionIndex),
              title: t('settings.diagnostics.playback.sessionOption', {
                index: sessionIndex + 1,
              }),
            }))}
          />
        }
      >
        <ToggleGroup
          value={[String(index())]}
          onChange={({ value }) => {
            if (value[0] !== undefined) select(value[0]);
          }}
          accessibilityLabel={t('settings.diagnostics.playback.session')}
          testID='settings-playback-diagnostics-session'
        >
          <Each
            of={sessions()}
            key={(session) => `${session.started_at}:${session.recorded_at ?? ''}`}
          >
            {(_session, sessionIndex) => (
              <ToggleGroupItem
                class={tvFocusClass('chip')}
                value={String(sessionIndex())}
                testID={`settings-playback-diagnostics-session-${sessionIndex()}`}
              >
                {t('settings.diagnostics.playback.sessionOption', {
                  index: sessionIndex() + 1,
                })}
              </ToggleGroupItem>
            )}
          </Each>
        </ToggleGroup>
      </If>
    </View>
  );
  return (
    <View testID='settings-playback-diagnostics' style={{ gap: space('xs') }}>
      <SettingsSection title={t('settings.diagnostics.playback.title')}>
        <View class='w-full min-w-0' style={{ padding: space('md'), gap: space('md') }}>
          <If when={!headings || multiple()}>
            <>
              <View
                class='w-full min-w-0 flex-row flex-wrap items-center justify-between'
                style={{ gap: space('sm') }}
              >
                <If when={!headings}>
                  <UiText role='title' accessibilityLevel={2}>
                    {t('settings.diagnostics.playback.title')}
                  </UiText>
                </If>
                <If when={multiple()}>{sessionSwitcher}</If>
              </View>
              <PlaybackDiagnosticsRule
                testID={multiple() ? 'settings-playback-diagnostics-session-divider' : undefined}
              />
            </>
          </If>
          <If
            when={sessions().length > 0}
            else={
              <View
                testID={diagnostics.loaded()
                  ? 'settings-playback-diagnostics-empty'
                  : 'settings-playback-diagnostics-loading'}
                class='w-full min-w-0'
                style={{ paddingVertical: space('xs') }}
              >
                <UiText role='body' tone='muted'>
                  {diagnostics.loaded()
                    ? t('settings.diagnostics.playback.empty')
                    : t('settings.diagnostics.playback.loading')}
                </UiText>
              </View>
            }
          >
            <PlaybackDiagnosticsReadout rows={rows} idPrefix='settings-playback-diagnostic' />
          </If>
        </View>
      </SettingsSection>
    </View>
  );
}
