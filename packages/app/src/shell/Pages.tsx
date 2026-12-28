import { reduceMotion, View } from 'nsh';
import { NavPage, NavStack } from 'nsh/base';
import type { Route, Store } from '../store';
import type { TargetRouteRenderer } from '../shared/page-contract';

/** Route lifetime is shared; every product supplies its own route tree. */
export function Pages(props: {
  store: Store;
  renderRoute: TargetRouteRenderer;
  animate?: boolean;
  /** Target-owned routes that resolve system back through the store before popping. */
  backHandler?: (route: Route) => boolean;
}) {
  return (
    <NavStack
      state={props.store.nav}
      class='flex-1 min-h-0'
      onChange={() => props.store.restoreFocus()}
    >
      {(route) => {
        const active = () => props.store.nav.routes().at(-1) === route;
        const ownsBack = () => props.backHandler?.(route) ?? false;
        // An episode switch replaces the player route. Sliding the whole page there
        // hides that the stage stays put, so the player never takes the stack motion.
        const animation = props.animate && !reduceMotion() && route.name !== 'player'
          ? 'slide'
          : 'none';
        return (
          <NavPage
            class='flex-1 min-h-0 bg-background'
            headerVisible={false}
            popOnBack={route.name !== 'player' && route.name !== 'browse' && !ownsBack()}
            onBackPress={() => {
              if (ownsBack() || route.name === 'player' || route.name === 'browse') {
                props.store.back();
              }
            }}
            animation={animation}
          >
            <View
              testID={`navigation-page-${props.store.nav.routes().indexOf(route)}`}
              class='flex-1 min-h-0 bg-background'
              style={{ visibility: active() ? 'visible' : 'hidden' }}
              accessibilityElementsHidden={!active()}
              disabled={!active()}
            >
              {props.renderRoute(route, active)}
            </View>
          </NavPage>
        );
      }}
    </NavStack>
  );
}
