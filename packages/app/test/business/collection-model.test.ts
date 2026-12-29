import type { ListRef, ViewRef } from 'nsh';
import { expect, test } from 'nsh/test';
import type { Drama } from '../../../core-client/src/index';
import { measureLaneTarget } from '../../src/tv/lane-target';
import { createListReader, groupListRows } from '../../../ui/src/index';
import { deferred, settle } from './support';

const item = (id: string | number): Drama => ({
  series_id: String(id),
  title: `作品${id}`,
  cover: '',
  intro: '',
});
const range = (count: number, first = 5000) =>
  Array.from({ length: count }, (_, index) => item(first + index));
const collectionRows = (items: readonly Drama[], size: number) =>
  groupListRows(items, size, (drama) => drama.series_id);
const anchored = (index: number, offset: number) => ({
  index,
  viewOffset: -offset,
  animated: false,
});
type Frame = {
  pagePosition: { x: number; y: number };
  bounds: { size: { width: number; height: number } };
};
/** A measured frame: where its top left is in the page, and how big it is. */
const frame = (x: number, y: number, width: number, height: number): Frame => ({
  pagePosition: { x, y },
  bounds: { size: { width, height } },
});
/** A card fully inside a lane that starts at the page's top left. */
const shown = () => frame(0, 50, 200, 300);

type CollectionOptions = {
  identity?: (drama: Drama) => string;
  rowSize?: number;
  axis?: 'x' | 'y';
  viewport?: 'own' | 'parent';
  cursor?: boolean;
  focusLead?: number;
};

/** One collection viewport on a fake host: frames run when the test says, and every reading and
 * measurement answers when the test says. */
