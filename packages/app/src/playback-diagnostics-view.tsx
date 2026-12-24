import { fontScale, type JSX, signal, Text, token, View } from 'nsh';
import { t } from 'nsh/i18n';
import {
  Badge,
  DescriptionDetails,
  DescriptionItem,
  DescriptionList,
  DescriptionTerm,
  ThemeScope,
} from 'nsh-longbridge';
import {
  border,
  space,
  textLineHeight,
  type TextRole,
  textSize,
  textWeight,
  weight,
} from '../../ui/src/index';
import { type PlaybackDiagnosticRow, UNAVAILABLE_DIAGNOSTIC_VALUE } from './playback-diagnostics';

const STARTUP_KEYS = ['prepare', 'load', 'first-frame'] as const;
const MEDIA_KEYS = ['quality', 'codec', 'size', 'duration', 'bitrate'] as const;
const PLAYBACK_KEYS = ['dropped', 'error'] as const;
const SUMMARY_KEYS: readonly string[] = ['status', 'provider', 'recorded'];
const KNOWN_KEYS: readonly string[] = [
  ...SUMMARY_KEYS,
  ...STARTUP_KEYS,
  ...MEDIA_KEYS,
  ...PLAYBACK_KEYS,
];

type ReadoutTone = 'default' | 'muted' | 'error';

/** One text role on the page or cinema surface; the panel's own palette is not scoped by ThemeScope. */
function ReadoutText(props: {
  cinema: boolean;
  role: TextRole;
  tone?: ReadoutTone;
  strong?: boolean;
  children?: JSX.Element;
}) {
  const color = () => {
    const tone = props.tone ?? 'default';
    if (props.cinema) {
      return tone === 'muted' ? token('cinema-muted') : token('cinema-foreground');
    }
    if (tone === 'muted') return token('muted-foreground');
    if (tone === 'error') return token('destructive');
    return token('foreground');
  };
  return (
    <Text
      class='min-w-0 tabular-nums'
      style={{
        fontSize: textSize(props.role),
        lineHeight: textLineHeight(props.role),
        fontWeight: props.strong ? weight.strong() : textWeight(props.role),
        color: color(),
      }}
    >
      {props.children}
    </Text>
  );
}

/** A hairline shared by the readout groups and the settings session header. */
export function PlaybackDiagnosticsRule(props: { cinema?: boolean; testID?: string }) {
  return (
    <View
      testID={props.testID}
      accessibilityElementsHidden
      style={{
        height: border,
        backgroundColor: token(props.cinema ? 'cinema-active' : 'divider-subtle'),
      }}
    />
  );
}

const statusVariant = (
  tone?: PlaybackDiagnosticRow['tone'],
): 'destructive' | 'success' | 'info' | 'secondary' =>
  tone === 'error'
    ? 'destructive'
    : tone === 'success'
    ? 'success'
    : tone === 'info'
    ? 'info'
    : 'secondary';

/**
 * The shared read-only playback readout: a status summary, prominent startup timings, grouped
 * media and playback details, and the recorded time. Columns follow the measured width and the
 * system text scale; at large TV text it collapses to one column instead of squeezing values.
 */
