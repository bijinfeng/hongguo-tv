import { batch, cleanup, effect, lifecycle, signal, untracked } from 'nsh';
import { windowVisible } from './window-visibility';
import { t } from 'nsh/i18n';
import type { captureRequest, RankItem, RankOption, RankResult } from '../../core-client/src/index';
import { errorMessage } from './error-messages';
import { type LocalizedText, resolveText, text } from './i18n';
import {
  actorIdentity,
  dramaIdentity,
  HONGGUO_PROVIDER_ID,
  providerId,
  validActorId,
  validSeriesId,
} from './content-identity';

export type RankingDimension = 'rank' | 'rank_sub' | 'rank_panel';
export type RankingSelection = Partial<Record<RankingDimension, string>>;
export type RankingChoices = {
  id: string;
  dimension: RankingDimension;
  label: string;
  options: RankOption[];
  value?: string;
};

/** Actor and drama identities stay Provider-qualified and navigation-typed. */
export function rankingIdentity(item: RankItem): string {
  return item.entry.kind === 'drama'
    ? `drama:${dramaIdentity(item.entry.drama)}`
    : `actor:${actorIdentity(providerId(item.entry.actor), item.entry.actor.id)}`;
}

/** Legacy hongguo cards keep their old IDs; another source qualifies the same native ID. */
export function rankingTestID(item: RankItem): string {
  const entry = item.entry;
  const provider = entry.kind === 'drama' ? providerId(entry.drama) : providerId(entry.actor);
  const native = entry.kind === 'drama' ? entry.drama.series_id : entry.actor.id;
  return provider === HONGGUO_PROVIDER_ID
    ? `ranking-${entry.kind}:${native}`
    : `ranking-${entry.kind}:${provider}:${native}`;
}

/** Never fill gaps in a source-ranked board with visible list positions. */
export function rankingRows(items: readonly RankItem[]) {
  const ranked = items.some((item) => Number.isInteger(item.rank) && (item.rank ?? 0) > 0);
  return items.map((item, index) => ({
    item,
    rank: ranked
      ? Number.isInteger(item.rank) && (item.rank ?? 0) > 0 ? item.rank : undefined
      : index + 1,
  }));
}

function normalizeItem(item: RankItem, provider: string): RankItem | undefined {
  if (item.entry.kind === 'drama') {
    const drama = { ...item.entry.drama, provider_id: item.entry.drama.provider_id ?? provider };
    return providerId(drama) === provider && validSeriesId(provider, drama.series_id)
      ? { ...item, entry: { kind: 'drama', drama } }
      : undefined;
  }
  const actor = {
    ...item.entry.actor,
    provider_id: item.entry.actor.provider_id ?? provider,
  };
  return providerId(actor) === provider && validActorId(provider, actor.id)
    ? { ...item, entry: { ...item.entry, actor } }
    : undefined;
}

function branch(options: RankOption[], explicit?: string, includePanels = false): RankOption[] {
  if (explicit !== undefined) {
    for (const option of options) {
      if (option.id === explicit) return [option];
      const nested = branch(option.children, explicit, includePanels);
      if (nested.length) return [option, ...nested];
      // A nested panel keeps this ancestor selected without treating its choices as children.
      if (
        includePanels
        && option.panels.some((panel) => branch(panel.options, explicit, true).length)
      ) {
        return [option];
      }
    }
    return [];
  }
  const selected = options.find((option) => option.selected);
  return selected ? [selected, ...branch(selected.children, undefined, includePanels)] : [];
}

/** The visible ranking selector rows for one selection; the mobile sheet also drafts with it. */
export function rankingGroups(
  ranks: RankOption[],
  values: RankingSelection,
): RankingChoices[] {
  const root = ranks.find((option) =>
    values.rank === undefined ? option.selected : option.id === values.rank
  );
  const result: RankingChoices[] = ranks.length
    ? [
      {
        id: 'rank',
        dimension: 'rank',
        label: t('rankings.dimension.rank'),
        options: ranks,
        value: root?.id,
      },
    ]
    : [];
  if (!root) return result;
  const path = branch(root.children, values.rank_sub);
  const parents = [root, ...path];
  for (let index = 0; index < parents.length; index++) {
    const parent = parents[index];
    const source = JSON.stringify(parents.slice(0, index + 1).map((option) => option.id));
    if (parent.children.length) {
      result.push({
        id: `sub:${source}`,
        dimension: 'rank_sub',
        label: parent.label,
        options: parent.children,
        value: path[index]?.id,
      });
    }
    const panels = (owner: RankOption, ownerSource: string) => {
      for (const [panelIndex, panel] of owner.panels.entries()) {
        const panelSource = `${ownerSource}:${panel.type}:${panelIndex}`;
        const selectedPath = branch(panel.options, values.rank_panel, true);
        result.push({
          id: `panel:${panelSource}`,
          dimension: 'rank_panel',
          label: panel.label,
          options: panel.options,
          value: selectedPath[0]?.id,
        });
        for (let depth = 0; depth < selectedPath.length; depth++) {
          const option = selectedPath[depth];
          const optionSource = `${panelSource}:${
            JSON.stringify(selectedPath.slice(0, depth + 1).map((item) => item.id))
          }`;
          if (option.children.length) {
            result.push({
              id: `panel:${optionSource}`,
              dimension: 'rank_panel',
              label: option.label,
              options: option.children,
              value: selectedPath[depth + 1]?.id,
            });
          }
          panels(option, optionSource);
        }
      }
    };
    panels(parent, source);
  }
  return result;
}

