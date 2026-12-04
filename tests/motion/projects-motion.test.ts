// The Projects drawings in motion (rulings 190a, 193c, 200 and 201), on their real markup (drawings.ts) in a JSDOM page
// (harness.ts) with a clock the test turns by hand. JSDOM has no layout, so these prove what each loop and story draws
// and when it plays; the pictures themselves are compared pixel by pixel in real browsers
// (projects-motion.built.test.ts).
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FULL_DRAWINGS, ROW_DRAWINGS } from '../../src/components/projects/drawings';
import type { Clock, Tick } from '../../src/motion/clock';
import { mountPanelLoops, PANEL_LOOPS, panelLoop } from '../../src/motion/scenes/projects-panel';
import { MOUSE, mountProjectRows, RowDrawing, waveGap } from '../../src/motion/scenes/projects-rows';
import { stage, wait } from './harness';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const PANELS = Object.keys(FULL_DRAWINGS) as (keyof typeof FULL_DRAWINGS)[];
const ROWS = Object.keys(ROW_DRAWINGS) as (keyof typeof ROW_DRAWINGS)[];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
});
afterEach(() => {
  vi.useRealTimers();
});

/* ---------- what a drawing shows ---------- */

type M = [number, number, number, number, number, number];
const I: M = [1, 0, 0, 1, 0, 0];
const times = (a: M, b: M): M => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
/** A transform made of translate and scale steps, as a matrix. */
function matrix(value: string | null): M {
  let m = I;
  for (const [, fn, args] of (value ?? '').matchAll(/(translate|scale)\(([^)]*)\)/g)) {
    const [a, b] = args.trim().split(/[\s,]+/).map(Number);
    m = times(m, fn === 'translate' ? [1, 0, 0, 1, a, b ?? 0] : [a, 0, 0, b ?? a, 0, 0]);
  }
  return m;
}
const round = (v: number) => (Math.abs(v) < 0.0005 ? 0 : Number(v.toFixed(3)));
const opacityOf = (el: Element) => Number((el as HTMLElement).style?.getPropertyValue('opacity') || el.getAttribute('opacity') || 1);
/** A value set on the element or the nearest group above it. */
const inherited = (el: Element, name: string): string => {
  for (let n: Element | null = el; n && n.tagName !== 'svg'; n = n.parentElement) {
    const v = (n as HTMLElement).style?.getPropertyValue(name) || n.getAttribute(name);
    if (v) return v;
  }
  return '';
};

/**
 * Every mark the drawing shows, as a sorted list: each line and shape with its place on the drawing (all transforms
 * above it multiplied out), its paint, its dashes and the clips over it. Hidden ones (opacity 0, display none) are left
 * out, so two drawings that show the same picture give the same list, whichever element draws which mark.
 */
