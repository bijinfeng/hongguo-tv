import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { registerHooks } from 'node:module';
import test from 'node:test';

registerHooks({
  resolve(specifier, context, next) {
    if (
      specifier.startsWith('.') &&
      !specifier.endsWith('.ts') &&
      context.parentURL?.includes('/packages/app/src/')
    )
      return next(`${specifier}.ts`, context);
    return next(specifier, context);
  },
});
const { collectionRows, createCollectionModel } =
  await import('../../packages/app/src/pages/collection/model.ts');
const { measureLaneTarget } =
  await import('../../packages/app/src/pages/collection/lane-target.ts');

const item = (id) => ({ series_id: String(id), title: `作品${id}`, cover: '', intro: '' });
const range = (count, first = 5000) =>
  Array.from({ length: count }, (_, index) => item(first + index));
const deferred = () => {
  let resolve;
  const promise = new Promise((done) => {
    resolve = done;
  });
  return { promise, resolve };
};
const settle = async () => {
  for (let pass = 0; pass < 16; pass++) await Promise.resolve();
};
/** A measured frame: where its top left is in the page, and how big it is. */
const frame = (x, y, width, height) => ({
  pagePosition: { x, y },
  bounds: { size: { width, height } },
});
/** A card fully inside a lane that starts at the page's top left. */
const shown = () => frame(0, 50, 200, 300);
const anchored = (index, offset) => ({ index, viewOffset: -offset, animated: false });

/** One collection viewport on a fake host: frames run when the test says, and every reading and
 * measurement answers when the test says. */
function collection(options = {}) {
  const page = {
    items: range(48),
    collection: 'first',
    active: true,
    rowSize: options.rowSize ?? 4,
    axis: options.axis ?? 'y',
    epoch: 0,
  };
  const frames = new Map();
  const scrolls = [];
  const focused = [];
  const events = [];
  const asked = [];
  const reads = { lane: 0, reading: 0 };
  let serial = 0;
  const lane = {
    reading: async () => ({ index: 0, offset: 0 }),
    bounds: async () => frame(0, 0, 900, 400),
    scrollToIndex(next) {
      scrolls.push(next);
    },
    measureScrollPosition() {
      reads.reading++;
      return lane.reading();
    },
    measure() {
      reads.lane++;
      return lane.bounds();
    },
  };
  const model = createCollectionModel({
    items: () => page.items,
    collection: () => page.collection,
    active: () => page.active,
    rowSize: () => page.rowSize,
    layout: () => page.axis,
    measureTarget:
      options.viewport === 'parent'
        ? undefined
        : (card, list) => measureLaneTarget(card, list, page.axis),
    focusGuard: () => {
      const owned = page.epoch;
      return () => owned === page.epoch;
    },
    onOpen: (drama, restore) => events.push(['open', drama.series_id, restore]),
    onSource: (restore) => events.push(['source', restore]),
    onEmptyFocus: () => events.push(['empty']),
    frame: (work) => {
      frames.set(++serial, work);
      return serial;
    },
    cancel: (handle) => frames.delete(handle),
  });
  model.attachList(lane);
  /** The scroll owner reports where the reader is once a gesture settles. */
  const read = async (index, offset) => {
    lane.reading = async () => ({ index, offset });
    model.capture();
    await settle();
  };
  const flush = () => {
    for (let pass = 0; frames.size && pass < 32; pass++) {
      const queued = [...frames.values()];
      frames.clear();
      for (const work of queued) work();
    }
  };
  const run = async () => {
    for (let pass = 0; pass < 8; pass++) {
      flush();
      await settle();
    }
  };
  /** A mounted card; `measure` says where the host laid it out. */
  const card = (id, measure) => {
    const ref = {
      shows: String(id),
      measure: () => Promise.resolve(measure ?? shown()),
      focus: () => focused.push(ref.shows),
    };
    model.bind(ref.shows, ref);
    return ref;
  };
  /** The reader opens a card: the page is handed the one way back to it. */
  const leave = (id) => {
    model.open(item(id));
    const [source, open] = events.slice(-2);
    assert.deepEqual(open, ['open', String(id), source[1]], 'a press reports one way back');
    return source[1];
  };
  const focus = (id) => {
    const source = model.focus(id);
    if (source && options.cursor)
      asked.push({ remaining: source.remaining, distance: options.focusLead ?? 8 });
    return source;
  };
  return {
    page,
    model,
    focus,
    lane,
    scrolls,
    focused,
    events,
    asked,
    reads,
    frames,
    read,
    flush,
    run,
    card,
    leave,
  };
}

