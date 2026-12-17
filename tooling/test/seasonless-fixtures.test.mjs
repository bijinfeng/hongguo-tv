import assert from 'node:assert/strict';
import { test } from 'node:test';
import { browsingFixture } from '../src/browsing-fixture.mjs';
import { calendarFixture } from '../src/calendar-fixture.mjs';
import { playerFixture } from '../src/player-fixture.mjs';
import { rankingsFixture } from '../src/rankings-fixture.mjs';

for (const [name, create, id, invalidId] of [
  ['browsing', browsingFixture, '123', '9007199254740993'],
  ['calendar', calendarFixture, '101', '301'],
  ['player', playerFixture, '123', '999'],
  ['rankings', rankingsFixture, '101', '202'],
]) {
  test(`${name} HTTP fixture serves empty seasons only for exact known GET identities`, async () => {
    const fixture = await create();
    const read = (query, options) =>
      fetch(`${fixture.origin}/api/v1/series/seasons${query}`, options);
    try {
      if (name === 'browsing') await fetch(`${fixture.origin}/api/v1/library`);
      const response = await read(`?series_id=${id}`);
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), { ok: true, data: { items: [] } });
      assert.deepEqual(fixture.writes, []);
      fixture.assertReadOnly?.();
      for (const query of [
        '',
        `?series_id=${invalidId}`,
        `?series_id=${id}&extra=1`,
        `?series_id=${id}&series_id=${id}`,
      ])
        assert.notEqual((await read(query)).status, 200, query);
      assert.notEqual((await read(`?series_id=${id}`, { method: 'POST' })).status, 200);
      if (fixture.assertReadOnly) assert.throws(() => fixture.assertReadOnly());
    } finally {
      await fixture.close();
    }
  });
}

test('calendar fixture accepts only the registered provider alongside a known drama', async () => {
  const fixture = await calendarFixture();
  const read = (query) => fetch(`${fixture.origin}/api/v1/series/seasons${query}`);
  try {
    assert.equal((await read('?series_id=101&provider_id=hongguo')).status, 200);
    for (const query of [
      '?series_id=101&provider_id=other',
      '?series_id=101&provider_id=hongguo&provider_id=other',
      '?series_id=101&provider_id=hongguo&extra=1',
    ])
      assert.notEqual((await read(query)).status, 200, query);
  } finally {
    await fixture.close();
  }
});

test('browsing search fixture returns opaque App cursors and retries the same page', async () => {
  const fixture = await browsingFixture();
  const read = (cursor) =>
    fetch(
      `${fixture.origin}/api/v1/search?q=story&source=app${cursor == null ? '' : `&cursor=${cursor}`}`,
    );
  try {
    const first = await (await read()).json();
    assert.equal(first.data.provider_id, 'hongguo');
    assert.equal(first.data.source, 'app');
    assert.equal(first.data.has_more, true);
    assert.equal(first.data.cursor, '1');
    assert.equal(first.data.items[0].series_id, '123');

    assert.equal((await read('1')).status, 503);
    const retried = await (await read('1')).json();
    assert.equal(retried.data.next_offset, 2);
    assert.equal(retried.data.cursor, '2');
    assert.equal(retried.data.items.at(-1).series_id, '186');

    const last = await (await read('2')).json();
    assert.equal(last.data.has_more, false);
    assert.equal(last.data.cursor, undefined);
    assert.equal(last.data.items.at(-1).series_id, '202');
  } finally {
    await fixture.close();
  }
});

test('rankings Web fixture preserves malformed-identity, retry and delayed-detail evidence', async () => {
  const fixture = await rankingsFixture({ destinationFaults: true, detailDelayMs: 30 });
  const detail = (id) =>
    fetch(`${fixture.origin}/api/v1/series/detail?series_id=${id}&content_type=`);
  try {
    await fetch(`${fixture.origin}/api/v1/lists/rank`);
    const malformed = await (await detail('102')).json();
    assert.equal(malformed.data.series_id, '101');
    assert.equal((await detail('102')).status, 503);
    const started = Date.now();
    const delayed = await detail('201');
    assert.equal(delayed.status, 200);
    assert(Date.now() - started >= 25);
    assert.deepEqual(fixture.unknown, []);
  } finally {
    await fixture.close();
  }
});
