import { Text, View } from 'nsh';
import { Icon } from 'nsh-icon';
import { ErrorToasts } from '../../../ui/src/index';
import {
  MOBILE_PILL,
  mobileColor,
  MobileEpisodeButton,
  MobilePlayerGlass,
  MobilePlayerGlassButton,
  MobileSegmented,
  MobileSheet,
  MobileSwitchRow,
  MobileText,
} from '../../../ui/src/mobile';
import { type PhonePlayerUi, Player as SharedPlayer } from '../pages/Player';
import { SeasonEpisodes } from '../pages/player/SeasonEpisodes';
import type { PlayerViewLayout } from '../pages/player/layout';
import type { Drama, Episode } from '../../../core-client/src/index';
import type { Store } from '../store';

export const mobilePlayerLayout: PlayerViewLayout = {
  phone: true,
  bounded: false,
  sidebarWidth: () => 0,
  quietWatching: false,
  forceCinema: true,
  sideRail: false,
  hideDelay: 3000,
  arrowSeek: false,
  previewKeys: false,
  seekPreviewBack: false,
  backHidesControls: true,
  showPoster: true,
  showPlay: true,
  transport: true,
  episodesTarget: 'mobile',
};

/** One touch control on the phone player's glass bottom panel: icon over a compact label. */
function PhoneTouchControl(props: {
  icon: string;
  label: string;
  accessibilityLabel: string;
  testID?: string;
  selected?: boolean;
  onPress: () => void;
}) {
  return (
    <View
      testID={props.testID}
      role='button'
      accessibilityLabel={props.accessibilityLabel}
      onPress={props.onPress}
      class='items-center justify-center'
      style={{ width: 54, height: 48, gap: 2 }}
    >
      <Icon
        icon={props.icon}
        size={22}
        class={props.selected ? 'text-accent-foreground' : 'text-cinema-foreground'}
      />
      <Text
        style={{
          fontSize: 12,
          lineHeight: 15,
          fontWeight: 500,
          color: props.selected ? mobileColor('mobile-player-accent') : '#FFFFFFF0',
        }}
      >
        {props.label}
      </Text>
    </View>
  );
}

/** Quick preset pill inside the floating glass speed card and episode range strip. */
function PhoneSpeedChip(props: {
  label: string;
  selected: boolean;
  testID: string;
  tone?: 'glass' | 'range';
  onPress: () => void;
}) {
  const range = () => props.tone === 'range';
  return (
    <View
      testID={props.testID}
      role='button'
      accessibilityLabel={props.label}
      accessibilityState={{ selected: props.selected }}
      onPress={props.onPress}
      class='items-center justify-center flex-1'
      style={{
        height: range() ? 34 : 34,
        borderRadius: MOBILE_PILL,
        borderWidth: range() ? 0 : 1,
        borderColor: props.selected ? 'rgba(255,255,255,0.36)' : 'rgba(255,255,255,0.14)',
        backgroundColor: range()
          ? props.selected
            ? 'rgba(244,63,94,0.22)'
            : 'rgba(255,255,255,0.10)'
          : props.selected
          ? 'rgba(255,255,255,0.22)'
          : 'rgba(255,255,255,0.08)',
      }}
    >
      <Text
        style={{
          fontSize: 12,
          lineHeight: 16,
          fontWeight: props.selected ? 700 : 500,
          color: range()
            ? props.selected
              ? '#FFB3C1'
              : 'rgba(255,255,255,0.78)'
            : '#FFFFFF',
        }}
      >
        {props.label}
      </Text>
    </View>
  );
}

export function Player(props: {
  drama: Drama;
  episode: Episode;
  store: Store;
  active: boolean;
  backgroundContinuation?: boolean;
}) {
  const phoneUi: PhonePlayerUi = {
    pill: MOBILE_PILL,
    accentColor: mobileColor('mobile-player-accent'),
    Glass: (props) => <MobilePlayerGlass {...props} />,
    GlassButton: (props) => <MobilePlayerGlassButton {...props} />,
    Text: (props) => <MobileText {...props} />,
    Sheet: (props) => <MobileSheet {...props} />,
    Segmented: (props) => <MobileSegmented {...props} />,
    SwitchRow: (props) => <MobileSwitchRow {...props} />,
    EpisodeButton: (props) => <MobileEpisodeButton {...props} />,
    Control: PhoneTouchControl,
    SpeedChip: PhoneSpeedChip,
  };
  return (
    <ErrorToasts.Provider value={false}>
      <SharedPlayer
        {...props}
        layout={mobilePlayerLayout}
        phoneUi={phoneUi}
        backgroundPlaybackAvailable={false}
        episodeRailRenderer={(rail) => (
          <SeasonEpisodes
            seasons={rail.seasons}
            detail={rail.detail}
            drama={rail.drama}
            episode={rail.episode}
            target='mobile'
            stacked
            inPage
            playingIdentity={rail.playingIdentity}
            resume={rail.resume}
            onBrowse={rail.onBrowse}
            onSelect={rail.onSelect}
            cinema
          />
        )}
        seasonEpisodesRenderer={(episodes) => <SeasonEpisodes {...episodes} target='mobile' />}
      />
    </ErrorToasts.Provider>
  );
}
