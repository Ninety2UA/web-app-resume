// The close's squares (ruling 153): the wave the click sends out and the light that follows the mouse, on the close's
// real markup in a JSDOM page. JSDOM has no layout, so the band and the button get their drawn places (the 1440 px
// picture) and the clock is a set of ticks the test turns by hand. Real browsers and real mice: close-lights.built.test.ts.
// @vitest-environment node
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import Close from '../../src/components/shell/Close.astro';
import { desktopField, lightSlots, phoneField } from '../../src/components/shell/close-field';
import { CLOSE } from '../../src/content/shell';
import { closeScene, mountClose } from '../../src/motion/scenes/close';
import { WAVE, WAVE_LENGTH } from '../../src/motion/scenes/close-lights';
import { stage, style, wait } from './harness';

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

type Route = keyof typeof CLOSE.pages;
const routes = Object.keys(CLOSE.pages) as Route[];
const px = (el: Element, name: string) => Number(el.getAttribute(name));
const opacity = (el: Element) => Number(style(el, 'opacity') || 0);

/** A page's close at scale `k` with its top left at (16, 200), its scene and the ticks on the clock it was given. */
async function open(route: Route = '/', { desktop = true, k = 1 } = {}) {
  const s = await stage(await container.renderToString(Close, { props: { route } }), { desktop });
  const section = s.doc.querySelector<HTMLElement>('[data-close]')!;
  const band = section.querySelector<HTMLElement>('.close__band')!;
  const size = desktop ? { w: 1408, h: 512 } : { w: 358, h: 486 };
  const place = (el: Element | null, x: number, y: number, w: number, h: number) => {
    if (el) for (const [name, value] of Object.entries({ offsetLeft: x, offsetTop: y, offsetWidth: w, offsetHeight: h })) Object.defineProperty(el, name, { configurable: true, value });
  };
  place(band, 0, 0, size.w, size.h);
  place(section.querySelector('.close__button'), 582, 303, 122, 48);
  place(section.querySelector('[data-close-word]'), 379, 133, 650, 171);
  band.getBoundingClientRect = () => ({ left: 16, top: 200, width: size.w * k, height: size.h * k }) as DOMRect;
  const still = section.outerHTML;
  const ticks = new Set<(dt: number) => void>();
  const clock = { add: (t: (dt: number) => void) => void ticks.add(t), remove: (t: (dt: number) => void) => void ticks.delete(t), get running() { return ticks.size > 0; } };
  const scene = closeScene(section, { clock });
  const measured = () => {
    scene.prepare!();
    scene.measure!();
    s.show(band, 1);
    return { lights: [...section.querySelectorAll('.close__light')], edges: [...section.querySelectorAll('.close__edge')], rings: [...section.querySelectorAll('.close__near')] };
  };
  /** Moves the mouse to a place in the band, over `target`. */
  const move = (x: number, y: number, { target = band as Element, type = 'mouse' } = {}) => {
    const event = new s.win.MouseEvent('pointermove', { bubbles: true, clientX: 16 + x * k, clientY: 200 + y * k });
    Object.defineProperty(event, 'pointerType', { value: type });
    target.dispatchEvent(event);
  };
  const turn = (dt = 1 / 60) => [...ticks].forEach((t) => t(dt));
  return { ...s, section, band, scene, still, ticks, measured, move, turn };
}

/** The light whose slot's middle is at (x, y). */
const lightAt = (lights: Element[], x: number, y: number) => lights.find((l) => px(l, 'x') + 24 === x && px(l, 'y') + 24 === y)!;
const ringed = (rings: Element[]) => rings.filter((r) => opacity(r) === 1).map((r) => r.getAttribute('transform'));