test('rows are named by the item that leads them, so a recycled row keeps its identity', () => {
  const items = range(10);
  const rows = collectionRows(items, 4);
  assert.deepEqual(
    rows.map((row) => row.id),
    ['5000', '5004', '5008'],
  );
  assert.deepEqual(
    rows.map((row) => row.items.length),
    [4, 4, 2],
  );
  assert.equal(collectionRows(items, 1).length, 10);
  assert.deepEqual(collectionRows([], 4), []);
});

test('a reading follows its row by identity through a reorder, an appended page and a reflow', async () => {
  const host = collection();
  await host.read(10, 37);
  host.model.returnToAnchor();
  host.flush();
  assert.deepEqual(host.scrolls.at(-1), anchored(10, 37));

  host.page.items = [...host.page.items].reverse();
  host.model.returnToAnchor();
  host.flush();
  assert.deepEqual(host.scrolls.at(-1), anchored(1, 37), 'the same cards, wherever they moved');

  host.page.items = [...host.page.items, ...range(24, 6000)];
  host.model.returnToAnchor();
  host.flush();
  assert.deepEqual(host.scrolls.at(-1), anchored(1, 37), 'an appended page adds rows below');

  host.page.rowSize = 3;
  assert.equal(host.model.activation(), true, 'fewer columns reflow and return to the anchor');
  assert.equal(host.model.activation(), false, 'an unchanged row size does not move the reader');
  host.model.returnToAnchor();
  host.flush();
  assert.deepEqual(host.scrolls.at(-1), anchored(2, 37), 'the same offset into the same cards');

  const scrolls = host.scrolls.length;
  host.page.items = host.page.items.filter((drama) => drama.series_id !== '5040');
  host.model.returnToAnchor();
  host.flush();
  assert.equal(host.scrolls.length, scrolls, 'a row that left the collection is not chased');
});

test('an unchanged active viewport does not keep restoring its anchor', async () => {
  const host = collection();
  await host.read(2, 18);
  assert.equal(host.model.activation(), true, 'the page became active');
  assert.equal(
    host.model.activation(),
    false,
    'a later render leaves the reader where they scrolled',
  );
  host.page.active = false;
  assert.equal(host.model.activation(), false, 'leaving the page is not a return');
  assert.equal(host.model.activation(), false);
  host.page.active = true;
  assert.equal(host.model.activation(), true, 'coming back is');
  assert.equal(host.model.activation(), false);
});

test('a live reorder restores the anchored row, but appending to it does not move the viewport', async () => {
  for (const viewport of ['own', 'parent']) {
    const host = collection({ viewport });
    const sync = () => {
      if (host.model.activation()) host.model.returnToAnchor();
      host.flush();
    };
    sync();
    await host.read(10, 37);
    host.page.items = [...host.page.items, ...range(24, 6000)];
    sync();
    assert.deepEqual(host.scrolls, [], viewport);
    host.page.items = [...host.page.items].reverse();
    sync();
    assert.deepEqual(host.scrolls, [anchored(7, 37)], viewport);
    host.page.rowSize = 3;
    sync();
    assert.deepEqual(host.scrolls.at(-1), anchored(10, 37), viewport);
  }
});

test('a deferred anchor return does not run after a new intent, key or deactivation', async () => {
  for (const change of [
    (host) => void host.page.epoch++,
    (host) => void (host.page.collection = 'second'),
    (host) => {
      host.page.active = false;
      host.model.activation();
      host.page.active = true;
    },
  ]) {
    const host = collection();
    await host.read(4, 27);
    host.model.returnToAnchor();
    change(host);
    host.flush();
    assert.deepEqual(host.scrolls, []);
  }
});

