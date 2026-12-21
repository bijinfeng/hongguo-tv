import { t } from 'nsh/i18n';
import { Icon } from 'nsh-icon';
import { Button } from 'nsh-longbridge';
import { CinemaButton, controlMetrics, focusClass } from '../../../../ui/src/index';
import { actionIcons } from '../../action-icons';

import type { createDetailFavorite } from '../../detail-favorite';

/** The detail action surface is selected by the owning target view, not inferred in shared state. */
export type DetailActionAppearance = 'desktop' | 'tv' | 'cinema';

export function DetailFavoriteButton(props: {
  favorite: ReturnType<typeof createDetailFavorite>;
  appearance: DetailActionAppearance;
}) {
  const desktop = () => props.appearance === 'desktop';
  const label = () =>
    props.favorite.selected() ? t('detail.favorite.favorited') : t('detail.favorite.favorite');
  return (
    <If
      when={props.appearance === 'cinema'}
      else={
        <Button
          class={focusClass('chip')}
          variant={desktop() ? 'secondary' : 'outline'}
          size={desktop() ? 'lg' : undefined}
          style={desktop()
            ? { paddingHorizontal: controlMetrics('lg').iconPaddingHorizontal }
            : undefined}
          testID='detail-favorite'
          selected={props.favorite.selected()}
          loading={props.favorite.pending()}
          disabled={props.favorite.disabled()}
          onPress={() => void props.favorite.press()}
          accessibilityLabel={label()}
        >
          <Icon
            icon={props.favorite.selected()
              ? actionIcons.favoriteBookmark.selected
              : actionIcons.favoriteBookmark.idle}
            size={controlMetrics(desktop() ? 'lg' : 'md').iconSize}
          />
          {label()}
        </Button>
      }
    >
      <CinemaButton
        testID='detail-favorite'
        label={label()}
        icon={actionIcons.favoriteBookmark.idle}
        selectedIcon={actionIcons.favoriteBookmark.selected}
        selected={props.favorite.selected()}
        pending={props.favorite.pending()}
        disabled={props.favorite.disabled()}
        onPress={() => void props.favorite.press()}
      />
    </If>
  );
}
