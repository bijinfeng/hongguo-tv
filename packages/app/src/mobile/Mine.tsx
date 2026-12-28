import { appInfo, View } from 'nsh';
import { t } from 'nsh/i18n';
import {
  Bell,
  Calendar,
  Clock,
  Download,
  Heart,
  Settings,
  Shield,
  TrendingUp,
  UserRound,
} from 'nsh-icon-lucide';
import { Notice } from '../../../ui/src/index';
import {
  MobileAccountCard,
  MobileCardGroup,
  MobileMenuRow,
  MobileStatTile,
  MobileText,
} from '../../../ui/src/mobile';
import { createAccountIdentity } from '../pages/account/identity';
import { openPersonalDestination } from '../pages/account/content';
import { PageScroll } from './PageScroll';
import { isLandscapePhone } from './layout';
import { errorMessage } from '../error-messages';
import { resolveText } from '../i18n';
import { updateStatusCopy } from '../updates-flow';
import type { Store } from '../store';
import type { Updates } from '../updates';

export function Mine(props: { store: Store; updates?: Updates }) {
  const identity = createAccountIdentity(props.store.account);
  const name = () =>
    identity.unready()
      ? t('account.identity.loading')
      : identity.signedIn()
      ? identity.name() || t('account.identity.signedIn')
      : t('mobile.mine.signedOut');
  const updateLabel = () => (props.updates ? updateStatusCopy(props.updates) : undefined);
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
      onPress={() => props.store.accountPage(() => {})}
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
        label={t('mobile.mine.favorites')}
        value={String(props.store.favorites().length)}
        unit={t('mobile.mine.unit')}
        testID='mine-favorites'
        onPress={() => props.store.openLibrary('favorites')}
      />
      <MobileStatTile
        icon={Clock}
        label={t('mobile.mine.watched')}
        value={String(props.store.entries().length)}
        unit={t('mobile.mine.unit')}
        testID='mine-history'
        onPress={() => props.store.openLibrary('history')}
      />
    </View>
  );
  const personalRows = (compact: boolean) => (
    <>
      <MobileMenuRow
        compact={compact}
        icon={Calendar}
        title={t('mobile.mine.reservations')}
        testID='mine-reservations'
        onPress={() => openPersonalDestination(props.store, 'reservations', () => {})}
      />
      <MobileMenuRow
        compact={compact}
        icon={Bell}
        title={t('notifications.title')}
        divided
        testID='mine-notifications'
        onPress={() => openPersonalDestination(props.store, 'notifications', () => {})}
      />
      <MobileMenuRow
        compact={compact}
        icon={Shield}
        title={t('mobile.mine.accountPrivacy')}
        divided
        testID='mine-account-privacy'
        onPress={() => props.store.accountPage(() => {})}
      />
      <MobileMenuRow
        compact={compact}
        icon={TrendingUp}
        title={t('mobile.mine.watchStats')}
        divided
        testID='mine-stats'
        onPress={() => props.store.openStats()}
      />
    </>
  );
  const settingsRows = (compact: boolean) => (
    <>
      <MobileMenuRow
        compact={compact}
        icon={Settings}
        title={t('settings.title')}
        testID='mine-settings'
        onPress={() => props.store.settingsPage()}
      />
      <If when={!!props.updates}>
        <MobileMenuRow
          compact={compact}
          icon={Download}
          title={t('mobile.mine.checkUpdate')}
          subtitle={t('mobile.mine.checkUpdateSub', {
            version: props.updates?.version() || appInfo().version || '',
          })}
          value={updateLabel()}
          divided
          testID='mine-check-update'
          onPress={() => {
            if (props.updates) void props.updates.check().catch(() => {});
          }}
        />
      </If>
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
          <MobileCardGroup>
            {personalRows(true)}
            {settingsRows(true)}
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
      <MobileCardGroup>{personalRows(false)}</MobileCardGroup>
      <MobileCardGroup>{settingsRows(false)}</MobileCardGroup>
    </>
  );
  return (
    <PageScroll
      testID='mine-scroll'
      rail
      gap={isLandscapePhone() ? 12 : 16}
    >
      <If when={isLandscapePhone()} else={portraitLayout()}>
        {() => landscapeLayout()}
      </If>
    </PageScroll>
  );
}
