import {
  fontScale,
  type ImageAsset,
  safeArea,
  Scroll,
  Text,
  View,
  type ViewStyle,
  windowSize,
} from 'nsh';
import { t } from 'nsh/i18n';
import { Progress } from 'nsh-ui';
import { ErrorToasts } from '../../../ui/src/index';
import { type AppProps, AppRoot } from '../shared/AppRoot';
import {
  NativeApp as NativeRoot,
  type NativeAppProps,
  type NativeStartupState,
  startupErrorText,
} from '../NativeApp';
import { resolveText } from '../i18n';
import {
  ContentArrival,
  DelayedReveal,
  MobileBrand,
  MobileButton,
  mobileColor,
  MobileText,
  mobileTextStyle,
  StatusArrival,
} from '../../../ui/src/mobile';
import { MobileShell } from './shell';
import { createMobileStore } from './navigation';
import { MobilePresentationContext } from './presentation';

export function App(props: AppProps) {
  return (
    <AppRoot
      {...props}
      createStore={createMobileStore}
      render={(store, updates) => (
        <MobilePresentationContext.Provider value={store.presentation}>
          <View
            testID='app-mobile'
            onTouchStartCapture={store.noteFocusIntent}
            class='flex-1 min-h-0 bg-background pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)]'
            style={{ backgroundColor: store.playing() ? mobileColor('cinema') : undefined }}
          >
            <MobileShell store={store} updates={updates} />
          </View>
        </MobilePresentationContext.Provider>
      )}
    />
  );
}

const MOBILE_LAUNCH_MARK = 64;
const MOBILE_LAUNCH_BRAND_GAP = 14;
const MOBILE_LAUNCH_WORDMARK_LINE = 36;
const MOBILE_LAUNCH_STATUS_GAP = 24;
const MOBILE_LAUNCH_STATUS_LINE = 23;
const MOBILE_LAUNCH_RAIL_INSET = 24;
const MOBILE_LAUNCH_RAIL_HEIGHT = 2;
const MOBILE_LAUNCH_BOTTOM_CLEARANCE = 64;
const MOBILE_LAUNCH_ERROR_WIDTH = 420;

function Startup(props: { state: NativeStartupState; logoMark: ImageAsset }) {
  const loading = () => props.state.loading();
  const failed = () => !loading() && !!props.state.error();
  const errorMessage = () =>
    failed() ? resolveText(startupErrorText(props.state.error())) : undefined;
  const statusState = () => loading() ? 'loading' : `error:${errorMessage() ?? ''}`;
  // Keep the brand anchored at the loading composition's center while error copy grows below it.
  const contentStyle = (): ViewStyle => {
    const area = safeArea();
    const size = windowSize();
    const scale = fontScale();
    const launchHeight = MOBILE_LAUNCH_MARK + MOBILE_LAUNCH_BRAND_GAP
      + MOBILE_LAUNCH_WORDMARK_LINE * scale
      + MOBILE_LAUNCH_STATUS_GAP
      + MOBILE_LAUNCH_STATUS_LINE * scale;
    const safeHeight = Math.max(0, size.height - area.top - area.bottom);
    const top = area.top + Math.max(24, (safeHeight - launchHeight) / 2);
    return {
      flexGrow: 1,
      alignItems: 'center',
      paddingTop: top,
      paddingBottom: area.bottom + MOBILE_LAUNCH_BOTTOM_CLEARANCE,
      paddingLeft: area.left + MOBILE_LAUNCH_RAIL_INSET,
      paddingRight: area.right + MOBILE_LAUNCH_RAIL_INSET,
    };
  };
  const railStyle = (): ViewStyle => {
    const area = safeArea();
    return {
      left: area.left + MOBILE_LAUNCH_RAIL_INSET,
      right: area.right + MOBILE_LAUNCH_RAIL_INSET,
      bottom: area.bottom + MOBILE_LAUNCH_RAIL_INSET,
    };
  };
  return (
    <ErrorToasts.Provider value={false}>
      <View
        testID='native-startup'
        class='flex-1 min-h-0 bg-background'
        accessible={loading()}
        accessibilityLabel={loading() ? t('startup.opening') : undefined}
        accessibilityState={{ busy: loading() }}
      >
        <Scroll
          testID='native-startup-scroll'
          class='flex-1 min-h-0'
          contentStyle={contentStyle()}
        >
          <ContentArrival class='w-full items-center'>
            <MobileBrand
              name='红果短剧'
              mark={props.logoMark}
              size='launch'
              orientation='stack'
              testID='native-startup-brand'
            />
            <View class='w-full items-center' style={{ marginTop: MOBILE_LAUNCH_STATUS_GAP }}>
              <StatusArrival state={statusState()} class='w-full items-center'>
                <If when={loading()}>
                  <MobileText
                    role='body'
                    tone='muted'
                    align='center'
                    testID='native-startup-status'
                  >
                    {t('startup.opening')}
                  </MobileText>
                </If>
                <If when={failed()}>
                  <View
                    class='items-center'
                    style={{
                      width: '100%',
                      maxWidth: MOBILE_LAUNCH_ERROR_WIDTH,
                      gap: 16,
                    }}
                  >
                    <Text
                      role='alert'
                      testID='native-startup-error'
                      style={{
                        ...mobileTextStyle('body'),
                        color: mobileColor('destructive'),
                        textAlign: 'center',
                      }}
                    >
                      {errorMessage()}
                    </Text>
                    <MobileButton
                      label={t('ui.action.retry')}
                      onPress={props.state.retry}
                      variant='accent'
                      size='lg'
                      testID='native-startup-retry'
                      style={{ minWidth: 160 }}
                    />
                  </View>
                </If>
              </StatusArrival>
            </View>
          </ContentArrival>
        </Scroll>
        <If when={loading()}>
          <DelayedReveal
            active={loading()}
            testID='native-startup-progress'
            class='absolute'
            style={railStyle()}
          >
            <Progress
              indeterminate
              accessibilityLabel={t('startup.opening')}
              trackStyle={{
                height: MOBILE_LAUNCH_RAIL_HEIGHT,
                backgroundColor: mobileColor('divider-subtle'),
              }}
              indicatorStyle={{ backgroundColor: mobileColor('primary') }}
            />
          </DelayedReveal>
        </If>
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