test('late readings need the same page, key, item snapshot, layout and focus intent', async () => {
  const cases = [
    ['an undisturbed page', async () => {}, anchored(3, 90)],
    ['a new collection', (host) => void (host.page.collection = 'second'), anchored(0, 5)],
    ['a page that went inactive', (host) => void (host.page.active = false), anchored(0, 5)],
    [
      'a page that went inactive and came back',
      (host) => {
        host.page.active = false;
        host.model.activation();
        host.page.active = true;
        host.model.activation();
      },
      anchored(0, 5),
    ],
    ['a reflow', (host) => void (host.page.rowSize = 3), anchored(0, 5)],
    ['a different scroll axis', (host) => void (host.page.axis = 'x'), anchored(0, 5)],
    ['a new focus intent', (host) => void host.page.epoch++, anchored(0, 5)],
    [
      'a reordered snapshot',
      (host) => void (host.page.items = [...host.page.items].reverse()),
      anchored(11, 5),
    ],
    [
      'a newer reading',
      async (host) => {
        await host.read(2, 4);
      },
      anchored(2, 4),
    ],
    ['a disposed viewport', (host) => host.model.dispose(), anchored(0, 5)],
  ];
  for (const [change, disturb, expected] of cases) {
    const host = collection();
    await host.read(0, 5);
    host.model.returnToAnchor();
    host.flush();
    const late = deferred();
    host.lane.reading = () => late.promise;
    host.model.capture();
    await disturb(host);
    late.resolve({ index: 3, offset: 90 });
    await settle();
    // Back on the same page: where it then returns shows which reading it kept.
    host.page.active = true;
    host.model.returnToAnchor();
    host.flush();
    assert.deepEqual(host.scrolls.at(-1), expected, change);
  }
  const inactive = collection();
  inactive.page.active = false;
  inactive.model.capture();
  assert.equal(inactive.reads.reading, 0, 'a hidden page never starts a reading');
});

test('an own lane returns to the reading position first and then focuses a card it fully shows', async () => {
  const host = collection();
  await host.read(2, 18);
  host.card(5010);
  host.model.focus('5010');
  const [, restore] = host.events.find(([kind]) => kind === 'source');
  restore();
  await host.run();
  assert.deepEqual(
    host.scrolls,
    [anchored(2, 18)],
    'the position goes back, and nothing corrects it',
  );
  assert.deepEqual(host.focused, ['5010']);
});

test('a recovery ends once the reader reaches the card, or leaves the page, before it runs', async () => {
  const reached = collection();
  reached.card(5010);
  reached.leave(5010)();
  reached.model.focus('5010');
  await reached.run();
  assert.deepEqual(reached.focused, [], 'the reader focused the card, so nothing moves it again');
  assert.deepEqual(reached.scrolls, []);

  const left = collection();
  const restore = left.leave(5010);
  restore();
  left.flush();
  assert.deepEqual(
    left.scrolls,
    [{ index: 2, viewPosition: 0.5, animated: false }],
    'waiting for its card',
  );
  left.page.active = false;
  assert.equal(left.model.activation(), false);
  left.page.active = true;
  assert.equal(left.model.activation(), true);
  left.card(5010);
  await left.run();
  assert.deepEqual(left.focused, [], 'a card that reports after the reader left is not focused');
});

test('a recovery that arrives late is dropped when the collection, the page, the intent or the card changed', async () => {
  const cases = [
    ['an undisturbed return', async () => {}],
    ['a new collection', (host) => void (host.page.collection = 'second')],
    ['a page that went inactive', (host) => void (host.page.active = false)],
    ['a newer navigation intent', (host) => void host.page.epoch++],
    [
      'a cell reused for another card',
      (host, ref) => {
        host.model.release('5010', ref);
        host.model.bind('5011', ref);
      },
    ],
  ];
  for (const [change, disturb] of cases) {
    const host = collection();
    const measure = deferred();
    const ref = { measure: () => measure.promise, focus: () => host.focused.push('5010') };
    host.model.bind('5010', ref);
    host.leave(5010)();
    host.flush();
    await settle();
    await disturb(host, ref);
    measure.resolve(shown());
    await host.run();
    assert.deepEqual(host.focused, change === 'an undisturbed return' ? ['5010'] : [], change);
  }
  const host = collection();
  host.card(5010);
  host.leave(5010)();
  host.page.epoch++;
  await host.run();
  assert.deepEqual(host.focused, [], 'a recovery still waiting for its frame is not run');
  assert.deepEqual(host.scrolls, []);
  assert.equal(host.reads.lane, 0, 'and nothing is measured for it');
});

