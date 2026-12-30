import { cleanup, effect, type ImageAsset, Text, token, View, type ViewRef } from 'nsh';
import { t } from 'nsh/i18n';
import { Button, Progress } from 'nsh-ui';
import {
  ContentArrival,
  DelayedReveal,
  ErrorToasts,
  Logo,
  SafeFrame,
  StatusArrival,
  textLineHeight,
  textSize,
  textWeight,
  tvFocusClass,
  tvSpace,
  UiText,
} from '../../../ui/src/tv';
import { type AppProps, AppRoot } from '../shared/AppRoot';
import {
  NativeApp as NativeRoot,
  type NativeAppProps,
  type NativeStartupState,
  startupErrorText,
} from '../NativeApp';
import { resolveText } from '../i18n';
import { tvInsets } from './layout';
import { TvShell } from './TvShell';
import { createTvStore } from './navigation';
import { TvPresentationContext } from './presentation';

export function App(props: AppProps) {
  return (
    <AppRoot
      {...props}
      createStore={createTvStore}
      render={(store, updates) => (
        <TvPresentationContext.Provider value={store.presentation}>
          <View
            testID='app-tv'
            onTouchStartCapture={store.noteFocusIntent}
            class='flex-1 bg-background'
          >
            <TvShell store={store} logoMark={props.logoMark} updates={updates} />
          </View>
        </TvPresentationContext.Provider>
      )}
    />
  );
}

const TV_LAUNCH_RAIL_WIDTH = 240;
const TV_LAUNCH_RAIL_HEIGHT = 2;
const TV_LAUNCH_ERROR_WIDTH = 560;

function Startup(props: { state: NativeStartupState; logoMark: ImageAsset }) {
  let retryRef: ViewRef | undefined;
  let frame = 0;
  let disposed = false;
  const loading = () => props.state.loading();
  const failed = () => !loading() && !!props.state.error();
  const errorMessage = () =>
    failed() ? resolveText(startupErrorText(props.state.error())) : undefined;
  const statusState = () => loading() ? 'loading' : `error:${errorMessage() ?? ''}`;
  // Reserve the loading status height so the brand lockup keeps its exact position on failure.
  const statusHeight = () => textLineHeight('body') + tvSpace('control') + TV_LAUNCH_RAIL_HEIGHT;
  cleanup(() => {
    disposed = true;
    cancelAnimationFrame(frame);
  });
  effect(() => {
    const isFailed = failed();
    cancelAnimationFrame(frame);
    if (!isFailed) {
      retryRef?.blur();
      return;
    }
    frame = requestAnimationFrame(() => {
      if (!disposed) retryRef?.focus();
    });
  });
  return (
    <ErrorToasts.Provider value={false}>
      <View
        testID='native-startup'
        class='flex-1 bg-background'
        accessible={loading()}
        accessibilityLabel={loading() ? t('startup.opening') : undefined}
        accessibilityState={{ busy: loading() }}
      >
        <SafeFrame insets={tvInsets()}>
          <View class='flex-1 min-h-0 w-full items-center justify-center'>
            <ContentArrival class='w-full items-center'>
              <Logo mark={props.logoMark} size='launch' testID='native-startup-logo' />
              <View
                style={{
                  width: TV_LAUNCH_RAIL_WIDTH,
                  height: 1,
                  marginTop: tvSpace('page'),
                  backgroundColor: token('divider-subtle'),
                }}
              />
              <View
                class='items-center'
                style={{
                  width: '100%',
                  maxWidth: TV_LAUNCH_ERROR_WIDTH,
                  height: statusHeight(),
                  marginTop: tvSpace('heading'),
                }}
              >
                <StatusArrival state={statusState()} class='w-full items-center'>
                  <If when={loading()}>
                    <UiText role='body' tone='muted' align='center' testID='native-startup-status'>
                      {t('startup.opening')}
                    </UiText>
                    <DelayedReveal
                      active={loading()}
                      testID='native-startup-progress'
                      style={{
                        width: TV_LAUNCH_RAIL_WIDTH,
                        marginTop: tvSpace('control'),
                      }}
                    >
                      <Progress
                        indeterminate
                        accessibilityLabel={t('startup.opening')}
                        trackStyle={{
                          height: TV_LAUNCH_RAIL_HEIGHT,
                          backgroundColor: token('divider-subtle'),
                        }}
                        indicatorStyle={{ backgroundColor: token('brand') }}
                      />
                    </DelayedReveal>
                  </If>
                  <If when={failed()}>
                    <View class='w-full items-center' style={{ gap: tvSpace('control') }}>
                      <Text
                        role='alert'
                        testID='native-startup-error'
                        style={{
                          fontSize: textSize('body'),
                          lineHeight: textLineHeight('body'),
                          fontWeight: textWeight('body'),
                          color: token('destructive'),
                          textAlign: 'center',
                        }}
                      >
                        {errorMessage()}
                      </Text>
                      <Button
                        ref={(ref) => {
                          retryRef = ref;
                        }}
                        variant='default'
                        size='lg'
                        class={tvFocusClass('primary')}
                        testID='native-startup-retry'
                        accessibilityLabel={t('ui.action.retry')}
                        onPress={() => {
                          retryRef?.blur();
                          props.state.retry();
                        }}
                      >
                        {t('ui.action.retry')}
                      </Button>
                    </View>
                  </If>
                </StatusArrival>
              </View>
            </ContentArrival>
          </View>
        </SafeFrame>
      </View>
    </ErrorToasts.Provider>
  );
}

export function NativeApp(props: NativeAppProps) {
  return (
    <NativeRoot
      {...props}
      renderStartup={(state) => <Startup state={state} logoMark={props.logoMark} />}
      renderApp={(app) => <App {...app} />}
    />
  );
}
