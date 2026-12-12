import type { AccountUiState, createAccountState } from '../../account-state';

/** Both login views consume the page's one attempt owner. */
export type LoginDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  view: AccountUiState;
  flow: ReturnType<typeof createAccountState>;
  qrAllowed: boolean;
  phoneAllowed: boolean;
  blocked: boolean;
  failure: string;
  onRetry: () => void;
  returnFocus: () => void;
};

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

export function qrLoginStatus(view: AccountUiState) {
  return view.expired
    ? loginStatus.expired
    : loginStatus[view.login?.state ?? ''] || '等待登录确认';
}

export function phoneLoginStatus(view: AccountUiState) {
  if (view.expired) return loginStatus.expired;
  return view.login?.state === 'pending'
    ? '输入验证码后登录'
    : loginStatus[view.login?.state ?? ''] || '';
}
