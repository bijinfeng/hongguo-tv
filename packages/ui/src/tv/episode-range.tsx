import { Icon } from 'nsh-icon';
import { Button, Select as OfficialSelect, Tabs, TabsList, TabsTrigger, ThemeScope } from 'nsh-ui';
import { ChevronRight } from 'nsh-icon-lucide';
import { View } from 'nsh';
import { t } from 'nsh/i18n';
import { controlMetrics, space } from '../foundation';
import { textLineHeight, textSize, textWeight } from '../typography';
import { CinemaButton } from './player';
import { tvFocusClass } from './foundation';

export function EpisodeRange(props: {
  value: number;
  count: number;
  pageSize: number;
  /** Cinema pairing for the dark player rail; the light page keeps the default trigger. */
  cinema?: boolean;
  /**
   * Lay the ranges on the row instead of behind a trigger. TV passes this: every range is one
   * press away, and the current range stays readable after a choice. A 75-episode season is four
   * ranges, so the row is short; a season long enough to wrap is still cheaper than a popup a
   * remote must enter, walk and leave.
   */
  inline?: boolean;
  /** The player's plain-text range row; each range filters the one episode grid below it. */
  tabs?: boolean;
  onChange: (value: number) => void;
}) {
  const rangeTabLabel = (index: number) =>
    `${index * props.pageSize + 1}-${Math.min((index + 1) * props.pageSize, props.count)}`;
  const rangeTitle = (index: number) =>
    t('ui.episodes.rangeTitle', {
      start: index * props.pageSize + 1,
      end: Math.min((index + 1) * props.pageSize, props.count),
    });
  const ranges = () => Array.from({ length: Math.ceil(props.count / props.pageSize) }, (_, i) => i);
  if (props.tabs) {
    return (
      <View class='flex-row items-center w-full' style={{ gap: space('sm') }}>
        <View class='flex-1 min-w-0'>
          <ThemeScope
            tokens={{
              'tabs-line-indicator-width': 0,
              'tabs-list-padding': 0,
              'tabs-trigger-padding-x': 0,
            }}
          >
            <Tabs
              value={String(props.value)}
              onChange={({ value }) => {
                const index = Number(value);
                if (Number.isInteger(index) && index !== props.value) props.onChange(index);
              }}
            >
              <TabsList
                testID='episode-range-tabs'
                variant='line'
                size='md'
                role='radiogroup'
                accessibilityLabel={t('ui.episodes.rangeGroup')}
                class='w-full justify-start'
                style={{ gap: space('xl') }}
              >
                <Each of={ranges()} key={(index) => String(index)}>
                  {(index) => (
                    <TabsTrigger
                      class={`flex-none ${tvFocusClass('chip')}`}
                      testID={`episode-range-${index()}`}
                      value={String(index())}
                      accessibilityLabel={rangeTitle(index())}
                      labelStyle={{
                        fontSize: textSize('body'),
                        lineHeight: textLineHeight('body'),
                        fontWeight: props.value === index()
                          ? textWeight('display')
                          : textWeight('body'),
                      }}
                    >
                      {rangeTabLabel(index())}
                    </TabsTrigger>
                  )}
                </Each>
              </TabsList>
            </Tabs>
          </ThemeScope>
        </View>
        <Button
          testID='episode-range-next'
          class={tvFocusClass('icon')}
          variant='ghost'
          size='md'
          iconOnly
          accessibilityLabel={t('ui.episodes.nextGroup')}
          onPress={() => props.onChange((props.value + 1) % ranges().length)}
        >
          <Icon icon={ChevronRight} size={controlMetrics('md').iconSize} />
        </Button>
      </View>
    );
  }
  if (props.inline) {
    return (
      <View
        testID='episode-range-inline'
        accessibilityLabel={t('ui.episodes.rangeGroup')}
        class='flex-row flex-wrap items-center'
        style={{ gap: space('xs') }}
      >
        <Each of={ranges()} key={(index) => String(index)}>
          {(index) => (
            <If
              when={props.cinema}
              else={
                <Button
                  class={tvFocusClass('chip')}
                  variant='outline'
                  testID={`episode-range-${index()}`}
                  selected={props.value === index()}
                  onPress={() => {
                    if (props.value !== index()) props.onChange(index());
                  }}
                  accessibilityLabel={rangeTitle(index())}
                >
                  {rangeTitle(index())}
                </Button>
              }
            >
              <CinemaButton
                testID={`episode-range-${index()}`}
                label={rangeTitle(index())}
                selected={props.value === index()}
                onPress={() => {
                  if (props.value !== index()) props.onChange(index());
                }}
              />
            </If>
          )}
        </Each>
      </View>
    );
  }
  return (
    <OfficialSelect
      testID='episode-range'
      accessibilityLabel={t('ui.episodes.rangeGroup')}
      value={String(props.value)}
      items={ranges().map((i) => ({ value: String(i), title: rangeTitle(i) }))}
      onChange={({ value }) => {
        if (value !== null) props.onChange(Number(value));
      }}
    />
  );
}
