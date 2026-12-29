import { t } from 'nsh/i18n';
import { Icon } from 'nsh-icon';
import { Button } from 'nsh-ui';
import { controlMetrics, tvFocusClass } from '../../../ui/src/tv';
import { actionIcons } from '../action-icons';
import type { createDetailFavorite } from '../detail-favorite';

/** The remote-sized action remains part of the detail page's own focus surface. */
export function DetailFavoriteButton(props: { favorite: ReturnType<typeof createDetailFavorite> }) {
  const label = () =>
    props.favorite.selected() ? t('detail.favorite.favorited') : t('detail.favorite.favorite');
  return (
    <Button
      class={tvFocusClass('chip')}
      variant='outline'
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
        size={controlMetrics('md').iconSize}
      />
      {label()}
    </Button>
  );
}
