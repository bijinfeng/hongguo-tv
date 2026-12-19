import { reduceMotion, View } from 'nsh';
import { NavPage, NavStack } from 'nsh/base';
import type { Store } from '../store';
import type { TargetRouteRenderer } from '../shared/page-contract';

/** Route lifetime is shared; every product supplies its own route tree. */
export function Pages(props: {
  store: Store;
  renderRoute: TargetRouteRenderer;
  animate?: boolean;
}) {
  return (
    <NavStack
      state={props.store.nav}
      class='flex-1 min-h-0'
      onChange={() => props.store.restoreFocus()}
    >
      {(route) => {
        const active = () => props.store.nav.routes().at(-1) === route;
        // An episode switch replaces the player route. Sliding the whole page there
        // hides that the stage stays put, so the player never takes the stack motion.
        const animation = props.animate && !reduceMotion() && route.name !== 'player'
          ? 'default'
          : 'none';
        return (
          <NavPage
            class='flex-1 min-h-0 bg-background'
            headerVisible={false}
            popOnBack={route.name !== 'player' && route.name !== 'browse'}
            onBackPress={() => {
              if (route.name === 'player' || route.name === 'browse') props.store.back();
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
