import { t } from 'nsh/i18n';
import { Icon } from 'nsh-icon';
import { QrCode } from 'nsh-icon-lucide';
import { Text, token, View, type ViewRef } from 'nsh';
import { Button, Field, FieldLabel, Select, Tabs, TabsList, TabsTrigger } from 'nsh-longbridge';
import { ContentArrival, space, UiText } from '../../../../ui/src/index';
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

/** Desktop owns the tab row, anchored region picker and direct text editing. */
export function LoginDialog(props: LoginDialogProps) {
  let qrRef: ViewRef | undefined;
  let countryRef: ViewRef | undefined;
  const login = () => props.view.login;
  const qrActionLabel = () => (login() ? t('account.qr.refresh') : t('account.qr.start'));
  return (
    <LoginDialogFrame
      open={props.open}
      onOpenChange={props.onOpenChange}
      returnFocus={props.returnFocus}
      onOpen={() => {
        if (props.view.method === 'qr') qrRef?.focus();
        else countryRef?.focus();
      }}
    >
      <View class='gap-5'>
        <Tabs
          value={props.view.method}
          onChange={({ value }) => props.flow.setMethod(value === 'phone' ? 'phone' : 'qr')}
          testID='account-method'
        >
          <TabsList accessibilityLabel={t('account.method.label')} class='w-full'>
            <TabsTrigger
              class='flex-1'
              value='qr'
              disabled={!props.qrAllowed}
              testID='account-method-qr'
            >
              {t('account.method.qr')}
            </TabsTrigger>
            <TabsTrigger
              class='flex-1'
              value='phone'
              disabled={!props.phoneAllowed}
              testID='account-method-phone'
            >
              {t('account.method.phone')}
            </TabsTrigger>
          </TabsList>
        </Tabs>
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
              <View
                class='flex-row flex-wrap items-center justify-center'
                style={{ gap: space('xs') }}
              >
                <Button
                  variant='default'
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
                  <LoginCancel flow={props.flow} />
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
            <Field>
              <FieldLabel>
                <Text>{t('account.country.label')}</Text>
              </FieldLabel>
              <Select
                value={props.view.country}
                disabled={props.blocked}
                onChange={({ value }) => {
                  if (value) props.flow.setCountry(value);
                }}
                testID='account-country'
                accessibilityLabel={t('account.country.label')}
                items={accountCountries.map((option) => ({
                  value: option.value,
                  title: t(option.labelKey),
                }))}
                ref={(ref) => {
                  countryRef = ref.node;
                }}
              />
            </Field>
            <LoginPhoneFields
              view={props.view}
              flow={props.flow}
              blocked={props.blocked}
              phoneAllowed={props.phoneAllowed}
              activation='direct'
            />
            <Button
              variant='ghost'
              class='self-start'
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
              <ContentArrival class='gap-3 rounded-xl bg-surface-subtle p-4'>
                <LoginMfaDetails login={login()} />
                <Button
                  variant='default'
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
              <LoginCancel flow={props.flow} />
            </If>
          </View>
        </If>
        <LoginFeedback failure={props.failure} view={props.view} onRetry={props.onRetry} />
      </View>
    </LoginDialogFrame>
  );
}

/** No code is drawn or implied before the service provides one. */
function QrPlaceholder(props: { state: string }) {
  return (
    <View
      accessibilityLabel={t('account.qr.areaLabel', { state: props.state })}
      class='items-center justify-center rounded-xl bg-surface-subtle'
      style={{ width: 224, height: 224, gap: space('sm') }}
    >
      <Icon icon={QrCode} class='text-muted-foreground' size={token('icon-size-lg')} />
      <UiText role='meta' tone='muted'>
        {props.state}
      </UiText>
    </View>
  );
}