describe('the slots that can light up', () => {
  it('are every slot outside the words on desktop, the 88 drawn ones and the 16 empty ones among them', () => {
    const { cell, cells } = lightSlots(true);
    const keys = new Set(cells.map(String));
    expect([cell, cells.length, keys.size]).toEqual([48, 104, 104]);
    const field = desktopField();
    expect(field.outlines.length).toBe(88);
    for (const c of [...field.outlines, ...field.ink, field.emerald]) expect(keys.has(`${c.x},${c.y}`)).toBe(true);
    // the words' box with its 16 px of clear space stays empty
    for (const [x, y] of cells) expect(x + 48 < 344.3 || x > 1063.7 || y + 48 < 80 || y > 431).toBe(true);
  });

  it('are the three rows above and below the words on the phone', () => {
    const { cell, cells } = lightSlots(false);
    const keys = new Set(cells.map(String));
    expect([cell, cells.length, keys.size]).toEqual([24, 66, 66]);
    const field = phoneField();
    for (const c of [...field.outlines, ...field.ink, field.emerald]) expect(keys.has(`${c.x},${c.y}`)).toBe(true);
    for (const [, y] of cells) expect(y + 24 <= 95 || y >= 391).toBe(true);
  });
});

describe('the wave', () => {
  it.each(routes.flatMap((route) => [[route, true], [route, false]] as const))(
    'on %s (desktop: %s) starts with the click, spreads outward and ends before the Agent leaves',
    async (route, desktop) => {
      const { scene, section, measured } = await open(route, { desktop });
      const { lights, edges } = measured();
      const pages = CLOSE.pages[route];
      const shift = (pages.words.length - 11) * (1.4 / 11);
      const buttons = pages.buttons.length > 0;
      // the button is fully down 0.075 s after the click at 3.62 s; Contact's wave follows its last character (1.75 s)
      const start = (buttons ? 3.695 : 1.75 + 0.3) + shift;
      const from = buttons ? [643, 327] : [704, 218.5];
      const emerald = section.querySelector(`.close__field--${desktop ? 'desktop' : 'phone'} .close__emerald`)!;
      const answer = section.querySelector('.close__answer')!;
      const half = desktop ? 24 : 12;
      const far = (l: Element) => Math.hypot(px(l, 'x') + half - from[0], px(l, 'y') + half - from[1]);
      const first = new Map<Element, number>();
      const most = new Map<Element, number>();
      const answered: number[] = [];
      const drawn: number[] = [];
      for (let i = 0; i < 9 * 200 + shift * 200; i++) {
        const t = i / 200;
        scene.frame(t);
        for (const l of lights) {
          const v = opacity(l);
          if (v > 0 && !first.has(l)) first.set(l, t);
          most.set(l, Math.max(most.get(l) ?? 0, v));
        }
        if (opacity(answer) > 0) answered.push(t);
        if ([...lights, ...edges, answer].some((el) => opacity(el) > 0)) drawn.push(t);
      }
      expect(drawn[0]).toBeGreaterThan(start);
      expect(drawn[0]).toBeLessThan(start + 0.02);
      expect(drawn.at(-1)).toBeLessThan(start + WAVE_LENGTH + 0.001);
      expect(drawn.at(-1)).toBeGreaterThan(start + WAVE_LENGTH - 0.05);
      // the pointer leaves at 6.3 s, and Contact's words clear at 7.35
      expect(start + WAVE_LENGTH).toBeLessThan((buttons ? 6.3 : 7.35) + shift);
      // every square fills, a nearer one never after a farther one, and the far ones darkest
      const order = [...lights].sort((a, b) => far(a) - far(b));
      expect(order.every((l) => first.has(l))).toBe(true);
      for (let i = 1; i < order.length; i++) expect(first.get(order[i])!).toBeGreaterThanOrEqual(first.get(order[i - 1])!);
      expect(most.get(order[0])!).toBeCloseTo(WAVE.NEAR * 0.42, 1);
      expect(most.get(order.at(-1)!)!).toBeCloseTo(WAVE.FAR * 0.42, 1);
      // the emerald square answers last, with its ring round it
      expect(answered[0]).toBeGreaterThan(first.get(order.at(-1)!)!);
      const out = desktop ? 5 : 3;
      expect(px(answer, 'x')).toBe(px(emerald, 'x') - out);
      expect(px(answer, 'width')).toBe(px(emerald, 'width') + 2 * out);
    },
    20_000,
  );

  it('plays in every later loop too, but not in the opening that waits for the visitor', async () => {
    const { scene, section, band, measured, win } = await open();
    // below the screen as the page loads: the opening starts at 6.89 s
    band.getBoundingClientRect = () => ({ left: 16, top: 5000, bottom: 5512, width: 1408, height: 512 }) as DOMRect;
    Object.defineProperty(win, 'innerHeight', { configurable: true, value: 900 });
    const { lights } = measured();
    expect(scene.start!()).toBeCloseTo(6.89, 5);
    const lit: number[] = [];
    for (let t = 6.89; t < 24; t += 0.02) {
      scene.frame(t);
      if (lights.some((l) => opacity(l) > 0)) lit.push(t);
    }
    expect(lit[0]).toBeGreaterThan(9 + 3.695);
    expect(lit[0]).toBeLessThan(9 + 3.74);
    expect(lit.some((t) => t > 18 + 3.695 && t < 18 + 5.5)).toBe(true);
    expect(lit.filter((t) => t > 9 + 6.1 && t < 18 + 3.69)).toEqual([]);
    expect(section.querySelectorAll('.close__lights, .close__rings').length).toBe(2);
  });
});

