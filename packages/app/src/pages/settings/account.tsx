import { type JSX, lifecycle, View, type ViewRef } from 'nsh';
import { t } from 'nsh/i18n';
import { Bell, BellRing, Bookmark, CalendarDays, Download, History } from 'nsh-icon-lucide';
import { Button } from 'nsh-longbridge';
import {
  Notice,
  SettingsDivider,
  SettingsLinkRow,
  SettingsRow,
  SettingsSection,
  space,
  tvSpace,
  UiTarget,
  UiText,
} from '../../../../ui/src/index';
import type { AccountLibraryState } from '../../AccountLibrary';
import { AccountImportDialog, AccountImportFeedback, AccountLibraryFailure } from '../account/card';
import { AccountIdentityAction, AccountIdentitySubject } from '../account/identity';
import { createAccountPageState } from '../account/page-state';
import { type AccountContentActions, accountContentLabels } from '../account/content';
import type { LoginDialogProps } from '../account/login-contract';

import type { Store } from '../../store';
import type { Updates } from '../../updates';

function AccountContent(props: AccountContentActions) {
  let updatesRow: ViewRef | undefined;
  return (
    <SettingsSection title={t('account.content.title')} testID='account-content'>
      <SettingsLinkRow
        label={t(accountContentLabels.following)}
        leadingIcon={Bell}
        testID='account-following'
        onPress={props.onFollowing}
      />
      <SettingsDivider />
      <SettingsLinkRow
        label={t(accountContentLabels.reservations)}
        leadingIcon={CalendarDays}
        testID='account-reservations'
        onPress={props.onReservations}
      />
      <If when={props.onNotifications}>
        <SettingsDivider />
        <SettingsLinkRow
          label={t(accountContentLabels.notifications)}
          leadingIcon={BellRing}
          testID='account-notifications'
          onPress={props.onNotifications!}
        />
      </If>
      <If when={props.onUpdates}>
        <SettingsDivider />
        <SettingsLinkRow
          label={t(accountContentLabels.updates)}
          leadingIcon={Download}
          testID='account-updates'
          buttonRef={(ref) => {
            updatesRow = ref;
          }}
          onPress={() => props.onUpdates?.(() => updatesRow?.focus())}
        />
      </If>
    </SettingsSection>
  );
}

function AccountLibrary(props: { library: AccountLibraryState }) {
  const library = props.library;
  let importEntry: ViewRef | undefined;
  let historyEntry: ViewRef | undefined;
  const openImport = () =>
    library.openImport((source) => (source === 'import' ? importEntry : historyEntry)?.focus());
  const feedbackShown = () =>
    Boolean(library.resultMessage() || library.reconciled() || library.failureShown());
  return (
    <SettingsSection title={library.title()} testID='account-library'>
      <SettingsLinkRow
        label={t('history.title')}
        leadingIcon={History}
        testID='account-history'
        buttonRef={(ref) => {
          historyEntry = ref;
        }}
        onPress={() => library.openLibrary('history')}
      />
      <SettingsDivider />
      <SettingsLinkRow
        label={t('favorites.title')}
        leadingIcon={Bookmark}
        testID='account-favorites'
        onPress={() => library.openLibrary('favorites')}
      />
      <If when={library.signedIn()}>
        <SettingsDivider />
        <SettingsRow label={t('account.syncLabel')} testID='account-sync-row'>
          <UiText role='meta' tone='muted' testID='account-sync-state'>
            {library.syncLabel()}
          </UiText>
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
        </SettingsRow>
        <If when={library.available() > 0}>
          <SettingsDivider />
          <SettingsRow
            label={t('library.import.rowLabel')}
            value={t('library.import.rowValue', { count: library.available() })}
            testID='account-import-row'
          >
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
              {t('library.import.confirmAction')}
            </Button>
          </SettingsRow>
        </If>
        <If when={feedbackShown()}>
          <View
            style={{
              gap: space('sm'),
              paddingHorizontal: space('md'),
              paddingTop: space('xs'),
              paddingBottom: space('sm'),
            }}
          >
            <AccountImportFeedback library={library} />
            <AccountLibraryFailure library={library} />
          </View>
        </If>
      </If>
    </SettingsSection>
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
  const identityHint = () =>
    page.identity.unready() || page.identity.signedIn()
      ? undefined
      : t('account.identity.signedOutHint');
  const sectionGap = () => (UiTarget()() === 'tv' ? tvSpace('section') : space('lg'));
  return (
    <>
      <View testID='account-scroll' style={{ gap: sectionGap() }}>
        <SettingsSection title={t('settings.account.title')} testID='account-summary'>
          <View
            class='flex-row flex-wrap items-center justify-between'
            style={{ gap: space('md'), padding: space('md') }}
          >
            <View class='grow shrink min-w-0'>
              <AccountIdentitySubject identity={page.identity} hint={identityHint()} />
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
        </SettingsSection>
        <AccountLibrary library={page.library} />
        <AccountContent {...page.content} />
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
      <AccountImportDialog library={page.library} />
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
    </>
  );
}
