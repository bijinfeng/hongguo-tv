import { t } from 'nsh/i18n';
import { Avatar, Button } from 'nsh-ui';
import {
  CardControl,
  CardControls,
  controlMetrics,
  Notice,
  space,
  tvFocusClass,
  tvSpace,
  UiText,
} from '../../../ui/src/tv';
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
import { fontScale, Scroll, signal, View, type ViewRef } from 'nsh';
import { errorMessage } from '../error-messages';
import { resolveText } from '../i18n';
import { createAccountIdentity } from '../pages/account/identity';
import { accountContentLabels, openPersonalDestination } from '../pages/account/content';
import { ContinueSection } from './Home';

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
  const shortcutColumns = () =>
    Math.max(
      1,
      Math.min(
        destinations.length,
        Math.floor((width() + space('md')) / (152 * fontScale() + space('md'))),
      ),
    );
  const shortcutWidth = () =>
    Math.max(1, (width() - (shortcutColumns() - 1) * space('md')) / shortcutColumns());
  const continueColumns = (available: number) =>
    Math.max(
      1,
      Math.min(2, Math.floor((available + space('md')) / (320 * fontScale() + space('md')))),
    );
  const account = props.store.account;
  const identity = createAccountIdentity(account);
  const accountTitle = () => {
    if (identity.unready()) return t('account.loading');
    if (identity.signedIn()) return identity.name() || t('account.identity.signedIn');
    return t('account.identity.signedOut');
  };
  const accountStatus = () => {
    if (identity.unready()) return '';
    return identity.signedIn() ? t('account.syncLabel') : t('account.signInButton');
  };
  const accountError = () =>
    resolveText(errorMessage(account.error(), 'errors.operation.accountLoad'));
  let accountEntry: ViewRef | undefined;
  return (
    <Scroll
      testID='mine-scroll'
      class='flex-1 min-h-0'
      style={{ marginHorizontal: space('sm') * -1 }}
      onLayout={({ bounds }) => width.set(Math.max(0, bounds.size.width - space('sm') * 2))}
      contentStyle={{
        paddingHorizontal: space('sm'),
        paddingBottom: tvSpace('section'),
        gap: tvSpace('section'),
      }}
    >
      <View testID='mine-overview' style={{ gap: tvSpace('page') }}>
        <View class='w-full' style={{ gap: tvSpace('content') }}>
          <View class='w-full rounded-xl bg-surface-subtle'>
            <Button
              testID='mine-account'
              size='lg'
              variant='ghost'
              class={`w-full h-auto ${tvFocusClass('row')}`}
              disabled={identity.unready()}
              ref={(ref) => {
                accountEntry = ref;
              }}
              onPress={() => props.store.accountPage(() => accountEntry?.focus())}
              accessibilityLabel={identity.signedIn()
                ? `${accountTitle()} · ${accountStatus()}`
                : accountStatus() || t('account.loading')}
            >
              <View
                testID='mine-identity'
                class='w-full flex-row items-center'
                style={{ paddingVertical: space('lg'), gap: space('md') }}
              >
                <If
                  when={identity.signedIn()}
                  else={
                    <Avatar size='lg' accessibilityLabel='' fallback={<Icon icon={UserRound} />} />
                  }
                >
                  <Avatar
                    size='lg'
                    name={identity.name()}
                    src={identity.avatar()}
                    accessibilityLabel=''
                  />
                </If>
                <View class='min-w-0 flex-1'>
                  <UiText role='page' testID='mine-account-name' lines={2}>
                    {accountTitle()}
                  </UiText>
                </View>
                <View class='shrink-0 flex-row items-center' style={{ gap: tvSpace('content') }}>
                  <UiText role='body' testID='mine-account-action'>
                    {accountStatus() || t('account.loading')}
                  </UiText>
                  <Icon icon={ChevronRight} />
                </View>
              </View>
            </Button>
          </View>
          <If when={accountError()}>
            <Notice error message={accountError()} retry={account.refetch} />
          </If>
        </View>
        <CardControls
          label={t('library.title.signedIn')}
          class='flex-wrap items-stretch'
          onNavigate={props.store.noteFocusIntent}
          gap={space('md')}
        >
          <Each of={destinations} key={(destination) => destination.id}>
            {(destination) => {
              let entry: ViewRef | undefined;
              const restore = () => entry?.focus();
              return (
                <View style={{ width: shortcutWidth() }}>
                  <CardControl
                    enabled={() => true}
                    render={(bindings) => (
                      <Button
                        testID={`mine-${destination().id}`}
                        size='lg'
                        variant='secondary'
                        class={`w-full h-full ${tvFocusClass('row')}`}
                        ref={(ref) => {
                          entry = ref;
                          bindings.ref(ref);
                        }}
                        onFocus={bindings.onFocus}
                        onBlur={bindings.onBlur}
                        onPress={() => {
                          props.store.noteFocusIntent();
                          openPersonalDestination(props.store, destination().id, restore);
                          props.store.restoreFocus();
                        }}
                        accessibilityLabel={t(destination().labelKey)}
                      >
                        <View
                          class='items-center justify-center'
                          style={{ minHeight: space('3xl') + space('sm'), gap: tvSpace('content') }}
                        >
                          <Icon icon={destination().icon} size={controlMetrics('lg').iconSize} />
                          <UiText role='body' align='center' weight='strong' lines={2}>
                            {t(destination().labelKey)}
                          </UiText>
                        </View>
                      </Button>
                    )}
                  />
                </View>
              );
            }}
          </Each>
        </CardControls>
      </View>
      <ContinueSection
        testID='mine-continue-section'
        store={props.store}
        showAll={false}
        columns={continueColumns}
      />
    </Scroll>
  );
}
