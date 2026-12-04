// Home's small drawings in motion (ruling 194): the six of "What I do now" and the four group heads of "Things I
// built", on their real markup in a JSDOM page (harness.ts) with a clock the test turns by hand and observers the test
// answers. JSDOM has no layout, so this proves when and what a story draws; the pictures are checked in
// home-drawings.built.test.ts.
// @vitest-environment node
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import Now from '../../src/components/home/Now.astro';
import Work from '../../src/components/home/Work.astro';
import type { Clock, Tick } from '../../src/motion/clock';
import { PRE, REST, WAVE, pathLength } from '../../src/motion/scenes/home-drawings';
import { NOW_STORIES, mountNowDrawings } from '../../src/motion/scenes/home-now';
import { WORK_STORIES, mountWorkDrawings } from '../../src/motion/scenes/home-work';
import { stage, style, wait } from './harness';

const markup: Record<string, string> = {};
beforeAll(async () => {
  const container = await AstroContainer.create();
  markup.now = await container.renderToString(Now);
  markup.work = await container.renderToString(Work);
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
});
afterEach(() => {
  vi.useRealTimers();
});

const STEP = 0.01;
const SECTIONS = {
  now: { root: '.home-now__cells', drawing: '.home-now__drawing', cell: '.home-now__cell', stories: NOW_STORIES, mount: mountNowDrawings },
  work: { root: '.home-work__board', drawing: '.home-work__drawing', cell: '.home-work__head-cell', stories: WORK_STORIES, mount: mountWorkDrawings },
} as const;
type Name = keyof typeof SECTIONS;

/** A page with one section mounted. The observers are the test's: `see` says which drawings are whole on screen, in
 * one delivery. */
async function page(name: Name, { reduce = false, desktop = true, fine = true } = {}) {
  const s = await stage(markup[name], { desktop });
  const { win, doc } = s;
  const sec = SECTIONS[name];
  let reduced = reduce;
  const told: (() => void)[] = [];
  win.matchMedia = (query: string) => ({
    media: query,
    get matches() {
      return query.includes('reduce') ? reduced : query.includes('min-width') ? desktop : query.includes('any-pointer') ? fine : false;
    },
    addEventListener: (_: string, cb: () => void) => query.includes('reduce') && told.push(cb),
    removeEventListener() {},
  });
  const observers: { cb: (entries: object[]) => void; targets: Element[] }[] = [];
  win.IntersectionObserver = class {
    targets: Element[] = [];
    constructor(public cb: (entries: object[]) => void) {
      observers.push(this);
    }
    observe(el: Element) {
      this.targets.push(el);
    }
  };
  const ticks = new Set<Tick>();
  const clock: Clock = { add: (t) => void ticks.add(t), remove: (t) => void ticks.delete(t), get running() { return ticks.size > 0; } };
  const root = doc.querySelector<HTMLElement>(sec.root)!;
  const svgs = [...root.querySelectorAll(sec.drawing)];
  const cells = [...root.querySelectorAll(sec.cell)];
  const before = root.innerHTML;
  const drawings = () => svgs.map((svg) => svg.innerHTML);
  const still = drawings();
  const handle = sec.mount(root, { win, clock })!;
  const deliver = (entries: { target: Element; isIntersecting: boolean; intersectionRatio: number }[]) => {
    for (const o of observers) {
      const mine = entries.filter((e) => o.targets.includes(e.target));
      if (mine.length) o.cb(mine);
    }
  };
  const pointer = (i: number, type: string, pointerType = 'mouse') => {
    const event = new win.MouseEvent(type, { bubbles: false });
    Object.defineProperty(event, 'pointerType', { value: pointerType });
    cells[i].dispatchEvent(event);
  };
  return {
    ...s,
    root,
    svgs,
    before,
    still,
    drawings,
    handle,
    clock,
    pointer,
    /** The section on screen, and these drawings whole on it (the rest partly). */
    see(...whole: number[]) {
      deliver([{ target: root, isIntersecting: true, intersectionRatio: 0.5 }]);
      deliver(svgs.map((svg, i) => ({ target: svg, isIntersecting: true, intersectionRatio: whole.includes(i) ? 1 : 0.5 })));
    },
    away() {
      deliver([{ target: root, isIntersecting: false, intersectionRatio: 0 }]);
    },
    /** The section on screen with `whole` drawings whole on it and `off` drawings off it (the rest partly). */
    view(whole: number[], off: number[]) {
      deliver([{ target: root, isIntersecting: true, intersectionRatio: 0.5 }]);
      deliver(svgs.map((svg, i) => ({ target: svg, isIntersecting: !off.includes(i), intersectionRatio: off.includes(i) ? 0 : whole.includes(i) ? 1 : 0.5 })));
    },
    /** These drawings off screen, while the section stays on it. */
    gone(...off: number[]) {
      deliver(off.map((i) => ({ target: svgs[i], isIntersecting: false, intersectionRatio: 0 })));
    },
    /** One frame of `dt` seconds. */
    frame(dt: number) {
      for (const tick of [...ticks]) tick(dt);
    },
    turn(seconds: number) {
      for (let i = 0; i < Math.round(seconds / STEP); i++) for (const tick of [...ticks]) tick(STEP);
    },
    async reduce(on: boolean) {
      reduced = on;
      told.forEach((cb) => cb());
    },
    /** The section's markup as drawn, the empty style attributes a frame can leave aside. */
    html: () => root.innerHTML.replaceAll(' style=""', ''),
  };
}
type Page = Awaited<ReturnType<typeof page>>;
const all = (n: number) => Array.from({ length: n }, (_, i) => i);
const longest = (name: Name) => Math.max(...SECTIONS[name].stories.map((s, i) => WAVE[Math.min(i, WAVE.length - 1)] + s.end));

