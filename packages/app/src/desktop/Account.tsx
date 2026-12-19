import { t } from 'nsh/i18n';
import { Bell, BellRing, Bookmark, CalendarDays, Download, History } from 'nsh-icon-lucide';
import { Scroll, View, type ViewRef } from 'nsh';
import { Button } from 'nsh-longbridge';
import { ActionRow, BackButton, Notice, space, UiText } from '../../../ui/src/index';
import type { AccountLibraryState } from '../AccountLibrary';
import {
  AccountCard,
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
import { desktopContentFrame } from '../shell/ContentColumn';

import type { Store } from '../store';

/** Desktop identity band: the account beside the one action that changes it. */
function AccountIdentity(props: AccountIdentityActionProps) {
  return (
    <View
      testID='account-summary'
      class='flex-row flex-wrap items-center justify-between rounded-xl bg-surface-subtle'
      style={{ gap: space('md'), padding: space('lg') }}
    >
      <View class='grow shrink min-w-0'>
        <AccountIdentitySubject identity={props.identity} />
      </View>
      <View class='shrink-0'>
        <AccountIdentityAction
          identity={props.identity}
          busy={props.busy}
          onLogin={props.onLogin}
          onLogout={props.onLogout}
          loginRef={props.loginRef}
          logoutRef={props.logoutRef}
        />
      </View>
    </View>
  );
}

/** The account-backed destinations, each a full row in its own section. */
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

/** Desktop library: a titled card of destination rows, with sync and import under them. */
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

/** Desktop account page: one page scroll and the two-column library/content row. */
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
        <View style={desktopContentFrame({ gap: space('lg') })}>
          <View style={{ gap: space('xs') }}>
            <BackButton
              testID='account-back'
              label={props.store.backLabel()}
              target='desktop'
              onPress={props.store.back}
            />
            <UiText role='page'>{t('account.title')}</UiText>
          </View>
          <AccountIdentity
            identity={page.identity}
            busy={page.blocked()}
            loginRef={(ref) => {
              loginEntry = ref;
            }}
            logoutRef={(ref) => {
              logoutEntry = ref;
            }}
            onLogin={page.openLogin}
            onLogout={page.logout}
          />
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
