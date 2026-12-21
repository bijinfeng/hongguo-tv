import type { captureRequest, Drama, Episode } from '../../core-client/src/index';
import { episodeMatches } from './content-identity';
import { mergeSeriesDetail, normalizeDetail, seriesDetailUrl } from './season-detail';

export type ResumeTarget =
  | { kind: 'player'; drama: Drama; episode: Episode }
  | { kind: 'detail' };

type ResumeRecord = {
  drama: Drama;
  video_id?: string;
};

/**
 * Resolves a Play/Continue action before navigation:
 * - a saved episode that is still unlocked opens the player on it;
 * - a record with no episode identity opens the first unlocked episode;
 * - an explicitly saved episode that is gone/locked falls back to detail for recovery.
 */
export async function resolveResumeTarget(
  request: ReturnType<typeof captureRequest>,
  drama: Drama,
  resume?: ResumeRecord,
  signal?: AbortSignal,
): Promise<ResumeTarget> {
  const url = seriesDetailUrl(drama);
  if (!url) return { kind: 'detail' };
  let detail: Drama;
  try {
    const result = await request<Drama>(url, signal);
    const normalized = normalizeDetail(result, drama);
    if (!normalized) return { kind: 'detail' };
    detail = mergeSeriesDetail(drama, normalized);
  } catch (failure) {
    if (signal?.aborted) throw failure;
    return { kind: 'detail' };
  }
  const episodes = Array.isArray(detail.episodes) ? detail.episodes : [];
  if (resume?.video_id) {
    const saved = episodes.find(
      (episode) =>
        !episode.locked
        && episodeMatches(episode, {
          provider_id: resume.drama.provider_id,
          video_id: resume.video_id,
        }),
    );
    return saved
      ? { kind: 'player', drama: detail, episode: saved }
      : { kind: 'detail' };
  }
  const first = episodes.find((episode) => !episode.locked);
  return first
    ? { kind: 'player', drama: detail, episode: first }
    : { kind: 'detail' };
}
