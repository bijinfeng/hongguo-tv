import { expect, test } from 'nsh/test';
import type { Account, Drama, Library } from '../../../core-client/src/index';
import { createDetailFavorite } from '../../src/detail-favorite';
import type { Store } from '../../src/store';
import { deferred, withLocale } from './support';

export function registerDetailFavoriteTests() {
  const card = (series_id: string): Drama => ({
    series_id,
    title: `Synthetic ${series_id}`,
    cover: '',
    intro: '',
  });

  function fixture() {
    let summary: Drama | undefined = card('123');
    let active = true;
    let epoch = 'a'.repeat(32);
    let owner = '123';
    let libraryOwner = owner;
    let job: ReturnType<Store['favoriteOperation']>;
    let pending = deferred<void>();
    const members = new Set<string>();
    const calls: unknown[] = [];
    const store = {
      account: () => ({ owner_id: owner, owner_epoch: epoch }) as Account,
      library: () => ({ owner_id: libraryOwner, entries: [], favorites: [] }) as Library,
      favoriteOperation: () => job,
      isFavorite: (drama: Drama) => members.has(drama.series_id),
      setFavorite: (drama: Drama, value: boolean) => {
        calls.push({ drama, value });
        job = {
          id: calls.length,
          ownerId: owner,
          ownerEpoch: epoch,
          providerId: drama.provider_id ?? 'hongguo',
          seriesId: drama.series_id,
          value,
          status: 'pending',
          error: '',
        };
        pending = deferred<void>();
        return pending.promise;
      },
      retryFavorite: async (id: number) => {
        calls.push({ retry: id });
      },
    } as unknown as Pick<
      Store,
      'account' | 'library' | 'favoriteOperation' | 'isFavorite' | 'setFavorite' | 'retryFavorite'
    >;
    return {
      action: createDetailFavorite(
        store,
        () => summary,
        () => active,
      ),
      calls,
      members,
      summary: (next: Drama | undefined) => {
        summary = next;
      },
      active: (next: boolean) => {
        active = next;
      },
      epoch: (next: string) => {
        epoch = next;
      },
      owner: (next: string) => {
        owner = next;
      },
      libraryOwner: (next: string) => {
        libraryOwner = next;
      },
      job: () => job,
      status: (status: 'pending' | 'failed' | 'unresolved' | 'complete') => {
        job = { ...job!, status, error: status === 'complete' ? '' : 'Synthetic receipt unknown' };
      },
      resolve: () => pending.resolve(),
      reject: () => pending.reject(new Error('Synthetic admission error')),
    };
  }

  test('membership changes only from committed store data and pending work cannot retarget another season', async () => {
    const f = fixture();
    const pending = f.action.press();
    expect(f.action.pending()).toBe(true);
    expect(f.action.selected()).toBe(false);
    expect(f.calls).toEqual([{ drama: card('123'), value: true }]);
    f.summary(card('124'));
    await f.action.press();
    expect(f.calls.length).toBe(1);
    expect(f.action.disabled()).toBe(true);
    f.members.add('123');
    f.status('complete');
    f.resolve();
    await pending;
    expect(f.action.selected()).toBe(false);
    f.summary(card('123'));
    expect(f.action.selected()).toBe(true);
  });

  test('an unresolved cancellation retries its original operation without deriving a new toggle', () =>
    withLocale('zh', async () => {
      const f = fixture();
      f.members.add('123');
      const pending = f.action.press();
      f.status('unresolved');
      f.resolve();
      await pending;
      expect(f.action.selected()).toBe(true);
      expect(f.action.retryLabel()).toBe('确认收藏结果');
      expect(f.action.disabled()).toBe(true);
      await f.action.press();
      await f.action.retry();
      expect(f.calls).toEqual([{ drama: card('123'), value: false }, { retry: 1 }]);
      f.summary(card('124'));
      expect(f.action.retryable()).toBe(true);
      expect(f.action.retryLabel()).toBe('确认上一条收藏结果');
      await f.action.retry();
      expect(f.calls.at(-1)).toEqual({ retry: 1 });
      expect(f.calls.length).toBe(3);
    }));

  test('owner epoch rotation, background and mismatched libraries cannot admit or retry an old intent', async () => {
    const f = fixture();
    const pending = f.action.press();
    f.status('failed');
    f.resolve();
    await pending;
    f.epoch('b'.repeat(32));
    expect(f.action.retryable()).toBe(false);
    await f.action.retry();
    f.active(false);
    await f.action.press();
    f.active(true);
    f.libraryOwner('456');
    await f.action.press();
    expect(f.calls.length).toBe(1);
  });

  test('late admission errors do not leak into a new season or a hidden detail page', async () => {
    for (const change of ['season', 'inactive', 'epoch']) {
      const f = fixture();
      const pending = f.action.press();
      if (change === 'season') f.summary(card('124'));
      else if (change === 'inactive') f.active(false);
      else f.epoch('b'.repeat(32));
      f.reject();
      await pending;
      expect(f.action.message()).toBe('');
    }
  });
}
