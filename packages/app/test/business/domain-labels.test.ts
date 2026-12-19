import { expect, test } from 'nsh/test';
import type { ReservationItem } from '../../../core-client/src/index';
import { followCaption } from '../../src/pages/following-caption';
import { reservationItemId, reservationPublishLabel } from '../../src/pages/reservation-labels';
import { withLocale } from './support';

const upcoming = (id: string): ReservationItem => ({
  reservation_id: id,
  online: false,
  title: `合成待上线${id}`,
  cover: '',
  cover_fallback: '',
  intro: '未上线的真实字段结构',
  publish_text: '上线时间待定',
  tags: ['都市'],
});
const online = (id: string, series_id: string): ReservationItem => ({
  reservation_id: id,
  series_id,
  online: true,
  drama: {
    series_id,
    title: `合成预约作品${series_id}`,
    cover: '',
    intro: '预约边界回归',
    episode_count: 2,
    series_status: 'ongoing',
  },
  title: `合成预约作品${series_id}`,
  cover: '',
  cover_fallback: '',
  intro: '已上线的真实字段结构',
  tags: [],
});

export function registerDomainLabelTests() {
  test('follow captions use only real optional observations and never infer a schedule from timestamps', () =>
    withLocale('zh', () => {
      expect(followCaption({ series_id: '123' })).toBe('');
      expect(
        followCaption({
          series_id: '123',
          follow_update_time: 1700000000,
          has_watched_latest_episode: false,
        }),
      ).toBe('');
      expect(
        followCaption({
          series_id: '123',
          series_status: 'ended',
          latest_watched_episode: 4,
          has_watched_latest_episode: true,
          show_update_frequency: '每周三更新',
        }),
      ).toBe('已完结 · 每周三更新 · 上次看到第 4 集 · 已看到最新集');
    }));

  test('reservation labels preserve real fields and distinguish item identity from a playable series', () => {
    expect(reservationItemId(online('777', '888'))).toBe('item-777');
    expect(reservationItemId({ ...online('777', '888'), reservation_id: undefined })).toBe(
      'series-888',
    );
    expect(reservationPublishLabel({ ...upcoming('777'), publish_text: undefined })).toBe('');
    expect(
      reservationPublishLabel({
        ...upcoming('777'),
        publish_text: '预计春节上线',
        publish_time: 1,
      }),
    ).toBe('预计春节上线');
  });
}
