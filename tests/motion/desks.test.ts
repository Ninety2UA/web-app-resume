// The desks in Home's My System card (ruling 185) in motion, on their real markup in a JSDOM page (harness.ts) with a
// clock the test turns by hand. JSDOM has no layout, so the box and the drawing get theirs here: 600 px for the whole
// drawing, one pixel to a unit. Where things are on the real page is checked in home.built.test.ts and desks.built.test.ts.
// @vitest-environment node
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import Work from '../../src/components/home/Work.astro';
import { VIEW } from '../../src/components/home/desks';
import type { Clock, Tick } from '../../src/motion/clock';
import { LOOP, T, mountDesks } from '../../src/motion/scenes/desks';
import { stage, style, wait } from './harness';

let markup = '';
beforeAll(async () => {
  markup = await (await AstroContainer.create()).renderToString(Work);
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
});
afterEach(() => {
  vi.useRealTimers();
});

const STEP = 0.025;

/** `top`: where the box is in a window 768 px tall. */
async function page({ reduce = false, top = 2000 } = {}) {
  const s = await stage(markup);
  let reduced = reduce;
  const told: (() => void)[] = [];
  const match = s.win.matchMedia.bind(s.win);
  s.win.matchMedia = (query: string) =>
    query.includes('reduce')
      ? { media: query, get matches() { return reduced; }, addEventListener: (_: string, cb: () => void) => told.push(cb), removeEventListener() {} }
      : match(query);
  const ticks = new Set<Tick>();
  const clock: Clock = { add: (tick) => void ticks.add(tick), remove: (tick) => void ticks.delete(tick), get running() { return ticks.size > 0; } };
  const card = s.doc.querySelector<HTMLElement>('[data-desks]')!;
  const box = card.querySelector<HTMLElement>('.desks')!;
  const svg = box.querySelector('svg')!;
  let y = top;
  for (const el of [box, svg]) {
    Object.defineProperty(el, 'clientWidth', { value: VIEW.width });
    el.getBoundingClientRect = () => ({ left: 0, right: VIEW.width, width: VIEW.width, top: y, bottom: y + VIEW.height, height: VIEW.height }) as DOMRect;
  }
  let under: Element | null = card;
  s.doc.elementFromPoint = () => under;
  const listening = new Map<string, number>();
  for (const [change, by] of [['addEventListener', 1], ['removeEventListener', -1]] as const) {
    const real = s.win[change].bind(s.win) as (...args: unknown[]) => void;
    (s.win as unknown as Record<string, unknown>)[change] = (type: string, ...rest: unknown[]) => {
      listening.set(type, (listening.get(type) ?? 0) + by);
      real(type, ...rest);
    };
  }
  const before = box.innerHTML;
  const still = before.replace(/<ellipse class="desks__ripple"[^>]*><\/ellipse>/g, '');
  mountDesks(card, { win: s.win, clock });
  await wait(0.1);
  const pointer = (target: EventTarget, type: string, pointerType: string, at: [number, number] = [300, 130]) => {
    const event = new s.win.MouseEvent(type, { bubbles: type !== 'pointerleave', clientX: at[0], clientY: y + at[1] - VIEW.top, button: 0 });
    Object.defineProperty(event, 'pointerType', { value: pointerType });
    target.dispatchEvent(event);
  };
  return {
    ...s,
    box,
    card,
    before,
    still,
    clock,
    pointer,
    markup: () => box.innerHTML.replaceAll(' style=""', ''),
    /** The markup a frame draws, without the styles. The rings, and the jobs' heads and tails, are only there to move. */
    drawn() {
      const copy = box.cloneNode(true) as HTMLElement;
      copy.querySelector('.desks__moves')!.replaceChildren();
      for (const el of copy.querySelectorAll('[style]')) el.removeAttribute('style');
      for (const ring of copy.querySelectorAll('.desks__ripple')) ring.remove();
      return copy.innerHTML;
    },
    /** What a frame shows: its markup without the parts at opacity 0. */
    seen() {
      const copy = box.cloneNode(true) as HTMLElement;
      for (const el of copy.querySelectorAll('[style]')) if (style(el, 'opacity') === '0') el.remove();
      return copy.innerHTML.replaceAll(' style=""', '');
    },
    turn(seconds: number, step = STEP) {
      for (let i = 0; i < Math.round(seconds / step); i++) for (const tick of [...ticks]) tick(step);
    },
    /** How many listeners of each kind the window has that were added since the page was made. */
    heard: () => Object.fromEntries([...listening].filter(([, n]) => n)),
    /** The drawing's parts that a frame has made see-through, with how much. */
    faded: () =>
      [...box.querySelectorAll('[style]')]
        .filter((el) => !el.closest('.desks__moves') && !['', '1'].includes(style(el, 'opacity')))
        .map((el) => `${el.getAttribute('class')} ${style(el, 'opacity')}`),
    place(top: number) {
      y = top;
    },
    covered(by: Element | null) {
      under = by;
    },
    decks: () => [...box.querySelectorAll('.desks__deck')].map((el) => ({ shown: Number(style(el, 'opacity')), y: Number(/ (-?[\d.]+)\)/.exec(el.getAttribute('transform') ?? '')?.[1] ?? 0) })),
    cells: () => [...box.querySelectorAll('.desks__desk')].map((desk) => [...desk.querySelectorAll('.desks__cell')].map((cell) => Number(style(cell, 'opacity')))),
    lean: () => [...box.querySelectorAll('.desks__dots circle')].filter((dot) => dot.hasAttribute('transform')).length,
    async reduce(on: boolean) {
      reduced = on;
      told.forEach((cb) => cb());
      await wait(0.1);
    },
  };
}

