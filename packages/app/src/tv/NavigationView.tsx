import { cleanup, View } from 'nsh';
import { t, type TranslationKey } from 'nsh/i18n';
import { CardControls, NavigationItem, space } from '../../../ui/src/tv';
import { useTvPresentation } from './presentation';
import type { Section, Store } from '../store';

type Destination = {
  name: Section;
  labelKey: TranslationKey;
  testID: string;
  selected: (store: Store) => boolean;
};

const destinations: readonly Destination[] = [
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
      store.nav.routes().at(-1)?.name === 'account'
      || store.activePage('mine')
      || store.activePage('history')
      || store.activePage('following')
      || store.activePage('reservations')
      || store.activePage('notifications'),
  },
];

/** TV owns its four-destination remote bar, including the personal-page location affordance. */
export function TvNavigation(props: { store: Store }) {
  const presentation = useTvPresentation();
  return (
    <CardControls
      label={t('shell.mainNav')}
      onNavigate={props.store.noteFocusIntent}
      vertical={false}
      class='items-center'
      gap={space('sm')}
    >
      <View
        role='group'
        accessibilityLabel={t('shell.mainNav')}
        class='flex-row flex-wrap items-center'
        style={{ gap: space('xl') }}
      >
        <Each of={destinations} key={(item) => item.name}>
          {(item) => {
            let unregister: (() => void) | undefined;
            cleanup(() => unregister?.());
            return (
              <NavigationItem
                presentation='bar'
                testID={item().testID}
                buttonRef={(ref) => {
                  unregister?.();
                  unregister = presentation.primaryRef(item().name, ref);
                }}
                label={t(item().labelKey)}
                current={item().selected(props.store)}
                onPress={() => props.store.navigate(item().name)}
              />
            );
          }}
        </Each>
      </View>
    </CardControls>
  );
}
