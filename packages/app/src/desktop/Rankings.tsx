import { ProviderFilter } from '../../../ui/src/desktop';
import { RankingsContent } from './RankingsContent';
import { useDesktopPresentation } from './presentation';
import type { Store } from '../store';

/** Requests and selection stay in one controller; the page owns desktop interaction. */
export function Rankings(props: { store: Store }) {
  const presentation = useDesktopPresentation();
  return (
    <RankingsContent
      rankings={props.store.rankings}
      active={props.store.activePage('rankings')}
      onOpen={props.store.open}
      onActor={props.store.openActor}
      onSource={props.store.rememberSource}
      onNavigate={props.store.noteFocusIntent}
      focusGuard={props.store.focusGuard}
      onPrimary={(ref) => presentation.primaryRef('rankings', ref)}
      sourceFilter={
        <ProviderFilter
          value={props.store.rankings.provider()}
          items={props.store.pageProviderOptions('rankings')}
          onChange={(value) => props.store.setPageProvider('rankings', value)}
          testID='rankings-provider'
          showSingle
          onSource={props.store.rememberSource}
          onNavigate={props.store.noteFocusIntent}
        />
      }
    />
  );
}
