import { effect, type JSX, platform, token, View } from 'nsh';
import { TitleBar as NativeTitleBar } from 'nsh/base';
import { Icon } from 'nsh-icon';
import { Minus, Square, X } from 'nsh-icon-lucide';
import { currentWindow, isAvailable, titleBar } from 'nsh/desktop';
import { controlMetrics, space } from '../../../ui/src/index';
import { contentGutter, desktopSidebarGutter } from '../shell/ContentColumn';
import { TITLE_BAR_HEIGHT } from './title-bar-metrics';

export { TITLE_BAR_HEIGHT } from './title-bar-metrics';

/**
 * Linux keeps GTK's frame but not its window buttons: `titleBar.controls: "app"` hides the
 * overlay whose theme-owned size cannot match this bar, so the app draws the buttons. The NSH Web
 * host has no window of its own and draws the same row as Linux. Read at module load: the platform
 * does not change at runtime.
 */
const useCustomWindowControls = platform.os === 'linux' || platform.os === 'web';

/** Inline breathing room between the system's window controls and our own content. Read at call
 * time: `space` resolves through the current theme, so it must not be captured at module load. */
const controlGap = () => space('sm');

/**
 * Width the system's own window controls occupy on one side, as the platform reports it.
 * macOS puts traffic lights left and Windows puts caption buttons right; `titleBar()` returns 0
 * while the system title bar is visible, in full screen, and on the hosts that leave the bar to
 * the app (Linux and the Web host).
 */
function controlArea(side: 'left' | 'right'): number {
  if (!isAvailable) return 0;
  const area = titleBar();
  return side === 'left' ? area.left : area.right;
}

/** Reserved width the system's window controls take on one side, plus the gap after them. */
export function controlInset(side: 'left' | 'right'): number {
  if (!isAvailable) return 0;
  return controlArea(side) + controlGap();
}

/**
 * Padding the bar's content row adds on one side, inside any area the platform reserves there.
 * A side that carries the system's controls follows them by the short control gap. A free leading
 * side (Windows keeps its caption buttons trailing, Linux and the Web host draw the app's own
 * buttons there too) keeps the rail's own gutter instead, so the brand's mark starts on the same
 * axis as the navigation pills below it rather than a step inside it.
 */
const barGap = (side: 'left' | 'right') =>
  side === 'left' && controlArea('left') === 0 ? desktopSidebarGutter() : controlGap();

/** The hit area of one app window button: the official md control square, so a press is easier to
 * land than on GTK's overlay and the three never crowd each other. Read at call time. */
const windowButton = () => controlMetrics('md');

/** The app-drawn controls share one gap and one outer inset. */
const windowControlsGap = () => space('xs');
const windowControlsPadding = () => space('sm');

/** Width of the three app-drawn window buttons, including their internal spacing. */
const windowControlsWidth = () =>
  windowButton().height * 3 + windowControlsGap() * 2 + windowControlsPadding() * 2;

/**
 * Where the title bar's content row starts on one side. The browser fallback and app-drawn
 * controls add their own inner padding, while a native window reports the system controls' area.
 * Topbar uses this to line the search column up with the page below instead of the whole window.
 */
export function titleBarContentInset(side: 'left' | 'right'): number {
  if (useCustomWindowControls) {
    return side === 'left' ? barGap('left') : windowControlsWidth() + barGap('right');
  }
  if (!isAvailable) return contentGutter();
  return controlArea(side) + barGap(side);
}

/** One of the app's window buttons. The platform carries out the press through
 * `desktop={{ windowControl }}`; the view only supplies the hit area, icon and hover feedback.
 * `windowDrag: false` keeps the title bar's drag from swallowing the press, and the icon takes no
 * pointer events so the button itself is the hit target. */
