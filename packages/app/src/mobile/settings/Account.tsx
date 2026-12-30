import { cleanup, effect, Image, signal, untracked, View } from 'nsh';
import { t } from 'nsh/i18n';
import { Icon } from 'nsh-icon';
import { Download, RefreshCw, UserRound } from 'nsh-icon-lucide';
import {
  ConfirmDialog,
  MOBILE_PILL,
  MOBILE_RADIUS,
  MobileButton,
  MobileCardGroup,
  mobileCardStyle,
  mobileColor,
  MobileText,
  Notice,
} from '../../../../ui/src/mobile';
import { createAccountPageState } from '../../pages/account/page-state';
import { MobilePageHeader } from '../PageHeader';
import { PageScroll } from '../PageScroll';
import { SETTINGS_GROUP_GAP } from './common';
import type { Store } from '../../store';
import type { Updates } from '../../updates';

/** Mobile account page: identity, sync and local-library import only. */
export function MobileAccountPage(props: {
  store: Store;
  updates?: Updates;
  openLogin?: boolean;
  active?: () => boolean;
}) {
  const active = () => props.active?.() ?? true;
  const page = createAccountPageState({ store: props.store, active });
  const openLogin = () => {
    if (active()) props.store.accountLoginPage();
  };
  let initialLogin = props.openLogin === true;
  effect(() => {
    const ready = active() && !page.identity.unready() && !page.identity.signedIn();
    if (ready && initialLogin) {
      initialLogin = false;
      untracked(openLogin);
    }
  });
  const identity = page.identity;
  const library = page.library;
  const confirmation = signal<string | undefined>(undefined);
  let disposed = false;
  cleanup(() => {
    disposed = true;
  });
  effect(() => {
    const owner = library.ownerKey();
    const ready = active() && identity.signedIn();
    untracked(() => {
      if (!ready || (confirmation() && confirmation() !== owner)) confirmation.set(undefined);
    });
  });
  const openImport = () => {
    if (!active() || library.importDisabled()) return;
    library.clearFailure();
    confirmation.set(library.ownerKey());
  };
  const closeImport = () => confirmation.set(undefined);
  const confirmImport = () => {
    const owner = confirmation();
    if (!owner) return;
    void library.importHistory(owner).then((accepted) => {
      if (accepted && !disposed && confirmation() === owner) confirmation.set(undefined);
    });
  };
  const failureShown = () => !!library.failure() && !confirmation();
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
    Boolean(library.resultMessage() || library.reconciled() || failureShown());
  const rowBorder = () => ({
    borderTopWidth: 1,
    borderColor: mobileColor('border'),
  });
  const actionRow = (
    icon: string,
    title: string,
    subtitle: string,
    button: import('nsh').JSX.Element,
    subtitleTestID?: string,
  ) => (
    <View
      class='flex-row items-center'
      style={[rowBorder(), { paddingHorizontal: 14, paddingVertical: 12, gap: 12 }]}
    >
      <View
        class='shrink-0 items-center justify-center'
        style={{
          width: 36,
          height: 36,
          borderRadius: MOBILE_RADIUS.iconTile,
          backgroundColor: mobileColor('accent'),
        }}
      >
        <Icon icon={icon} size={18} class='text-accent-foreground' />
      </View>
      <View class='flex-1 min-w-0' style={{ gap: 2 }}>
        <MobileText role='body' weight='semibold'>{title}</MobileText>
        <MobileText role='caption' tone='muted' testID={subtitleTestID}>{subtitle}</MobileText>
      </View>
      {button}
    </View>
  );
  const accountBody = () => (
    <PageScroll testID='settings-content' gap={SETTINGS_GROUP_GAP}>
      <MobilePageHeader
        store={props.store}
        title={t('mobile.account.title')}
        testID='account-settings'
        backTestID='settings-back'
      />
      <View
        testID='account-summary'
        style={[
          mobileCardStyle({ radius: MOBILE_RADIUS.cardLarge }),
          { padding: 18 },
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
          <View class='flex-1 min-w-0' style={{ gap: 2 }}>
            <MobileText role='section' weight='bold' lines={1}>{displayName()}</MobileText>
            <If when={!!hint()}>
              <MobileText role='caption' tone='muted'>{hint()}</MobileText>
            </If>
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
                onPress={openLogin}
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
      </View>

      <If when={library.signedIn()}>
        <View testID='account-content' style={{ gap: 8 }}>
          <MobileCardGroup>
            <View testID='account-sync-row'>
              {actionRow(
                RefreshCw,
                t('account.syncLabel'),
                library.syncLabel(),
                <MobileButton
                  variant='soft'
                  size='sm'
                  label={library.syncActionLabel()}
                  testID='account-sync'
                  loading={library.syncPending()}
                  disabled={library.syncDisabled()}
                  onPress={library.sync}
                />,
                'account-sync-state',
              )}
            </View>
            <If when={library.available() > 0}>
              <View testID='account-import-row'>
                {actionRow(
                  Download,
                  t('library.import.rowLabel'),
                  t('library.import.rowValue', { count: library.available() }),
                  <MobileButton
                    variant='soft'
                    size='sm'
                    label={t('library.import.confirmAction')}
                    testID='account-import-open'
                    disabled={library.importDisabled()}
                    loading={library.importing()}
                    onPress={openImport}
                  />,
                )}
              </View>
            </If>
            <If when={feedbackShown()}>
              <View
                style={[rowBorder(), { paddingHorizontal: 14, paddingVertical: 12, gap: 8 }]}
              >
                <If when={library.resultMessage()}>
                  <Notice message={library.resultMessage()} />
                </If>
                <If when={library.reconciled()}>
                  <Notice message={t('library.import.unconfirmed')} />
                </If>
                <If when={failureShown()}>
                  <Notice error message={library.failure()} retry={library.retryFailure} />
                </If>
              </View>
            </If>
          </MobileCardGroup>
        </View>
      </If>

      <If when={page.failure()}>
        <Notice
          error
          message={page.failure()}
          retry={() => {
            void page.refresh();
          }}
        />
      </If>
      <ConfirmDialog
        open={!!confirmation()}
        title={t('library.import.confirmTitle')}
        description={library.importDescription()}
        confirmLabel={t('library.import.confirmAction')}
        cancelLabel={library.importing() ? t('library.action.close') : t('library.action.cancel')}
        pending={library.importing()}
        error={library.failure()}
        testID='account-import'
        onOpenChange={({ open }) => {
          if (!open) closeImport();
        }}
        onConfirm={confirmImport}
      />
    </PageScroll>
  );
  return accountBody();
}

export { MobileAccountPage as SettingsAccount };
