import { Image, View } from 'nsh';
import { t } from 'nsh/i18n';
import { Icon } from 'nsh-icon';
import {
  Bell,
  BellRing,
  Bookmark,
  CalendarDays,
  Download,
  History,
  RefreshCw,
  UserRound,
} from 'nsh-icon-lucide';
import { Notice } from '../../../../ui/src/index';
import {
  MOBILE_PILL,
  MOBILE_RADIUS,
  MobileButton,
  MobileCardGroup,
  mobileCardStyle,
  mobileColor,
  MobileMenuRow,
  MobileText,
} from '../../../../ui/src/mobile';
import {
  AccountImportDialog,
  AccountImportFeedback,
  AccountLibraryFailure,
} from '../../pages/account/card';
import { createAccountPageState } from '../../pages/account/page-state';
import { accountContentLabels } from '../../pages/account/content';
import { LoginDialog } from '../LoginDialog';
import { MobilePageHeader } from '../PageHeader';
import { PageScroll } from '../PageScroll';
import { GroupLabel } from './common';
import type { Store } from '../../store';
import type { Updates } from '../../updates';

/** The mobile account page: the same account/library actions on native touch surfaces. */
export function MobileAccountPage(props: {
  store: Store;
  updates?: Updates;
  openLogin?: boolean;
}) {
  const page = createAccountPageState({
    store: props.store,
    openLogin: props.openLogin,
    openUpdates: props.updates ? (restore) => props.store.openUpdatesEntry(restore) : undefined,
    openNotifications: () => {
      props.store.navigate('notifications');
      props.store.restoreFocus();
    },
    active: () => {
      const route = props.store.nav.routes().at(-1)?.name;
      return route === 'settings' || route === 'account';
    },
  });
  const identity = page.identity;
  const library = page.library;
  const displayName = () => {
    if (identity.unready()) return t('account.identity.loading');
    return identity.signedIn()
      ? identity.name() || t('account.identity.signedIn')
      : t('account.identity.signedOut');
  };
  const hint = () =>
    identity.unready()
      ? undefined
      : identity.signedIn()
      ? t('account.identity.signedIn')
      : t('account.identity.signedOutHint');
  const initial = () => identity.name()?.trim().slice(0, 1) || t('mobile.mine.avatarFallback');
  const feedbackShown = () =>
    Boolean(library.resultMessage() || library.reconciled() || library.failureShown());
  const rowBorder = () => ({
    borderTopWidth: 1,
    borderColor: mobileColor('border'),
  });
  return (
    <PageScroll testID='settings-content' gap={20}>
      <MobilePageHeader
        store={props.store}
        title={t('mobile.mine.accountPrivacy')}
        testID='account-settings'
        backTestID='settings-back'
      />
      <View
        testID='account-summary'
        style={[
          mobileCardStyle({ radius: MOBILE_RADIUS.cardLarge }),
          { padding: 18, gap: 12 },
        ]}
      >
        <View class='flex-row items-center' style={{ gap: 14 }}>
          <View
            class='shrink-0 items-center justify-center overflow-hidden'
            style={{
              width: 52,
              height: 52,
              borderRadius: MOBILE_PILL,
              backgroundColor: mobileColor('accent'),
            }}
          >
            <If
              when={identity.signedIn() && !!identity.avatar()}
              else={
                <If
                  when={identity.signedIn() || identity.unready()}
                  else={<Icon icon={UserRound} size={22} class='text-accent-foreground' />}
                >
                  <MobileText role='section' tone='accent' weight='bold'>
                    {identity.unready() ? '…' : initial()}
                  </MobileText>
                </If>
              }
            >
              <Image
                src={identity.avatar() ?? ''}
                accessibilityElementsHidden
                style={{ width: 52, height: 52, objectFit: 'cover' }}
              />
            </If>
          </View>
          <View class='flex-1 min-w-0'>
            <MobileText role='section' weight='bold' lines={1}>{displayName()}</MobileText>
          </View>
          <If
            when={identity.signedIn()}
            else={
              <MobileButton
                variant='accent'
                size='sm'
                label={t('account.signInButton')}
                testID='account-login-open'
                disabled={page.blocked() || identity.unready()}
                loading={page.blocked()}
                onPress={page.openLogin}
              />
            }
          >
            <MobileButton
              variant='outline'
              size='sm'
              label={t('account.signOutButton')}
              testID='account-logout'
              disabled={page.blocked() || identity.unready()}
              loading={page.blocked()}
              onPress={page.logout}
            />
          </If>
        </View>
        <If when={!!hint()}>
          <MobileText role='caption' tone='muted'>{hint()}</MobileText>
        </If>
      </View>

      <View testID='account-library' style={{ gap: 8 }}>
        <GroupLabel>{library.title()}</GroupLabel>
        <MobileCardGroup>
          <MobileMenuRow
            icon={History}
            title={t('history.title')}
            testID='account-history'
            onPress={() => library.openLibrary('history')}
          />
          <MobileMenuRow
            icon={Bookmark}
            title={t('favorites.title')}
            divided
            testID='account-favorites'
            onPress={() => library.openLibrary('favorites')}
          />
          <If when={library.signedIn()}>
            <View
              testID='account-sync-row'
              style={[rowBorder(), { paddingHorizontal: 14, paddingVertical: 12, gap: 8 }]}
            >
              <View class='flex-row items-center' style={{ gap: 12 }}>
                <View class='flex-1 min-w-0' style={{ gap: 2 }}>
                  <MobileText role='body' weight='semibold'>
                    {t('account.syncLabel')}
                  </MobileText>
                  <MobileText role='caption' tone='muted' testID='account-sync-state'>
                    {library.syncLabel()}
                  </MobileText>
                </View>
                <MobileButton
                  variant='soft'
                  size='sm'
                  icon={RefreshCw}
                  label={library.syncActionLabel()}
                  testID='account-sync'
                  loading={library.syncPending()}
                  disabled={library.syncDisabled()}
                  onPress={library.sync}
                />
              </View>
            </View>
            <If when={library.available() > 0}>
              <View
                testID='account-import-row'
                style={[rowBorder(), { paddingHorizontal: 14, paddingVertical: 12, gap: 8 }]}
              >
                <View class='flex-row items-center' style={{ gap: 12 }}>
                  <View class='flex-1 min-w-0' style={{ gap: 2 }}>
                    <MobileText role='body' weight='semibold'>
                      {t('library.import.rowLabel')}
                    </MobileText>
                    <MobileText role='caption' tone='muted'>
                      {t('library.import.rowValue', { count: library.available() })}
                    </MobileText>
                  </View>
                  <MobileButton
                    variant='soft'
                    size='sm'
                    label={t('library.import.confirmAction')}
                    testID='account-import-open'
                    disabled={library.importDisabled()}
                    loading={library.importing()}
                    onPress={() => library.openImport(() => {})}
                  />
                </View>
              </View>
            </If>
            <If when={feedbackShown()}>
              <View
                style={[rowBorder(), { paddingHorizontal: 14, paddingVertical: 12, gap: 8 }]}
              >
                <AccountImportFeedback library={library} />
                <AccountLibraryFailure library={library} />
              </View>
            </If>
          </If>
        </MobileCardGroup>
      </View>

      <View testID='account-content' style={{ gap: 8 }}>
        <GroupLabel>{t('account.content.title')}</GroupLabel>
        <MobileCardGroup>
          <MobileMenuRow
            icon={Bell}
            title={t(accountContentLabels.following)}
            testID='account-following'
            onPress={page.content.onFollowing}
          />
          <MobileMenuRow
            icon={CalendarDays}
            title={t(accountContentLabels.reservations)}
            divided
            testID='account-reservations'
            onPress={page.content.onReservations}
          />
          <If when={!!page.content.onNotifications}>
            <MobileMenuRow
              icon={BellRing}
              title={t(accountContentLabels.notifications)}
              divided
              testID='account-notifications'
              onPress={() => page.content.onNotifications?.()}
            />
          </If>
          <If when={!!page.content.onUpdates}>
            <MobileMenuRow
              icon={Download}
              title={t(accountContentLabels.updates)}
              divided
              testID='account-updates'
              onPress={() => page.content.onUpdates?.(() => {})}
            />
          </If>
        </MobileCardGroup>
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
      <AccountImportDialog library={library} />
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
        returnFocus={() => page.restoreLoginSource(() => {})}
      />
    </PageScroll>
  );
}
