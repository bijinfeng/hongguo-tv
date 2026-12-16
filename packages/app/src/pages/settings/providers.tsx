import { effect, signal, token, View, type ViewRef } from 'nsh';
import { Button, type InputRef } from 'nsh-longbridge';
import {
  ConfirmDialog,
  Notice,
  RemoteTextEntry,
  SettingsRow,
  SettingsSection,
  SettingsToggleRow,
  SidePanel,
  UiText,
  space,
} from '@hongguo/ui';
import { errorMessage } from '../../error-messages';

import type { Store } from '../../store';
import type {
  ProviderCapabilities,
  ProviderPluginChange,
  ProviderPluginInfo,
  ProviderTrust,
} from '@hongguo/core-client';

const trustLabel: Record<ProviderTrust, string> = {
  builtin: '内置来源',
  verified: '签名已验证',
  unsigned: '未签名（仅调试）',
  untrusted: '签名不可信',
};

const capabilityLabel: Record<keyof ProviderCapabilities, string> = {
  account: '账号',
  browse: '浏览',
  calendar: '日历',
  detail: '详情',
  episodes: '选集',
  playback_resolve: '播放',
  rankings: '榜单',
  search: '搜索',
  seasons: '多季',
  share_resolve: '分享解析',
  suggestions: '建议',
};

const permissionLabel: Record<string, string> = {
  'capability:account': '账号',
  'capability:browse': '浏览',
  'capability:calendar': '日历',
  'capability:detail': '剧集详情',
  'capability:episodes': '选集',
  'capability:playback_resolve': '播放候选',
  'capability:rankings': '榜单',
  'capability:search': '搜索',
  'capability:seasons': '多季',
  'capability:share_resolve': '分享解析',
  'capability:suggestions': '搜索建议',
};

const capabilities = (value: ProviderCapabilities) =>
  (Object.entries(value) as [keyof ProviderCapabilities, boolean][])
    .filter(([, enabled]) => enabled)
    .map(([key]) => capabilityLabel[key]);

const permissions = (value?: ProviderPluginInfo) =>
  (value?.permissions ?? []).map(
    (permission) =>
      permissionLabel[permission] ??
      (permission.startsWith('network:')
        ? `网络：${permission.slice('network:'.length)}`
        : permission),
  );

const trustDescription = (value?: ProviderPluginInfo, fallback?: ProviderTrust) => {
  if (value?.builtin || fallback === 'builtin') return trustLabel.builtin;
  const trust = value?.provider.trust ?? fallback ?? 'untrusted';
  const fingerprint = value?.fingerprint;
  return fingerprint
    ? `${trustLabel[trust]} · 指纹 ${fingerprint.slice(0, 16)}…`
    : trustLabel[trust];
};

