// The Collaboration page's system drawing in motion, on its real markup in a JSDOM page (harness.ts) with a clock the
// test turns by hand. JSDOM has no layout, so the test says how big each drawing is and where it and the bars are on
// the screen. These tests prove when the drawing plays, what it writes and when it skips. Where its parts sit is
// checked in real browsers (system-drawing.built.test.ts).
// @vitest-environment node
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import SystemDrawing from '../../src/components/collaboration/SystemDrawing.astro';
import type { Clock, Tick } from '../../src/motion/clock';
import { mountSystemDrawing } from '../../src/motion/scenes/system-drawing';
import { cut, designed, extra, halves, lineOf, stretched, type Longer } from '../../src/motion/scenes/system-drawing-score';
import { stage, style, wait } from './harness';

const LOOP = { desk: 42.9, phone: 52.9 };
let markup = '';
beforeAll(async () => {
  markup = await (await AstroContainer.create()).renderToString(SystemDrawing);
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
});
afterEach(() => {
  vi.useRealTimers();
});

type Kind = 'desk' | 'phone';
/** The drawing in a page of 1440 x 900 or 390 x 900, its top `top` px from the screen's, under a 64 or 56 px bar. */
async function page(kind: Kind = 'desk', { reduce = false, top = 100 } = {}) {
  const s = await stage(`<header class="site-header"></header><div data-rows-bar></div>${markup}`, { desktop: kind === 'desk' });
  const where = { top, width: kind === 'desk' ? 1024 : 358, height: kind === 'desk' ? 780 : 1662, bar: kind === 'desk' ? 64 : 56 };
  const rect = (x: number, y: number, width: number, height: number) => ({
    x, y, width, height, left: x, top: y, right: x + width, bottom: y + height,
  });
  const boxes = [...s.doc.querySelectorAll('[data-s1="phone"] *')];
  s.win.innerHeight = 900;
  s.win.Element.prototype.getBoundingClientRect = function (this: Element) {
    if (this.matches('.site-header')) return rect(0, 0, 1440, where.bar);
    if (this.matches('[data-rows-bar]')) return rect(0, where.bar, 1440, 64);
    if (!this.closest(`[data-s1="${kind}"]`)) return rect(0, 0, 0, 0);
    if (this.matches('[data-s1]')) return rect(16, where.top, where.width, where.height);
    // on the phone, each part is 40 px wide and tall and has its own place down the drawing
    return rect(116, where.top + (boxes.indexOf(this) / boxes.length) * (where.height - 40), 40, 40);
  };
  // reduced motion can be switched, and the page is told
  let reduced = reduce;
  const told: (() => void)[] = [];
  const match = s.win.matchMedia.bind(s.win);
  s.win.matchMedia = (query: string) =>
    query.includes('reduce')
      ? { media: query, get matches() { return reduced; }, addEventListener: (_: string, cb: () => void) => told.push(cb), removeEventListener() {} }
      : match(query);
  const ticks = new Set<Tick>();
  const clock: Clock = { add: (tick) => void ticks.add(tick), remove: (tick) => void ticks.delete(tick), get running() { return ticks.size > 0; } };
  const figure = s.doc.querySelector('figure')!;
  const root = s.doc.querySelector<HTMLElement>(`[data-s1="${kind}"]`)!;
  const before = figure.outerHTML;
  const handles = mountSystemDrawing(figure, { win: s.win, clock });
  await wait(0.1);
  return {
    ...s,
    root,
    where,
    clock,
    handle: handles[kind],
    other: handles[kind === 'desk' ? 'phone' : 'desk'],
    before,
    /** The drawing's markup, without the empty style attributes a restored style leaves. */
    markup: () => figure.outerHTML.replaceAll(' style=""', ''),
    /** Turns the clock by `seconds` in steps of `step`, calling `each` after every one. */
    turn(seconds: number, step = 0.02, each?: (passed: number) => void) {
      for (let i = 1; i <= Math.round(seconds / step); i++) {
        for (const tick of [...ticks]) tick(step);
        each?.(i * step);
      }
    },
    /** Every style of the parts, the chips and today's square that show now, its numbers to three decimals. */
    picture: () =>
      [...root.querySelectorAll('[data-s1-part], [data-s1-chip], [data-s1-today]')]
        .map((el) => (style(el, 'opacity') === '0' ? '' : (el.getAttribute('style') ?? '').replace(/\d+\.\d+/g, (n) => Number(n).toFixed(3))))
        .join('|'),
    reduce(on: boolean) {
      reduced = on;
      for (const cb of told) cb();
    },
    parts: () => root.querySelectorAll('[data-s1-part]').length,
  };
}

