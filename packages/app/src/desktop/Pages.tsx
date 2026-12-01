import type { Store } from '../store';
import type { Updates } from '../updates';
import { Pages as SharedPages } from '../shell/Pages';
import { Browse } from './Browse';
import { Detail } from './Detail';
import { Actor } from './Actor';
import { Player } from './Player';
import { Account } from './Account';
import { Settings } from './Settings';

/** Desktop composition seam. Route state and business ownership remain shared during migration. */
export function Pages(props: { store: Store; updates?: Updates }) {
  return (
    <SharedPages
      store={props.store}
      updates={props.updates}
      browse={<Browse store={props.store} />}
      renderRoute={(route, active) => {
        if (route.name === 'detail')
          return (
            <Detail
              store={props.store}
              drama={route.drama}
              autoplay={route.autoplay}
              active={active}
            />
          );
        if (route.name === 'actor')
          return (
            <Actor
              store={props.store}
              actorId={route.actorId}
              title={route.title}
              active={active}
            />
          );
        if (route.name === 'player')
          return (
            <Player
              store={props.store}
              drama={route.drama}
              episode={route.episode}
              active={active}
            />
          );
        if (route.name === 'settings')
          return <Settings store={props.store} updates={props.updates} />;
        if (route.name === 'account')
          return (
            <Account
              store={props.store}
              openUpdates={
                props.updates ? (restore) => props.store.openUpdatesEntry(restore) : undefined
              }
              openNotifications={() => {
                props.store.navigate('notifications');
                props.store.restoreFocus();
              }}
            />
          );
        return undefined;
      }}
    />
  );
}
