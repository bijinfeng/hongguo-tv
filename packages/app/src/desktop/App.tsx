import { View } from 'nsh';
import { t } from 'nsh/i18n';
import { Toaster } from 'nsh-ui';
import { ErrorToasts, Notice } from '../../../ui/src/desktop';
import { type AppProps, AppRoot } from '../shared/AppRoot';
import {
  NativeApp as NativeRoot,
  type NativeAppProps,
  type NativeStartupState,
  startupErrorText,
} from '../NativeApp';
import { resolveText } from '../i18n';
import { DesktopShell } from './DesktopShell';
import { createDesktopStore } from './navigation';
import { DesktopPresentationContext } from './presentation';

export function App(props: AppProps) {
  return (
    <AppRoot
      {...props}
      createStore={createDesktopStore}
      render={(store, updates) => (
        <DesktopPresentationContext.Provider value={store.presentation}>
          <View
            testID='app-desktop'
            onTouchStartCapture={store.noteFocusIntent}
            class='flex-1 bg-background pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]'
          >
            <DesktopShell store={store} logoMark={props.logoMark} updates={updates} />
          </View>
        </DesktopPresentationContext.Provider>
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
    <ErrorToasts.Provider value={true}>
      <View testID='native-startup' class='flex-1 items-center justify-center bg-background p-10'>
        <View class='w-full max-w-2xl'>
          <Notice
            message={message()}
            error={!props.state.loading() && !!props.state.error()}
            retry={props.state.error() && !props.state.loading() ? props.state.retry : undefined}
          />
        </View>
      </View>
      <Toaster />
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
