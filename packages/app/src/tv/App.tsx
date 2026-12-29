import { View } from 'nsh';
import { t } from 'nsh/i18n';
import { ErrorToasts, Notice } from '../../../ui/src/tv';
import { type AppProps, AppRoot } from '../shared/AppRoot';
import {
  NativeApp as NativeRoot,
  type NativeAppProps,
  type NativeStartupState,
  startupErrorText,
} from '../NativeApp';
import { resolveText } from '../i18n';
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

function Startup(props: { state: NativeStartupState }) {
  const message = () => {
    const error = props.state.error();
    return !props.state.loading() && error
      ? resolveText(startupErrorText(error))
      : t('startup.opening');
  };
  return (
    <ErrorToasts.Provider value={false}>
      <View testID='native-startup' class='flex-1 items-center justify-center bg-background p-10'>
        <View class='w-full max-w-2xl'>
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
