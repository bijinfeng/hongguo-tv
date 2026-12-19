import { t } from 'nsh/i18n';
import { type JSX, Scroll, View, type ViewRef } from 'nsh';
import { Button } from 'nsh-longbridge';
import {
  BackButton,
  CardControl,
  CardControls,
  Notice,
  space,
  tvFocusClass,
  tvSpace,
  UiText,
} from '../../../ui/src/index';
import type { AccountLibraryState } from '../AccountLibrary';
import {
  AccountImportDialog,
  AccountImportFeedback,
  AccountLibraryFailure,
} from '../pages/account/card';
import { createAccountPageState } from '../pages/account/page-state';
import {
  AccountIdentityAction,
  type AccountIdentityActionProps,
  AccountIdentitySubject,
} from '../pages/account/identity';
import { type AccountContentActions, accountContentLabels } from '../pages/account/content';
import { LoginDialog } from './account/LoginDialog';

import type { Store } from '../store';

/** TV identity band: the account, its action and the content destinations in one band. */
function AccountIdentity(props: AccountIdentityActionProps & { actions?: JSX.Element }) {
  return (
    <View
      testID='account-summary'
      class='rounded-xl bg-surface-subtle'
      style={{ padding: space('lg'), gap: space('md') }}
    >
      <View class='flex-row flex-wrap items-center justify-between' style={{ gap: space('md') }}>
        <View class='grow shrink min-w-0'>
          <AccountIdentitySubject identity={props.identity} />
        </View>
        <View class='shrink-0'>
          <AccountIdentityAction
            class={tvFocusClass()}
            identity={props.identity}
            busy={props.busy}
            onLogin={props.onLogin}
            onLogout={props.onLogout}
            loginRef={props.loginRef}
            logoutRef={props.logoutRef}
          />
        </View>
      </View>
      {props.actions}
    </View>
  );
}

/** Each TV action registers in the surrounding row, without adding another focusable view. */
function AccountRowButton(props: {
  label: string;
  testID: string;
  class?: string;
  disabled?: boolean;
  loading?: boolean;
  buttonRef?: (ref: ViewRef) => void;
  onPress: () => void;
}) {
  return (
    <CardControl
      enabled={() => !props.disabled}
      render={(control) => (
        <Button
          variant='outline'
          class={props.class}
          disabled={props.disabled}
          loading={props.loading}
          testID={props.testID}
          accessibilityLabel={props.label}
          ref={(ref) => {
            control.ref(ref);
            props.buttonRef?.(ref);
          }}
          onFocus={control.onFocus}
          onBlur={control.onBlur}
          onPress={props.onPress}
        >
          {props.label}
        </Button>
      )}
    />
  );
}

/** The account's destinations as remote-sized actions, for the identity band's lower row. */
function AccountContent(props: AccountContentActions) {
  let updatesEntry: ViewRef | undefined;
  return (
    <CardControls label={t('account.content.title')} class='w-full'>
      <AccountRowButton
        class={tvFocusClass('action')}
        label={t(accountContentLabels.following)}
        testID='account-following'
        onPress={props.onFollowing}
      />
      <AccountRowButton
        class={tvFocusClass('action')}
        label={t(accountContentLabels.reservations)}
        testID='account-reservations'
        onPress={props.onReservations}
      />
      <If when={props.onNotifications}>
        <AccountRowButton
          class={tvFocusClass('action')}
          label={t(accountContentLabels.notifications)}
          testID='account-notifications'
          onPress={props.onNotifications!}
        />
      </If>
      <If when={props.onUpdates}>
        <AccountRowButton
          class={tvFocusClass('action')}
          label={t(accountContentLabels.updates)}
          testID='account-updates'
          buttonRef={(ref) => {
            updatesEntry = ref;
          }}
          onPress={() => props.onUpdates?.(() => updatesEntry?.focus())}
        />
      </If>
    </CardControls>
  );
}

