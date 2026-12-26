import { View } from 'nsh';
import { t } from 'nsh/i18n';
import { appInfo } from 'nsh';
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
import { errorMessage } from '../error-messages';
import { resolveText } from '../i18n';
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
  const updateLabel = () => {
    const updates = props.updates;
    if (!updates) return undefined;
    switch (updates.phase()) {
      case 'initializing':
        return t('updates.phase.initializing');
      case 'checking':
        return t('updates.phase.checking');
      case 'available':
      case 'manual':
        return t('updates.status.availableVersion', { version: updates.update()?.version ?? '' });
      case 'latest':
        return t('mobile.mine.updateLatest');
      default:
        return undefined;
    }
  };
  const avatar = () =>
    identity.signedIn()
      ? (identity.name()?.slice(0, 1) ?? t('mobile.mine.avatarFallback'))
      : t('mobile.mine.avatarFallback');
  return (
    <PageScroll testID='mine-scroll' gap={16}>
      <MobileText role='page'>{t('mobile.tabs.mine')}</MobileText>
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
      <If when={props.store.account.error()}>
        <Notice
          error
          message={resolveText(
            errorMessage(props.store.account.error(), 'errors.operation.accountLoad'),
          )}
          retry={props.store.account.refetch}
        />
      </If>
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
      <MobileCardGroup>
        <MobileMenuRow
          icon={Calendar}
          title={t('mobile.mine.reservations')}
          subtitle={t('mobile.mine.reservationsSub')}
          testID='mine-reservations'
          onPress={() => openPersonalDestination(props.store, 'reservations', () => {})}
        />
        <MobileMenuRow
          icon={Bell}
          title={t('notifications.title')}
          subtitle={t('mobile.mine.notificationsSub')}
          divided
          testID='mine-notifications'
          onPress={() => openPersonalDestination(props.store, 'notifications', () => {})}
        />
        <MobileMenuRow
          icon={Shield}
          title={t('mobile.mine.accountPrivacy')}
          subtitle={t('mobile.mine.accountPrivacySub')}
          divided
          testID='mine-account-privacy'
          onPress={() => props.store.accountPage(() => {})}
        />
        <MobileMenuRow
          icon={TrendingUp}
          title={t('mobile.mine.watchStats')}
          subtitle={t('mobile.mine.watchStatsSub')}
          divided
          testID='mine-stats'
          onPress={() => props.store.openStats()}
        />
      </MobileCardGroup>
      <MobileCardGroup>
        <MobileMenuRow
          icon={Settings}
          title={t('settings.title')}
          subtitle={t('mobile.mine.settingsSub')}
          testID='mine-settings'
          onPress={() => props.store.settingsPage()}
        />
        <MobileMenuRow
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
      </MobileCardGroup>
      <MobileText role='caption' tone='muted'>{t('mobile.mine.footnote')}</MobileText>
    </PageScroll>
  );
}
