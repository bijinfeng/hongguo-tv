import { View } from 'nsh';
import { t } from 'nsh/i18n';
import { Bell, Clock, Heart, Info, Settings, TrendingUp, UserRound } from 'nsh-icon-lucide';

import {
  MobileAccountCard,
  MobileCardGroup,
  MobileMenuRow,
  MobileStatTile,
  MobileText,
  Notice,
} from '../../../ui/src/mobile';
import { createAccountIdentity } from '../pages/account/identity';
import { openPersonalDestination } from '../pages/account/content';
import { PageScroll } from './PageScroll';
import { isLandscapePhone } from './layout';
import { errorMessage } from '../error-messages';
import { resolveText } from '../i18n';
import type { Store } from '../store';

export function Mine(props: { store: Store }) {
  const identity = createAccountIdentity(props.store.account);
  const name = () =>
    identity.unready()
      ? t('account.identity.loading')
      : identity.signedIn()
      ? identity.name() || t('account.identity.signedIn')
      : t('mobile.mine.signedOut');
  const avatar = () =>
    identity.signedIn()
      ? (identity.name()?.slice(0, 1) ?? t('mobile.mine.avatarFallback'))
      : t('mobile.mine.avatarFallback');
  const accountCard = () => (
    <MobileAccountCard
      testID='mine-account'
      avatar={avatar()}
      icon={identity.signedIn() ? undefined : UserRound}
      title={name()}
      subtitle={identity.signedIn()
        ? t('mobile.mine.signedInSub')
        : t('mobile.mine.signedOutSub')}
      disabled={identity.unready()}
      accessibilityLabel={t(
        identity.signedIn() ? 'account.identity.signedIn' : 'account.signInButton',
      )}
      onPress={() => {
        if (identity.signedIn()) props.store.accountPage(() => {});
        else props.store.accountPage(() => {}, { openLogin: true });
      }}
    />
  );
  const accountError = () => (
    <If when={props.store.account.error()}>
      <Notice
        error
        message={resolveText(
          errorMessage(props.store.account.error(), 'errors.operation.accountLoad'),
        )}
        retry={props.store.account.refetch}
      />
    </If>
  );
  const stats = () => (
    <View class='flex-row' style={{ gap: 10 }}>
      <MobileStatTile
        icon={Heart}
        label={t('favorites.title')}
        value={props.store.library() ? String(props.store.favorites().length) : '—'}
        unit={t('mobile.mine.unit')}
        testID='mine-favorites'
        onPress={() => props.store.openLibrary('favorites')}
      />
      <MobileStatTile
        icon={Clock}
        label={t('history.title')}
        value={props.store.library() ? String(props.store.entries().length) : '—'}
        unit={t('mobile.mine.unit')}
        testID='mine-history'
        onPress={() => props.store.openLibrary('history')}
      />
    </View>
  );
  const menuRows = (compact: boolean) => (
    <>
      <If when={identity.signedIn()}>
        <MobileMenuRow
          compact={compact}
          icon={Bell}
          title={t('notifications.title')}
          testID='mine-notifications'
          onPress={() => {
            props.store.noteFocusIntent();
            openPersonalDestination(props.store, 'notifications', () => {});
            props.store.restoreFocus();
          }}
        />
      </If>
      <MobileMenuRow
        compact={compact}
        icon={TrendingUp}
        title={t('mobile.mine.watchStats')}
        divided={identity.signedIn()}
        testID='mine-stats'
        onPress={() => props.store.openStats()}
      />
      <MobileMenuRow
        compact={compact}
        icon={Settings}
        title={t('settings.title')}
        divided
        testID='mine-settings'
        onPress={() => props.store.settingsPage()}
      />
      <MobileMenuRow
        compact={compact}
        icon={Info}
        title={t('mobile.settings.aboutLinks')}
        divided
        testID='mine-about'
        onPress={() => props.store.settingsPage(() => {}, 'about')}
      />
    </>
  );
  const landscapeLayout = () => (
    <>
      <MobileText role='page'>{t('mobile.tabs.mine')}</MobileText>
      <View class='flex-row' style={{ gap: 14, alignItems: 'flex-start' }}>
        <View class='min-w-0' style={{ flex: 1, gap: 10 }}>
          {accountCard()}
          {stats()}
          {accountError()}
        </View>
        <View class='min-w-0' style={{ flex: 1.08 }}>
          <MobileCardGroup
            style={{
              borderWidth: 0,
              borderRadius: 0,
              backgroundColor: 'transparent',
              boxShadow: [],
            }}
          >
            {menuRows(true)}
          </MobileCardGroup>
        </View>
      </View>
    </>
  );
  const portraitLayout = () => (
    <>
      <MobileText role='page'>{t('mobile.tabs.mine')}</MobileText>
      {accountCard()}
      {accountError()}
      {stats()}
      <MobileCardGroup
        style={{
          borderWidth: 0,
          borderRadius: 0,
          backgroundColor: 'transparent',
          boxShadow: [],
        }}
      >
        {menuRows(false)}
      </MobileCardGroup>
    </>
  );
  return (
    <PageScroll testID='mine-scroll' rail gap={isLandscapePhone() ? 12 : 16}>
      <If when={isLandscapePhone()} else={portraitLayout()}>
        {() => landscapeLayout()}
      </If>
    </PageScroll>
  );
}
