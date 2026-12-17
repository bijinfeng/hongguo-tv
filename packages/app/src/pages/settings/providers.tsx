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
      formError.set('请粘贴插件清单。');
      return;
    }
    if (!signature().trim()) {
      formError.set('请粘贴签名。');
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
            ? `${displayName(result.provider_id)}已更新，请确认后启用。`
            : `${displayName(result.provider_id)}已更新。`
          : `${displayName(result.provider_id)}已安装，默认停用。`,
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
            ? '内容源更新失败，请检查插件清单和签名。'
            : '内容源安装失败，请检查插件清单和签名。',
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
      notice.set(`${displayName(id)}已停用，记录已保留。`);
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
      notice.set(`${displayName(id)}已启用。`);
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
      notice.set(`${displayName(id)}已移除，观看记录和收藏已保留。`);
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
    const trust = value ? trustDescription(value, value.provider.trust) : '';
    return [
      value?.provider.publisher ? `发布者：${value.provider.publisher}` : '',
      trust,
      domains.length ? `网络域名：${domains.join('、')}` : '',
      requested.length ? `权限：${requested.join('、')}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  };

  return (
    <SettingsSection title="内容源" testID="settings-providers">
      <View class="flex-row justify-end" style={{ paddingVertical: space('md') }}>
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
                  description={`${value().publisher} · v${value().version}`}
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
                <Notice message="权限或签名已变化，请重新确认后启用。" />
              </If>
              <If when={!!error()}>
                <Notice
                  error
                  message={`最近错误：${error()!.message}`}
                  retry={() => retryInfo(id())}
                  retryLabel="重试"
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
          暂无内容源。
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
        <RemoteTextEntry
          label="插件清单（JSON）"
          value={manifest()}
          onChange={({ value }) => manifest.set(value)}
          activation={tv() ? 'confirm' : 'direct'}
          placeholder="粘贴 JSON 文本"
          disabled={submitting()}
          invalid={!!formError()}
          maxLength={512 * 1024}
          testID="settings-provider-manifest"
          inputRef={(ref) => {
            manifestInput = ref;
          }}
        />
        <RemoteTextEntry
          label="签名"
          value={signature()}
          onChange={({ value }) => signature.set(value)}
          activation={tv() ? 'confirm' : 'direct'}
          placeholder="粘贴签名"
          disabled={submitting()}
          invalid={!!formError()}
          maxLength={2048}
          testID="settings-provider-signature"
        />
        <If when={!!installTarget()}>
          <SettingsToggleRow
            label="允许更换签名密钥"
            description="仅在发布者确认轮换密钥时开启。"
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
        description="观看记录和收藏会保留。"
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
