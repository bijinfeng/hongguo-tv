import { t } from 'nsh/i18n';

/** Legacy fallback strings persisted by older clients; absence is now an empty wire value. */
const legacyUntitledDrama = '\u672a\u547d\u540d\u77ed\u5267';
const legacyUnknownActor = '\u672a\u77e5\u6f14\u5458';

/** Localized display title for a drama; upstream titles pass through unchanged. */
export function dramaTitle(title: string | undefined): string {
  const value = title?.trim();
  return value && value !== legacyUntitledDrama ? value : t('detail.untitledDrama');
}

/** Localized display name for an actor; upstream names pass through unchanged. */
export function actorName(name: string | undefined): string {
  const value = name?.trim();
  return value && value !== legacyUnknownActor ? value : t('actor.unknown');
}
