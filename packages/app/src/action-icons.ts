import { Bell, BellCheck, Bookmark, CalendarCheck, CalendarDays, Star } from 'nsh-icon-lucide';

/** Lucide outlines carry `fill='none'`; a selected favorite fills the same path instead. */
function filled(icon: string): string {
  return icon.replace("fill='none'", "fill='currentColor'");
}

/** Idle and selected glyphs for the account actions: selection changes the icon, not only its text. */
export const actionIcons = {
  favoriteStar: { idle: Star, selected: filled(Star) },
  favoriteBookmark: { idle: Bookmark, selected: filled(Bookmark) },
  follow: { idle: Bell, selected: BellCheck },
  reservation: { idle: CalendarDays, selected: CalendarCheck },
} as const;
