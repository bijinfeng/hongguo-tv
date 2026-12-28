import { Scroll, Text, View, type ViewRef } from 'nsh';
import { t } from 'nsh/i18n';
import { Button, Select } from 'nsh-ui';
import { UiText } from '../../../ui/src/index';
import {
  mobileCardStyle,
  mobileColor,
  MobileSectionTabs,
  MobileText,
} from '../../../ui/src/mobile';
import { accountCountries } from '../account-state';
import {
  type LoginDialogProps,
  phoneLoginStatus,
  qrLoginStatus,
} from '../pages/account/login-contract';
import {
  LoginCancel,
  LoginDialogFrame,
  LoginFeedback,
  LoginMfaDetails,
  LoginPhoneFields,
  LoginQrCode,
} from '../pages/account/login-parts';

export function LoginDialog(props: LoginDialogProps) {
  let primary: ViewRef | undefined;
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
  return (
    <LoginDialogFrame
      {...props}
      fullScreen
      title={t('mobile.login.title')}
      topbarTitle={t('mobile.login.topbar')}
      onOpen={() => primary?.focus()}
    >
      <Scroll
        class='flex-1 min-h-0'
        contentStyle={{ paddingHorizontal: 20, paddingBottom: 28, gap: 16 }}
      >
        <View style={{ gap: 4 }}>
          <MobileText role='page'>{t('mobile.login.title')}</MobileText>
          <MobileText role='meta' tone='muted'>{t('mobile.login.sub')}</MobileText>
        </View>
        <MobileSectionTabs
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
          items={[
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
              ref={(ref) => {
                primary = ref.node;
              }}
            />
            <LoginPhoneFields
              view={props.view}
              flow={props.flow}
              blocked={props.blocked}
              phoneAllowed={props.phoneAllowed}
              activation='direct'
              labelStyle={labelStyle()}
              inputStyle={inputStyle()}
              codeButtonStyle={sendCodeStyle()}
            />
            <Button
              variant='ghost'
              disabled={props.blocked || !props.phoneAllowed}
              testID='account-existing-code'
              hitSlop={4}
              style={{ height: 40 }}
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
              ref={(ref) => {
                primary = ref;
              }}
              testID='account-qr-start'
              onPress={() => void props.flow.startQr()}
            >
              {t(props.view.login ? 'account.qr.refresh' : 'account.qr.start')}
            </Button>
          </View>
        </If>
        <If when={props.view.login}>
          <LoginCancel flow={props.flow} />
        </If>
        <LoginFeedback failure={props.failure} view={props.view} onRetry={props.onRetry} />
        <MobileText role='caption' tone='muted' align='center'>
          {t('mobile.login.agree')}
        </MobileText>
      </Scroll>
    </LoginDialogFrame>
  );
}