describe('the mouse', () => {
  it.each([1, 0.8889, 0.7111])('outlines the square closest to it at scale %d, on the next frame', async (k) => {
    const { measured, move, turn } = await open('/', { k });
    const { lights, rings } = measured();
    for (const [x, y, cx, cy] of [[100, 60, 96, 32], [300, 250, 288, 224], [1390, 500, 1376, 480], [700, 20, 672, 32], [1380, 10, 1376, 32]]) {
      move(x, y);
      turn();
      // the one before may still be at full strength on the first frame after a rest
      turn();
      expect(ringed(rings), `${x}, ${y}`).toEqual([`translate(${cx} ${cy})`]);
      expect(opacity(lightAt(lights, cx, cy))).toBe(0.42);
    }
  });

  it('is darkest at the closest square, thins out over 208 px, and draws nothing beyond', async () => {
    const { measured, move, turn } = await open();
    const { lights } = measured();
    move(96, 224);
    turn();
    const far = (l: Element) => Math.hypot(px(l, 'x') + 24 - 96, px(l, 'y') + 24 - 224);
    const order = [...lights].sort((a, b) => far(a) - far(b));
    for (let i = 1; i < order.length; i++) expect(opacity(order[i])).toBeLessThanOrEqual(opacity(order[i - 1]));
    expect(order.filter((l) => far(l) < 190).every((l) => opacity(l) > 0)).toBe(true);
    expect(order.filter((l) => far(l) >= 208).every((l) => opacity(l) === 0)).toBe(true);
    expect(opacity(order.find((l) => far(l) === 64)!)).toBeCloseTo((1 - 64 / 208) ** 1.5 * 0.42, 2);
  });

  it('lights every square a fast move crosses, then fades in 0.6 s and leaves the clock', async () => {
    const { measured, move, turn, ticks, section, win } = await open();
    const { lights, rings } = measured();
    expect(ticks.size).toBe(0);
    move(30, 32);
    turn();
    // 1,300 px in one event
    move(1330, 32);
    turn();
    for (const l of lights.filter((l) => px(l, 'y') === 8 && px(l, 'x') < 1300)) expect(opacity(l), l.getAttribute('x')!).toBeGreaterThan(0.12);
    expect(ticks.size).toBe(1);
    section.ownerDocument.documentElement.dispatchEvent(new win.Event('pointerleave'));
    turn(0.3);
    expect(lights.some((l) => opacity(l) > 0)).toBe(true);
    for (let i = 0; i < 5; i++) turn(0.1);
    expect([...lights, ...rings].filter((el) => opacity(el) > 0)).toEqual([]);
    turn();
    expect(ticks.size).toBe(0);
  });

  it('rests: a still pointer keeps its light and the clock goes idle', async () => {
    const { measured, move, turn, ticks } = await open();
    const { lights } = measured();
    move(100, 60);
    for (let i = 0; i < 60; i++) turn();
    expect(ticks.size).toBe(0);
    expect(lights.some((l) => opacity(l) > 0)).toBe(true);
  });

  it('never adds to the wave: each square shows the larger of the two', async () => {
    const at = 4.7;
    const read = (lights: Element[]) => lights.map(opacity);
    const alone = await open();
    const waveLights = alone.measured().lights;
    alone.scene.frame(at);
    const wave = read(waveLights);
    const mouse = await open();
    const mouseLights = mouse.measured().lights;
    mouse.move(160, 160);
    mouse.turn();
    const pointer = read(mouseLights);
    const both = await open();
    const bothLights = both.measured().lights;
    both.move(160, 160);
    both.turn();
    both.scene.frame(at);
    // on some squares the wave is stronger and on others the mouse
    expect(wave.filter((v, i) => v > pointer[i] && pointer[i] > 0).length).toBeGreaterThan(3);
    expect(wave.filter((v, i) => v < pointer[i] && v > 0).length).toBeGreaterThan(3);
    read(bothLights).forEach((v, i) => expect(v).toBeCloseTo(Math.max(wave[i], pointer[i]), 2));
  });

  it('answers nothing over a link or a button, for a touch, or on the phone', async () => {
    const desk = await open();
    const { lights, rings } = desk.measured();
    const book = desk.section.querySelector('.close__button')!;
    desk.move(643, 300, { target: book });
    desk.turn();
    expect([...lights, ...rings].filter((el) => opacity(el) > 0)).toEqual([]);
    desk.move(96, 96, { type: 'touch' });
    desk.turn();
    expect([...lights, ...rings].filter((el) => opacity(el) > 0)).toEqual([]);

    const phone = await open('/', { desktop: false });
    const added = vi.spyOn(phone.win, 'addEventListener');
    const drawn = phone.measured();
    expect([drawn.lights.length, drawn.rings.length]).toEqual([66, 0]);
    phone.move(20, 20);
    phone.turn();
    expect([added.mock.calls.length, phone.ticks.size]).toEqual([0, 0]);
    expect(drawn.lights.every((l) => opacity(l) === 0)).toBe(true);
  });

  it('changes only opacity and transforms from frame to frame', async () => {
    const { measured, scene, section, move, turn, win } = await open();
    measured();
    const records: { target: Element; attributeName: string | null; type: string }[] = [];
    const watch = new win.MutationObserver((list: typeof records) => records.push(...list));
    watch.observe(section, { subtree: true, attributes: true, childList: true });
    for (let i = 0; i < 60; i++) {
      scene.frame(3.6 + i * 0.04);
      move(40 + i * 22, 30 + (i % 9) * 50);
      turn();
    }
    records.push(...watch.takeRecords());
    const ours = records.filter((r) => r.target.closest('.close__lights, .close__rings'));
    expect(ours.length).toBeGreaterThan(100);
    expect(new Set(ours.map((r) => `${r.type} ${r.attributeName}`))).toEqual(new Set(['attributes style', 'attributes transform']));
    const properties = new Set(ours.flatMap((r) => [...(r.target as HTMLElement).style]));
    expect([...properties].sort()).toEqual(['opacity', 'transform']);
  });
});

