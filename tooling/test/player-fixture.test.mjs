import { test } from 'node:test';
import assert from 'node:assert/strict';
import { playerFixture } from '../src/player-fixture.mjs';
import { createLibraryWriter } from '../../packages/core-client/src/library-writer.ts';

test('player acceptance fixture serves original byte ranges and records only explicit progress', async () => {
  const fixture = await playerFixture();
  try {
    const json = (path, options) =>
      fetch(fixture.origin + path, options).then((response) => response.json());
    const { episodes: _episodes, ...drama } = (await json('/api/v1/series/detail?series_id=123'))
      .data;
    assert.equal(drama.intro, '');
    assert.deepEqual(await json('/api/v1/series/seasons?series_id=123'), {
      ok: true,
      data: { items: [] },
    });
    const search = (await json('/api/v1/search?q=自制媒体&source=app')).data;
    assert.equal(search.provider_id, 'hongguo');
    assert.equal(search.source, 'app');
    assert.equal(search.has_more, false);
    assert.equal(search.next_offset, 0);
    assert.equal(search.items[0].series_id, drama.series_id);
    assert.equal((await fetch(fixture.origin + '/api/v1/series/not-a-route')).status, 404);
    const info = await json('/api/v1/play/info?vid=456');
    assert.match(info.data.path, /^\/minireel-proxy\/media\/a{64}$/);
    const full = await fetch(fixture.origin + info.data.path);
    const bytes = new Uint8Array(await full.arrayBuffer());
    assert.equal(full.headers.get('Content-Type'), 'video/mp4');
    const range = await fetch(fixture.origin + info.data.path, {
      headers: { Range: 'bytes=8-15' },
    });
    assert.equal(range.status, 206);
    assert.equal(range.headers.get('Content-Range'), `bytes 8-15/${bytes.length}`);
    assert.deepEqual(new Uint8Array(await range.arrayBuffer()), bytes.subarray(8, 16));
    const invalid = await fetch(fixture.origin + info.data.path, {
      headers: { Range: 'bytes=99-1' },
    });
    assert.equal(invalid.status, 416);
    assert.equal(
      (await fetch(fixture.origin + info.data.path, { method: 'HEAD' })).headers.get(
        'Content-Length',
      ),
      String(bytes.length),
    );
    assert.deepEqual(fixture.writes, []);
    const writer = createLibraryWriter(async (path, _abort, body) => {
      const result = await json(path, {
        method: body === undefined ? 'GET' : 'POST',
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (!result.ok) throw new Error(result.error);
      return result.data;
    });
    const write = {
      action: 'progress',
      drama,
      episode: 1,
      position: 2,
      duration: 12,
      video_id: '456',
      completed: false,
    };
    const saved = await writer.write(write);
    assert.deepEqual(fixture.writes, [write]);
    const path = `/api/v1/library/operation?session_id=${saved.session_id}&operation_id=1`;
    const replay = await json(path, { method: 'POST', body: JSON.stringify(write) });
    assert.deepEqual(replay.data.outcome.library, saved.library);
    assert.equal(
      (
        await fetch(fixture.origin + path, {
          method: 'POST',
          body: JSON.stringify({ ...write, position: 3 }),
        })
      ).status,
      409,
    );
    const bad = await fetch(fixture.origin + path, { method: 'POST', body: '{' });
    assert.equal(bad.status, 400);
    assert.equal(
      (
        await fetch(fixture.origin + '/api/v1/library', {
          method: 'POST',
          body: JSON.stringify(write),
        })
      ).status,
      409,
    );
    assert.equal(fixture.writes.length, 1);
  } finally {
    await fixture.close();
  }
});