describe.each(['desk', 'phone'] as const)('the system drawing (%s)', (kind) => {
  it('with reduced motion is the markup as it came: nothing added, nothing written, no frame asked for', async () => {
    const p = await page(kind, { reduce: true });
    p.show(p.root, 1);
    await wait(1);
    expect(p.raf).not.toHaveBeenCalled();
    expect(p.clock.running).toBe(false);
    expect(p.markup()).toBe(p.before);
  });

  it('adds parts only to the drawing the layout shows, and its first frame hides every one of them', async () => {
    const p = await page(kind);
    expect(p.parts()).toBeGreaterThan(30);
    expect(p.doc.querySelector(`[data-s1="${kind === 'desk' ? 'phone' : 'desk'}"] [data-s1-part]`)).toBeNull();
    const shown = [...p.root.querySelectorAll('[data-s1-part]')].filter((el) => style(el, 'opacity') !== '0');
    // what holds the parts, and the pale square behind today's
    expect(shown.every((el) => ['s1-runs', 's1-jobs', 's1p__layer', 's1p__pale'].includes(el.getAttribute('class')!))).toBe(true);
    expect(style(p.root.querySelector('[data-s1-today]'), 'transform')).toBe('none');
  });

  it('plays by itself while 15% of it is on screen and the tab is shown, and carries on from where it stopped', async () => {
    const p = await page(kind);
    p.show(p.root, 0.14);
    p.turn(1);
    expect(p.handle.time).toBe(0);
    p.show(p.root, 0.15);
    p.turn(2);
    expect(p.handle.time).toBeCloseTo(2, 5);
    const stopped = p.picture();
    p.show(p.root, 0.1);
    p.turn(5);
    expect(p.picture()).toBe(stopped);
    p.show(p.root, 1);
    p.tab(false);
    p.turn(5);
    expect(p.picture()).toBe(stopped);
    p.tab(true);
    p.turn(1);
    expect(p.handle.time).toBeCloseTo(3, 5);
    expect(p.picture()).not.toBe(stopped);
    expect(p.other.time).toBe(0);
  });

  it('does nothing for a pointer or a tap', async () => {
    const p = await page(kind);
    p.show(p.root, 1);
    p.turn(0.5);
    const was = p.markup();
    for (const type of ['pointerenter', 'pointermove', 'click']) p.root.dispatchEvent(new p.win.Event(type, { bubbles: true }));
    await wait(1);
    expect(p.markup()).toBe(was);
  });

  it('repeats after its rest: every frame depends only on the time in the round', async () => {
    const p = await page(kind, { top: 60 });
    // on a screen that shows all of it, so nothing skips
    p.win.innerHeight = 3000;
    p.show(p.root, 1);
    const at = new Map<number, string>();
    // off the tenths of a second the beats fall on, where rounding decides which side of a beat a frame is
    p.turn(0.03, 0.03);
    p.turn(LOOP[kind] + 20, 0.1, (t) => {
      const now = Math.round(t * 10);
      const later = Math.round((t - LOOP[kind]) * 10);
      if (later > 0) expect(p.picture(), `${t.toFixed(1)} s`).toBe(at.get(later));
      else at.set(now, p.picture());
    });
    // and the same frame in one step as in many
    const q = await page(kind, { top: 60 });
    q.win.innerHeight = 3000;
    q.show(q.root, 1);
    q.turn(20.03, 20.03);
    expect(q.picture()).toBe(at.get(200));
  });

  it('changes only transform, opacity and stroke-dashoffset as it plays', async () => {
    const p = await page(kind);
    p.win.innerHeight = 3000;
    p.show(p.root, 1);
    const all = [...p.root.querySelectorAll<HTMLElement>('*')];
    const before = new Map<HTMLElement, Map<string, string>>();
    const changed = new Map<string, number>();
    p.turn(LOOP[kind], 0.05, () => {
      for (const el of all) {
        const now = new Map([...el.style].map((name) => [name, el.style.getPropertyValue(name)]));
        for (const [name, value] of before.get(el) ?? []) if (now.get(name) !== value) changed.set(name, (changed.get(name) ?? 0) + 1);
        before.set(el, now);
      }
    });
    // a wash's origin changes as it starts to leave, while its tint covers the whole part, and back for the next round
    const washes = all.filter((el) => el.matches('.s1-wash, .s1-mark, .s1p__mark, .s1p__tint:not(.s1p__tint--day)')).length;
    expect(changed.get('transform-origin')).toBeLessThanOrEqual(washes);
    expect([...changed.keys()].filter((name) => name !== 'transform-origin').sort()).toEqual(['opacity', 'stroke-dashoffset', 'transform']);
  });

  it('switched to reduced motion mid-round is the markup as it came, and off again starts from the rest', async () => {
    const p = await page(kind);
    p.show(p.root, 1);
    const rest = p.picture();
    // the week is filling, the job is on its way and, on the desktop, a chip has been
    p.turn(kind === 'desk' ? 24.3 : 23.6);
    expect(p.picture()).not.toBe(rest);
    p.reduce(true);
    expect(p.markup()).toBe(p.before);
    p.turn(2);
    expect(p.markup()).toBe(p.before);
    p.reduce(false);
    await wait(0.1);
    expect(p.picture()).toBe(rest);
    p.turn(0.5);
    expect(p.picture()).toBe(rest);
    p.turn(1);
    expect(p.picture()).not.toBe(rest);
  });

  it('measures again when its height changes but not its width, where it is in the round', async () => {
    const p = await page(kind);
    p.show(p.root, 1);
    p.turn(1.5);
    const job = p.root.querySelector('.s1-job')!;
    const was = p.picture();
    p.turn(0.2);
    expect(p.root.querySelector('.s1-job')).toBe(job);
    p.where.height += 40;
    p.turn(0.2);
    expect(p.root.querySelector('.s1-job')).not.toBe(job);
    expect(p.root.querySelectorAll('.s1-job').length).toBe(1);
    expect(p.handle.time).toBeCloseTo(1.9, 5);
    expect(p.picture()).not.toBe(was);
  });
});

