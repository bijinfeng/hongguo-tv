import { expect, test } from 'nsh/test';
import { createMobileNavigationPolicy, mobileTab } from '../src/mobile/navigation';
import { type BackContext, resolveBackPreflight } from '../src/navigation-policy';
import type { Route, Section } from '../src/store';

export function registerMobileNavigationTests() {
  test('mobile navigation returns secondary destinations to their parent tab', () => {
    let section: Section = 'rankings';
    let searchSource: Section = 'discover';
    const restore = { navigationSource: true as const };
    const context: BackContext = {
      routes: () => [{ name: 'browse' }] as Route[],
      section: () => section,
      searchSource: () => searchSource,
      searchReturn: () => restore,
      searchFromCategory: () => false,
      personalReturn: () => undefined,
      libraryKind: () => 'history',
    };
    const policy = createMobileNavigationPolicy(true);
    for (
      const [source, destination] of [
        ['rankings', 'discover'],
        ['calendar', 'discover'],
        ['following', 'history'],
        ['reservations', 'mine'],
        ['notifications', 'mine'],
        ['mine', 'home'],
        ['history', 'home'],
        ['discover', 'home'],
      ] as const
    ) {
      section = source;
      expect(policy.decideBack(context)).toEqual({ kind: 'navigate', destination });
    }
    section = 'search';
    expect(policy.decideBack(context)).toEqual({
      kind: 'navigate',
      destination: 'discover',
      restore,
    });
    searchSource = 'mine';
    expect(policy.decideBack(context)).toEqual({ kind: 'navigate', destination: 'mine', restore });
    section = 'home';
    expect(policy.decideBack(context)).toEqual({ kind: 'confirm-exit' });
    expect(createMobileNavigationPolicy(false).decideBack(context)).toEqual({
      kind: 'navigate',
      destination: 'home',
    });
  });

  test('mobile navigation keeps current tab semantics on nested browse sections', () => {
    const sections: [Section, ReturnType<typeof mobileTab>][] = [
      ['home', 'home'],
      ['search', 'home'],
      ['discover', 'discover'],
      ['rankings', 'discover'],
      ['calendar', 'discover'],
      ['history', 'library'],
      ['following', 'library'],
      ['mine', 'mine'],
      ['reservations', 'mine'],
      ['notifications', 'mine'],
    ];
    for (const [section, tab] of sections) expect(mobileTab(section)).toBe(tab);
  });

  test('mobile navigation resolves overlays and player handling before popping a route', () => {
    const playerBack = () => {};
    expect(
      resolveBackPreflight({
        calendarBack: () => true,
        playing: () => true,
        playerBack,
        navDepth: () => 3,
      }),
    ).toEqual({ kind: 'handled' });
    expect(
      resolveBackPreflight({
        calendarBack: () => false,
        playing: () => true,
        playerBack,
        navDepth: () => 3,
      }),
    ).toEqual({ kind: 'player', run: playerBack });
    expect(
      resolveBackPreflight({ calendarBack: () => false, playing: () => false, navDepth: () => 2 }),
    ).toEqual({ kind: 'pop' });
    expect(
      resolveBackPreflight({ calendarBack: () => false, playing: () => false, navDepth: () => 1 }),
    ).toEqual({ kind: 'target' });
  });
}
