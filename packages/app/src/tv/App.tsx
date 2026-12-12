import { View } from 'nsh';
import { AppRoot, type AppProps } from '../shared/AppRoot';
import { NativeApp as NativeRoot, type NativeAppProps } from '../NativeApp';
import { TvShell } from './TvShell';
import { tvNavigationPolicy } from './navigation';

export function App(props: AppProps) {
  return (
    <AppRoot
      {...props}
      target="tv"
      policy={tvNavigationPolicy}
      render={(store, updates) => (
        <View
          testID="app-tv"
          onTouchStartCapture={store.noteFocusIntent}
          class="flex-1 bg-background"
        >
          <TvShell store={store} logoMark={props.logoMark} updates={updates} />
        </View>
      )}
    />
  );
}

export function NativeApp(props: NativeAppProps) {
  return <NativeRoot {...props} target="tv" renderApp={(app) => <App {...app} />} />;
}