describe('the example chips', () => {
  it('are each fully shown for at least 2 s, one at a time, at their times', async () => {
    const p = await page();
    p.show(p.root, 1);
    const chips = [1, 2, 3, 4].map((n) => p.root.querySelector(`[data-s1-chip="${n}"]`));
    const full = [0, 0, 0, 0];
    const first = [0, 0, 0, 0];
    const left = [0, 0, 0, 0];
    p.turn(LOOP.desk, 0.01, (t) => {
      const seen = chips.map((chip) => Number(style(chip, 'opacity')));
      expect(seen.filter((v) => v > 0).length).toBeLessThan(2);
      seen.forEach((v, i) => {
        if (v > 0) first[i] ||= t;
        if (v >= 0.9995) {
          full[i] += 0.01;
          left[i] = t;
        }
      });
    });
    first.forEach((t, i) => expect(t).toBeCloseTo([1.2, 12.5, 30, 38.6][i], 1));
    // when each starts to fade; for the second and third, that is 1 and 1.1 s after the job has set off on its next
    // line, at 14.1 and 31.5 s
    left.forEach((t, i) => expect(t).toBeCloseTo([3.8, 15.1, 32.6, 41.2][i], 1));
    for (const seconds of full) expect(seconds).toBeGreaterThan(2);
  });
});