describe('off screen, hidden and reduced', () => {
  const HEARD = ['pointermove', 'pointerdown', 'wheel', 'scroll', 'resize', 'blur'];
  const names = (spy: { mock: { calls: unknown[][] } }) => spy.mock.calls.map((call) => call[0]);

  it('listens only while some of the band is on screen, and puts the light out as it leaves', async () => {
    const { measured, move, turn, ticks, show, band, win } = await open();
    const on = vi.spyOn(win, 'addEventListener');
    const off = vi.spyOn(win, 'removeEventListener');
    const { lights, rings } = measured();
    expect(names(on)).toEqual(HEARD);
    move(96, 96);
    turn();
    expect(lights.some((l) => opacity(l) > 0)).toBe(true);
    show(band, 0);
    expect(names(off)).toEqual(HEARD);
    expect([...lights, ...rings].filter((el) => opacity(el) > 0)).toEqual([]);
    expect(ticks.size).toBe(0);
    move(200, 96);
    expect(ticks.size).toBe(0);
  });

  it('in a hidden tab puts the light out and leaves the clock', async () => {
    const { measured, move, turn, ticks, tab } = await open();
    const { lights, rings } = measured();
    move(96, 96);
    turn();
    expect(ticks.size).toBe(1);
    tab(false);
    expect(ticks.size).toBe(0);
    expect([...lights, ...rings].filter((el) => opacity(el) > 0)).toEqual([]);
    tab(true);
    move(96, 96);
    turn();
    expect(lights.some((l) => opacity(l) > 0)).toBe(true);
  });

  it('keeps the wave as it is when the mouse goes dark', async () => {
    const { measured, scene, move, turn, tab } = await open();
    const { lights } = measured();
    scene.frame(4.7);
    const wave = lights.map(opacity);
    move(96, 96);
    turn();
    expect(lights.map(opacity)).not.toEqual(wave);
    tab(false);
    expect(lights.map(opacity)).toEqual(wave);
  });

  it('switching reduced motion on mid-play takes everything away, and off builds it again', async () => {
    const s = await stage(await container.renderToString(Close, { props: { route: '/' } }));
    let reduce = false;
    const heard: (() => void)[] = [];
    s.win.matchMedia = (query: string) => ({
      media: query,
      get matches() {
        return query.includes('reduce') ? reduce : query.includes('min-width');
      },
      addEventListener: (_: string, run: () => void) => void (query.includes('reduce') && heard.push(run)),
      removeEventListener() {},
    });
    const section = s.doc.querySelector<HTMLElement>('[data-close]')!;
    const band = section.querySelector<HTMLElement>('.close__band')!;
    mountClose(section, { win: s.win });
    await wait(0.1);
    s.show(band, 1);
    await wait(2.11 + 4.2);
    const built = () => section.querySelectorAll('.close__light, .close__edge, .close__near, .close__answer, .close__lift').length;
    expect([...section.querySelectorAll('.close__light')].some((l) => opacity(l) > 0)).toBe(true);
    expect(built()).toBe(104 * 2 + 4 + 2);
    const off = vi.spyOn(s.win, 'removeEventListener');
    reduce = true;
    heard.forEach((run) => run());
    expect(section.querySelectorAll('.close__lights, .close__rings').length).toBe(0);
    expect(names(off)).toEqual(HEARD);
    // the observer's last word cannot switch the listening on again
    const on = vi.spyOn(s.win, 'addEventListener');
    s.show(band, 1);
    expect(on).not.toHaveBeenCalled();
    reduce = false;
    heard.forEach((run) => run());
    await wait(0.1);
    expect(built()).toBe(104 * 2 + 4 + 2);
  });

  it('switching between the desktop and the phone layout builds the other one', async () => {
    const { scene, section, measured, win } = await open();
    const off = vi.spyOn(win, 'removeEventListener');
    measured();
    win.matchMedia = (query: string) => ({ media: query, matches: false, addEventListener() {}, removeEventListener() {} });
    scene.measure!();
    expect(section.querySelectorAll('.close__field--desktop .close__light').length).toBe(0);
    expect(section.querySelectorAll('.close__field--phone .close__light').length).toBe(66);
    expect(section.querySelectorAll('.close__near').length).toBe(0);
    expect(names(off)).toEqual(HEARD);
  });
});

it('none of it is in the markup of any page', async () => {
  for (const route of routes) {
    const html = await container.renderToString(Close, { props: { route } });
    expect(html).not.toMatch(/close__(light|edge|near|answer|lift|rings)/);
    expect(html).not.toMatch(/\sstyle=/);
  }
});
