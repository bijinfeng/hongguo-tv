import { View, reduceMotion, type JSX } from 'nsh';
import { NavStack, NavPage } from 'nsh/base';
import type { Store } from '../store';
import type { Updates } from '../updates';
import type { TargetRouteRenderer } from '../shared/page-contract';
export function Pages(props: {
  store: Store;
  updates?: Updates;
  browse: JSX.Element;
  renderRoute: TargetRouteRenderer;
}) {
  return (
    <NavStack
      state={props.store.nav}
      class="flex-1 min-h-0"
      onChange={() => props.store.restoreFocus()}
    >
      {(route) => (
        <NavPage
          class="flex-1 min-h-0 bg-background"
          headerVisible={false}
          popOnBack={route.name !== 'player' && route.name !== 'browse'}
          onBackPress={() => {
            if (route.name === 'player' || route.name === 'browse') props.store.back();
          }}
          animation={props.store.target === 'tv' || reduceMotion() ? 'none' : 'default'}
        >
          <View
            testID={`navigation-page-${props.store.nav.routes().indexOf(route)}`}
            class="flex-1 min-h-0 bg-background"
            style={{ visibility: props.store.nav.routes().at(-1) === route ? 'visible' : 'hidden' }}
            accessibilityElementsHidden={props.store.nav.routes().at(-1) !== route}
            disabled={props.store.nav.routes().at(-1) !== route}
          >
            <If when={route.name === 'browse'}>{props.browse}</If>
            {props.renderRoute(route, props.store.nav.routes().at(-1) === route)}
          </View>
        </NavPage>
      )}
    </NavStack>
  );
}
