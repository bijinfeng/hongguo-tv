import { t } from 'nsh/i18n';
import { token, View, type ViewRef } from 'nsh';
import { Button } from 'nsh-longbridge';
import {
  ChoiceList,
  ContentArrival,
  LabeledChoiceList,
  radius,
  space,
  tvFocusClass,
  UiText,
} from '../../../../ui/src/index';
import { accountCountries } from '../../account-state';
import {
  type LoginDialogProps,
  phoneLoginStatus,
  qrLoginStatus,
} from '../../pages/account/login-contract';
import {
  LoginCancel,
  LoginDialogFrame,
  LoginFeedback,
  LoginMfaDetails,
  LoginPhoneFields,
  LoginQrCode,
} from '../../pages/account/login-parts';

/** TV owns the visible choice rows, compact scan area and confirm-to-edit focus order. */
export function LoginDialog(props: LoginDialogProps) {
  let qrRef: ViewRef | undefined;
  let phoneRef: ViewRef | undefined;
  const login = () => props.view.login;
  const qrActionLabel = () => (login() ? t('account.qr.refresh') : t('account.qr.start'));
  return (
    <LoginDialogFrame
      open={props.open}
      onOpenChange={props.onOpenChange}
      returnFocus={props.returnFocus}
      onOpen={() => {
        if (props.view.method === 'qr') qrRef?.focus();
        else phoneRef?.focus();
      }}
    >
      <View class='gap-4' style={{ alignSelf: 'center', width: '100%', maxWidth: 420 }}>
        <ChoiceList
          target='tv'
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
                  <LoginCancel flow={props.flow} class={tvFocusClass('action')} />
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
              activation='confirm'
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
              <LoginCancel flow={props.flow} class={tvFocusClass('action')} />
            </If>
          </View>
        </If>
        <LoginFeedback failure={props.failure} view={props.view} onRetry={props.onRetry} />
      </View>
    </LoginDialogFrame>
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
