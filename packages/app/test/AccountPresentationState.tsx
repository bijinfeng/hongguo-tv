import { cleanup, effect, signal, Text, untracked, View, type ViewRef } from 'nsh';
import { Button } from 'nsh-ui';
import { type Account, configureTransport } from '../../core-client/src/index';
import { createDesktopStore } from '../src/desktop/navigation';
import { createTvStore } from '../src/tv/navigation';
import { createAccountPresentation as createDesktopAccountPresentation } from '../src/desktop/account/LoginDialog';
import { createAccountPresentation as createTvAccountPresentation } from '../src/tv/account/LoginDialog';
import type { Route, Store } from '../src/store';

/** Explicit target entries exercise the real presenter and Store. Native onClose is released by
 * a test action so input/lifecycle changes during the exit are deterministic; this is not a host
 * acceptance or a replacement for the production Dialog interaction tests. */
export function DesktopAccountPresentationStateFixture() {
  return (
    <AccountPresentationState
      createStore={createDesktopStore}
      createPresenter={createDesktopAccountPresentation}
    />
  );
}

export function TvAccountPresentationStateFixture() {
  return (
    <AccountPresentationState
      createStore={createTvStore}
      createPresenter={createTvAccountPresentation}
    />
  );
}

type Presenter = ReturnType<typeof createDesktopAccountPresentation>;
type PresenterFactory = typeof createDesktopAccountPresentation;

