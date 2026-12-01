// "Audit, build, operate" on Home in motion, on its real markup in a JSDOM page (harness.ts) with a clock the test turns
// by hand. The times are the approved 18 s film's (ruling 150b). Where the job sits on the drawing is checked in real
// browsers (method.built.test.ts).
// @vitest-environment node
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import Method from '../../src/components/home/Method.astro';
import type { Clock, Tick } from '../../src/motion/clock';
import { LOOP, mountMethod } from '../../src/motion/scenes/method';
import { stage, style, wait } from './harness';

let markup = '';
beforeAll(async () => {
  markup = await (await AstroContainer.create()).renderToString(Method);
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
});
afterEach(() => {
  vi.useRealTimers();
});

const STEP = 0.05;

async function page({ reduce = false } = {}) {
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
  const body = s.doc.querySelector('.home-method__body')!;
  const before = body.outerHTML;
  mountMethod(body, { win: s.win, clock });
  await wait(0.1);
  const at = (over: Element, i: number) => {
    const el = over.children[i];
    const [x, y, size] = (style(el, 'transform').match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
    return { x, y, size, shown: Number(style(el, 'opacity')) };
  };
  return {
    ...s,
    body,
    before,
    clock,
    markup: () => body.outerHTML.replaceAll(' style=""', ''),
    turn(seconds: number) {
      for (let i = 0; i < Math.round(seconds / STEP); i++) for (const tick of [...ticks]) tick(STEP);
    },
    /** What shows on one drawing: the check's frame, Build's second part and the job. */
    parts(which: 'across' | 'down' = 'across') {
      const over = body.querySelector(`.home-method__over.home-method__drawing--${which}`)!;
      return { frame: at(over, 0), part: at(over, 1), job: at(over, 2), closed: Number(style(over.children[0], 'stroke-dashoffset')) };
    },
    inks: () => [...body.querySelectorAll('.home-method__ink')].map((ink) => Number(style(ink, 'opacity'))),
    async reduce(on: boolean) {
      reduced = on;
      told.forEach((cb) => cb());
      await wait(0.1);
    },
  };
}

describe('"Audit, build, operate" in motion', () => {
  it('adds nothing until it first plays, then only hidden copies over the drawing, none showing at the start', async () => {
    const p = await page();
    expect(p.markup()).toBe(p.before);
    p.show(p.body, 1);
    expect(p.markup()).toBe(p.before);
    p.turn(STEP);
    expect(p.parts()).toMatchObject({ frame: { shown: 0 }, part: { shown: 0 }, job: { shown: 0 } });
    expect(p.inks()).toEqual([0, 0, 0]);
    const overs = [...p.body.querySelectorAll('.home-method__over')];
    expect(overs.map((o) => [o.getAttribute('viewBox'), o.getAttribute('aria-hidden')])).toEqual([['0 0 1024 168', 'true'], ['0 0 40 428', 'true']]);
    const inks = [...p.body.querySelectorAll('.home-method__ink')];
    expect(inks.map((i) => [i.textContent, i.getAttribute('aria-hidden')])).toEqual([['1 to 2 weeks', 'true'], ['3 to 8 weeks', 'true'], ['Monthly', 'true']]);
    // without them, the markup is the still's
    for (const el of p.body.querySelectorAll('[data-method-added]')) el.remove();
    expect(p.markup()).toBe(p.before);
  });

  it('plays only from 15% on screen in a shown tab, and carries on where it was', async () => {
    const p = await page();
    expect(p.clock.running).toBe(false);
    p.show(p.body, 0.14);
    expect(p.clock.running).toBe(false);
    p.show(p.body, 0.15);
    p.turn(2);
    const { job } = p.parts();
    expect(job.shown).toBe(1);
    p.show(p.body, 0);
    expect(p.clock.running).toBe(false);
    p.show(p.body, 1);
    p.tab(false);
    expect(p.clock.running).toBe(false);
    p.tab(true);
    expect(p.clock.running).toBe(true);
    expect(p.parts().job).toEqual(job);
  });

  // [seconds in, the job, whether a check's frame shows, whether the second part shows]
  it.each([
    [1.15, { x: 44, y: 84, size: 1 }, false, false],
    [1.6, { x: 44, y: 84, size: 1 }, true, false],
    [3.0, { x: 108, y: 84, size: 1 }, true, false],
    [4.35, { x: 172, y: 84, size: 1 }, true, false],
    [5.35, { x: 236, y: 84, size: 1 }, false, false],
    [6.9, { x: 394, y: 34, size: 0.7143 }, false, true],
    [10.25, { x: 718, y: 84, size: 0.7143 }, false, true],
    [10.85, { x: 718, y: 84, size: 1 }, false, false],
    [11.75, { x: 800, y: 84, size: 1 }, false, false],
    [13.7, { x: 872, y: 156, size: 1 }, false, false],
    [15.65, { x: 944, y: 84, size: 1 }, false, false],
  ])('at %s s the job is where the film has it', async (t, job, checked, second) => {
    const p = await page();
    p.show(p.body, 1);
    p.turn(t);
    const now = p.parts();
    expect([now.job.x, now.job.y].map((v) => Math.round(v))).toEqual([job.x, job.y]);
    expect(now.job.size).toBeCloseTo(job.size, 3);
    expect(now.frame.shown > 0).toBe(checked);
    expect(now.part.shown > 0).toBe(second);
  });

  it('a check closes its frame round the job, on the phone too', async () => {
    const p = await page();
    p.show(p.body, 1);
    p.turn(1.15);
    expect(p.parts().closed).toBe(96);
    expect(p.parts('down').closed).toBe(80);
    p.turn(0.5);
    expect(p.parts().closed).toBe(0);
    expect(p.parts('down').closed).toBe(0);
    expect(p.parts('down').frame).toMatchObject({ x: 20, y: 20, shown: 1 });
  });

  it('each stage has its time in ink while the job is there', async () => {
    const p = await page();
    p.show(p.body, 1);
    const seen = [1.4, 5, 6.6, 4.5].map((more) => {
      p.turn(more);
      return p.inks();
    });
    expect(seen).toEqual([[1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, 0]]);
  });

  it('a round is 18 s and the next one is the same; nothing shows through the rest between them', async () => {
    expect(LOOP).toBe(18);
    const p = await page();
    p.show(p.body, 1);
    p.turn(7);
    const first = [p.parts(), p.parts('down'), p.inks()];
    p.turn(9.6);
    for (let t = 16.6; t < 18.3; t += 0.1) {
      for (const which of ['across', 'down'] as const) expect(p.parts(which)).toMatchObject({ frame: { shown: 0 }, part: { shown: 0 }, job: { shown: 0 } });
      p.turn(0.1);
    }
    p.turn(25 - 18.3);
    expect([p.parts(), p.parts('down'), p.inks()]).toEqual(first);
  });

  it('only transform, opacity and stroke-dashoffset are ever written', async () => {
    const p = await page();
    p.show(p.body, 1);
    const written = new Set<string>();
    for (let t = 0; t < LOOP; t += 0.5) {
      p.turn(0.5);
      for (const el of p.body.querySelectorAll<HTMLElement>('[style]')) for (const name of Array.from(el.style)) written.add(name);
    }
    expect([...written].sort()).toEqual(['opacity', 'stroke-dashoffset', 'transform']);
  });

  it('with reduced motion nothing is added; switched on mid-round, the still is back, and off again starts a new round', async () => {
    const still = await page({ reduce: true });
    expect(still.markup()).toBe(still.before);
    expect(still.clock.running).toBe(false);

    const p = await page();
    p.show(p.body, 1);
    p.turn(8);
    const at = p.parts();
    await p.reduce(true);
    expect(p.markup()).toBe(p.before);
    expect(p.clock.running).toBe(false);
    await p.reduce(false);
    expect(p.markup()).toBe(p.before);
    p.turn(8);
    expect(p.body.querySelectorAll('[data-method-added]')).toHaveLength(5);
    expect(p.parts()).toEqual(at);
  });
});
