import { reduceMotion, View } from 'nsh';
import { NavPage, NavStack } from 'nsh/base';
import { Browse } from './Browse';
import { Detail } from './Detail';
import { Actor } from './Actor';
import { Player } from './Player';
import { Settings } from './Settings';

import type { Route, Store } from '../store';
import type { Updates } from '../updates';

/** Desktop owns its page tree, transitions, Back dispatch and route-active handoff. */
export function Pages(props: { store: Store; updates?: Updates }) {
  const renderRoute = (route: Route, active: () => boolean) => {
    switch (route.name) {
      case 'browse':
        return <Browse store={props.store} />;
      case 'detail':
        return <Detail drama={route.drama} store={props.store} active={active} />;
      case 'actor':
        return (
          <Actor
            providerId={route.providerId}
            actorId={route.actorId}
            title={route.title}
            store={props.store}
            active={active}
          />
        );
      case 'player':
        return (
          <Player
            drama={route.drama}
            episode={route.episode}
            backgroundContinuation={route.backgroundContinuation}
            store={props.store}
            active={active()}
          />
        );
      case 'stats':
        return <></>;
      case 'settings':
        return (
          <Settings
            store={props.store}
            updates={props.updates}
            initialPanel={route.panel}
            active={active}
          />
        );
      case 'account':
        return (
          <Settings
            store={props.store}
            updates={props.updates}
            initialPanel='account'
            openLogin={route.openLogin}
            active={active}
          />
        );
      case 'account-login':
        return (
          <Settings
            store={props.store}
            updates={props.updates}
            initialPanel='account'
            openLogin
            active={active}
          />
        );
    }
  };
  return (
    <NavStack
      state={props.store.nav}
      class='flex-1 min-h-0'
      onChange={() => props.store.restoreFocus()}
    >
      {(route) => {
        const active = () => props.store.nav.routes().at(-1) === route;
        return (
          <NavPage
            class='flex-1 min-h-0 bg-background'
            headerVisible={false}
            popOnBack={route.name !== 'player' && route.name !== 'browse'}
            onBackPress={() => {
              if (active() && (route.name === 'player' || route.name === 'browse')) {
                props.store.back();
              }
            }}
            animation={!reduceMotion() && route.name !== 'player' ? 'slide' : 'none'}
          >
            <View
              testID={`navigation-page-${props.store.nav.routes().indexOf(route)}`}
              class='flex-1 min-h-0 bg-background'
              style={{ visibility: active() ? 'visible' : 'hidden' }}
              accessibilityElementsHidden={!active()}
              disabled={!active()}
            >
              {renderRoute(route, active)}
            </View>
          </NavPage>
        );
      }}
    </NavStack>
  );
}
