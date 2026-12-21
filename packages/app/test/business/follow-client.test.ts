import { expect, test } from 'nsh/test';
import {
  CoreError,
  type CoreTransport,
  type FollowMutationRequest,
  readFollow,
  setFollow,
  validFollowMutationResult,
  validFollowSnapshot,
} from '../../../core-client/src/index';
import { rejection } from './support';

export function registerFollowClientTests() {
  const scope = { owner_id: '123', owner_epoch: 'current' };
  const series = '9999999999999999999';
  const intent: FollowMutationRequest = { ...scope, series_id: series, enabled: true };
  const snapshot = (items: unknown[] = [{ series_id: series }]) => ({ ...scope, items });
  const receipt = (changes: Record<string, unknown> = {}) => ({
    ...intent,
    acknowledged: true,
    confirmed: true,
    snapshot: snapshot(),
    ...changes,
  });
  const invalid = (error: unknown) =>
    error instanceof CoreError && error.code === 'ACCOUNT_FOLLOW_RESPONSE_INVALID';
  const requestOf = (fn: (...args: never[]) => Promise<unknown>) =>
    fn as unknown as CoreTransport['request'];

  test('complete same-scope follow membership preserves exact identities and unavailable cards', () => {
    for (const value of [
      snapshot([]),
      snapshot(),
      snapshot([
        {
          series_id: series,
          series_status: 'ongoing',
          latest_watched_episode: 0,
          has_watched_latest_episode: false,
          show_update_frequency: '每周更新',
          follow_update_time: 0,
          drama: {
            provider_id: 'hongguo',
            series_id: series,
            title: '真实可选字段',
            cover: '',
            intro: '',
            content_type: '1004',
            episode_count: 30,
            series_status: 'ongoing',
            tags: ['短剧'],
          },
        },
        { series_id: '8888888888888888888', series_status: 'ended' },
      ]),
    ]) {
      expect(validFollowSnapshot(value, scope)).toBe(true);
    }
    expect(validFollowSnapshot(snapshot(), { ...scope, owner_id: '' })).toBe(false);
  });

  test('Rust compact cards retain supported content types and the public u32 episode count', async () => {
    for (const contentType of ['1', '7', '1004']) {
      const observed = snapshot([
        {
          series_id: series,
          series_status: 'ongoing',
          latest_watched_episode: 4,
          has_watched_latest_episode: true,
          show_update_frequency: '每日更新',
          follow_update_time: 123,
          drama: {
            series_id: series,
            title: '追更剧',
            cover: '',
            intro: '',
            content_type: contentType,
            episode_count: contentType === '1' ? 12 : 0xffffffff,
            series_status: 'ongoing',
          },
        },
      ]);
      expect(await readFollow(requestOf(async () => observed), scope)).toEqual(observed);
      const confirmed = receipt({ snapshot: observed });
      expect(await setFollow(requestOf(async () => confirmed), intent)).toEqual(confirmed);
    }
  });

  test('partial malformed duplicate and wrong-scope follow snapshots cannot become membership', () => {
    const badItems = [
      null,
      { series_id: 123 },
      { series_id: '0' },
      { series_id: 'a'.repeat(32) },
      { series_id: series, series_status: 0 },
      { series_id: series, latest_watched_episode: -1 },
      { series_id: series, latest_watched_episode: 1.5 },
      { series_id: series, latest_watched_episode: 10001 },
      { series_id: series, has_watched_latest_episode: 1 },
      { series_id: series, follow_update_time: Number.MAX_SAFE_INTEGER + 1 },
      { series_id: series, follow_update_time: NaN },
      { series_id: series, show_update_frequency: 'x\nsecret' },
      { series_id: series, drama: null },
      { series_id: series, drama: { series_id: '456', title: '', cover: '', intro: '' } },
      {
        series_id: series,
        drama: {
          provider_id: 1,
          series_id: series,
          title: '',
          cover: '',
          intro: '',
        },
      },
      {
        series_id: series,
        drama: {
          provider_id: 'Bad Provider',
          series_id: series,
          title: '',
          cover: '',
          intro: '',
        },
      },
      {
        series_id: series,
        drama: { series_id: series, title: '', cover: '', intro: '', episodes: [] },
      },
      {
        series_id: series,
        drama: { series_id: series, title: '', cover: '', intro: '', vid_list: [] },
      },
      {
        series_id: series,
        drama: { series_id: series, title: '', cover: '', intro: '', content_type: '1010' },
      },
      {
        series_id: series,
        drama: { series_id: series, title: '', cover: '', intro: '', episode_count: 0x100000000 },
      },
      { series_id: series, cookie: 'private' },
    ];
    const values = [
      null,
      {},
      { items: [] },
      { ...snapshot(), owner_id: '456' },
      { ...snapshot(), owner_epoch: 'old' },
      { ...snapshot(), items: null },
      { ...snapshot(), has_more: true },
      { ...snapshot(), complete: false },
      snapshot([{ series_id: series }, { series_id: series }]),
      snapshot(Array.from({ length: 2001 }, (_, i) => ({ series_id: String(i + 1) }))),
      ...badItems.map((item) => snapshot([item])),
    ];
    for (const value of values) expect(validFollowSnapshot(value, scope)).toBe(false);
  });

  test('ACK and observed confirmation remain distinct and exact-intent bound', () => {
    for (const value of [
      receipt(),
      receipt({ confirmed: false, snapshot: snapshot([]) }),
      receipt({
        confirmed: false,
        snapshot: undefined,
        reconciliation_error: 'ACCOUNT_FOLLOW_INCOMPLETE',
      }),
    ]) {
      expect(validFollowMutationResult(value, intent)).toBe(true);
    }
    const cancel = { ...intent, enabled: false };
    expect(
      validFollowMutationResult({ ...receipt(), enabled: false, snapshot: snapshot([]) }, cancel),
    ).toBe(true);
    for (const change of [
      { acknowledged: false },
      { acknowledged: undefined },
      { confirmed: undefined },
      { owner_id: '456' },
      { owner_epoch: 'old' },
      { series_id: '456' },
      { enabled: false },
      { snapshot: undefined },
      { snapshot: { ...snapshot(), owner_epoch: 'old' } },
      { snapshot: snapshot([]) },
      { confirmed: false },
      { confirmed: false, snapshot: undefined },
      { reconciliation_error: 'ACCOUNT_FOLLOW_INCOMPLETE' },
      {
        confirmed: false,
        snapshot: undefined,
        reconciliation_error: 'https://private.invalid/token',
      },
      { cookie: 'private' },
    ]) {
      expect(validFollowMutationResult(receipt(change), intent)).toBe(false);
    }
  });

  test('read and write use the captured transport once and keep their original scope and intent', async () => {
    const calls: { path: string; signal?: AbortSignal; body: unknown }[] = [];
    const abort = new AbortController();
    const request = requestOf(async (path: string, signal?: AbortSignal, body?: unknown) => {
      calls.push({
        path,
        signal,
        body: body === undefined ? undefined : JSON.parse(JSON.stringify(body)),
      });
      return body ? receipt() : snapshot();
    });
    expect(await readFollow(request, scope, abort.signal)).toEqual(snapshot());
    expect(await setFollow(request, intent, abort.signal)).toEqual(receipt());
    expect(calls).toEqual([
      {
        path: '/api/v1/follow?owner_id=123&owner_epoch=current',
        signal: abort.signal,
        body: undefined,
      },
      { path: '/api/v1/follow', signal: abort.signal, body: intent },
    ]);
    const mutable = { ...intent };
    expect(
      invalid(
        await rejection(
          setFollow(
            requestOf(async (_path: string, _abort?: AbortSignal, body?: { series_id: string }) => {
              mutable.series_id = '456';
              body!.series_id = '456';
              return receipt({ series_id: '456' });
            }),
            mutable,
          ),
        ),
      ),
    ).toBe(true);
    const original = { ...scope };
    expect(
      await readFollow(
        requestOf(async () => {
          original.owner_epoch = 'later';
          return snapshot();
        }),
        original,
      ),
    ).toEqual(snapshot());
  });

  test('invalid late or cancelled results never publish, and response loss never retries a POST', async () => {
    expect(
      invalid(
        await rejection(
          readFollow(requestOf(async () => ({ ...snapshot(), owner_epoch: 'old' })), scope),
        ),
      ),
    ).toBe(true);
    expect(
      invalid(
        await rejection(
          setFollow(requestOf(async () => receipt({ acknowledged: false })), intent),
        ),
      ),
    ).toBe(true);
    let calls = 0;
    const lost = new Error('response lost');
    const lostError = await rejection(
      setFollow(
        requestOf(async () => {
          calls++;
          throw lost;
        }),
        intent,
      ),
    );
    expect(lostError).toBe(lost);
    expect(calls).toBe(1);
    for (const run of [
      (request: CoreTransport['request'], abort: AbortSignal) => readFollow(request, scope, abort),
      (request: CoreTransport['request'], abort: AbortSignal) => setFollow(request, intent, abort),
    ]) {
      const early = new AbortController();
      early.abort();
      const earlyError = await rejection(
        run(
          requestOf(async () => {
            calls++;
          }),
          early.signal,
        ),
      );
      expect(earlyError instanceof CoreError && earlyError.code).toBe('CORE_CANCELLED');
      expect(calls).toBe(1);
      const late = new AbortController();
      const lateError = await rejection(
        run(
          requestOf(async () => {
            late.abort();
            return receipt();
          }),
          late.signal,
        ),
      );
      expect(lateError instanceof CoreError && lateError.code).toBe('CORE_CANCELLED');
    }
    for (const run of [
      () =>
        readFollow(
          requestOf(async () => {
            calls++;
          }),
          { ...scope, owner_id: '' },
        ),
      () =>
        setFollow(
          requestOf(async () => {
            calls++;
          }),
          { ...intent, series_id: 'invalid' },
        ),
    ]) {
      const error = await rejection(run());
      expect(error instanceof CoreError && error.code).toBe('ACCOUNT_REQUEST_INVALID');
    }
    expect(calls).toBe(1);
  });
}
