import {
  Bell,
  BellRing,
  CalendarDays,
  ChartNoAxesColumnIncreasing,
  History,
  House,
  Search,
} from 'nsh-icon-lucide';
import { View } from 'nsh';
import { t, type TranslationKey } from 'nsh/i18n';
import { CardControls, NavigationItem, space } from '@hongguo/ui';

import type { Section, Store } from '../store';

type NavItem = {
  name: Section;
  labelKey: TranslationKey;
  icon?: string;
  testID: string;
  selected: (store: Store) => boolean;
  onPress?: (store: Store) => void;
};

/** Desktop destinations in product order. */
const desktopRail: NavItem[] = [
  {
    name: 'home',
    labelKey: 'nav.discover',
    icon: House,
    testID: 'nav-home',
    selected: (store) => store.activePage('home'),
  },
  {
    name: 'discover',
    labelKey: 'nav.browse',
    icon: Search,
    testID: 'nav-discover',
    selected: (store) => store.activePage('discover') || store.activePage('search'),
  },
  {
    name: 'rankings',
    labelKey: 'nav.rankings',
    icon: ChartNoAxesColumnIncreasing,
    testID: 'nav-rank',
    selected: (store) => store.activePage('rankings'),
  },
  {
    name: 'calendar',
    labelKey: 'nav.calendar',
    icon: CalendarDays,
    testID: 'nav-calendar',
    selected: (store) => store.activePage('calendar'),
  },
];

const desktopLibrary: NavItem[] = [
  {
    name: 'history',
    labelKey: 'nav.history',
    icon: History,
    testID: 'nav-history',
    selected: (store) => store.activePage('history'),
  },
  {
    name: 'following',
    labelKey: 'nav.following',
    icon: Bell,
    testID: 'nav-following',
    selected: (store) => store.activePage('following'),
  },
  {
    name: 'notifications',
    labelKey: 'nav.notifications',
    icon: BellRing,
    testID: 'nav-notifications',
    selected: (store) => store.activePage('notifications'),
  },
];

/** TV primary destinations; tools and secondary destinations keep their own routes. */
const tvRail: NavItem[] = [
  {
    name: 'home',
    labelKey: 'nav.featured',
    testID: 'nav-home',
    selected: (store) => store.activePage('home'),
  },
  {
    name: 'discover',
    labelKey: 'nav.browse',
    testID: 'nav-discover',
    // Search is opened from this destination's header, so it stays inside 找剧 — the desktop rail
    // already reads it that way. Without `search` here the TV header painted no current pill at
    // all on the search page, leaving the viewer with no location at 3m.
    selected: (store) =>
      store.activePage('discover') || store.activePage('calendar') || store.activePage('search'),
  },
  {
    name: 'rankings',
    labelKey: 'nav.rankingsTv',
    testID: 'nav-rank',
    selected: (store) => store.activePage('rankings'),
  },
  {
    name: 'mine',
    labelKey: 'nav.mine',
    testID: 'nav-mine',
    selected: (store) =>
      store.nav.routes().at(-1)?.name === 'account' ||
      store.activePage('mine') ||
      store.activePage('history') ||
      store.activePage('following') ||
      store.activePage('reservations') ||
      store.activePage('notifications'),
  },
];

type NavigationSpec = {
  groups: { label: string; items: NavItem[] }[];
  vertical: boolean;
  presentation: 'rail' | 'bar';
  class?: string;
  groupClass: string;
  groupGap: number;
  gap: number;
  itemClass?: 'w-full';
};

function NavigationTree(props: { store: Store; spec: NavigationSpec }) {
  return (
    <CardControls
      label={t('shell.mainNav')}
      onNavigate={props.store.noteFocusIntent}
      vertical={props.spec.vertical}
      class={props.spec.class}
      gap={props.spec.gap}
    >
      <Each of={props.spec.groups} key={(group) => group.items[0]?.name ?? group.label}>
        {(group) => (
          <View
            role="group"
            accessibilityLabel={group().label}
            class={props.spec.groupClass}
            style={{ gap: props.spec.groupGap }}
          >
            <Each of={group().items} key={(item) => item.name}>
              {(item) => {
                // The store's reactive getters must be read inside the binding, not once per row,
                // or the rail keeps whichever section was current when the row first rendered.
                const on = () => item().selected(props.store);
                return (
                  <NavigationItem
                    presentation={props.spec.presentation}
                    testID={item().testID}
                    buttonRef={(ref) => props.store.primaryRef(item().name, ref)}
                    icon={item().icon}
                    label={t(item().labelKey)}
                    current={on()}
                    class={props.spec.itemClass}
                    onPress={() => {
                      if (item().onPress) item().onPress!(props.store);
                      else props.store.navigate(item().name);
                    }}
                  />
                );
              }}
            </Each>
          </View>
        )}
      </Each>
    </CardControls>
  );
}

/** Desktop navigation owns the rail grouping and pointer-sized presentation. */
export function DesktopNavigation(props: { store: Store }) {
  return (
    <NavigationTree
      store={props.store}
      spec={{
        groups: [
          { label: t('shell.primaryNav'), items: desktopRail },
          { label: t('shell.libraryGroup'), items: desktopLibrary },
        ],
        vertical: true,
        presentation: 'rail',
        groupClass: 'flex-col',
        groupGap: space('xxs'),
        gap: space('lg'),
        itemClass: 'w-full',
      }}
    />
  );
}

/** TV navigation owns the bar grouping and remote-sized presentation. */
export function TvNavigation(props: { store: Store }) {
  return (
    <NavigationTree
      store={props.store}
      spec={{
        groups: [{ label: t('shell.mainNav'), items: tvRail }],
        vertical: false,
        presentation: 'bar',
        class: 'items-center',
        groupClass: 'flex-row flex-wrap items-center',
        groupGap: space('xl'),
        gap: space('sm'),
      }}
    />
  );
}

/** Compatibility entry while Sidebar/TvHeader migrate to explicit target navigation. */
export function Navigation(props: { store: Store; layout: 'desktop' | 'tv' }) {
  return props.layout === 'tv' ? (
    <TvNavigation store={props.store} />
  ) : (
    <DesktopNavigation store={props.store} />
  );
}