export function PlaybackDiagnosticsReadout(props: {
  rows: () => PlaybackDiagnosticRow[];
  idPrefix: string;
  valueIdPrefix?: string;
  cinema?: boolean;
  /** A tighter type and spacing scale for the floating cinema HUD. */
  compact?: boolean;
}) {
  const width = signal(0);
  const cinema = () => props.cinema === true;
  const compact = () => props.compact === true;
  const scaled = () => Math.max(1, fontScale());
  const labelRole = (): TextRole => (compact() ? 'caption' : 'meta');
  const valueRole = (): TextRole => (compact() ? 'meta' : 'body');
  const headlineRole = (): TextRole => (compact() ? 'body' : 'title');
  const listSize = () => (compact() ? 'sm' : 'md');
  const rootGap = () => space(compact() ? 'xs' : 'md');
  const sectionGap = () => space(compact() ? 'xs' : 'sm');
  const inlineGap = () => space(compact() ? 'xs' : 'sm');
  const rowId = (key: string) => `${props.idPrefix}-${key}`;
  const valueId = (key: string) =>
    props.valueIdPrefix ? `${props.valueIdPrefix}-${key}` : undefined;

  const byKey = () => {
    const map: Record<string, PlaybackDiagnosticRow> = {};
    for (const row of props.rows()) map[row.key] = row;
    return map;
  };
  const rowsFor = (keys: readonly string[]) => {
    const map = byKey();
    return keys
      .map((key) => map[key])
      .filter((row): row is PlaybackDiagnosticRow => row !== undefined);
  };
  const extraRows = () => {
    const map = byKey();
    return Object.keys(map)
      .filter((key) => !KNOWN_KEYS.includes(key))
      .map((key) => map[key]);
  };
  const metrics = () => rowsFor(STARTUP_KEYS);
  const media = () => rowsFor(MEDIA_KEYS);
  const playback = () => [...rowsFor(PLAYBACK_KEYS), ...extraRows()];
  const status = () => byKey()['status'];
  const provider = () => byKey()['provider'];
  const recorded = () => byKey()['recorded'];
  const bitrateNote = () => byKey()['bitrate']?.description;

  /** Startup readings fit three columns in both the settings panel and the compact HUD. */
  const metricColumns = () => {
    if (width() <= 0) return 1;
    const unit = (compact() ? 78 : 100) * scaled();
    const gap = space(compact() ? 'sm' : 'md');
    if (width() >= unit * 3 + gap * 2) return 3;
    if (width() >= unit * 2 + gap) return 2;
    return 1;
  };

  /** Up to three media columns, collapsing as the measured width or text scale demands. */
  const detailColumns = () => {
    if (width() <= 0) return 1;
    const gap = space(compact() ? 'sm' : 'lg');
    const threeColumn = (compact() ? 88 : 168) * scaled();
    const twoColumn = (compact() ? 88 : 150) * scaled();
    if (width() >= threeColumn * 3 + gap * 2) return 3;
    if (width() >= twoColumn * 2 + gap) return 2;
    return 1;
  };

  return (
    <View
      class='w-full min-w-0'
      style={{ gap: rootGap() }}
      onLayout={({ bounds }) => {
        if (bounds.size.width > 0) width.set(bounds.size.width);
      }}
    >
      <View
        class='w-full min-w-0 flex-row flex-wrap items-center justify-between'
        style={{ gap: inlineGap() }}
      >
        <If when={status()}>
          <View
            testID={rowId('status')}
            class='flex-row items-center'
            style={{ gap: inlineGap() }}
          >
            <ReadoutText cinema={cinema()} role={labelRole()} tone='muted'>
              {t(status()!.labelKey)}
            </ReadoutText>
            <View testID={valueId('status')}>
              <Badge variant={statusVariant(status()!.tone)} presentation='dot'>
                {status()!.value}
              </Badge>
            </View>
          </View>
        </If>
        <If when={provider()}>
          <View
            testID={rowId('provider')}
            class='flex-row items-center'
            style={{ gap: inlineGap() }}
          >
            <ReadoutText cinema={cinema()} role={labelRole()} tone='muted'>
              {t(provider()!.labelKey)}
            </ReadoutText>
            <View testID={valueId('provider')} class='min-w-0'>
              <ReadoutText cinema={cinema()} role={valueRole()} strong>
                {provider()!.value}
              </ReadoutText>
            </View>
          </View>
        </If>
      </View>

      <PlaybackDiagnosticsRule cinema={cinema()} />

      <View class='w-full min-w-0' style={{ gap: sectionGap() }}>
        <ReadoutText cinema={cinema()} role={labelRole()} strong>
          {t('player.diagnostics.group.startup')}
        </ReadoutText>
        <ThemeScope
          tokens={{
            'description-list-column-gap': space(compact() ? 'sm' : 'md'),
            'description-list-row-gap': space(compact() ? 'xs' : 'md'),
          }}
        >
          <DescriptionList
            orientation='vertical'
            columns={metricColumns()}
            size={listSize()}
            accessibilityLabel={t('player.diagnostics.group.startup')}
          >
            <Each of={metrics()} key={(row) => row.key}>
              {(row) => (
                <DescriptionItem testID={rowId(row().key)} class='min-w-0'>
                  <DescriptionTerm>
                    <ReadoutText cinema={cinema()} role={labelRole()} tone='muted'>
                      {t(row().labelKey)}
                    </ReadoutText>
                  </DescriptionTerm>
                  <DescriptionDetails>
                    <View testID={valueId(row().key)} class='w-full min-w-0'>
                      <ReadoutText
                        cinema={cinema()}
                        role={headlineRole()}
                        strong={compact()}
                        tone={row().value === UNAVAILABLE_DIAGNOSTIC_VALUE ? 'muted' : 'default'}
                      >
                        {row().value}
                      </ReadoutText>
                    </View>
                  </DescriptionDetails>
                </DescriptionItem>
              )}
            </Each>
          </DescriptionList>
        </ThemeScope>
      </View>

      <PlaybackDiagnosticsRule cinema={cinema()} />

      <View class='w-full min-w-0' style={{ gap: sectionGap() }}>
        <ReadoutText cinema={cinema()} role={labelRole()} strong>
          {t('player.diagnostics.group.media')}
        </ReadoutText>
        <ThemeScope
          tokens={{
            'description-list-column-gap': space(compact() ? 'sm' : 'lg'),
            'description-list-row-gap': space(compact() ? 'xs' : 'md'),
          }}
        >
          <DescriptionList
            orientation='vertical'
            columns={detailColumns()}
            size={listSize()}
            accessibilityLabel={t('player.diagnostics.group.media')}
          >
            <Each of={media()} key={(row) => row.key}>
              {(row) => (
                <DescriptionItem testID={rowId(row().key)} class='min-w-0'>
                  <DescriptionTerm>
                    <ReadoutText cinema={cinema()} role={labelRole()} tone='muted'>
                      {t(row().labelKey)}
                    </ReadoutText>
                  </DescriptionTerm>
                  <DescriptionDetails>
                    <View testID={valueId(row().key)} class='w-full min-w-0'>
                      <ReadoutText
                        cinema={cinema()}
                        role={valueRole()}
                        tone={row().value === UNAVAILABLE_DIAGNOSTIC_VALUE ? 'muted' : 'default'}
                      >
                        {row().value}
                      </ReadoutText>
                    </View>
                  </DescriptionDetails>
                </DescriptionItem>
              )}
            </Each>
          </DescriptionList>
        </ThemeScope>
        <If when={bitrateNote()}>
          <ReadoutText cinema={cinema()} role='caption' tone='muted'>
            {bitrateNote()!}
          </ReadoutText>
        </If>
      </View>

      <PlaybackDiagnosticsRule cinema={cinema()} />

      <View class='w-full min-w-0' style={{ gap: sectionGap() }}>
        <ReadoutText cinema={cinema()} role={labelRole()} strong>
          {t('player.diagnostics.group.playback')}
        </ReadoutText>
        <ThemeScope
          tokens={{
            'description-list-row-gap': space(compact() ? 'sm' : 'md'),
            'description-list-vertical-item-gap': space(compact() ? 'xxs' : 'xs'),
          }}
        >
          <DescriptionList
            orientation='vertical'
            columns={1}
            size={listSize()}
            accessibilityLabel={t('player.diagnostics.group.playback')}
          >
            <Each of={playback()} key={(row) => row.key}>
              {(row) => (
                <DescriptionItem testID={rowId(row().key)} class='w-full min-w-0'>
                  <DescriptionTerm>
                    <ReadoutText cinema={cinema()} role={labelRole()} tone='muted'>
                      {t(row().labelKey)}
                    </ReadoutText>
                  </DescriptionTerm>
                  <DescriptionDetails class='w-full min-w-0'>
                    <View
                      testID={valueId(row().key)}
                      class='w-full min-w-0'
                      style={{ gap: space('xxs') }}
                    >
                      <ReadoutText
                        cinema={cinema()}
                        role={valueRole()}
                        strong={row().tone === 'error'}
                        tone={row().value === UNAVAILABLE_DIAGNOSTIC_VALUE
                          ? 'muted'
                          : row().tone === 'error'
                          ? 'error'
                          : 'default'}
                      >
                        {row().value}
                      </ReadoutText>
                      <If when={row().description}>
                        <ReadoutText cinema={cinema()} role={labelRole()} tone='muted'>
                          {row().description!}
                        </ReadoutText>
                      </If>
                    </View>
                  </DescriptionDetails>
                </DescriptionItem>
              )}
            </Each>
          </DescriptionList>
        </ThemeScope>
      </View>

      <If when={recorded()}>
        <>
          <PlaybackDiagnosticsRule cinema={cinema()} />
          <View
            testID={rowId('recorded')}
            class='w-full min-w-0 flex-row flex-wrap items-center'
            style={{ gap: inlineGap() }}
          >
            <ReadoutText cinema={cinema()} role={labelRole()} tone='muted'>
              {t(recorded()!.labelKey)}
            </ReadoutText>
            <ReadoutText cinema={cinema()} role={labelRole()} tone='muted'>
              {recorded()!.value}
            </ReadoutText>
          </View>
        </>
      </If>
    </View>
  );
}
