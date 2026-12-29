import { type JSX, Scroll, token, View } from 'nsh';
import { t } from 'nsh/i18n';
import { ThemeScope } from 'nsh-ui';
import {
  border,
  cinemaBackdropFilter,
  CinemaText,
  radius,
  space,
  UiText,
} from '../../../../ui/src/index';
import type { playbackDiagnosticRows } from '../../playback-diagnostics';
import {
  PlaybackDiagnosticsReadout,
  PlaybackDiagnosticsRule,
} from '../../playback-diagnostics-view';

/** Value-only HUD; its target page owns placement, dismissal and focus restoration. */
export function PlayerDiagnosticsOverlay(props: {
  rows: () => ReturnType<typeof playbackDiagnosticRows>;
  focusable?: boolean;
  metrics: { top: number; left: number; width: number; maxHeight: number };
  closeAction: JSX.Element;
}) {
  return (
    <ThemeScope
      appearance='dark'
      testID='player-diagnostics-overlay'
      class='bg-cinema/70 overflow-hidden'
      style={{
        position: 'absolute',
        top: props.metrics.top,
        left: props.metrics.left,
        width: props.metrics.width,
        maxHeight: props.metrics.maxHeight,
        borderRadius: radius('lg'),
        borderWidth: border,
        borderColor: token('cinema-active'),
        backdropFilter: cinemaBackdropFilter,
        zIndex: 20,
      }}
    >
      <View
        class='flex-row items-center justify-between'
        style={{
          paddingLeft: space('sm'),
          paddingRight: space('xxs'),
          paddingVertical: space('xxs'),
          gap: space('sm'),
        }}
      >
        <CinemaText
          testID='player-diagnostics-title'
          variant='stage-info'
          headingLevel={2}
          lines={1}
        >
          {t('player.diagnostics.title')}
        </CinemaText>
        {props.closeAction}
      </View>
      <PlaybackDiagnosticsRule cinema />
      <Scroll
        testID='player-diagnostics-panel'
        class='shrink min-h-0'
        contentStyle={{ padding: space('sm'), gap: space('sm') }}
        focusable={props.focusable}
        role={props.focusable ? 'region' : undefined}
        accessibilityLabel={props.focusable ? t('player.diagnostics.title') : undefined}
      >
        <If
          when={props.rows().length > 0}
          else={
            <UiText role='meta' tone='cinema'>
              {t('player.diagnostics.empty')}
            </UiText>
          }
        >
          <PlaybackDiagnosticsReadout
            rows={props.rows}
            idPrefix='player-diagnostic'
            valueIdPrefix='player-diagnostic-value'
            cinema
            compact
          />
        </If>
      </Scroll>
    </ThemeScope>
  );
}
