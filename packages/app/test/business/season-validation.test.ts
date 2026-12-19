import { expect, test } from 'nsh/test';
import type { Drama } from '../../../core-client/src/index';
import { seasonEpisode } from '../../src/season-detail';
import { isFinalEpisode } from '../../src/seasons';

const episodes = (id: string) => [
  { index: 1, video_id: `${id}1`, locked: false },
  { index: 2, video_id: `${id}2`, locked: false },
];
const drama = (id: string): Drama => ({
  series_id: id,
  title: `作品${id}`,
  cover: '',
  intro: '',
  episode_count: 2,
});

export function registerSeasonValidationTests() {
  test('true final episode requires complete exact unlocked identities, not a missing next playable episode', () => {
    const full = { ...drama('100'), episodes: episodes('100') };
    expect(isFinalEpisode(full, full.episodes[1])).toBe(true);
    expect(isFinalEpisode(full, full.episodes[0])).toBe(false);
    expect(isFinalEpisode({ ...full, episode_count: 3 }, full.episodes[1])).toBe(false);
    expect(
      isFinalEpisode(
        {
          ...full,
          episodes: [...full.episodes, { index: 3, video_id: '1003', locked: true }],
          episode_count: 3,
        },
        full.episodes[1],
      ),
    ).toBe(false);
    expect(
      isFinalEpisode(
        { ...full, episodes: [full.episodes[1], full.episodes[1]] },
        full.episodes[1],
      ),
    ).toBe(false);
    expect(isFinalEpisode({ ...full, episode_count: undefined }, full.episodes[1])).toBe(false);
    expect(isFinalEpisode(full, { ...full.episodes[1], video_id: '999' })).toBe(false);
    expect(
      isFinalEpisode(
        { ...full, episodes: [full.episodes[0], { ...full.episodes[1], locked: true }] },
        full.episodes[1],
      ),
    ).toBe(false);
  });

  test('episode membership requires exact unique unlocked video and index within the verified owner', () => {
    const episode = { index: 1, video_id: '1001', locked: false };
    const owner = { series_id: '100', title: '', cover: '', intro: '', episodes: [episode] };
    expect(seasonEpisode(owner, { ...episode })).toEqual(episode);
    expect(seasonEpisode(owner, { ...episode, index: 2 })).toBe(undefined);
    expect(seasonEpisode(owner, { ...episode, video_id: '2001' })).toBe(undefined);
    expect(seasonEpisode(owner, { ...episode, locked: true })).toBe(undefined);
    expect(seasonEpisode({ ...owner, episodes: [{ ...episode, locked: true }] }, episode)).toBe(
      undefined,
    );
    expect(seasonEpisode({ ...owner, episodes: [episode, episode] }, episode)).toBe(undefined);
    expect(
      seasonEpisode(
        { ...owner, episodes: [episode, { ...episode, video_id: '1002' }] },
        episode,
      ),
    ).toBe(undefined);
    expect(seasonEpisode({ ...owner, series_id: '0' }, episode)).toBe(undefined);
    expect(seasonEpisode(undefined, episode)).toBe(undefined);
  });
}
