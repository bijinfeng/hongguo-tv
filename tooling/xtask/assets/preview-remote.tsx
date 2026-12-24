import { host, signal, Text, View, windowSize } from 'nsh';
import { Icon } from 'nsh-icon';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CornerUpLeft,
  FastForward,
  Play,
  RadioReceiver,
  Rewind,
  SkipForward,
  X,
} from 'nsh-icon-lucide';

type RemoteAction =
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | 'ok'
  | 'back'
  | 'rewind'
  | 'forward'
  | 'toggle'
  | 'next'
  | 'focus';

const colors = {
  ink: '#f4f0e8',
  subtle: '#aeb9c2',
  accent: '#ff7a1a',
  accentLight: '#ffb067',
  accentText: '#1c1106',
  bodyTop: '#27313a',
  bodyBottom: '#0f1418',
  bodyBorder: '#3a4753',
  well: '#0b1014',
  wellBorder: '#2a343d',
  key: '#202a32',
  keyHover: '#2c3842',
  keyActive: '#3a4a57',
  keyBorder: '#3a4854',
  keyShadow: '#0a0e12',
  close: '#1b232a',
  closeHover: '#28333c',
  closeActive: '#33414d',
  reopen: '#171e24',
  reopenHover: '#212c35',
  reopenActive: '#2b3844',
} as const;

const focusRing = {
  outlineWidth: 2,
  outlineColor: colors.accentLight,
  outlineOffset: 2,
} as const;

function send(action: RemoteAction) {
  try {
    host.post('preview.remote', action);
  } catch {
    // The preview host owns the transport; a closed host simply leaves the press inert.
  }
}

function RemoteKey(props: {
  action: RemoteAction;
  label: string;
  children: any;
  style?: any;
  testID?: string;
}) {
  return (
    <View
      role='button'
      focusable
      accessibilityLabel={props.label}
      testID={props.testID}
      onPress={() => send(props.action)}
      style={props.style}
      hoverStyle={{ backgroundColor: colors.keyHover }}
      activeStyle={{ backgroundColor: colors.keyActive, translate: '0 1px' }}
      focusVisibleStyle={focusRing}
    >
      {props.children}
    </View>
  );
}

