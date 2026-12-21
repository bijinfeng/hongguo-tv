import { expect, test } from 'nsh/test';
import { Bell, BellCheck, Bookmark, CalendarCheck, CalendarDays, Star } from 'nsh-icon-lucide';
import { actionIcons } from '../../src/action-icons';

export function registerActionIconTests() {
  test('selected account actions switch to a distinct selected glyph', () => {
    expect(actionIcons.favoriteStar.idle).toBe(Star);
    expect(actionIcons.favoriteStar.selected).toBe(
      Star.replace("fill='none'", "fill='currentColor'"),
    );
    expect(actionIcons.favoriteStar.selected).not.toBe(actionIcons.favoriteStar.idle);
    expect(actionIcons.favoriteBookmark.idle).toBe(Bookmark);
    expect(actionIcons.favoriteBookmark.selected).toBe(
      Bookmark.replace("fill='none'", "fill='currentColor'"),
    );
    expect(actionIcons.favoriteBookmark.selected).not.toBe(actionIcons.favoriteBookmark.idle);
    expect(actionIcons.follow.idle).toBe(Bell);
    expect(actionIcons.follow.selected).toBe(BellCheck);
    expect(actionIcons.reservation.idle).toBe(CalendarDays);
    expect(actionIcons.reservation.selected).toBe(CalendarCheck);
    for (const pair of Object.values(actionIcons)) {
      expect(pair.selected).not.toBe(pair.idle);
      expect(pair.selected).toContain('data:image/svg+xml');
    }
  });
}