/**
 * A 960×540 surface fits one band of destinations; TV keeps the heading light and folds sync
 * into the same row so the capability stays above the fold.
 */
function AccountLibrary(props: { library: AccountLibraryState }) {
  const library = props.library;
  let importEntry: ViewRef | undefined;
  let historyEntry: ViewRef | undefined;
  const openImport = () =>
    library.openImport((source) => (source === 'import' ? importEntry : historyEntry)?.focus());
  return (
    <View testID='account-library' class='shrink-0' style={{ gap: space('sm') }}>
      <View class='flex-row items-center justify-between'>
        <UiText role='title'>{library.title()}</UiText>
        <If when={library.signedIn()}>
          <UiText tone='muted' testID='account-sync-state'>
            {library.syncLabel()}
          </UiText>
        </If>
      </View>
      <CardControls label={t('library.title.signedIn')}>
        <AccountRowButton
          label={t('history.title')}
          testID='account-history'
          onPress={() => library.openLibrary('history')}
          buttonRef={(ref) => {
            historyEntry = ref;
          }}
        />
        <AccountRowButton
          label={t('favorites.title')}
          testID='account-favorites'
          onPress={() => library.openLibrary('favorites')}
        />
        <If when={library.signedIn()}>
          <AccountRowButton
            label={library.syncActionLabel()}
            loading={library.syncPending()}
            disabled={library.syncDisabled()}
            testID='account-sync'
            onPress={library.sync}
          />
          <If when={library.available() > 0}>
            <AccountRowButton
              label={library.importActionLabel()}
              disabled={library.importDisabled()}
              loading={library.importing()}
              testID='account-import-open'
              onPress={openImport}
              buttonRef={(ref) => {
                importEntry = ref;
              }}
            />
          </If>
        </If>
      </CardControls>
      <AccountImportFeedback library={library} />
      <AccountLibraryFailure library={library} />
      <AccountImportDialog library={library} />
    </View>
  );
}

/** TV account page: a vertical identity band followed by the account library. */
export function Account(props: {
  store: Store;
  openLogin?: boolean;
  openUpdates?: (restore: () => void) => void;
  openNotifications: () => void;
}) {
  const page = createAccountPageState(props);
  let loginEntry: ViewRef | undefined;
  let logoutEntry: ViewRef | undefined;
  return (
    <View class='flex-1'>
      <Scroll
        testID='account-scroll'
        class='flex-1 min-h-0'
        contentStyle={{ flexDirection: 'column' }}
      >
        <View style={{ paddingBottom: tvSpace('section'), gap: tvSpace('section') }}>
          <BackButton
            testID='account-back'
            label={props.store.backLabel()}
            target='tv'
            onPress={props.store.back}
          />
          <AccountIdentity
            identity={page.identity}
            busy={page.blocked()}
            actions={<AccountContent {...page.content} />}
            loginRef={(ref) => {
              loginEntry = ref;
            }}
            logoutRef={(ref) => {
              logoutEntry = ref;
            }}
            onLogin={page.openLogin}
            onLogout={page.logout}
          />
          <AccountLibrary library={page.library} />
          <If when={page.failure() && !page.dialogOpen()}>
            <Notice
              error
              message={page.failure()}
              retry={() => {
                void page.refresh();
              }}
            />
          </If>
        </View>
      </Scroll>
      <LoginDialog
        open={page.dialogOpen()}
        onOpenChange={(open) => page.dialogOpen.set(open)}
        view={page.view()}
        flow={page.flow}
        qrAllowed={page.qrAllowed()}
        phoneAllowed={page.phoneAllowed()}
        blocked={page.blocked()}
        failure={page.failure()}
        onRetry={() => {
          void page.refresh();
        }}
        returnFocus={() =>
          page.restoreLoginSource((signedIn) => (signedIn ? logoutEntry : loginEntry)?.focus())}
      />
    </View>
  );
}
