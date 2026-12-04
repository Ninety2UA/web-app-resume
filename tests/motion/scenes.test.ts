// The motion scenes on real markup: each component is rendered by Astro's container, put in a JSDOM page, and driven
// with vitest's fake timers (the page's requestAnimationFrame runs on the faked setTimeout and performance clock),
// a stubbed IntersectionObserver (the test says how much of a scene is on screen) and a stubbed matchMedia (reduced
// motion, desktop or phone). JSDOM has no layout, so these tests prove when and what a scene draws, not where; the
// built browser checks (motion.built.test.ts) cover positions and the real frame loop.
// @vitest-environment node
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import HeroScreen from '../../src/components/experience/HeroScreen.astro';
import Workstation from '../../src/components/home/Workstation.astro';
import Close from '../../src/components/shell/Close.astro';
import { CLOSE } from '../../src/content/shell';
import { mountScene, type Scene } from '../../src/motion/scene';
import { mountClose } from '../../src/motion/scenes/close';
import { mountExperienceHero } from '../../src/motion/scenes/experience-hero';
import { mountHomeHero } from '../../src/motion/scenes/home-hero';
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
});

describe('a scene on the shared clock', () => {
  /** A scene that records the times it is drawn at. */
  function recorder(end?: number) {
    const times: number[] = [];
    const scene: Scene = { name: 'test', frame: (t) => void times.push(t), still: vi.fn(), end };
    return { scene, times };
  }

  it('with reduced motion draws nothing and requests no animation frame', async () => {
    const s = await stage('<div id="scene"></div>', { reduce: true });
    const root = s.doc.getElementById('scene')!;
    const { scene, times } = recorder();
    mountScene(root, scene, { win: s.win });
    s.show(root, 1);
    await wait(2);
    expect(times).toEqual([]);
    expect(s.raf).not.toHaveBeenCalled();
  });

  it('advances no frames while under 15% of it is on screen, or while the tab is hidden', async () => {
    const s = await stage('<div id="scene"></div>');
    const root = s.doc.getElementById('scene')!;
    const { scene, times } = recorder();
    mountScene(root, scene, { win: s.win });
    s.show(root, 0.1);
    await wait(1);
    // drawn once at its first frame, never moved on
    expect(new Set(times)).toEqual(new Set([0]));
    s.show(root, 0.2);
    await wait(0.5);
    const played = times.at(-1)!;
    expect(played).toBeGreaterThan(0.4);
    s.tab(false);
    const frames = times.length;
    await wait(1);
    expect(times.length).toBe(frames);
    s.tab(true);
    await wait(0.1);
    expect(times.at(-1)!).toBeGreaterThan(played);
    s.show(root, 0.14);
    const before = s.raf.mock.calls.length;
    await wait(1);
    // nothing on screen asks for frames: the clock stops
    expect(s.raf.mock.calls.length - before).toBeLessThanOrEqual(1);
  });

  // Neon, round 28: on a phone turned on its side the open menu covers the whole screen below the header, and the
  // observer reports a screen 0 px tall
  it('a screen covered whole arms nothing: a scene with a higher arming share still waits for it', async () => {
    const s = await stage('<div id="scene"></div>');
    const root = s.doc.getElementById('scene')!;
    const { scene, times } = recorder();
    mountScene(root, scene, { win: s.win, threshold: 0.15, armAt: 0.5 });
    // the menu open over a screen 0 px tall, the scene off it
    s.report(root, 0, 0, 600);
    await wait(0.5);
    // then 20% of it on a whole screen: under its arming share, so it waits
    s.report(root, 0.2, 800, 600);
    await wait(1);
    expect(new Set(times)).toEqual(new Set([0]));
    // half of it on screen arms it
    s.report(root, 0.5, 800, 600);
    await wait(0.5);
    expect(times.at(-1)!).toBeGreaterThan(0.3);
  });

  it('a scene that plays once rests on its end and asks for no more frames', async () => {
    const s = await stage('<div id="scene"></div>');
    const root = s.doc.getElementById('scene')!;
    const { scene, times } = recorder(1.5);
    mountScene(root, scene, { win: s.win });
    s.show(root, 1);
    await wait(3);
    expect(times.at(-1)).toBe(1.5);
    const calls = s.raf.mock.calls.length;
    s.show(root, 0);
    s.show(root, 1);
    await wait(2);
    expect(times.at(-1)).toBe(1.5);
    expect(s.raf.mock.calls.length).toBe(calls);
  });
});