/** An independent TV remote for the Web preview, not themed by product appearance. */
export function PreviewRemote() {
  const open = signal(true);
  const compact = () => windowSize().height < 520 || windowSize().width < 560;
  const dims = () => ({
    bodyWidth: compact() ? 204 : 236,
    padding: compact() ? 12 : 16,
    gap: compact() ? 10 : 12,
    dpad: compact() ? 148 : 176,
    dpadInset: compact() ? 8 : 10,
    dpadGap: compact() ? 39 : 46,
    dpadLong: compact() ? 40 : 48,
    ok: compact() ? 54 : 64,
    keyRadius: compact() ? 12 : 15,
    mediaWidth: compact() ? 37 : 44,
    mediaHeight: compact() ? 40 : 46,
    mediaGap: compact() ? 6 : 8,
    mediaIcon: compact() ? 14 : 16,
    mediaText: compact() ? 8 : 9,
    backHeight: compact() ? 38 : 44,
    backRadius: compact() ? 13 : 15,
    arrowIcon: compact() ? 18 : 22,
    okText: compact() ? 13 : 15,
    title: compact() ? 12 : 13,
    subtitle: compact() ? 9 : 10,
    close: compact() ? 26 : 28,
    reopenWidth: compact() ? 100 : 108,
  });
  const dpadStart = () => (dims().dpad - dims().ok) / 2;
  const innerWidth = () => dims().bodyWidth - dims().padding * 2;

  return (
    <View
      testID='preview-remote'
      style={{
        position: 'absolute',
        right: 18,
        bottom: 18,
        zIndex: 1200,
        width: open() ? dims().bodyWidth : dims().reopenWidth,
        alignItems: 'flex-end',
        pointerEvents: 'box-none',
      }}
    >
      <If when={open()}>
        <View
          style={{
            width: dims().bodyWidth,
            padding: dims().padding,
            gap: dims().gap,
            borderRadius: compact() ? 26 : 30,
            backgroundColor: '#151b20',
            backgroundImage: `linear-gradient(155deg, ${colors.bodyTop} 0%, #171e24 42%, ${colors.bodyBottom} 100%)`,
            borderWidth: 1,
            borderColor: colors.bodyBorder,
            boxShadow: [
              { x: 0, y: 18, blur: 38, spread: -8, color: 'rgba(0, 0, 0, 0.6)' },
              { x: 0, y: 4, blur: 10, color: 'rgba(0, 0, 0, 0.38)' },
              { x: 0, y: 1, blur: 0, color: 'rgba(255, 255, 255, 0.10)', inset: true },
              { x: 0, y: -1, blur: 0, color: 'rgba(0, 0, 0, 0.5)', inset: true },
            ],
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View
              style={{
                width: 8,
                height: 8,
                borderRadius: 4,
                backgroundColor: colors.accent,
                boxShadow: [
                  { x: 0, y: 1, blur: 2, color: 'rgba(0, 0, 0, 0.55)' },
                  { x: 0, y: 1, blur: 0, color: 'rgba(255, 255, 255, 0.35)', inset: true },
                ],
              }}
            />
            <View style={{ flexGrow: 1, flexShrink: 1, gap: 2 }}>
              <Text style={{ fontSize: dims().title, fontWeight: 700, color: colors.ink, lineHeight: 16 }}>
                TV 遥控器
              </Text>
              <Text style={{ fontSize: dims().subtitle, color: colors.subtle, lineHeight: 13 }}>
                控制预览中的 TV
              </Text>
            </View>
            <View
              role='button'
              focusable
              testID='preview-remote-close'
              accessibilityLabel='关闭遥控器'
              onPress={() => {
                open.set(false);
                send('focus');
              }}
              style={{
                width: dims().close,
                height: dims().close,
                borderRadius: dims().close / 2,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: colors.close,
                borderWidth: 1,
                borderColor: colors.keyBorder,
                cursor: 'pointer',
                transitionProperty: 'background-color',
                transitionDuration: 120,
                boxShadow: [{ x: 0, y: 1, blur: 1, color: 'rgba(0, 0, 0, 0.45)' }],
              }}
              hoverStyle={{ backgroundColor: colors.closeHover }}
              activeStyle={{ backgroundColor: colors.closeActive }}
              focusVisibleStyle={focusRing}
            >
              <Icon icon={X} size={compact() ? 13 : 14} style={{ color: '#c8d0d7' }} />
            </View>
          </View>

          <View
            style={{
              width: dims().dpad,
              height: dims().dpad,
              borderRadius: dims().dpad / 2,
              alignSelf: 'center',
              backgroundColor: colors.well,
              borderWidth: 1,
              borderColor: colors.wellBorder,
              boxShadow: [
                { x: 0, y: 2, blur: 5, color: 'rgba(0, 0, 0, 0.65)', inset: true },
                { x: 0, y: -1, blur: 0, color: 'rgba(255, 255, 255, 0.05)', inset: true },
              ],
            }}
          >
            <RemoteKey
              action='up'
              label='上'
              testID='preview-remote-up'
              style={{
                position: 'absolute',
                left: (dims().dpad - dims().dpadLong) / 2,
                top: dims().dpadInset,
                width: dims().dpadLong,
                height: dims().dpadGap,
                borderRadius: dims().keyRadius,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: colors.key,
                borderWidth: 1,
                borderColor: colors.keyBorder,
                cursor: 'pointer',
                transitionProperty: 'background-color, translate',
                transitionDuration: 120,
                boxShadow: [
                  { x: 0, y: 2, blur: 0, color: colors.keyShadow },
                  { x: 0, y: 1, blur: 0, color: 'rgba(255, 255, 255, 0.08)', inset: true },
                ],
              }}
            >
              <Icon icon={ChevronUp} size={dims().arrowIcon} style={{ color: colors.ink }} />
            </RemoteKey>
            <RemoteKey
              action='down'
              label='下'
              testID='preview-remote-down'
              style={{
                position: 'absolute',
                left: (dims().dpad - dims().dpadLong) / 2,
                top: dpadStart() + dims().ok,
                width: dims().dpadLong,
                height: dims().dpadGap,
                borderRadius: dims().keyRadius,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: colors.key,
                borderWidth: 1,
                borderColor: colors.keyBorder,
                cursor: 'pointer',
                transitionProperty: 'background-color, translate',
                transitionDuration: 120,
                boxShadow: [
                  { x: 0, y: 2, blur: 0, color: colors.keyShadow },
                  { x: 0, y: 1, blur: 0, color: 'rgba(255, 255, 255, 0.08)', inset: true },
                ],
              }}
            >
              <Icon icon={ChevronDown} size={dims().arrowIcon} style={{ color: colors.ink }} />
            </RemoteKey>
            <RemoteKey
              action='left'
              label='左'
              testID='preview-remote-left'
              style={{
                position: 'absolute',
                left: dims().dpadInset,
                top: (dims().dpad - dims().dpadLong) / 2,
                width: dims().dpadGap,
                height: dims().dpadLong,
                borderRadius: dims().keyRadius,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: colors.key,
                borderWidth: 1,
                borderColor: colors.keyBorder,
                cursor: 'pointer',
                transitionProperty: 'background-color, translate',
                transitionDuration: 120,
                boxShadow: [
                  { x: 0, y: 2, blur: 0, color: colors.keyShadow },
                  { x: 0, y: 1, blur: 0, color: 'rgba(255, 255, 255, 0.08)', inset: true },
                ],
              }}
            >
              <Icon icon={ChevronLeft} size={dims().arrowIcon} style={{ color: colors.ink }} />
            </RemoteKey>
            <RemoteKey
              action='right'
              label='右'
              testID='preview-remote-right'
              style={{
                position: 'absolute',
                left: dpadStart() + dims().ok,
                top: (dims().dpad - dims().dpadLong) / 2,
                width: dims().dpadGap,
                height: dims().dpadLong,
                borderRadius: dims().keyRadius,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: colors.key,
                borderWidth: 1,
                borderColor: colors.keyBorder,
                cursor: 'pointer',
                transitionProperty: 'background-color, translate',
                transitionDuration: 120,
                boxShadow: [
                  { x: 0, y: 2, blur: 0, color: colors.keyShadow },
                  { x: 0, y: 1, blur: 0, color: 'rgba(255, 255, 255, 0.08)', inset: true },
                ],
              }}
            >
              <Icon icon={ChevronRight} size={dims().arrowIcon} style={{ color: colors.ink }} />
            </RemoteKey>
            <RemoteKey
              action='ok'
              label='确定'
              testID='preview-remote-ok'
              style={{
                position: 'absolute',
                left: dpadStart(),
                top: dpadStart(),
                width: dims().ok,
                height: dims().ok,
                borderRadius: dims().ok / 2,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: colors.accent,
                borderWidth: 1,
                borderColor: colors.accentLight,
                cursor: 'pointer',
                transitionProperty: 'background-color, translate',
                transitionDuration: 120,
                boxShadow: [
                  { x: 0, y: 3, blur: 0, color: '#a84900' },
                  { x: 0, y: 6, blur: 12, spread: -2, color: 'rgba(0, 0, 0, 0.5)' },
                  { x: 0, y: 1, blur: 0, color: 'rgba(255, 255, 255, 0.35)', inset: true },
                ],
              }}
            >
              <Text
                style={{
                  fontSize: dims().okText,
                  fontWeight: 800,
                  lineHeight: compact() ? 16 : 18,
                  color: colors.accentText,
                }}
              >
                OK
              </Text>
            </RemoteKey>
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: dims().mediaGap }}>
            <RemoteKey
              action='rewind'
              label='后退'
              testID='preview-remote-rewind'
              style={{
                width: dims().mediaWidth,
                height: dims().mediaHeight,
                borderRadius: 13,
                alignItems: 'center',
                justifyContent: 'center',
                gap: 3,
                backgroundColor: colors.key,
                borderWidth: 1,
                borderColor: colors.keyBorder,
                cursor: 'pointer',
                transitionProperty: 'background-color, translate',
                transitionDuration: 120,
                boxShadow: [
                  { x: 0, y: 2, blur: 0, color: colors.keyShadow },
                  { x: 0, y: 1, blur: 0, color: 'rgba(255, 255, 255, 0.06)', inset: true },
                ],
              }}
            >
              <Icon icon={Rewind} size={dims().mediaIcon} style={{ color: colors.ink }} />
              <Text style={{ fontSize: dims().mediaText, color: colors.subtle, lineHeight: 10 }}>后退</Text>
            </RemoteKey>
            <RemoteKey
              action='toggle'
              label='播放 / 暂停'
              testID='preview-remote-toggle'
              style={{
                width: dims().mediaWidth,
                height: dims().mediaHeight,
                borderRadius: 13,
                alignItems: 'center',
                justifyContent: 'center',
                gap: 3,
                backgroundColor: colors.key,
                borderWidth: 1,
                borderColor: colors.keyBorder,
                cursor: 'pointer',
                transitionProperty: 'background-color, translate',
                transitionDuration: 120,
                boxShadow: [
                  { x: 0, y: 2, blur: 0, color: colors.keyShadow },
                  { x: 0, y: 1, blur: 0, color: 'rgba(255, 255, 255, 0.06)', inset: true },
                ],
              }}
            >
              <Icon icon={Play} size={dims().mediaIcon} style={{ color: colors.ink }} />
              <Text style={{ fontSize: dims().mediaText, color: colors.subtle, lineHeight: 10 }}>播放</Text>
            </RemoteKey>
            <RemoteKey
              action='forward'
              label='前进'
              testID='preview-remote-forward'
              style={{
                width: dims().mediaWidth,
                height: dims().mediaHeight,
                borderRadius: 13,
                alignItems: 'center',
                justifyContent: 'center',
                gap: 3,
                backgroundColor: colors.key,
                borderWidth: 1,
                borderColor: colors.keyBorder,
                cursor: 'pointer',
                transitionProperty: 'background-color, translate',
                transitionDuration: 120,
                boxShadow: [
                  { x: 0, y: 2, blur: 0, color: colors.keyShadow },
                  { x: 0, y: 1, blur: 0, color: 'rgba(255, 255, 255, 0.06)', inset: true },
                ],
              }}
            >
              <Icon icon={FastForward} size={dims().mediaIcon} style={{ color: colors.ink }} />
              <Text style={{ fontSize: dims().mediaText, color: colors.subtle, lineHeight: 10 }}>前进</Text>
            </RemoteKey>
            <RemoteKey
              action='next'
              label='下一集'
              testID='preview-remote-next'
              style={{
                width: dims().mediaWidth,
                height: dims().mediaHeight,
                borderRadius: 13,
                alignItems: 'center',
                justifyContent: 'center',
                gap: 3,
                backgroundColor: colors.key,
                borderWidth: 1,
                borderColor: colors.keyBorder,
                cursor: 'pointer',
                transitionProperty: 'background-color, translate',
                transitionDuration: 120,
                boxShadow: [
                  { x: 0, y: 2, blur: 0, color: colors.keyShadow },
                  { x: 0, y: 1, blur: 0, color: 'rgba(255, 255, 255, 0.06)', inset: true },
                ],
              }}
            >
              <Icon icon={SkipForward} size={dims().mediaIcon} style={{ color: colors.ink }} />
              <Text style={{ fontSize: dims().mediaText, color: colors.subtle, lineHeight: 10 }}>下一集</Text>
            </RemoteKey>
          </View>

          <RemoteKey
            action='back'
            label='返回'
            testID='preview-remote-back'
            style={{
              width: innerWidth(),
              height: dims().backHeight,
              borderRadius: dims().backRadius,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              backgroundColor: '#1c252c',
              borderWidth: 1,
              borderColor: colors.keyBorder,
              cursor: 'pointer',
              transitionProperty: 'background-color, translate',
              transitionDuration: 120,
              boxShadow: [
                { x: 0, y: 2, blur: 0, color: colors.keyShadow },
                { x: 0, y: 1, blur: 0, color: 'rgba(255, 255, 255, 0.06)', inset: true },
              ],
            }}
          >
            <Icon icon={CornerUpLeft} size={compact() ? 15 : 16} style={{ color: colors.ink }} />
            <Text style={{ fontSize: compact() ? 11 : 12, fontWeight: 600, color: colors.ink, lineHeight: 16 }}>
              返回
            </Text>
          </RemoteKey>
        </View>
      </If>
      <If when={!open()}>
        <View
          role='button'
          focusable
          testID='preview-remote-open'
          accessibilityLabel='打开遥控器'
          onPress={() => {
            open.set(true);
            send('focus');
          }}
          style={{
            width: dims().reopenWidth,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            paddingVertical: compact() ? 9 : 10,
            paddingHorizontal: 12,
            borderRadius: compact() ? 15 : 16,
            backgroundColor: colors.reopen,
            borderWidth: 1,
            borderColor: colors.bodyBorder,
            cursor: 'pointer',
            transitionProperty: 'background-color, translate',
            transitionDuration: 120,
            boxShadow: [
              { x: 0, y: 8, blur: 22, spread: -4, color: 'rgba(0, 0, 0, 0.55)' },
              { x: 0, y: 1, blur: 0, color: 'rgba(255, 255, 255, 0.08)', inset: true },
            ],
          }}
          hoverStyle={{ backgroundColor: colors.reopenHover }}
          activeStyle={{ backgroundColor: colors.reopenActive, translate: '0 1px' }}
          focusVisibleStyle={focusRing}
        >
          <Icon icon={RadioReceiver} size={compact() ? 15 : 16} style={{ color: colors.accent }} />
          <Text style={{ fontSize: compact() ? 11 : 12, fontWeight: 600, color: colors.ink, lineHeight: 16 }}>
            遥控器
          </Text>
        </View>
      </If>
    </View>
  );
}
