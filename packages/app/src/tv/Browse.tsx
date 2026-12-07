import { View } from 'nsh';
import { Search } from './Search';
import { Discover } from './Discover';
import { History } from './History';
import { Following } from './Following';
import { Reservations } from './Reservations';
import { Notifications } from './Notifications';
import { Calendar } from './Calendar';
import { Rankings } from './Rankings';
import { Home } from './Home';
import { Mine } from './Mine';

import type { Store } from '../store';

/** TV browse composition adds the Mine root and keeps remote-visible sections mounted by page. */
export function Browse(props: { store: Store }) {
  return (
    <View testID={`browse-section-${props.store.section()}`} class="flex-1 min-h-0">
      <View
        class={props.store.section() === 'home' ? 'flex-1' : 'hidden'}
        accessibilityElementsHidden={props.store.section() !== 'home'}
        disabled={props.store.section() !== 'home'}
      >
        <Home store={props.store} />
      </View>
      <View
        class={props.store.section() === 'mine' ? 'flex-1 min-h-0' : 'hidden'}
        accessibilityElementsHidden={props.store.section() !== 'mine'}
        disabled={props.store.section() !== 'mine'}
      >
        <Mine store={props.store} />
      </View>
      <View
        class={props.store.section() === 'search' ? 'flex-1' : 'hidden'}
        accessibilityElementsHidden={props.store.section() !== 'search'}
        disabled={props.store.section() !== 'search'}
      >
        <Search store={props.store} />
      </View>
      <View
        class={props.store.section() === 'discover' ? 'flex-1' : 'hidden'}
        accessibilityElementsHidden={props.store.section() !== 'discover'}
        disabled={props.store.section() !== 'discover'}
      >
        <Discover store={props.store} />
      </View>
      <View
        class={props.store.section() === 'history' ? 'flex-1' : 'hidden'}
        accessibilityElementsHidden={props.store.section() !== 'history'}
        disabled={props.store.section() !== 'history'}
      >
        <History store={props.store} />
      </View>
      <View
        class={props.store.section() === 'following' ? 'flex-1' : 'hidden'}
        accessibilityElementsHidden={props.store.section() !== 'following'}
        disabled={props.store.section() !== 'following'}
      >
        <Following store={props.store} />
      </View>
      <View
        class={props.store.section() === 'reservations' ? 'flex-1' : 'hidden'}
        accessibilityElementsHidden={props.store.section() !== 'reservations'}
        disabled={props.store.section() !== 'reservations'}
      >
        <Reservations store={props.store} />
      </View>
      <View
        class={props.store.section() === 'notifications' ? 'flex-1' : 'hidden'}
        accessibilityElementsHidden={props.store.section() !== 'notifications'}
        disabled={props.store.section() !== 'notifications'}
      >
        <Notifications store={props.store} />
      </View>
      <View
        class={props.store.section() === 'calendar' ? 'flex-1' : 'hidden'}
        accessibilityElementsHidden={props.store.section() !== 'calendar'}
        disabled={props.store.section() !== 'calendar'}
      >
        <Calendar store={props.store} />
      </View>
      <View
        class={props.store.section() === 'rankings' ? 'flex-1' : 'hidden'}
        accessibilityElementsHidden={props.store.section() !== 'rankings'}
        disabled={props.store.section() !== 'rankings'}
      >
        <Rankings store={props.store} />
      </View>
    </View>
  );
}
