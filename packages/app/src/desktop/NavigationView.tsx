import {
  Bell,
  BellRing,
  CalendarDays,
  ChartNoAxesColumnIncreasing,
  History,
  House,
  Search,
} from 'nsh-icon-lucide';
import { cleanup, View } from 'nsh';
import { t, type TranslationKey } from 'nsh/i18n';
import { CardControls, NavigationItem, space } from '../../../ui/src/desktop';
import { useDesktopPresentation } from './presentation';
import type { Section, Store } from '../store';

type Destination = {
  name: Section;
  labelKey: TranslationKey;
  icon: string;
  testID: string;
  selected: (store: Store) => boolean;
};

const primaryDestinations: readonly Destination[] = [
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

const libraryDestinations: readonly Destination[] = [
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

function RailGroup(props: { store: Store; label: string; items: readonly Destination[] }) {
  const presentation = useDesktopPresentation();
  return (
    <View
      role='group'
      accessibilityLabel={props.label}
      class='flex-col'
      style={{ gap: space('xxs') }}
    >
      <Each of={props.items} key={(item) => item.name}>
        {(item) => {
          let unregister: (() => void) | undefined;
          cleanup(() => unregister?.());
          return (
            <NavigationItem
              presentation='rail'
              testID={item().testID}
              buttonRef={(ref) => {
                unregister?.();
                unregister = presentation.primaryRef(item().name, ref);
              }}
              icon={item().icon}
              label={t(item().labelKey)}
              current={item().selected(props.store)}
              class='w-full'
              onPress={() => props.store.navigate(item().name)}
            />
          );
        }}
      </Each>
    </View>
  );
}

/** Desktop owns the vertical pointer/keyboard rail and its library grouping. */
export function DesktopNavigation(props: { store: Store }) {
  return (
    <CardControls
      label={t('shell.mainNav')}
      onNavigate={props.store.noteFocusIntent}
      vertical
      gap={space('md')}
    >
      <RailGroup
        store={props.store}
        label={t('shell.primaryNav')}
        items={primaryDestinations}
      />
      <RailGroup
        store={props.store}
        label={t('shell.libraryGroup')}
        items={libraryDestinations}
      />
    </CardControls>
  );
}
