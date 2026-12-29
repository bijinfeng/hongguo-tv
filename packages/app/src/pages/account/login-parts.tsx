import { t } from 'nsh/i18n';
import { Image, type JSX } from 'nsh';
import { ContentArrival, UiText } from '../../../../ui/src/index';
import type { AccountUiState } from '../../account-state';

/** Inert login body leaves. Each target owns fields, overlays, Back and focus. */
export function LoginQrCode(props: {
  view: AccountUiState;
  placeholder: JSX.Element;
  size?: number;
}) {
  const size = () => props.size ?? 224;
  return (
    <If
      when={!props.view.login?.image || props.view.expired}
      else={
        <ContentArrival>
          <Image
            src={props.view.login?.image}
            accessibilityLabel={t('account.qr.imageLabel')}
            style={{ width: size(), height: size() }}
          />
        </ContentArrival>
      }
    >
      {props.placeholder}
    </If>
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
