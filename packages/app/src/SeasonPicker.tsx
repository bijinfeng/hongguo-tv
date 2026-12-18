import { t } from 'nsh/i18n';
import { Scroll, View, fontScale, reduceMotion, signal, type ViewRef } from 'nsh';
import {
  CardControls,
  Notice,
  SeasonChoice,
  controlMetrics,
  space,
  type ProductTarget,
} from '@hongguo/ui';

import { seasonTitle, type SeasonsController } from './seasons';
import type { Drama, SeriesSeason } from '@hongguo/core-client';
import { dramaIdentity } from './content-identity';
import { dramaTitle } from './content-labels';

export interface SeasonPickerProps {
  seasons: SeasonsController;
  onChange?: (id: string) => void;
  compact?: boolean;
  playingIdentity?: string;
  resume?: (drama: Drama) => { video_id?: string; completed?: boolean } | undefined;
  /** Which surface owns the row: desktop shares the page column, TV's pane owns its own ring gap. */
  target?: ProductTarget;
}

/** Browse the complete service order; confirming a season never starts playback. */
export function SeasonPicker(props: SeasonPickerProps) {
  const contentHeight = signal(0);
  const size = () => (props.compact ? 'sm' : 'md');
  const inset = () => space('xs');
  /**
   * The 选集 heading sits on the page column. The choices themselves are a horizontal scroller that
   * clips its own content, so on desktop the frame reaches past the column by the gutter the choices
   * pad with: the first choice lands on the heading's own left edge and its focus ring still fits
   * inside the scroller. TV's page body already clips at that edge and keeps the gutter for the
   * ring, so its frame stays put.
   */
  const frameMargin = () => (props.target === 'tv' ? undefined : -inset());
  const choose = (id: string) => {
    if (props.seasons.select(id)) props.onChange?.(id);
  };
  const playbackStatus = (drama: Drama) => {
    if (dramaIdentity(drama) === props.playingIdentity) return t('season.status.playing');
    const saved = props.resume?.(drama);
    return saved?.video_id && !saved.completed ? t('season.status.resume') : undefined;
  };
  const status = (row: SeriesSeason) =>
    row.upcoming
      ? t('season.status.upcoming')
      : !row.playable
        ? t('season.status.unavailable')
        : (playbackStatus(row.drama) ?? t('season.status.watchable'));
  const missingSource = () => {
    const source = props.seasons.source();
    return source && !props.seasons.items().some((row) => row.drama.series_id === source.series_id)
      ? source
      : undefined;
  };
  const reveal = (ref?: ViewRef) =>
    ref?.reveal({ horizontal: 'nearest', vertical: 'nearest', animated: !reduceMotion() });
  return (
    <If when={props.seasons.supported() && (props.seasons.items().length || props.seasons.error())}>
      <View class="gap-3" testID="season-picker">
        <If when={props.seasons.items().length}>
          <Scroll
            horizontal
            testID="season-scroll"
            style={{
              height: Math.max(
                controlMetrics(size()).height * fontScale() + inset() * 2,
                contentHeight() + inset() * 2,
              ),
              flexShrink: 0,
              // The scroller's own frame supplies the gutter its rows pad with, so the choices land
              // on the 选集 heading's edge without the clipped first ring.
              marginHorizontal: frameMargin(),
            }}
            contentStyle={{ padding: inset() }}
          >
            <View onLayout={({ bounds }) => contentHeight.set(bounds.size.height)}>
              <CardControls label={t('season.picker')} class="gap-3 flex-nowrap items-start">
                <If when={missingSource()}>
                  {(source) => {
                    let ref: ViewRef | undefined;
                    return (
                      <SeasonChoice
                        testID="season-source"
                        size={size()}
                        title={dramaTitle(source().title)}
                        status={playbackStatus(source())}
                        selected={props.seasons.selectedId() === source().series_id}
                        buttonRef={(value) => (ref = value)}
                        onFocus={() => reveal(ref)}
                        onPress={() => choose(source().series_id)}
                      />
                    );
                  }}
                </If>
                <Each
                  of={props.seasons.items()}
                  key={(item) =>
                    JSON.stringify([item.drama.series_id, item.drama.content_type ?? ''])
                  }
                >
                  {(item) => {
                    let ref: ViewRef | undefined;
                    return (
                      <SeasonChoice
                        testID={`season-${item().drama.series_id}`}
                        size={size()}
                        title={seasonTitle(item())}
                        status={status(item())}
                        selected={props.seasons.selectedId() === item().drama.series_id}
                        buttonRef={(value) => (ref = value)}
                        onFocus={() => reveal(ref)}
                        onPress={() => choose(item().drama.series_id)}
                      />
                    );
                  }}
                </Each>
              </CardControls>
            </View>
          </Scroll>
        </If>
        <If when={props.seasons.error()}>
          <Notice error message={props.seasons.error()} retry={() => props.seasons.retry()} />
        </If>
      </View>
    </If>
  );
}
