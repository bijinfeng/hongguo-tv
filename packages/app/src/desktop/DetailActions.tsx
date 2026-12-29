import { t } from 'nsh/i18n';
import { Icon } from 'nsh-icon';
import { Button } from 'nsh-ui';
import { controlMetrics } from '../../../ui/src/desktop';
import { actionIcons } from '../action-icons';
import type { createDetailFavorite } from '../detail-favorite';

/** Desktop detail action. Membership and the pending write stay in the shared favorite owner. */
export function DetailFavoriteButton(props: { favorite: ReturnType<typeof createDetailFavorite> }) {
  const label = () =>
    props.favorite.selected() ? t('detail.favorite.favorited') : t('detail.favorite.favorite');
  return (
    <Button
      variant='secondary'
      size='lg'
      style={{ paddingHorizontal: controlMetrics('lg').iconPaddingHorizontal }}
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
        size={controlMetrics('lg').iconSize}
      />
      {label()}
    </Button>
  );
}
