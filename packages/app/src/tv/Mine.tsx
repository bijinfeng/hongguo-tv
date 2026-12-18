import { t } from 'nsh/i18n';
import { Avatar, Button } from 'nsh-longbridge';
import { ActionRow, CardControls, Notice, space, tvFocusClass, UiText } from '@hongguo/ui';
import {
  Bell,
  BellRing,
  CalendarDays,
  ChevronRight,
  Heart,
  History,
  UserRound,
} from 'nsh-icon-lucide';
import { Icon } from 'nsh-icon';
import { platform, Scroll, signal, View, type ViewRef } from 'nsh';
import { errorMessage } from '../error-messages';
import { resolveText } from '../i18n';
import { createAccountIdentity } from '../pages/account/identity';
import { accountContentLabels, openPersonalDestination } from '../pages/account/content';
import { ContinueSection } from './Home';
import { TV_TOP } from './PageFrame';

import type { Store } from '../store';

const destinations = [
  { id: 'history', labelKey: 'history.title', icon: History },
  { id: 'favorites', labelKey: 'favorites.title', icon: Heart },
  { id: 'following', labelKey: accountContentLabels.following, icon: Bell },
  { id: 'reservations', labelKey: accountContentLabels.reservations, icon: CalendarDays },
  { id: 'notifications', labelKey: accountContentLabels.notifications, icon: BellRing },
] as const;

export function Mine(props: { store: Store }) {
  const width = signal(0);
  const stacked = () => width() > 0 && width() < 620;
  const account = props.store.account;
  const identity = createAccountIdentity(account);
  const accountLabel = () => {
    if (identity.signedIn()) return identity.name() || t('account.syncLabel');
    return identity.loading() ? t('account.loading') : t('account.signInButton');
  };
  const accountError = () =>
    resolveText(errorMessage(account.error(), 'errors.operation.accountLoad'));
  let accountEntry: ViewRef | undefined;
  return (
    <Scroll
      testID="mine-scroll"
      class="flex-1 min-h-0"
      onLayout={({ bounds }) => width.set(bounds.size.width)}
      contentStyle={{
        paddingTop: TV_TOP,
        paddingBottom: space('sm'),
        paddingHorizontal: platform.os === 'web' ? space('xs') : undefined,
      }}
    >
      <View class={stacked() ? undefined : 'flex-row items-start'} style={{ gap: space('lg') }}>
        <View style={{ width: stacked() ? '100%' : 212, gap: space('sm') }}>
          <Button
            testID="mine-account"
            size="lg"
            variant="ghost"
            class={`w-full justify-start ${tvFocusClass('row')}`}
            disabled={identity.unready()}
            ref={(ref) => {
              accountEntry = ref;
            }}
            onPress={() => props.store.accountPage(() => accountEntry?.focus())}
            accessibilityLabel={accountLabel()}
          >
            <View class="w-full flex-row items-center" style={{ gap: space('sm') }}>
              <Avatar
                size="lg"
                name={identity.name()}
                src={identity.avatar()}
                accessibilityLabel=""
                fallback={<Icon icon={UserRound} />}
              />
              <View class="min-w-0 flex-1">
                <UiText role="body" weight="strong" lines={1}>
                  {accountLabel()}
                </UiText>
              </View>
              <Icon icon={ChevronRight} class="text-muted-foreground" />
            </View>
          </Button>
          <If when={accountError()}>
            <Notice error message={accountError()} retry={account.refetch} />
          </If>
          <View class="rounded-xl bg-surface-subtle" style={{ padding: space('xs') }}>
            <CardControls
              label={t('library.title.signedIn')}
              vertical
              onNavigate={props.store.noteFocusIntent}
              gap={space('xxs')}
            >
              <Each of={destinations} key={(destination) => destination.id}>
                {(destination) => {
                  let entry: ViewRef | undefined;
                  const restore = () => entry?.focus();
                  return (
                    <ActionRow
                      target="tv"
                      testID={`mine-${destination().id}`}
                      label={t(destination().labelKey)}
                      leadingIcon={destination().icon}
                      buttonRef={(ref) => {
                        entry = ref;
                      }}
                      onPress={() =>
                        openPersonalDestination(props.store, destination().id, restore)
                      }
                    />
                  );
                }}
              </Each>
            </CardControls>
          </View>
        </View>
        <View class={stacked() ? undefined : 'flex-1 min-w-0'} style={{ paddingTop: space('xs') }}>
          <ContinueSection store={props.store} showAll={false} />
        </View>
      </View>
    </Scroll>
  );
}
