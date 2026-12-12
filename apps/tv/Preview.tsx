import { host, mount } from 'nsh';
import {
  CardControlsStateFixture,
  SourceControlsStateFixture,
} from '@hongguo/app/testing/card-controls-state';
import { CalendarStateFixture } from '@hongguo/app/testing/calendar-state';
import { CalendarBackStateFixture } from '@hongguo/app/testing/calendar-back-state';
import { CategoryStateFixture } from '@hongguo/app/testing/category-state';
import { DetailExtrasStateFixture } from '@hongguo/app/testing/detail-extras-state';
import { DiscoveryStateFixture } from '@hongguo/app/testing/discovery-state';
import { FocusedRemovalStateFixture } from '@hongguo/app/testing/focused-removal-state';
import { HistoryManagementStateFixture } from '@hongguo/app/testing/history-management-state';
import { LibraryLifecycleFixture } from '@hongguo/app/testing/library-lifecycle';
import { LibraryStateFixture } from '@hongguo/app/testing/library-state';
import { NativeStartupFixture } from '@hongguo/app/testing/native-startup';
import { NotificationsStateFixture } from '@hongguo/app/testing/notifications-state';
import { RankingsStateFixture } from '@hongguo/app/testing/rankings-state';
import { RecentSearchStateFixture } from '@hongguo/app/testing/recent-search-state';
import { ReservationStateFixture } from '@hongguo/app/testing/reservations-state';
import { SearchFocusStateFixture, SearchStateFixture } from '@hongguo/app/testing/search-state';
import { SeasonDetailFixture } from '@hongguo/app/testing/season-detail-state';
import { SeasonComponents } from '@hongguo/app/testing/season-picker-state';
import { SeasonsStateFixture } from '@hongguo/app/testing/seasons-state';
import {
  ReturnFocusStateFixture,
  SuggestionsStateFixture,
} from '@hongguo/app/testing/suggestions-state';
import { UpdatesStateFixture } from '@hongguo/app/testing/updates-state';
import { CalendarChoices } from '@hongguo/ui/preview/date-choice';
import { RankingRows } from '@hongguo/ui/preview/ranking-card';
import { SeasonChoices } from '@hongguo/ui/preview/season-choice';
import logoMark from './assets/hongguo-logo.png';

/**
 * The app's single preview entry: every native UI suite names its fixture and product layout
 * through `open`'s host parameters. Keeping one page per app (rather than one per suite) is
 * what lets the runner open one app at a time; the app's own `nsh.json` still supplies the
 * theme, which is why desktop and TV keep an entry each.
 */
const preview = String(host?.params?.preview ?? 'date-choice');
const target = host?.params?.target === 'tv' ? 'tv' : 'desktop';

mount(() => {
  switch (preview) {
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
    case 'library-lifecycle':
      return <LibraryLifecycleFixture />;
    case 'native-startup':
      return <NativeStartupFixture logoMark={logoMark} />;
    case 'rankings':
      return <RankingsStateFixture />;
    case 'updates':
      return <UpdatesStateFixture />;
    case 'library-state':
      return <LibraryStateFixture />;
    case 'suggestions-state':
      return <SuggestionsStateFixture />;
    case 'return-focus':
      return <ReturnFocusStateFixture />;
    case 'card-controls':
      return <CardControlsStateFixture />;
    case 'source-controls':
      return <SourceControlsStateFixture />;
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
    default:
      throw new Error(`Unknown preview: ${preview}`);
  }
});
