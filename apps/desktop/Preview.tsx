import { host, mount, Text, View } from 'nsh';
import { titleBar } from 'nsh/desktop';
import {
  controlInset,
  TITLE_BAR_HEIGHT,
  TitleBar,
  titleBarContentInset,
} from '../../packages/app/src/desktop/index';
import {
  CardControlsStateFixture,
  SourceControlsStateFixture,
} from '../../packages/app/test/CardControlsState';
import { CalendarStateFixture } from '../../packages/app/test/CalendarState';
import { CalendarBackStateFixture } from '../../packages/app/test/CalendarBackState';
import { CategoryStateFixture } from '../../packages/app/test/CategoryState';
import { DetailExtrasStateFixture } from '../../packages/app/test/DetailExtrasState';
import { DiscoveryStateFixture } from '../../packages/app/test/DiscoveryState';
import { FocusedRemovalStateFixture } from '../../packages/app/test/FocusedRemovalState';
import { HistoryManagementStateFixture } from '../../packages/app/test/HistoryManagementState';
import { LibraryLifecycleFixture } from '../../packages/app/test/LibraryLifecycle';
import { LibraryStateFixture } from '../../packages/app/test/LibraryState';
import { NativeStartupFixture } from '../../packages/app/test/NativeStartup';
import { NotificationsStateFixture } from '../../packages/app/test/NotificationsState';
import { ControlPreview, PlayerControlPreview } from '../../packages/app/test/Preview';
import { ProviderFocusStateFixture } from '../../packages/app/test/ProviderFocusState';
import { RankingsStateFixture } from '../../packages/app/test/RankingsState';
import { RecentSearchStateFixture } from '../../packages/app/test/RecentSearchState';
import { ReservationStateFixture } from '../../packages/app/test/ReservationState';
import { SearchFocusStateFixture, SearchStateFixture } from '../../packages/app/test/SearchState';
import { SeasonDetailFixture } from '../../packages/app/test/SeasonDetail';
import { SeasonComponents } from '../../packages/app/test/SeasonPicker';
import { SeasonsStateFixture } from '../../packages/app/test/SeasonsState';
import {
  ReturnFocusStateFixture,
  SuggestionsStateFixture,
} from '../../packages/app/test/SuggestionsState';
import { UpdatesStateFixture } from '../../packages/app/test/UpdatesState';
import { BackgroundPlaybackStateFixture } from '../../packages/app/test/BackgroundPlaybackState';
import { CalendarChoices } from '../../packages/ui/dev/CalendarChoices';
import { RankingRows } from '../../packages/ui/dev/RankingRows';
import { SeasonChoices } from '../../packages/ui/dev/SeasonChoices';
import logoMark from './assets/hongguo-logo.png';

/**
 * The app's single preview entry: every native UI suite names its fixture and product layout
 * through `open`'s host parameters. Keeping one page per app (rather than one per suite) is
 * what lets the runner open one app at a time; the app's own `nsh.json` still supplies the
 * theme, which is why desktop and TV keep an entry each.
 */
const preview = String(host?.params?.preview ?? 'date-choice');
const target = host?.params?.target === 'tv' ? 'tv' : 'desktop';

/** Fixture for the title bar contract: the constant height and the insets the bar reports. */
function TitleBarPreview() {
  return (
    <View class='flex-1'>
      <TitleBar>
        <View testID='titlebar-content'>
          <Text testID='titlebar-brand'>红果短剧</Text>
        </View>
      </TitleBar>
      <Text testID='titlebar-height'>{String(TITLE_BAR_HEIGHT)}</Text>
      <Text testID='titlebar-inset-left'>{String(controlInset('left'))}</Text>
      <Text testID='titlebar-inset-right'>{String(controlInset('right'))}</Text>
      <Text>
        {'titlebar-area:'
          + JSON.stringify({
            ...titleBar(),
            insetLeft: controlInset('left'),
            insetRight: controlInset('right'),
            contentLeft: titleBarContentInset('left'),
            contentRight: titleBarContentInset('right'),
          })}
      </Text>
    </View>
  );
}

mount(() => {
  switch (preview) {
    case 'background-playback':
      return <BackgroundPlaybackStateFixture />;
    case 'date-choice':
      return <CalendarChoices target={target} />;
    case 'ranking-card':
      return <RankingRows target={target} />;
    case 'season-choice':
      return <SeasonChoices target={target} />;
    case 'season-components':
      return <SeasonComponents target={target} />;
    case 'detail-extras':
      return <DetailExtrasStateFixture target={target} />;
    case 'history-management':
      return <HistoryManagementStateFixture target={target} />;
    case 'notifications':
      return <NotificationsStateFixture />;
    case 'reservation':
      return <ReservationStateFixture />;
    case 'season-detail':
      return <SeasonDetailFixture />;
    case 'seasons-state':
      return <SeasonsStateFixture />;
    case 'calendar':
      return <CalendarStateFixture />;
    case 'calendar-back':
      return <CalendarBackStateFixture />;
    case 'category':
      return <CategoryStateFixture />;
    case 'provider-focus':
      return <ProviderFocusStateFixture />;
    case 'library-lifecycle':
      return <LibraryLifecycleFixture />;
    case 'native-startup':
      return <NativeStartupFixture logoMark={logoMark} target='desktop' />;
    case 'rankings':
      return <RankingsStateFixture />;
    case 'title-bar':
      return <TitleBarPreview />;
    case 'updates':
      return <UpdatesStateFixture />;
    case 'library-state':
      return <LibraryStateFixture />;
    case 'suggestions-state':
      return <SuggestionsStateFixture />;
    case 'return-focus':
      return <ReturnFocusStateFixture />;
    case 'card-controls':
      return <CardControlsStateFixture target={target} />;
    case 'source-controls':
      return <SourceControlsStateFixture target={target} />;
    case 'discovery-state':
      return <DiscoveryStateFixture />;
    case 'recent-search':
      return <RecentSearchStateFixture />;
    case 'search-state':
      return <SearchStateFixture />;
    case 'focused-removal':
      return <FocusedRemovalStateFixture />;
    case 'search-focus':
      return <SearchFocusStateFixture />;
    case 'controls':
      return <ControlPreview target={target} />;
    case 'player-controls':
      return <PlayerControlPreview target={target} />;
    default:
      throw new Error(`Unknown preview: ${preview}`);
  }
});