describe.each(['now', 'work'] as const)('the %s drawings', (name) => {
  const count = SECTIONS[name].stories.length;

  it('each part a story names is in the markup, once', async () => {
    const p = await page(name);
    expect(p.svgs).toHaveLength(count);
    for (const svg of p.svgs) {
      const parts = [...svg.querySelectorAll('[data-part]')].map((el) => el.getAttribute('data-part'));
      expect(new Set(parts).size).toBe(parts.length);
    }
  });

  it('play once, as one wave in reading order with closing gaps, when the first and last drawings are whole (desktop)', async () => {
    const p = await page(name);
    p.see(0);
    expect(p.clock.running).toBe(false);
    p.see(0, count - 1);
    expect(p.clock.running).toBe(true);
    const starts = p.handle.starts();
    expect(starts.map((t) => Math.round((t! - PRE) * 1000) / 1000)).toEqual(WAVE.slice(0, count));
    const gaps = WAVE.slice(1, count).map((w, i) => Math.round((w - WAVE[i]) * 1000));
    expect(gaps).toEqual([80, 70, 60, 50, 40].slice(0, count - 1));
    // seen again, it does not play again
    p.turn(PRE + longest(name) + 0.05);
    expect(p.clock.running).toBe(false);
    p.see(...all(count));
    expect(p.clock.running).toBe(false);
  });

  it('every story starts on the still and ends on exactly the markup; no story loops', async () => {
    const p = await page(name);
    p.see(...all(count));
    // the first frame of the fade is the finished drawing on copies: every original it hides has a copy at full ink
    for (const svg of p.svgs)
      for (const el of svg.querySelectorAll('[style*="visibility"]')) expect(style(el, 'visibility')).toBe('hidden');
    p.turn(PRE + 0.3);
    expect(p.drawings()).not.toEqual(p.still);
    p.turn(longest(name) + 0.05);
    expect(p.drawings()).toEqual(p.still);
    expect(p.root.innerHTML).toBe(p.before);
    expect(p.handle.playing()).toEqual(all(count).map(() => false));
    const at = p.handle.time;
    p.turn(2);
    expect(p.handle.time).toBe(at);
  });

  it.each(all(name === 'now' ? 6 : 4))('story %i is 1.0 to 1.6 s, and its last frame and the frame after it are the markup', async (i) => {
    const story = SECTIONS[name].stories[i];
    expect(story.end).toBeGreaterThanOrEqual(1.0);
    expect(story.end).toBeLessThanOrEqual(1.65);
    const p = await page(name);
    p.see(...all(count));
    const start = p.handle.starts()[i]!;
    p.frame(start + story.end - 0.001);
    expect(p.handle.playing()[i]).toBe(true);
    p.frame(0.002);
    expect(p.handle.playing()[i]).toBe(false);
    expect(p.drawings()[i]).toBe(p.still[i]);
  });

  it('on the phone each drawing is its own unit; drawings whole together share one wave', async () => {
    const p = await page(name, { desktop: false });
    p.see(2);
    expect(p.handle.starts().map((t) => t !== null)).toEqual(all(count).map((i) => i === 2));
    p.see(0, 1, 2);
    const starts = p.handle.starts();
    expect(starts[1]! - starts[0]!).toBeCloseTo(WAVE[1]);
    p.turn(PRE + longest(name));
    expect(p.html()).toBe(p.before);
  });

  it('with reduced motion nothing plays; switched on mid-story, every drawing is its still at once', async () => {
    const still = await page(name, { reduce: true });
    still.see(...all(count));
    still.pointer(0, 'pointerenter');
    await wait(REST + 0.05);
    expect(still.clock.running).toBe(false);
    expect(still.root.innerHTML).toBe(still.before);

    const p = await page(name);
    p.see(...all(count));
    p.turn(PRE + 0.5);
    expect(p.drawings()).not.toEqual(p.still);
    await p.reduce(true);
    expect(p.root.innerHTML).toBe(p.before);
    expect(p.clock.running).toBe(false);
  });

  // Sol, round 23: at 390 px the first Now drawing kept playing 440 px above the screen while the rest of its section
  // was still seen, because only the whole section stopped the clock.
  it('a drawing that leaves the screen mid-story goes back to its still, while the others in its section play on', async () => {
    const p = await page(name);
    p.see(...all(count));
    p.turn(PRE + 0.3);
    expect(p.handle.playing()[0]).toBe(true);
    p.gone(0);
    expect(p.handle.playing()[0]).toBe(false);
    expect(p.drawings()[0]).toBe(p.still[0]);
    expect(p.handle.playing().slice(1).some(Boolean)).toBe(true);
    p.turn(0.2);
    expect(p.drawings()[0]).toBe(p.still[0]);
  });

  // Fable, round 24: a quick flick on a phone started and cut every story, and each was spent for good
  it('a drawing cut before the middle of its story plays it again when it is seen again (phone)', async () => {
    const p = await page(name, { desktop: false });
    p.see(0);
    p.turn(PRE + 0.1);
    p.gone(0);
    expect(p.handle.starts()[0]).toBeNull();
    p.see(0);
    expect(p.handle.starts()[0]).not.toBeNull();
  });

  // the 390 px built test, round 26's run: a phone drawing played on, half cut by the screen's edge
  it('a drawing that began whole stops when the screen edge cuts it (phone)', async () => {
    const p = await page(name, { desktop: false });
    p.see(0);
    p.turn(PRE + 0.1);
    expect(p.handle.playing()[0]).toBe(true);
    p.view([], []);
    expect(p.handle.playing()[0]).toBe(false);
    expect(p.drawings()[0]).toBe(p.still[0]);
  });

  it('a drawing off screen when its wave starts is left for later, not played unseen', async () => {
    const p = await page(name);
    p.view([0, count - 1], [1]);
    expect(p.handle.starts()[0]).not.toBeNull();
    expect(p.handle.starts()[1]).toBeNull();
    p.turn(PRE + 0.3);
    expect(p.drawings()[1]).toBe(p.still[1]);
    // in view, it plays
    p.view([0, 1, count - 1], []);
    expect(p.handle.starts()[1]).not.toBeNull();
  });

  it('seen under reduced motion, the drawings play once it is switched off (Neon, Sol, Astra, round 27)', async () => {
    const p = await page(name, { reduce: true });
    p.see(...all(count));
    expect(p.handle.starts().every((x) => x === null)).toBe(true);
    await p.reduce(false);
    expect(p.handle.starts().every((x) => x !== null)).toBe(true);
    expect(p.clock.running).toBe(true);
  });

  it('a hidden tab starts nothing; its drawings play once it is shown (Neon, round 26)', async () => {
    const p = await page(name);
    p.tab(false);
    p.see(...all(count));
    expect(p.handle.starts().every((x) => x === null)).toBe(true);
    expect(p.drawings()).toEqual(p.still);
    // printing in the hidden tab spends nothing
    p.win.dispatchEvent(new p.win.Event('beforeprint'));
    p.tab(true);
    expect(p.handle.starts().every((x) => x !== null)).toBe(true);
    expect(p.clock.running).toBe(true);
  });

  it('off screen and in a hidden tab the time stands still, and goes on from there', async () => {
    const p = await page(name);
    p.see(...all(count));
    p.turn(0.5);
    p.away();
    expect(p.clock.running).toBe(false);
    // back, each drawing whole as it was (one cut by the edge would go back to its still)
    p.see(...all(count));
    p.tab(false);
    expect(p.clock.running).toBe(false);
    p.tab(true);
    expect(p.clock.running).toBe(true);
    expect(p.handle.time).toBeCloseTo(0.5);
  });

  it('a mouse resting 200 ms on a cell replays its story once; a pass of 80 ms plays nothing', async () => {
    const p = await page(name);
    // the section whole on screen, its wave played out
    p.see(...all(count));
    p.turn(PRE + longest(name) + 0.05);
    p.pointer(1, 'pointerenter');
    await wait(0.08);
    p.pointer(1, 'pointerleave');
    await wait(0.5);
    expect(p.handle.starts()).toEqual(all(count).map(() => null));

    p.pointer(1, 'pointerenter');
    await wait(REST + 0.01);
    const starts = p.handle.starts();
    expect(starts.map((t) => t !== null)).toEqual(all(count).map((i) => i === 1));
    // resting on, or leaving and resting again, does not restart a story that is playing
    await wait(1);
    p.pointer(1, 'pointerleave');
    p.pointer(1, 'pointerenter');
    await wait(REST + 0.05);
    expect(p.handle.starts()).toEqual(starts);
    p.turn(PRE + SECTIONS[name].stories[1].end + 0.05);
    expect(p.html()).toBe(p.before);
    expect(p.clock.running).toBe(false);
    // one more visit plays it once more
    p.pointer(1, 'pointerleave');
    p.pointer(1, 'pointerenter');
    await wait(REST + 0.01);
    expect(p.handle.starts()[1]).not.toBeNull();
  });

  // Sol, round 24: a mouse rest replayed a drawing that was off the screen (its cell reached onto it), and one begun
  // before the tab was hidden staged a replay in the hidden tab
  it('a mouse rest replays nothing off the screen, cut by its edge, or in a hidden tab', async () => {
    const p = await page(name);
    p.see(...all(count));
    p.turn(PRE + longest(name) + 0.05);
    p.gone(1);
    p.pointer(1, 'pointerenter');
    await wait(REST + 0.05);
    expect(p.handle.starts()[1]).toBeNull();
    p.pointer(1, 'pointerleave');
    // Astra, round 25: 8 px of it on screen is not enough
    p.view([0], []);
    p.pointer(1, 'pointerenter');
    await wait(REST + 0.05);
    expect(p.handle.starts()[1]).toBeNull();
    p.pointer(1, 'pointerleave');
    p.see(...all(count));
    p.pointer(1, 'pointerenter');
    await wait(0.1);
    p.tab(false);
    await wait(0.2);
    expect(p.handle.starts()[1]).toBeNull();
    expect(p.clock.running).toBe(false);
  });

  it.each([
    ['a touch', (p: Page) => p.pointer(0, 'pointerenter', 'touch')],
    ['a pen', (p: Page) => p.pointer(0, 'pointerenter', 'pen')],
    ['a mouse after a touch (data-touch)', (p: Page) => {
      p.doc.documentElement.setAttribute('data-touch', '');
      p.pointer(0, 'pointerenter');
    }],
    ['a mouse that sets data-touch while it rests', (p: Page) => {
      p.pointer(0, 'pointerenter');
      p.doc.documentElement.setAttribute('data-touch', '');
    }],
  ])('%s replays nothing', async (_, act) => {
    const p = await page(name);
    p.see();
    act(p);
    await wait(REST + 0.1);
    expect(p.handle.starts()).toEqual(all(count).map(() => null));
  });

  it('a mouse on a device that cannot hover finely replays nothing', async () => {
    const p = await page(name, { fine: false });
    p.see();
    p.pointer(0, 'pointerenter');
    await wait(REST + 0.1);
    expect(p.handle.starts()).toEqual(all(count).map(() => null));
  });

  it('paper gets the stills', async () => {
    const p = await page(name);
    p.see(...all(count));
    p.turn(PRE + 0.4);
    p.win.dispatchEvent(new p.win.Event('beforeprint'));
    expect(p.root.innerHTML).toBe(p.before);
  });
});

