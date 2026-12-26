import { View } from 'nsh';
import { Home } from './Home';
import { Search } from './Search';
import { Discover } from './Discover';
import { Library } from './Library';
import { Mine } from './Mine';
import { Rankings } from './Rankings';
import { Calendar } from './Calendar';
import { Following } from './Following';
import { Reservations } from './Reservations';
import { Notifications } from './Notifications';
import type { Section, Store } from '../store';

const sections: Section[] = [
  'home',
  'discover',
  'history',
  'mine',
  'search',
  'rankings',
  'calendar',
  'following',
  'reservations',
  'notifications',
];

export function Browse(props: { store: Store; updates?: import('../updates').Updates }) {
  const render = (section: Section) => {
    switch (section) {
      case 'home':
        return <Home store={props.store} />;
      case 'discover':
        return <Discover store={props.store} />;
      case 'history':
        return <Library store={props.store} />;
      case 'mine':
        return <Mine store={props.store} updates={props.updates} />;
      case 'search':
        return <Search store={props.store} />;
      case 'rankings':
        return <Rankings store={props.store} />;
      case 'calendar':
        return <Calendar store={props.store} />;
      case 'following':
        return <Following store={props.store} />;
      case 'reservations':
        return <Reservations store={props.store} />;
      case 'notifications':
        return <Notifications store={props.store} />;
    }
  };
  return (
    <View testID={`browse-section-${props.store.section()}`} class='flex-1 min-h-0'>
      <Each of={sections} key={(section) => section}>
        {(section) => (
          <View
            class={props.store.section() === section() ? 'flex-1 min-h-0' : 'hidden'}
            accessibilityElementsHidden={props.store.section() !== section()}
            disabled={props.store.section() !== section()}
          >
            {render(section())}
          </View>
        )}
      </Each>
    </View>
  );
}