describe('the two pauses the 42.9 s round shortens', () => {
  it('Your tools and the AI layer stay lit for 0.35 and 0.45 s before the job moves on', async () => {
    const p = await page();
    p.show(p.root, 1);
    // the tint right above each box; in the AI layer, that of the row lit second
    const tints = ['tools', 'ai-layer'].map((box) => p.root.querySelector(`[data-s1-node="${box}"] > rect`)!.nextElementSibling!);
    expect(tints.map((el) => el.getAttribute('y'))).toEqual(['417', '417']);
    const from = [0, 0];
    const to = [0, 0];
    p.turn(LOOP.desk, 0.01, (t) =>
      tints.forEach((el, i) => {
        if (style(el, 'opacity') !== '1' || style(el, 'transform') !== 'scaleX(1)') return;
        from[i] ||= t;
        to[i] = t;
      }),
    );
    from.forEach((t, i) => expect(t).toBeCloseTo([13.15, 30.45][i], 1));
    to.forEach((t, i) => expect(t).toBeCloseTo([13.5, 30.9][i], 1));
  });
});

describe("the job's moves", () => {
  // the approved design's; a shorter round takes time out of the pauses, never out of a move
  const MOVES = {
    desk: [[2.7, 3.9], [5.75, 7.15], [10.2, 11.3], [14.1, 15.8], [17.2, 18], [23.55, 25.25], [25.55, 26.85], [31.5, 34.3], [35.4, 36.3], [36.4, 37.8]],
    phone: [[2.95, 4.35], [6.6, 10.2], [13.25, 14.35], [17.9, 19], [31.9, 33.1], [38.5, 44.5], [45.6, 47.6], [47.7, 48.9]],
  };
  it.each(['desk', 'phone'] as const)('on the %s, each starts and ends at its time, so it keeps its speed', async (kind) => {
    const p = await page(kind, { top: 60 });
    p.win.innerHeight = 3000;
    p.show(p.root, 1);
    const job = p.root.querySelector('.s1-job');
    const moves: number[][] = [];
    let was = '';
    p.turn(LOOP[kind], 0.01, (t) => {
      const at = style(job, 'opacity') === '0' ? '' : style(job, 'transform').split(')')[0];
      if (at && was && at !== was) {
        const move = moves.at(-1);
        if (move && t - move[1] < 0.03) move[1] = t;
        else moves.push([t - 0.01, t]);
      }
      was = at;
    });
    // the phone's way down beside the database stops where its parts are, and JSDOM has no layout
    const timed = moves.filter(([start]) => kind === 'desk' || start < 19.05 || start > 31.8);
    expect(timed.length).toBe(MOVES[kind].length);
    timed.forEach(([start, end], i) => {
      expect(start, `move ${i + 1}`).toBeCloseTo(MOVES[kind][i][0], 1);
      expect(end, `move ${i + 1}`).toBeCloseTo(MOVES[kind][i][1], 1);
    });
  });
});

