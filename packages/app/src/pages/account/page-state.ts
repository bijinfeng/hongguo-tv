import { cleanup, effect, lifecycle, signal, untracked } from 'nsh';
import { type AccountUiState, createAccountState } from '../../account-state';
import { createAccountLibrary } from '../../AccountLibrary';
import { errorMessage } from '../../error-messages';
import { resolveText } from '../../i18n';
import { type AccountContentActions, createAccountContentActions } from './content';
import { createAccountIdentity } from './identity';

import type { Store } from '../../store';

const emptyAccountView: AccountUiState = {
  method: 'qr',
  busy: false,
  error: undefined,
  country: '+86',
  phone: '',
  code: '',
  retryIn: 0,
  expired: false,
};

/** One account page state owner shared by both product layouts. */
export function createAccountPageState(props: {
  store: Store;
  openLogin?: boolean;
  openUpdates?: AccountContentActions['onUpdates'];
  openNotifications?: () => void;
  active?: () => boolean;
}) {
  const store = props.store;
  const identity = createAccountIdentity(store.account);
  const dialogOpen = signal(false);
  const view = signal<AccountUiState>({ ...emptyAccountView });
  const flow = createAccountState({
    account: store.account,
    command: store.accountCommand,
    onChange: (state) => view.set(state),
  });
  const pageActive = props.active
    ?? (() => lifecycle() === 'active' && store.nav.routes().at(-1)?.name === 'account');
  let openLogin = props.openLogin === true;
  effect(() => {
    const active = pageActive();
    const signedIn = identity.signedIn();
    const dialog = dialogOpen();
    untracked(() => {
      if (active && openLogin) {
        openLogin = false;
        if (!signedIn) dialogOpen.set(true);
      }
      if (!active || signedIn) dialogOpen.set(false);
      // Authenticated page actions stay active; only an open dialog owns a guest attempt.
      flow.setActive(active && (signedIn || dialog));
    });
  });
  cleanup(() => flow.dispose());
  const failure = () =>
    resolveText(view().error)
    || resolveText(
      errorMessage(
        store.account.error() || store.account()?.error,
        'errors.operation.accountAction',
      ),
    );
  const blocked = () => view().busy || identity.loading();
  const qrAllowed = () => store.account()?.qr_login_available === true;
  const phoneAllowed = () => store.account()?.phone_login_available === true;
  const refresh = async () => {
    try {
      await flow.cancel();
      store.account.refetch();
    } catch {
      // The controller keeps an unconfirmed cancellation sealed for the next explicit retry.
    }
  };
  const library = createAccountLibrary(store, { active: pageActive, signedIn: identity.signedIn });
  const content = createAccountContentActions(
    store,
    !!props.openNotifications,
    props.openUpdates ? (restore) => props.openUpdates?.(restore) : undefined,
  );
  return {
    dialogOpen,
    view,
    flow,
    identity,
    library,
    failure,
    blocked,
    qrAllowed,
    phoneAllowed,
    refresh,
    content,
    openLogin: () => dialogOpen.set(true),
    logout: () => void flow.logout(),
    restoreLoginSource(restore: (signedIn: boolean) => void) {
      if (!pageActive()) return;
      if (props.openLogin) store.back();
      else restore(identity.signedIn());
    },
  };
}
