import { CinemaButton } from '../../../ui/src/desktop';
import { t } from 'nsh/i18n';
import { cleanup, effect, signal, token, View } from 'nsh';
import { Popover, Slider } from 'nsh-ui';
import { CinemaText, controlMetrics, radius, space } from '../../../ui/src/index';
import { Volume2, VolumeX } from 'nsh-icon-lucide';

const VOLUME_POPUP_WIDTH = 52;
const VOLUME_POPUP_HEIGHT = 196;
const VOLUME_RAIL_HEIGHT = 144;
const VOLUME_RAIL_WIDTH = 32;
const VOLUME_CLOSE_DELAY = 120;

/**
 * The official player's volume control: hover opens the vertical rail and the speaker toggles it
 * open or closed. The label follows the thumb so the value stays attached to the adjustment
 * instead of floating in a separate row.
 */
export function PlayerVolume(props: {
  value: number;
  disabled?: boolean;
  onChange: (value: number) => void;
  onCommit?: (value: number) => void;
  onOpenChange?: (open: boolean) => void;
}) {
  const open = signal(false);
  let closeTimer: ReturnType<typeof setTimeout> | undefined;
  const clearClose = () => {
    if (closeTimer === undefined) return;
    clearTimeout(closeTimer);
    closeTimer = undefined;
  };
  const publish = (value: boolean) => {
    clearClose();
    if (open() === value) return;
    open.set(value);
    props.onOpenChange?.(value);
  };
  const show = () => {
    if (props.disabled) return;
    publish(true);
  };
  const scheduleClose = () => {
    clearClose();
    closeTimer = setTimeout(() => publish(false), VOLUME_CLOSE_DELAY);
  };
  cleanup(clearClose);
  effect(() => {
    if (props.disabled && open()) publish(false);
  });

  return (
    <Popover
      open={open()}
      onOpenChange={({ open: next, reason }) => {
        // The speaker's own press owns the toggle; hover, Escape and a press outside keep using
        // the popover's normal open/close path.
        if (reason === 'triggerPress') return;
        publish(next);
      }}
      placement='top'
      align='center'
      class='w-auto border-0 bg-cinema-active p-0 shadow-lg'
      style={{
        width: VOLUME_POPUP_WIDTH,
        height: VOLUME_POPUP_HEIGHT,
        padding: 0,
        borderWidth: 0,
        borderRadius: radius('md'),
        backgroundColor: token('cinema-active'),
      }}
      trigger={
        <View
          class='items-center justify-center'
          onMouseEnter={show}
          onMouseLeave={scheduleClose}
          onFocusOut={scheduleClose}
          style={{
            width: controlMetrics('lg').height,
            height: controlMetrics('lg').height,
          }}
        >
          <CinemaButton
            testID='player-volume'
            media
            iconOnly
            label={t('player.adjustVolume')}
            icon={props.value ? Volume2 : VolumeX}
            disabled={props.disabled}
            onPress={() => publish(!open())}
          />
        </View>
      }
    >
      <View
        testID='player-volume-popup'
        onMouseEnter={clearClose}
        onMouseLeave={scheduleClose}
        onFocusIn={clearClose}
        onFocusOut={scheduleClose}
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          alignItems: 'center',
        }}
      >
        <View
          accessibilityElementsHidden
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: space('md') + props.value * VOLUME_RAIL_HEIGHT + space('sm'),
            alignItems: 'center',
            pointerEvents: 'none',
            zIndex: 2,
          }}
        >
          <CinemaText testID='player-volume-value' variant='preview'>
            {Math.round(props.value * 100)}
          </CinemaText>
        </View>
        <View
          class='items-center'
          style={{
            position: 'absolute',
            bottom: space('md'),
            width: VOLUME_RAIL_WIDTH,
            height: VOLUME_RAIL_HEIGHT,
          }}
        >
          <Slider
            testID='player-volume-slider'
            accessibilityLabel={t('player.volume')}
            value={Math.round(props.value * 100)}
            min={0}
            max={100}
            step={5}
            axis='vertical'
            disabled={props.disabled}
            onChange={({ value }) => {
              if (typeof value === 'number') props.onChange(value / 100);
            }}
            onChangeEnd={({ value }) => {
              if (typeof value === 'number') props.onCommit?.(value / 100);
            }}
            class='w-full'
            style={{ height: '100%', minHeight: 0 }}
            trackStyle={{
              width: 3,
              borderRadius: radius('full'),
              backgroundColor: token('cinema-transparent'),
            }}
            rangeStyle={{
              borderRadius: radius('full'),
              backgroundColor: token('brand'),
            }}
            thumbClass='shadow-none'
            thumbStyle={{
              width: 12,
              height: 12,
              borderWidth: 0,
              borderRadius: radius('full'),
              backgroundColor: token('cinema-foreground'),
            }}
          />
        </View>
      </View>
    </Popover>
  );
}