describe('Remote: the turning globe (ruling 197)', () => {
  const REMOTE = 1;
  /** The globe's meridians at story time t: each ellipse's rx, stroke width and opacity. */
  async function at(t: number) {
    const p = await page('now');
    p.see(...all(6));
    p.turn(p.handle.starts()[REMOTE]! + t);
    const svg = p.svgs[REMOTE];
    const ellipses = [...svg.querySelectorAll('ellipse')].filter((el) => getComputedVisible(el));
    return { p, svg, ellipses };
  }
  const getComputedVisible = (el: Element) => style(el, 'visibility') !== 'hidden' && style(el, 'opacity') !== '0';

  it('turns: mid-turn two meridians show, their rx between 0 and 17, their stroke 1.2, the back halves faded', async () => {
    const { svg, ellipses } = await at(0.75);
    expect(svg.querySelector('[data-part="meridian"]')!.getAttribute('rx')).toBe('7');
    expect(ellipses.length).toBeGreaterThanOrEqual(2);
    for (const el of ellipses) {
      expect(el.getAttribute('stroke-width')).toBe('1.2');
      expect(el.hasAttribute('transform')).toBe(false);
      const rx = Number(el.getAttribute('rx'));
      expect(rx).toBeGreaterThan(0);
      expect(rx).toBeLessThan(17);
    }
    expect(ellipses.some((el) => Number(style(el, 'opacity')) < 0.5)).toBe(true);
  });

  it('the meridian changes its rx over the turn, and before and after the turn it is the markup\'s ellipse', async () => {
    const seen = new Set<string>();
    for (const t of [0.3, 0.5, 0.7, 0.9, 1.1]) for (const el of (await at(t)).ellipses) seen.add(el.getAttribute('rx')!);
    expect(seen.size).toBeGreaterThan(5);
    for (const t of [0.05, 1.42]) {
      const { ellipses } = await at(t);
      expect(ellipses.map((el) => el.getAttribute('rx'))).toEqual(['7']);
    }
  });
});

describe('the paths a story measures', () => {
  it('are straight lines, measured as getTotalLength would', () => {
    expect(pathLength('M58 26L62 30L58 34')).toBeCloseTo(2 * Math.hypot(4, 4));
    expect(pathLength('M41 28V22')).toBe(6);
    expect(pathLength('M140.6 10.6H200.6V40.6H140.6Z')).toBeCloseTo(180);
    expect(() => pathLength('M2 6C2 8 4 8 4 6')).toThrow();
  });
});
