import { Rankings as SharedRankings } from '../pages/Rankings';
import { Radar } from './Radar';

import type { Store } from '../store';

/** Desktop ranking composition keeps the wide table and pointer scrolling contract. */
export function Rankings(props: { store: Store }) {
  return (
    <SharedRankings
      rankings={props.store.rankings}
      radar={props.store.radar}
      view={props.store.rankingView()}
      onView={props.store.selectRankingView}
      target="desktop"
      active={props.store.activePage('rankings')}
      onOpen={props.store.open}
      onActor={props.store.openActor}
      onSource={props.store.rememberSource}
      onNavigate={props.store.noteFocusIntent}
      focusGuard={props.store.focusGuard}
      onPrimary={(ref) => props.store.primaryRef('rankings', ref)}
      radarRenderer={(radarProps) => <Radar {...radarProps} />}
    />
  );
}