describe('what the job does out of sight', () => {
  /** How many seconds it takes until `done`, or Infinity. */
  const until = (p: Awaited<ReturnType<typeof page>>, done: () => boolean, most = 20) => {
    let at = Infinity;
    p.turn(most, 0.05, (t) => {
      if (at === Infinity && done()) at = t;
    });
    return at;
  };
  /** Whether a run that starts at `start` shows. */
  const lit = (p: Awaited<ReturnType<typeof page>>, start: string) =>
    [...p.root.querySelectorAll('.s1-run')].some((run) => run.getAttribute('d')!.startsWith(start) && style(run, 'opacity') === '1');

  it('plays straight through when the whole drawing is in sight', async () => {
    const p = await page('desk', { top: 64 });
    p.show(p.root, 1);
    // the AI layer's edge is drawn from where the feed line meets it, in its own time
    expect(until(p, () => lit(p, 'M960.5 495L'), 40)).toBeCloseTo(26.9, 0);
  });

  it('skips to what is in sight once it has been out of sight for 0.6 s, and draws nothing it skipped', async () => {
    // only the database and the rows just above it are under the bar
    const p = await page('desk', { top: -440 });
    p.show(p.root, 0.4);
    p.turn(1.1);
    expect(lit(p, 'M1 144L')).toBe(true);
    // it joins the line to the database, whose own time is 14.1 s. "Booking added" (12.5 to 15.6 s) and the edge of
    // Your tools are still there at that time, and neither may appear
    let passed = 0;
    const at = until(
      p,
      () => {
        passed = Math.max(passed, Number(style(p.root.querySelector('[data-s1-chip="2"]'), 'opacity')));
        return lit(p, 'M592.5 495L');
      },
      1.5,
    );
    expect(at).toBeLessThan(1);
    expect(passed).toBe(0);
    expect(lit(p, 'M1 144L')).toBe(false);
  });

  it('counts a box under the menu bar, or under the section bar on phones, as out of sight', async () => {
    // Requests is at 96 to 191 in the desktop drawing: 10 to 105 px down the screen, and half of it is under 64 px
    for (const [shown, skips] of [[false, false], [true, true]] as const) {
      const p = await page('desk', { top: -66 });
      p.doc.querySelector('[data-rows-bar]')!.toggleAttribute('data-shown', shown);
      p.show(p.root, 0.9);
      // Requests' edge is drawn by 2.1 s unless the job has gone on to the first thing in sight
      p.turn(2.2);
      expect(lit(p, 'M1 144L'), `section bar shown: ${shown}`).toBe(!skips);
    }
    // the real height of the menu bar counts: under a taller one, the same box is out of sight
    const p = await page('desk', { top: -66 });
    p.where.bar = 90;
    p.show(p.root, 0.9);
    p.turn(2.2);
    expect(lit(p, 'M1 144L')).toBe(false);
  });

  // Astra, round 38: behind Collaboration's tab row, stuck under the header from 1024 px, the job moved on for 1.9 s
  it('counts a box behind a row stuck under the menu bar as out of sight, and the row only while it is stuck there', async () => {
    // the row is 49 px tall: stuck, it covers 64 to 113 px, over the rest of Requests (10 to 105 px down the screen)
    for (const [position, at, skips] of [
      ['sticky', 64, true],
      ['sticky', 300, false], // not yet at the header: what is under the header's edge shows
      ['static', 64, false], // on phones the row scrolls with the page
    ] as const) {
      const p = await page('desk', { top: -66 });
      p.doc.body.insertAdjacentHTML('afterbegin', `<div data-stuck-row style="position: ${position}"></div>`);
      const box = p.win.Element.prototype.getBoundingClientRect;
      p.win.Element.prototype.getBoundingClientRect = function (this: Element) {
        if (this.matches('[data-stuck-row]')) return { x: 0, y: at, width: 1440, height: 49, left: 0, top: at, right: 1440, bottom: at + 49 } as DOMRect;
        return box.call(this);
      };
      p.show(p.root, 0.9);
      p.turn(2.2);
      expect(lit(p, 'M1 144L'), `${position} row at ${at}`).toBe(!skips);
    }
  });
});

describe('what the job does behind the phone menu and the index sheet', () => {
  const lit = (p: Awaited<ReturnType<typeof page>>, start: string) =>
    [...p.root.querySelectorAll('.s1-run')].some((run) => run.getAttribute('d')!.startsWith(start) && style(run, 'opacity') === '1');
  /** Gives `selector`'s element the box from `top` to `bottom` down the screen. */
  const place = (p: Awaited<ReturnType<typeof page>>, selector: string, top: number, bottom: number) => {
    const box = p.win.Element.prototype.getBoundingClientRect;
    p.win.Element.prototype.getBoundingClientRect = function (this: Element) {
      if (this.matches(selector)) return { x: 0, y: top, width: 1440, height: bottom - top, left: 0, top, right: 1440, bottom } as DOMRect;
      return box.call(this);
    };
  };

  // Astra, round 39: with the phone menu or the index sheet open, the job went on behind them for seconds while what
  // showed of the drawing stood still
  it('counts a box behind the open menu as out of sight, and one under a closed menu as in sight', async () => {
    // Requests is 10 to 105 px down the screen; the open menu's panel reaches 140 px
    for (const open of [false, true]) {
      const p = await page('desk', { top: -66 });
      p.doc.body.insertAdjacentHTML('afterbegin', '<div data-phone-menu-panel><div data-phone-menu-frame></div></div>');
      const panel = p.doc.querySelector<HTMLElement>('[data-phone-menu-panel]')!;
      const matches = p.win.Element.prototype.matches;
      panel.matches = ((query: string) => (query === ':popover-open' ? open : matches.call(panel, query))) as typeof panel.matches;
      place(p, '[data-phone-menu-panel], [data-phone-menu-frame]', 0, 140);
      p.show(p.root, 0.9);
      p.turn(2.2);
      expect(lit(p, 'M1 144L'), `menu open: ${open}`).toBe(!open);
    }
  });

  it('counts a box under the open index sheet as out of sight', async () => {
    // Requests is 176 to 271 px down the screen; the open sheet's top edge is at 200 px
    for (const open of [false, true]) {
      const p = await page('desk', { top: 100 });
      p.doc.body.insertAdjacentHTML('beforeend', `<dialog data-rows-sheet${open ? ' open' : ''}></dialog>`);
      place(p, '[data-rows-sheet]', 200, 900);
      p.show(p.root, 1);
      p.turn(2.2);
      expect(lit(p, 'M1 144L'), `sheet open: ${open}`).toBe(!open);
    }
  });
});