test('a measurement answered for an earlier way back does not focus once a newer one replaced it', async () => {
  const host = collection();
  const stale = deferred();
  host.model.bind('5010', { measure: () => stale.promise, focus: () => host.focused.push('5010') });
  host.leave(5010)();
  host.flush();
  await settle();
  host.card(5011);
  host.leave(5011)();
  await host.run();
  assert.deepEqual(host.focused, ['5011']);
  stale.resolve(shown());
  await host.run();
  assert.deepEqual(host.focused, ['5011'], 'the earlier card stays where the reader left it');
});

test('a card the lane only partly shows is centred once, as a card rather than as its row', async () => {
  const host = collection();
  await host.read(6, 20);
  let clipped = true;
  const first = deferred();
  host.model.bind('5024', {
    measure: () => (clipped ? first.promise : Promise.resolve(shown())),
    focus: () => host.focused.push('5024'),
  });
  host.leave(5024)();
  host.flush();
  // 350 down the page in a 400-point lane, so 250 of its 300 points show.
  first.resolve(frame(0, 350, 200, 300));
  await settle();
  host.flush();
  await settle();
  // 20 into the row and 350 to the card, less half of the 100 points left around a 300-point card.
  assert.deepEqual(host.scrolls, [
    anchored(6, 20),
    { index: 6, viewOffset: -320, animated: false },
  ]);
  assert.deepEqual(host.focused, [], 'it is not focused while its position has not settled');
  host.model.laidOut();
  await host.run();
  assert.equal(host.scrolls.length, 2, 'a second miss corrects nothing more');
  assert.deepEqual(host.focused, []);
  clipped = false;
  host.model.laidOut();
  await host.run();
  assert.deepEqual(host.focused, ['5024'], 'a later layout that shows the card focuses it');

  const shelf = collection({ rowSize: 1, axis: 'x' });
  await shelf.read(7, 10);
  shelf.lane.bounds = async () => frame(0, 0, 900, 300);
  shelf.model.bind('5007', {
    measure: async () => frame(850, 0, 200, 300),
    focus: () => shelf.focused.push('5007'),
  });
  shelf.leave(5007)();
  await shelf.run();
  // 10 into the card and 850 across, less half of the 700 points around a 200-point card.
  assert.deepEqual(shelf.scrolls, [
    anchored(7, 10),
    { index: 7, viewOffset: -510, animated: false },
  ]);
  assert.deepEqual(shelf.focused, []);

  const oversized = collection();
  oversized.model.bind('5026', {
    measure: async () => frame(0, 6, 200, 1000),
    focus: () => oversized.focused.push('5026'),
  });
  oversized.leave(5026)();
  await oversized.run();
  assert.deepEqual(
    oversized.focused,
    ['5026'],
    'a card taller than the lane shows as far as the lane allows',
  );
  assert.deepEqual(oversized.scrolls, [], 'and needs no correction');
});

test('a card recycled away is brought back by its row and focused once its cell reports', async () => {
  for (const viewport of ['own', 'parent']) {
    for (const recycled of [false, true]) {
      const host = collection({ viewport });
      const cell = recycled ? host.card(5014) : undefined;
      host.leave(5015)();
      host.flush();
      assert.deepEqual(host.scrolls, [{ index: 3, viewPosition: 0.5, animated: false }], viewport);
      assert.deepEqual(host.focused, [], viewport);
      if (cell) {
        host.model.release('5014', cell);
        cell.shows = '5015';
        host.model.bind('5015', cell);
      } else host.card(5015);
      await host.run();
      assert.deepEqual(host.focused, ['5015'], viewport);
      assert.equal(host.scrolls.length, 1, viewport);
    }
  }
});

test('a cell reused for another card stops answering for the card it left', async () => {
  const host = collection();
  const ref = host.card(5010);
  host.model.release('5010', ref);
  ref.shows = '5011';
  host.model.bind('5011', ref);
  host.leave(5010)();
  host.flush();
  assert.deepEqual(host.focused, [], 'the node is not the old card any more');
  assert.deepEqual(
    host.scrolls,
    [{ index: 2, viewPosition: 0.5, animated: false }],
    'so its row is brought back',
  );
  host.leave(5011)();
  await host.run();
  assert.deepEqual(host.focused, ['5011'], 'and it is the card it shows now');
  const other = host.card(5012);
  host.model.release('5011', other);
  host.leave(5011)();
  await host.run();
  assert.deepEqual(host.focused, ['5011', '5011'], 'a cell releases only the card it answered for');
});

