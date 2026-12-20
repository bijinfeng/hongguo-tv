import { t } from 'nsh/i18n';
import { cleanup, effect, lifecycle, signal, type ViewRef } from 'nsh';
import { createSeasonDetail, seasonEpisode } from '../../season-detail';
import { createSeasons } from '../../seasons';
import { createDetailFavorite } from '../../detail-favorite';

import type { Drama, Episode } from '../../../../core-client/src/index';
import type { Store } from '../../store';
import { dramaIdentity } from '../../content-identity';
import { episodeMatches } from './episode-model';

/** Inputs owned by a detail route. The route identity is immutable for the page owner. */
export type DetailPageProps = {
  drama: Drama;
  store: Store;
  active?: boolean;
  /** The caller asked for playback; the page starts the first playable episode once. */
  autoplay?: boolean;
};

/** The shared detail state consumed by the Desktop and TV views. */
export type DetailPageState = ReturnType<typeof createDetailPageState>;

/**
 * Owns one detail page's season browser, selected-season detail read, account actions and playback
 * intent. It deliberately contains no target layout, focus surface or scroll owner.
 */
export function createDetailPageState(props: DetailPageProps) {
  const active = () => props.active !== false;
  const seasons = createSeasons(
    props.store.request,
    () => props.drama,
    active,
    () => props.store.providerSupports(props.drama.provider_id, 'seasons') === true,
  );
  const browse = createSeasonDetail(props.store.request, seasons, active);
  const reservationOwner = {};

  effect(() => {
    props.store.reservationDetailActive(
      reservationOwner,
      active()
        && lifecycle() === 'active'
        && seasons.availability() === 'upcoming'
        && !!seasons.selected()?.reservation_id,
    );
  });
  cleanup(() => props.store.reservationDetailActive(reservationOwner, false));

  const current = () => browse.summary() ?? props.drama;
  const favorite = createDetailFavorite(
    props.store,
    () => {
      const summary = browse.summary();
      return summary
          && dramaIdentity(summary) === dramaIdentity(seasons.selectedDrama() ?? props.drama)
          && summary.series_id === seasons.selectedId()
        ? summary
        : undefined;
    },
    () => active() && lifecycle() === 'active',
  );

  const segment = signal(0);
  const pageSize = 24;
  const resume = () => props.store.resume(current());
  const episodes = () => browse.drama()?.episodes ?? [];
  const saved = () =>
    episodes().find(
      (episode) =>
        !episode.locked
        && episodeMatches(episode, {
          provider_id: resume()?.drama.provider_id,
          video_id: resume()?.video_id,
        }),
    );
  const startEpisode = () => saved() ?? episodes().find((episode) => !episode.locked);

  // A season change owns the browse segment. A user-selected range must survive later detail
  // metadata updates, while a fresh season follows its saved episode once.
  let initialized = '';
  let selected = '';
  let segmentChosen = false;
  effect(() => {
    const key = JSON.stringify([
      dramaIdentity(current()),
      seasons.selectedId(),
      current().content_type ?? '',
    ]);
    if (selected !== key) {
      selected = key;
      initialized = '';
      if (!segmentChosen) segment.set(0);
    }
    if (!browse.drama() || initialized === key) return;
    initialized = key;
    const index = episodes().findIndex((episode) =>
      episodeMatches(episode, {
        provider_id: resume()?.drama.provider_id,
        video_id: resume()?.video_id,
      })
    );
    if (!segmentChosen) segment.set(Math.max(0, Math.floor(index / pageSize)));
  });

  const play = (episode: Episode, source?: ViewRef) => {
    const drama = browse.drama();
    const member = seasonEpisode(drama, episode);
    if (
      !active()
      || lifecycle() !== 'active'
      || !drama
      || drama.series_id !== seasons.selectedId()
      || dramaIdentity(drama) !== dramaIdentity(seasons.selectedDrama() ?? props.drama)
      || !member
    ) {
      return;
    }
    props.store.noteFocusIntent();
    props.store.play(drama, member, source);
  };

  let autoplayed = false;
  effect(() => {
    if (!props.autoplay || autoplayed || !active() || lifecycle() !== 'active') return;
    const episode = startEpisode();
    if (!episode) return;
    autoplayed = true;
    play(episode);
  });

  const startLabel = () =>
    seasons.availability() === 'upcoming'
      ? t('season.status.notReleased')
      : seasons.availability() === 'unavailable'
      ? t('season.status.unavailable')
      : !resume()?.video_id
      ? t('episode.start.watch')
      : saved()
      ? resume()?.completed
        ? t('episode.start.rewatch', { episode: saved()!.index })
        : t('episode.start.continue', { episode: saved()!.index })
      : startEpisode()
      ? t('episode.start.from', { episode: startEpisode()!.index })
      : t('episode.start.watch');

  const meta = () => {
    const count = episodes().length || current().episode_count;
    const availability = seasons.availability();
    return [
      availability === 'upcoming'
        ? t('season.status.upcoming')
        : availability === 'unavailable'
        ? t('season.status.unavailable')
        : count
        ? t('episode.count', { count })
        : '',
      ...(current().tags ?? []),
    ]
      .filter(Boolean)
      .join(' · ');
  };

  return {
    store: props.store,
    drama: () => props.drama,
    active,
    seasons,
    browse,
    favorite,
    current,
    resume,
    episodes,
    saved,
    startEpisode,
    startLabel,
    meta,
    providerBadge: () => {
      const enabled = props.store.providers().filter((provider) => provider.enabled).length;
      return enabled > 1 ? props.store.providerName(current().provider_id) : undefined;
    },
    segment,
    pageSize,
    onSeasonChange() {
      segmentChosen = false;
      props.store.noteFocusIntent();
    },
    setSegment(value: number) {
      segmentChosen = true;
      segment.set(value);
    },
    locateSegment() {
      const index = episodes().findIndex((episode) =>
        episodeMatches(episode, {
          provider_id: resume()?.drama.provider_id,
          video_id: resume()?.video_id,
        })
      );
      if (index < 0) return;
      segment.set(Math.floor(index / pageSize));
    },
    play,
  };
}
