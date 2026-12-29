import { t } from 'nsh/i18n';
import { cleanup, effect, signal, untracked, type ViewRef } from 'nsh';
import { Button } from 'nsh-ui';
import { ConfirmDialog, Notice, tvFocusClass } from '../../../../ui/src/tv';
import type { AccountLibraryState as AccountLibraryOperations } from '../../AccountLibrary';
import type { AccountIdentityState } from '../../pages/account/identity';
import type { Store } from '../../store';

/** TV owns import confirmation and the surviving remote-focus source. */
export function createAccountLibraryPresentation(
  store: Store,
  library: AccountLibraryOperations,
  active: () => boolean,
) {
  const confirmation = signal<string | undefined>(undefined);
  let disposed = false;
  let source: {
    owner: string;
    owns: () => boolean;
    restore: (source: 'import' | 'history') => void;
  } | undefined;
  cleanup(() => {
    disposed = true;
    source = undefined;
  });
  effect(() => {
    const owner = library.ownerKey();
    const ready = active() && library.signedIn();
    untracked(() => {
      if (!ready || (confirmation() && confirmation() !== owner)) confirmation.set(undefined);
    });
  });
  const retainFocus = () => {
    if (source?.owner === library.ownerKey() && active()) source.owns = store.focusGuard();
  };
  return {
    ...library,
    failureShown: () => !!library.failure() && !confirmation(),
    openLibrary(kind: 'history' | 'favorites') {
      if (!active()) return;
      store.openLibrary(kind);
      store.restoreFocus();
    },
    openImport(restore: (source: 'import' | 'history') => void) {
      if (!active() || library.importDisabled()) return;
      library.clearFailure();
      const owner = library.ownerKey();
      source = { owner, owns: store.focusGuard(), restore };
      confirmation.set(owner);
    },
    closeImport() {
      retainFocus();
      confirmation.set(undefined);
    },
    importHistory() {
      const owner = confirmation();
      if (!owner) return;
      retainFocus();
      void library.importHistory(owner).then((accepted) => {
        if (accepted && !disposed && confirmation() === owner) confirmation.set(undefined);
      });
    },
    importOpen: () => !!confirmation(),
    returnImportFocus() {
      if (confirmation()) return;
      const previous = source;
      source = undefined;
      if (
        previous && !disposed && active() && previous.owner === library.ownerKey()
        && previous.owns()
      ) {
        previous.restore(library.available() > 0 ? 'import' : 'history');
      }
    },
  };
}

export type AccountLibraryState = ReturnType<typeof createAccountLibraryPresentation>;

export interface AccountIdentityActionProps {
  identity: AccountIdentityState;
  busy: boolean;
  onLogin: () => void;
  onLogout: () => void;
  loginRef: (ref: ViewRef) => void;
  logoutRef: (ref: ViewRef) => void;
}

export function AccountIdentityAction(props: AccountIdentityActionProps) {
  return (
    <If
      when={props.identity.signedIn()}
      else={
        <Button
          class={tvFocusClass('primary')}
          variant='default'
          disabled={props.busy || props.identity.unready()}
          loading={props.busy}
          testID='account-login-open'
          ref={props.loginRef}
          onPress={props.onLogin}
          accessibilityLabel={t('account.signInButton')}
        >
          {t('account.signInButton')}
        </Button>
      }
    >
      <Button
        class={tvFocusClass()}
        variant='outline'
        disabled={props.busy || props.identity.unready()}
        loading={props.busy}
        testID='account-logout'
        ref={props.logoutRef}
        onPress={props.onLogout}
        accessibilityLabel={t('account.signOutButton')}
      >
        {t('account.signOutButton')}
      </Button>
    </If>
  );
}

export function AccountImportFeedback(props: { library: AccountLibraryState }) {
  return (
    <>
      <If when={props.library.resultMessage()}>
        <Notice message={props.library.resultMessage()} />
      </If>
      <If when={props.library.reconciled()}>
        <Notice message={t('library.import.unconfirmed')} />
      </If>
    </>
  );
}

export function AccountLibraryFailure(props: { library: AccountLibraryState }) {
  return (
    <If when={props.library.failureShown()}>
      <Notice error message={props.library.failure()} retry={props.library.retryFailure} />
    </If>
  );
}

/** TV confirmation and focus surface; no modal is created by the shared auth helpers. */
export function AccountImportDialog(props: { library: AccountLibraryState }) {
  return (
    <ConfirmDialog
      open={props.library.importOpen()}
      title={t('library.import.confirmTitle')}
      description={props.library.importDescription()}
      confirmLabel={t('library.import.confirmAction')}
      cancelLabel={props.library.importing()
        ? t('library.action.close')
        : t('library.action.cancel')}
      pending={props.library.importing()}
      error={props.library.failure()}
      testID='account-import'
      onOpenChange={({ open }) => {
        if (!open) props.library.closeImport();
      }}
      onConfirm={props.library.importHistory}
      returnFocus={props.library.returnImportFocus}
    />
  );
}
