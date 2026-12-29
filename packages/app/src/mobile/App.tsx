import { View } from 'nsh';
import { t } from 'nsh/i18n';
import { ErrorToasts } from '../../../ui/src/index';
import { type AppProps, AppRoot } from '../shared/AppRoot';
import {
  NativeApp as NativeRoot,
  type NativeAppProps,
  type NativeStartupState,
  startupErrorText,
} from '../NativeApp';
import { resolveText } from '../i18n';
import { mobileColor, Notice } from '../../../ui/src/mobile';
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

function Startup(props: { state: NativeStartupState }) {
  const message = () => {
    const error = props.state.error();
    return !props.state.loading() && error
      ? resolveText(startupErrorText(error))
      : t('startup.opening');
  };
  return (
    <ErrorToasts.Provider value={false}>
      <View
        testID='native-startup'
        class='flex-1 items-center justify-center bg-background p-6 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]'
      >
        <View class='w-full'>
          <Notice
            message={message()}
            error={!props.state.loading() && !!props.state.error()}
            retry={props.state.error() && !props.state.loading() ? props.state.retry : undefined}
          />
        </View>
      </View>
    </ErrorToasts.Provider>
  );
}

export function NativeApp(props: NativeAppProps) {
  return (
    <NativeRoot
      {...props}
      renderStartup={(state) => <Startup state={state} />}
      renderApp={(app) => <App {...app} />}
    />
  );
}
