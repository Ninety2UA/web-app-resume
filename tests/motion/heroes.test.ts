// The Projects and Collaboration hero loops, on their real markup (Astro's container renders each component into a JSDOM
// page; tests/motion/harness.ts drives the frames, the share on screen and the media queries). JSDOM has no layout, so these prove when and what each scene draws, not where; the built
// browser checks (heroes.built.test.ts) cover the positions and the real frame loop.
// @vitest-environment node
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import CollabScreen from '../../src/components/collaboration/HeroScreen.astro';
import { initHeroSwitch, TOOK_OVER_EVENT } from '../../src/components/collaboration/hero-switch';
import ProjectsScreen from '../../src/components/projects/HeroScreen.astro';
import { mountCollabHero } from '../../src/motion/scenes/collab-hero';
import { mountProjectsHero } from '../../src/motion/scenes/projects-hero';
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
