import { expect, test } from 'nsh/test';
import {
  CoreError,
  type CoreTransport,
  readReservations,
  reservationMembership,
  setReservation,
  validReservationMutationResult,
  validReservationSnapshot,
} from '../../../core-client/src/index';
import { rejection } from './support';

export function registerReservationsClientTests() {
  const scope = { owner_id: '123', owner_epoch: 'current' };
  const itemId = '9223372036854775807';
  const seriesId = '9007199254740993';
  const target = { kind: 'item' as const, id: itemId };
  const intent = { ...scope, target, enabled: true };
  const member = (extra: Record<string, unknown> = {}) => ({
    reservation_id: itemId,
    online: false,
    cover: '',
    cover_fallback: '',
    intro: '',
    tags: [],
    ...extra,
  });
  const snapshot = (items: unknown[] = [member()]) => ({ ...scope, items });
  const receipt = (extra: Record<string, unknown> = {}) => ({
    ...intent,
    acknowledged: true,
    confirmed: true,
    snapshot: snapshot(),
    ...extra,
  });
  const invalidResponse = (error: unknown) =>
    error instanceof CoreError && error.code === 'ACCOUNT_RESERVATION_RESPONSE_INVALID';
  const invalidRequest = (error: unknown) =>
    error instanceof CoreError && error.code === 'ACCOUNT_REQUEST_INVALID';
  const requestOf = (fn: (...args: never[]) => Promise<unknown>) =>
    fn as unknown as CoreTransport['request'];
  const clone = <T>(value: T): T => value === undefined ? value : JSON.parse(JSON.stringify(value));

  test('complete membership retains exact large IDs, both groups and optional remote totals', async () => {
    const observed = {
      ...snapshot([
        member({
          title: '待上线',
          publish_time: 253402300799,
          publish_text: '即将上线',
          tags: ['短剧'],
        }),
        member({ reservation_id: '2', series_id: seriesId, online: true }),
        member({ reservation_id: '3', series_id: seriesId, online: false }),
        member({ reservation_id: undefined, series_id: '4', online: true }),
      ]),
      online_total: 0xffffffff,
      upcoming_total: 2,
    };
    expect(
      await readReservations(requestOf(async () => observed), scope),
    ).toEqual(observed);
    expect(reservationMembership(observed as never, target)).toBe(true);
    expect(reservationMembership(observed as never, { kind: 'series', id: seriesId })).toBe(true);
    expect(validReservationSnapshot(snapshot([]), scope)).toBe(true);
    for (const content_type of [undefined, '1', '7', '1004']) {
      const online = snapshot([
        member({
          online: true,
          series_id: seriesId,
          drama: {
            provider_id: 'hongguo',
            series_id: seriesId,
            title: '已上线',
            cover: '',
            intro: '',
            content_type,
            episode_count: 0xffffffff,
          },
        }),
      ]);
      expect(validReservationSnapshot(online, scope)).toBe(true);
    }
  });

  test('missing target-mode identities cannot confirm cancellation after an upcoming title becomes online', () => {
    const online = snapshot([
      member({ reservation_id: undefined, series_id: seriesId, online: true }),
    ]);
    expect(reservationMembership(online as never, target)).toBeUndefined();
    expect(reservationMembership(online as never, { kind: 'series', id: seriesId })).toBe(true);
    expect(
      reservationMembership(snapshot() as never, { kind: 'series', id: seriesId }),
    ).toBeUndefined();
    expect(reservationMembership(snapshot([]) as never, target)).toBe(false);
    expect(
      reservationMembership(snapshot([member({ reservation_id: '2' })]) as never, target),
    ).toBe(false);
    const cancelled = { ...intent, enabled: false };
    const result = receipt({ enabled: false, confirmed: false, snapshot: online });
    expect(validReservationMutationResult(result, cancelled)).toBe(true);
    expect(validReservationMutationResult({ ...result, confirmed: true }, cancelled)).toBe(false);
    const released = snapshot([member({ online: true, series_id: seriesId })]);
    expect(reservationMembership(released as never, target)).toBe(true);
    expect(
      validReservationMutationResult(
        receipt({ enabled: false, snapshot: released }),
        cancelled,
      ),
    ).toBe(false);
    expect(
      reservationMembership(
        { ...online, items: [...online.items, member()] } as never,
        target,
      ),
    ).toBe(true);
    const changedMode = { ...intent, target: { kind: 'series' as const, id: itemId } };
    expect(validReservationMutationResult(receipt(), changedMode)).toBe(false);
  });

  test('strict snapshots reject partial, duplicate, malformed, stale and fabricated playable data', () => {
    for (const value of [
      null,
      {},
      { ...snapshot(), owner_epoch: 'old' },
      { ...snapshot(), owner_id: '456' },
      { ...snapshot(), has_more: true },
      { ...snapshot(), upcoming_total: 0x100000000 },
      snapshot([member(), member({ online: true, series_id: seriesId })]),
      snapshot([member({ reservation_id: undefined })]),
      snapshot([member({ reservation_id: Number(itemId) })]),
      snapshot([member({ reservation_id: '9223372036854775808' })]),
      snapshot([member({ reservation_id: '01' })]),
      snapshot([member({ series_id: null })]),
      snapshot([member({ online: 'true' })]),
      snapshot([member({ publish_time: 253402300800 })]),
      snapshot([member({ title: 'x'.repeat(101) })]),
      snapshot([member({ intro: 'x'.repeat(1025) })]),
      snapshot([member({ publish_text: 'private\nvalue' })]),
      snapshot([member({ tags: ['x'.repeat(25)] })]),
      snapshot([member({ tags: Array(9).fill('tag') })]),
      snapshot([member({ cookie: 'private' })]),
      snapshot([member({ drama: { series_id: seriesId, title: '', cover: '', intro: '' } })]),
      snapshot([
        member({
          online: true,
          series_id: seriesId,
          drama: { series_id: '1', title: '', cover: '', intro: '' },
        }),
      ]),
      snapshot([
        member({
          online: true,
          series_id: seriesId,
          drama: { series_id: seriesId, title: '', cover: '', intro: '', episodes: [] },
        }),
      ]),
      snapshot(
        Array.from({ length: 2001 }, (_, index) => member({ reservation_id: String(index + 1) })),
      ),
    ]) {
      expect(validReservationSnapshot(value, scope)).toBe(false);
    }
  });

  test('ACK remains separate from confirmation and exact target identity', () => {
    for (const result of [
      receipt(),
      receipt({ confirmed: false, snapshot: snapshot([]) }),
      receipt({
        confirmed: false,
        snapshot: undefined,
        reconciliation_error: 'ACCOUNT_RESERVATION_INCOMPLETE',
      }),
    ]) {
      expect(validReservationMutationResult(result, intent)).toBe(true);
    }
    for (const extra of [
      { acknowledged: false },
      { confirmed: false },
      { snapshot: undefined },
      { snapshot: snapshot([]) },
      { owner_epoch: 'old' },
      { target: { kind: 'item', id: '9007199254740992' } },
      { target: { kind: 'series', id: itemId } },
      { target: { kind: 'item', id: Number(itemId) } },
      { target: { ...target, url: 'https://private.invalid' } },
      { reconciliation_error: 'ACCOUNT_RESERVATION_INCOMPLETE' },
      { confirmed: false, snapshot: undefined, reconciliation_error: 'private-value' },
    ]) {
      expect(validReservationMutationResult(receipt(extra), intent)).toBe(false);
    }
  });

  test('captured transport preserves decimal targets and isolates nested caller and transport mutations', async () => {
    const calls: { path: string; signal?: AbortSignal; body: unknown }[] = [];
    const abort = new AbortController();
    const request = requestOf(async (path: string, signal?: AbortSignal, body?: unknown) => {
      calls.push({ path, signal, body: clone(body) });
      return body ? receipt() : snapshot();
    });
    await readReservations(request, scope, abort.signal);
    await setReservation(request, intent, abort.signal);
    expect(calls).toEqual([
      {
        path: '/api/v1/reservations?owner_id=123&owner_epoch=current',
        signal: abort.signal,
        body: undefined,
      },
      { path: '/api/v1/reservations', signal: abort.signal, body: intent },
    ]);
    const mutable = clone(intent);
    const error = await rejection(
      setReservation(
        requestOf(async (_path: string, _abort?: AbortSignal, body?: typeof intent) => {
          mutable.target.id = '2';
          body!.target.id = '2';
          return receipt({ target: { kind: 'item', id: '2' } });
        }),
        mutable,
      ),
    );
    expect(invalidResponse(error)).toBe(true);
    for (const id of [0, Number(itemId), '0', '01', '-1', '1.0', '9223372036854775808']) {
      const invalid = await rejection(
        setReservation(
          requestOf(async () => {
            throw new Error('must reject before dispatch');
          }),
          { ...intent, target: { kind: 'item', id } } as never,
        ),
      );
      expect(invalidRequest(invalid)).toBe(true);
    }
  });

  test('cancelled or lost responses never publish or retry a possibly delivered POST', async () => {
    expect(
      invalidResponse(
        await rejection(
          readReservations(
            requestOf(async () => ({ ...snapshot(), owner_epoch: 'old' })),
            scope,
          ),
        ),
      ),
    ).toBe(true);
    let calls = 0;
    const lost = new Error('response lost');
    const lostError = await rejection(
      setReservation(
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
      (request: CoreTransport['request'], signal: AbortSignal) =>
        readReservations(request, scope, signal),
      (request: CoreTransport['request'], signal: AbortSignal) =>
        setReservation(request, intent, signal),
    ]) {
      const early = new AbortController();
      early.abort();
      const cancelled = (error: unknown) =>
        error instanceof CoreError && error.code === 'CORE_CANCELLED';
      const earlyError = await rejection(
        run(
          requestOf(async () => {
            throw new Error('cancelled before dispatch');
          }),
          early.signal,
        ),
      );
      expect(cancelled(earlyError)).toBe(true);
      const late = new AbortController();
      const lateError = await rejection(
        run(
          requestOf(async (_path: string, _signal?: AbortSignal, body?: unknown) => {
            late.abort();
            return body ? receipt() : snapshot();
          }),
          late.signal,
        ),
      );
      expect(cancelled(lateError)).toBe(true);
    }
  });
}
