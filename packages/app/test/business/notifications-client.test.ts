import { expect, test } from 'nsh/test';
import {
  CoreError,
  markNotificationRead,
  readNotifications,
  validNotificationSnapshot,
} from '../../../core-client/src/index';
import { rejection } from './support';

export function registerNotificationsClientTests() {
  const scope = { owner_id: '9007199254740993', owner_epoch: 'epoch' };
  const item = (read = false) => ({
    id: 'follow:9007199254740993:2:20',
    kind: 'follow_update' as const,
    series_id: '123',
    title: '真实追更剧',
    episode: 2,
    message: '更新至第2集',
    created_at: 1700000000,
    read,
  });
  const snapshot = (items: unknown[] = [item()]) => ({
    ...scope,
    items,
    unread_count: items.filter((row) => !(row as { read: boolean }).read).length,
    stale: false,
  });

  test('notification snapshots stay exact-scope and unread-count consistent', () => {
    expect(validNotificationSnapshot(snapshot(), scope)).toBe(true);
    expect(validNotificationSnapshot(snapshot([item(true)]), scope)).toBe(true);
    expect(
      validNotificationSnapshot(
        snapshot([
          {
            ...item(),
            drama: {
              provider_id: 'hongguo',
              series_id: '123',
              title: '真实追更剧',
              cover: '',
              intro: '',
            },
          },
        ]),
        scope,
      ),
    ).toBe(true);
    expect(
      validNotificationSnapshot(
        snapshot([
          {
            ...item(),
            drama: {
              provider_id: 1,
              series_id: '123',
              title: '真实追更剧',
              cover: '',
              intro: '',
            },
          } as never,
        ]),
        scope,
      ),
    ).toBe(false);
    expect(validNotificationSnapshot(snapshot(), { ...scope, owner_epoch: '' })).toBe(false);
    expect(
      validNotificationSnapshot({ ...snapshot(), items: [{ ...item(), id: '' }] }, scope),
    ).toBe(false);
    expect(validNotificationSnapshot({ ...snapshot(), owner_epoch: 'other' }, scope)).toBe(false);
    expect(validNotificationSnapshot({ ...snapshot(), unread_count: 0 }, scope)).toBe(false);
    expect(validNotificationSnapshot({ ...snapshot(), items: [item(), item()] }, scope)).toBe(
      false,
    );
  });

  test('notification reads capture the exact GET scope and reject malformed responses', async () => {
    const calls: string[] = [];
    const request = async (path: string) => {
      calls.push(path);
      return snapshot();
    };
    expect(await readNotifications(request as never, scope)).toEqual(snapshot());
    expect(calls[0]).toBe(
      '/api/v1/notifications?owner_id=9007199254740993&owner_epoch=epoch',
    );
    const error = await rejection(
      readNotifications(async () => ({ ...snapshot(), unread_count: 4 }) as never, scope),
    );
    expect(error instanceof CoreError && error.code).toBe('ACCOUNT_NOTIFICATION_RESPONSE_INVALID');
  });

  test('mark-read accepts exactly one operation and never dispatches malformed intent', async () => {
    const calls: unknown[] = [];
    const request = async (_path: string, _abort?: AbortSignal, body?: unknown) => {
      calls.push(body);
      return snapshot([item(true)]);
    };
    const invalid = (error: unknown) =>
      error instanceof CoreError && error.code === 'ACCOUNT_REQUEST_INVALID';
    expect(invalid(await rejection(markNotificationRead(request as never, scope as never)))).toBe(
      true,
    );
    expect(
      invalid(
        await rejection(
          markNotificationRead(request as never, { ...scope, all: true, id: item().id } as never),
        ),
      ),
    ).toBe(true);
    expect(
      invalid(
        await rejection(markNotificationRead(request as never, { ...scope, id: '' } as never)),
      ),
    ).toBe(true);
    expect(calls.length).toBe(0);
    await markNotificationRead(request as never, { ...scope, id: item().id } as never);
    await markNotificationRead(request as never, { ...scope, all: true } as never);
    expect(calls).toEqual([{ ...scope, id: item().id }, { ...scope, all: true }]);
  });
}
