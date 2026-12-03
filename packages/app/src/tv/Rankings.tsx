import { Rankings as SharedRankings } from '../pages/Rankings';
import { Radar } from './Radar';

import type { Store } from '../store';

/** TV ranking composition keeps the row focus model and remote-sized columns. */
export function Rankings(props: { store: Store }) {
  return (
    <SharedRankings
      rankings={props.store.rankings}
      radar={props.store.radar}
      view={props.store.rankingView()}
      onView={props.store.selectRankingView}
      target="tv"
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
