import { signal, View } from 'nsh';
import { t } from 'nsh/i18n';
import { Notice } from '../../../../ui/src/mobile';
import {
  MobileCardGroup,
  MobileChoiceChips,
  mobileColor,
  MobileSwitchRow,
  MobileTag,
  MobileText,
} from '../../../../ui/src/mobile';
import { diagnosticsAvailable } from '../../diagnostics';
import { type PlaybackDiagnosticRow, playbackDiagnosticRows } from '../../playback-diagnostics';
import { SettingsGroupStack } from './common';
import type { Store } from '../../store';

const KNOWN_KEYS: readonly string[] = [
  'status',
  'provider',
  'recorded',
  'prepare',
  'load',
  'first-frame',
  'quality',
  'codec',
  'size',
  'duration',
  'bitrate',
  'dropped',
  'error',
];

/** Mobile diagnostics: the opt-in report switch plus the last local playback summaries. */
export function MobileDiagnostics(props: { store: Store }) {
  const settings = props.store.settings;
  const diagnostics = props.store.playbackDiagnostics;
  const selected = signal('');
  const sessions = () => diagnostics.history();
  const sessionId = (session: ReturnType<typeof sessions>[number]) =>
    `${session.started_at}:${session.recorded_at ?? ''}`;
  const index = () =>
    Math.max(0, sessions().findIndex((session) => sessionId(session) === selected()));
  const current = () => sessions()[index()];
  const rows = () =>
    playbackDiagnosticRows(current(), (providerId) => props.store.providerName(providerId));
  const byKey = () => {
    const map: Record<string, PlaybackDiagnosticRow> = {};
    for (const row of rows()) map[row.key] = row;
    return map;
  };
  const rowsFor = (keys: readonly string[]) => {
    const map = byKey();
    return keys
      .map((key) => map[key])
      .filter((row): row is PlaybackDiagnosticRow => row !== undefined);
  };
  const metricRows = () => rowsFor(['prepare', 'load', 'first-frame']);
  const mediaRows = () => rowsFor(['quality', 'codec', 'size', 'duration', 'bitrate']);
  const playbackRows = () => {
    const map = byKey();
    return [
      ...rowsFor(['dropped', 'error']),
      ...Object.keys(map)
        .filter((key) => !KNOWN_KEYS.includes(key))
        .map((key) => map[key]),
    ];
  };
  const status = () => byKey()['status'];
  const provider = () => byKey()['provider'];
  const recorded = () => byKey()['recorded'];
  return (
    <SettingsGroupStack>
      <If when={diagnosticsAvailable()}>
        <MobileCardGroup testID='settings-diagnostics-reporting-group'>
          <View testID='settings-diagnostics-row'>
            <MobileSwitchRow
              label={t('settings.diagnostics.send')}
              description={t('settings.diagnostics.sendDescription')}
              checked={settings.diagnosticsReporting()}
              disabled={!settings.loaded()}
              onChange={(checked) => {
                void settings.setDiagnosticsReporting(checked);
              }}
              testID='settings-diagnostics'
            />
          </View>
          <If when={settings.failedKey() === 'diagnosticsReporting'}>
            <View style={{ paddingHorizontal: 14, paddingBottom: 12 }}>
              <Notice
                error
                message={settings.error() ?? ''}
                retry={settings.retry}
              />
            </View>
          </If>
        </MobileCardGroup>
      </If>

      <View testID='settings-playback-diagnostics' style={{ gap: 10 }}>
        <MobileText role='body' weight='bold'>
          {t('settings.diagnostics.playback.title')}
        </MobileText>
        <If when={sessions().length > 1}>
          <MobileChoiceChips
            singleRow
            accessibilityLabel={t('settings.diagnostics.playback.session')}
            value={String(index())}
            onChange={(value) => {
              const next = Number(value);
              const session = sessions()[next];
              if (Number.isInteger(next) && session) selected.set(sessionId(session));
            }}
            options={sessions().map((_session, sessionIndex) => ({
              value: String(sessionIndex),
              label: t('settings.diagnostics.playback.sessionOption', {
                index: sessionIndex + 1,
              }),
              testID: `settings-playback-diagnostics-session-${sessionIndex}`,
            }))}
            testID='settings-playback-diagnostics-session'
          />
        </If>

        <If
          when={sessions().length > 0}
          else={
            <MobileCardGroup>
              <View
                testID={diagnostics.loaded()
                  ? 'settings-playback-diagnostics-empty'
                  : 'settings-playback-diagnostics-loading'}
                style={{ padding: 18 }}
              >
                <MobileText role='body' tone='muted' align='center'>
                  {diagnostics.loaded()
                    ? t('settings.diagnostics.playback.empty')
                    : t('settings.diagnostics.playback.loading')}
                </MobileText>
              </View>
            </MobileCardGroup>
          }
        >
          <MobileCardGroup style={{ padding: 14, gap: 10 }}>
            <View class='flex-row flex-wrap items-center justify-between' style={{ gap: 10 }}>
              <If when={status()}>
                <View
                  testID='settings-playback-diagnostic-status'
                  class='flex-row items-center'
                  style={{ gap: 6 }}
                >
                  <MobileText role='caption' tone='muted'>
                    {t(status()!.labelKey)}
                  </MobileText>
                  <MobileTag
                    label={status()!.value}
                    tone={status()!.tone === 'error' ? 'accent' : 'neutral'}
                  />
                </View>
              </If>
              <If when={provider()}>
                <View
                  testID='settings-playback-diagnostic-provider'
                  class='flex-row items-center'
                  style={{ gap: 6 }}
                >
                  <MobileText role='caption' tone='muted'>
                    {t(provider()!.labelKey)}
                  </MobileText>
                  <MobileText role='meta' weight='semibold'>{provider()!.value}</MobileText>
                </View>
              </If>
            </View>
          </MobileCardGroup>

          <MobileCardGroup>
            <View style={{ padding: 14, gap: 10 }}>
              <MobileText role='caption' tone='muted' weight='semibold'>
                {t('player.diagnostics.group.startup')}
              </MobileText>
              <View class='flex-row' style={{ gap: 8 }}>
                <Each of={metricRows()} key={(row) => row.key}>
                  {(row) => (
                    <View
                      testID={`settings-playback-diagnostic-${row().key}`}
                      class='flex-1 min-w-0'
                      style={{ gap: 2 }}
                    >
                      <MobileText role='caption' tone='muted'>
                        {t(row().labelKey)}
                      </MobileText>
                      <MobileText role='body' weight='semibold'>{row().value}</MobileText>
                    </View>
                  )}
                </Each>
              </View>
            </View>

            <View
              style={{
                borderTopWidth: 1,
                borderColor: mobileColor('border'),
                padding: 14,
                gap: 10,
              }}
            >
              <MobileText role='caption' tone='muted' weight='semibold'>
                {t('player.diagnostics.group.media')}
              </MobileText>
              <Each of={mediaRows()} key={(row) => row.key}>
                {(row) => (
                  <View
                    testID={`settings-playback-diagnostic-${row().key}`}
                    style={{ gap: 2 }}
                  >
                    <View
                      class='flex-row items-baseline justify-between'
                      style={{ gap: 12 }}
                    >
                      <MobileText role='caption' tone='muted'>
                        {t(row().labelKey)}
                      </MobileText>
                      <MobileText role='meta' weight='semibold' align='end'>
                        {row().value}
                      </MobileText>
                    </View>
                    <If when={!!row().description}>
                      <MobileText role='caption' tone='muted'>
                        {row().description ?? ''}
                      </MobileText>
                    </If>
                  </View>
                )}
              </Each>
            </View>

            <View
              style={{
                borderTopWidth: 1,
                borderColor: mobileColor('border'),
                padding: 14,
                gap: 10,
              }}
            >
              <MobileText role='caption' tone='muted' weight='semibold'>
                {t('player.diagnostics.group.playback')}
              </MobileText>
              <Each of={playbackRows()} key={(row) => row.key}>
                {(row) => (
                  <View
                    testID={`settings-playback-diagnostic-${row().key}`}
                    style={{ gap: 2 }}
                  >
                    <View
                      class='flex-row items-baseline justify-between'
                      style={{ gap: 12 }}
                    >
                      <MobileText role='caption' tone='muted'>
                        {t(row().labelKey)}
                      </MobileText>
                      <MobileText
                        role='meta'
                        weight='semibold'
                        tone={row().tone === 'error' ? 'accent' : undefined}
                        align='end'
                      >
                        {row().value}
                      </MobileText>
                    </View>
                    <If when={!!row().description}>
                      <MobileText role='caption' tone='muted'>
                        {row().description ?? ''}
                      </MobileText>
                    </If>
                  </View>
                )}
              </Each>
            </View>

            <If when={recorded()}>
              <View
                testID='settings-playback-diagnostic-recorded'
                style={{
                  borderTopWidth: 1,
                  borderColor: mobileColor('border'),
                  paddingHorizontal: 14,
                  paddingVertical: 12,
                }}
              >
                <MobileText role='caption' tone='muted'>
                  {t(recorded()!.labelKey)} {recorded()!.value}
                </MobileText>
              </View>
            </If>
          </MobileCardGroup>
        </If>
      </View>
    </SettingsGroupStack>
  );
}
