import { cleanup, type JSX, resource, View } from 'nsh';
import { t } from 'nsh/i18n';
import { configureClient, configureTransport, CoreError } from '../../core-client/src/index';
import { createNativeTransport, type NativeSession } from '../../core-client/src/native';
import { Toaster } from 'nsh-longbridge';
import { ErrorToasts, Notice, type ProductTarget } from '../../ui/src/index';
import { errorMessage } from './error-messages';
import { type LocalizedText, resolveText, text } from './i18n';
import type { AppProps } from './shared/AppRoot';

export type NativeAppProps = Omit<AppProps, 'onReady' | 'onShutdown'> & {
  runtime: { mode: string; coreOrigin?: string };
  openCore: () => Promise<NativeSession>;
};

function configurationError(): CoreError {
  console.warn('Native runtime configuration is invalid');
  return new CoreError(
    '应用配置不可用，请重新安装或联系维护者',
    'NATIVE_CONFIGURATION_INVALID',
    500,
  );
}

function initializationError(error: unknown): Error {
  const message = error instanceof Error ? error.message : String(error);
  try {
    const reply = JSON.parse(message) as { body?: { code?: string; error?: string } };
    if (typeof reply.body?.code === 'string' && typeof reply.body.error === 'string') {
      return new CoreError(reply.body.error, reply.body.code, 500);
    }
  } catch {
    // Native initialization can also fail before a core envelope exists.
  }
  if (message.startsWith('NATIVE_DATA_UNAVAILABLE:')) {
    return new CoreError('应用数据目录不可用，请重新打开应用', 'NATIVE_DATA_UNAVAILABLE', 500);
  }
  return new CoreError('应用启动失败，请重试', 'NATIVE_INITIALIZATION_FAILED', 500);
}

/** Map a failed startup to catalog copy; the original failure stays in diagnostics and console. */
function startupErrorText(error: unknown): LocalizedText {
  const code = error instanceof CoreError ? error.code : undefined;
  if (code === 'NATIVE_DATA_UNAVAILABLE') return text('startup.dataUnavailable');
  if (code === 'NATIVE_CONFIGURATION_INVALID') return text('startup.configurationInvalid');
  if (code === 'NATIVE_INITIALIZATION_FAILED' || !code) return text('startup.failed');
  const mapped = errorMessage(error, 'errors.operation.load');
  if (mapped && mapped.key !== 'errors.retry') return mapped;
  return text('startup.failed');
}

/** Own one native core for the mounted application; failed opens never select an HTTP fallback. */
export function NativeApp(
  props: NativeAppProps & {
    target: ProductTarget;
    renderApp: (props: AppProps) => JSX.Element;
  },
) {
  let transport: ReturnType<typeof createNativeTransport> | undefined;
  let handedOff = false;
  const ready = resource(async ({ signal }) => {
    if (props.runtime.mode === 'http-preview') {
      if (!props.runtime.coreOrigin) throw configurationError();
      try {
        configureClient(props.runtime.coreOrigin);
      } catch {
        throw configurationError();
      }
      return true;
    }
    if (props.runtime.mode !== 'native' || props.runtime.coreOrigin !== undefined) {
      throw configurationError();
    }
    let session: NativeSession | undefined;
    try {
      session = await props.openCore();
      if (signal.aborted) {
        session.dispose();
        return false;
      }
      const next = createNativeTransport(session);
      configureTransport(next);
      transport = next;
      return true;
    } catch (error) {
      session?.dispose();
      console.warn('Native core failed to open:', error);
      throw initializationError(error);
    }
  });
  cleanup(() => {
    if (!handedOff) transport?.close();
  });
  const startupMessage = () => {
    if (ready.loading()) return t('startup.opening');
    const error = ready.error();
    return error ? resolveText(startupErrorText(error)) : t('startup.opening');
  };
  return (
    <>
      <If
        when={ready()}
        else={
          <ErrorToasts.Provider value={props.target === 'desktop'}>
            <View
              testID='native-startup'
              class='flex-1 items-center justify-center bg-background p-10'
            >
              <View class='w-full max-w-2xl'>
                <Notice
                  message={startupMessage()}
                  error={!ready.loading() && !!ready.error()}
                  retry={ready.error() && !ready.loading() ? ready.refetch : undefined}
                />
              </View>
            </View>
            <If when={props.target === 'desktop'}>
              <Toaster />
            </If>
          </ErrorToasts.Provider>
        }
      >
        {() => {
          const owner = transport;
          return props.renderApp({
            updates: props.updates,
            logoMark: props.logoMark,
            subscribePlayerCommands: props.subscribePlayerCommands,
            subscribeFocus: props.subscribeFocus,
            onReady: () => {
              handedOff = !!owner;
            },
            onShutdown: owner
              ? (drained) => {
                void drained.finally(() => owner.close());
              }
              : undefined,
          });
        }}
      </If>
    </>
  );
}