function AccountPresentationState(props: {
  createStore: () => Store;
  createPresenter: PresenterFactory;
}) {
  // Use the real library owner's decimal-string contract, including an ID above MAX_SAFE_INTEGER.
  const accountId = '9007199254740993';
  const snapshot = signal<Account>({
    logged_in: false,
    owner_id: '',
    owner_epoch: 'a'.repeat(32),
    qr_login_available: true,
    phone_login_available: true,
    sync: { state: 'local', pending: 0 },
  });
  const commands = signal<string[]>([]);
  configureTransport({
    mediaOrigin: 'http://127.0.0.1:18765',
    async request(path, _abort, body) {
      if (path === '/api/v1/account') return snapshot();
      const library = { owner_id: snapshot().owner_id, favorites: [], entries: [] };
      if (path === '/api/v1/library') return library;
      if (path === '/api/v1/account/state') return { account: snapshot(), library };
      if (path === '/api/v1/account/command') {
        const command = body as { command: { action: string } };
        commands.update((all) => [...all, command.command.action]);
        if (command.command.action === 'qr_start') {
          snapshot.update((account) => ({
            ...account,
            login: {
              id: 'presenter-qr',
              method: 'qr',
              state: 'pending',
              expires_at: Number.MAX_SAFE_INTEGER,
            },
          }));
        } else if (command.command.action === 'qr_poll') {
          snapshot.update((account) => ({
            ...account,
            logged_in: true,
            login: undefined,
            owner_id: accountId,
            owner_epoch: 'b'.repeat(32),
            profile: { uid: accountId, name: '演示账号' },
          }));
        }
        return {
          account: snapshot(),
          library: { ...library, owner_id: snapshot().owner_id },
        };
      }
      return { items: [], providers: [], guesses: [], boards: [], filters: [], has_more: false };
    },
  });
  const store = props.createStore();
  cleanup(() => {
    void store.shutdown();
  });
  const origin: Route = { name: 'account' };
  let destination: Route | undefined;
  const mounted = signal<Route | undefined>(undefined);
  const presenter = signal<Presenter | undefined>(undefined);
  const openings = signal(0);
  const focusCalls = signal<string[]>([]);
  const signedIn = () => {
    snapshot.set({
      ...snapshot(),
      logged_in: true,
      owner_id: accountId,
      owner_epoch: 'b'.repeat(32),
      profile: { uid: accountId, name: '演示账号' },
    });
    store.account.mutate(snapshot());
  };
  const admitSource = () => {
    signedIn();
    store.nav.push(origin);
    store.accountLoginPage();
    destination = store.nav.routes().at(-1);
  };
  return (
    <View class='flex-1 gap-2 p-4 bg-background'>
      <Button testID='presenter-admit-source' onPress={admitSource}>
        Admit authenticated source login
      </Button>
      <Button testID='presenter-init-source' onPress={() => mounted.set(destination)}>
        Initialize admitted presenter
      </Button>
      <Button testID='presenter-cover-route' onPress={() => store.nav.push({ name: 'account' })}>
        Cover with another account route
      </Button>
      <Button testID='presenter-back' onPress={() => store.back()}>Back</Button>
      <Button
        testID='presenter-mount-inline'
        onPress={() => {
          store.nav.push(origin);
          mounted.set(origin);
        }}
      >
        Mount inline account
      </Button>
      <Button testID='presenter-open' onPress={() => presenter()?.openLogin()}>Open login</Button>
      <Button testID='presenter-success' onPress={signedIn}>Publish authenticated account</Button>
      <Button
        testID='presenter-start-qr'
        onPress={() => {
          void presenter()?.flow.startQr();
        }}
      >
        Start controlled QR poll
      </Button>
      <Button testID='presenter-cancel' onPress={() => presenter()?.cancelLogin()}>
        Cancel login
      </Button>
      <Button testID='presenter-dismiss' onPress={() => presenter()?.dismissLogin()}>
        Dismiss login
      </Button>
      <Button testID='presenter-new-intent' onPress={() => store.noteFocusIntent()}>
        Newer focus intent
      </Button>
      <Button testID='presenter-closed' onPress={() => presenter()?.returnLoginFocus()}>
        Release native close
      </Button>
      <Text testID='presenter-current'>
        {store.nav.routes().at(-1) === origin
          ? 'origin'
          : store.nav.routes().at(-1) === destination
          ? 'destination'
          : 'other'}
      </Text>
      <Text testID='presenter-depth'>{store.nav.routes().length}</Text>
      <Text testID='presenter-openings'>{openings()}</Text>
      <Text testID='presenter-dialog-open'>{String(presenter()?.dialogOpen() ?? false)}</Text>
      <Text testID='presenter-focus'>{JSON.stringify(focusCalls())}</Text>
      <Text testID='presenter-commands'>{JSON.stringify(commands())}</Text>
      <Text testID='presenter-signed-in'>{String(store.account()?.logged_in === true)}</Text>
      <Text testID='presenter-account-owner'>{store.account()?.owner_id ?? ''}</Text>
      <Text testID='presenter-library-owner'>{store.library()?.owner_id ?? ''}</Text>
      <Text testID='presenter-failure'>{presenter()?.failure() ?? ''}</Text>
      <If when={mounted()}>
        {(route) => (
          <AccountPresenterOwner
            store={store}
            route={route()}
            createPresenter={props.createPresenter}
            attach={presenter.set}
            onOpen={() => openings.update((count) => count + 1)}
            onFocus={(entry) => focusCalls.update((all) => [...all, entry])}
          />
        )}
      </If>
    </View>
  );
}

function AccountPresenterOwner(props: {
  store: Store;
  route: Route;
  createPresenter: PresenterFactory;
  attach: (presenter: Presenter | undefined) => void;
  onOpen: () => void;
  onFocus: (entry: string) => void;
}) {
  const route = props.route;
  const presenter = props.createPresenter({
    store: props.store,
    active: () => props.store.nav.routes().at(-1) === route,
    openLogin: route.name === 'account' && route.openLogin,
  });
  // Only the production presenter's focus command is faked, so calls while inactive/hidden are
  // observable rather than inferred from whichever native view happens to retain focus.
  presenter.loginRef({ focus: () => props.onFocus('login') } as unknown as ViewRef);
  presenter.logoutRef({ focus: () => props.onFocus('logout') } as unknown as ViewRef);
  effect(() => {
    untracked(() => props.attach(presenter));
  });
  effect(() => {
    if (presenter.dialogOpen()) untracked(props.onOpen);
  });
  cleanup(() => props.attach(undefined));
  return <Text testID='presenter-mounted'>Presenter mounted</Text>;
}