test('a removed source falls to the card that took its place, then to the last card, then to the entry', async () => {
  const host = collection();
  const removed = host.leave(5007);
  host.page.items = host.page.items.filter((drama) => drama.series_id !== '5007');
  removed();
  host.flush();
  assert.deepEqual(host.scrolls, [{ index: 1, viewPosition: 0.5, animated: false }]);
  host.card(5008);
  await host.run();
  assert.deepEqual(host.focused, ['5008'], 'the card now in the removed card place');

  const last = collection();
  const removedLast = last.leave(5047);
  last.page.items = last.page.items.slice(0, -1);
  removedLast();
  last.flush();
  last.card(5046);
  await last.run();
  assert.deepEqual(last.focused, ['5046'], 'the last card when the last card left');

  const empty = collection();
  const emptied = empty.leave(5000);
  empty.page.items = [];
  emptied();
  empty.flush();
  await empty.run();
  assert.deepEqual(
    empty.events.filter(([kind]) => kind === 'empty'),
    [['empty']],
  );
  assert.deepEqual(empty.scrolls, []);
  assert.deepEqual(empty.focused, []);
  assert.equal(empty.frames.size, 0, 'nothing is left to wait for');
});

test('a source removed mid-measurement finds the current neighbor or empty entry', async () => {
  for (const empty of [false, true]) {
    const host = collection();
    host.model.activation();
    const measure = deferred();
    host.model.bind('5010', {
      measure: () => measure.promise,
      focus: () => host.focused.push('5010'),
    });
    host.card(5011);
    host.leave(5010)();
    host.flush();
    await settle();
    host.page.items = empty ? [] : host.page.items.filter(({ series_id }) => series_id !== '5010');
    host.model.activation();
    measure.resolve(shown());
    await host.run();
    assert.deepEqual(host.focused, empty ? [] : ['5011']);
    assert.deepEqual(
      host.events.filter(([kind]) => kind === 'empty'),
      empty ? [['empty']] : [],
    );
  }
});

test('a source from a page the reader already left does nothing', async () => {
  for (const change of [
    (host) => void (host.page.collection = 'second'),
    (host) => void (host.page.active = false),
    (host) => host.model.dispose(),
  ]) {
    const host = collection();
    const restore = host.leave(5000);
    change(host);
    host.page.items = [];
    restore();
    await host.run();
    assert.deepEqual(
      host.events.filter(([kind]) => kind === 'empty'),
      [],
      'not even the entry is focused',
    );
    assert.deepEqual(host.scrolls, []);
    assert.deepEqual(host.focused, []);
    assert.equal(host.frames.size, 0);
  }
});

test('a grid inside a page scroll restores the position and focuses without measuring itself', async () => {
  const host = collection({ viewport: 'parent' });
  await host.read(4, 12);
  // Clipped by the lane's own numbers: the page around the grid decides what is visible.
  host.card(5018, frame(0, 350, 200, 300));
  const restore = host.leave(5018);
  restore();
  await host.run();
  assert.deepEqual(host.scrolls, [anchored(4, 12)]);
  assert.deepEqual(host.focused, ['5018']);
  assert.equal(host.reads.lane, 0, 'a grid as long as its content is no viewport to measure');
});

test('card focus and press hand the page one way back and ask the cursor for the cards that remain', () => {
  const host = collection({ cursor: true, focusLead: 8 });
  const focused = host.focus('5017');
  assert.equal(focused.restore, host.events.at(-1)[1], 'focus reports the way back to the page');
  assert.deepEqual(host.asked, [{ remaining: 30, distance: 8 }], '30 cards after row 4, slot 1');
  host.page.items = host.page.items.slice(0, 20);
  host.focus('5005');
  assert.deepEqual(host.asked.at(-1), { remaining: 14, distance: 8 });
  const pressed = host.leave(5017);
  const [source, open] = host.events.slice(-2);
  assert.equal(open[2], source[1], 'the page and the press share the one way back');
  assert.equal(pressed, source[1]);

  const bare = collection();
  bare.focus('5017');
  assert.deepEqual(bare.asked, [], 'a grid the page scrolls pages by scrolling, not by focus');
  bare.page.active = false;
  assert.equal(bare.focus('5017'), undefined, 'a covered card does not replace the page source');
  bare.model.open(item(5017));
  assert.deepEqual(
    bare.events.map(([kind]) => kind),
    ['source'],
  );
});