/** A page whose loop has come to the finished drawing and its wave has gone, 1.9 s before its desks go down. */
async function finished() {
  const p = await page();
  p.show(p.box, 1);
  p.turn(T.tail0 - 1.9);
  return p;
}

describe("Home's desks in motion", () => {
  it('below the screen the slab is emptied before it is seen, and the loop begins there', async () => {
    const p = await page();
    expect(p.decks()).toEqual([0, 0, 0].map(() => ({ shown: 0, y: 22 })));
    p.show(p.box, 0.39);
    expect(p.clock.running).toBe(false);
    p.show(p.box, 0.4);
    expect(p.clock.running).toBe(true);
  });

  it('a drawing already on screen is not taken away: its loop begins with the finished picture', async () => {
    const p = await page({ top: 100 });
    expect(p.drawn()).toBe(p.still);
    expect(p.decks()).toEqual([0, 0, 0].map(() => ({ shown: 1, y: 0 })));
    p.show(p.box, 1);
    p.turn(LOOP - T.tail0 + 0.05);
    expect(p.decks().map((deck) => deck.shown)).toEqual([0, 0, 0]);
  });

  it('it starts where the visitor stops with less of it on screen, stands still off screen and in a hidden tab, and goes on', async () => {
    const p = await page();
    p.show(p.box, 0.2);
    await wait(0.5);
    expect(p.clock.running).toBe(true);
    p.turn(2);
    const at = p.markup();
    p.show(p.box, 0.1);
    expect(p.clock.running).toBe(false);
    p.show(p.box, 0.2);
    p.tab(false);
    expect(p.clock.running).toBe(false);
    p.tab(true);
    expect(p.clock.running).toBe(true);
    expect(p.markup()).toBe(at);
  });

  it('the emerald cell comes last, the finished frame is the markup, and it holds for 2.4 s', async () => {
    const p = await page();
    p.show(p.box, 1);
    p.turn(T.last - 0.05);
    expect(p.cells()).toEqual([[1, 1], [1, 1, 0], [1, 1]]);
    p.turn(T.out1 - T.last + 0.1);
    expect(p.cells()).toEqual([[1, 1], [1, 1, 1], [1, 1]]);
    expect(T.tail0 - T.out1).toBeCloseTo(2.4);
    p.turn(0.4);
    expect(p.drawn()).toBe(p.still);
    // the rims of the side desks and the rings are out, and nothing else is
    expect(p.faded().sort()).toEqual(['desks__rim 0', 'desks__rim 0', 'desks__ripple 0', 'desks__ripple 0']);
    const held = p.seen();
    p.turn(T.tail0 - T.out1 - 0.6);
    expect(p.seen()).toBe(held);
  });

  it('a round is 8.4 s, ends on the empty slab, and the next one is the same', async () => {
    expect(LOOP).toBe(8.4);
    const p = await page();
    p.show(p.box, 1);
    p.turn(2);
    const first = p.seen();
    p.turn(LOOP - 2 - STEP);
    expect(p.decks().map((deck) => deck.shown)).toEqual([0, 0, 0]);
    expect(p.cells().flat()).toEqual([0, 0, 0, 0, 0, 0, 0]);
    p.turn(2 + STEP);
    expect(p.seen()).toBe(first);
  });

  it('with reduced motion nothing is drawn; switched on mid-round, the still is back, and off again begins with it', async () => {
    const still = await page({ reduce: true });
    expect(still.markup()).toBe(still.before);
    still.pointer(still.card, 'pointermove', 'mouse');
    still.pointer(still.card, 'pointerdown', 'mouse');
    expect(still.markup()).toBe(still.before);
    expect(still.clock.running).toBe(false);

    const p = await page();
    p.show(p.box, 1);
    p.turn(1.6);
    p.place(100);
    p.pointer(p.card, 'pointermove', 'mouse');
    p.turn(0.4);
    await p.reduce(true);
    expect(p.markup()).toBe(p.before);
    expect(p.clock.running).toBe(false);
    await p.reduce(false);
    expect(p.drawn()).toBe(p.still);
    p.turn(0.6);
    expect(p.lean()).toBe(0);
  });

  it('paper gets the still, before the card has been on screen and mid-round, and the loop goes on after it', async () => {
    const p = await page();
    const print = (type: string) => p.win.dispatchEvent(new p.win.Event(type));
    const empty = p.seen();
    print('beforeprint');
    expect(p.markup()).toBe(p.before);
    print('afterprint');
    expect(p.seen()).toBe(empty);
    p.show(p.box, 1);
    p.turn(1.6);
    p.place(100);
    print('beforeprint');
    p.turn(0.2);
    expect(p.markup()).toBe(p.before);
    print('afterprint');
    expect(p.drawn()).toBe(p.still);
    p.turn(LOOP - T.tail0 + 0.05);
    expect(p.decks().map((deck) => deck.shown)).toEqual([0, 0, 0]);

    const still = await page({ reduce: true });
    for (const type of ['beforeprint', 'afterprint']) still.win.dispatchEvent(new still.win.Event(type));
    expect(still.markup()).toBe(still.before);
  });

  it('slow frames do not throw the desk off', async () => {
    const p = await finished();
    p.pointer(p.card, 'pointermove', 'mouse');
    const way: number[] = [];
    for (let i = 0; i < 24; i++) {
      p.turn(0.05, 0.05);
      way.push(p.decks()[1].y);
    }
    expect(way).toEqual([...way].sort((a, b) => b - a));
    expect(way.at(-1)).toBeCloseTo(-5.46, 1);
  });

  it('under the mouse a desk rises and the dots near it lean; both go back when it leaves, and the loop goes on', async () => {
    const p = await finished();
    p.pointer(p.card, 'pointermove', 'mouse');
    p.turn(0.8);
    expect(p.decks().map((deck) => deck.y)).toEqual([0, expect.closeTo(-5.46, 1), 0]);
    expect(p.lean()).toBeGreaterThan(10);
    p.pointer(p.card, 'pointerleave', 'mouse');
    p.turn(1.05);
    expect(p.drawn()).toBe(p.still);
  });

  it('a press dips the nearest desk and sends a wave through the dots; beside the box it does nothing', async () => {
    const p = await finished();
    p.pointer(p.card, 'pointerdown', 'mouse', [160, 20]);
    p.turn(0.1);
    const [first, ...others] = p.decks().map((deck) => deck.y);
    expect(first).toBeGreaterThan(3);
    expect(others).toEqual([0, 0]);
    p.turn(0.3);
    expect(p.lean()).toBeGreaterThan(0);
    // a press beside the box does nothing
    const q = await finished();
    q.pointer(q.card, 'pointerdown', 'mouse', [300, 400]);
    q.turn(0.1);
    expect(q.drawn()).toBe(q.still);
  });

  it.each(['touch', 'pen'])('a %s starts nothing', async (kind) => {
    const p = await finished();
    p.pointer(p.card, 'pointermove', kind);
    p.pointer(p.card, 'pointerdown', kind);
    p.turn(0.3);
    expect(p.drawn()).toBe(p.still);
  });

  it.each([
    ['a touch elsewhere', (p: Awaited<ReturnType<typeof page>>) => p.pointer(p.doc.body, 'pointerdown', 'touch')],
    ['a pen over the page', (p: Awaited<ReturnType<typeof page>>) => p.pointer(p.doc.body, 'pointermove', 'pen')],
    ['a hidden tab', (p: Awaited<ReturnType<typeof page>>) => {
      p.tab(false);
      p.tab(true);
    }],
    ['a resize that takes the card from under the mouse', (p: Awaited<ReturnType<typeof page>>) => {
      p.covered(p.doc.body);
      p.win.dispatchEvent(new p.win.Event('resize'));
    }],
    ['another window', (p: Awaited<ReturnType<typeof page>>) => p.win.dispatchEvent(new p.win.Event('blur'))],
    ['a scroll that takes the card from under the mouse', (p: Awaited<ReturnType<typeof page>>) => {
      p.covered(p.doc.body);
      p.win.dispatchEvent(new p.win.Event('scroll'));
    }],
  ])('%s ends what the mouse had started, with the mouse still', async (_, end) => {
    const p = await finished();
    const heard = p.heard();
    p.pointer(p.card, 'pointermove', 'mouse');
    p.turn(0.6);
    expect(p.lean()).toBeGreaterThan(10);
    expect(p.heard()).not.toEqual(heard);
    end(p);
    p.turn(1.2);
    expect(p.drawn()).toBe(p.still);
    expect(p.heard()).toEqual(heard);
  });
});
