import { t } from 'nsh/i18n';
import { lifecycle, token, View } from 'nsh';
import { CinemaButton, CinemaRailButton, Notice, space } from '../../../../ui/src/index';
import { createDetailFavorite } from '../../detail-favorite';
import { FollowAction, FollowNotice } from '../../FollowAction';
import { ReservationAction, ReservationNotice } from '../../ReservationAction';
import { actionIcons } from '../../action-icons';

import type { Drama } from '../../../../core-client/src/index';

import type { Store } from '../../store';

/**
 * The player's own actions: bookmark, follow and reserve for the drama currently playing.
 * Membership and writes stay with the shared controllers, as on the detail page, so the two
 * surfaces cannot disagree about what the reader already owns. Over the picture the real actions
 * take the official player's vertical icon rail; no comment or like control is invented when the
 * service supplies neither.
 */
export function PlayerActions(props: {
  store: Store;
  drama: Drama;
  active: () => boolean;
  overlay?: boolean;
  visible?: boolean;
  onInteract?: () => void;
  onHoverStart?: () => void;
  onHoverEnd?: () => void;
}) {
  const favorite = createDetailFavorite(
    props.store,
    () => props.drama,
    () => props.active() && lifecycle() === 'active',
  );
  const live = () => props.active() && lifecycle() === 'active';
  const rail = () => props.overlay === true;
  const favoriteButton = () =>
    rail()
      ? (
        <CinemaRailButton
          testID='player-favorite'
          label={favorite.selected()
            ? t('detail.favorite.favorited')
            : t('detail.favorite.favorite')}
          icon={actionIcons.favoriteStar.idle}
          selectedIcon={actionIcons.favoriteStar.selected}
          selected={favorite.selected()}
          pending={favorite.pending()}
          disabled={favorite.disabled()}
          onPress={() => void favorite.press()}
        />
      )
      : (
        <CinemaButton
          testID='player-favorite'
          label={favorite.selected()
            ? t('detail.favorite.favorited')
            : t('detail.favorite.favorite')}
          icon={actionIcons.favoriteBookmark.idle}
          selectedIcon={actionIcons.favoriteBookmark.selected}
          selected={favorite.selected()}
          pending={favorite.pending()}
          disabled={favorite.disabled()}
          onPress={() => void favorite.press()}
        />
      );
  return (
    <View
      testID='player-actions'
      class={props.overlay ? 'items-end' : undefined}
      onPressDown={props.overlay ? props.onInteract : undefined}
      onMouseEnter={props.overlay ? props.onHoverStart : undefined}
      onMouseLeave={props.overlay ? props.onHoverEnd : undefined}
      style={props.overlay
        ? {
          position: 'absolute',
          right: space('lg'),
          bottom: space('3xl') * 2,
          zIndex: 10,
          maxWidth: 260,
          gap: space('sm'),
        }
        : { gap: space('sm') }}
    >
      <If when={props.visible !== false}>
        <If when={rail()}>
          <View
            accessibilityElementsHidden
            style={{
              position: 'absolute',
              top: -space('lg'),
              right: -space('lg'),
              bottom: -space('lg'),
              width: space('3xl') * 3,
              pointerEvents: 'none',
              backgroundImage: `linear-gradient(to left, color-mix(in srgb, ${
                token('cinema')
              } 86%, transparent), transparent)`,
            }}
          />
        </If>
        <View
          class={rail() ? 'flex-col items-center' : 'flex-row flex-wrap items-center'}
          style={{ gap: space('xs') }}
        >
          {favoriteButton()}
          <FollowAction
            cinema
            rail={rail()}
            store={props.store}
            drama={props.drama}
            active={live()}
          />
          <ReservationAction
            cinema
            rail={rail()}
            store={props.store}
            target={{ kind: 'series', id: props.drama.series_id }}
            active={live()}
            testID='player-reservation'
          />
        </View>
      </If>
      <If when={favorite.message()}>
        <View style={{ gap: space('sm') }}>
          <Notice testID='player-favorite-error' error message={favorite.message() ?? ''} />
          <If when={favorite.retryable()}>
            <View class='flex-row'>
              <CinemaButton
                testID='player-favorite-retry'
                label={favorite.retryLabel()}
                onPress={() => void favorite.retry()}
              />
            </View>
          </If>
        </View>
      </If>
      <FollowNotice store={props.store} active={live()} testID='player-follow-state' />
      <ReservationNotice store={props.store} active={live()} testID='player-reservation-state' />
    </View>
  );
}
