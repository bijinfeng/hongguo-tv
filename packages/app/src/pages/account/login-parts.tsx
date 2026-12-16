import { Text, Image, View, type JSX, type ViewRef } from 'nsh';
import {
  Button,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  Field,
  FieldError,
  FieldLabel,
} from 'nsh-longbridge';
import {
  ContentArrival,
  ErrorToasts,
  Notice,
  RemoteFocusScope,
  RemoteTextEntry,
  UiText,
} from '@hongguo/ui';
import type { AccountUiState } from '../../account-state';
import type { LoginDialogProps } from './login-contract';

/** Common dialog semantics, with focus order and content supplied by the product view. */
export function LoginDialogFrame(
  props: Pick<LoginDialogProps, 'open' | 'onOpenChange' | 'returnFocus'> & {
    onOpen: () => void;
    children?: JSX.Element;
  },
) {
  return (
    <Dialog
      open={props.open}
      onOpenChange={({ open }) => props.onOpenChange(open)}
      accessibilityLabel="登录账号"
      onOpen={props.onOpen}
      onClose={props.returnFocus}
    >
      <DialogContent showCloseButton={true}>
        <RemoteFocusScope />
        <DialogHeader testID="account-login-dialog">
          <DialogTitle>
            <Text>{'登录账号'}</Text>
          </DialogTitle>
        </DialogHeader>
        {props.children}
      </DialogContent>
    </Dialog>
  );
}

export function LoginQrCode(props: { view: AccountUiState; placeholder: JSX.Element }) {
  return (
    <If
      when={!props.view.login?.image || props.view.expired}
      else={
        <ContentArrival>
          <Image
            src={props.view.login?.image}
            accessibilityLabel="红果 App 登录二维码"
            style={{ width: 224, height: 224 }}
          />
        </ContentArrival>
      }
    >
      {props.placeholder}
    </If>
  );
}

/** Controlled fields share validation and events; the caller chooses how editing is activated. */
export function LoginPhoneFields(
  props: Pick<LoginDialogProps, 'view' | 'flow' | 'blocked' | 'phoneAllowed'> & {
    activation: 'direct' | 'confirm';
    phoneRef?: (ref: ViewRef) => void;
    buttonClass?: string;
  },
) {
  const phoneError = () => (props.view.errorField === 'phone' ? props.view.error : '');
  const codeError = () => (props.view.errorField === 'code' ? props.view.error : '');
  return (
    <>
      <Field invalid={!!phoneError()}>
        <FieldLabel>
          <Text>手机号</Text>
        </FieldLabel>
        <RemoteTextEntry
          activation={props.activation}
          label="手机号"
          value={props.view.phone}
          keyboardType="phone-pad"
          autoComplete="tel"
          maxLength={13}
          disabled={props.blocked}
          invalid={!!phoneError()}
          description={phoneError()}
          onChange={({ value }) => props.flow.setPhone(value)}
          inputRef={(ref) => props.phoneRef?.(ref.node)}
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
              activation={props.activation}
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
            class={props.buttonClass}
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
    </>
  );
}

export function LoginMfaDetails(props: { login: AccountUiState['login'] }) {
  return (
    <>
      <UiText>
        使用 {props.login?.phone || '当前手机号'} 向 {props.login?.sms_number || '指定号码'}{' '}
        发送以下短信
      </UiText>
      <UiText selectable>{props.login?.sms_content || '短信内容暂不可用'}</UiText>
      <If when={props.login?.sms_image}>
        <Image
          src={props.login?.sms_image}
          accessibilityLabel="上行短信验证二维码"
          style={{ width: 224, height: 224 }}
        />
      </If>
    </>
  );
}

export function LoginCancel(props: Pick<LoginDialogProps, 'flow'> & { class?: string }) {
  return (
    <Button
      variant="ghost"
      class={props.class}
      onPress={() => {
        void props.flow.cancel().catch(() => {});
      }}
      accessibilityLabel="取消登录"
    >
      {'取消登录'}
    </Button>
  );
}

export function LoginFeedback(props: Pick<LoginDialogProps, 'failure' | 'view' | 'onRetry'>) {
  return (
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
  );
}
