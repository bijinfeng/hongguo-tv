import { reduceMotion, View } from 'nsh';
import { NavPage, NavStack } from 'nsh/base';
import { Browse } from './Browse';
import { Detail } from './Detail';
import { Actor } from './Actor';
import { Player } from './Player';
import { Settings } from './Settings';
import { Stats } from './Stats';
import { MobileAccountPage } from './settings/Account';
import { AccountLogin } from './AccountLogin';
import type { Route, Store } from '../store';
import type { Updates } from '../updates';

/** Mobile owns real account/login pages and sends Back through their before-pop contract. */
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
            store={props.store}
            active={active()}
          />
        );
      case 'settings':
        return (
          <Settings
            store={props.store}
            updates={props.updates}
            initialPanel={route.panel}
            active={active}
          />
        );
      case 'stats':
        return <Stats store={props.store} />;
      case 'account':
        return (
          <MobileAccountPage store={props.store} openLogin={route.openLogin} active={active} />
        );
      case 'account-login':
        return <AccountLogin store={props.store} active={active} />;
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
        const handlesBack = route.name === 'browse' || route.name === 'player'
          || route.name === 'settings' || route.name === 'account'
          || route.name === 'account-login';
        return (
          <NavPage
            class='flex-1 min-h-0 bg-background'
            statusBar={route.name === 'player'
              ? { foreground: 'light', animated: true }
              : undefined}
            headerVisible={false}
            popOnBack={!handlesBack}
            onBackPress={() => {
              if (active() && handlesBack) props.store.back();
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
