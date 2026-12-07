import { View, reduceMotion, type JSX } from 'nsh';
import { NavStack, NavPage } from 'nsh/base';
import { Actor } from '../pages/Actor';
import { Detail } from '../pages/Detail';
import { Player } from '../pages/Player';
import { Account } from '../pages/Account';
import { SettingsPage } from '../pages/SettingsPage';

import type { Store } from '../store';
import type { Updates } from '../updates';

export function Pages(props: { store: Store; updates?: Updates; browse: JSX.Element }) {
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
            <If when={route.name === 'detail'}>
              {() => (
                <Detail
                  drama={(route as Extract<typeof route, { name: 'detail' }>).drama}
                  autoplay={(route as Extract<typeof route, { name: 'detail' }>).autoplay}
                  store={props.store}
                  active={props.store.nav.routes().at(-1) === route}
                />
              )}
            </If>
            <If when={route.name === 'actor'}>
              {() => (
                <Actor
                  store={props.store}
                  actorId={(route as Extract<typeof route, { name: 'actor' }>).actorId}
                  title={(route as Extract<typeof route, { name: 'actor' }>).title}
                  active={props.store.nav.routes().at(-1) === route}
                />
              )}
            </If>
            <If when={route.name === 'player'}>
              {() => (
                <Player
                  drama={(route as Extract<typeof route, { name: 'player' }>).drama}
                  episode={(route as Extract<typeof route, { name: 'player' }>).episode}
                  store={props.store}
                  active={props.store.nav.routes().at(-1) === route}
                />
              )}
            </If>
            <If when={route.name === 'settings'}>
              <SettingsPage
                store={props.store}
                updates={props.updates}
                tv={props.store.target === 'tv'}
              />
            </If>
            <If when={route.name === 'account'}>
              <Account
                store={props.store}
                openLogin={route.name === 'account' && route.openLogin}
                tv={props.store.target === 'tv'}
                openUpdates={
                  props.updates
                    ? (restore) => {
                        props.store.openUpdatesEntry(restore);
                      }
                    : undefined
                }
                openNotifications={() => {
                  props.store.navigate('notifications');
                  props.store.restoreFocus();
                }}
              />
            </If>
          </View>
        </NavPage>
      )}
    </NavStack>
  );
}
