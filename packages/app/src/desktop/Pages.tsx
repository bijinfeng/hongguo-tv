import { Pages as SharedPages } from '../shell/Pages';
import { Browse } from './Browse';
import { Detail } from './Detail';
import { Actor } from './Actor';
import { Player } from './Player';
import { Settings } from './Settings';
import { Account } from './Account';

import type { Store } from '../store';
import type { Updates } from '../updates';
import type { TargetRouteRenderer } from '../shared/page-contract';

export function Pages(props: { store: Store; updates?: Updates }) {
  const renderRoute: TargetRouteRenderer = (route, active) => {
    switch (route.name) {
      case 'browse':
        return <Browse store={props.store} />;
      case 'detail':
        return (
          <Detail
            drama={route.drama}
            autoplay={route.autoplay}
            store={props.store}
            active={active()}
          />
        );
      case 'actor':
        return (
          <Actor
            providerId={route.providerId}
            actorId={route.actorId}
            title={route.title}
            store={props.store}
            active={active()}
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
        return <Settings store={props.store} updates={props.updates} />;
      case 'account':
        return (
          <Account
            store={props.store}
            openLogin={route.openLogin}
            openUpdates={props.updates ? props.store.openUpdatesEntry : undefined}
            openNotifications={() => {
              props.store.navigate('notifications');
              props.store.restoreFocus();
            }}
          />
        );
    }
  };
  return <SharedPages store={props.store} renderRoute={renderRoute} animate />;
}
