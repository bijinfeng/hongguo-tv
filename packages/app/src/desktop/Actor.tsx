import { t } from 'nsh/i18n';
import { signal, View, type ViewRef } from 'nsh';
import { Avatar, Empty, EmptyHeader, EmptyMedia, EmptyTitle } from 'nsh-ui';
import { BackButton, ExpandableText, Notice, space, UiText } from '../../../ui/src/desktop';
import { Icon } from 'nsh-icon';
import { Clapperboard } from 'nsh-icon-lucide';
import { PosterGridSkeleton } from './PosterGridSkeleton';
import { POSTER_PAGE_ROW_GAP, PosterPage } from './PosterPage';
import { type ActorPageProps, createActorPageState } from '../pages/actor/state';

/** Desktop actor page: the page scroll owns profile, heading and the poster grid together. */
export function Actor(props: ActorPageProps) {
  const page = createActorPageState(props);
  const selected = signal('');
  const onNavigate = () => {
    if (page.active()) props.store.noteFocusIntent();
  };
  const open = (drama: Parameters<typeof page.open>[0], restore: () => void) => {
    if (!page.active()) return;
    selected.set(`${drama.provider_id ?? props.providerId}:${drama.series_id}`);
    page.open(drama, restore);
  };
  let back: ViewRef | undefined;
  const focusBack = () => {
    if (page.active()) back?.focus();
  };
  const header = () => (
    <View style={{ gap: space('sm') }}>
      <BackButton
        buttonRef={(ref) => {
          back = ref;
        }}
        testID='actor-back'
        label={props.store.backLabel()}
        onPress={() => {
          if (page.active()) props.store.back();
        }}
      />
      <View testID='actor-profile' class='flex-row items-start' style={{ gap: space('md') }}>
        <View class='shrink-0' style={{ paddingTop: space('xxs') }}>
          <Avatar
            src={page.data()?.actor.avatar}
            name={page.name()}
            size='lg'
            accessibilityLabel=''
          />
        </View>
        <View class='flex-1 min-w-0 gap-2' style={{ gap: space('xs'), maxWidth: 720 }}>
          <UiText role='page' lines={2} testID='actor-name'>
            {page.name()}
          </UiText>
          <If when={page.data()?.actor.description}>
            {(description) => (
              <ExpandableText
                testID='actor-bio'
                text={description()}
                tone='muted'
                collapsedLines={3}
              />
            )}
          </If>
        </View>
      </View>
      <View style={{ marginTop: space('md') }}>
        <UiText role='section' testID='actor-works-title'>
          {t('actor.works')}
        </UiText>
      </View>
      <If when={page.loading()}>
        <PosterGridSkeleton
          testID='actor-loading'
          label={t('actor.loadingLabel')}
          rowGap={POSTER_PAGE_ROW_GAP}
        />
      </If>
      <If when={page.error() && !page.loading()}>
        <Notice
          testID='actor-load-error'
          error
          message={t('actor.loadError')}
          retry={page.result.refetch}
        />
      </If>
      <If when={page.empty()}>
        <View class='bg-surface-subtle rounded-xl'>
          <Empty testID='actor-empty'>
            <EmptyHeader>
              <EmptyMedia variant='icon'>
                <Icon icon={Clapperboard} />
              </EmptyMedia>
              <EmptyTitle>{t('actor.empty')}</EmptyTitle>
            </EmptyHeader>
          </Empty>
        </View>
      </If>
    </View>
  );
  return (
    <PosterPage
      onEmptyFocus={focusBack}
      active={page.active()}
      testID='actor-results'
      pageTestID='actor-works'
      collection={`${props.providerId}:${props.actorId}`}
      label={t('actor.worksLabel')}
      items={page.data()?.items ?? []}
      selected={selected()}
      onNavigate={onNavigate}
      focusGuard={props.store.focusGuard}
      frame={{ top: space('md'), gap: space('sm') }}
      caption={(drama) =>
        drama.episode_count ? t('episode.count', { count: drama.episode_count ?? 0 }) : undefined}
      onOpen={open}
      header={header}
    />
  );
}
