import { signal, View } from 'nsh';
import { t } from 'nsh/i18n';
import { ToggleGroup, ToggleGroupItem } from 'nsh-ui';
import {
  SettingsSection,
  SettingsSectionHeadings,
  SettingsSectionStack,
  SettingsToggleRow,
  space,
  tvFocusClass,
  UiText,
} from '../../../../ui/src/tv';
import { diagnosticsAvailable } from '../../diagnostics';
import { playbackDiagnosticRows } from '../../playback-diagnostics';
import {
  PlaybackDiagnosticsReadout,
  PlaybackDiagnosticsRule,
} from '../../playback-diagnostics-view';

import type { Store } from '../../store';

/** TV reporting is opt-in; local playback summaries never require a report host. */
export function SettingsDiagnostics(props: { store: Store }) {
  const settings = props.store.settings;
  return (
    <SettingsSectionStack>
      <If when={diagnosticsAvailable()}>
        <SettingsSection
          title={t('settings.diagnostics.title')}
          testID='settings-diagnostics-section'
        >
          <SettingsToggleRow
            label={t('settings.diagnostics.send')}
            description={t('settings.diagnostics.sendDescription')}
            rowTestID='settings-diagnostics-row'
            testID='settings-diagnostics'
            checked={settings.diagnosticsReporting()}
            disabled={!settings.loaded()}
            onChange={(checked) => {
              void settings.setDiagnosticsReporting(checked);
            }}
            error={settings.failedKey() === 'diagnosticsReporting' ? settings.error() : undefined}
          />
        </SettingsSection>
      </If>
      <SettingsPlaybackDiagnostics store={props.store} />
    </SettingsSectionStack>
  );
}

/** TV owns its remote-visible session choices and their retained session identity. */
export function SettingsPlaybackDiagnostics(props: { store: Store }) {
  const diagnostics = props.store.playbackDiagnostics;
  const selected = signal('');
  const headings = SettingsSectionHeadings();
  const sessions = () => diagnostics.history();
  const sessionId = (session: ReturnType<typeof sessions>[number]) =>
    `${session.started_at}:${session.recorded_at ?? ''}`;
  const index = () =>
    Math.max(0, sessions().findIndex((session) => sessionId(session) === selected()));
  const current = () => sessions()[index()];
  const rows = () =>
    playbackDiagnosticRows(current(), (providerId) => props.store.providerName(providerId));
  const multiple = () => sessions().length > 1;
  const select = (value: string) => {
    const next = sessions()[Number(value)];
    if (next) selected.set(sessionId(next));
  };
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
                <If when={multiple()}>
                  <View
                    testID='settings-playback-diagnostics-session-row'
                    class='flex-row flex-wrap items-center'
                    style={{ gap: space('sm') }}
                  >
                    <UiText role='meta' tone='muted'>
                      {t('settings.diagnostics.playback.session')}
                    </UiText>
                    <ToggleGroup
                      value={[String(index())]}
                      onChange={({ value }) => {
                        if (value[0] !== undefined) select(value[0]);
                      }}
                      accessibilityLabel={t('settings.diagnostics.playback.session')}
                      testID='settings-playback-diagnostics-session'
                    >
                      <Each of={sessions()} key={sessionId}>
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
                  </View>
                </If>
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
