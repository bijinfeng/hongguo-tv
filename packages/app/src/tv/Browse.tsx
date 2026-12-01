import { View } from 'nsh';
import type { Store } from '../store';
import { Search } from '../pages/Search';
import { Discover } from '../pages/Discover';
import { History } from '../pages/History';
import { Following } from '../pages/Following';
import { Reservations } from '../pages/Reservations';
import { Notifications } from '../pages/Notifications';
import { Calendar } from '../pages/Calendar';
import { Rankings } from '../pages/Rankings';
import { Home } from '../pages/Home';
import { Mine } from '../pages/Mine';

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
        <Calendar
          calendar={props.store.calendar}
          reservation={props.store}
          target={props.store.target}
          active={props.store.activePage('calendar')}
          onOpen={props.store.open}
          onSource={props.store.rememberSource}
          onNavigate={props.store.noteFocusIntent}
          focusGuard={props.store.focusGuard}
          onRegisterBack={props.store.registerCalendarBack}
          onPrimary={(ref) => props.store.primaryRef('calendar', ref)}
        />
      </View>
      <View
        class={props.store.section() === 'rankings' ? 'flex-1' : 'hidden'}
        accessibilityElementsHidden={props.store.section() !== 'rankings'}
        disabled={props.store.section() !== 'rankings'}
      >
        <Rankings
          rankings={props.store.rankings}
          radar={props.store.radar}
          view={props.store.rankingView()}
          onView={props.store.selectRankingView}
          target={props.store.target}
          active={props.store.activePage('rankings')}
          onOpen={props.store.open}
          onActor={props.store.openActor}
          onSource={props.store.rememberSource}
          onNavigate={props.store.noteFocusIntent}
          focusGuard={props.store.focusGuard}
          onPrimary={(ref) => props.store.primaryRef('rankings', ref)}
        />
      </View>
    </View>
  );
}
