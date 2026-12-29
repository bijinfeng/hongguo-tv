import { t, type TranslationKey } from 'nsh/i18n';
import type { AccountUiState, createAccountState } from '../../account-state';

/** Controlled auth data and semantic commands, with no overlay or route lifecycle. */
export type LoginBodyProps = {
  view: AccountUiState;
  flow: ReturnType<typeof createAccountState>;
  qrAllowed: boolean;
  phoneAllowed: boolean;
  blocked: boolean;
  failure: string;
  onRetry: () => void;
};

const loginStatus: Record<string, TranslationKey> = {
  pending: 'account.login.status.pending',
  scanned: 'account.login.status.scanned',
  processing: 'account.login.status.processing',
  code_sent: 'account.login.status.codeSent',
  uncertain: 'account.login.status.uncertain',
  mfa: 'account.login.status.mfa',
  expired: 'account.login.status.expired',
  cancelled: 'account.login.status.cancelled',
  failed: 'account.login.status.failed',
};

const statusLabel = (state: string | undefined) => {
  const key = state ? loginStatus[state] : undefined;
  return key ? t(key) : '';
};

export function qrLoginStatus(view: AccountUiState) {
  if (view.expired) return t('account.login.status.expired');
  return statusLabel(view.login?.state) || t('account.login.waiting');
}

export function phoneLoginStatus(view: AccountUiState) {
  if (view.expired) return t('account.login.status.expired');
  if (view.login?.state === 'pending') return t('account.login.phonePending');
  return statusLabel(view.login?.state);
}
