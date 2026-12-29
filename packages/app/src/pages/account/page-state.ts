import { cleanup, effect, signal, untracked } from 'nsh';
import {
  type AccountUiState,
  createAccountIdentity,
  createAccountState,
} from '../../account-state';
import { createAccountLibrary } from '../../AccountLibrary';
import { errorMessage } from '../../error-messages';
import { resolveText } from '../../i18n';

import type { Store } from '../../store';

/** Account requests and attempt state; target pages own presentation and focus. */
export function createAccountSessionState(props: {
  store: Store;
  /** Production callers pass the exact owning route, not its name. */
  active?: () => boolean;
  /** A guest attempt is admitted only while its target-owned login surface is active. */
  authActive?: () => boolean;
}) {
  const store = props.store;
  const identity = createAccountIdentity(store.account);
  const pageActive = () => props.active?.() ?? true;
  const attemptActive = () =>
    pageActive() && (identity.signedIn() || (props.authActive?.() ?? false));
  const flow = createAccountState({
    account: store.account,
    command: store.accountCommand,
    active: attemptActive,
    onChange: (state) => view.set(state),
  });
  const view = signal<AccountUiState>(flow.state());
  effect(() => {
    const active = attemptActive();
    untracked(() => flow.setActive(active));
  });
  effect(() => {
    const active = pageActive();
    if (active) untracked(() => store.account.refetch());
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
  const blocked = () => !pageActive() || view().busy || identity.loading();
  const qrAllowed = () => store.account()?.qr_login_available === true;
  const phoneAllowed = () => store.account()?.phone_login_available === true;
  const refresh = async () => {
    if (!pageActive()) return;
    try {
      await flow.cancel();
      if (pageActive()) store.account.refetch();
    } catch {
      // Unconfirmed cancellation stays sealed until an explicit retry confirms it.
    }
  };
  return {
    view,
    flow,
    identity,
    failure,
    blocked,
    qrAllowed,
    phoneAllowed,
    refresh,
    logout: () => {
      if (pageActive()) void flow.logout();
    },
  };
}

/** Account content composes the same session owner, not another authentication flow. */
export function createAccountPageState(props: Parameters<typeof createAccountSessionState>[0]) {
  const session = createAccountSessionState(props);
  const library = createAccountLibrary(props.store, {
    active: () => props.active?.() ?? true,
    signedIn: session.identity.signedIn,
  });
  return { ...session, library };
}
