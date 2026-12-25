import { t } from 'nsh/i18n';
import { Image, type JSX, Text, View, type ViewRef } from 'nsh';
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
  ContentArrival,
  ErrorToasts,
  focusClass,
  Notice,
  RemoteFocusScope,
  RemoteTextEntry,
  UiText,
} from '../../../../ui/src/index';
import type { AccountUiState } from '../../account-state';
import { resolveText } from '../../i18n';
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
      accessibilityLabel={t('account.signInButton')}
      onOpen={props.onOpen}
      onClose={props.returnFocus}
    >
      <DialogContent showCloseButton={true} closeClass={focusClass('icon')}>
        <RemoteFocusScope />
        <DialogHeader testID='account-login-dialog'>
          <DialogTitle>
            <Text>{t('account.signInButton')}</Text>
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
            accessibilityLabel={t('account.qr.imageLabel')}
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
  const phoneError = () => (props.view.errorField === 'phone' ? resolveText(props.view.error) : '');
  const codeError = () => (props.view.errorField === 'code' ? resolveText(props.view.error) : '');
  const sendCodeLabel = () =>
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
          activation={props.activation}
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
          inputRef={(ref) => props.phoneRef?.(ref.node)}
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
        <View class='flex-row items-center gap-3'>
          <View class='flex-1 min-w-0'>
            <RemoteTextEntry
              activation={props.activation}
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
            class={`${focusClass()} ${props.buttonClass ?? ''}`}
            disabled={props.blocked || !props.phoneAllowed || props.view.retryIn > 0}
            onPress={() => {
              void props.flow.sendCode();
            }}
            testID='account-send-code'
            accessibilityLabel={sendCodeLabel()}
          >
            {sendCodeLabel()}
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
        {t('account.mfa.instruction', {
          phone: props.login?.phone || t('account.mfa.currentPhone'),
          number: props.login?.sms_number || t('account.mfa.designatedNumber'),
        })}
      </UiText>
      <UiText selectable>{props.login?.sms_content || t('account.mfa.smsUnavailable')}</UiText>
      <If when={props.login?.sms_image}>
        <Image
          src={props.login?.sms_image}
          accessibilityLabel={t('account.mfa.qrLabel')}
          style={{ width: 224, height: 224 }}
        />
      </If>
    </>
  );
}

export function LoginCancel(props: Pick<LoginDialogProps, 'flow'> & { class?: string }) {
  return (
    <Button
      variant='ghost'
      class={`${focusClass()} ${props.class ?? ''}`}
      onPress={() => {
        void props.flow.cancel().catch(() => {});
      }}
      accessibilityLabel={t('account.cancelSignIn')}
    >
      {t('account.cancelSignIn')}
    </Button>
  );
}

export function LoginFeedback(props: Pick<LoginDialogProps, 'failure' | 'view' | 'onRetry'>) {
  return (
    <If when={props.failure && !props.view.errorField}>
      {/* The current nsh-ui modal does not reliably expose its borrowed Toaster. */}
      <ErrorToasts.Provider value={false}>
        <Notice
          error
          message={props.failure}
          retry={props.onRetry}
          testID='account-login-feedback'
        />
      </ErrorToasts.Provider>
    </If>
  );
}
