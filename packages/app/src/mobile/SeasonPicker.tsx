import { t } from 'nsh/i18n';
import { fontScale, Scroll, signal, View } from 'nsh';
import { controlMetrics, space } from '../../../ui/src/index';
import { Notice, SeasonChoice } from '../../../ui/src/mobile';
import { dramaTitle } from '../content-labels';
import { seasonTitle } from '../seasons';
import {
  seasonChoiceKey,
  seasonSelection,
  type SeasonSelectionProps,
} from '../shared/season-selection';

export type SeasonPickerProps = SeasonSelectionProps;

/** A native touch-scrolling row; no remote group, key bindings or imperative focus owner. */
export function SeasonPicker(props: SeasonPickerProps) {
  const selection = seasonSelection(props);
  const contentHeight = signal(0);
  const inset = () => space('xs');
  return (
    <If when={props.seasons.supported() && (props.seasons.items().length || props.seasons.error())}>
      <View class='gap-3' testID='season-picker'>
        <If when={props.seasons.items().length}>
          <Scroll
            horizontal
            testID='season-scroll'
            style={{
              height: Math.max(
                controlMetrics('lg', 'touch').height * fontScale() + inset() * 2,
                contentHeight() + inset() * 2,
              ),
              flexShrink: 0,
              marginHorizontal: -inset(),
            }}
            contentStyle={{ padding: inset() }}
          >
            <View
              role='group'
              accessibilityLabel={t('season.picker')}
              class='flex-row gap-3 flex-nowrap items-start'
              onLayout={({ bounds }) => contentHeight.set(bounds.size.height)}
            >
              <If when={selection.missingSource()}>
                {(source) => (
                  <SeasonChoice
                    testID='season-source'
                    size='lg'
                    title={dramaTitle(source().title)}
                    status={selection.playbackStatus(source())}
                    selected={props.seasons.selectedId() === source().series_id}
                    onPress={() => selection.choose(source().series_id)}
                  />
                )}
              </If>
              <Each of={props.seasons.items()} key={seasonChoiceKey}>
                {(item) => (
                  <SeasonChoice
                    testID={`season-${item().drama.series_id}`}
                    size='lg'
                    title={seasonTitle(item())}
                    status={selection.status(item())}
                    selected={props.seasons.selectedId() === item().drama.series_id}
                    onPress={() => selection.choose(item().drama.series_id)}
                  />
                )}
              </Each>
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
