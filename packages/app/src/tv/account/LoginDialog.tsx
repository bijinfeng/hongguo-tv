import { t } from 'nsh/i18n';
import {
  cleanup,
  effect,
  lifecycle,
  signal,
  Text,
  token,
  untracked,
  View,
  type ViewRef,
} from 'nsh';
import {
  Button,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  Field,
  FieldError,
  FieldLabel,
} from 'nsh-ui';
import {
  ChoiceList,
  ContentArrival,
  ErrorToasts,
  LabeledChoiceList,
  Notice,
  radius,
  RemoteFocusScope,
  RemoteTextEntry,
  space,
  tvFocusClass,
  UiText,
} from '../../../../ui/src/tv';
import { accountCountries } from '../../account-state';
import {
  type LoginBodyProps,
  phoneLoginStatus,
  qrLoginStatus,
} from '../../pages/account/login-contract';
import { LoginMfaDetails, LoginQrCode } from '../../pages/account/login-parts';
import type { AccountContentActions } from '../../pages/account/content';
import { createAccountLibraryPresentation } from './parts';
import { createAccountPageState } from '../../pages/account/page-state';
import { resolveText } from '../../i18n';

export type LoginDialogProps = LoginBodyProps & {
  open: boolean;
  onCancel: () => void;
  onDismiss: () => void;
  returnFocus: () => void;
};

/** TV owns opening, completion, dismissal and the surviving remote-focus anchors. */
export function createAccountPresentation(
  props: Parameters<typeof createAccountPageState>[0] & {
    openLogin?: boolean;
    openUpdates?: AccountContentActions['onUpdates'];
    openNotifications?: () => void;
  },
) {
  const dialogOpen = signal(false);
  const initialRoute = props.store.nav.routes().at(-1);
  // A retained NavPage can first initialize while covered. Its exact owner guard is authoritative;
  // the construction-time top route is only a fallback for callers without that guard.
  const active = () => props.active?.() ?? (props.store.nav.routes().at(-1) === initialRoute);
  const page = createAccountPageState({ ...props, active, authActive: dialogOpen });
  const library = createAccountLibraryPresentation(props.store, page.library, active);
  const visible = () => lifecycle() !== 'background';
  const foreground = () => lifecycle() === 'active';
  const owner = () => JSON.stringify([
    props.store.account()?.owner_id,
    props.store.account()?.owner_epoch,
    page.identity.signedIn(),
  ]);
  const returnPlan = signal<{ owns: () => boolean; owner: string; closed: boolean } | undefined>(
    undefined,
  );
  let loginEntry: ViewRef | undefined;
  let logoutEntry: ViewRef | undefined;
  let initialLogin = props.openLogin === true;
  let outcome: 'success' | 'cancel' | 'dismiss' | undefined;
  const close = (reason: typeof outcome) => {
    if (!dialogOpen()) return;
    outcome = reason;
    // Capture intent when closing starts, not after the exit can have yielded to newer input.
    returnPlan.set(
      reason && !props.openLogin && active() && visible()
        ? { owns: props.store.focusGuard(), owner: owner(), closed: false }
        : undefined,
    );
    if (reason === 'cancel' || reason === 'dismiss') void page.flow.cancel().catch(() => {});
    dialogOpen.set(false);
  };
  const openLogin = () => {
    if (!active() || page.identity.signedIn()) return;
    outcome = undefined;
    returnPlan.set(undefined);
    dialogOpen.set(true);
  };
  effect(() => {
    const isActive = active();
    const signedIn = page.identity.signedIn();
    untracked(() => {
      if (!isActive) close(undefined);
      else {
        if (initialLogin) {
          initialLogin = false;
          if (signedIn) {
            // Auth can settle before this presenter mounts. No dialog will ever emit onClose.
            props.store.completeAccountLogin();
            return;
          }
          openLogin();
        }
        if (signedIn) close('success');
      }
    });
  });
  effect(() => {
    const plan = returnPlan();
    const isActive = active();
    const currentOwner = owner();
    const isVisible = visible();
    const isForeground = foreground();
    if (!plan) return;
    if (!isActive || !isVisible || currentOwner !== plan.owner || !plan.owns()) {
      untracked(() => returnPlan.set(undefined));
      return;
    }
    // A visible inactive host may defer; a hidden host permanently expires the plan.
    if (!plan.closed || !isForeground) return;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        if (returnPlan() !== plan) return;
        returnPlan.set(undefined);
        if (dialogOpen() || !active() || !foreground() || owner() !== plan.owner || !plan.owns()) {
          return;
        }
        (page.identity.signedIn() ? logoutEntry : loginEntry)?.focus();
      });
    });
    cleanup(() => cancelAnimationFrame(frame));
  });
  cleanup(() => {
    outcome = undefined;
    returnPlan.set(undefined);
    loginEntry = logoutEntry = undefined;
  });
  const openContent = (destination: 'following' | 'reservations') => () => {
    if (!active()) return;
    props.store.noteFocusIntent();
    props.store.navigate(destination);
    props.store.restoreFocus();
  };
  const content: AccountContentActions = {
    onFollowing: openContent('following'),
    onReservations: openContent('reservations'),
    onNotifications: props.openNotifications
      ? () => {
        if (active()) props.openNotifications?.();
      }
      : undefined,
    onUpdates: props.openUpdates
      ? (restore) => {
        if (active()) props.openUpdates?.(restore);
      }
      : undefined,
  };
  return {
    ...page,
    library,
    content,
    dialogOpen,
    openLogin,
    loginRef: (ref: ViewRef) => {
      loginEntry = ref;
    },
    logoutRef: (ref: ViewRef) => {
      logoutEntry = ref;
    },
    cancelLogin: () => close('cancel'),
    dismissLogin: () => close('dismiss'),
    returnLoginFocus() {
      if (dialogOpen() || !outcome || !active()) return;
      const result = outcome;
      outcome = undefined;
      if (props.openLogin) {
        if (result === 'success') props.store.completeAccountLogin();
        else props.store.back();
      } else {
        const plan = returnPlan();
        if (plan) returnPlan.set({ ...plan, closed: true });
      }
    },
  };
}

