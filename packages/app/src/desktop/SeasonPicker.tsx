import { t } from 'nsh/i18n';
import { fontScale, reduceMotion, Scroll, signal, View, type ViewRef } from 'nsh';
import { controlMetrics, space } from '../../../ui/src/index';
import { CardControls, Notice, SeasonChoice } from '../../../ui/src/desktop';
import { dramaTitle } from '../content-labels';
import { seasonTitle } from '../seasons';
import {
  seasonChoiceKey,
  seasonSelection,
  type SeasonSelectionProps,
} from '../shared/season-selection';

export interface SeasonPickerProps extends SeasonSelectionProps {
  compact?: boolean;
}

/** Desktop owns its keyboard row, focus reveal and page-column ring clearance. */
export function SeasonPicker(props: SeasonPickerProps) {
  const selection = seasonSelection(props);
  const contentHeight = signal(0);
  const size = () => props.compact ? 'sm' : 'md';
  const inset = () => space('xs');
  const reveal = (ref?: ViewRef) =>
    ref?.reveal({ horizontal: 'nearest', vertical: 'nearest', animated: !reduceMotion() });
  return (
    <If when={props.seasons.supported() && (props.seasons.items().length || props.seasons.error())}>
      <View class='gap-3' testID='season-picker'>
        <If when={props.seasons.items().length}>
          <Scroll
            horizontal
            testID='season-scroll'
            style={{
              height: Math.max(
                controlMetrics(size()).height * fontScale() + inset() * 2,
                contentHeight() + inset() * 2,
              ),
              flexShrink: 0,
              // Cancel the content gutter so the first choice shares the heading's column.
              marginHorizontal: -inset(),
            }}
            contentStyle={{ padding: inset() }}
          >
            <View onLayout={({ bounds }) => contentHeight.set(bounds.size.height)}>
              <CardControls label={t('season.picker')} class='gap-3 flex-nowrap items-start'>
                <If when={selection.missingSource()}>
                  {(source) => {
                    let ref: ViewRef | undefined;
                    return (
                      <SeasonChoice
                        testID='season-source'
                        size={size()}
                        title={dramaTitle(source().title)}
                        status={selection.playbackStatus(source())}
                        selected={props.seasons.selectedId() === source().series_id}
                        buttonRef={(value) => (ref = value)}
                        onFocus={() => reveal(ref)}
                        onPress={() => selection.choose(source().series_id)}
                      />
                    );
                  }}
                </If>
                <Each of={props.seasons.items()} key={seasonChoiceKey}>
                  {(item) => {
                    let ref: ViewRef | undefined;
                    return (
                      <SeasonChoice
                        testID={`season-${item().drama.series_id}`}
                        size={size()}
                        title={seasonTitle(item())}
                        status={selection.status(item())}
                        selected={props.seasons.selectedId() === item().drama.series_id}
                        buttonRef={(value) => (ref = value)}
                        onFocus={() => reveal(ref)}
                        onPress={() => selection.choose(item().drama.series_id)}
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
