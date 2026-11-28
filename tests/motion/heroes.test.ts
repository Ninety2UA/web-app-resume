// The Projects and Collaboration hero loops and the Collaboration page's system drawing, on their real markup (Astro's
// container renders each component into a JSDOM page; tests/motion/harness.ts drives the frames, the share on screen
// and the media queries). JSDOM has no layout, so these prove when and what each scene draws, not where; the built
// browser checks (heroes.built.test.ts) cover the positions and the real frame loop.
// @vitest-environment node
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import CollabScreen from '../../src/components/collaboration/HeroScreen.astro';
import SystemDrawing from '../../src/components/collaboration/SystemDrawing.astro';
import { initHeroSwitch, TOOK_OVER_EVENT } from '../../src/components/collaboration/hero-switch';
import ProjectsScreen from '../../src/components/projects/HeroScreen.astro';
import { mountCollabHero } from '../../src/motion/scenes/collab-hero';
import { mountProjectsHero } from '../../src/motion/scenes/projects-hero';
import { DRAW_END, ROUND_END, mountSystemDrawing } from '../../src/motion/scenes/system-drawing';
import { stage, style, wait, type Stage } from './harness';

let container: AstroContainer;
beforeAll(async () => {
  container = await AstroContainer.create();
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Every inline style a scene may have written under `root`. */
const written = (root: Element) => [...root.querySelectorAll<HTMLElement>('*')].filter((el) => el.getAttribute('style')?.length).length;

describe('the Projects hero', () => {
  let markup = '';
  beforeAll(async () => {
    markup = await container.renderToString(ProjectsScreen);
  });
  const parts = (s: Stage) => {
    const q = (sel: string) => s.doc.querySelector<HTMLElement>(sel)!;
    return {
      root: q('[data-scene="projects"]'),
      win: q('[data-scene-window="browser"]'),
      agent: q('[data-scene-agent]'),
      blueprint: q('[data-scene-icon="agent-blueprint"] [data-scene-selected]'),
      triforge: q('[data-scene-icon="agent-triforge"] [data-scene-selected]'),
    };
  };

  it('with reduced motion keeps its designed still and requests no animation frame', async () => {
    const s = await stage(markup, { reduce: true });
    const p = parts(s);
    const before = written(p.root);
    mountProjectsHero(p.root, { win: s.win });
    s.show(p.root, 1);
    await wait(3);
    expect(s.raf).not.toHaveBeenCalled();
    expect(written(p.root)).toBe(before);
  });

  it('starts from its still and loops: the Agent minimizes the window, goes over Agent Blueprint and opens Agent Triforge again', async () => {
    const s = await stage(markup);
    const p = parts(s);
    mountProjectsHero(p.root, { win: s.win });
    s.show(p.root, 1);
    await wait(0.1);
    // the first frame is the still: the window open, Agent Triforge selected
    expect(style(p.win, 'visibility')).toBe('visible');
    expect(style(p.win, 'opacity')).toBe('1');
    expect(style(p.triforge, 'opacity')).toBe('1');
    expect(style(p.blueprint, 'opacity')).toBe('0');
    // the film's 7.40 s: minimized, the selection let go
    await wait(3.2);
    expect(style(p.win, 'visibility')).toBe('hidden');
    expect(style(p.triforge, 'opacity')).toBe('0');
    // the next loop's 1.60 s: Agent Blueprint selected on the way
    await wait(9.6 - 7.5 + 1.6);
    expect(style(p.blueprint, 'opacity')).toBe('1');
    // its 3.00 s: Agent Triforge open again
    await wait(1.4);
    expect(style(p.win, 'visibility')).toBe('visible');
    expect(style(p.triforge, 'opacity')).toBe('1');
    expect(style(p.agent, 'transform')).toMatch(/^translate3d\(/);
  });

  it('advances no frames while under 15% on screen', async () => {
    const s = await stage(markup);
    const p = parts(s);
    const handle = mountProjectsHero(p.root, { win: s.win });
    s.show(p.root, 0.1);
    await wait(4);
    expect(handle.time).toBeCloseTo(4.2, 5);
    expect(style(p.win, 'visibility')).toBe('visible');
  });
});

describe('the Collaboration hero', () => {
  let markup = '';
  beforeAll(async () => {
    markup = `<div data-computer>${await container.renderToString(CollabScreen)}</div>`;
  });
  const parts = (s: Stage) => {
    const q = (sel: string) => s.doc.querySelector<HTMLElement>(sel)!;
    return {
      root: q('[data-scene="collaboration"]'),
      computer: q('[data-computer]'),
      win: q('[data-collab-window]'),
      thumb: q('[data-collab-switch-thumb]'),
      book: q('[data-collab-action="book"]'),
      resume: q('[data-collab-action="resume"]'),
      agent: q('[data-collab-agent]'),
      team: q('[data-collab-switch-option="team"]'),
    };
  };

  it('with reduced motion keeps its designed still and requests no animation frame', async () => {
    const s = await stage(markup, { reduce: true });
    const p = parts(s);
    const before = written(p.root);
    mountCollabHero(p.root, { win: s.win });
    s.show(p.root, 1);
    await wait(3);
    expect(s.raf).not.toHaveBeenCalled();
    expect(written(p.root)).toBe(before);
    expect(p.win.dataset.side).toBe('projects');
  });

  it('loops on the 9.6 s film: to "Join your team" and the team side, then back to Projects', async () => {
    const s = await stage(markup);
    const p = parts(s);
    mountCollabHero(p.root, { win: s.win });
    s.show(p.root, 1);
    await wait(0.1);
    expect(p.win.dataset.side).toBe('projects');
    // the film's 2.60 s: the switch has run, the window shows the team side
    await wait(2.5);
    expect(p.win.dataset.side).toBe('team');
    // the film holds the Projects side's layout (data-film) and shows the team side by transform and opacity
    expect(p.win.hasAttribute('data-film')).toBe(true);
    expect(style(p.resume, 'opacity')).toBe('1');
    expect(style(p.thumb, 'clip-path')).toMatch(/^inset\(/);
    // its 7.00 s: back on Projects
    await wait(4.4);
    expect(p.win.dataset.side).toBe('projects');
    expect(style(p.agent, 'transform')).toMatch(/^translate3d\(/);
  });

  it("the visitor's first press stops the loop synchronously and clears its styles before the side changes", async () => {
    const s = await stage(markup);
    const p = parts(s);
    // JSDOM has no Web Animations; the switch only cancels and starts them
    (s.win.HTMLElement.prototype as unknown as { getAnimations: () => [] }).getAnimations = () => [];
    // and the switch builds its event with the page's CustomEvent
    vi.stubGlobal('CustomEvent', s.win.CustomEvent);
    initHeroSwitch(s.doc);
    const handle = mountCollabHero(p.root, { win: s.win });
    s.show(p.root, 1);
    await wait(2.6);
    expect(p.win.dataset.side).toBe('team');
    // what the switch sees when the event has passed the loop: the page's own still, nothing inline
    let seen: { side?: string; film: boolean; styled: number; live: boolean } = { film: true, styled: -1, live: true };
    s.doc.addEventListener(TOOK_OVER_EVENT, () => {
      seen = {
        side: p.win.dataset.side,
        film: p.win.hasAttribute('data-film'),
        styled: [p.win, p.thumb, p.book, p.resume, ...p.win.querySelectorAll<HTMLElement>('[data-collab-row], [data-collab-side], [data-collab-actions], [data-collab-action]')].filter(
          (el) => el.getAttribute('style')?.length,
        ).length,
        live: handle.live,
      };
    });
    p.team.click();
    expect(seen).toEqual({ side: 'projects', film: false, styled: 0, live: false });
    // the press then shows the visitor's side, and the loop draws no more
    expect(p.win.dataset.side).toBe('team');
    const time = handle.time;
    await wait(3);
    expect(handle.time).toBe(time);
    expect(p.win.dataset.side).toBe('team');
  });

  it('advances no frames while under 15% on screen', async () => {
    const s = await stage(markup);
    const p = parts(s);
    const handle = mountCollabHero(p.root, { win: s.win });
    s.show(p.root, 0.1);
    await wait(3);
    expect(handle.time).toBe(0);
    expect(p.win.dataset.side).toBe('projects');
  });
});

/** A path's length from its d (M, L, H, V and Q, the drawing's commands; a curve counted as its chord). */
function pathLength(d: string): number {
  const tokens = d.match(/[MLHVQ]|-?[\d.]+/g) ?? [];
  let x = 0;
  let y = 0;
  let length = 0;
  let cmd = 'M';
  for (let i = 0; i < tokens.length; ) {
    if (/[MLHVQ]/.test(tokens[i])) cmd = tokens[i++];
    const n = () => Number(tokens[i++]);
    let nx = x;
    let ny = y;
    if (cmd === 'M' || cmd === 'L') [nx, ny] = [n(), n()];
    else if (cmd === 'H') nx = n();
    else if (cmd === 'V') ny = n();
    else if (cmd === 'Q') {
      i += 2;
      [nx, ny] = [n(), n()];
    }
    if (cmd !== 'M') length += Math.hypot(nx - x, ny - y);
    [x, y] = [nx, ny];
  }
  return length;
}

describe('the system drawing', () => {
  let markup = '';
  beforeAll(async () => {
    markup = await container.renderToString(SystemDrawing);
  });
  async function page(options: { reduce?: boolean; desktop?: boolean } = {}) {
    const s = await stage(markup, options);
    const proto = s.win.SVGElement.prototype as unknown as Record<string, unknown>;
    proto.getTotalLength = function (this: Element) {
      return pathLength(this.getAttribute('d') ?? '');
    };
    proto.getPointAtLength = () => ({ x: 0, y: 0 });
    const q = (sel: string) => s.doc.querySelector<HTMLElement>(sel)!;
    const desk = q('[data-s1="desk"]');
    const phone = q('[data-s1="phone"]');
    const pointer = (type: string, pointerType = 'mouse') => {
      const e = new s.win.Event(type);
      Object.defineProperty(e, 'pointerType', { value: pointerType });
      desk.dispatchEvent(e);
    };
    return {
      ...s,
      figure: q('figure'),
      desk,
      phone,
      c1: q('[data-s1="desk"] [data-s1-line="c1"] [data-s1-path]'),
      c8head: q('[data-s1="desk"] [data-s1-line="c8"] [data-s1-head]'),
      chip: q('[data-s1="desk"] [data-s1-chip="1"]'),
      today: q('[data-s1="desk"] [data-s1-today]'),
      phoneC2: q('[data-s1="phone"] [data-s1-line="c2"] [data-s1-path]'),
      pointer,
      tap: () => desk.dispatchEvent(new s.win.Event('click')),
    };
  }
  const round = async (p: Awaited<ReturnType<typeof page>>) => {
    p.show(p.desk, 1);
    await wait(DRAW_END + 0.3);
  };

  it('with reduced motion is the complete still: no draw-in, no pulse, no frame requested', async () => {
    const p = await page({ reduce: true });
    const before = written(p.figure);
    mountSystemDrawing(p.figure, { win: p.win });
    p.show(p.desk, 1);
    p.pointer('pointerenter');
    await wait(1);
    p.tap();
    await wait(2);
    expect(p.raf).not.toHaveBeenCalled();
    expect(written(p.figure)).toBe(before);
  });

  it('waits with its lines hidden until 35% is on screen, draws them in once, then rests', async () => {
    const p = await page();
    const { desk } = mountSystemDrawing(p.figure, { win: p.win });
    await wait(0.1);
    expect(style(p.c1, 'stroke-dashoffset')).not.toBe('');
    expect(Number(style(p.c1, 'stroke-dashoffset'))).toBeCloseTo(45, 1);
    p.show(p.desk, 0.3);
    await wait(1);
    expect(desk.time).toBe(0);
    p.show(p.desk, 0.4);
    await wait(1);
    expect(desk.time).toBeGreaterThan(0.8);
    await wait(DRAW_END);
    expect(desk.time).toBe(DRAW_END);
    expect(style(p.c1, 'stroke-dasharray')).toBe('');
    expect(style(p.c8head, 'opacity')).toBe('1');
    // at rest: no frames asked for
    const calls = p.raf.mock.calls.length;
    await wait(2);
    expect(p.raf.mock.calls.length).toBe(calls);
    // once drawn it stays drawn: below 35% and back never draws it again
    p.show(p.desk, 0.2);
    p.show(p.desk, 1);
    await wait(1);
    expect(desk.time).toBe(DRAW_END);
  });

  it('a pointer that stays 120 ms plays one emerald round, then the drawing rests', async () => {
    const p = await page();
    const { desk } = mountSystemDrawing(p.figure, { win: p.win });
    await round(p);
    p.pointer('pointerenter');
    await wait(0.6);
    expect(Number(style(p.chip, 'opacity'))).toBeGreaterThan(0.5);
    // entering again mid-round neither restarts it nor queues another
    p.pointer('pointerleave');
    p.pointer('pointerenter');
    await wait(0.5);
    const mid = desk.time;
    await wait(ROUND_END);
    // the drawing's time stands still at rest, so the round ends one round after the draw-in did
    expect(desk.time).toBeCloseTo(DRAW_END + ROUND_END, 5);
    expect(desk.time).toBeLessThan(mid + ROUND_END);
    expect(style(p.chip, 'opacity')).toBe('0');
    expect(style(p.today, 'opacity')).toBe('1');
    const calls = p.raf.mock.calls.length;
    await wait(2);
    expect(p.raf.mock.calls.length).toBe(calls);
  });

  it('a pointer passing through in under 120 ms plays nothing, and a touch never starts it by entering', async () => {
    const p = await page();
    const { desk } = mountSystemDrawing(p.figure, { win: p.win });
    await round(p);
    p.pointer('pointerenter');
    await wait(0.04);
    p.pointer('pointerleave');
    p.pointer('pointerenter', 'touch');
    await wait(1);
    expect(desk.time).toBe(DRAW_END);
    // a tap plays it
    p.tap();
    await wait(1);
    expect(desk.time).toBeGreaterThan(DRAW_END + 0.9);
  });

  it('a pointer that arrives during the draw-in plays the round as the lines finish, unless it has left', async () => {
    const p = await page();
    const { desk } = mountSystemDrawing(p.figure, { win: p.win });
    p.show(p.desk, 1);
    await wait(0.5);
    p.pointer('pointerenter');
    await wait(DRAW_END + 1);
    expect(desk.time).toBeGreaterThan(DRAW_END + 0.8);

    const q = await page();
    const other = mountSystemDrawing(q.figure, { win: q.win });
    q.show(q.desk, 1);
    await wait(0.5);
    q.pointer('pointerenter');
    await wait(0.3);
    q.pointer('pointerleave');
    await wait(DRAW_END + 1);
    expect(other.desk.time).toBe(DRAW_END);
  });

  it('the phone drawing draws in on its own geometry at 35%, and a tap plays one round (ruling 11)', async () => {
    const p = await page({ desktop: false });
    const { phone } = mountSystemDrawing(p.figure, { win: p.win });
    await wait(0.1);
    expect(style(p.phoneC2, 'transform')).toBe('scaleY(0)');
    p.show(p.phone, 0.2);
    await wait(1);
    expect(phone.time).toBe(0);
    p.show(p.phone, 0.5);
    await wait(DRAW_END + 0.5);
    expect(phone.time).toBe(DRAW_END);
    expect(style(p.phoneC2, 'transform')).toBe('none');
    p.phone.dispatchEvent(new p.win.Event('click'));
    await wait(1);
    expect(phone.time).toBeGreaterThan(DRAW_END + 0.5);
    // a second tap during the round neither restarts nor queues it
    p.phone.dispatchEvent(new p.win.Event('click'));
    await wait(ROUND_END);
    expect(phone.time).toBeCloseTo(DRAW_END + ROUND_END, 1);
  });
});
