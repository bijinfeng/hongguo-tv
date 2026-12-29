import {
  cleanup,
  effect,
  Scroll,
  Text,
  type TextStyle,
  untracked,
  View,
  type ViewStyle,
} from 'nsh';
import { t } from 'nsh/i18n';
import { Button, Field, FieldError, FieldLabel, Select } from 'nsh-ui';
import { ChevronLeft } from 'nsh-icon-lucide';
import { ErrorToasts, UiText } from '../../../ui/src/index';
import {
  mobileCardStyle,
  mobileColor,
  MobileIconButton,
  MobileSegmented,
  MobileText,
  Notice,
  RemoteTextEntry,
} from '../../../ui/src/mobile';
import { accountCountries } from '../account-state';
import {
  type LoginBodyProps,
  phoneLoginStatus,
  qrLoginStatus,
} from '../pages/account/login-contract';
import { LoginMfaDetails, LoginQrCode } from '../pages/account/login-parts';
import { createAccountSessionState } from '../pages/account/page-state';
import { resolveText } from '../i18n';
import type { Store } from '../store';

/** A real route: Back invalidates before popping; success completes without cancelling. */
export function AccountLogin(props: { store: Store; active?: () => boolean }) {
  const active = () => props.active?.() ?? true;
  const session = createAccountSessionState({ store: props.store, active, authActive: () => true });
  let leaving = false;
  cleanup(props.store.registerAccountLoginBack(() => {
    if (!active() || leaving) return;
    leaving = true;
    // cancel() aborts and revises the attempt synchronously, before navigation removes the page.
    void session.flow.cancel().catch(() => {});
  }));
  effect(() => {
    const succeeded = active() && session.identity.signedIn();
    if (succeeded && !leaving) {
      leaving = true;
      untracked(() => props.store.completeAccountLogin());
    }
  });
  return (
    <LoginPageBody
      view={session.view()}
      flow={session.flow}
      qrAllowed={session.qrAllowed()}
      phoneAllowed={session.phoneAllowed()}
      blocked={session.blocked()}
      failure={session.failure()}
      onRetry={() => {
        void session.refresh();
      }}
      onBack={() => {
        if (active()) props.store.back();
      }}
    />
  );
}