function collection(options: CollectionOptions = {}) {
  const page = {
    items: range(48),
    collection: 'first',
    active: true,
    rowSize: options.rowSize ?? 4,
    axis: options.axis ?? ('y' as 'x' | 'y'),
    epoch: 0,
  };
  const frames = new Map<number, () => void>();
  const scrolls: unknown[] = [];
  const focused: string[] = [];
  const events: unknown[][] = [];
  const asked: { remaining: number; distance: number }[] = [];
  const reads = { lane: 0, reading: 0 };
  let serial = 0;
  const lane = {
    reading: async (): Promise<{ index: number; offset: number }> => ({ index: 0, offset: 0 }),
    bounds: async (): Promise<Frame> => frame(0, 0, 900, 400),
    scrollToIndex(next: unknown) {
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
  const identity = options.identity ?? ((drama: Drama) => drama.series_id);
  const reader = createListReader<Drama>({
    items: () => page.items,
    identity,
    collection: () => page.collection,
    active: () => page.active,
    rowSize: () => page.rowSize,
    layout: () => page.axis,
    measureTarget: options.viewport === 'parent'
      ? undefined
      : (card, list) => measureLaneTarget(card, list, page.axis),
    focusGuard: () => {
      const owned = page.epoch;
      return () => owned === page.epoch;
    },
    onEmptyFocus: () => events.push(['empty']),
    frame: (work) => {
      frames.set(++serial, work);
      return serial;
    },
    cancel: (handle) => {
      frames.delete(handle);
    },
  });
  const model = {
    ...reader,
    focus: (id: string) => {
      const source = reader.focus(id);
      if (source) events.push(['source', source.restore]);
      return source;
    },
    open: (drama: Drama) => {
      const source = reader.remember(identity(drama));
      if (!source) return;
      events.push(['source', source.restore]);
      events.push(['open', drama.series_id, source.restore]);
    },
  };
  model.attachList(lane as unknown as ListRef);
  /** The scroll owner reports where the reader is once a gesture settles. */
  const read = async (index: number, offset: number) => {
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
  const card = (id: string | number, measure?: Frame | Promise<Frame>) => {
    const ref = {
      shows: String(id),
      measure: () => Promise.resolve(measure ?? shown()),
      focus: () => focused.push(ref.shows),
    };
    model.bind(ref.shows, ref as unknown as ViewRef);
    return ref;
  };
  /** The reader opens a card: the page is handed the one way back to it. */
  const leave = (id: string | number) => {
    model.open(item(id));
    const [source, open] = events.slice(-2);
    expect(open).toEqual(['open', String(id), source[1]]);
    return source[1] as () => void;
  };
  const focus = (id: string) => {
    const source = model.focus(id);
    if (source && options.cursor) {
      asked.push({ remaining: source.remaining, distance: options.focusLead ?? 8 });
    }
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

type Host = ReturnType<typeof collection>;

export function registerCollectionModelTests() {
  test('list source restoration qualifies overlapping native IDs by provider', async () => {
    const host = collection({
      identity: (drama) => `${drama.provider_id ?? 'hongguo'}:${drama.series_id}`,
    });
    host.page.items = [
      { ...item('7'), provider_id: 'hongguo' },
      { ...item('7'), provider_id: 'hema' },
    ];
    host.card('hongguo:7');
    host.card('hema:7');
    const source = host.focus('hema:7');
    expect(source?.remaining).toBe(0);
    source?.restore();
    await host.run();
    expect(host.focused).toEqual(['hema:7']);
    expect(host.model.rows()[0].id).toBe('hongguo:7');
  });

  test('rows are named by the item that leads them, so a recycled row keeps its identity', () => {
    const items = range(10);
    const rows = collectionRows(items, 4);
    expect(rows.map((row) => row.id)).toEqual(['5000', '5004', '5008']);
    expect(rows.map((row) => row.items.length)).toEqual([4, 4, 2]);
    expect(collectionRows(items, 1).length).toBe(10);
    expect(collectionRows([], 4)).toEqual([]);
  });

  test('a reading follows its row by identity through a reorder, an appended page and a reflow', async () => {
    const host = collection();
    await host.read(10, 37);
    host.model.returnToAnchor();
    host.flush();
    expect(host.scrolls.at(-1)).toEqual(anchored(10, 37));

    host.page.items = [...host.page.items].reverse();
    host.model.returnToAnchor();
    host.flush();
    expect(host.scrolls.at(-1)).toEqual(anchored(1, 37));

    host.page.items = [...host.page.items, ...range(24, 6000)];
    host.model.returnToAnchor();
    host.flush();
    expect(host.scrolls.at(-1)).toEqual(anchored(1, 37));

    host.page.rowSize = 3;
    expect(host.model.activation()).toBe(true);
    expect(host.model.activation()).toBe(false);
    host.model.returnToAnchor();
    host.flush();
    expect(host.scrolls.at(-1)).toEqual(anchored(2, 37));

    const scrolls = host.scrolls.length;
    host.page.items = host.page.items.filter((drama) => drama.series_id !== '5040');
    host.model.returnToAnchor();
    host.flush();
    expect(host.scrolls.length).toBe(scrolls);
  });

  test('an unchanged active viewport does not keep restoring its anchor', async () => {
    const host = collection();
    await host.read(2, 18);
    expect(host.model.activation()).toBe(true);
    expect(host.model.activation()).toBe(false);
    host.page.active = false;
    expect(host.model.activation()).toBe(false);
    expect(host.model.activation()).toBe(false);
    host.page.active = true;
    expect(host.model.activation()).toBe(true);
    expect(host.model.activation()).toBe(false);
  });

  test('a live reorder restores the anchored row, but appending to it does not move the viewport', async () => {
    for (const viewport of ['own', 'parent'] as const) {
      const host = collection({ viewport });
      const sync = () => {
        if (host.model.activation()) host.model.returnToAnchor();
        host.flush();
      };
      sync();
      await host.read(10, 37);
      host.page.items = [...host.page.items, ...range(24, 6000)];
      sync();
      expect(host.scrolls).toEqual([]);
      host.page.items = [...host.page.items].reverse();
      sync();
      expect(host.scrolls).toEqual([anchored(7, 37)]);
      host.page.rowSize = 3;
      sync();
      expect(host.scrolls.at(-1)).toEqual(anchored(10, 37));
    }
  });

  test('a deferred anchor return does not run after a new intent, key or deactivation', async () => {
    const changes: ((host: Host) => void)[] = [
      (host) => void host.page.epoch++,
      (host) => void (host.page.collection = 'second'),
      (host) => {
        host.page.active = false;
        host.model.activation();
        host.page.active = true;
      },
    ];
    for (const change of changes) {
      const host = collection();
      await host.read(4, 27);
      host.model.returnToAnchor();
      change(host);
      host.flush();
      expect(host.scrolls).toEqual([]);
    }
  });

  test('late readings need the same page, key, item snapshot, layout and focus intent', async () => {
    const cases: [string, (host: Host) => unknown, unknown][] = [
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
    for (const [_change, disturb, expected] of cases) {
      const host = collection();
      await host.read(0, 5);
      host.model.returnToAnchor();
      host.flush();
      const late = deferred<{ index: number; offset: number }>();
      host.lane.reading = () => late.promise;
      host.model.capture();
      await disturb(host);
      late.resolve({ index: 3, offset: 90 });
      await settle();
      // Back on the same page: where it then returns shows which reading it kept.
      host.page.active = true;
      host.model.returnToAnchor();
      host.flush();
      expect(host.scrolls.at(-1)).toEqual(expected);
    }
    const inactive = collection();
    inactive.page.active = false;
    inactive.model.capture();
    expect(inactive.reads.reading).toBe(0);
  });

  test('an own lane returns to the reading position first and then focuses a card it fully shows', async () => {
    const host = collection();
    await host.read(2, 18);
    host.card(5010);
    host.model.focus('5010');
    const [, restore] = host.events.find(([kind]) => kind === 'source')!;
    (restore as () => void)();
    await host.run();
    expect(host.scrolls).toEqual([anchored(2, 18)]);
    expect(host.focused).toEqual(['5010']);
  });

  test('a recovery ends once the reader reaches the card, or leaves the page, before it runs', async () => {
    const reached = collection();
    reached.card(5010);
    reached.leave(5010)();
    reached.model.focus('5010');
    await reached.run();
    expect(reached.focused).toEqual([]);
    expect(reached.scrolls).toEqual([]);

    const left = collection();
    const restore = left.leave(5010);
    restore();
    left.flush();
    expect(left.scrolls).toEqual([{ index: 2, viewPosition: 0.5, animated: false }]);
    left.page.active = false;
    expect(left.model.activation()).toBe(false);
    left.page.active = true;
    expect(left.model.activation()).toBe(true);
    left.card(5010);
    await left.run();
    expect(left.focused).toEqual([]);
  });

  test('a recovery that arrives late is dropped when the collection, the page, the intent or the card changed', async () => {
    const cases: [
      string,
      (host: Host, ref: { measure: () => Promise<Frame>; focus: () => unknown }) => unknown,
    ][] = [
      ['an undisturbed return', async () => {}],
      ['a new collection', (host) => void (host.page.collection = 'second')],
      ['a page that went inactive', (host) => void (host.page.active = false)],
      ['a newer navigation intent', (host) => void host.page.epoch++],
      [
        'a cell reused for another card',
        (host, ref) => {
          host.model.release('5010', ref as unknown as ViewRef);
          host.model.bind('5011', ref as unknown as ViewRef);
        },
      ],
    ];
    for (const [change, disturb] of cases) {
      const host = collection();
      const measure = deferred<Frame>();
      const ref = { measure: () => measure.promise, focus: () => host.focused.push('5010') };
      host.model.bind('5010', ref as unknown as ViewRef);
      host.leave(5010)();
      host.flush();
      await settle();
      await disturb(host, ref);
      measure.resolve(shown());
      await host.run();
      expect(host.focused).toEqual(change === 'an undisturbed return' ? ['5010'] : []);
    }
    const host = collection();
    host.card(5010);
    host.leave(5010)();
    host.page.epoch++;
    await host.run();
    expect(host.focused).toEqual([]);
    expect(host.scrolls).toEqual([]);
    expect(host.reads.lane).toBe(0);
  });

  test('a measurement answered for an earlier way back does not focus once a newer one replaced it', async () => {
    const host = collection();
    const stale = deferred<Frame>();
    host.model.bind('5010', {
      measure: () => stale.promise,
      focus: () => host.focused.push('5010'),
    } as unknown as ViewRef);
    host.leave(5010)();
    host.flush();
    await settle();
    host.card(5011);
    host.leave(5011)();
    await host.run();
    expect(host.focused).toEqual(['5011']);
    stale.resolve(shown());
    await host.run();
    expect(host.focused).toEqual(['5011']);
  });

  test('a card the lane only partly shows is centred once, as a card rather than as its row', async () => {
    const host = collection();
    await host.read(6, 20);
    let clipped = true;
    const first = deferred<Frame>();
    host.model.bind('5024', {
      measure: () => (clipped ? first.promise : Promise.resolve(shown())),
      focus: () => host.focused.push('5024'),
    } as unknown as ViewRef);
    host.leave(5024)();
    host.flush();
    // 350 down the page in a 400-point lane, so 250 of its 300 points show.
    first.resolve(frame(0, 350, 200, 300));
    await settle();
    host.flush();
    await settle();
    // 20 into the row and 350 to the card, less half of the 100 points left around a 300-point card.
    expect(host.scrolls).toEqual([
      anchored(6, 20),
      { index: 6, viewOffset: -320, animated: false },
    ]);
    expect(host.focused).toEqual([]);
    host.model.laidOut();
    await host.run();
    expect(host.scrolls.length).toBe(2);
    expect(host.focused).toEqual([]);
    clipped = false;
    host.model.laidOut();
    await host.run();
    expect(host.focused).toEqual(['5024']);

    const shelf = collection({ rowSize: 1, axis: 'x' });
    await shelf.read(7, 10);
    shelf.lane.bounds = async () => frame(0, 0, 900, 300);
    shelf.model.bind('5007', {
      measure: async () => frame(850, 0, 200, 300),
      focus: () => shelf.focused.push('5007'),
    } as unknown as ViewRef);
    shelf.leave(5007)();
    await shelf.run();
    // 10 into the card and 850 across, less half of the 700 points around a 200-point card.
    expect(shelf.scrolls).toEqual([
      anchored(7, 10),
      { index: 7, viewOffset: -510, animated: false },
    ]);
    expect(shelf.focused).toEqual([]);

    const oversized = collection();
    oversized.model.bind('5026', {
      measure: async () => frame(0, 6, 200, 1000),
      focus: () => oversized.focused.push('5026'),
    } as unknown as ViewRef);
    oversized.leave(5026)();
    await oversized.run();
    expect(oversized.focused).toEqual(['5026']);
    expect(oversized.scrolls).toEqual([]);
  });

  test('a card recycled away is brought back by its row and focused once its cell reports', async () => {
    for (const viewport of ['own', 'parent'] as const) {
      for (const recycled of [false, true]) {
        const host = collection({ viewport });
        const cell = recycled ? host.card(5014) : undefined;
        host.leave(5015)();
        host.flush();
        expect(host.scrolls).toEqual([{ index: 3, viewPosition: 0.5, animated: false }]);
        expect(host.focused).toEqual([]);
        if (cell) {
          host.model.release('5014', cell as unknown as ViewRef);
          cell.shows = '5015';
          host.model.bind('5015', cell as unknown as ViewRef);
        } else host.card(5015);
        await host.run();
        expect(host.focused).toEqual(['5015']);
        expect(host.scrolls.length).toBe(1);
      }
    }
  });

  test('a cell reused for another card stops answering for the card it left', async () => {
    const host = collection();
    const ref = host.card(5010);
    host.model.release('5010', ref as unknown as ViewRef);
    ref.shows = '5011';
    host.model.bind('5011', ref as unknown as ViewRef);
    host.leave(5010)();
    host.flush();
    expect(host.focused).toEqual([]);
    expect(host.scrolls).toEqual([{ index: 2, viewPosition: 0.5, animated: false }]);
    host.leave(5011)();
    await host.run();
    expect(host.focused).toEqual(['5011']);
    const other = host.card(5012);
    host.model.release('5011', other as unknown as ViewRef);
    host.leave(5011)();
    await host.run();
    expect(host.focused).toEqual(['5011', '5011']);
  });

  test('a removed source falls to the card that took its place, then to the last card, then to the entry', async () => {
    const host = collection();
    const removed = host.leave(5007);
    host.page.items = host.page.items.filter((drama) => drama.series_id !== '5007');
    removed();
    host.flush();
    expect(host.scrolls).toEqual([{ index: 1, viewPosition: 0.5, animated: false }]);
    host.card(5008);
    await host.run();
    expect(host.focused).toEqual(['5008']);

    const last = collection();
    const removedLast = last.leave(5047);
    last.page.items = last.page.items.slice(0, -1);
    removedLast();
    last.flush();
    last.card(5046);
    await last.run();
    expect(last.focused).toEqual(['5046']);

    const empty = collection();
    const emptied = empty.leave(5000);
    empty.page.items = [];
    emptied();
    empty.flush();
    await empty.run();
    expect(empty.events.filter(([kind]) => kind === 'empty')).toEqual([['empty']]);
    expect(empty.scrolls).toEqual([]);
    expect(empty.focused).toEqual([]);
    expect(empty.frames.size).toBe(0);
  });

  test('a source removed mid-measurement finds the current neighbor or empty entry', async () => {
    for (const empty of [false, true]) {
      const host = collection();
      host.model.activation();
      const measure = deferred<Frame>();
      host.model.bind('5010', {
        measure: () => measure.promise,
        focus: () => host.focused.push('5010'),
      } as unknown as ViewRef);
      host.card(5011);
      host.leave(5010)();
      host.flush();
      await settle();
      host.page.items = empty
        ? []
        : host.page.items.filter(({ series_id }) => series_id !== '5010');
      host.model.activation();
      measure.resolve(shown());
      await host.run();
      expect(host.focused).toEqual(empty ? [] : ['5011']);
      expect(host.events.filter(([kind]) => kind === 'empty')).toEqual(
        empty ? [['empty']] : [],
      );
    }
  });

  test('a source from a page the reader already left does nothing', async () => {
    const changes: ((host: Host) => void)[] = [
      (host) => void (host.page.collection = 'second'),
      (host) => void (host.page.active = false),
      (host) => host.model.dispose(),
    ];
    for (const change of changes) {
      const host = collection();
      const restore = host.leave(5000);
      change(host);
      host.page.items = [];
      restore();
      await host.run();
      expect(host.events.filter(([kind]) => kind === 'empty')).toEqual([]);
      expect(host.scrolls).toEqual([]);
      expect(host.focused).toEqual([]);
      expect(host.frames.size).toBe(0);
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
    expect(host.scrolls).toEqual([anchored(4, 12)]);
    expect(host.focused).toEqual(['5018']);
    expect(host.reads.lane).toBe(0);
  });

  test('card focus and press hand the page one way back and ask the cursor for the cards that remain', () => {
    const host = collection({ cursor: true, focusLead: 8 });
    const focused = host.focus('5017')!;
    expect(focused.restore).toBe(host.events.at(-1)![1]);
    expect(host.asked).toEqual([{ remaining: 30, distance: 8 }]);
    host.page.items = host.page.items.slice(0, 20);
    host.focus('5005');
    expect(host.asked.at(-1)).toEqual({ remaining: 14, distance: 8 });
    const pressed = host.leave(5017);
    const [source, open] = host.events.slice(-2);
    expect(open[2]).toBe(source[1]);
    expect(pressed).toBe(source[1]);

    const bare = collection();
    bare.focus('5017');
    expect(bare.asked).toEqual([]);
    bare.page.active = false;
    expect(bare.focus('5017')).toBeUndefined();
    bare.model.open(item(5017));
    expect(bare.events.map(([kind]) => kind)).toEqual(['source']);
  });
}
