import { View, token, type ViewRef } from 'nsh';
import { Button } from 'nsh-longbridge';
import {
  ChoiceList,
  ContentArrival,
  LabeledChoiceList,
  UiText,
  radius,
  space,
  tvFocusClass,
} from '@hongguo/ui';
import { accountCountries } from '../../account-state';
import {
  phoneLoginStatus,
  qrLoginStatus,
  type LoginDialogProps,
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
      <View class="gap-4" style={{ alignSelf: 'center', width: '100%', maxWidth: 420 }}>
        <ChoiceList
          target="tv"
          label="登录方式"
          testID="account-method"
          value={props.view.method}
          items={[
            { value: 'qr', title: '扫码登录', disabled: !props.qrAllowed },
            { value: 'phone', title: '手机号登录', disabled: !props.phoneAllowed },
          ]}
          onChange={(value) => props.flow.setMethod(value === 'phone' ? 'phone' : 'qr')}
        />
        <If when={props.view.method === 'qr'}>
          <View class="items-center gap-3">
            <LoginQrCode
              view={props.view}
              placeholder={<QrPlaceholder state={props.view.expired ? '已过期' : '等待二维码'} />}
            />
            <View class="items-center" style={{ gap: space('sm') }}>
              <If when={login() || props.view.expired}>
                <UiText tone="muted">{qrLoginStatus(props.view)}</UiText>
              </If>
              <View class="items-center" style={{ gap: space('xs') }}>
                <Button
                  variant="default"
                  class={tvFocusClass('action')}
                  loading={props.view.busy}
                  disabled={props.blocked || !props.qrAllowed}
                  onPress={() => {
                    void props.flow.startQr();
                  }}
                  ref={(ref) => {
                    qrRef = ref;
                  }}
                  testID="account-qr-start"
                  accessibilityLabel={login() ? '刷新二维码' : '获取登录二维码'}
                >
                  {login() ? '刷新二维码' : '获取登录二维码'}
                </Button>
                <If when={login() && !props.view.expired}>
                  <LoginCancel flow={props.flow} class={tvFocusClass('action')} />
                </If>
              </View>
              <If when={!props.qrAllowed}>
                <UiText tone="muted">当前扫码登录不可用</UiText>
              </If>
            </View>
          </View>
        </If>
        <If when={props.view.method === 'phone'}>
          <View class="gap-4">
            {/* Regions stay on the rows so a remote does not have to traverse an anchored menu. */}
            <LabeledChoiceList
              title="地区"
              label="国家或地区"
              value={props.view.country}
              items={accountCountries.map((country) => ({
                value: country.value,
                title: country.label,
              }))}
              onChange={(value) => {
                if (!props.blocked) props.flow.setCountry(value);
              }}
              testID="account-country"
            />
            <LoginPhoneFields
              view={props.view}
              flow={props.flow}
              blocked={props.blocked}
              phoneAllowed={props.phoneAllowed}
              activation="confirm"
              phoneRef={(ref) => {
                phoneRef = ref;
              }}
              buttonClass={tvFocusClass('action')}
            />
            <Button
              variant="ghost"
              class={`self-start ${tvFocusClass('action')}`}
              disabled={props.blocked || !props.phoneAllowed}
              onPress={() => {
                void props.flow.useExistingCode();
              }}
              testID="account-existing-code"
              accessibilityLabel="使用 App 已有验证码"
            >
              {'使用 App 已有验证码'}
            </Button>
            <If when={login()?.method === 'phone' || props.view.expired}>
              <UiText tone="muted">{phoneLoginStatus(props.view)}</UiText>
            </If>
            <If when={login()?.state !== 'mfa'}>
              <Button
                variant="default"
                class={tvFocusClass('action')}
                loading={props.view.busy}
                disabled={props.blocked || !props.phoneAllowed || props.view.expired}
                onPress={() => {
                  void props.flow.submit();
                }}
                testID="account-phone-login"
                accessibilityLabel="登录"
              >
                {'登录'}
              </Button>
            </If>
            <If when={login()?.state === 'mfa'}>
              <ContentArrival class="gap-4">
                <LoginMfaDetails login={login()} />
                <Button
                  variant="default"
                  class={tvFocusClass('action')}
                  loading={props.view.busy}
                  disabled={props.blocked || props.view.expired}
                  onPress={() => {
                    void props.flow.verify();
                  }}
                  testID="account-phone-verify"
                  accessibilityLabel="已发送，查询验证结果"
                >
                  {'已发送，查询验证结果'}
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
      accessibilityLabel={`二维码区域，${props.state}`}
      class="items-center justify-center"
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
      <UiText role="body" tone="muted">
        {props.state}
      </UiText>
    </View>
  );
}