describe('the Home workstation', () => {
  let markup = '';
  beforeAll(async () => {
    markup = await container.renderToString(Workstation, {});
  });
  const parts = (s: Stage) => {
    const root = s.doc.querySelector<HTMLElement>('[data-station]')!;
    return {
      root,
      link: root.querySelector<HTMLElement>('a[data-station-link]')!,
      pointer: root.querySelector('[data-station-pointer]')!,
      triforge: root.querySelector('[data-station-window="triforge"]')!,
      ask: root.querySelector('[data-station-window="ask"]')!,
      answer: root.querySelector('[data-station-answer]')!,
      selected: root.querySelector('[data-app="ask"] [data-station-selected]')!,
    };
  };

  it('is a picture under one empty link: the stage inert and hidden, the link its sibling with the name', async () => {
    const s = await stage(markup);
    const { root, link } = parts(s);
    const stageEl = root.querySelector('.home-station__stage')!;
    expect(stageEl.hasAttribute('inert')).toBe(true);
    expect(stageEl.getAttribute('aria-hidden')).toBe('true');
    expect(link.parentElement).toBe(root);
    expect(link.getAttribute('href')).toBe('#ask');
    expect(link.getAttribute('aria-label')).toBe('Ask about my experience');
    expect(link.childNodes).toHaveLength(0);
  });

  it('with reduced motion keeps its designed still and requests no animation frame', async () => {
    const s = await stage(markup, { reduce: true });
    const { root } = parts(s);
    const still = root.outerHTML;
    mountHomeHero(root, { win: s.win });
    s.show(root, 1);
    await wait(5);
    expect(root.outerHTML).toBe(still);
    expect(s.raf).not.toHaveBeenCalled();
  });

  it('starts at the rest frame and plays the film from L 0: Ask opens out of its icon, then Agent Triforge', async () => {
    const s = await stage(markup);
    const { root, triforge, ask, answer, selected } = parts(s);
    const text = answer.textContent;
    mountHomeHero(root, { win: s.win });
    s.show(root, 1);
    await wait(0.1);
    // the first frames are the rest the markup draws for motion: no window open, no label selected
    expect(style(ask, 'visibility')).toBe('hidden');
    expect(style(triforge, 'visibility')).toBe('hidden');
    expect(style(selected, 'opacity')).toBe('0');
    // the question stays laid out whole (it types by a clip, so typing shifts no layout)
    expect(root.querySelector('[data-station-typed]')!.textContent).toBe('What did you build at Google?');
    // the answer streams word by word, in the film's 26 words, and still reads the same
    expect(answer.querySelectorAll('[data-station-word]')).toHaveLength(26);
    expect(answer.textContent).toBe(text);
    // the loop starts 1.1 s into the page, so at 2.6 s (L 1.5) the Agent has not pressed Ask yet; it opens at L 1.66
    await wait(2.6 - 0.1);
    expect(style(ask, 'visibility')).toBe('hidden');
    await wait(0.45);
    expect(style(ask, 'visibility')).toBe('visible');
    expect(style(selected, 'opacity')).toBe('1');
    expect(style(triforge, 'visibility')).toBe('hidden');
    // Agent Triforge opens at L 9.38
    await wait(9.38 - 1.66);
    expect(style(triforge, 'visibility')).toBe('visible');
  });

  it('advances no frames while under 15% on screen', async () => {
    const s = await stage(markup);
    const { root, pointer, ask } = parts(s);
    mountHomeHero(root, { win: s.win });
    s.show(root, 0.1);
    await wait(0.1);
    const at = style(pointer, 'transform');
    await wait(6);
    expect(style(pointer, 'transform')).toBe(at);
    expect(style(ask, 'visibility')).toBe('hidden');
  });

  it('a click on its link hands control to the visitor: the loop stops and the Agent leaves', async () => {
    const s = await stage(markup);
    const { root, link, pointer } = parts(s);
    mountHomeHero(root, { win: s.win });
    s.show(root, 1);
    await wait(2.5);
    link.dispatchEvent(new s.win.MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(root.hasAttribute('data-station-handed')).toBe(true);
    const at = style(pointer, 'transform');
    const calls = s.raf.mock.calls.length;
    await wait(3);
    expect(style(pointer, 'transform')).toBe(at);
    expect(s.raf.mock.calls.length - calls).toBeLessThanOrEqual(1);
  });
});

describe('the Experience hero', () => {
  let markup = '';
  beforeAll(async () => {
    markup = await container.renderToString(HeroScreen, {});
  });
  const parts = (s: Stage) => {
    const root = s.doc.querySelector<HTMLElement>('[data-scene="experience"]')!;
    return {
      root,
      ask: root.querySelector('[data-scene-window="ask"]')!,
      files: root.querySelector('[data-scene-window="files"]')!,
      lines: [...root.querySelectorAll('[data-scene-line]')],
      askLabel: root.querySelector('[data-scene-icon="ask"] [data-scene-selected]')!,
      googleLabel: root.querySelector('[data-scene-icon="google"] [data-scene-selected]')!,
      prompt: root.querySelector('[data-scene-prompt]')!,
    };
  };

  it('with reduced motion keeps its payoff still and requests no animation frame', async () => {
    const s = await stage(markup, { reduce: true });
    const { root } = parts(s);
    const still = root.outerHTML;
    mountExperienceHero(root, { win: s.win });
    s.show(root, 1);
    await wait(20);
    expect(root.outerHTML).toBe(still);
    expect(s.raf).not.toHaveBeenCalled();
  });

  for (const desktop of [true, false]) {
    it(`${desktop ? 'desktop' : 'phone'}: waits for the view, plays once to its payoff and rests there`, async () => {
      const s = await stage(markup, { desktop });
      const { root, ask, files, lines, askLabel, googleLabel, prompt } = parts(s);
      mountExperienceHero(root, { win: s.win });
      s.show(root, 0);
      await wait(5);
      // off screen it holds its first frame: the desktop at rest, no window open
      expect(style(ask, 'visibility')).toBe('hidden');
      expect(style(files, 'visibility')).toBe('hidden');
      s.show(root, 1);
      await wait(3);
      // the Agent has opened Google in Files
      expect(style(files, 'visibility')).toBe('visible');
      await wait(15);
      // the payoff: Ask open on the whole career, a new prompt, Ask selected, Files closed
      expect(style(ask, 'visibility')).toBe('visible');
      expect(style(ask, 'opacity')).toBe('1');
      expect(style(files, 'visibility')).toBe('hidden');
      expect(lines.map((l) => style(l, 'opacity'))).toEqual(lines.map(() => '1'));
      expect(style(prompt, 'opacity')).toBe('1');
      expect(style(askLabel, 'opacity')).toBe('1');
      expect(style(googleLabel, 'opacity')).toBe('0');
      // and rests: no more frames, nothing changes, and coming back into view does not replay it
      const payoff = root.outerHTML;
      const calls = s.raf.mock.calls.length;
      s.show(root, 0);
      s.show(root, 1);
      await wait(10);
      expect(root.outerHTML).toBe(payoff);
      expect(s.raf.mock.calls.length).toBe(calls);
    });
  }
});

describe('the close', () => {
  const routes = Object.keys(CLOSE.pages) as (keyof typeof CLOSE.pages)[];
  const typed = (word: Element) =>
    [...word.querySelectorAll('[data-close-char]')].filter((c) => style(c, 'opacity') === '1').map((c) => c.textContent).join('');

  it.each(routes)('on %s types the page\'s own words', async (route) => {
    const s = await stage(await container.renderToString(Close, { props: { route } }));
    const close = s.doc.querySelector<HTMLElement>('[data-close]')!;
    const word = close.querySelector('[data-close-word]')!;
    mountClose(close, { win: s.win });
    const band = close.querySelector('.close__band')!;
    expect(s.observed()).toContain(band);
    s.show(band, 1);
    await wait(0.1);
    // it opens on the empty line, the field climbs, then the words type
    expect(typed(word)).toBe('');
    await wait(4);
    expect(typed(word)).toBe(CLOSE.pages[route].words);
    // the words still read whole, for assistive technology and for the page's text
    expect(word.textContent).toBe(CLOSE.pages[route].words);
    // Contact's close has no buttons and no pointer
    expect(close.querySelector('[data-close-pointer]') !== null).toBe(CLOSE.pages[route].buttons.length > 0);
  });

  /** The close on Home, off screen as the page loads, with its desktop ink: ten cells, then the emerald. */
  const opened = async () => {
    const s = await stage(await container.renderToString(Close, { props: { route: '/' } }));
    const close = s.doc.querySelector<HTMLElement>('[data-close]')!;
    const band = close.querySelector<HTMLElement>('.close__band')!;
    const word = close.querySelector('[data-close-word]')!;
    const ink = [...close.querySelectorAll('.close__field--desktop [data-close-ink] rect')];
    mountClose(close, { win: s.win });
    await wait(0.1);
    return { s, band, word, at: (i: number) => Number(style(ink[i], 'opacity')), last: ink.length - 1 };
  };

  it('while the visitor scrolls, waits until half of it is on screen, then plays on while 15% of it is', async () => {
    const { s, band, at, last } = await opened();
    // 3.5 s of scrolling that never rests
    for (let share = 15; share < 50; share++) {
      s.show(band, share / 100);
      await wait(0.1);
    }
    expect(at(0)).toBe(0);
    s.show(band, 0.5);
    await wait(0.6);
    expect(at(0)).toBeGreaterThan(0);
    s.show(band, 0.2);
    await wait(2);
    expect(at(last)).toBe(1);
  });

  it.each([0.15, 0.3, 0.49])('starts where the visitor stops, with %d of it on screen', async (share) => {
    const { s, band, word, at, last } = await opened();
    s.show(band, share);
    // a short rest, then the same beat and climb as at half
    await wait(0.6);
    expect(at(0)).toBe(0);
    await wait(2);
    expect(at(last)).toBe(1);
    await wait(2.6);
    expect(typed(word)).toBe(CLOSE.pages['/'].words);
  });

  it('does not start below 15%, or after a stop the visitor scrolled on from', async () => {
    const { s, band, at } = await opened();
    s.show(band, 0.14);
    await wait(3);
    s.show(band, 0.3);
    await wait(0.2);
    s.show(band, 0.1);
    await wait(3);
    expect(at(0)).toBe(0);
  });

  it('the first climb starts after a beat, takes 1.6 s and ends before the words type', async () => {
    const { s, band, word, at, last } = await opened();
    s.show(band, 1);
    await wait(0.28);
    expect(at(0)).toBe(0);
    await wait(0.2);
    expect(at(0)).toBeGreaterThan(0);
    // 1.38 s in, where the loop's own climb (0.94 s) would long have ended, the emerald has not started
    await wait(0.9);
    expect(at(last)).toBe(0);
    await wait(0.6);
    expect(at(last)).toBe(1);
    expect(typed(word)).toBe('');
    await wait(2.6);
    expect(typed(word)).toBe(CLOSE.pages['/'].words);
  });

  it('every later climb keeps its 0.94 s', async () => {
    const { s, band, at, last } = await opened();
    s.show(band, 1);
    // the second climb starts a loop (9 s) after the point where the first, at its own pace, would have
    const opening = 2.11;
    await wait(opening + 9 - 1.15);
    expect(at(0)).toBeLessThan(0.2);
    await wait(0.4);
    expect(at(0)).toBe(1);
    expect(at(last)).toBe(0);
    await wait(0.58);
    expect(at(last)).toBe(1);
  });

  it('with reduced motion keeps its still and requests no animation frame', async () => {
    const s = await stage(await container.renderToString(Close, { props: { route: '/experience' } }));
    s.win.matchMedia = (query: string) => ({ media: query, matches: query.includes('reduce'), addEventListener() {}, removeEventListener() {} });
    const close = s.doc.querySelector<HTMLElement>('[data-close]')!;
    const still = close.outerHTML;
    mountClose(close, { win: s.win });
    s.show(close.querySelector('.close__band')!, 1);
    await wait(10);
    expect(close.outerHTML).toBe(still);
    expect(s.raf).not.toHaveBeenCalled();
  });
});
