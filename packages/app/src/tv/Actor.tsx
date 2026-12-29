import { t } from 'nsh/i18n';
import { signal, View, type ViewRef } from 'nsh';
import { Avatar, Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from 'nsh-ui';
import { BackButton, ExpandableText, Notice, space, UiText } from '../../../ui/src/tv';
import { Icon } from 'nsh-icon';
import { Clapperboard } from 'nsh-icon-lucide';
import { PosterPage } from './PosterPage';
import { type ActorPageProps, createActorPageState } from '../pages/actor/state';

/** TV actor page: profile chrome stays above the remote-owned poster lane. */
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
      <View
        testID='actor-profile'
        class='flex-row items-start rounded-xl bg-surface-subtle'
        style={{ gap: space('md'), padding: space('md') }}
      >
        <View class='shrink-0' style={{ paddingTop: space('xxs') }}>
          <Avatar
            src={page.data()?.actor.avatar}
            name={page.name()}
            size='lg'
            accessibilityLabel=''
          />
        </View>
        <View class='flex-1 min-w-0 gap-2'>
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
      <UiText role='section' testID='actor-works-title'>
        {t('actor.works')}
      </UiText>
      <If when={page.loading()}>
        <Notice testID='actor-loading' message={t('actor.loading')} />
      </If>
      <If when={page.error()}>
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
              <EmptyTitle>{t('actor.emptyTitle')}</EmptyTitle>
              <EmptyDescription>{t('actor.emptyDescription')}</EmptyDescription>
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
      tvFrame={{ top: space('xxs'), gap: space('md') }}
      caption={(drama) =>
        drama.episode_count ? t('episode.count', { count: drama.episode_count ?? 0 }) : undefined}
      onOpen={open}
      header={header}
    />
  );
}