/** TV owns the visible choice rows, compact scan area and confirm-to-edit focus order. */
export function LoginDialog(props: LoginDialogProps) {
  let qrRef: ViewRef | undefined;
  let phoneRef: ViewRef | undefined;
  const login = () => props.view.login;
  const qrActionLabel = () => (login() ? t('account.qr.refresh') : t('account.qr.start'));
  return (
    <Dialog
      open={props.open}
      onOpenChange={({ open, reason }) => {
        if (!open) {
          if (reason === 'cancel') props.onCancel();
          else props.onDismiss();
        }
      }}
      accessibilityLabel={t('account.signInButton')}
      onOpen={() => {
        if (props.view.method === 'qr') qrRef?.focus();
        else phoneRef?.focus();
      }}
      onClose={props.returnFocus}
    >
      <DialogContent closeClass={tvFocusClass('icon')}>
        <RemoteFocusScope />
        <DialogHeader testID='account-login-dialog'>
          <DialogTitle>
            <Text>{t('account.signInButton')}</Text>
          </DialogTitle>
        </DialogHeader>
        <View class='gap-4' style={{ alignSelf: 'center', width: '100%', maxWidth: 420 }}>
          <ChoiceList
            label={t('account.method.label')}
            testID='account-method'
            value={props.view.method}
            items={[
              { value: 'qr', title: t('account.method.qr'), disabled: !props.qrAllowed },
              { value: 'phone', title: t('account.method.phone'), disabled: !props.phoneAllowed },
            ]}
            onChange={(value) => props.flow.setMethod(value === 'phone' ? 'phone' : 'qr')}
          />
          <If when={props.view.method === 'qr'}>
            <View class='items-center gap-3'>
              <LoginQrCode
                view={props.view}
                placeholder={
                  <QrPlaceholder
                    state={props.view.expired ? t('account.qr.expired') : t('account.qr.waiting')}
                  />
                }
              />
              <View class='items-center' style={{ gap: space('sm') }}>
                <If when={login() || props.view.expired}>
                  <UiText tone='muted'>{qrLoginStatus(props.view)}</UiText>
                </If>
                <View class='items-center' style={{ gap: space('xs') }}>
                  <Button
                    variant='default'
                    class={tvFocusClass('primary')}
                    loading={props.view.busy}
                    disabled={props.blocked || !props.qrAllowed}
                    onPress={() => {
                      void props.flow.startQr();
                    }}
                    ref={(ref) => {
                      qrRef = ref;
                    }}
                    testID='account-qr-start'
                    accessibilityLabel={qrActionLabel()}
                  >
                    {qrActionLabel()}
                  </Button>
                  <If when={login() && !props.view.expired}>
                    <Button
                      variant='ghost'
                      class={tvFocusClass('action')}
                      onPress={props.onCancel}
                      accessibilityLabel={t('account.cancelSignIn')}
                    >
                      {t('account.cancelSignIn')}
                    </Button>
                  </If>
                </View>
                <If when={!props.qrAllowed}>
                  <UiText tone='muted'>{t('account.qr.unavailable')}</UiText>
                </If>
              </View>
            </View>
          </If>
          <If when={props.view.method === 'phone'}>
            <View class='gap-4'>
              {/* Regions stay on the rows so a remote does not have to traverse an anchored menu. */}
              <LabeledChoiceList
                title={t('account.region.title')}
                label={t('account.country.label')}
                value={props.view.country}
                items={accountCountries.map((country) => ({
                  value: country.value,
                  title: t(country.labelKey),
                }))}
                onChange={(value) => {
                  if (!props.blocked) props.flow.setCountry(value);
                }}
                testID='account-country'
              />
              <LoginPhoneFields
                view={props.view}
                flow={props.flow}
                blocked={props.blocked}
                phoneAllowed={props.phoneAllowed}
                phoneRef={(ref) => {
                  phoneRef = ref;
                }}
                buttonClass={tvFocusClass('action')}
              />
              <Button
                variant='ghost'
                class={`self-start ${tvFocusClass('action')}`}
                disabled={props.blocked || !props.phoneAllowed}
                onPress={() => {
                  void props.flow.useExistingCode();
                }}
                testID='account-existing-code'
                accessibilityLabel={t('account.phone.existingCode')}
              >
                {t('account.phone.existingCode')}
              </Button>
              <If when={login()?.method === 'phone' || props.view.expired}>
                <UiText tone='muted'>{phoneLoginStatus(props.view)}</UiText>
              </If>
              <If when={login()?.state !== 'mfa'}>
                <Button
                  variant='default'
                  class={tvFocusClass('primary')}
                  loading={props.view.busy}
                  disabled={props.blocked || !props.phoneAllowed || props.view.expired}
                  onPress={() => {
                    void props.flow.submit();
                  }}
                  testID='account-phone-login'
                  accessibilityLabel={t('account.submit')}
                >
                  {t('account.submit')}
                </Button>
              </If>
              <If when={login()?.state === 'mfa'}>
                <ContentArrival class='gap-4'>
                  <LoginMfaDetails login={login()} />
                  <Button
                    variant='default'
                    class={tvFocusClass('primary')}
                    loading={props.view.busy}
                    disabled={props.blocked || props.view.expired}
                    onPress={() => {
                      void props.flow.verify();
                    }}
                    testID='account-phone-verify'
                    accessibilityLabel={t('account.mfa.verify')}
                  >
                    {t('account.mfa.verify')}
                  </Button>
                </ContentArrival>
              </If>
              <If when={login()}>
                <Button
                  variant='ghost'
                  class={tvFocusClass('action')}
                  onPress={props.onCancel}
                  accessibilityLabel={t('account.cancelSignIn')}
                >
                  {t('account.cancelSignIn')}
                </Button>
              </If>
            </View>
          </If>
          <If when={props.failure && !props.view.errorField}>
            <ErrorToasts.Provider value={false}>
              <Notice
                error
                message={props.failure}
                retry={props.onRetry}
                testID='account-login-feedback'
              />
            </ErrorToasts.Provider>
          </If>
        </View>
      </DialogContent>
    </Dialog>
  );
}

