import { t } from 'nsh/i18n';
import type { RankingChoices, RankingsController } from '../../rankings';

/** Upstream generic roots are not a useful board name; use the concrete selected sub-ranking. */
export function rankingTitle(rankings: RankingsController) {
  const root = rankings.groups().find((group) => group.dimension === 'rank');
  const chosen = root?.value === undefined
    ? undefined
    : root.options.find((option) => option.id === root.value);
  if (!chosen) return t('rankings.title');
  if (!['\u5168\u90e8', '\u603b\u699c', '\u7efc\u5408'].includes(chosen.label.trim())) {
    return chosen.label;
  }
  const sub = rankings.groups().find((group) =>
    group.dimension === 'rank_sub' && group.value !== undefined
  );
  return sub?.options.find((option) => option.id === sub.value)?.label ?? t('rankings.title');
}

/** Sub-ranking copy names the dimension; panel names remain the source's own labels. */
export const rankingDimensionLabel = (group: RankingChoices) =>
  group.dimension === 'rank'
    ? t('rankings.dimension.rank')
    : group.dimension === 'rank_sub'
    ? t('rankings.dimension.subRank')
    : group.label;
