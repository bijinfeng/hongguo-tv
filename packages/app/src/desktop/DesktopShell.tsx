import { effect, type ImageAsset, platform, View } from 'nsh';
import { currentWindow, isAvailable } from 'nsh/desktop';
import { Toaster } from 'nsh-longbridge';
import { ErrorToasts, radius } from '../../../ui/src/index';
import { Pages } from './Pages';
import { Sidebar } from './Sidebar';
import { TITLE_BAR_HEIGHT, TitleBar } from './TitleBar';
import { Topbar } from './Topbar';

import type { Store } from '../store';
import type { Updates } from '../updates';

/** Linux's GTK client-side frame does not show a shadow on every desktop, and the Web host has no
 * window frame at all, so both draw the one-point edge. It takes no pointer events, leaving page
 * content and scrolling untouched. */
function WindowEdge() {
  return (
    <View
      testID='window-edge'
      class='border border-border'
      style={{
        position: 'fixed',
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        pointerEvents: 'none',
      }}
    />
  );
}

/** macOS and Windows keep the system frame and shadow; the other hosts draw their own boundary. */
const appDrawsEdge = platform.os === 'linux' || platform.os === 'web';

/**
 * Desktop and web outer frame: the window's title bar across the top, then the fixed rail beside
 * the scrolled content column. The rail and the content both start at the bar's edge, so the window
 * has one horizontal band instead of a bar stacked on a second one.
 */
export function DesktopShell(props: { store: Store; logoMark: ImageAsset; updates?: Updates }) {
  const window = isAvailable ? currentWindow() : undefined;
  /** The window is full screen: the system owns the whole display and there is no chrome to draw. */
  const fullScreen = () => window?.state()?.placement.mode === 'fullScreen';
  // Quiet watching asks a windowed player for the same bare picture that full screen gives.
  const quiet = () => props.store.playing() && !!props.store.settings.quietWatching();
  const cinema = () => props.store.playing() && (fullScreen() || quiet());
  /** Only a real window has controls and a drag region, so only it keeps the collapsed strip. */
  const bar = () => !fullScreen() && !(cinema() && !isAvailable);

  // GTK owns the frame, rounded corners and resize borders, though its CSD shadow is not visible
  // on every desktop. Its buttons cannot match the shared title bar, so only the buttons belong to
  // the app: keep the normal frame while asking NSH not to overlay its own controls. Set before the
  // first frame paints.
  if (platform.os === 'linux' && window) {
    effect(() =>
      window.set({
        titleBar: { style: 'hidden', height: TITLE_BAR_HEIGHT, controls: 'app' },
      })
    );
  }

  return (
    <ErrorToasts.Provider value={true}>
      {/* The shell owns the surface behind the window bar. In the cinema the bar keeps a transparent
          drag strip, so without this the strip showed the page `background` — a white 48-point band
          above a black picture in the light theme. */}
      <View class={`flex-1 flex-col ${cinema() ? 'bg-cinema' : 'bg-sidebar'}`}>
        {/* Full screen drops the bar outright; quiet watching keeps a transparent strip so a native
          window can still be dragged and the window's controls still work. A browser has neither,
          so it drops the row too rather than opening on a blank band above the picture. */}
        <If when={bar()}>
          <TitleBar collapsed={cinema()}>
            <Topbar store={props.store} logoMark={props.logoMark} />
          </TitleBar>
        </If>
        <View class='flex-1 flex-row min-h-0'>
          <If when={!cinema()}>
            <Sidebar store={props.store} updates={props.updates} />
          </If>
          <View
            testID='desktop-content'
            class={`flex-1 min-w-0 ${cinema() ? '' : 'overflow-hidden bg-background'}`}
            style={{ borderTopLeftRadius: cinema() ? undefined : radius('xl') }}
          >
            <Pages store={props.store} updates={props.updates} />
          </View>
        </View>
        {/* Linux's GTK frame shadow is not visible on every desktop and the Web host has no frame.
            Full screen owns the whole display. */}
        <If when={appDrawsEdge && !fullScreen()}>
          <WindowEdge />
        </If>
      </View>
      <Toaster />
    </ErrorToasts.Provider>
  );
}