function picture(svg: Element): string[] {
  const doc = svg.ownerDocument;
  const marks: string[] = [];
  for (const el of svg.querySelectorAll('path, rect, ellipse')) {
    if (el.closest('clipPath, defs')) continue;
    let m = I;
    let shown = true;
    const clips: string[] = [];
    for (let n: Element | null = el; n && n !== svg; n = n.parentElement) {
      m = times(matrix(n.getAttribute('transform')), m);
      if (opacityOf(n) < 0.001 || n.getAttribute('display') === 'none') shown = false;
      const clip = n.getAttribute('clip-path') ?? '';
      const id = clip.match(/#([^)]+)/)?.[1];
      if (id) {
        const shape = doc.getElementById(id)?.querySelector('rect');
        const box = matrix(shape?.getAttribute('transform') ?? null);
        if (shape && (Math.abs(box[0]) < 0.001 || Math.abs(box[3]) < 0.001 || Number(shape.getAttribute('width')) <= 0)) shown = false;
        clips.push(shape ? `${['x', 'y', 'width', 'height'].map((a) => shape.getAttribute(a)).join(',')}@${box.map(round).join(',')}` : id);
      }
      const css = (n as HTMLElement).style?.getPropertyValue('clip-path');
      if (css && css !== 'none') clips.push(css);
      if (/inset\(0(px)? 100%/.test(css ?? '')) shown = false;
    }
    if (!shown) continue;
    // a dash set by the script wins over the markup's; one as long as the line with no offset draws the whole line
    const set = (el as HTMLElement).style.getPropertyValue('stroke-dasharray');
    const offset = Number((el as HTMLElement).style.getPropertyValue('stroke-dashoffset') || 0);
    const [dash, gap] = set.split(/[\s,]+/).map(Number);
    let dashes = set;
    if (set === 'none' || (set && offset === 0 && dash >= gap - 0.01)) dashes = 'none';
    if (!set) for (let n: Element | null = el; n && n !== svg && !dashes; n = n.parentElement) dashes = n.getAttribute('stroke-dasharray') ?? '';
    const geometry = ['d', 'x', 'y', 'width', 'height', 'cx', 'cy', 'rx', 'ry'].map((a) => el.getAttribute(a) ?? '').join(' ');
    marks.push(
      [el.tagName, geometry, m.map(round).join(','), inherited(el, 'fill'), inherited(el, 'stroke'), dashes === 'none' ? '' : dashes, offset ? round(offset) : '', clips.sort().join('|')].join(' ; '),
    );
  }
  return marks.sort();
}

/** A drawing alone in a page, inside an open row's panel, as ProjectRow draws it. */
async function panelPage(slug: string, { reduce = false, open = true } = {}) {
  const s = await stage(
    `<div data-rows-item ${open ? 'data-open' : ''}><div data-rows-panel ${open ? '' : 'hidden="until-found"'}><svg data-panel-drawing="${slug}" viewBox="0 0 292 104">${FULL_DRAWINGS[slug as keyof typeof FULL_DRAWINGS]}</svg></div></div>`,
    { reduce },
  );
  const svg = s.doc.querySelector('svg')!;
  return { ...s, svg, item: s.doc.querySelector('[data-rows-item]')!, panel: s.doc.querySelector('[data-rows-panel]')! };
}

/** A clock the test turns by hand. */
function handClock() {
  const ticks = new Set<Tick>();
  const clock: Clock = { add: (tick) => void ticks.add(tick), remove: (tick) => void ticks.delete(tick), get running() { return ticks.size > 0; } };
  const turn = (seconds: number, step = 1 / 60) => {
    for (let i = 0; i < Math.round(seconds / step); i++) for (const tick of [...ticks]) tick(step);
  };
  return { clock, turn, ticks };
}

describe('the panel loops', () => {
  it('there is one for each of the nine panels', () => {
    expect(Object.keys(PANEL_LOOPS).sort()).toEqual([...PANELS].sort());
  });

  it.each(PANELS)('%s: time 0 and the loop\'s end draw the markup, and the still gives the markup back exactly', async (slug) => {
    const { svg } = await panelPage(slug);
    const markup = svg.innerHTML;
    const still = picture(svg);
    const { loop, still: restore } = panelLoop(svg, slug);
    expect(loop.length).toBeGreaterThanOrEqual(6);
    expect(loop.length).toBeLessThanOrEqual(10);
    loop.frame(0);
    expect(picture(svg)).toEqual(still);
    // somewhere in the loop the picture changes
    const seen = new Set<string>();
    for (let t = 0; t < loop.length; t += 0.25) {
      loop.frame(t);
      seen.add(picture(svg).join('\n'));
    }
    expect(seen.size).toBeGreaterThan(4);
    loop.frame(loop.length);
    expect(picture(svg)).toEqual(still);
    loop.frame(loop.length - 0.0005);
    expect(picture(svg)).toEqual(still);
    loop.frame(3.3);
    restore();
    expect(svg.innerHTML.replaceAll(' style=""', '')).toBe(markup);
  });

  it.each(PANELS)('%s: the still shows one emerald body', async (slug) => {
    const { svg } = await panelPage(slug);
    const emerald = picture(svg).filter((mark) => mark.includes('#007A55'));
    expect(new Set(emerald.map((m) => m.split(' ; ')[2])).size, emerald.join('\n')).toBe(1);
  });

  // Dominik, round 7: Campaign Health's markers faded out and showed a pale mint square for a moment. An emerald
  // mark grows from its centre and shrinks back into it, solid all the way; it is never see-through at a visible size.
  it.each(PANELS)('%s: no emerald mark is ever see-through above a quarter of its size', async (slug) => {
    const { svg } = await panelPage(slug);
    const { loop } = panelLoop(svg, slug);
    const seen = (el: Element) => {
      let o = 1;
      for (let n: Element | null = el; n && n !== svg; n = n.parentElement) o *= opacityOf(n);
      return o;
    };
    const size = (el: Element) => {
      let m = I;
      for (let n: Element | null = el; n && n !== svg; n = n.parentElement) m = times(matrix(n.getAttribute('transform')), m);
      return Math.sqrt(Math.abs(m[0] * m[3]));
    };
    const filled = [...svg.querySelectorAll('rect, path, ellipse')].filter((el) => !el.closest('clipPath, defs') && /#007A55/i.test(inherited(el, 'fill')));
    const pale: string[] = [];
    for (let t = 0; t < loop.length; t += 1 / 120) {
      loop.frame(t);
      for (const el of filled) {
        const o = seen(el);
        if (o > 0.02 && o < 0.98 && size(el) > 0.25) pale.push(`${t.toFixed(3)} s: ${el.getAttribute('data-part') ?? el.getAttribute('data-k')} at ${o.toFixed(2)}`);
      }
    }
    expect(pale.slice(0, 5)).toEqual([]);
  });

  it('campaign-health: the day over budget leaves the same way, shrinking solid into its centre', async () => {
    const { svg } = await panelPage('campaign-health');
    const { loop } = panelLoop(svg, 'campaign-health');
    const flag = svg.querySelector('[data-part="flag"]')!;
    const sizes: number[] = [];
    for (let t = 0; t < loop.length; t += 1 / 120) {
      loop.frame(t);
      const o = opacityOf(flag);
      expect(o === 0 || o === 1, `${t.toFixed(3)} s: ${o}`).toBe(true);
      if (o === 1) sizes.push(matrix(flag.getAttribute('transform'))[0]);
    }
    // it is seen shrinking, not only at its full size
    expect(Math.min(...sizes)).toBeLessThan(0.5);
  });

  it('plays only while its row is open and it is on screen, and stops the moment the row closes', async () => {
    const page = await panelPage('agent-blueprint');
    const { clock, turn, ticks } = handClock();
    const [handle] = mountPanelLoops(page.doc, { win: page.win, clock });
    const markup = page.svg.innerHTML;
    await wait(0.1);
    expect(handle.playing).toBe(false);
    page.show(page.svg, 0.5);
    expect(handle.playing).toBe(true);
    turn(2);
    expect(handle.time).toBeCloseTo(2, 1);
    expect(page.svg.innerHTML).not.toBe(markup);
    // off screen: its time stands still
    page.show(page.svg, 0.1);
    expect(handle.playing).toBe(false);
    expect(ticks.size).toBe(0);
    page.show(page.svg, 1);
    turn(0.5);
    expect(handle.time).toBeCloseTo(2.5, 1);
    // a hidden tab
    page.tab(false);
    expect(ticks.size).toBe(0);
    page.tab(true);
    expect(handle.playing).toBe(true);
    // the row closes: no more frames at once; the still once the panel has folded away
    page.item.removeAttribute('data-open');
    await wait(0);
    expect(handle.playing).toBe(false);
    expect(ticks.size).toBe(0);
    page.panel.setAttribute('hidden', 'until-found');
    await wait(0);
    expect(page.svg.innerHTML.replaceAll(' style=""', '')).toBe(markup);
    expect(handle.time).toBe(0);
    // open again: from the still
    page.panel.removeAttribute('hidden');
    page.item.setAttribute('data-open', '');
    await wait(0);
    expect(handle.playing).toBe(true);
    turn(0.5);
    expect(handle.time).toBeCloseTo(0.5, 1);
  });

  it('printed mid-loop, the drawing is the still', async () => {
    const page = await panelPage('concept-sandbox');
    const { clock, turn } = handClock();
    const [handle] = mountPanelLoops(page.doc, { win: page.win, clock });
    const markup = page.svg.innerHTML;
    await wait(0.1);
    page.show(page.svg, 1);
    turn(2);
    expect(page.svg.innerHTML).not.toBe(markup);
    page.win.dispatchEvent(new page.win.Event('beforeprint'));
    expect(page.svg.innerHTML.replaceAll(' style=""', '')).toBe(markup);
    expect(handle.time).toBe(0);
  });

  it('a closed row\'s drawing does not play, even on screen', async () => {
    const page = await panelPage('geo-health', { open: false });
    const { clock, ticks } = handClock();
    mountPanelLoops(page.doc, { win: page.win, clock });
    await wait(0.1);
    page.show(page.svg, 1);
    expect(ticks.size).toBe(0);
  });

  it('loops round: past its end it starts over from the still', async () => {
    const page = await panelPage('pm-operating-system');
    const { clock, turn } = handClock();
    const [handle] = mountPanelLoops(page.doc, { win: page.win, clock });
    await wait(0.1);
    page.show(page.svg, 1);
    turn(6.6 + 0.5);
    expect(handle.time).toBeCloseTo(0.5, 1);
  });

  it.each(PANELS)('%s: under reduced motion nothing is built or drawn and no frame is asked for', async (slug) => {
    const page = await panelPage(slug, { reduce: true });
    const { clock, ticks } = handClock();
    const markup = page.svg.innerHTML;
    mountPanelLoops(page.doc, { win: page.win, clock });
    await wait(0.5);
    page.show(page.svg, 1);
    await wait(0.5);
    expect(ticks.size).toBe(0);
    expect(page.svg.innerHTML).toBe(markup);
  });
});

/* ---------- the row drawings ---------- */

const rowSvg = (slug: string) => `<div class="pjrow__line" data-row-line><svg width="96" height="40" viewBox="0 0 96 40" data-row-drawing="${slug}">${ROW_DRAWINGS[slug as keyof typeof ROW_DRAWINGS]}</svg></div>`;

/** The ten rows in the page's order, with a mouse that can hover unless `hover` is false. */
async function rowsPage({ reduce = false, hover = true } = {}) {
  const s = await stage(ROWS.map(rowSvg).join(''), { reduce });
  const match = s.win.matchMedia.bind(s.win);
  s.win.matchMedia = (query: string) => (query === MOUSE ? { media: query, matches: hover, addEventListener() {}, removeEventListener() {} } : match(query));
  const { clock, turn, ticks } = handClock();
  const handle = mountProjectRows(s.doc, { win: s.win, clock })!;
  await wait(0.1);
  const svgs = [...s.doc.querySelectorAll('svg')];
  /** A pointer arriving on a row line, or leaving it. */
  const pointer = (type: 'pointerenter' | 'pointerleave', i: number, pointerType = 'mouse') => {
    const event = new s.win.Event(type);
    Object.defineProperty(event, 'pointerType', { value: pointerType });
    svgs[i].closest('[data-row-line]')!.dispatchEvent(event);
  };
  return { ...s, handle, svgs, turn, ticks, pointer };
}

describe('the row drawings', () => {
  it.each(ROWS)('%s: a story of 1.08 to 1.50 s that starts and ends on the markup, ink only', async (slug) => {
    const s = await stage(rowSvg(slug));
    const svg = s.doc.querySelector('svg')!;
    const markup = svg.innerHTML;
    const still = picture(svg);
    const d = new RowDrawing(svg, slug);
    expect(d.dur).toBeGreaterThanOrEqual(1.08);
    expect(d.dur).toBeLessThanOrEqual(1.5);
    // what the story adds waits hidden, so the picture is the markup's
    expect(picture(svg)).toEqual(still);
    const seen = new Set<string>();
    for (let t = 0.05; t < d.dur; t += 0.05) {
      d.frame(t);
      const now = picture(svg);
      seen.add(now.join('\n'));
      // ink only: no colour on any mark
      for (const mark of now) expect(mark, mark).not.toMatch(/#007A55/i);
    }
    expect(seen.size).toBeGreaterThan(6);
    d.frame(d.dur);
    expect(picture(svg)).toEqual(still);
    // its own elements are back exactly; what it added is hidden
    const own = s.doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
    own.innerHTML = markup;
    const attributes = (el: Element) => `${el.tagName} ${[...el.attributes].map((a) => `${a.name}=${a.value}`).sort().join(' ')}`;
    expect([...svg.children].filter((el) => el.tagName !== 'defs' && el.getAttribute('display') !== 'none').map(attributes)).toEqual(
      [...own.children].map(attributes),
    );
  });

  it('a story is first seen moving, then rests on the still at its end', async () => {
    const s = await stage(rowSvg('agent-triforge'));
    const svg = s.doc.querySelector('svg')!;
    const still = picture(svg);
    const d = new RowDrawing(svg, 'agent-triforge');
    d.frame(0.4);
    expect(picture(svg)).not.toEqual(still);
    d.frame(d.dur + 1);
    expect(picture(svg)).toEqual(still);
  });

  it('plays as one wave in reading order when the rows come into view, the gaps closing from 60 ms to 30 ms', async () => {
    const page = await rowsPage();
    // the whole drawing on screen, in an order other than the page's
    for (const i of [3, 0, 7, 1, 2, 9, 4, 5, 6, 8]) page.show(page.svgs[i], 1);
    await wait(0);
    const starts = page.handle.drawings.map((d) => d.startAt!);
    const gaps = starts.slice(1).map((s, i) => Number((s - starts[i]).toFixed(3)));
    expect(gaps).toEqual([0.06, 0.052, 0.044, 0.036, 0.03, 0.03, 0.03, 0.03, 0.03]);
    expect(waveGap(0)).toBe(0.06);
    expect(page.ticks.size).toBe(1);
    // the wave plays out, and the clock asks for no more frames
    page.turn(starts[9] - starts[0] + 1.6);
    expect(page.ticks.size).toBe(0);
    // once only: back in view, nothing plays
    page.show(page.svgs[0], 0);
    page.show(page.svgs[0], 1);
    await wait(0);
    expect(page.ticks.size).toBe(0);
  });

  // Sol, round 23: at 1440 px Agent Blueprint's row drawing kept playing after the page was scrolled back above the
  // list; the observer only queued the wave.
  it('a row drawing that leaves the screen mid-story goes back to its still; the rest of the wave plays on', async () => {
    const page = await rowsPage();
    const still = picture(page.svgs[0]);
    for (const svg of page.svgs) page.show(svg, 1);
    await wait(0);
    page.turn(0.4);
    expect(page.handle.drawings[0].busy(page.handle.time)).toBe(true);
    expect(picture(page.svgs[0])).not.toEqual(still);
    page.show(page.svgs[0], 0);
    expect(page.handle.drawings[0].busy(page.handle.time)).toBe(false);
    expect(picture(page.svgs[0])).toEqual(still);
    page.turn(0.2);
    expect(picture(page.svgs[0])).toEqual(still);
    expect(page.handle.drawings[5].busy(page.handle.time)).toBe(true);
  });

  // Astra, round 23: choosing My System in the index played the stories of the eight rows the page scrolled past (the
  // round 7 notes: "Rows the visitor jumps past via the index are marked played and stay still").
  it('a jump through the index skips the rows it passes; the row it lands on and the rows beside it play', async () => {
    const page = await rowsPage();
    const line = (i: number) => page.svgs[i].closest('[data-row-line]')!;
    line(9).dispatchEvent(new page.win.CustomEvent('rows:jump', { bubbles: true, detail: { ms: 1200 } }));
    // rows 2 to 6 go by
    for (const i of [2, 3, 4, 5, 6]) page.show(page.svgs[i], 1);
    for (const i of [2, 3, 4, 5, 6]) page.show(page.svgs[i], 0);
    // the page comes to rest on row 9, with row 8 above it
    page.show(page.svgs[8], 1);
    page.show(page.svgs[9], 1);
    await wait(0);
    const started = () => page.handle.drawings.map((d) => d.startAt !== null);
    expect(started()[9]).toBe(true);
    expect(started()[8]).toBe(false);
    // a scrollend left from a scroll before the jump, with the page not moved yet, ends nothing (Fable, round 24)
    page.win.dispatchEvent(new page.win.Event('scrollend'));
    await wait(0.05);
    expect(started()[8]).toBe(false);
    Object.defineProperty(page.win, 'scrollY', { configurable: true, value: 2400 });
    page.win.dispatchEvent(new page.win.Event('scrollend'));
    await wait(0.05);
    expect(started()[8]).toBe(true);
    expect([2, 3, 4, 5, 6].map((i) => started()[i])).toEqual([false, false, false, false, false]);
    // scrolled back up later, the skipped rows stay still
    for (const i of [2, 3]) page.show(page.svgs[i], 1);
    await wait(0);
    expect([2, 3].map((i) => started()[i])).toEqual([false, false]);
  });

  // Astra, round 25: a wheel's scrollend just before the jump queued an end that cut the next jump short
  it('a scrollend from before a jump, whose end is still queued, does not end the jump', async () => {
    const page = await rowsPage();
    Object.defineProperty(page.win, 'scrollY', { configurable: true, value: 300 });
    page.win.dispatchEvent(new page.win.Event('scrollend'));
    page.svgs[9].closest('[data-row-line]')!.dispatchEvent(new page.win.CustomEvent('rows:jump', { bubbles: true, detail: { ms: 1200 } }));
    await wait(0.05);
    page.show(page.svgs[4], 1);
    page.show(page.svgs[4], 0);
    page.show(page.svgs[4], 1);
    await wait(0);
    expect(page.handle.drawings[4].startAt).toBeNull();
  });

  it('a jump whose scroll never reports its end lets the rows on screen play once its time is up', async () => {
    const page = await rowsPage();
    page.svgs[5].closest('[data-row-line]')!.dispatchEvent(new page.win.CustomEvent('rows:jump', { bubbles: true, detail: { ms: 1200 } }));
    page.show(page.svgs[4], 1);
    page.show(page.svgs[5], 1);
    await wait(0);
    expect(page.handle.drawings[4].startAt).toBeNull();
    await wait(1.25);
    expect(page.handle.drawings[4].startAt).not.toBeNull();
  });

  // Neon, round 23: the rows' tick stayed on the shared clock in a hidden tab
  it('a hidden tab mid-story puts every row back on its still and asks for no more frames', async () => {
    const page = await rowsPage();
    const still = picture(page.svgs[1]);
    for (const svg of page.svgs) page.show(svg, 1);
    await wait(0);
    page.turn(0.4);
    expect(page.ticks.size).toBe(1);
    page.tab(false);
    expect(page.ticks.size).toBe(0);
    expect(picture(page.svgs[1])).toEqual(still);
    page.tab(true);
    expect(page.ticks.size).toBe(0);
  });

  // Fable, round 26: rows that came on screen under reduced motion kept waiting once it was switched off
  it('rows that come on screen under reduced motion play once it is switched off', async () => {
    const s = await stage(ROWS.map(rowSvg).join(''));
    let reduced = false;
    const told: (() => void)[] = [];
    const match = s.win.matchMedia.bind(s.win);
    s.win.matchMedia = (query: string) =>
      query.includes('reduce')
        ? { media: query, get matches() { return reduced; }, addEventListener: (_: string, cb: () => void) => told.push(cb), removeEventListener() {} }
        : match(query);
    const { clock } = handClock();
    const handle = mountProjectRows(s.doc, { win: s.win, clock })!;
    await wait(0.1);
    const svgs = [...s.doc.querySelectorAll('svg')];
    reduced = true;
    told.forEach((cb) => cb());
    s.show(svgs[0], 1);
    await wait(0);
    expect(handle.drawings[0].busy(handle.time)).toBe(false);
    reduced = false;
    told.forEach((cb) => cb());
    await wait(0);
    expect(handle.drawings[0].busy(handle.time)).toBe(true);
  });

  // Sol, round 24: a mouse rest replayed a row with 5 of its 40 px on screen, and a rest begun before the tab was
  // hidden restarted the clock in the hidden tab
  it('a mouse rest replays a row only with its whole drawing on screen, and never in a hidden tab', async () => {
    const page = await rowsPage();
    page.show(page.svgs[2], 0.12);
    page.pointer('pointerenter', 2);
    await wait(0.25);
    expect(page.handle.drawings[2].startAt).toBeNull();
    expect(page.ticks.size).toBe(0);
    page.pointer('pointerleave', 2);
    // whole, its wave plays out; then a rest is begun and the tab hidden before it is due
    page.show(page.svgs[2], 1);
    await wait(0);
    page.turn(2);
    const waved = page.handle.drawings[2].startAt;
    expect(waved).not.toBeNull();
    page.pointer('pointerenter', 2);
    await wait(0.1);
    page.tab(false);
    await wait(0.2);
    expect(page.handle.drawings[2].busy(page.handle.time)).toBe(false);
    expect(page.ticks.size).toBe(0);
  });

  // Fable, round 24: a story cut by leaving the screen was spent for good; one cut before its middle plays again
  it('a row cut before the middle of its story plays it again when it comes back; one cut after does not', async () => {
    const page = await rowsPage();
    const [a, b] = [page.handle.drawings[0], page.handle.drawings[1]];
    page.show(page.svgs[0], 1);
    await wait(0);
    page.turn(0.2);
    page.show(page.svgs[0], 0);
    expect(a.startAt).toBeNull();
    page.show(page.svgs[0], 1);
    await wait(0);
    expect(a.startAt).not.toBeNull();
    page.show(page.svgs[1], 1);
    await wait(0);
    page.turn(b.dur * 0.7);
    page.show(page.svgs[1], 0);
    page.show(page.svgs[1], 1);
    await wait(0);
    expect(b.startAt).toBeNull();
  });

  // Neon, round 25: rows that came into view while the tab was hidden started a wave in the hidden tab
  it('rows that come into view in a hidden tab wait, and play when the tab is shown', async () => {
    const page = await rowsPage();
    page.tab(false);
    page.show(page.svgs[0], 1);
    await wait(0);
    expect(page.handle.drawings[0].startAt).toBeNull();
    expect(page.ticks.size).toBe(0);
    page.tab(true);
    await wait(0);
    expect(page.handle.drawings[0].startAt).not.toBeNull();
    expect(page.ticks.size).toBe(1);
  });

  // Sol, round 25: a row story went on with its drawing at the screen's edge (0 px, or 5 px, on screen)
  it('a row story stops when the screen edge cuts its drawing, even with the browser calling it intersecting', async () => {
    const page = await rowsPage();
    const still = picture(page.svgs[1]);
    page.show(page.svgs[1], 1);
    await wait(0);
    page.turn(0.3);
    expect(page.handle.drawings[1].busy(page.handle.time)).toBe(true);
    page.show(page.svgs[1], 0.12);
    expect(page.handle.drawings[1].busy(page.handle.time)).toBe(false);
    expect(picture(page.svgs[1])).toEqual(still);
  });

  // Fable, round 25: a wave cut by hiding the tab left its rows spent, while a row cut by the screen played again
  it('a row cut before its middle by a hidden tab plays again when the tab is shown', async () => {
    const page = await rowsPage();
    page.show(page.svgs[2], 1);
    await wait(0);
    page.turn(0.2);
    page.tab(false);
    expect(page.handle.drawings[2].busy(page.handle.time)).toBe(false);
    page.tab(true);
    await wait(0);
    expect(page.handle.drawings[2].busy(page.handle.time)).toBe(true);
  });

  it('plays only once the whole drawing is on screen', async () => {
    const page = await rowsPage();
    page.show(page.svgs[2], 0.6);
    expect(page.handle.drawings[2].startAt).toBeNull();
    page.show(page.svgs[2], 1);
    await wait(0);
    expect(page.handle.drawings[2].startAt).not.toBeNull();
  });

  it('rows that come into view later start a wave of their own', async () => {
    const page = await rowsPage();
    page.show(page.svgs[0], 1);
    await wait(0);
    page.turn(2);
    page.show(page.svgs[4], 1);
    page.show(page.svgs[5], 1);
    await wait(0);
    const [a, b] = [page.handle.drawings[4].startAt!, page.handle.drawings[5].startAt!];
    expect(a).toBeGreaterThan(page.handle.drawings[0].startAt! + 1.08);
    expect(Number((b - a).toFixed(3))).toBe(0.06);
  });

  it('a mouse resting 200 ms on a row replays it once; an 80 ms pass plays nothing; a playing story is never restarted', async () => {
    const page = await rowsPage();
    const d = page.handle.drawings[3];
    // the two rows on screen, their wave played out
    page.show(page.svgs[3], 1);
    page.show(page.svgs[4], 1);
    await wait(0);
    page.turn(2);
    const waved = page.handle.drawings.map((x) => x.startAt);
    // a sweep: 80 ms on each of two rows
    page.pointer('pointerenter', 3);
    await wait(0.08);
    page.pointer('pointerleave', 3);
    page.pointer('pointerenter', 4);
    await wait(0.08);
    page.pointer('pointerleave', 4);
    await wait(0.5);
    expect(page.handle.drawings.map((x) => x.startAt)).toEqual(waved);
    // a rest
    page.pointer('pointerenter', 3);
    await wait(0.19);
    expect(d.startAt).toBe(waved[3]);
    await wait(0.02);
    expect(d.startAt).toBeGreaterThan(waved[3]!);
    const first = d.startAt;
    page.turn(0.4);
    // leaving and resting again mid-play starts nothing new
    page.pointer('pointerleave', 3);
    page.pointer('pointerenter', 3);
    await wait(0.25);
    expect(d.startAt).toBe(first);
    page.turn(1.5);
    expect(page.ticks.size).toBe(0);
    // after it ends, a new rest plays it again
    page.pointer('pointerleave', 3);
    page.pointer('pointerenter', 3);
    await wait(0.25);
    expect(d.startAt).toBeGreaterThan(first!);
  });

  it('a touch, a pen, a page without a hovering mouse or a page marked data-touch replays nothing', async () => {
    for (const [pointerType, hover, touch] of [['touch', true, false], ['pen', true, false], ['mouse', false, false], ['mouse', true, true]] as const) {
      const page = await rowsPage({ hover });
      if (touch) page.doc.documentElement.setAttribute('data-touch', '');
      page.pointer('pointerenter', 2, pointerType);
      await wait(0.3);
      expect(page.handle.drawings[2].startAt, `${pointerType} ${hover} ${touch}`).toBeNull();
    }
    // the mouse rests, then a touch marks the page before the 200 ms are out
    const page = await rowsPage();
    page.pointer('pointerenter', 2);
    await wait(0.1);
    page.doc.documentElement.setAttribute('data-touch', '');
    await wait(0.2);
    expect(page.handle.drawings[2].startAt).toBeNull();
  });

  it('printed mid-wave, every drawing is its still', async () => {
    const page = await rowsPage();
    const stills = page.svgs.map(picture);
    for (const svg of page.svgs) page.show(svg, 1);
    await wait(0);
    page.turn(0.4);
    expect(page.svgs.map(picture)).not.toEqual(stills);
    page.win.dispatchEvent(new page.win.Event('beforeprint'));
    expect(page.svgs.map(picture)).toEqual(stills);
    expect(page.ticks.size).toBe(0);
  });

  it('under reduced motion nothing plays, on scroll-in or under the mouse, and nothing is built', async () => {
    const page = await rowsPage({ reduce: true });
    const before = page.svgs.map((svg) => svg.innerHTML);
    for (const svg of page.svgs) page.show(svg, 1);
    page.pointer('pointerenter', 1);
    await wait(0.4);
    expect(page.ticks.size).toBe(0);
    expect(page.svgs.map((svg) => svg.innerHTML)).toEqual(before);
  });
});

/* ---------- the Health window pictures (ruling 200) ---------- */

describe('the Health window pictures', () => {
  const SHOTS = `${ROOT}/src/components/projects/shots`;
  const PICKED = { 'creative-health': 'E', 'campaign-health': 'A', 'geo-health': 'A' } as const;
  const SOURCE = '/Users/dbenger/projects/dbenger-site-design/research/projects/panel-round7/health';
  /** The share of a picture's pixels that are clearly coloured (their channels 24 or more apart). */
  const colour = async (file: string) => {
    const data = await sharp(file).removeAlpha().raw().toBuffer();
    let coloured = 0;
    for (let i = 0; i < data.length; i += 3) if (Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2]) >= 24) coloured++;
    return coloured / (data.length / 3);
  };

  it.each(Object.entries(PICKED))('%s shows the colour picture Dominik picked (%s), at 360 x 225 and 720 x 450', async (slug, pick) => {
    for (const [k, w, h] of [[1, 360, 225], [2, 720, 450]] as const) {
      const file = `${SHOTS}/${slug}@${k}x.webp`;
      const meta = await sharp(file).metadata();
      expect([meta.width, meta.height]).toEqual([w, h]);
      expect(await colour(file)).toBeGreaterThan(0.003);
      // where the design workspace is on this machine: the picked 3x file, made smaller, is this picture
      const source = `${SOURCE}/${slug}-${pick}@3x.png`;
      if (!existsSync(source)) continue;
      const ours = await sharp(file).raw().toBuffer();
      const theirs = await sharp(source).resize(w, h, { kernel: 'lanczos3', fit: 'fill' }).removeAlpha().raw().toBuffer();
      let diff = 0;
      for (let i = 0; i < ours.length; i++) diff += Math.abs(ours[i] - theirs[i]);
      expect(diff / ours.length, `${slug} @${k}x`).toBeLessThan(4);
    }
  });

  it('the other six keep their grayscale captures', async () => {
    for (const slug of ['agent-blueprint', 'agent-triforge', 'pm-operating-system', 'concept-sandbox', 'pmax-performance-pack', 'awesome-agents-and-apps'])
      expect(await colour(`${SHOTS}/${slug}@2x.webp`), slug).toBeLessThan(0.001);
  });
});