function LoginPageBody(props: LoginBodyProps & { onBack: () => void }) {
  const inputStyle = () => ({
    height: 48,
    borderRadius: 14,
    backgroundColor: mobileColor('secondary'),
    borderColor: mobileColor('border'),
  });
  const labelStyle = () => ({
    fontSize: 12,
    lineHeight: 18,
    fontWeight: 600,
    color: mobileColor('muted-foreground'),
  });
  const sendCodeStyle = () => ({
    height: 48,
    borderRadius: 14,
    backgroundColor: mobileColor('accent'),
    borderColor: 'transparent',
  });
  const content = () => (
    <Scroll
      class='flex-1 min-h-0'
      contentStyle={{
        paddingHorizontal: 20,
        paddingBottom: `calc(env(safe-area-inset-bottom) + 28px)`,
        gap: 16,
      }}
    >
      <View style={{ gap: 4 }}>
        <MobileText role='page'>{t('mobile.login.title')}</MobileText>
        <MobileText role='meta' tone='muted'>{t('mobile.login.sub')}</MobileText>
      </View>
      <MobileSegmented
        accessibilityLabel={t('account.method.label')}
        value={props.view.method}
        onChange={(value) => {
          if (value === 'phone' && !props.phoneAllowed) {
            return;
          }
          if (value === 'qr' && !props.qrAllowed) {
            return;
          }
          props.flow.setMethod(value === 'phone' ? 'phone' : 'qr');
        }}
        testID='account-method-tabs'
        options={[
          { value: 'qr', label: t('account.method.qr'), testID: 'account-method-qr' },
          { value: 'phone', label: t('account.method.phone'), testID: 'account-method-phone' },
        ]}
      />
      <If when={props.view.method === 'phone'}>
        <View
          style={[mobileCardStyle({ radius: 24 }), { gap: 14, padding: 20 }]}
        >
          <Select
            value={props.view.country}
            disabled={props.blocked}
            onChange={({ value }) => {
              if (value) {
                props.flow.setCountry(value);
              }
            }}
            testID='account-country'
            accessibilityLabel={t('account.country.label')}
            style={inputStyle()}
            items={accountCountries.map((option) => ({
              value: option.value,
              title: t(option.labelKey),
            }))}
          />
          <LoginPhoneFields
            view={props.view}
            flow={props.flow}
            blocked={props.blocked}
            phoneAllowed={props.phoneAllowed}
            labelStyle={labelStyle()}
            inputStyle={inputStyle()}
            codeButtonStyle={sendCodeStyle()}
          />
          <Button
            variant='ghost'
            class='self-end'
            disabled={props.blocked || !props.phoneAllowed}
            testID='account-existing-code'
            hitSlop={4}
            style={{ height: 36, paddingHorizontal: 8 }}
            labelStyle={{
              fontSize: 13,
              lineHeight: 18,
              fontWeight: 600,
              color: mobileColor('accent-foreground'),
            }}
            onPress={() => void props.flow.useExistingCode()}
          >
            <Text
              style={{
                fontSize: 13,
                lineHeight: 18,
                fontWeight: 600,
                color: mobileColor('accent-foreground'),
              }}
            >
              {t('account.phone.existingCode')}
            </Text>
          </Button>
          <If when={props.view.login || props.view.expired}>
            <UiText tone='muted'>{phoneLoginStatus(props.view)}</UiText>
          </If>
          <If when={props.view.login?.state === 'mfa'}>
            <LoginMfaDetails login={props.view.login} />
          </If>
          <Button
            size='lg'
            loading={props.view.busy}
            disabled={props.blocked || !props.phoneAllowed || props.view.expired}
            style={{ height: 48, borderRadius: 14 }}
            testID={props.view.login?.state === 'mfa'
              ? 'account-phone-verify'
              : 'account-phone-login'}
            onPress={() => {
              void (props.view.login?.state === 'mfa'
                ? props.flow.verify()
                : props.flow.submit());
            }}
          >
            {t(props.view.login?.state === 'mfa' ? 'account.mfa.verify' : 'account.submit')}
          </Button>
        </View>
      </If>
      <If when={props.view.method === 'qr'}>
        <View
          class='items-center'
          style={[mobileCardStyle({ radius: 24 }), { gap: 14, padding: 20 }]}
        >
          <View
            class='items-center justify-center'
            style={{
              width: 188,
              height: 188,
              padding: 12,
              borderRadius: 20,
              borderWidth: 1,
              borderColor: mobileColor('border'),
              backgroundColor: '#FFFFFF',
            }}
          >
            <LoginQrCode
              view={props.view}
              size={162}
              placeholder={
                <Text
                  style={{
                    fontSize: 13,
                    lineHeight: 20,
                    fontWeight: 500,
                    textAlign: 'center',
                    color: '#71717A',
                  }}
                >
                  {t(props.view.expired ? 'account.qr.expired' : 'account.qr.waiting')}
                </Text>
              }
            />
          </View>
          <View style={{ gap: 2, alignItems: 'center' }}>
            <MobileText role='caption' tone='muted' align='center'>
              {t('mobile.login.qrTip')}
            </MobileText>
            <MobileText role='caption' tone='muted' align='center'>
              {t('mobile.login.qrTipSub')}
            </MobileText>
          </View>
          <If when={!!props.view.login && !props.view.expired}>
            <UiText tone='muted'>{qrLoginStatus(props.view)}</UiText>
          </If>
          <Button
            size='lg'
            loading={props.view.busy}
            disabled={props.blocked || !props.qrAllowed}
            style={{ height: 48, borderRadius: 14 }}
            class='w-full'
            testID='account-qr-start'
            onPress={() => void props.flow.startQr()}
          >
            {t(props.view.login ? 'account.qr.refresh' : 'account.qr.start')}
          </Button>
        </View>
      </If>
      <If when={props.view.login}>
        <Button
          variant='ghost'
          onPress={() => {
            void props.flow.cancel().catch(() => {});
          }}
          accessibilityLabel={t('account.cancelSignIn')}
        >
          {t('account.cancelSignIn')}
        </Button>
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
      <MobileText role='caption' tone='muted' align='center'>
        {t('mobile.login.agree')}
      </MobileText>
    </Scroll>
  );
  return (
    <View class='flex-1 min-h-0 bg-background' testID='account-login-page'>
      <View
        class='flex-row items-center'
        style={{ gap: 0, paddingHorizontal: 12, paddingTop: 4, paddingBottom: 8 }}
      >
        <MobileIconButton
          icon={ChevronLeft}
          label={t('mobile.login.back')}
          variant='plain'
          size='md'
          testID='account-login-back'
          onPress={props.onBack}
        />
        <MobileText role='section' lines={1}>{t('mobile.login.topbar')}</MobileText>
      </View>
      {content()}
    </View>
  );
}

/** Touch fields keep the approved body geometry without a desktop or remote editor owner. */
function LoginPhoneFields(
  props: Pick<LoginBodyProps, 'view' | 'flow' | 'blocked' | 'phoneAllowed'> & {
    labelStyle?: TextStyle;
    inputStyle?: ViewStyle;
    codeButtonStyle?: ViewStyle;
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
          <Text style={props.labelStyle}>{t('account.phone.label')}</Text>
        </FieldLabel>
        <RemoteTextEntry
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
          testID='account-phone'
          inputStyle={props.inputStyle}
        />
        <If when={phoneError()}>
          <FieldError>
            <Text>{phoneError()}</Text>
          </FieldError>
        </If>
      </Field>
      <Field invalid={!!codeError()}>
        <FieldLabel>
          <Text style={props.labelStyle}>{t('account.code.label')}</Text>
        </FieldLabel>
        <View class='flex-row items-center' style={{ gap: 8 }}>
          <View class='flex-1 min-w-0'>
            <RemoteTextEntry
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
              inputStyle={props.inputStyle}
            />
          </View>
          <Button
            variant='outline'
            disabled={props.blocked || !props.phoneAllowed || props.view.retryIn > 0}
            onPress={() => {
              void props.flow.sendCode();
            }}
            testID='account-send-code'
            accessibilityLabel={sendLabel()}
            style={props.codeButtonStyle}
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
