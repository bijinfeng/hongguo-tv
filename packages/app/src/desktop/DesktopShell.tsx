import { effect, platform, View, type ImageAsset, type ViewStyle } from 'nsh';
import { currentWindow, isAvailable, type ResizeEdge } from 'nsh/desktop';
import { Toaster } from 'nsh-longbridge';
import { ErrorToasts, radius } from '@hongguo/ui';
import { Pages } from './Pages';
import { Sidebar } from './Sidebar';
import { TitleBar } from './TitleBar';
import { Topbar } from './Topbar';

import type { Store } from '../store';
import type { Updates } from '../updates';

/** GTK's window controls cannot be sized to the shared title bar, so on Linux the window
 * is made frameless and the app draws its own controls and resize edges. Elsewhere the platform's
 * frame and controls are kept. Read at module load: the platform does not change. */
const frameless = platform.os === 'linux';
/** Linux owns the whole frame, and the Web host has no window at all. Both need the app to draw the
 * window's visible edge; macOS and Windows keep the system frame, shadow and rounded corners. */
const appOwnsFrame = frameless || platform.os === 'web';

/** Thickness of the window's resize edges, in points. */
const RESIZE_EDGE = 8;
/** Size of the corner resize hit areas, in points (larger than the edge for diagonal grabs). */
const RESIZE_CORNER = 12;

/** One transparent resize handle at an edge or corner of a frameless window. `position: fixed`
 * lays it in the window root and mounts it above the content, so a press at the very edge starts
 * the resize instead of reaching a view under it. */
function ResizeHandle(props: { edge: ResizeEdge; style: ViewStyle }) {
  return (
    <View
      testID={`window-resize-${props.edge}`}
      desktop={{ windowResize: props.edge }}
      style={{ position: 'fixed', ...props.style }}
    />
  );
}

/** The eight resize handles of a frameless window: four edges and four corners. Rendered above the
 * content at the very edges, where they do not steal clicks from the page. */
function ResizeHandles() {
  const edge = RESIZE_EDGE;
  const corner = RESIZE_CORNER;
  return (
    <>
      <ResizeHandle edge="top" style={{ top: 0, left: 0, right: 0, height: edge }} />
      <ResizeHandle edge="bottom" style={{ bottom: 0, left: 0, right: 0, height: edge }} />
      <ResizeHandle edge="left" style={{ top: 0, bottom: 0, left: 0, width: edge }} />
      <ResizeHandle edge="right" style={{ top: 0, bottom: 0, right: 0, width: edge }} />
      <ResizeHandle edge="topLeft" style={{ top: 0, left: 0, width: corner, height: corner }} />
      <ResizeHandle edge="topRight" style={{ top: 0, right: 0, width: corner, height: corner }} />
      <ResizeHandle
        edge="bottomLeft"
        style={{ bottom: 0, left: 0, width: corner, height: corner }}
      />
      <ResizeHandle
        edge="bottomRight"
        style={{ bottom: 0, right: 0, width: corner, height: corner }}
      />
    </>
  );
}

/** The one-point edge of a window whose frame the app owns. Linux's `frame: "none"` drops GTK's
 * CSD shadow and corners, and the Web host has no window; the border keeps the surface from
 * disappearing into a light desktop. It takes no pointer events, so resize handles and page
 * content keep every press. */
function WindowEdge() {
  return (
    <View
      testID="window-edge"
      class="border border-border"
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

  // Linux draws its own title bar buttons (TitleBar) and resize edges, so the window must carry
  // no system chrome. `frame: "none"` drops the frame, but NSH still overlays GTK's window
  // controls whenever `titleBar.style` is "hidden" — it adds them in `chrome::apply_title_bar`
  // without looking at the frame, so a hidden title bar and a frameless window overlap. Report the
  // title bar as the system's (the default) instead: NSH then removes that overlay, while
  // `frame: "none"` keeps the window undecorated, so the app's own bar is the only chrome. Set
  // before the first frame paints: the window is hidden until then, so no native chrome flashes.
  // When NSH ships `titleBar.controls: "app"` (longbridge/nsh#5412), keep the frame and hidden
  // title bar again, remove this effect, the app-drawn resize handles and the window edge, and let
  // GTK's CSD supply the shadow, rounded corners and resize borders.
  if (frameless && window) {
    effect(() => window.set({ frame: 'none', titleBar: { style: 'default' } }));
  }

  return (
    <ErrorToasts.Provider value={true}>
      // The shell owns the surface behind the window bar. In the cinema the bar keeps a transparent
      // drag strip, so without this the strip showed the page `background` — a white 48-point band
      // above a black picture in the light theme.
      <View class={`flex-1 flex-col ${cinema() ? 'bg-cinema' : 'bg-sidebar'}`}>
        {/* Full screen drops the bar outright; quiet watching keeps a transparent strip so a native
          window can still be dragged and the window's controls still work. A browser has neither,
          so it drops the row too rather than opening on a blank band above the picture. */}
        <If when={bar()}>
          <TitleBar collapsed={cinema()}>
            <Topbar store={props.store} logoMark={props.logoMark} />
          </TitleBar>
        </If>
        <View class="flex-1 flex-row min-h-0">
          <If when={!cinema()}>
            <Sidebar store={props.store} updates={props.updates} />
          </If>
          <View
            testID="desktop-content"
            class={`flex-1 min-w-0 ${cinema() ? '' : 'overflow-hidden bg-background'}`}
            style={{ borderTopLeftRadius: cinema() ? undefined : radius('xl') }}
          >
            <Pages store={props.store} updates={props.updates} />
          </View>
        </View>
        {/* A frameless window has no system resize borders, so the app supplies its own. Full
          screen owns the whole display and needs none. */}
        <If when={frameless && !fullScreen()}>
          <ResizeHandles />
        </If>
        {/* The app-owned frame needs an edge because Linux's frameless window has no CSD shadow
          and the Web host has no window frame. Full screen owns the display. */}
        <If when={appOwnsFrame && !fullScreen()}>
          <WindowEdge />
        </If>
      </View>
      <Toaster placement="bottomRight" />
    </ErrorToasts.Provider>
  );
}
