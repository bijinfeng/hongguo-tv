import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { root } from './process.mjs';

/** Acceptance-only HTTP fixture; never imported or started by a product entry. */
export async function browsingFixture({
  discovery = 'populated',
  feed = false,
  detailExtras = false,
  port = 0,
} = {}) {
  if (!['populated', 'failure-then-empty'].includes(discovery))
    throw new Error('Unknown discovery fixture scenario');
  const requests = [];
  const continuations = new Map();
  let keywords = ['重生', '古装'];
  let clearAttempts = 0;
  let discoveryReads = 0;
  const categoryRetries = new Set();
  const feedRetries = new Set();
  const writes = [];
  let librarySession = 0n;
  let nextLibraryOperation = 1n;
  const libraryReceipts = new Map();
  const unknown = [];
  const media = [];
  const samples = feed
    ? await Promise.all(
        ['a', 'b'].map((name) => readFile(resolve(root, `apps/tv/fixtures/t0-${name}.mp4`))),
      )
    : [];
  let origin;
  const episodes = Array.from({ length: 75 }, (_, i) => ({
    index: i + 1,
    video_id: String(1000 + i),
    locked: i === 59,
  }));
  const knownDramaIds = new Set();
  const drama = (i = 0) => {
    knownDramaIds.add(String(123 + i));
    return {
      series_id: String(123 + i),
      title: i ? `重生之后 ${i + 1}` : '重生之后',
      cover: `${origin}/cover/${i % 4}`,
      intro: '重新开始的故事。面对熟悉的选择，这一次她决定走自己的路。',
      episode_count: 75,
      episodes,
    };
  };
  const server = createServer(async (req, res) => {
    const record = { method: req.method, url: req.url };
    requests.push(record);
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') {
      res.writeHead(204).end();
      return;
    }
    const url = new URL(req.url, origin);
    if (detailExtras && req.method !== 'GET') {
      let body = '';
      for await (const chunk of req) body += chunk;
      record.body = body;
      record.status = 409;
      writes.push(record);
      res
        .writeHead(409, { 'Content-Type': 'application/json' })
        .end(JSON.stringify({ ok: false, error: 'Detail browsing must not write' }));
      return;
    }
    if (url.pathname.startsWith('/cover/')) {
      const image = ['home', 'night', 'return', 'spring'][Number(url.pathname.at(-1))];
      const cover = (name) => resolve(root, `tooling/fixtures/covers/${name}.jpg`);
      res.setHeader('Content-Type', 'image/jpeg');
      // A missing optional cover falls back to a sibling so one absent asset never fails a read.
      res.end(await readFile(cover(image)).catch(() => readFile(cover('night'))));
      return;
    }
    const reply = (data, status = 200) => {
      record.status = status;
      res
        .writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
        .end(JSON.stringify(status === 200 ? { ok: true, data } : { ok: false, error: data }));
    };
    if (url.pathname === '/api/v1/providers') {
      if (url.search || req.method !== 'GET') return reply('Providers reject inputs', 400);
      return reply({
        providers: [
          {
            provider_id: 'hongguo',
            display_name: '红果',
            protocol_version: 1,
            enabled: true,
            trust: 'builtin',
            publisher: 'host',
            version: '1.0.0',
            capabilities: {
              detail: true,
              episodes: true,
              playback_resolve: true,
              search: true,
              browse: true,
              suggestions: true,
              seasons: true,
              rankings: true,
              calendar: true,
              account: true,
              share_resolve: false,
            },
            routes: [{ route_id: 'hongguo.app', kind: 'app', priority: 1, enabled: true }],
          },
        ],
      });
    }
    if (detailExtras) {
      const reject = (message) => {
        unknown.push(record);
        return reply(message, 400);
      };
      if (/\/play\/|\/media\/|\/minireel-proxy\//.test(url.pathname)) {
        media.push(record);
        return reply('Detail browsing must not prepare or read media', 409);
      }
      const exact = (entries) =>
        JSON.stringify([...url.searchParams].sort()) === JSON.stringify(entries.sort());
      const known = (id) =>
        /^[0-9]+$/.test(id ?? '') &&
        ((Number(id) >= 123 && Number(id) <= 204) || (Number(id) >= 300 && Number(id) <= 343));
      const summary = (id) => ({
        series_id: id,
        title: id === '123' ? '重生之后' : id === '124' ? '重生之后 · 第2季' : `归途与春山 ${id}`,
        cover: `${origin}/cover/${Number(id) % 4}`,
        intro: '重新开始的故事。面对熟悉的选择，这一次她决定走自己的路。',
        episode_count: 2,
      });
      const detail = (id) => ({
        ...summary(id),
        episodes: [1, 2].map((index) => ({ index, video_id: `${id}${index}`, locked: false })),
        actors:
          id === '123'
            ? [
                {
                  actor_id: '9007199254740993',
                  name: '林初与山海之间的漫长旅程还有那些未曾说完的故事在岁月流转之后再次走向春天的约定',
                  avatar: `${origin}/cover/0`,
                },
                { name: '没有演员编号的特别出演与漫长中文姓名', avatar: '' },
              ]
            : id === '300'
              ? [{ name: '只有姓名也应能安静读完的特别出演'.repeat(7).slice(0, 100), avatar: '' }]
              : [],
        related:
          id === '123'
            ? Array.from({ length: 44 }, (_, index) => summary(String(300 + index)))
            : [],
      });
      if (url.pathname === '/api/v1/library' && exact([]))
        return reply({
          owner_id: '',
          favorites: [],
          entries: [
            {
              drama: summary('123'),
              episode: 1,
              video_id: '1231',
              position: 15,
              last_played_at: 123,
            },
          ],
        });
      if (url.pathname === '/api/v1/account' && exact([]))
        return reply({
          logged_in: false,
          sync: { state: 'local', pending: 0 },
          qr_login_available: false,
        });
      if (url.pathname === '/api/v1/search/history' && exact([])) return reply({ items: [] });
      // The TV home warms its default category lane before any card is opened.
      if (
        url.pathname === '/api/v1/category' &&
        exact([
          ['genre', ''],
          ['category_dim_theme', ''],
          ['sort', ''],
          ['selectors', '1'],
        ])
      )
        return reply({ items: [], filters: [], has_more: false, session_id: '', next_offset: 0 });
      if (url.pathname === '/api/v1/series/detail') {
        const id = url.searchParams.get('series_id');
        if (
          !known(id) ||
          !exact([
            ['series_id', id],
            ['content_type', ''],
          ])
        )
          return reject('Unexpected detail identity or parameters');
        return reply(detail(id));
      }
      if (url.pathname === '/api/v1/series/seasons') {
        const id = url.searchParams.get('series_id');
        if (!known(id) || !exact([['series_id', id]]))
          return reject('Unexpected season identity or parameters');
        return reply({
          items: ['123', '124'].includes(id)
            ? ['123', '124'].map((season, index) => ({
                drama: summary(season),
                season_index: index + 1,
                label: `第${index + 1}季`,
                playable: true,
                upcoming: false,
                first_video_id: `${season}1`,
              }))
            : [],
        });
      }
      if (url.pathname === '/api/v1/actors/works' && exact([['actor_id', '9007199254740993']]))
        return reply({
          actor: {
            id: '9007199254740993',
            name: '林初与山海之间的漫长旅程还有那些未曾说完的故事在岁月流转之后再次走向春天的约定',
            avatar: `${origin}/cover/0`,
            description: '',
          },
          items: Array.from({ length: 82 }, (_, index) => summary(String(123 + index))),
        });
      return reject('Unknown detail extras acceptance route');
    }
    if (url.pathname === '/api/v1/series/seasons') {
      if (
        req.method !== 'GET' ||
        [...url.searchParams.keys()].length !== 1 ||
        !knownDramaIds.has(url.searchParams.get('series_id'))
      )
        return reply('Unexpected seasonless browsing drama identity or parameters', 400);
      return reply({ items: [] });
    }
    if (feed && url.pathname.startsWith('/minireel-proxy/media/')) {
      const token = url.pathname.split('/').at(-1);
      const sample =
        token === 'a'.repeat(64) ? samples[0] : token === 'b'.repeat(64) ? samples[1] : undefined;
      if (!sample || !['GET', 'HEAD'].includes(req.method))
        return reply('Unknown fixture media', 404);
      let start = 0,
        end = sample.length - 1;
      res.setHeader('Content-Type', 'video/mp4');
      res.setHeader('Accept-Ranges', 'bytes');
      if (req.headers.range) {
        const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range);
        if (
          !range ||
          Number(range[1]) >= sample.length ||
          (range[2] && Number(range[2]) < Number(range[1]))
        ) {
          res.writeHead(416, { 'Content-Range': `bytes */${sample.length}` }).end();
          return;
        }
        start = Number(range[1]);
        end = range[2] ? Math.min(Number(range[2]), end) : end;
        res.statusCode = 206;
        res.setHeader('Content-Range', `bytes ${start}-${end}/${sample.length}`);
      }
      res.setHeader('Content-Length', end - start + 1);
      res.end(req.method === 'HEAD' ? undefined : sample.subarray(start, end + 1));
      return;
    }
    if (feed && url.pathname === '/api/v1/lists/recommend') {
      const channel = url.searchParams.get('channel');
      const more = url.searchParams.has('offset');
      const offset = Number(url.searchParams.get('offset') || 0);
      const retryKey = `${channel}:${offset}`;
      if (channel === '16' && !more) feedRetries.clear();
      await new Promise((resolve) => setTimeout(resolve, 300));
      if (
        ((channel === '39' && !more) || (channel === '16' && offset === 6)) &&
        !feedRetries.has(retryKey)
      ) {
        feedRetries.add(retryKey);
        return reply('推荐暂时不可用', 503);
      }
      const ids =
        channel === '39'
          ? more
            ? [300]
            : []
          : channel === '36'
            ? more
              ? [101, 102]
              : [100, 101]
            : !more
              ? [0, 1]
              : offset === 6
                ? []
                : [1, 2];
      return reply({
        channel,
        items: ids.map((i) => {
          const value = drama(i);
          delete value.episodes;
          return value;
        }),
        has_more: channel === '16' ? offset < 12 : !more,
        next_offset: channel !== '16' && !more ? 0 : offset + 6,
        feed_cell: '123',
        feed_plan: '456',
        session_id: `fixture-feed-${channel}-${offset}`,
        diagnostics: {},
      });
    }
    if (feed && url.pathname === '/api/v1/play/info')
      return reply({
        path:
          '/minireel-proxy/media/' +
          (url.searchParams.get('vid') === '1001' ? 'b' : 'a').repeat(64),
        vid: url.searchParams.get('vid'),
        quality: '720P',
        qualities: ['720P'],
      });
    if (feed && url.pathname === '/api/v1/play/release') return reply({ released: true });
    if (
      feed &&
      ['/api/v1/library/session', '/api/v1/library/operation'].includes(url.pathname) &&
      req.method === 'POST'
    ) {
      let body = '';
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 65536) return reply('Fixture request too large', 413);
      }
      let change;
      try {
        change = JSON.parse(body);
        record.body = change;
      } catch {
        return reply('Invalid fixture JSON', 400);
      }
      if (url.pathname === '/api/v1/library/session') {
        if (url.search || JSON.stringify(change) !== JSON.stringify({ owner_id: '' }))
          return reply('Invalid fixture guest session', 400);
        librarySession++;
        nextLibraryOperation = 1n;
        libraryReceipts.clear();
        return reply({ session_id: librarySession.toString(16).padStart(32, '0') });
      }
      const session = librarySession.toString(16).padStart(32, '0');
      const operation = url.searchParams.get('operation_id');
      if (
        !librarySession ||
        url.searchParams.get('session_id') !== session ||
        url.searchParams.getAll('session_id').length !== 1 ||
        url.searchParams.getAll('operation_id').length !== 1 ||
        [...url.searchParams.keys()].length !== 2 ||
        !/^[1-9][0-9]*$/.test(operation ?? '')
      )
        return reply('Invalid fixture operation identity', 409);
      const payload = JSON.stringify(change);
      const previous = libraryReceipts.get(operation);
      if (previous)
        return previous.payload === payload
          ? reply(previous.receipt)
          : reply('Conflicting fixture operation payload', 409);
      if (operation !== String(nextLibraryOperation))
        return reply('Non-continuous fixture operation identity', 409);
      if (
        change?.action !== 'progress' ||
        (change.owner_id ?? '') !== '' ||
        !change.drama ||
        change.drama.episodes !== undefined ||
        change.drama.comments !== undefined
      )
        return reply('Feed fixture accepts compact guest progress only', 400);
      writes.push(change);
      nextLibraryOperation++;
      const { action: _action, owner_id: _ownerId, ...entry } = change;
      const receipt = {
        session_id: session,
        operation_id: operation,
        outcome: {
          status: 'committed',
          library: {
            owner_id: '',
            favorites: [],
            entries: [{ ...entry, last_played_at: Date.now() }],
          },
        },
      };
      libraryReceipts.set(operation, { payload, receipt });
      return reply(receipt);
    }
    if (url.pathname === '/api/v1/category') {
      if (req.method !== 'GET' || url.searchParams.has('q'))
        return reply('Invalid category input', 400);
      const genre = url.searchParams.get('genre');
      const theme = url.searchParams.get('category_dim_theme');
      const offset = Number(url.searchParams.get('offset') || 0);
      const selection = `${genre}:${theme}:${url.searchParams.get('sort')}`;
      if (!offset) categoryRetries.delete(selection);
      if (offset === 30 && !categoryRetries.has(selection)) {
        categoryRetries.add(selection);
        return reply('分类续页暂时不可用', 503);
      }
      const family = genre === 'comic_series' ? 100 : 0;
      const base = theme === 'cate_165' ? 50 : theme === 'cate_2' ? 70 : 0;
      const filters = [
        {
          type: 'genre',
          label: '体裁',
          options: [
            { id: 'short_play', label: '短剧' },
            { id: 'comic_series', label: '漫剧' },
          ],
        },
        {
          type: 'category_dim_theme',
          label: '主题',
          options: [
            { id: 'cate_165', label: '悬疑' },
            { id: 'cate_2', label: '都市' },
            { id: 'cate_3', label: '家庭' },
            { id: 'cate_4', label: '古装' },
            { id: 'cate_5', label: '重生' },
            // Long option label keeps chip overflow and wrapping covered by fixtures.
            { id: 'cate_6', label: '古装穿越重生复仇' },
          ],
        },
        {
          type: 'sort',
          label: '推荐',
          options: [
            { id: 'hot_collect', label: '最高收藏' },
            { id: 'online_time', label: '最新' },
            { id: 'hot_score', label: '最热门' },
          ],
        },
      ];
      await new Promise((resolve) => setTimeout(resolve, offset ? 180 : 450));
      return reply({
        items:
          offset === 30 || theme === 'cate_3'
            ? []
            : Array.from({ length: offset ? 12 : 18 }, (_, i) => {
                const summary = drama(family + base + (offset ? 16 : 0) + i);
                delete summary.episodes;
                return summary;
              }),
        has_more: offset < 45 && theme !== 'cate_3',
        next_offset: offset ? offset + 15 : 30,
        session_id: `fixture-${selection}-${offset + 15}`,
        ...(url.searchParams.get('selectors') === '1' ? { filters } : {}),
      });
    }
    if (url.pathname === '/api/v1/search/discovery') {
      if (url.search || req.method !== 'GET') return reply('Discovery rejects inputs', 400);
      discoveryReads++;
      if (discovery === 'failure-then-empty') {
        if (discoveryReads % 2 === 1) {
          await new Promise((resolve) => setTimeout(resolve, 1400));
          return reply('合成发现失败', 503);
        }
        return reply({ guesses: [], boards: [] });
      }
      return reply({
        guesses: [`推荐词${discoveryReads}`, '山海归来'].map((query) => ({
          series_id: '',
          title: query,
          query,
          cover: '',
          intro: '',
        })),
        boards: [
          {
            id: 'short',
            items: Array.from({ length: 6 }, (_, i) => ({ ...drama(i + 40), content_type: '1' })),
          },
          {
            id: 'comic',
            items: Array.from({ length: 6 }, (_, i) => ({
              ...drama(i + 46),
              content_type: '1004',
            })),
          },
        ],
      });
    }
    if (url.pathname === '/api/v1/search/suggestions') {
      const q = url.searchParams.get('q');
      if (q === '建议失败') return reply('合成联想失败', 503);
      if (q === '无建议') return reply({ items: [] });
      return reply({
        items: [
          {
            kind: 'short_play_actor',
            key: 'actor-opaque',
            name: '林初',
            actor_id: '9007199254740993',
            meta: '演员',
          },
          {
            kind: 'short_play_name',
            key: 'series-opaque',
            name: '重生之后',
            drama: drama(),
            meta: '75 集',
          },
          { kind: 'common_query', key: 'keyword-opaque', name: '山海归来' },
          { kind: 'common_query', key: 'long-opaque', name: '词'.repeat(81) },
        ],
      });
    }
    if (url.pathname === '/api/v1/actors/works') {
      if (url.searchParams.get('actor_id') !== '9007199254740993')
        return reply('Wrong actor identity', 400);
      await new Promise((resolve) => setTimeout(resolve, 360));
      return reply({
        actor: {
          id: '9007199254740993',
          name: '林初',
          description: '用故事连接每一种生活。',
          avatar: `${origin}/cover/0`,
        },
        items: Array.from({ length: 82 }, (_, i) => drama(i)),
      });
    }
    if (url.pathname === '/api/v1/search/history') {
      if (req.method === 'POST') {
        let body = '';
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 4096) return reply('Fixture keyword request too large', 413);
        }
        let action;
        try {
          action = JSON.parse(body);
        } catch {
          return reply('Invalid fixture JSON', 400);
        }
        record.body = action;
        if (action.action === 'clear') {
          await new Promise((resolve) => setTimeout(resolve, 500));
          if (++clearAttempts % 2) return reply('合成清空失败', 503);
          keywords = [];
        } else if (action.action === 'add' && typeof action.query === 'string') {
          keywords = [action.query, ...keywords.filter((term) => term !== action.query)].slice(
            0,
            10,
          );
        } else return reply('Invalid fixture keyword action', 400);
      }
      return reply({ items: keywords });
    }
    if (req.method === 'POST') {
      reply('Acceptance fixture rejects writes', 409);
      return;
    }
    if (url.pathname === '/api/v1/library') {
      const { episodes: _episodes, ...summary } = drama();
      reply({
        owner_id: '',
        favorites: [],
        entries: [
          {
            drama: summary,
            episode: 59,
            video_id: '1058',
            position: 15,
            last_played_at: 123,
          },
        ],
      });
      return;
    }
    if (url.pathname === '/api/v1/account') {
      reply({ logged_in: false, sync: { state: 'local', pending: 0 }, qr_login_available: false });
      return;
    }
    if (url.pathname === '/api/v1/search') {
      const cursor = url.searchParams.get('cursor');
      const offset = cursor == null ? 0 : Number(cursor);
      if (!offset) continuations.set(url.searchParams.get('q'), 0);
      if (offset) {
        await new Promise((resolve) => setTimeout(resolve, 1200));
        const term = url.searchParams.get('q');
        const attempt = (continuations.get(term) || 0) + 1;
        continuations.set(term, attempt);
        if (offset === 1 && attempt === 1) {
          reply('合成分页失败', 503);
          return;
        }
      }
      const start = offset === 0 ? 0 : offset === 1 ? 39 : 63;
      const count = offset === 0 ? 40 : offset === 1 ? 25 : 17;
      reply({
        provider_id: 'hongguo',
        items: Array.from({ length: count }, (_, i) => drama(start + i)),
        has_more: offset < 2,
        next_offset: offset + 1,
        source: 'app',
        ...(offset < 2 ? { cursor: String(offset + 1) } : {}),
      });
      return;
    }
    if (url.pathname === '/api/v1/series/detail') {
      if (!knownDramaIds.has(url.searchParams.get('series_id')))
        return reply('Unknown browsing drama identity', 404);
      reply(drama(Number(url.searchParams.get('series_id')) - 123));
      return;
    }
    if (url.pathname === '/api/v1/play/info') {
      reply('CORE_NOT_IMPLEMENTED', 501);
      return;
    }
    reply('Unknown acceptance route', 404);
  });
  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
  return {
    origin,
    requests,
    writes,
    unknown,
    media,
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(resolve);
      }),
  };
}