function WindowButton(props: { control: 'minimize' | 'maximize' | 'close'; icon: string }) {
  const metrics = windowButton();
  const accent = () => (props.control === 'close' ? token('destructive') : token('sidebar-accent'));
  return (
    <View
      desktop={{ windowDrag: false, windowControl: props.control }}
      class='items-center justify-center'
      style={{ width: metrics.height, height: metrics.height, borderRadius: metrics.radius }}
      hoverStyle={{ backgroundColor: accent() }}
      activeStyle={{ backgroundColor: accent() }}
    >
      <Icon
        icon={props.icon}
        size={metrics.iconSize}
        class='text-sidebar-foreground'
        style={{ pointerEvents: 'none' }}
      />
    </View>
  );
}

/** The app's own minimize, maximize and close buttons, drawn where the platform's cannot be sized
 * to the shared title bar (Linux) or where there is no window to supply them (Web). */
function WindowControls() {
  return (
    <View
      testID='window-controls'
      class='flex-row items-center'
      style={{ gap: windowControlsGap(), paddingHorizontal: windowControlsPadding() }}
    >
      <WindowButton control='minimize' icon={Minus} />
      <WindowButton control='maximize' icon={Square} />
      <WindowButton control='close' icon={X} />
    </View>
  );
}

/**
 * The desktop window's title bar: one drag row across the window with the brand, page name, search
 * and account actions inside it. Content never draws the window's controls; it only steps aside
 * for them. On Linux the app draws the controls at the row's end while GTK keeps the frame.
 *
 * `collapsed` is the cinema and quiet-watching state, where the bar keeps a transparent drag strip
 * so the window can still be moved while only the window controls show.
 */
export function TitleBar(props: { children?: JSX.Element; collapsed?: boolean }) {
  if (platform.os === 'macos' && isAvailable) {
    const window = currentWindow();
    effect(() =>
      window.set({
        titleBar: {
          style: 'hidden',
          height: TITLE_BAR_HEIGHT,
          controlsOffset: { x: 16, y: 17 },
        },
      })
    );
  }

  // Linux and the Web host draw their own control row. Checked before `isAvailable`: a browser
  // reports no window, and a native window can still be opening, so choosing by window state
  // would keep the fallback forever.
  if (useCustomWindowControls) {
    return (
      <View
        desktop={{ windowDrag: true }}
        class='w-full flex-row items-center'
        style={{
          height: TITLE_BAR_HEIGHT,
          backgroundColor: props.collapsed ? undefined : token('sidebar'),
        }}
      >
        <View
          class={props.collapsed ? 'hidden' : 'flex-1 min-w-0'}
          style={{ paddingLeft: barGap('left'), paddingRight: barGap('right') }}
          disabled={props.collapsed}
          accessibilityElementsHidden={props.collapsed}
        >
          {props.children}
        </View>
        <WindowControls />
      </View>
    );
  }

  // A native window can still be opening here. Its TitleBar owns reactive control insets;
  // choosing the browser fallback from the initial window state would keep it forever.
  if (!isAvailable) {
    return (
      <View
        class='w-full flex-row items-center gap-3'
        style={{
          minHeight: TITLE_BAR_HEIGHT,
          height: TITLE_BAR_HEIGHT,
          // A browser has no native control area, so keep the normal page gutter.
          paddingLeft: contentGutter(),
          paddingRight: contentGutter(),
          backgroundColor: props.collapsed ? undefined : token('sidebar'),
        }}
      >
        <View
          class={props.collapsed ? 'hidden' : 'w-full'}
          disabled={props.collapsed}
          accessibilityElementsHidden={props.collapsed}
        >
          {props.children}
        </View>
      </View>
    );
  }

  return (
    <NativeTitleBar
      class='w-full flex-row items-center gap-3'
      style={{
        height: TITLE_BAR_HEIGHT,
        // The bar is part of the rail's chrome, not the page: same surface, no divider. A line
        // here would be the border-as-layering the design spec rules out, and it showed as a
        // hard rule across the window in the real host.
        backgroundColor: props.collapsed ? undefined : token('sidebar'),
      }}
    >
      <View
        class={props.collapsed ? 'hidden' : 'w-full'}
        style={{ paddingLeft: barGap('left'), paddingRight: barGap('right') }}
        disabled={props.collapsed}
        accessibilityElementsHidden={props.collapsed}
      >
        {props.children}
      </View>
    </NativeTitleBar>
  );
}