/** One read-only page owner. Default hints never rewrite explicit selection or request context. */
export function createRankings(
  request: ReturnType<typeof captureRequest>,
  active: () => boolean,
  provider: () => string = () => HONGGUO_PROVIDER_ID,
  registerProviderSync: (sync: () => void) => void = () => {},
) {
  const selection = signal<RankingSelection>({});
  const data = signal<RankResult | undefined>(undefined);
  const ranks = signal<RankOption[]>([]);
  const loading = signal(false);
  const errorState = signal<LocalizedText | undefined>(undefined);
  const selected = signal('');
  const providerState = signal(provider());
  const snapshots = new Map<
    string,
    {
      selection: RankingSelection;
      data?: RankResult;
      ranks: RankOption[];
      selected: string;
      dataKey: string;
    }
  >();
  /** The selection the visible page answered; a newer selection leaves it on screen, stale. */
  const dataKey = signal('');
  let abort: AbortController | undefined;
  let revision = 0;
  let disposed = false;
  const key = () => JSON.stringify([providerState(), selection()]);
  const enabled = () => active() && windowVisible(lifecycle()) && !disposed;
  const cancel = () => {
    revision++;
    abort?.abort();
    abort = undefined;
    loading.set(false);
  };
  const syncProvider = () => {
    const next = provider();
    const current = providerState();
    if (next === current) return;
    snapshots.set(current, {
      selection: selection(),
      data: data(),
      ranks: ranks(),
      selected: selected(),
      dataKey: dataKey(),
    });
    const restored = snapshots.get(next);
    batch(() => {
      cancel();
      providerState.set(next);
      selection.set(restored?.selection ?? {});
      data.set(restored?.data);
      ranks.set(restored?.ranks ?? []);
      selected.set(restored?.selected ?? '');
      dataKey.set(restored?.dataKey ?? '');
      errorState.set(undefined);
    });
  };
  registerProviderSync(syncProvider);
  const groups = (): RankingChoices[] => rankingGroups(ranks(), selection());
  const read = async (more = false) => {
    if (!enabled() || loading() || (more && !data()?.has_more)) return;
    // A continuation pages from the page it started with. When the visible board answers an older
    // selection, paging from its cursor would merge the old board's rows into the new answer — the
    // same guard the category feed keeps, so the page's own `!stale()` is not the only barrier.
    if (more && data() !== undefined && dataKey() !== key()) return;
    const prior = more ? data() : undefined;
    const offset = prior?.next_offset ?? 0;
    if (more && (!Number.isInteger(offset) || offset < 1 || offset > 100000)) {
      errorState.set(text('rankings.error.invalidPage'));
      return;
    }
    const owner = ++revision;
    const controller = new AbortController();
    abort = controller;
    const owns = () => owner === revision && !controller.signal.aborted && enabled();
    const params = new URLSearchParams();
    const source = providerState();
    if (source !== HONGGUO_PROVIDER_ID) params.set('provider_id', source);
    for (const [dimension, value] of Object.entries(selection())) {
      if (value !== undefined) params.set(dimension, value);
    }
    if (prior) {
      // The first page may omit the server's default selectors, but the upstream continuation
      // rejects a cursor without the effective root and sub ranking. Send the selected defaults
      // only on continuations, so the first request still carries no invented selection.
      const root = ranks().find((option) =>
        selection().rank === undefined ? option.selected : option.id === selection().rank
      );
      if (selection().rank === undefined && root) params.set('rank', root.id);
      if (selection().rank_sub === undefined && root) {
        const [sub] = branch(root.children, undefined);
        if (sub) params.set('rank_sub', sub.id);
      }
      params.set('offset', String(offset));
      params.set('session_id', prior.session_id);
      const ids = prior.items.map((item) =>
        item.entry.kind === 'drama' ? item.entry.drama.series_id : item.entry.actor.id
      );
      params.set('shown', [...new Set(ids.slice().reverse())].slice(0, 128).reverse().join(','));
    }
    const suffix = params.toString();
    const requestKey = key();
    loading.set(true);
    errorState.set(undefined);
    try {
      const next = await request<RankResult>(
        `/api/v1/lists/rank${suffix ? `?${suffix}` : ''}`,
        controller.signal,
      );
      if (!owns()) return;
      if (
        !Array.isArray(next?.items)
        || !Array.isArray(next.ranks)
        || typeof next.has_more !== 'boolean'
        || typeof next.session_id !== 'string'
        || !Number.isInteger(next.next_offset)
        || next.next_offset < 0
        || next.next_offset > 100000
        || (next.has_more && next.next_offset <= offset)
      ) {
        throw new Error('榜单数据无效，请重试。');
      }
      const normalized = next.items.map((item) => normalizeItem(item, source));
      if (normalized.some((item) => !item)) throw new Error('榜单来源与响应不一致，请重试。');
      const seen = new Set(prior?.items.map(rankingIdentity));
      const added = (normalized as RankItem[]).filter((item) => {
        const id = rankingIdentity(item);
        if (seen.has(id)) return false;
        seen.add(id);
        return true;
      });
      batch(() => {
        if (next.ranks.length) ranks.set(next.ranks);
        data.set({ ...next, items: [...(prior?.items ?? []), ...added] });
        dataKey.set(requestKey);
      });
    } catch (failure) {
      if (owns()) errorState.set(errorMessage(failure, 'errors.operation.load'));
    } finally {
      if (owns()) {
        abort = undefined;
        loading.set(false);
      }
    }
  };
  effect(() => {
    const on = enabled();
    if (!on) {
      untracked(cancel);
      return;
    }
    // A changed selection re-reads while the previous board stays visible; `dataKey` marks it.
    const behind = data() !== undefined && dataKey() !== key();
    const loaded = data() !== undefined;
    const busy = loading();
    const failed = errorState() !== undefined;
    if ((!loaded || behind) && !busy && !failed) untracked(() => void read());
  });
  cleanup(() => {
    disposed = true;
    cancel();
  });
  return {
    selection,
    provider: () => providerState(),
    data,
    /** True while the visible board still answers an earlier selection. */
    stale: () => data() !== undefined && dataKey() !== key(),
    ranks,
    loading,
    error: () => resolveText(errorState()),
    selected,
    key,
    groups,
    change(groupId: string, value: string) {
      const group = groups().find((candidate) => candidate.id === groupId);
      if (
        !group?.options.some((option) => option.id === value)
        || selection()[group.dimension] === value
      ) {
        return;
      }
      const next = { ...selection(), [group.dimension]: value };
      if (group.dimension !== 'rank') {
        const root = groups().find((candidate) => candidate.dimension === 'rank')?.value;
        if (root !== undefined) next.rank = root;
      }
      if (group.dimension === 'rank_panel') {
        const sub = groups()
          .filter(
            (candidate) => candidate.dimension === 'rank_sub' && candidate.value !== undefined,
          )
          .at(-1)?.value;
        if (sub !== undefined) next.rank_sub = sub;
      }
      if (group.dimension === 'rank') {
        delete next.rank_sub;
        delete next.rank_panel;
      } else if (group.dimension === 'rank_sub') delete next.rank_panel;
      /** A new board is a different list, not a filtered one: it starts empty at the top. */
      const newBoard = group.dimension === 'rank';
      batch(() => {
        cancel();
        selection.set(next);
        // A sub-ranking or panel keeps the board that is already on screen and marks it stale;
        // switching the board itself drops it, because those rows belong to another list.
        if (newBoard) data.set(undefined);
        selected.set('');
        errorState.set(undefined);
      });
    },
    /** Apply a complete draft selection atomically (mobile confirm sheets). */
    applySelection(next: RankingSelection) {
      const clean: RankingSelection = {};
      if (typeof next.rank === 'string') clean.rank = next.rank;
      if (typeof next.rank_sub === 'string') clean.rank_sub = next.rank_sub;
      if (typeof next.rank_panel === 'string') clean.rank_panel = next.rank_panel;
      if (JSON.stringify(selection()) === JSON.stringify(clean)) return;
      const rootOf = (values: RankingSelection) =>
        rankingGroups(ranks(), values).find((group) => group.dimension === 'rank')?.value;
      const newBoard = rootOf(selection()) !== rootOf(clean);
      batch(() => {
        cancel();
        selection.set(clean);
        if (newBoard) data.set(undefined);
        selected.set('');
        errorState.set(undefined);
      });
    },
    retry() {
      // A failed continuation retries the same cursor; a failed selection change re-reads the
      // first page of the new one instead of paging from the board it replaced.
      return read(data() !== undefined && dataKey() === key());
    },
    loadMore() {
      return read(true);
    },
  };
}

export type RankingsController = ReturnType<typeof createRankings>;
