import { Icon } from 'nsh-icon';
import { QrCode } from 'nsh-icon-lucide';
import { Text, Image, View, token, type ViewRef } from 'nsh';
import {
  Button,
  ChoiceList,
  ContentArrival,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  ErrorToasts,
  Field,
  FieldError,
  FieldLabel,
  LabeledChoiceList,
  Notice,
  RemoteFocusScope,
  RemoteTextEntry,
  Select,
  Tabs,
  TabsList,
  TabsTrigger,
  UiText,
  radius,
  space,
  tvFocusClass,
} from '@hongguo/ui';
import { accountCountries, type AccountUiState } from '../../account-state';

import type { createAccountState } from '../../account-state';

export type AccountFlow = ReturnType<typeof createAccountState>;

const loginStatus: Record<string, string> = {
  pending: '请用红果短剧 App 扫码',
  scanned: '已扫码，请在手机上确认',
  processing: '正在确认登录',
  code_sent: '验证码已发送',
  uncertain: '发送状态未确认，请等待后重试',
  mfa: '需要短信验证',
  expired: '登录已过期，请重新开始',
  cancelled: '登录已取消',
  failed: '登录未完成，请重试',
};

/** The shared scan and phone form; account state and the attempt itself stay in the page. */
export function LoginDialog(props: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  view: AccountUiState;
  flow: AccountFlow;
  qrAllowed: boolean;
  phoneAllowed: boolean;
  blocked: boolean;
  failure: string;
  tv: boolean;
  onRetry: () => void;
  returnFocus: () => void;
}) {
  let qrRef: ViewRef | undefined;
  let countryRef: ViewRef | undefined;
  let phoneRef: ViewRef | undefined;
  const login = () => props.view.login;
  /** A field-tagged error belongs beside its input; everything else stays at the dialog foot. */
  const phoneError = () => (props.view.errorField === 'phone' ? props.view.error : '');
  const codeError = () => (props.view.errorField === 'code' ? props.view.error : '');
  return (
    <Dialog
      open={props.open}

      onOpenChange={({ open }) => props.onOpenChange(open)}

      accessibilityLabel="登录账号"
      onOpen={() => {
        (() => {
          // TV shows the regions as a labelled row, which owns its own focus order, so the phone
          // field is the entry stop there; desktops still land on the country trigger.
          if (props.view.method === 'qr') qrRef?.focus();
          else if (props.tv) phoneRef?.focus();
          else countryRef?.focus();
        })();
      }}
      onClose={() => {
        props.returnFocus();
      }}
    >
      <DialogContent showCloseButton={true}>
        <RemoteFocusScope />
        <DialogHeader testID="account-login-dialog">
          <DialogTitle>
            <Text>{'登录账号'}</Text>
          </DialogTitle>
        </DialogHeader>
        <View
          class={props.tv ? 'gap-4' : 'gap-5'}
          style={props.tv ? { alignSelf: 'center', width: '100%', maxWidth: 420 } : undefined}
        >
          {props.tv ? (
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
          ) : (
            <Tabs
              value={props.view.method}

              onChange={({ value }) => props.flow.setMethod(value === 'phone' ? 'phone' : 'qr')}

              testID="account-method"
            >
              <TabsList accessibilityLabel="登录方式" class={props.tv ? undefined : 'w-full'}>
                <TabsTrigger
                  class={props.tv ? undefined : 'flex-1'}
                  value="qr"
                  disabled={!props.qrAllowed}
                  testID="account-method-qr"
                >
                  {'扫码登录'}
                </TabsTrigger>
                <TabsTrigger
                  class={props.tv ? undefined : 'flex-1'}
                  value="phone"
                  disabled={!props.phoneAllowed}
                  testID="account-method-phone"
                >
                  {'手机号登录'}
                </TabsTrigger>
              </TabsList>
            </Tabs>
          )}
          <If when={props.view.method === 'qr'}>
            <View class="items-center gap-3">
              <If
                when={!login()?.image || props.view.expired}
                else={
                  <ContentArrival>
                    <Image
                      src={login()?.image}
                      accessibilityLabel="红果 App 登录二维码"
                      style={{ width: 224, height: 224 }}
                    />
                  </ContentArrival>
                }
              >
                {/* Before a QR exists, the dialog keeps its own area so the button never jumps. */}
                <QrPlaceholder state={props.view.expired ? '已过期' : '等待二维码'} tv={props.tv} />
              </If>
              <View class="items-center" style={{ gap: space('sm') }}>
                <If when={login() || props.view.expired}>
                  <UiText tone="muted">
                    {props.view.expired
                      ? loginStatus.expired
                      : loginStatus[login()?.state ?? ''] || '等待登录确认'}
                  </UiText>
                </If>
                <View
                  class={
                    props.tv ? 'items-center' : 'flex-row flex-wrap items-center justify-center'
                  }
                  style={{ gap: space('xs') }}
                >
                  <Button
                    variant="default"
                    class={props.tv ? tvFocusClass('action') : undefined}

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
                    <Button
                      variant="ghost"
                      class={props.tv ? tvFocusClass('action') : undefined}
                      onPress={() => {
                        void props.flow.cancel().catch(() => {});
                      }}
                      accessibilityLabel="取消登录"
                    >
                      {'取消登录'}
                    </Button>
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
              {/* Fourteen regions behind a trigger is the worst case a remote can meet: opening it,
                walking past thirteen rows and confirming is the only path, and the dialog body
                already scrolls, so TV puts them on the rows themselves. Desktops keep the compact
                anchored select. */}
              <If
                when={props.tv}
                else={
                  <Field>
                    <FieldLabel>
                      <Text>国家或地区</Text>
                    </FieldLabel>
                    <Select
                      value={props.view.country}

                      disabled={props.blocked}
                      onChange={({ value }) => {
                        if (value) props.flow.setCountry(value);
                      }}

                      testID="account-country"
                      accessibilityLabel="国家或地区"
                      items={accountCountries.map((option) => ({
                        value: option.value,
                        title: option.label,
                        disabled: 'disabled' in option ? !!option.disabled : undefined,
                      }))}
                      ref={(ref) =>
                        ((ref) => {
                          countryRef = ref;
                        })(ref.node)
                      }
                    />
                  </Field>
                }
              >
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
              </If>
              {/* A validation error stays on the field that has to change, not at the dialog foot. */}
              <Field invalid={!!phoneError()}>
                <FieldLabel>
                  <Text>手机号</Text>
                </FieldLabel>
                <RemoteTextEntry
                  activation={props.tv ? 'confirm' : 'direct'}
                  label="手机号"
                  value={props.view.phone}
                  keyboardType="phone-pad"
                  autoComplete="tel"
                  maxLength={13}
                  disabled={props.blocked}
                  invalid={!!phoneError()}
                  description={phoneError()}
                  onChange={({ value }) => props.flow.setPhone(value)}
                  inputRef={(ref) => {
                    phoneRef = ref.node;
                  }}
                  testID="account-phone"
                />
                <If when={phoneError()}>
                  <FieldError>
                    <Text>{phoneError()}</Text>
                  </FieldError>
                </If>
              </Field>
              <Field invalid={!!codeError()}>
                <FieldLabel>
                  <Text>验证码</Text>
                </FieldLabel>
                <View class="flex-row items-center gap-3">
                  <View class="flex-1 min-w-0">
                    <RemoteTextEntry
                      activation={props.tv ? 'confirm' : 'direct'}
                      label="验证码"
                      value={props.view.code}
                      keyboardType="number-pad"
                      autoComplete="one-time-code"
                      maxLength={8}
                      disabled={props.blocked}
                      invalid={!!codeError()}
                      description={codeError()}
                      onChange={({ value }) => props.flow.setCode(value)}
                      onSubmit={() => {
                        void props.flow.submit();
                      }}
                      testID="account-code"
                    />
                  </View>
                  <Button
                    variant="outline"
                    class={props.tv ? tvFocusClass('action') : undefined}

                    disabled={props.blocked || !props.phoneAllowed || props.view.retryIn > 0}
                    onPress={() => {
                      void props.flow.sendCode();
                    }}
                    testID="account-send-code"
                    accessibilityLabel={
                      props.view.retryIn ? `${props.view.retryIn} 秒后重试` : '获取验证码'
                    }
                  >
                    {props.view.retryIn ? `${props.view.retryIn} 秒后重试` : '获取验证码'}
                  </Button>
                </View>
                <If when={codeError()}>
                  <FieldError>
                    <Text>{codeError()}</Text>
                  </FieldError>
                </If>
              </Field>
              <Button
                variant="ghost"
                class={props.tv ? `self-start ${tvFocusClass('action')}` : 'self-start'}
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
                <UiText tone="muted">
                  {props.view.expired
                    ? loginStatus.expired
                    : (login()?.state === 'pending'
                        ? '输入验证码后登录'
                        : loginStatus[login()?.state ?? '']) || ''}
                </UiText>
              </If>
              <If when={login()?.state !== 'mfa'}>
                <Button
                  variant="default"
                  class={props.tv ? tvFocusClass('action') : undefined}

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
                <ContentArrival class={props.tv ? 'gap-4' : 'gap-3 rounded-xl bg-muted/50 p-4'}>
                  <UiText>
                    使用 {login()?.phone || '当前手机号'} 向 {login()?.sms_number || '指定号码'}{' '}
                    发送以下短信
                  </UiText>
                  <UiText selectable>{login()?.sms_content || '短信内容暂不可用'}</UiText>
                  <If when={login()?.sms_image}>
                    <Image
                      src={login()?.sms_image}
                      accessibilityLabel="上行短信验证二维码"
                      style={{ width: 224, height: 224 }}
                    />
                  </If>
                  <Button
                    variant="default"
                    class={props.tv ? tvFocusClass('action') : undefined}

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
                <Button
                  variant="ghost"
                  class={props.tv ? tvFocusClass('action') : undefined}
                  onPress={() => {
                    void props.flow.cancel().catch(() => {});
                  }}
                  accessibilityLabel="取消登录"
                >
                  {'取消登录'}
                </Button>
              </If>
            </View>
          </If>
          <If when={props.failure && !props.view.errorField}>
            {/* The current Longbridge modal does not reliably expose its borrowed Toaster. */}
            <ErrorToasts.Provider value={false}>
              <Notice
                error
                message={props.failure}
                retry={props.onRetry}
                testID="account-login-feedback"
              />
            </ErrorToasts.Provider>
          </If>
        </View>
      </DialogContent>
    </Dialog>
  );
}

/** The scan target's own frame before a real code exists; no code is drawn or implied. */
function QrPlaceholder(props: { state: string; tv?: boolean }) {
  const side = () => (props.tv ? 150 : 224);
  return (
    <View
      accessibilityLabel={`二维码区域，${props.state}`}
      class={
        props.tv
          ? 'items-center justify-center'
          : 'items-center justify-center rounded-xl bg-muted/50'
      }
      style={{
        width: side(),
        height: side(),
        gap: space('sm'),
        borderWidth: props.tv ? 1 : undefined,
        borderColor: props.tv ? token('input') : undefined,
        borderRadius: props.tv ? radius('xl') : undefined,
        borderStyle: props.tv ? 'dashed' : undefined,
      }}
    >
      <If when={!props.tv}>
        <Icon icon={QrCode} class="text-muted-foreground" size={token('icon-size-lg')} />
      </If>
      <UiText role={props.tv ? 'body' : 'meta'} tone="muted">
        {props.state}
      </UiText>
    </View>
  );
}