export async function detailExtrasFixture(options = {}) {
  const fixture = await browsingFixture({ ...options, detailExtras: true });
  return {
    ...fixture,
    assertReadOnly: () => verifyDetailExtrasRequests(fixture, { completed: false }),
  };
}

/** Server evidence is independent of host request recording and catches hidden writes or media. */
export function verifyDetailExtrasRequests(fixture, { completed = true } = {}) {
  const { requests, writes, unknown, media } = fixture;
  assert.deepEqual(writes, [], 'Detail browsing must never write');
  assert.deepEqual(media, [], 'Detail browsing must never prepare or fetch media');
  assert.deepEqual(unknown, [], 'Every detail browsing request must match a known exact route');
  assert(
    requests.every(({ method }) => method === 'GET'),
    'Only GET is allowed',
  );
  const urls = requests.map(({ url }) => new URL(url, fixture.origin));
  assert(!urls.some(({ pathname }) => /\/play\/|\/media\/|\/minireel-proxy\//.test(pathname)));
  const details = urls.filter(({ pathname }) => pathname === '/api/v1/series/detail');
  const actors = urls.filter(({ pathname }) => pathname === '/api/v1/actors/works');
  if (completed) {
    for (const id of ['123', '124', '204', '343'])
      assert(
        details.some((url) => url.searchParams.get('series_id') === id),
        `Detail ${id} must be read`,
      );
    assert(actors.length, 'Actor works must be read');
  }
  assert(
    actors.every((url) => url.search === '?actor_id=9007199254740993'),
    'Actor identity must stay an exact decimal string',
  );
  assert(
    details.every(
      (url) => [...url.searchParams].length === 2 && url.searchParams.get('content_type') === '',
    ),
    'Detail requests must preserve the empty content type',
  );
  return {
    suite: 'detail-extras',
    passed: true,
    detailReads: details.length,
    actorReads: actors.length,
    writes: writes.length,
    media: media.length,
    unknown: unknown.length,
  };
}