/** Content-source inventory and plugin lifecycle inside the shared settings panel. */
export function SettingsProviders(props: { store: Store }) {
  const expanded = signal('');
  const installOpen = signal(false);
  const installTarget = signal('');
  const manifest = signal('');
  const signature = signal('');
  const approveKeyChange = signal(false);
  const formError = signal('');
  const submitting = signal(false);
  const enableTarget = signal('');
  const removeTarget = signal('');
  const dialogError = signal('');
  const notice = signal('');
  let addButton: ViewRef | undefined;
  let manifestInput: InputRef | undefined;
  let enableFocusId = '';
  let removeFocusId = '';
  const updateButtons = new Map<string, ViewRef>();
  const detailButtons = new Map<string, ViewRef>();
  const loaded = new Set<string>();
  const tv = () => props.store.target === 'tv';
  const busy = () => props.store.providerActionState() === 'loading';
  const provider = (id: string) =>
    props.store.providers().find((value) => value.provider_id === id);
  const info = (id: string) => props.store.providerInfo(id);
  const displayName = (id: string) =>
    provider(id)?.display_name ?? info(id)?.provider.display_name ?? (id || '内容源');

  effect(() => {
    if (props.store.providerState() !== 'ready') return;
    for (const value of props.store.providers()) {
      if (loaded.has(value.provider_id)) continue;
      loaded.add(value.provider_id);
      void props.store.loadProviderInfo(value.provider_id).catch(() => {
        loaded.delete(value.provider_id);
      });
    }
  });

  const openInstall = (target = '') => {
    manifestInput = undefined;
    installTarget.set(target);
    manifest.set('');
    signature.set('');
    approveKeyChange.set(false);
    formError.set('');
    notice.set('');
    installOpen.set(true);
  };
  const closeInstall = () => {
    if (!installOpen()) return;
    manifestInput = undefined;
    installOpen.set(false);
    formError.set('');
  };
  const submitInstall = async () => {
    if (!manifest().trim()) {
      formError.set('请粘贴签名 manifest 的 JSON 文本。');
      return;
    }
    if (!signature().trim()) {
      formError.set('请粘贴与 manifest 原始字节对应的 Ed25519 签名。');
      return;
    }
    const target = installTarget();
    const change: ProviderPluginChange = {
      action: target ? 'update' : 'install',
      ...(target ? { provider_id: target } : {}),
      manifest: manifest(),
      signature: signature(),
      approve_key_change: target ? approveKeyChange() : false,
      approve_permissions: false,
    };
    submitting.set(true);
    formError.set('');
    try {
      const result = await props.store.changeProvider(change);
      const current = result.provider;
      notice.set(
        target
          ? current?.pending_consent || !current?.provider.enabled
            ? `${displayName(result.provider_id)}已更新。权限或签名范围有变化，内容源保持停用，请确认后重新启用。`
            : `${displayName(result.provider_id)}已更新。`
          : `${displayName(result.provider_id)}已安装，当前默认停用；启用前会再次展示发布者、签名和权限。`,
      );
      manifestInput = undefined;
      installOpen.set(false);
      formError.set('');
      manifest.set('');
      signature.set('');
      approveKeyChange.set(false);
    } catch (failure) {
      formError.set(
        errorMessage(
          failure,
          target
            ? '内容源更新失败，请检查 manifest 和签名。'
            : '内容源安装失败，请检查 manifest 和签名。',
        ),
      );
    } finally {
      submitting.set(false);
    }
  };
  const beginEnable = async (id: string) => {
    dialogError.set('');
    notice.set('');
    try {
      if (!info(id)) await props.store.loadProviderInfo(id);
      enableFocusId = id;
      enableTarget.set(id);
    } catch (failure) {
      notice.set(errorMessage(failure, '内容源详情未能加载，暂时不能启用。'));
    }
  };
  const setEnabled = async (id: string, enabled: boolean) => {
    if (enabled) {
      await beginEnable(id);
      return;
    }
    notice.set('');
    try {
      await props.store.changeProvider({
        action: 'disable',
        provider_id: id,
        approve_permissions: false,
        approve_key_change: false,
      });
      notice.set(`${displayName(id)}已停用；新搜索和浏览会立即排除它，已有观看记录仍然保留。`);
    } catch {
      // The shared provider action notice renders the sanitized store error above.
    }
  };
  const confirmEnable = async () => {
    const id = enableTarget();
    if (!id) return;
    dialogError.set('');
    try {
      await props.store.changeProvider({
        action: 'enable',
        provider_id: id,
        approve_permissions: true,
        approve_key_change: false,
      });
      enableTarget.set('');
      notice.set(`${displayName(id)}已启用，将参与后续搜索；线路失败只会影响这个来源。`);
    } catch (failure) {
      dialogError.set(errorMessage(failure, '内容源未能启用。'));
    }
  };
  const confirmRemove = async () => {
    const id = removeTarget();
    if (!id) return;
    dialogError.set('');
    removeFocusId = id;
    try {
      await props.store.changeProvider({
        action: 'remove',
        provider_id: id,
        approve_permissions: false,
        approve_key_change: false,
      });
      removeTarget.set('');
      expanded.set('');
      notice.set(
        `${displayName(id)}已移除。它的观看记录和收藏会保留，但显示为来源不可用，不会转移到其他平台。`,
      );
    } catch (failure) {
      dialogError.set(errorMessage(failure, '内容源未能移除。'));
    }
  };
  const retryInfo = (id: string) => {
    loaded.delete(id);
    void props.store
      .loadProviderInfo(id)
      .then(() => loaded.add(id))
      .catch(() => {
        loaded.delete(id);
      });
  };
  const enableDescription = (id: string) => {
    const value = info(id);
    const domains = value?.network_domains ?? [];
    const requested = permissions(value);
    return [
      value?.provider.publisher ? `发布者：${value.provider.publisher}` : '',
      domains.length ? `会访问：${domains.join('、')}` : '',
      requested.length ? `能力与权限：${requested.join('、')}` : '',
      '插件不能读取本机历史、文件或账号凭据；它返回的播放候选仍由宿主校验。',
    ]
      .filter(Boolean)
      .join('\n');
  };

  return (
    <SettingsSection title="内容源" testID="settings-providers">
      <View
        class="flex-row flex-wrap items-start justify-between"
        style={{ gap: space('sm'), paddingVertical: space('md') }}
      >
        <View class="flex-1 min-w-0" style={{ gap: space('xxs') }}>
          <UiText role="meta" tone="muted">
            一个内容源可以包含多条线路；线路不会变成独立来源。第三方插件默认停用，启用前会展示发布者、签名、域名和能力。
          </UiText>
        </View>
        <Button
          variant="default"
          size="sm"
          testID="settings-provider-add"
          ref={(ref) => {
            addButton = ref;
          }}
          disabled={submitting()}
          onPress={() => openInstall()}
          accessibilityLabel="添加内容源"
        >
          添加内容源
        </Button>
      </View>

      <If when={props.store.providerState() === 'loading' && !props.store.providers().length}>
        <UiText role="meta" tone="muted">
          正在读取内容源…
        </UiText>
      </If>
      <If when={props.store.providerState() === 'error'}>
        <Notice
          error
          message={errorMessage(props.store.providerError(), '内容源未能加载')}
          retry={props.store.reloadProviders}
          retryLabel="重新读取内容源"
        />
      </If>
      <If when={props.store.providerActionState() === 'error'}>
        <Notice error message={errorMessage(props.store.providerActionError(), '内容源操作失败')} />
      </If>
      <If when={!!notice()}>
        <Notice message={notice()} />
      </If>

      <Each of={props.store.providers()} key={(value) => value.provider_id}>
        {(value) => {
          const id = () => value().provider_id;
          const current = () => info(id());
          const builtin = () => current()?.builtin ?? value().trust === 'builtin';
          const pending = () => current()?.pending_consent === true;
          const error = () => current()?.last_error;
          return (
            <View
              testID={`settings-provider-${id()}`}
              class="border-t"
              style={{
                borderTopColor: token('divider-subtle'),
                paddingBottom: space('sm'),
                gap: space('xs'),
              }}
            >
              <If
                when={builtin()}
                else={
                  <SettingsToggleRow
                    label={value().display_name}
                    description={`第三方插件 · ${value().publisher} · v${value().version} · ${trustDescription(current(), value().trust)}`}
                    checked={value().enabled}
                    disabled={busy()}
                    tv={tv()}
                    rowTestID={`settings-provider-${id()}-row`}
                    testID={`settings-provider-${id()}-toggle`}
                    onChange={(enabled) => void setEnabled(id(), enabled)}
                  />
                }
              >
                <SettingsRow
                  label={value().display_name}
                  description={`${trustDescription(current(), value().trust)} · ${value().publisher} · v${value().version}`}
                  value="内置来源 · 始终启用"
                  testID={`settings-provider-${id()}-row`}
                />
              </If>

              <View class="flex-row flex-wrap items-center" style={{ gap: space('xxs') }}>
                <Each of={capabilities(value().capabilities)} key={(label) => label}>
                  {(label) => (
                    <View
                      class="rounded-full bg-muted"
                      style={{
                        paddingHorizontal: space('sm'),
                        paddingVertical: space('xxs'),
                      }}
                    >
                      <UiText role="meta">{label()}</UiText>
                    </View>
                  )}
                </Each>
              </View>

              <If when={pending()}>
                <Notice message="内容源的权限或签名范围已经变化，当前保持停用；请在启用确认中检查域名、能力和发布者。" />
              </If>
              <If when={!!error()}>
                <Notice
                  error
                  message={`最近错误：${error()!.message}（${error()!.code}）`}
                  retry={() => retryInfo(id())}
                  retryLabel="重新读取状态"
                />
              </If>

              <If when={!builtin()}>
                <View class="flex-row flex-wrap items-center" style={{ gap: space('sm') }}>
                  <Button
                    variant="ghost"
                    size="sm"
                    testID={`settings-provider-${id()}-details`}
                    ref={(ref) => {
                      detailButtons.set(id(), ref);
                    }}
                    onPress={() => expanded.set(expanded() === id() ? '' : id())}
                    accessibilityLabel={`${expanded() === id() ? '收起' : '展开'}${value().display_name}的权限、域名与签名`}
                  >
                    {expanded() === id() ? '收起权限信息' : '权限、域名与签名'}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    testID={`settings-provider-${id()}-update`}
                    ref={(ref) => {
                      updateButtons.set(id(), ref);
                    }}
                    disabled={busy()}
                    onPress={() => openInstall(id())}
                    accessibilityLabel={`更新${value().display_name}`}
                  >
                    更新
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    testID={`settings-provider-${id()}-remove`}
                    disabled={busy()}
                    onPress={() => {
                      dialogError.set('');
                      notice.set('');
                      removeFocusId = id();
                      removeTarget.set(id());
                    }}
                    accessibilityLabel={`移除${value().display_name}`}
                  >
                    移除
                  </Button>
                </View>

                <If when={expanded() === id()}>
                  <View
                    testID={`settings-provider-${id()}-permissions`}
                    class="border-t"
                    style={{
                      borderTopColor: token('divider-subtle'),
                      paddingTop: space('sm'),
                      gap: space('sm'),
                    }}
                  >
                    <View class="flex-row flex-wrap" style={{ gap: space('md') }}>
                      <View class="flex-1" style={{ minWidth: 160, gap: space('xxs') }}>
                        <UiText role="meta" tone="muted">
                          发布者
                        </UiText>
                        <UiText role="body">{value().publisher}</UiText>
                      </View>
                      <View class="flex-1" style={{ minWidth: 160, gap: space('xxs') }}>
                        <UiText role="meta" tone="muted">
                          签名
                        </UiText>
                        <UiText role="body">{trustDescription(current(), value().trust)}</UiText>
                      </View>
                    </View>
                    <View class="flex-row flex-wrap" style={{ gap: space('md') }}>
                      <View class="flex-1" style={{ minWidth: 160, gap: space('xxs') }}>
                        <UiText role="meta" tone="muted">
                          网络域名
                        </UiText>
                        <UiText role="body">
                          {current()?.network_domains.join('、') || '未声明'}
                        </UiText>
                      </View>
                      <View class="flex-1" style={{ minWidth: 160, gap: space('xxs') }}>
                        <UiText role="meta" tone="muted">
                          插件权限
                        </UiText>
                        <UiText role="body">
                          {permissions(current()).join('、') || '仅本地安装记录'}
                        </UiText>
                      </View>
                    </View>
                    <If when={current()?.fingerprint}>
                      <View style={{ gap: space('xxs') }}>
                        <UiText role="meta" tone="muted">
                          签名密钥指纹
                        </UiText>
                        <UiText role="meta">{current()!.fingerprint!}</UiText>
                      </View>
                    </If>
                  </View>
                </If>
              </If>
            </View>
          );
        }}
      </Each>

      <If when={props.store.providerState() === 'ready' && props.store.providers().length === 0}>
        <UiText role="meta" tone="muted">
          还没有已安装的内容源。
        </UiText>
      </If>

      <SidePanel
        open={installOpen()}
        title={installTarget() ? `更新${displayName(installTarget())}` : '添加内容源'}
        testID="settings-provider-install"
        onOpenChange={(event) => {
          if (!event.open) closeInstall();
        }}
        initialFocus={() => manifestInput?.focus()}
        returnFocus={() => {
          const source = installTarget() ? updateButtons.get(installTarget()) : addButton;
          source?.focus();
        }}
        footer={
          <View class="flex-row justify-end" style={{ gap: space('sm') }}>
            <Button variant="ghost" onPress={closeInstall} accessibilityLabel="取消添加内容源">
              取消
            </Button>
            <Button
              loading={submitting()}
              disabled={submitting()}
              testID="settings-provider-install-confirm"
              onPress={() => void submitInstall()}
              accessibilityLabel={installTarget() ? '更新内容源' : '安装内容源'}
            >
              {installTarget() ? '更新内容源' : '安装内容源'}
            </Button>
          </View>
        }
      >
        <UiText role="body">
          粘贴签名 manifest 的 JSON 原文和 detached Ed25519
          签名。宿主先校验签名、协议版本、能力和网络域名，再安装。
        </UiText>
        <UiText role="meta" tone="muted">
          远程与声明式插件可提供搜索、详情、选集和播放候选。宿主当前投递 MP4，HLS
          播放尚未支持；媒体地址不会进入页面，候选仍会经过身份、数量和网络边界校验。
        </UiText>
        <UiText role="meta" tone="muted">
          安装完成后保持停用，不会同时启用。更新新增域名或能力时会自动停用，并要求重新确认。
        </UiText>
        <RemoteTextEntry
          label="签名 manifest（JSON）"
          value={manifest()}
          onChange={({ value }) => manifest.set(value)}
          activation={tv() ? 'confirm' : 'direct'}
          placeholder="粘贴单行 JSON 原文"
          disabled={submitting()}
          invalid={!!formError()}
          maxLength={512 * 1024}
          testID="settings-provider-manifest"
          inputRef={(ref) => {
            manifestInput = ref;
          }}
        />
        <RemoteTextEntry
          label="Ed25519 detached signature"
          value={signature()}
          onChange={({ value }) => signature.set(value)}
          activation={tv() ? 'confirm' : 'direct'}
          placeholder="粘贴 base64 或 base64url 签名"
          disabled={submitting()}
          invalid={!!formError()}
          maxLength={2048}
          testID="settings-provider-signature"
        />
        <If when={!!installTarget()}>
          <SettingsToggleRow
            label="允许签名密钥变化"
            description="只有确认发布者已轮换密钥时才打开。其他签名变化会被宿主拒绝。"
            checked={approveKeyChange()}
            disabled={submitting()}
            tv={tv()}
            rowTestID="settings-provider-key-change-row"
            testID="settings-provider-key-change"
            onChange={(checked) => approveKeyChange.set(checked)}
          />
        </If>
        <If when={!!formError()}>
          <Notice error message={formError()} />
        </If>
      </SidePanel>

      <ConfirmDialog
        open={!!enableTarget()}
        testID="settings-provider-enable-confirm"
        title={`启用${displayName(enableTarget())}？`}
        description={enableDescription(enableTarget())}
        confirmLabel="启用内容源"
        pending={busy()}
        error={dialogError()}
        onOpenChange={({ open }) => {
          if (!open) {
            enableTarget.set('');
            dialogError.set('');
          }
        }}
        returnFocus={() => {
          const source = detailButtons.get(enableTarget() || enableFocusId);
          source?.focus();
        }}
        onConfirm={() => void confirmEnable()}
      />

      <ConfirmDialog
        open={!!removeTarget()}
        testID="settings-provider-remove-confirm"
        title={`移除${displayName(removeTarget())}？`}
        description="内容源安装记录会被删除，新搜索和浏览立即停止。已有观看记录与收藏会保留，但会显示来源不可用；不会自动转移到其他平台。"
        confirmLabel="移除内容源"
        destructive
        pending={busy()}
        error={dialogError()}
        onOpenChange={({ open }) => {
          if (!open) {
            removeTarget.set('');
            dialogError.set('');
          }
        }}
        returnFocus={() => {
          const id = removeTarget() || removeFocusId;
          const source = provider(id) ? detailButtons.get(id) : addButton;
          source?.focus();
        }}
        onConfirm={() => void confirmRemove()}
      />
    </SettingsSection>
  );
}
