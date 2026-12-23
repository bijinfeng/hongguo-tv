import { type JSX, lifecycle, View, type ViewRef } from 'nsh';
import { t } from 'nsh/i18n';
import { Bell, BellRing, Bookmark, CalendarDays, Download, History } from 'nsh-icon-lucide';
import { Button } from 'nsh-longbridge';
import { ActionRow, Notice, space, UiText } from '../../../../ui/src/index';
import type { AccountLibraryState } from '../../AccountLibrary';
import {
  AccountCard,
  AccountImportDialog,
  AccountImportFeedback,
  AccountLibraryFailure,
} from '../account/card';
import { AccountIdentityAction, AccountIdentitySubject } from '../account/identity';
import { createAccountPageState } from '../account/page-state';
import { type AccountContentActions, accountContentLabels } from '../account/content';
import type { LoginDialogProps } from '../account/login-contract';

import type { Store } from '../../store';
import type { Updates } from '../../updates';

function AccountContent(props: AccountContentActions) {
  let updatesRow: ViewRef | undefined;
  return (
    <AccountCard title={t('account.content.title')} testID='account-content'>
      <View style={{ gap: space('xxs') }}>
        <ActionRow
          label={t(accountContentLabels.following)}
          leadingIcon={Bell}
          testID='account-following'
          onPress={props.onFollowing}
        />
        <ActionRow
          label={t(accountContentLabels.reservations)}
          leadingIcon={CalendarDays}
          testID='account-reservations'
          onPress={props.onReservations}
        />
        <If when={props.onNotifications}>
          <ActionRow
            label={t(accountContentLabels.notifications)}
            leadingIcon={BellRing}
            testID='account-notifications'
            onPress={props.onNotifications!}
          />
        </If>
        <If when={props.onUpdates}>
          <ActionRow
            label={t(accountContentLabels.updates)}
            leadingIcon={Download}
            testID='account-updates'
            buttonRef={(ref) => {
              updatesRow = ref;
            }}
            onPress={() => props.onUpdates?.(() => updatesRow?.focus())}
          />
        </If>
      </View>
    </AccountCard>
  );
}

function AccountLibrary(props: { library: AccountLibraryState }) {
  const library = props.library;
  let importEntry: ViewRef | undefined;
  let historyEntry: ViewRef | undefined;
  const openImport = () =>
    library.openImport((source) => (source === 'import' ? importEntry : historyEntry)?.focus());
  return (
    <View testID='account-library' class='shrink-0' style={{ gap: space('sm') }}>
      <AccountCard title={library.title()}>
        <View style={{ gap: space('xxs') }}>
          <ActionRow
            label={t('history.title')}
            leadingIcon={History}
            testID='account-history'
            buttonRef={(ref) => {
              historyEntry = ref;
            }}
            onPress={() => library.openLibrary('history')}
          />
          <ActionRow
            label={t('favorites.title')}
            leadingIcon={Bookmark}
            testID='account-favorites'
            onPress={() => library.openLibrary('favorites')}
          />
        </View>
        <If when={library.signedIn()}>
          <View style={{ gap: space('sm'), paddingTop: space('sm') }}>
            <View
              class='flex-row flex-wrap items-center justify-between'
              style={{ gap: space('sm') }}
            >
              <View class='flex-1 min-w-0'>
                <UiText tone='muted' testID='account-sync-state'>
                  {library.syncLabel()}
                </UiText>
              </View>
              <Button
                variant='outline'
                loading={library.syncPending()}
                disabled={library.syncDisabled()}
                testID='account-sync'
                onPress={library.sync}
                accessibilityLabel={library.syncActionLabel()}
              >
                {library.syncActionLabel()}
              </Button>
            </View>
            <If when={library.available() > 0}>
              <View class='self-start'>
                <Button
                  variant='outline'
                  disabled={library.importDisabled()}
                  loading={library.importing()}
                  testID='account-import-open'
                  ref={(ref) => {
                    importEntry = ref;
                  }}
                  onPress={openImport}
                  accessibilityLabel={library.importActionLabel()}
                >
                  {library.importActionLabel()}
                </Button>
              </View>
            </If>
            <AccountImportFeedback library={library} />
          </View>
          <AccountLibraryFailure library={library} />
        </If>
      </AccountCard>
      <AccountImportDialog library={library} />
    </View>
  );
}

export function SettingsAccount(props: {
  store: Store;
  updates?: Updates;
  openLogin?: boolean;
  active?: () => boolean;
  loginDialog: (props: LoginDialogProps) => JSX.Element;
}) {
  const page = createAccountPageState({
    store: props.store,
    openLogin: props.openLogin,
    openUpdates: props.updates ? (restore) => props.store.openUpdatesEntry(restore) : undefined,
    openNotifications: () => {
      props.store.navigate('notifications');
      props.store.restoreFocus();
    },
    active: () =>
      lifecycle() === 'active'
      && (props.store.nav.routes().at(-1)?.name === 'settings'
        || props.store.nav.routes().at(-1)?.name === 'account')
      && (props.active?.() ?? true),
  });
  const LoginDialog = props.loginDialog;
  let loginEntry: ViewRef | undefined;
  let logoutEntry: ViewRef | undefined;
  return (
    <View testID='account-scroll' style={{ gap: space('lg') }}>
      <View
        testID='account-summary'
        class='flex-row flex-wrap items-center justify-between rounded-xl bg-surface-subtle'
        style={{ gap: space('md'), padding: space('md') }}
      >
        <View class='grow shrink min-w-0'>
          <AccountIdentitySubject identity={page.identity} />
        </View>
        <View class='shrink-0'>
          <AccountIdentityAction
            identity={page.identity}
            busy={page.blocked()}
            onLogin={page.openLogin}
            onLogout={page.logout}
            loginRef={(ref) => {
              loginEntry = ref;
            }}
            logoutRef={(ref) => {
              logoutEntry = ref;
            }}
          />
        </View>
      </View>
      <View class='flex-row flex-wrap items-start' style={{ gap: space('md') }}>
        <View class='grow basis-64 min-w-0'>
          <AccountLibrary library={page.library} />
        </View>
        <View class='grow basis-64 min-w-0'>
          <AccountContent {...page.content} />
        </View>
      </View>
      <If when={page.failure() && !page.dialogOpen()}>
        <Notice
          error
          message={page.failure()}
          retry={() => {
            void page.refresh();
          }}
        />
      </If>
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
