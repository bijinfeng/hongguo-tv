import { Image, signal, View } from 'nsh';
import { t } from 'nsh/i18n';
import { Film } from 'nsh-icon-lucide';

import {
  ExpandableText,
  MOBILE_RADIUS,
  mobileCardStyle,
  mobileColor,
  MobileEmpty,
  MobilePosterCard,
  MobileText,
  Notice,
} from '../../../ui/src/mobile';
import { type ActorPageProps, createActorPageState } from '../pages/actor/state';
import { dramaTitle } from '../content-labels';
import { dramaIdentity } from '../content-identity';
import { PageScroll } from './PageScroll';
import { MobilePageHeader } from './PageHeader';

export function Actor(props: ActorPageProps) {
  const page = createActorPageState(props);
  const items = () => page.data()?.items ?? [];
  const gridWidth = signal(0);
  const cardWidth = () => {
    const width = gridWidth();
    return width > 0 ? (width - 12) / 2 : '48%' as const;
  };
  const initial = () => page.name().trim().slice(0, 1) || t('mobile.mine.avatarFallback');
  return (
    <PageScroll testID='actor-works'>
      <MobilePageHeader
        store={props.store}
        testID='actor'
        backTestID='actor-back'
        active={props.active}
      />
      <View
        testID='actor-profile'
        class='flex-row items-center'
        style={[mobileCardStyle({ radius: MOBILE_RADIUS.cardLarge }), { padding: 16, gap: 14 }]}
      >
        <View
          class='items-center justify-center overflow-hidden shrink-0'
          style={{
            width: 68,
            height: 68,
            borderRadius: 9999,
            backgroundColor: mobileColor('secondary'),
            borderWidth: 1,
            borderColor: mobileColor('border'),
          }}
        >
          <If
            when={!!page.data()?.actor.avatar}
            else={<MobileText role='page' tone='muted'>{initial()}</MobileText>}
          >
            <Image
              src={page.data()?.actor.avatar ?? ''}
              accessibilityElementsHidden
              class='w-full h-full'
              style={{ objectFit: 'cover' }}
            />
          </If>
        </View>
        <View class='flex-1 min-w-0' style={{ gap: 4 }}>
          <MobileText role='page' testID='actor-name' lines={2}>{page.name()}</MobileText>
          <MobileText role='caption' tone='muted'>
            {t('actor.worksLabel')}
          </MobileText>
        </View>
      </View>
      <If when={!!page.data()?.actor.description}>
        <ExpandableText text={page.data()?.actor.description ?? ''} testID='actor-bio' />
      </If>
      <View style={{ gap: 12 }}>
        <View class='flex-row items-baseline justify-between'>
          <MobileText role='section'>{t('actor.works')}</MobileText>
          <If when={items().length > 0}>
            <MobileText role='caption' tone='muted'>
              {t('search.groupCount', { count: items().length })}
            </MobileText>
          </If>
        </View>
        <If when={page.loading()}>
          <View testID='actor-loading' class='flex-row' style={{ gap: 12 }}>
            <Each of={[0, 1]} key={(index) => index}>
              {() => (
                <View
                  style={[
                    mobileCardStyle({ radius: MOBILE_RADIUS.cardLarge }),
                    { flex: 1, height: 220 },
                  ]}
                />
              )}
            </Each>
          </View>
        </If>
        <If when={!!page.error() && !page.loading()}>
          <Notice error message={t('actor.loadError')} retry={page.result.refetch} />
        </If>
        <If when={page.empty()}>
          <MobileEmpty
            icon={Film}
            title={t('actor.emptyTitle')}
            description={t('actor.emptyDescription')}
            testID='actor-empty'
          />
        </If>
        <View
          testID='actor-results'
          class='flex-row flex-wrap'
          style={{ columnGap: 12, rowGap: 18 }}
          onLayout={({ bounds }) => gridWidth.set(bounds.size.width)}
        >
          <Each of={items()} key={(drama) => dramaIdentity(drama)}>
            {(drama) => (
              <MobilePosterCard
                density='wide'
                width={cardWidth()}
                title={dramaTitle(drama().title)}
                cover={drama().cover_fallback || drama().cover}
                caption={drama().episode_count
                  ? t('episode.count', { count: drama().episode_count ?? 0 })
                  : undefined}
                testID={`drama-${drama().series_id}`}
                onPress={() => {
                  if (!page.active()) return;
                  props.store.noteFocusIntent();
                  page.open(drama(), () => {});
                }}
              />
            )}
          </Each>
        </View>
      </View>
    </PageScroll>
  );
}
