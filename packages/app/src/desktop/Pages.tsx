import { Pages as SharedPages } from '../shell/Pages';
import { Browse } from './Browse';
import { Detail } from './Detail';
import { Actor } from './Actor';
import { Player } from './Player';
import { Settings } from './Settings';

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
            backgroundContinuation={route.backgroundContinuation}
            store={props.store}
            active={active()}
          />
        );
      case 'stats':
        return <></>;
      case 'settings':
        return <Settings store={props.store} updates={props.updates} initialPanel={route.panel} />;
      case 'account':
        return (
          <Settings
            store={props.store}
            updates={props.updates}
            initialPanel='account'
            openLogin={route.openLogin}
          />
        );
    }
  };
  return <SharedPages store={props.store} renderRoute={renderRoute} animate />;
}
