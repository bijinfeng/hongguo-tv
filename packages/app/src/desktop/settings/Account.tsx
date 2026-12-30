import { View, type ViewRef } from 'nsh';
import { t } from 'nsh/i18n';
import {
  Bell,
  BellRing,
  Bookmark,
  CalendarDays,
  Download,
  History,
  RefreshCw,
} from 'nsh-icon-lucide';
import { Button } from 'nsh-ui';
import {
  Notice,
  SettingsDivider,
  SettingsLinkRow,
  SettingsRow,
  SettingsSection,
  SettingsSectionStack,
  space,
  UiText,
} from '../../../../ui/src/desktop';
import type { AccountLibraryState } from '../account/parts';
import { AccountIdentitySubject } from '../../pages/account/identity';
import { type AccountContentActions, accountContentLabels } from '../../pages/account/content';
import type { SettingsAccountProps } from '../../pages/settings/account';
import {
  AccountIdentityAction,
  AccountImportDialog,
  AccountImportFeedback,
  AccountLibraryFailure,
} from '../account/parts';
import { createAccountPresentation, LoginDialog } from '../account/LoginDialog';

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
        <SettingsRow
          label={t('account.syncLabel')}
          leadingIcon={RefreshCw}
          testID='account-sync-row'
        >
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
            leadingIcon={Download}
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

/** Desktop settings owns its auth dialog and refs, even while its route is retained. */
export function SettingsAccount(props: SettingsAccountProps) {
  const page = createAccountPresentation({
    store: props.store,
    openLogin: props.openLogin,
    active: () => props.active?.() ?? true,
    openUpdates: props.updates ? (restore) => props.store.openUpdatesEntry(restore) : undefined,
    openNotifications: () => {
      props.store.navigate('notifications');
      props.store.restoreFocus();
    },
  });
  const identityHint = () =>
    page.identity.unready() || page.identity.signedIn()
      ? undefined
      : t('account.identity.signedOutHint');
  return (
    <>
      <SettingsSectionStack testID='account-scroll'>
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
                loginRef={page.loginRef}
                logoutRef={page.logoutRef}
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
      </SettingsSectionStack>
      <AccountImportDialog library={page.library} />
      <LoginDialog
        open={page.dialogOpen()}
        onCancel={page.cancelLogin}
        onDismiss={page.dismissLogin}
        view={page.view()}
        flow={page.flow}
        qrAllowed={page.qrAllowed()}
        phoneAllowed={page.phoneAllowed()}
        blocked={page.blocked()}
        failure={page.failure()}
        onRetry={() => {
          void page.refresh();
        }}
        returnFocus={page.returnLoginFocus}
      />
    </>
  );
}