test('the shared collection and both product views branch on the scroll owner, never on a product target', async () => {
  const shared = [
    'pages/collection/model.ts',
    'pages/collection/state.tsx',
    'pages/collection/lane-target.ts',
  ];
  const desktop = [
    'desktop/PosterCollection.tsx',
    'desktop/PosterPage.tsx',
    'desktop/PageScroll.tsx',
  ];
  const tv = ['tv/PosterCollection.tsx', 'tv/PosterPage.tsx', 'tv/PageFrame.tsx'];
  const source = Object.fromEntries(
    await Promise.all(
      [...shared, ...desktop, ...tv].map(async (path) => [
        path,
        await readFile(new URL(`../../packages/app/src/${path}`, import.meta.url), 'utf8'),
      ]),
    ),
  );
  for (const [path, text] of Object.entries(source)) {
    assert.doesNotMatch(
      text,
      /\bProductTarget\b|\bprops\.target\b|\btarget=/,
      `${path} names no target`,
    );
    assert.doesNotMatch(
      text,
      /['"]\.\.\/(?:PosterCollection|pages\/PosterPage|shell\/PageScroll)['"]/,
      `${path} left the mixed modules`,
    );
  }
  for (const path of shared) {
    assert.doesNotMatch(
      source[path],
      /['"]\.\.?\/(?:[^'"]*\/)?(?:desktop|tv)(?:\/[^'"]*)?['"]/,
      `${path} reaches no product view`,
    );
    assert.doesNotMatch(source[path], /['"]\.\.?\/shell\//, `${path} owns no product layout`);
  }
  for (const path of ['desktop/PosterCollection.tsx', 'tv/PosterCollection.tsx']) {
    assert.match(
      source[path],
      /<CollectionViewport collection=/,
      `${path} keys its viewport by collection`,
    );
    assert.match(source[path], /createCollectionState\(/, `${path} uses the one shared model`);
  }
  assert.match(
    source['desktop/PosterCollection.tsx'],
    /viewport="parent"/,
    'the page scrolls the Desktop grid',
  );
  assert.match(
    source['tv/PosterCollection.tsx'],
    /viewport=\{page\(\) \? 'parent' : 'own'\}/,
    'the TV lane lets the page scroll its page grid and scrolls the bounded lane itself',
  );
  assert.match(
    source['tv/PosterCollection.tsx'],
    /onScroll=\{page\(\) \? undefined : state\.capture\}/,
    'only the TV lane that scrolls itself captures its own events',
  );
  assert.match(
    source['tv/PosterCollection.tsx'],
    /measureTarget:\s*\(card, list\)\s*=>\s*measureLaneTarget/,
  );
  assert.match(
    source['tv/PosterCollection.tsx'],
    /<CollectionRow[\s\S]+onCardFocus=\{onCardFocus\}/,
  );
  assert.match(
    source['tv/PosterCollection.tsx'],
    /pagination\?\.onCardFocus\(remaining, shelf\(\) \? 3 : rowSize\(\) \* 2, restore\)/,
  );
  assert.doesNotMatch(
    source['pages/collection/model.ts'],
    /\bBrowsePagination\b|\bcollectionTargetVisible\b|\boptions\.viewport\b/,
  );
  assert.doesNotMatch(source['desktop/PosterCollection.tsx'], /\bmeasureTarget\b|\bonCardFocus\b/);
  assert.match(source['desktop/PosterPage.tsx'], /<PosterCollection/, 'one Desktop grid');
  assert.match(
    source['desktop/PosterPage.tsx'],
    /resetKey=\{props\.collection\}/,
    'the page scroll returns to its top when the collection changes',
  );
  assert.match(source['tv/PosterPage.tsx'], /<PosterCollection/, 'one TV lane');
});