/** TV confirm-to-edit fields and return anchors never enter the shared auth model. */
function LoginPhoneFields(
  props: Pick<LoginDialogProps, 'view' | 'flow' | 'blocked' | 'phoneAllowed'> & {
    phoneRef: (ref: ViewRef) => void;
    buttonClass?: string;
  },
) {
  const phoneError = () => props.view.errorField === 'phone' ? resolveText(props.view.error) : '';
  const codeError = () => props.view.errorField === 'code' ? resolveText(props.view.error) : '';
  const sendLabel = () =>
    props.view.retryIn
      ? t('account.phone.retryIn', { seconds: props.view.retryIn })
      : t('account.phone.sendCode');
  return (
    <>
      <Field invalid={!!phoneError()}>
        <FieldLabel>
          <Text>{t('account.phone.label')}</Text>
        </FieldLabel>
        <RemoteTextEntry
          activation='confirm'
          label={t('account.phone.label')}
          value={props.view.phone}
          keyboardType='phone-pad'
          autoComplete='tel'
          autoCorrect={false}
          maxLength={13}
          disabled={props.blocked}
          invalid={!!phoneError()}
          description={phoneError()}
          onChange={({ value }) => props.flow.setPhone(value)}
          inputRef={(ref) => props.phoneRef(ref.node)}
          testID='account-phone'
        />
        <If when={phoneError()}>
          <FieldError>
            <Text>{phoneError()}</Text>
          </FieldError>
        </If>
      </Field>
      <Field invalid={!!codeError()}>
        <FieldLabel>
          <Text>{t('account.code.label')}</Text>
        </FieldLabel>
        <View class='flex-row items-center' style={{ gap: 8 }}>
          <View class='flex-1 min-w-0'>
            <RemoteTextEntry
              activation='confirm'
              label={t('account.code.label')}
              value={props.view.code}
              keyboardType='number-pad'
              autoComplete='one-time-code'
              autoCorrect={false}
              maxLength={8}
              disabled={props.blocked}
              invalid={!!codeError()}
              description={codeError()}
              onChange={({ value }) => props.flow.setCode(value)}
              onSubmit={() => {
                void props.flow.submit();
              }}
              testID='account-code'
            />
          </View>
          <Button
            variant='outline'
            class={props.buttonClass}
            disabled={props.blocked || !props.phoneAllowed || props.view.retryIn > 0}
            onPress={() => {
              void props.flow.sendCode();
            }}
            testID='account-send-code'
            accessibilityLabel={sendLabel()}
          >
            {sendLabel()}
          </Button>
        </View>
        <If when={codeError()}>
          <FieldError>
            <Text>{codeError()}</Text>
          </FieldError>
        </If>
      </Field>
    </>
  );
}

function QrPlaceholder(props: { state: string }) {
  return (
    <View
      accessibilityLabel={t('account.qr.areaLabel', { state: props.state })}
      class='items-center justify-center'
      style={{
        width: 150,
        height: 150,
        gap: space('sm'),
        borderWidth: 1,
        borderColor: token('input'),
        borderRadius: radius('xl'),
        borderStyle: 'dashed',
      }}
    >
      <UiText role='body' tone='muted'>
        {props.state}
      </UiText>
    </View>
  );
}