describe('a move that takes longer on a wider drawing', () => {
  it('takes as long as its top speed needs, and never less than it was designed to', () => {
    expect(extra(1.9, 266, 360)).toBe(0);
    expect(extra(1.9, 900, 360)).toBeCloseTo(2.1, 5);
  });

  it('moves everything after it, and each time in one round has its own in the other', () => {
    const longer: Longer[] = [[19.1, 1.9, 2], [29.3, 2.5, 1], [45.6, 2, 2]];
    expect([0, 19.1, 20.05, 21, 29.3, 31.8, 46.6, 52.9].map((t) => stretched(t, longer))).toEqual(
      [0, 19.1, 21.05, 23, 31.3, 34.8, 50.6, 57.9].map((t) => expect.closeTo(t, 5)),
    );
    for (let t = 0; t < 52.9; t += 0.37) {
      expect(designed(stretched(t, longer), longer)).toBeCloseTo(t, 5);
      expect(stretched(t, [[19.1, 1.9, 0]])).toBe(t);
      expect(designed(t, [])).toBe(t);
    }
  });
});

describe("the job's lines", () => {
  it('a rounded line has the path the drawing has, and a point any way along it', () => {
    const line = lineOf([[785, 304.5], [744.5, 304.5], [744.5, 184.5], [703.5, 184.5]], 8);
    expect(line.d).toBe('M785 304.5L752.5 304.5Q744.5 304.5 744.5 296.5L744.5 192.5Q744.5 184.5 736.5 184.5L703.5 184.5');
    expect(line.at(0)).toEqual([785, 304.5]);
    expect(line.at(1)).toEqual([703.5, 184.5]);
    expect(line.at(0.5)[0]).toBeCloseTo(744.5, 1);
    expect(line.length).toBeCloseTo(32.5 + 104 + 33 + 2 * 12.99, 1);
  });

  it("a box's edge comes in two halves of the same length, from one point to the point opposite it", () => {
    for (const start of [[0, 20], [100, 3], [60, 0], [60, 40]] as const) {
      const [a, b] = halves([0, 0, 100, 40], start).map((half) => ({ half, line: lineOf(half) }));
      expect(a.line.length).toBeCloseTo(140, 5);
      expect(b.line.length).toBeCloseTo(140, 5);
      expect(a.half[0]).toEqual([...start]);
      expect(a.half.at(-1)![0]).toBeCloseTo(b.half.at(-1)![0], 5);
      expect(a.half.at(-1)![1]).toBeCloseTo(b.half.at(-1)![1], 5);
    }
  });

  it('a line is cut at a whole pixel, at or before the share asked for', () => {
    const { first, second, at } = cut([[180, 1], [326, 1], [326, 519], [180, 519]], 0.93);
    expect(first.at(-1)).toEqual(second[0]);
    expect(second[0]).toEqual([237, 519]);
    expect(at).toBeLessThanOrEqual(0.93);
    expect(at * 810).toBeCloseTo(lineOf(first).length, 5);
    expect(lineOf(first).length + lineOf(second).length).toBeCloseTo(810, 5);
  });
});
