import { Scroll, signal, View } from 'nsh';
import { Button } from 'nsh-ui';
import { focusClass, type ProductTarget, space, UiTarget, UiText } from '../src';
import { CalendarChoices } from './CalendarChoices';
import { RankingRows } from './RankingRows';
import { SeasonChoices } from './SeasonChoices';
import { GalleryBusinessRecipes, GalleryCinemaRecipe, GallerySearchRecipe } from './GalleryExtras';
import { RemoteCompositions } from './RemoteCompositions';
import { FocusCompositions } from './FocusCompositions';
import { MobileBoard } from './MobileBoard';

const groups = [
  { id: 'focus', label: '遥控焦点' },
  { id: 'search', label: '搜索与内容' },
  { id: 'dates', label: '日期' },
  { id: 'seasons', label: '选季' },
  { id: 'rankings', label: '榜单' },
  { id: 'cinema', label: '影院' },
  { id: 'remote', label: '遥控输入' },
  { id: 'mobile', label: '手机组件' },
];

/** Only app-owned business combinations; no official base-component catalog. */
export function BusinessGallery(props: { target: ProductTarget }) {
  const group = signal('focus');
  const visibleGroups = () =>
    props.target === 'mobile' ? groups : groups.filter((item) => item.id !== 'mobile');
  return (
    <UiTarget.Provider value={() => props.target}>
      <View class='flex-1 min-h-0 bg-background' testID='business-gallery'>
        <View class='flex-row flex-wrap gap-2 p-4'>
          <Each of={visibleGroups()} key={(item) => item.id}>
            {(item) => (
              <Button
                class={focusClass('chip')}
                variant='ghost'
                selected={group() === item().id}
                onPress={() => group.set(item().id)}
              >
                {item().label}
              </Button>
            )}
          </Each>
        </View>
        <If when={group() === 'focus'}>
          <FocusCompositions target={props.target} />
        </If>
        <If when={group() === 'search'}>
          <Scroll class='flex-1 min-h-0' contentStyle={{ padding: space('md') }}>
            <View class='gap-6'>
              <GallerySearchRecipe />
              <GalleryBusinessRecipes />
            </View>
          </Scroll>
        </If>
        <If when={group() === 'dates'}>
          <CalendarChoices />
        </If>
        <If when={group() === 'seasons'}>
          <SeasonChoices />
        </If>
        <If when={group() === 'rankings'}>
          <RankingRows target={props.target} />
        </If>
        <If when={group() === 'cinema'}>
          <Scroll class='flex-1 min-h-0' contentStyle={{ padding: space('md') }}>
            <UiText role='section'>影院业务组合</UiText>
            <GalleryCinemaRecipe />
          </Scroll>
        </If>
        <If when={group() === 'remote'}>
          <RemoteCompositions target={props.target} />
        </If>
        <If when={group() === 'mobile' && props.target === 'mobile'}>
          <MobileBoard />
        </If>
      </View>
    </UiTarget.Provider>
  );
}
