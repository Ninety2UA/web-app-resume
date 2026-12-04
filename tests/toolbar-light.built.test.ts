// The light on the "Ask your AI about me" toolbar on the built site (.vercel/output/static; run the build first), in
// real browsers (Playwright; Firefox and WebKit where they are installed) with real mouse, key and tap input and a
// motion clock the test turns by hand (toolbar-light.ts, ruling 152a):
// - Home's toolbar, and no other, gets the lap once as the page opens, and only while it can be seen;
// - one frame goes to the icon under the pointer, from icon to icon, and fades when it leaves; so do a key and a tap;
// - the mouse's frame is filled, and an icon is white exactly where the fill covers it; a key's and a tap's are not;
// - the lap gives way as soon as someone uses the toolbar, also before its script arrives, and a focused icon has one
//   outline, never two or none;
// - a copy closes the line for as long as "Prompt copied" shows, and a refused copy shows none;
// - every press still reaches its own icon, and with reduced motion nothing travels;
// - a Blog post's toolbar, which has no Copy button, does the same (from a build with one post, build-site.ts).
// Playwright's WebKit can report the mouse in the wrong place, so a mouse test there tries again on a fresh page when the
// page did not get the mouse where the test put it (learnings/2026-11-29-playwright-webkit-can-misplace-a-press.md).
// @vitest-environment node
import { execSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildSite, FIXTURE_POSTS, removeBuilds } from './build-site';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const STATIC = `${ROOT}/.vercel/output/static/`;
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2',
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

function loadPlaywright() {
  try {
    return createRequire(`${ROOT}/package.json`)('playwright');
  } catch {
    return createRequire(`${execSync('npm root -g', { encoding: 'utf8' }).trim()}/`)('playwright');
  }
}
const playwright = loadPlaywright();
const ENGINES = ['chromium', 'webkit', 'firefox'].filter((engine) => existsSync(playwright[engine].executablePath()));
const browsers: Record<string, Any> = {};
const servers: Server[] = [];
let origin = '';
let postOrigin = ''; // the site built with the one fixture post

/** Serves a folder and returns its address. */
async function serve(folder: string): Promise<string> {
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
    const file = [path, `${path}/index.html`].map((p) => `${folder}${p.replace(/^\//, '')}`).find((f) => existsSync(f) && statSync(f).isFile());
    if (!file) return res.writeHead(404).end();
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
  });
  servers.push(server);
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  const address = server.address();
  return `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
}

beforeAll(async () => {
  if (!existsSync(`${STATIC}index.html`)) throw new Error(`no prerendered site in ${STATIC}: run the build first`);
  origin = await serve(STATIC);
  postOrigin = await serve(`${await buildSite(FIXTURE_POSTS)}static/`);
  for (const engine of ENGINES) browsers[engine] = await playwright[engine].launch();
  // Chromium's own values: hover none 1 and hover 2, pointer coarse 2 and fine 4. Firefox's: coarse 1, fine 2, hover 4
  const pointers = (hover: number, pointer: number) =>
    [`--blink-settings=primaryHoverType=${hover},availableHoverTypes=3,primaryPointerType=${pointer},availablePointerTypes=6`];
  browsers['a laptop with a touch screen'] = await playwright.chromium.launch({ args: pointers(2, 4) });
  browsers['a tablet with a mouse (Chromium)'] = await playwright.chromium.launch({ args: pointers(1, 2) });
  if (ENGINES.includes('firefox'))
    browsers['a tablet with a mouse (Firefox)'] = await playwright.firefox.launch({
      firefoxUserPrefs: { 'ui.primaryPointerCapabilities': 1, 'ui.allPointerCapabilities': 7 },
    });
}, 600_000);

afterAll(async () => {
  await Promise.all(Object.values(browsers).map((b) => b.close()));
  await Promise.all(servers.map((server) => new Promise((ok) => server.close(ok))));
  removeBuilds();
});

const HERO = '.ai-toolbar--hero';
const FOOTER = '.site-footer .ai-toolbar';
const POST = '.ai-toolbar--post';

interface Opened {
  page: Any;
  close(): Promise<void>;
  problems: string[];
}

/** A page with the toolbar in the middle of the screen and its entrance over (`held`: paused part way). The clock moves
 * only when turned (`real`: it is the page's own), links open nothing, and the clipboard takes the prompt (or refuses
 * it). `early` runs before any of the page's scripts arrive, and the page is given back as soon as the light is there. */
async function open(
  { engine = 'chromium', path = '/', toolbar = HERO, width = 1440, height = 900, reduce = false, touch = false, refuse = false, held = false, real = false, early }: {
    engine?: string; path?: string; toolbar?: string; width?: number; height?: number; reduce?: boolean; touch?: boolean; refuse?: boolean; held?: boolean;
    real?: boolean; early?: (page: Any) => Promise<void>;
  } = {},
): Promise<Opened> {
  const context = await browsers[engine].newContext({
    viewport: { width, height },
    hasTouch: touch,
    reducedMotion: reduce ? 'reduce' : 'no-preference',
  });
  const page = await context.newPage();
  const problems: string[] = [];
  page.on('console', (m: Any) => m.type() === 'error' && problems.push(m.text()));
  page.on('pageerror', (e: Error) => problems.push(String(e)));
  if (held)
    await page.addInitScript(() => {
      const hold = () => {
        const rising = [...document.querySelectorAll('[data-home-entrance]')].flatMap((row) => row.getAnimations());
        for (const a of rising) a.pause();
        if (!rising.length) requestAnimationFrame(hold);
      };
      requestAnimationFrame(hold);
    });
  await page.addInitScript(([refuse, real]: boolean[]) => {
    const ticks = new Set<(dt: number) => void>();
    const w = window as Any;
    if (!real) w[Symbol.for('dbenger.motion.clock')] = {
      add: (tick: (dt: number) => void) => ticks.add(tick),
      remove: (tick: (dt: number) => void) => ticks.delete(tick),
      get running() {
        return ticks.size > 0;
      },
    };
    w.__turn = (seconds: number) => {
      for (let i = 0; i < Math.round(seconds * 100); i++) [...ticks].forEach((tick) => tick(0.01));
    };
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async () => { if (refuse) throw new Error('refused'); } },
    });
    w.__mouse = null;
    addEventListener('pointermove', (e) => (w.__mouse = [e.clientX, e.clientY]), true);
    addEventListener('click', (e) => (e.target as Element).closest('a') && e.preventDefault(), true);
  }, [refuse, real]);
  const url = `${toolbar === POST ? postOrigin : origin}${path}`;
  if (early) {
    let release = () => {};
    const released = new Promise<void>((ok) => (release = ok));
    await page.route('**/_astro/*.js', async (route: Any) => {
      await released;
      await route.continue();
    });
    await page.goto(url, { waitUntil: 'commit' });
    await page.waitForSelector('.site-footer', { state: 'attached' });
    try {
      await early(page);
    } catch (error) {
      await context.close();
      throw error;
    }
    expect(await page.locator(`${toolbar}[data-bound]`).count()).toBe(0);
    release();
    await page.waitForSelector(`${toolbar} .ai-toolbar__light`, { state: 'attached' });
    return { page, problems, close: () => context.close() };
  }
  await page.goto(url);
  await page.waitForSelector(`${toolbar} .ai-toolbar__light`, { state: 'attached' });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  // the entrance is over, and the promise the lap waits for has run; it stops off screen, so this comes before the scroll
  if (!held) await page.evaluate(async () => {
    const rows = [...document.querySelectorAll('[data-home-entrance]')].flatMap((row) => row.getAnimations());
    await Promise.all(rows.map((a) => a.finished.catch(() => undefined)));
    await new Promise((ok) => setTimeout(ok, 100));
  });
  await page.evaluate((s: string) => document.querySelector(s)!.scrollIntoView({ block: 'center', behavior: 'instant' }), toolbar);
  return { page, problems, close: () => context.close() };
}

const turn = (page: Any, seconds: number) => page.evaluate((s: number) => (window as Any).__turn(s), seconds);

/** What the light shows, in the bar's own pixels: the box round each part's lines, and how many of its squares show. */
const light = (page: Any, toolbar = HERO) =>
  page.evaluate((toolbar: string) => {
    const bar = document.querySelector(`${toolbar} .ai-toolbar__bar`)!.getBoundingClientRect();
    const read = (name: string) => {
      const group = document.querySelector<SVGElement>(`${toolbar} [data-light="${name}"]`)!;
      const on = (el: Element) => Number((el as SVGElement).style.opacity || el.getAttribute('opacity') || 1);
      const square = group.lastElementChild as SVGElement;
      const lines = [...group.querySelectorAll(':scope > g > rect')]
        .filter((r) => on(r) > 0)
        .map((r) => r.getBoundingClientRect())
        .filter((r) => r.width > 0 && r.height > 0);
      const s = square.getBoundingClientRect();
      const round = (v: number) => Math.round(v * 2) / 2;
      // a part shows when its own opacity is not 0 and something in it shows
      const shown = lines.length || on(square) > 0.02 ? on(group) : 0;
      return {
        shown,
        lines: shown && lines.length
          ? [Math.min(...lines.map((r) => r.left)) - bar.left, Math.min(...lines.map((r) => r.top)) - bar.top,
             Math.max(...lines.map((r) => r.right)) - bar.left, Math.max(...lines.map((r) => r.bottom)) - bar.top].map(round)
          : null,
        square: shown && on(square) > 0.02 ? [round(s.left + s.width / 2 - bar.left), round(s.top + s.height / 2 - bar.top)] : null,
      };
    };
    return { lap: read('lap'), close: read('close'), frame: read('frame'), size: [bar.width, bar.height] };
  }, toolbar);

/** The fill: how much it shows, the box it is clipped to in the bar's own pixels, and how far each white icon lies from
 * the icon it copies, with the difference in their widths. */
const fill = (page: Any, toolbar = HERO) =>
  page.evaluate((toolbar: string) => {
    const bar = document.querySelector(`${toolbar} .ai-toolbar__bar`)!.getBoundingClientRect();
    const el = document.querySelector<HTMLElement>(`${toolbar} .ai-toolbar__fill`)!;
    const box = el.getBoundingClientRect();
    const at = [...el.style.clipPath.matchAll(/(-?[\d.]+)px/g)].map((m) => Number(m[1]));
    const [xs, ys] = [0, 1].map((axis) => at.filter((_, i) => i % 2 === axis));
    const copies = [...el.children].map((copy) => [...copy.querySelectorAll('svg')]);
    const apart = [...document.querySelectorAll(`${toolbar} .ai-toolbar__cell`)].flatMap((cell, i) =>
      [...cell.querySelectorAll('svg')].map((icon, k) => {
        const [x, y] = [icon.getBoundingClientRect(), copies[i][k].getBoundingClientRect()];
        return Math.max(Math.abs(x.left - y.left), Math.abs(x.top - y.top), Math.abs(x.width - y.width), Math.abs(x.height - y.height));
      }),
    );
    return {
      shown: Number(getComputedStyle(el).opacity),
      box: at.length ? [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].map((v, i) => v + (i % 2 ? box.top - bar.top : box.left - bar.left)) : [],
      apart: Math.max(...apart),
      pointer: getComputedStyle(el).pointerEvents,
      hidden: el.getAttribute('aria-hidden'),
      colours: [getComputedStyle(el).backgroundColor, getComputedStyle(copies[0][0]).color],
    };
  }, toolbar);

/** The fill's edges lie under the frame's 2 px lines, so nothing shows between them. */
const under = (box: number[], lines: number[] | null) =>
  lines !== null && box.every((v, i) => (i < 2 ? v - lines[i] : lines[i] - v) >= 0 && Math.abs(v - lines[i]) <= 2);

/** Each icon's middle on the screen, and the frame it gets: its own box and the 1 px lines round it, in the bar. */
const icons = (page: Any, toolbar = HERO): Promise<{ x: number; y: number; frame: number[] }[]> =>
  page.evaluate((toolbar: string) => {
    const bar = document.querySelector(`${toolbar} .ai-toolbar__bar`)!.getBoundingClientRect();
    return [...document.querySelectorAll<HTMLElement>(`${toolbar} .ai-toolbar__cell`)].map((cell) => {
      const r = cell.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, frame: [r.left - bar.left, r.top - bar.top, r.right - bar.left, r.bottom - bar.top] };
    });
  }, toolbar);

class Misplaced extends Error {}

/** Moves the mouse there and makes sure the page got it there. */
async function to(page: Any, x: number, y: number) {
  await page.mouse.move(x, y, { steps: 4 });
  const at = await page.waitForFunction(() => (window as Any).__mouse, null, { timeout: 2000 }).then((h: Any) => h.jsonValue()).catch(() => null);
  if (!at || Math.abs(at[0] - x) > 1 || Math.abs(at[1] - y) > 1) throw new Misplaced(`the mouse was put at ${x}, ${y} and reported at ${at}`);
}

/** Runs a mouse test, again on a fresh page each time the browser put the mouse somewhere else. */
async function withMouse(options: Parameters<typeof open>[0], run: (page: Any) => Promise<void>) {
  for (let tries = 1; ; tries++) {
    let opened: Opened | undefined;
    try {
      opened = await open(options);
      await run(opened.page);
      expect(opened.problems).toEqual([]);
      return;
    } catch (error) {
      if (!(error instanceof Misplaced) || tries === 8) throw error;
      await new Promise((ok) => setTimeout(ok, 500));
    } finally {
      await opened?.close();
    }
  }
}

/** Within a pixel's rounding: a line lies on whole screen pixels, and the bar may not. */
const fits = (lines: number[] | null, box: number[]) => lines !== null && lines.every((v, i) => Math.abs(v - box[i]) <= 0.8);
/** An icon's frame goes round the icon and the thin lines on its other three sides (its own left one is part of it), and
 * 1 px outside them. The first icon on a phone has no line of its own on the left. */
const framed = (lines: number[] | null, [l, t, r, b]: number[], noLine = false) => fits(lines, [l - (noLine ? 2 : 1), t - 2, r + 2, b + 2]);
/** The line a copy closes is 1 px outside the toolbar. */
const closed = (lines: number[] | null, [w, h]: number[]) => fits(lines, [-1, -1, w + 1, h + 1]);

/** Each icon's outline: none, clear (the frame stands in for it) or green. */
const outlines = (page: Any): Promise<string[]> =>
  page.evaluate((s: string) => [...document.querySelectorAll(`${s} .ai-toolbar__cell`)].map((el) => {
    const { outlineStyle, outlineColor } = getComputedStyle(el);
    if (outlineStyle === 'none') return 'none';
    return outlineColor === 'rgb(0, 122, 85)' ? 'green' : /(, 0\)|transparent|\/ 0\))$/.test(outlineColor) ? 'clear' : outlineColor;
  }), HERO);

// ruling 170c: from 768 px to 1023 px the words have a row of their own, where there is no icon to frame
describe.each(ENGINES)("Home's lap and the toolbar's words on their own row, in %s", (engine) => {
  const words = (page: Any): Promise<{ x: number; y: number; own: boolean }> =>
    page.evaluate((s: string) => {
      const [label, cells] = ['__label', '__cells'].map((part) => document.querySelector(`${s} .ai-toolbar${part}`)!.getBoundingClientRect());
      return { x: label.left + label.width / 2, y: label.top + label.height / 2, own: label.bottom <= cells.top + 1 };
    }, HERO);

  it.each([
    ['the mouse', 1], ['a tap', 1],
    ['the mouse', 0], ['a tap', 0],
  ])('%s on them takes its place (after %i s), and frames nothing', async (who, after) => {
    const touch = who === 'a tap';
    await withMouse({ engine, width: 820, height: 1250, touch, held: !after }, async (page) => {
      if (!after) await page.waitForFunction(() => document.querySelector('[data-home-entrance]')!.getAnimations({ subtree: false })[0]?.playState === 'paused');
      await turn(page, after);
      expect((await light(page)).lap.shown).toBe(after);
      const at = await words(page);
      expect(at.own).toBe(true);
      if (touch) await page.touchscreen.tap(at.x, at.y);
      else await to(page, at.x, at.y);
      await turn(page, 0.5);
      if (!after) {
        await page.evaluate((s: string) => document.querySelector(s)!.closest('[data-home-entrance]')!.getAnimations().forEach((a) => a.finish()), HERO);
        await page.evaluate(() => new Promise((ok) => setTimeout(ok, 100)));
      }
      for (const seconds of [0.6, 1]) {
        await turn(page, seconds);
        const now = await light(page);
        expect([now.lap.shown, now.frame.shown]).toEqual([0, 0]);
      }
    });
  }, 60_000);

  it('a lap that waits, with most of the toolbar off screen, goes too', async () => {
    await withMouse({ engine, width: 820, height: 1250 }, async (page) => {
      await turn(page, 1);
      // only the words are left at the bottom of the screen. The toolbar is near the page's top, so the screen is made low
      await page.setViewportSize({ width: 820, height: 350 });
      await page.evaluate((s: string) => scrollBy({ top: document.querySelector(`${s} .ai-toolbar__cells`)!.getBoundingClientRect().top - innerHeight, behavior: 'instant' }), HERO);
      await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(ok, 100)))));
      const waits = (await light(page)).lap;
      await turn(page, 0.5);
      expect((await light(page)).lap, 'it waits').toEqual(waits);
      expect(waits.shown).toBe(1);
      const at = await words(page);
      await to(page, at.x, at.y);
      await turn(page, 0.5);
      expect((await light(page)).lap.shown).toBe(0);
    });
  }, 60_000);
});

describe("Home's lap", () => {
  it.each([
    ['the mouse', 1], ['a key', 1], ['a tap', 1],
    ['the mouse', 0], ['a key', 0], ['a tap', 0],
  ])('%s takes its place (after %i s): it is gone as the frame comes, and does not come back', async (who, after) => {
    const touch = who === 'a tap';
    // before it starts: the toolbar's entrance is paused part way, so the lap still waits for it
    await withMouse({ width: touch ? 390 : 1440, touch, held: !after }, async (page) => {
      if (!after) await page.waitForFunction(() => document.querySelector('[data-home-entrance]')!.getAnimations({ subtree: false })[0]?.playState === 'paused');
      await turn(page, after);
      if (after) expect((await light(page)).lap.shown).toBe(1);
      // Claude's: a tap on Gemini or Copy also copies the prompt, which ends the lap by itself
      const cell = (await icons(page))[1];
      if (who === 'the mouse') await to(page, cell.x, cell.y);
      else if (touch) await page.touchscreen.tap(cell.x, cell.y);
      else {
        await page.evaluate((s: string) => document.querySelector<HTMLElement>(`${s} .ai-toolbar__cell`)!.focus(), HERO);
        await page.keyboard.press('Tab');
      }
      await turn(page, 0.1);
      const now = await light(page);
      expect(now.frame.shown).toBe(1);
      expect(now.lap).toMatchObject({ shown: 0, lines: null, square: null });
      if (!after) {
        await page.evaluate(async () => {
          const rows = [...document.querySelectorAll('[data-home-entrance]')].flatMap((row) => row.getAnimations());
          for (const a of rows) a.finish();
          await new Promise((ok) => setTimeout(ok, 100));
        });
      }
      for (let i = 0; i < 6; i++) {
        await turn(page, 0.4);
        expect((await light(page)).lap.shown).toBe(0);
      }
    });
  }, 60_000);

  it.each(ENGINES)('%s: the square goes round the toolbar once, clockwise from the top left, and is gone', async (engine) => {
    const { page, close, problems } = await open({ engine });
    const { size: [w, h] } = await light(page);
    await turn(page, 0.2);
    const seen: (number[] | null)[] = [];
    // along the top, down the right side, along the bottom, up the left side
    for (let i = 0; i < 20; i++) {
      seen.push((await light(page)).lap.square);
      await turn(page, 0.1);
    }
    const on = seen.filter((at): at is number[] => at !== null);
    expect(on[0][0]).toBeLessThan(10);
    expect(on[0][1]).toBeLessThan(2);
    const side = ([x, y]: number[]) => (y < 2 ? 'top' : x > w - 2 ? 'right' : y > h - 2 ? 'bottom' : x < 2 ? 'left' : 'inside');
    const order = on.map(side).filter((s, i, all) => s !== all[i - 1]);
    expect(order.filter((s) => s !== 'right' && s !== 'left')).toEqual(['top', 'bottom']);
    expect(order).not.toContain('inside');
    await turn(page, 1);
    expect((await light(page)).lap).toMatchObject({ shown: 0, lines: null, square: null });
    expect(await page.evaluate((s: string) => document.querySelector<SVGElement>(`${s} [data-light="lap"]`)!.style.opacity, HERO)).toBe('0');
    // and it does not come back
    await turn(page, 30);
    expect((await light(page)).lap.shown).toBe(0);
    expect(problems).toEqual([]);
    await close();
  }, 30_000);

  // Astra, round 28: the lap played under the open phone menu
  it('at 390 px the lap holds while the open phone menu covers the toolbar, and goes on once it closes', async () => {
    const { page, close, problems } = await open({ width: 390, height: 844 });
    await page.evaluate((s: string) => {
      const el = document.querySelector(s)!;
      window.scrollTo(0, scrollY + el.getBoundingClientRect().top - 190);
    }, HERO);
    await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))));
    // pressed from inside the page, so the page does not scroll to the header's button
    await page.evaluate(() => document.querySelector<HTMLElement>('[data-phone-menu-button]')!.click());
    await page.waitForTimeout(400);
    const covered = await page.evaluate((s: string) => {
      const b = document.querySelector(s)!.getBoundingClientRect();
      const menu = document.querySelector('[data-phone-menu-panel]')!.getBoundingClientRect();
      return b.top >= menu.top && b.bottom <= menu.bottom;
    }, HERO);
    expect(covered).toBe(true);
    const held = (await light(page)).lap;
    await turn(page, 1);
    expect((await light(page)).lap).toEqual(held);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
    await turn(page, 0.3);
    expect((await light(page)).lap).not.toEqual(held);
    expect(problems).toEqual([]);
    await close();
  }, 30_000);

  // Astra and Neon, round 29: the lap went on while the closing menu's roll still covered the toolbar
  it('at 390 px the lap holds while the closing menu still covers the toolbar, and goes on once it has rolled up', async () => {
    const { page, close, problems } = await open({ width: 390, height: 844 });
    await page.evaluate((s: string) => {
      const el = document.querySelector(s)!;
      window.scrollTo(0, scrollY + el.getBoundingClientRect().top - 190);
    }, HERO);
    await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))));
    await page.evaluate(() => document.querySelector<HTMLElement>('[data-phone-menu-button]')!.click());
    await page.waitForTimeout(400);
    // the menu starts to roll up and its roll is stopped at its first frame, the toolbar still under it
    await page.evaluate(() => {
      const panel = document.querySelector<HTMLElement>('[data-phone-menu-panel]')!;
      panel.hidePopover();
      for (const el of [panel, ...panel.querySelectorAll('*')]) getComputedStyle(el).transform;
      for (const el of [panel, ...panel.querySelectorAll('*')])
        for (const a of el.getAnimations()) {
          a.pause();
          a.currentTime = 0;
        }
    });
    await page.waitForTimeout(200);
    // drawn over it (a closing panel takes no pointer, so this is read from the frame's drawn edge, not a hit test)
    const covered = await page.evaluate((s: string) => {
      const b = document.querySelector(s)!.getBoundingClientRect();
      const panel = document.querySelector<HTMLElement>('[data-phone-menu-panel]')!;
      const frame = document.querySelector('[data-phone-menu-frame]')!.getBoundingClientRect();
      return !panel.matches(':popover-open') && panel.getClientRects().length > 0 && b.top >= frame.top && b.bottom <= frame.bottom;
    }, HERO);
    expect(covered).toBe(true);
    const held = (await light(page)).lap;
    await turn(page, 1);
    expect((await light(page)).lap).toEqual(held);
    await page.evaluate(() => {
      const panel = document.querySelector<HTMLElement>('[data-phone-menu-panel]')!;
      for (const el of [panel, ...panel.querySelectorAll('*')]) el.getAnimations().forEach((a) => a.finish());
    });
    await page.waitForTimeout(300);
    await turn(page, 0.3);
    expect((await light(page)).lap).not.toEqual(held);
    expect(problems).toEqual([]);
    await close();
  }, 30_000);

  it('only Home has it: no footer does, and no Blog post', async () => {
    for (const [path, toolbar] of [['/', FOOTER], ['/experience', FOOTER], ['/blog', FOOTER], ['/blog/fixture-post', POST]]) {
      const { page, close } = await open({ path, toolbar });
      for (let i = 0; i < 8; i++) {
        await turn(page, 0.4);
        expect((await light(page, toolbar)).lap.shown, path).toBe(0);
      }
      await close();
    }
  }, 30_000);

  it('a copy made before the toolbar has risen takes its place: the lap does not play over the line', async () => {
    const { page, close } = await open({ held: true });
    const entrance = () =>
      page.evaluate((s: string) => document.querySelector(s)!.closest('[data-home-entrance]')!.getAnimations().map((a) => a.playState), HERO);
    const rising: string[] = await entrance();
    expect(rising.length, 'it is still rising').toBeGreaterThan(0);
    expect(rising.every((state) => state === 'paused'), 'and held there').toBe(true);
    await page.evaluate((s: string) => document.querySelector<HTMLElement>(`${s} [data-ask-copy]`)!.click(), HERO);
    await page.waitForSelector(`${HERO}[data-state="done"]`);
    await turn(page, 1);
    expect((await light(page)).close.shown).toBe(1);
    await page.evaluate((s: string) => document.querySelector(s)!.closest('[data-home-entrance]')!.getAnimations().forEach((a) => a.finish()), HERO);
    await page.evaluate(() => new Promise((ok) => setTimeout(ok, 100)));
    await turn(page, 1);
    const now = await light(page);
    expect([now.lap.shown, now.close.shown]).toEqual([0, 1]);
    await close();
  }, 30_000);

  it('it waits while less than 60% of the toolbar is on screen, and carries on when it is back', async () => {
    const { page, close } = await open();
    await turn(page, 1);
    const before = (await light(page)).lap.square;
    expect(before).not.toBeNull();
    const told = () => page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(ok, 50)))));
    await page.evaluate(() => scrollTo({ top: 3000, behavior: 'instant' }));
    await told();
    await turn(page, 3);
    await page.evaluate((s: string) => document.querySelector(s)!.scrollIntoView({ block: 'center', behavior: 'instant' }), HERO);
    await told();
    expect((await light(page)).lap.square).toEqual(before);
    await turn(page, 3);
    expect((await light(page)).lap.shown).toBe(0);
    await close();
  }, 30_000);

  it.each(ENGINES)('%s: what the header covers is not on screen, at each height of the header', async (engine) => {
    const { page, close } = await open({ engine });
    await turn(page, 1);
    // the toolbar with this share of it below the header, then whether the lap moves
    const moves = async (share: number) => {
      const at = await page.evaluate(async ([s, share]: [string, number]) => {
        const bar = document.querySelector(`${s} .ai-toolbar__bar`)!;
        const header = document.querySelector('.site-header')!.getBoundingClientRect().bottom;
        const { height, top } = bar.getBoundingClientRect();
        scrollBy({ top: top - (header - height * (1 - share)), behavior: 'instant' });
        await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(ok, 50))));
        const now = bar.getBoundingClientRect();
        return { share: (now.bottom - header) / now.height, top: now.top, header };
      }, [HERO, share]);
      expect(Math.abs(at.share - share), `${at.share} of it is below the header`).toBeLessThan(0.05);
      expect(at.top).toBeGreaterThan(0); // all of it is in the window
      const before = (await light(page)).lap.square;
      expect(before).not.toBeNull();
      await turn(page, 0.1);
      return { header: at.header, moves: String((await light(page)).lap.square) !== String(before) };
    };
    for (const [width, header] of [[1440, 64], [390, 56], [1440, 64]]) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForFunction((h: number) => document.querySelector('.site-header')!.getBoundingClientRect().height === h, header);
      expect(await moves(0.5), `${width} px, half of it`).toEqual({ header, moves: false });
      expect(await moves(0.68), `${width} px, more than 60%`).toEqual({ header, moves: true });
    }
    await close();
  }, 60_000);
});

describe.each(ENGINES)('the frame in %s', (engine) => {
  it.each([
    ['Home', '/', HERO, 1440],
    ["Home's footer", '/', FOOTER, 1440],
    ["Contact's footer, at a width that puts it on part pixels", '/contact', FOOTER, 1101],
    ["A Blog post's, with no Copy button", '/blog/fixture-post', POST, 1440],
  ])('%s: it goes to each icon under the mouse, one frame, and fades when the mouse leaves', async (_, path, toolbar, width) => {
    await withMouse({ engine, path, toolbar, width }, async (page) => {
      await turn(page, 4);
      const cells = await icons(page, toolbar);
      expect(cells).toHaveLength(toolbar === POST ? 4 : 5);
      for (const i of [0, 1, cells.length - 1, 2, 0, 3]) {
        await to(page, cells[i].x, cells[i].y);
        await turn(page, 0.8);
        const now = await light(page, toolbar);
        expect(now.frame.shown, `icon ${i}`).toBe(1);
        expect(framed(now.frame.lines, cells[i].frame), `icon ${i}: ${now.frame.lines} round ${cells[i].frame}`).toBe(true);
        expect(now.frame.square, 'the square has gone into the closed frame').toBeNull();
        expect([now.lap.shown, now.close.shown]).toEqual([0, 0]);
        const green = await fill(page, toolbar);
        expect(green).toMatchObject({ shown: 1, pointer: 'none', hidden: 'true', colours: ['rgb(0, 122, 85)', 'rgb(255, 255, 255)'] });
        expect(under(green.box, now.frame.lines), `icon ${i}: the fill ${green.box} in the frame ${now.frame.lines}`).toBe(true);
        expect(green.apart, 'the white icons lie on the icons').toBeLessThan(0.6);
      }
      await to(page, cells[3].x, cells[3].y + 150);
      await turn(page, 0.1);
      expect((await light(page, toolbar)).frame.shown).toBeGreaterThan(0);
      expect((await fill(page, toolbar)).shown).toBeGreaterThan(0);
      await turn(page, 0.3);
      expect((await light(page, toolbar)).frame.shown).toBe(0);
      expect((await fill(page, toolbar)).shown).toBe(0);
    });
  }, 60_000);

  it('between two icons it is one frame on its way, and beside the words only the square', async () => {
    await withMouse({ engine }, async (page) => {
      await turn(page, 4);
      const cells = await icons(page);
      await to(page, cells[0].x, cells[0].y);
      await turn(page, 0.8);
      await to(page, cells[3].x, cells[3].y);
      await turn(page, 0.05);
      const { frame } = await light(page);
      // its right side leads, so it is stretched across the icons between
      expect(frame.lines![2]).toBeGreaterThan(cells[0].frame[2] + 10);
      expect(frame.lines![0]).toBeLessThan(cells[3].frame[0] - 10);
      expect(frame.lines![2] - frame.lines![0]).toBeGreaterThan(44);
      // and the fill is as wide as the frame all the way
      const moving = await fill(page);
      expect(moving.shown).toBe(1);
      expect(under(moving.box, frame.lines), `the fill ${moving.box} in the frame ${frame.lines}`).toBe(true);
      await to(page, cells[0].x - 110, cells[0].y);
      await turn(page, 1.2);
      const words = await light(page);
      expect(words.frame.lines).toBeNull();
      expect(words.frame.square).not.toBeNull();
      expect((await fill(page)).shown).toBe(0);
      expect(Math.min(Math.abs(words.frame.square![1]), Math.abs(words.frame.square![1] - words.size[1]))).toBeLessThan(2);
    });
  }, 60_000);

  it('once the prompt is copied, the fill shows the white check in place of the copy icon', async () => {
    await withMouse({ engine }, async (page) => {
      await turn(page, 4);
      const copy = (await icons(page)).at(-1)!;
      await to(page, copy.x, copy.y);
      await turn(page, 0.8);
      const seen = () =>
        page.evaluate((s: string) => {
          const at = (el: Element) => getComputedStyle(el).visibility === 'visible';
          const last = document.querySelector(`${s} .ai-toolbar__fill`)!.lastElementChild!;
          return [at(last.querySelector('.ai-toolbar__copy-icon')!), at(last.querySelector('.ai-toolbar__check-icon')!)];
        }, HERO);
      expect(await seen()).toEqual([true, false]);
      await page.evaluate((s: string) => document.querySelector<HTMLElement>(`${s} .ai-toolbar__copy`)!.click(), HERO);
      await page.waitForSelector(`${HERO}[data-state="done"]`, { state: 'attached' });
      expect(await seen()).toEqual([false, true]);
      const green = await fill(page);
      expect([green.shown, green.apart < 0.6]).toEqual([1, true]);
    });
  }, 60_000);

  it('a copy closes the line round the whole toolbar, and it goes with "Prompt copied"; a refused one shows no line', async () => {
    await withMouse({ engine }, async (page) => {
      await turn(page, 4);
      const copy = (await icons(page))[4];
      await to(page, copy.x, copy.y);
      await turn(page, 0.8);
      await page.mouse.down();
      await page.mouse.up();
      await page.waitForSelector(`${HERO}[data-state="done"]`);
      await turn(page, 0.3);
      expect((await light(page)).close.square, 'it is on its way round').not.toBeNull();
      await turn(page, 0.7);
      const { close, size } = await light(page);
      expect(close.shown).toBe(1);
      expect(closed(close.lines, size), `${close.lines} round ${size}`).toBe(true);
      expect(close.square).toBeNull();
      await page.waitForSelector(`${HERO}[data-state="idle"]`, { timeout: 5000 });
      await turn(page, 0.4);
      expect((await light(page)).close.shown).toBe(0);
    });
    await withMouse({ engine, refuse: true }, async (page) => {
      await turn(page, 4);
      const copy = (await icons(page))[4];
      await to(page, copy.x, copy.y);
      await page.mouse.down();
      await page.mouse.up();
      await page.waitForSelector(`${HERO}[data-state="blocked"]`);
      await turn(page, 1);
      expect((await light(page)).close.shown).toBe(0);
    });
  }, 60_000);

  it('a tab hidden while the line is drawn shows the whole line when it is back, with no square', async () => {
    await withMouse({ engine }, async (page) => {
      await turn(page, 4);
      const copy = (await icons(page))[4];
      await to(page, copy.x, copy.y);
      await page.mouse.down();
      await page.mouse.up();
      await page.waitForSelector(`${HERO}[data-state="done"]`);
      await turn(page, 0.22);
      expect((await light(page)).close.square, 'it is on its way round').not.toBeNull();
      const hide = (hidden: boolean) =>
        page.evaluate((hidden: boolean) => {
          Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
          document.dispatchEvent(new Event('visibilitychange'));
        }, hidden);
      await hide(true);
      await hide(false);
      await turn(page, 0.1);
      const { close, size } = await light(page);
      expect(close.shown).toBe(1);
      expect(closed(close.lines, size), `${close.lines} round ${size}`).toBe(true);
      expect(close.square).toBeNull();
    });
  }, 60_000);

  it('reduced motion switched on while the frame comes from the words puts it whole on its icon', async () => {
    await withMouse({ engine }, async (page) => {
      await turn(page, 4);
      const cells = await icons(page);
      await to(page, cells[0].x - 110, cells[0].y);
      await turn(page, 0.5);
      await to(page, cells[2].x, cells[2].y);
      await turn(page, 0.02);
      expect((await light(page)).frame.lines, 'it is still the square alone').toBeNull();
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await expect.poll(async () => (await light(page)).frame.square).toBeNull();
      await turn(page, 0.1);
      const { frame } = await light(page);
      expect(framed(frame.lines, cells[2].frame), `${frame.lines} round ${cells[2].frame}`).toBe(true);
    });
  }, 60_000);

  it("a press on Gemini before the page's scripts arrive closes the line from under Gemini", async () => {
    const { page, problems, close: done } = await open({
      engine,
      early: async (page) => {
        await page.evaluate((s: string) => document.querySelector<HTMLElement>(s)!.click(), `${HERO} a[data-assistant="gemini"]`);
        await page.waitForSelector(`${HERO}[data-state="done"]`, { state: 'attached' });
      },
    });
    await turn(page, 0.01);
    const gemini = (await icons(page))[2];
    const { close } = await light(page);
    expect(close.square, 'the line has started').not.toBeNull();
    expect(Math.abs(close.square![0] - (gemini.frame[0] + gemini.frame[2]) / 2), 'the next icon is 36 px away').toBeLessThan(12);
    expect(problems).toEqual([]);
    await done();
  }, 30_000);

  it("on a Blog post Gemini's press closes the line, from under Gemini", async () => {
    await withMouse({ engine, path: '/blog/fixture-post', toolbar: POST }, async (page) => {
      const gemini = (await icons(page, POST))[2];
      await to(page, gemini.x, gemini.y);
      await turn(page, 0.8);
      await page.mouse.down();
      await page.mouse.up();
      await page.waitForSelector(`${POST}[data-state="done"]`);
      await turn(page, 0.01);
      const start = await light(page, POST);
      expect(Math.abs(start.close.square![0] - (gemini.frame[0] + gemini.frame[2]) / 2), 'the next icon is 36 px away').toBeLessThan(12);
      expect(start.close.square![1]).toBeGreaterThan(start.size[1] - 2);
      await turn(page, 1);
      const { close, size } = await light(page, POST);
      expect(closed(close.lines, size), `${close.lines} round ${size}`).toBe(true);
    });
  }, 60_000);

  it('every press reaches its own icon, the light on it or not', async () => {
    await withMouse({ engine }, async (page) => {
      await turn(page, 4);
      await page.evaluate(() => addEventListener('click', (e) => ((window as Any).__hit = (e.target as Element).closest('.ai-toolbar__cell')), true));
      for (const [i, { frame }] of (await icons(page)).entries()) {
        const bar = await page.evaluate((s: string) => { const r = document.querySelector(`${s} .ai-toolbar__bar`)!.getBoundingClientRect(); return [r.left, r.top]; }, HERO);
        // its middle, and just inside two of its corners, under the frame's lines
        for (const [x, y] of [[(frame[0] + frame[2]) / 2, (frame[1] + frame[3]) / 2], [frame[0] + 2, frame[1] + 2], [frame[2] - 2, frame[3] - 2]]) {
          await to(page, bar[0] + x, bar[1] + y);
          await turn(page, 0.5);
          await page.evaluate(() => ((window as Any).__hit = null));
          await page.mouse.down();
          await page.mouse.up();
          await expect
            .poll(() => page.evaluate((s: string) => [...document.querySelectorAll(`${s} .ai-toolbar__cell`)].indexOf((window as Any).__hit), HERO))
            .toBe(i);
        }
      }
    });
  }, 60_000);
});

// rulings 167d and 169c
describe.each(ENGINES)('in %s, the toolbar used before its script arrives', (engine) => {
  const tab = engine === 'webkit' ? 'Alt+Tab' : 'Tab';
  /** The first icon gets the focus without a key, and the second with one. */
  const key = async (page: Any) => {
    await page.evaluate((s: string) => document.querySelector<HTMLElement>(`${s} .ai-toolbar__cell`)!.focus(), HERO);
    await page.keyboard.press(tab);
  };
  const mouse = async (page: Any) => {
    const cell = (await icons(page))[1];
    await to(page, cell.x, cell.y);
  };
  // ruling 174e
  const pen = (kind: string) => (page: Any) =>
    page.evaluate(([s, kind]: string[]) => {
      const event = new PointerEvent(kind, { bubbles: true, pointerType: 'pen' });
      document.querySelector(`${s} .ai-toolbar__label`)!.dispatchEvent(event);
    }, [HERO, kind]);
  it.each([
    ['nobody uses it: the lap plays', async () => {}, { lap: 1, frame: 0, fill: 0 }],
    ['a pen is held over it: the lap plays', pen('pointerover'), { lap: 1, frame: 0, fill: 0 }],
    ['a pen presses it: no lap', pen('pointerdown'), { lap: 0, frame: 0, fill: 0 }],
    /* round 19: Chromium follows a pen's hover with a mouse pointerover while the page still marks the pen (pointer.ts);
       that over is not the mouse, before the script or after it */
    [
      'a pen is held over it and Chromium sends a mouse over after it: the lap plays',
      (page: Any) =>
        page.evaluate((s: string) => {
          const label = document.querySelector(`${s} .ai-toolbar__label`)!;
          const send = (kind: string, pointerType: string) => label.dispatchEvent(new PointerEvent(kind, { bubbles: true, pointerType }));
          send('pointerover', 'pen');
          send('pointermove', 'pen');
          send('pointerover', 'mouse');
          const root = document.querySelector(s)!;
          new MutationObserver((_, watch) => {
            if (!root.hasAttribute('data-bound')) return;
            watch.disconnect();
            send('pointerover', 'mouse');
          }).observe(root, { attributes: true, attributeFilter: ['data-bound'] });
          // and once the light's own handlers listen too
          setTimeout(() => send('pointerover', 'mouse'), 600);
        }, HERO),
      { lap: 1, frame: 0, fill: 0 },
    ],
    ['the mouse is on an icon: its frame and its fill show, and no lap', mouse, { lap: 0, frame: 1, fill: 1 }],
    ["an icon has a key's focus: its frame shows, and no lap", key, { lap: 0, frame: 1, fill: 0 }],
    [
      'the mouse came and left: no lap',
      async (page: Any) => {
        await mouse(page);
        await page.evaluate(() => ((window as Any).__mouse = null));
        await to(page, 20, 880);
      },
      { lap: 0, frame: 0, fill: 0 },
    ],
    [
      "a key's focus came and left: no lap",
      async (page: Any) => {
        await key(page);
        await page.evaluate(() => (document.activeElement as HTMLElement).blur());
      },
      { lap: 0, frame: 0, fill: 0 },
    ],
    [
      'a tap: no lap',
      async (page: Any) => {
        const cell = (await icons(page))[1];
        await page.touchscreen.tap(cell.x, cell.y);
      },
      { lap: 0, frame: 0, fill: 0 },
    ],
  ] as const)('%s', async (what, use, shown) => {
    const touch = what.startsWith('a tap');
    await withMouse({
      engine, touch,
      // the entrance is over, so the icons are where they stay
      early: async (page) => {
        await page.evaluate(() => Promise.all([...document.querySelectorAll('[data-home-entrance]')].flatMap((row) => row.getAnimations()).map((a) => a.finished)));
        await use(page);
      },
    }, async (page) => {
      const [, cell] = await icons(page);
      if (shown.frame) {
        // at once, where the icon is
        await turn(page, 0.01);
        expect((await light(page)).frame.shown).toBeGreaterThan(0);
      }
      // what the lap waits for has run
      await page.evaluate(() => new Promise((ok) => setTimeout(ok, 300)));
      for (const seconds of [0.6, 1.2]) {
        await turn(page, seconds);
        const { lap, frame } = await light(page);
        expect({ lap: lap.shown, frame: frame.shown, fill: (await fill(page)).shown }, `after ${seconds} s more`).toEqual({ ...shown, lap: shown.lap && expect.any(Number) });
        if (shown.lap) expect(lap.shown).toBeGreaterThan(0);
        if (shown.frame) expect(framed(frame.lines, cell.frame), `${frame.lines} round ${cell.frame}`).toBe(true);
      }
      // one outline on an icon with a key's focus: the frame stands in for it
      expect(await outlines(page)).toEqual(cellsWith(use === key ? 1 : -1));
      await turn(page, 4);
      expect((await light(page)).lap.shown).toBe(0);
    });
  }, 60_000);
  const cellsWith = (at: number) => Array.from({ length: 5 }, (_, i) => (i === at ? 'clear' : 'none'));
});

// ruling 174d: the tip asked for last shows, before the page's scripts arrive and after
describe.each(ENGINES)("in %s, the tips before the page's scripts arrive", (engine) => {
  it.each([
    ['/', `${HERO} .ai-toolbar__cell`],
    ['/blog', '.ai-toolbar--footer .ai-toolbar__cell'],
    ['/', '.close__cell'],
  ])('%s %s: the last one asked for, by the mouse or a key', async (path, selector) => {
    for (const order of ['a key, then the mouse', 'the mouse, then a key', 'Escape']) {
      const context = await browsers[engine].newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
      const page = await context.newPage();
      let release = () => {};
      const released = new Promise<void>((ok) => (release = ok));
      try {
        await page.route('**/_astro/*.js', async (route: Any) => {
          await released;
          await route.continue();
        });
        await page.goto(`${origin}${path}`, { waitUntil: 'commit' });
        await page.waitForSelector('.site-footer', { state: 'attached' });
        const cells = page.locator(selector);
        await cells.first().evaluate((el: Element) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
        // not for the fonts: Firefox and WebKit have them ready only once the scripts are there
        await page.waitForTimeout(500);
        const shown = async () => {
          await page.waitForTimeout(700);
          return cells.evaluateAll((all: Element[]) => all.flatMap((el, i) => (getComputedStyle(el, '::after').opacity === '1' ? [i] : [])));
        };
        const mouse = async () => {
          for (let tries = 0; ; tries++) {
            const box = await cells.nth(3).boundingBox();
            await page.mouse.move(box.x + box.width / 2 - 3, box.y + box.height / 2);
            await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
            if (await cells.nth(3).evaluate((el: Element) => new Promise((ok) => setTimeout(() => ok(el.matches(':hover')), 100)))) return;
            if (tries === 8) throw new Error('the mouse never got to the fourth icon');
          }
        };
        const key = async () => {
          await cells.nth(0).evaluate((el: HTMLElement) => el.focus({ preventScroll: true }));
          await page.keyboard.press(engine === 'webkit' ? 'Alt+Tab' : 'Tab');
          expect(await cells.nth(1).evaluate((el: Element) => el.matches(':focus-visible'))).toBe(true);
        };
        const want = order === 'Escape' ? [] : order.endsWith('mouse') ? [3] : [1];
        if (order === 'a key, then the mouse') {
          await key();
          await mouse();
        } else {
          await mouse();
          await key();
        }
        if (order === 'Escape') await page.keyboard.press('Escape');
        expect(await shown(), `${order}, before`).toEqual(want);
        expect(await page.locator('[data-ask-ai][data-bound]').count()).toBe(0);
        release();
        await page.waitForSelector('[data-ask-ai][data-bound]', { state: 'attached' });
        expect(await shown(), `${order}, after`).toEqual(want);
      } finally {
        release();
        await context.close();
      }
    }
  }, 90_000);
});

// ruling 170a
describe('the pointer in use before the toolbar script arrives', () => {
  const settled = (page: Any) =>
    page.evaluate(() => Promise.all([...document.querySelectorAll('[data-home-entrance]')].flatMap((row) => row.getAnimations()).map((a) => a.finished)));

  it.each(['a tablet with a mouse (Chromium)', 'a tablet with a mouse (Firefox)'])('%s: the mouse is on an icon, and its frame and fill show', async (device) => {
    if (!browsers[device]) return;
    await withMouse({
      engine: device, width: 820, height: 1250,
      early: async (page) => {
        expect(await page.evaluate(() => matchMedia('(hover: hover) or (pointer: fine)').matches)).toBe(false);
        await settled(page);
        const cell = (await icons(page))[1];
        await to(page, cell.x, cell.y);
      },
    }, async (page) => {
      await turn(page, 0.6);
      const { frame, lap } = await light(page);
      expect([lap.shown, frame.shown, (await fill(page)).shown]).toEqual([0, 1, 1]);
      expect(framed(frame.lines, (await icons(page))[1].frame)).toBe(true);
    });
  }, 60_000);

  it('a laptop with a touch screen: a tap on an icon leaves no frame and no fill', async () => {
    await withMouse({
      engine: 'a laptop with a touch screen',
      early: async (page) => {
        await settled(page);
        const { x, y } = (await icons(page))[1];
        const cdp = await page.context().newCDPSession(page);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await page.waitForFunction((s: string) => document.querySelectorAll(`${s} .ai-toolbar__cell`)[1].matches(':hover'), HERO);
      },
    }, async (page) => {
      await turn(page, 0.6);
      const { frame, lap } = await light(page);
      expect([lap.shown, frame.shown, (await fill(page)).shown]).toEqual([0, 0, 0]);
    });
  }, 60_000);
});

// ruling 171a
describe('a touch or a pen takes over from the mouse on an icon', () => {
  const shows = async (page: Any) => [(await light(page)).frame.shown, (await fill(page)).shown];
  const cell = (page: Any, i: number) => icons(page).then((all) => all[i]);

  it.each([
    ['the title', 'h1'],
    ["the toolbar's words", `${HERO} .ai-toolbar__label`],
  ])('a real tap on %s, on a laptop with a touch screen: the frame and the fill go, and the mouse brings them back', async (_, target) => {
    await withMouse({ engine: 'a laptop with a touch screen' }, async (page) => {
      await turn(page, 4);
      const { x, y } = await cell(page, 1);
      await to(page, x, y);
      await turn(page, 0.8);
      expect(await shows(page)).toEqual([1, 1]);
      const box = await page.locator(target).first().boundingBox();
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x + 20, y: box.y + box.height / 2 }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await page.waitForFunction(() => document.documentElement.hasAttribute('data-touch'));
      await turn(page, 0.8);
      expect(await shows(page)).toEqual([0, 0]);
      await page.evaluate(() => ((window as Any).__mouse = null));
      await to(page, x + 2, y);
      await turn(page, 0.8);
      expect(await shows(page)).toEqual([1, 1]);
    });
  }, 60_000);

  describe.each(ENGINES)('in %s', (engine) => {
    /** A touch or a pen that lands there, as the page is told of it. */
    const land = (page: Any, selector: string, pointerType: string) =>
      page.evaluate(([s, pointerType]: string[]) => {
        document.querySelector(s)!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType }));
        return new Promise((ok) => setTimeout(ok, 50));
      }, [selector, pointerType]);

    it.each(['touch', 'pen'])('a %s elsewhere takes them away, and gives an icon with a key\'s focus its frame back', async (pointer) => {
      await withMouse({ engine }, async (page) => {
        await turn(page, 4);
        const [, , , there] = await icons(page);
        await to(page, there.x, there.y);
        await turn(page, 0.8);
        expect(await shows(page)).toEqual([1, 1]);
        await land(page, 'h1', pointer);
        await turn(page, 0.8);
        expect(await shows(page)).toEqual([0, 0]);

        await page.evaluate((s: string) => document.querySelector<HTMLElement>(`${s} .ai-toolbar__cell`)!.focus(), HERO);
        await page.keyboard.press(engine === 'webkit' ? 'Alt+Tab' : 'Tab');
        await page.evaluate(() => ((window as Any).__mouse = null));
        await to(page, there.x + 2, there.y);
        await turn(page, 0.8);
        expect(await shows(page)).toEqual([1, 1]);
        await land(page, 'h1', pointer);
        await turn(page, 0.8);
        expect(await shows(page)).toEqual([1, 0]);
        expect(framed((await light(page)).frame.lines, (await cell(page, 1)).frame)).toBe(true);
        expect(await outlines(page)).toEqual(['none', 'clear', 'none', 'none', 'none']);
      });
    }, 60_000);

    it('a touch on another icon frames that one, without a fill', async () => {
      await withMouse({ engine }, async (page) => {
        await turn(page, 4);
        const there = await cell(page, 1);
        await to(page, there.x, there.y);
        await turn(page, 0.8);
        await land(page, `${HERO} [data-assistant="perplexity"]`, 'touch');
        await turn(page, 0.8);
        expect(await shows(page)).toEqual([1, 0]);
        expect(framed((await light(page)).frame.lines, (await cell(page, 3)).frame)).toBe(true);
      });
    }, 60_000);
  });
});

// ruling 172a
describe.each(ENGINES)('the mouse and a key on the toolbar in %s: the same picture, whichever came first', (engine) => {
  /** Puts a key's focus on the second icon, without a move of the mouse. */
  const key = async (page: Any) => {
    await page.evaluate((s: string) => document.querySelector<HTMLElement>(`${s} .ai-toolbar__cell`)!.focus(), HERO);
    await page.keyboard.press(engine === 'webkit' ? 'Alt+Tab' : 'Tab');
    expect(await page.evaluate((s: string) => document.querySelectorAll(`${s} .ai-toolbar__cell`)[1].matches(':focus-visible'), HERO)).toBe(true);
  };
  const picture = async (page: Any) => {
    const { frame } = await light(page);
    return {
      frame: [frame.shown, frame.lines],
      fill: (await fill(page)).shown,
      outlines: await outlines(page),
      white: await page.evaluate((s: string) => [...document.querySelectorAll(`${s} .ai-toolbar__fill > span`)].map((el) => getComputedStyle(el).outlineStyle === 'solid'), HERO),
    };
  };
  const FOCUSED = [false, true, false, false, false];
  const over = (page: Any, part: string): Promise<{ x: number; y: number }> =>
    page.evaluate(([s, part]: string[]) => {
      const r = document.querySelector(`${s} ${part}`)!.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }, [HERO, part]);

  it.each([
    ['the focused icon', 1, ['none', 'clear|green', 'none', 'none', 'none']],
    ['another icon', 3, ['none', 'green', 'none', 'none', 'none']],
  ] as const)('the mouse on %s: it is filled at once and stays so, and the focused one has its outline', async (_, at, outlined) => {
    const pictures: object[] = [];
    for (const first of ['key', 'mouse'])
      await withMouse({ engine }, async (page) => {
        await turn(page, 4);
        const cells = await icons(page);
        const mouse = () => to(page, cells[at].x, cells[at].y);
        if (first === 'key') await key(page);
        await mouse();
        await turn(page, 2);
        if (first === 'mouse') {
          const before = await picture(page);
          await key(page);
          // no frame of the clock has passed: the fill never left
          const now = await picture(page);
          expect([now.frame, now.fill]).toEqual([before.frame, 1]);
          await turn(page, 2);
        }
        const seen = await picture(page);
        expect(framed(seen.frame[1] as number[], cells[at].frame)).toBe(true);
        expect(seen).toMatchObject({ fill: 1, white: FOCUSED });
        seen.outlines.forEach((one, i) => expect(outlined[i].split('|')).toContain(one));
        pictures.push(seen);
        // the mouse leaves, and the frame is the key's
        await to(page, cells[1].x, cells[1].y + 150);
        await turn(page, 2);
        const left = await picture(page);
        expect(framed(left.frame[1] as number[], cells[1].frame)).toBe(true);
        expect(left).toMatchObject({ fill: 0, outlines: ['none', 'clear', 'none', 'none', 'none'] });
      });
    expect(pictures.at(-1)).toEqual(pictures.at(-2));
  }, 90_000);

  // ruling 173a: Chromium can turn an icon's focus on with any key, with no focus event. In the others it stays as it was
  it.each([['Space'], ['Shift'], ['a']])('a press on Copy with the mouse, and then %s: its focus shows wherever the browser says it has one', async (pressed) => {
    for (const forced of [false, true])
      await withMouse({ engine }, async (page) => {
        if (forced) await page.emulateMedia({ forcedColors: 'active' });
        await turn(page, 4);
        const { x, y, frame: box } = (await icons(page))[4];
        await page.waitForSelector(`${HERO} .ai-toolbar__copy:not(:disabled)`);
        await to(page, x, y);
        await page.mouse.down();
        await page.mouse.up();
        await turn(page, 0.8);
        const focus = () =>
          page.evaluate((s: string) => {
            const copy = getComputedStyle(document.querySelector(`${s} .ai-toolbar__fill`)!.children[4]);
            const cell = document.querySelector(`${s} .ai-toolbar__copy`)!;
            return { on: cell.matches(':focus-visible'), white: copy.outlineStyle === 'solid' && copy.outlineWidth === '2px' };
          }, HERO);
        expect((await fill(page)).shown).toBe(1);
        const before = await focus();
        expect(before.white).toBe(before.on);
        await page.keyboard.down(pressed);
        const during = await focus();
        expect(during.white).toBe(during.on);
        await page.keyboard.up(pressed);
        await turn(page, 0.8);
        const after = await focus();
        expect(after.white).toBe(after.on);
        if (engine === 'chromium' && pressed === 'Space') expect([before.on, after.on]).toEqual([false, true]);
        expect((await fill(page)).shown).toBe(1);
        // the mouse leaves: the frame, or with forced colours its own outline, is the key's
        await to(page, x, y + 150);
        await turn(page, 2);
        const left = await picture(page);
        expect(left.fill).toBe(0);
        if (!after.on) expect(left.outlines[4]).toBe('none');
        else if (!forced) {
          expect(left.outlines[4]).toBe('clear');
          expect(framed(left.frame[1] as number[], box)).toBe(true);
        } else expect(left.outlines[4]).not.toBe('none');
      });
  }, 90_000);

  it('a press on Copy, the mouse leaves, and then a key: the frame comes with its focus', async () => {
    await withMouse({ engine }, async (page) => {
      await turn(page, 4);
      const { x, y, frame: box } = (await icons(page))[4];
      await page.waitForSelector(`${HERO} .ai-toolbar__copy:not(:disabled)`);
      await to(page, x, y);
      await page.mouse.down();
      await page.mouse.up();
      await to(page, x, y + 150);
      await turn(page, 2);
      expect((await light(page)).frame.shown).toBe(0);
      await page.keyboard.press('Space');
      await turn(page, 2);
      const on = await page.evaluate((s: string) => document.querySelector(`${s} .ai-toolbar__copy`)!.matches(':focus-visible'), HERO);
      if (engine === 'chromium') expect(on).toBe(true);
      const { frame } = await light(page);
      expect([frame.shown, on && framed(frame.lines, box)]).toEqual([on ? 1 : 0, on]);
    });
  }, 60_000);

  it('the mouse on the words keeps the light, and the focused icon has its own outline', async () => {
    for (const first of ['key', 'mouse'])
      await withMouse({ engine }, async (page) => {
        await turn(page, 4);
        const { x, y } = await over(page, '.ai-toolbar__label');
        if (first === 'key') await key(page);
        await to(page, x, y);
        await turn(page, 2);
        if (first === 'mouse') await key(page);
        await turn(page, 2);
        const { frame } = await light(page);
        expect([frame.shown, frame.lines], first).toEqual([1, null]);
        expect(frame.square, first).not.toBeNull();
        expect(await outlines(page), first).toEqual(['none', 'green', 'none', 'none', 'none']);
      });
  }, 90_000);

  it.each([
    ['on a row of their own', { width: 820, height: 1250 }],
    ['with reduced motion', { reduce: true }],
  ])('the mouse on the words %s has nothing to light, so the focused icon keeps the frame', async (_, options) => {
    for (const first of ['key', 'mouse'])
      await withMouse({ engine, ...options }, async (page) => {
        await turn(page, 4);
        const { x, y } = await over(page, '.ai-toolbar__label');
        if (first === 'key') await key(page);
        await to(page, x, y);
        await turn(page, 1);
        if (first === 'mouse') await key(page);
        await turn(page, 1);
        const seen = await picture(page);
        expect(framed(seen.frame[1] as number[], (await icons(page))[1].frame), first).toBe(true);
        expect(seen, first).toMatchObject({ fill: 0, outlines: ['none', 'clear', 'none', 'none', 'none'] });
      });
  }, 90_000);

  it('reduced motion switched on while the mouse is on the words gives the frame to the focused icon', async () => {
    await withMouse({ engine }, async (page) => {
      await turn(page, 4);
      const { x, y } = await over(page, '.ai-toolbar__label');
      await key(page);
      await to(page, x, y);
      await turn(page, 2);
      expect((await light(page)).frame.lines).toBeNull();
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await expect.poll(async () => (await outlines(page))[1]).toBe('clear');
      await turn(page, 1);
      expect(framed((await light(page)).frame.lines, (await icons(page))[1].frame)).toBe(true);
    });
  }, 60_000);

  it('a touch that becomes a scroll gives the frame back to the focused icon', async () => {
    await withMouse({ engine }, async (page) => {
      await turn(page, 4);
      await key(page);
      await turn(page, 1);
      const send = (type: string) =>
        page.evaluate(([s, type]: string[]) => void document.querySelector(`${s} [data-assistant="perplexity"]`)!.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: 'touch' })), [HERO, type]);
      const cells = await icons(page);
      await send('pointerdown');
      await turn(page, 1);
      expect(framed((await light(page)).frame.lines, cells[3].frame)).toBe(true);
      await send('pointercancel');
      await turn(page, 1);
      expect(framed((await light(page)).frame.lines, cells[1].frame)).toBe(true);
      expect(await outlines(page)).toEqual(['none', 'clear', 'none', 'none', 'none']);
    });
  }, 60_000);
});

// rulings 170d and 171b
describe.each(ENGINES)('forced colours in %s', (engine) => {
  it("a key's focus has the icon's own outline alone, and the mouse's frame takes the highlight colour", async () => {
    await withMouse({ engine }, async (page) => {
      await page.emulateMedia({ forcedColors: 'active' });
      expect(await page.evaluate(() => matchMedia('(forced-colors: active)').matches)).toBe(true);
      await turn(page, 4);
      const read = () =>
        page.evaluate((s: string) => {
          const probe = document.body.appendChild(document.createElement('i'));
          probe.style.cssText = 'forced-color-adjust: none; color: Highlight';
          const highlight = getComputedStyle(probe).color;
          probe.remove();
          const frame = document.querySelector(`${s} [data-light="frame"]`)!;
          const cell = getComputedStyle(document.querySelectorAll(`${s} .ai-toolbar__cell`)[1]);
          return {
            frame: getComputedStyle(frame).display !== 'none',
            colour: getComputedStyle(frame.querySelector('rect')!).fill === highlight,
            outline: [cell.outlineStyle, cell.outlineWidth].join(' '),
            clear: /(, 0\)|transparent|\/ 0\))$/.test(cell.outlineColor),
          };
        }, HERO);
      const cells = await icons(page);
      await page.evaluate((s: string) => document.querySelector<HTMLElement>(`${s} .ai-toolbar__cell`)!.focus(), HERO);
      await page.keyboard.press(engine === 'webkit' ? 'Alt+Tab' : 'Tab');
      await turn(page, 0.3);
      expect(await read()).toMatchObject({ frame: false, outline: 'solid 2px' });
      await page.evaluate(() => (document.activeElement as HTMLElement).blur());
      await to(page, cells[3].x, cells[3].y);
      await turn(page, 0.8);
      expect(await read()).toMatchObject({ frame: true, colour: true });
      expect((await light(page)).frame.shown).toBe(1);
    });
  }, 60_000);

  it("the mouse's fill takes the highlight colour and its icon the one that goes with it, also round a key's focus", async () => {
    await withMouse({ engine }, async (page) => {
      await page.emulateMedia({ forcedColors: 'active' });
      await turn(page, 4);
      const read = () =>
        page.evaluate((s: string) => {
          const probe = document.body.appendChild(document.createElement('i'));
          probe.style.cssText = 'forced-color-adjust: none; background: Highlight; color: HighlightText';
          const { backgroundColor: highlight, color: text } = getComputedStyle(probe);
          probe.remove();
          const el = document.querySelector(`${s} .ai-toolbar__fill`)!;
          const copy = getComputedStyle(el.children[1]);
          const icon = getComputedStyle(el.children[1].querySelector('svg')!);
          return {
            fill: getComputedStyle(el).backgroundColor === highlight,
            icon: icon.color === text && icon.forcedColorAdjust !== 'auto',
            ring: copy.outlineStyle === 'solid' ? copy.outlineColor === text : null,
          };
        }, HERO);
      const { x, y } = (await icons(page))[1];
      await to(page, x, y);
      await turn(page, 0.8);
      expect((await fill(page)).shown).toBe(1);
      expect(await read()).toEqual({ fill: true, icon: true, ring: null });
      await page.evaluate((s: string) => document.querySelector<HTMLElement>(`${s} .ai-toolbar__cell`)!.focus(), HERO);
      await page.keyboard.press(engine === 'webkit' ? 'Alt+Tab' : 'Tab');
      // before the mouse moves again (ruling 172a), and after
      for (const moves of [false, true]) {
        if (moves) {
          await page.evaluate(() => ((window as Any).__mouse = null));
          await to(page, x + 2, y);
          await turn(page, 0.8);
        }
        expect((await fill(page)).shown).toBe(1);
        expect(await read()).toEqual({ fill: true, icon: true, ring: true });
      }
    });
  }, 60_000);
});

describe('the keys, a tap and reduced motion', () => {
  it.each(ENGINES)('%s: a key puts the whole frame on the focused icon at once, with no travel, and it goes when the focus leaves', async (engine) => {
    const { page, close } = await open({ engine });
    await turn(page, 4);
    const cells = await icons(page);
    // Playwright's WebKit, like Safari, moves to links only with the Option key
    const tab = engine === 'webkit' ? 'Alt+Tab' : 'Tab';
    const back = engine === 'webkit' ? 'Alt+Shift+Tab' : 'Shift+Tab';
    await page.evaluate((s: string) => document.querySelector<HTMLElement>(`${s} .ai-toolbar__cell`)!.focus(), HERO);
    await page.keyboard.press(tab);
    for (const [i, key] of [[1, tab], [2, tab], [3, tab], [4, back], [3, back], [2, back]] as const) {
      // long enough that the frame is fully there, so nothing else asks for a new drawing when the focus moves on
      await turn(page, 0.3);
      const { frame } = await light(page);
      expect(framed(frame.lines, cells[i].frame), `icon ${i}: ${frame.lines} round ${cells[i].frame}`).toBe(true);
      expect(frame.square).toBeNull();
      // the frame alone: no fill, and not the icon's own outline as well
      expect((await fill(page)).shown).toBe(0);
      expect(await outlines(page)).toEqual(cells.map((_, k) => (k === i ? 'clear' : 'none')));
      await page.keyboard.press(key);
    }
    await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    await turn(page, 0.4);
    expect((await light(page)).frame.shown).toBe(0);
    await close();
  }, 30_000);

  it.each(ENGINES)('%s: a focused icon always has an outline: its own when the frame goes to the mouse, a white one on the fill', async (engine) => {
    await withMouse({ engine }, async (page) => {
      await turn(page, 4);
      const cells = await icons(page);
      await page.evaluate((s: string) => document.querySelector<HTMLElement>(`${s} .ai-toolbar__cell`)!.focus(), HERO);
      await page.keyboard.press(engine === 'webkit' ? 'Alt+Tab' : 'Tab');
      await turn(page, 0.3);
      expect(await outlines(page)).toEqual(['none', 'clear', 'none', 'none', 'none']);
      const white = () =>
        page.evaluate((s: string) => [...document.querySelectorAll(`${s} .ai-toolbar__fill > span`)].map((el) => {
          const { outlineStyle, outlineWidth, outlineColor } = getComputedStyle(el);
          return outlineStyle === 'solid' && outlineWidth === '2px' && outlineColor === 'rgb(255, 255, 255)';
        }), HERO);
      // the mouse takes the frame to another icon
      await to(page, cells[3].x, cells[3].y);
      await turn(page, 0.8);
      expect(await outlines(page)).toEqual(['none', 'green', 'none', 'none', 'none']);
      expect((await fill(page)).shown).toBe(1);
      // and then to the focused one, whose own outline is under the fill
      await to(page, cells[1].x, cells[1].y);
      await turn(page, 0.8);
      expect(framed((await light(page)).frame.lines, cells[1].frame)).toBe(true);
      expect((await fill(page)).shown).toBe(1);
      expect(await white()).toEqual([false, true, false, false, false]);
      // the mouse leaves: the frame is the key's again
      await to(page, cells[1].x, cells[1].y + 150);
      await turn(page, 0.5);
      expect(await outlines(page)).toEqual(['none', 'clear', 'none', 'none', 'none']);
      expect((await fill(page)).shown).toBe(0);
      expect((await light(page)).frame.shown).toBe(1);
      await page.evaluate(() => (document.activeElement as HTMLElement).blur());
      expect(await white()).toEqual([false, false, false, false, false]);
    });
  }, 60_000);

  it.each(ENGINES)("%s: the mouse on the icon that has a key's focus fills it, and the fill goes with the mouse", async (engine) => {
    await withMouse({ engine }, async (page) => {
      await turn(page, 4);
      const cell = (await icons(page))[1];
      await page.evaluate((s: string) => document.querySelector<HTMLElement>(`${s} .ai-toolbar__cell`)!.focus(), HERO);
      await page.keyboard.press(engine === 'webkit' ? 'Alt+Tab' : 'Tab');
      // the frame is fully there, so nothing moves and nothing else asks for a new drawing
      await turn(page, 2);
      expect((await fill(page)).shown).toBe(0);
      await to(page, cell.x, cell.y);
      await turn(page, 0.02);
      expect((await fill(page)).shown).toBe(1);
      expect(framed((await light(page)).frame.lines, cell.frame)).toBe(true);
      await turn(page, 1);
      expect((await fill(page)).shown).toBe(1);
      await to(page, cell.x, cell.y + 150);
      await turn(page, 0.5);
      expect((await fill(page)).shown).toBe(0);
      expect(framed((await light(page)).frame.lines, cell.frame)).toBe(true);
    });
  }, 60_000);

  it('on a phone a tap frames its icon, and the frame goes 0.9 s after the finger lifts', async () => {
    const { page, close } = await open({ width: 390, touch: true });
    await turn(page, 4);
    const cells = await icons(page);
    for (const i of [1, 3, 0]) {
      await page.touchscreen.tap(cells[i].x, cells[i].y);
      await turn(page, 0.7);
      const { frame } = await light(page);
      expect(framed(frame.lines, cells[i].frame, i === 0), `icon ${i}: ${frame.lines} round ${cells[i].frame}`).toBe(true);
      expect((await fill(page)).shown).toBe(0);
    }
    await turn(page, 0.6);
    expect((await light(page)).frame.shown).toBe(0);
    await close();
  }, 30_000);

  it('with reduced motion there is no lap, no square and no travel: the frame and the closed line only fade', async () => {
    await withMouse({ reduce: true }, async (page) => {
      await turn(page, 2);
      expect((await light(page)).lap.shown).toBe(0);
      const cells = await icons(page);
      await to(page, cells[0].x - 110, cells[0].y);
      await turn(page, 0.5);
      expect((await light(page)).frame.shown, 'beside the words').toBe(0);
      for (const i of [0, 3, 1]) {
        await to(page, cells[i].x, cells[i].y);
        await turn(page, 0.3);
        const { frame } = await light(page);
        expect(framed(frame.lines, cells[i].frame), `icon ${i}: ${frame.lines} round ${cells[i].frame}`).toBe(true);
        expect(frame.square).toBeNull();
      }
      await to(page, cells[4].x, cells[4].y);
      await page.mouse.down();
      await page.mouse.up();
      await page.waitForSelector(`${HERO}[data-state="done"]`);
      await turn(page, 0.02);
      const { close, size } = await light(page);
      expect(closed(close.lines, size), `${close.lines} round ${size}`).toBe(true);
      expect(close.square).toBeNull();
    });
  }, 60_000);

  it('reduced motion switched on during the lap ends it, and off again does not bring it back', async () => {
    const { page, close } = await open();
    await turn(page, 1);
    expect((await light(page)).lap.square).not.toBeNull();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect.poll(async () => (await light(page)).lap.shown).toBe(0);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await turn(page, 4);
    expect((await light(page)).lap.shown).toBe(0);
    await close();
  }, 30_000);

  it('reduced motion switched on and off while the page is open: the frame stops travelling, and travels again', async () => {
    await withMouse({}, async (page) => {
      await turn(page, 4);
      const cells = await icons(page);
      await to(page, cells[0].x, cells[0].y);
      await turn(page, 0.8);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.waitForTimeout(200);
      await to(page, cells[3].x, cells[3].y);
      await turn(page, 0.01);
      const now = (await light(page)).frame;
      expect(framed(now.lines, cells[3].frame), `on: ${now.lines} round ${cells[3].frame}`).toBe(true);
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.waitForTimeout(200);
      await to(page, cells[1].x, cells[1].y);
      await turn(page, 0.02);
      const going = (await light(page)).frame;
      expect(framed(going.lines, cells[1].frame), `off: ${going.lines} round ${cells[1].frame}`).toBe(false);
      await turn(page, 0.8);
      const there = (await light(page)).frame;
      expect(framed(there.lines, cells[1].frame), `${there.lines} round ${cells[1].frame}`).toBe(true);
    });
  }, 60_000);

  it.each(ENGINES)('%s: reduced motion switched on during the lap ends it on the page\'s own clock too', async (engine) => {
    // Chrome does not send the change to a query whose .matches is read on every frame, and only a running page reads it
    const { page, close } = await open({ engine, real: true });
    const shown = () => page.evaluate((s: string) => document.querySelector<SVGElement>(`${s} [data-light="lap"]`)!.style.opacity, HERO);
    await expect.poll(shown).toBe('1');
    await page.waitForTimeout(300);
    expect(await shown(), 'the lap takes 2.7 s').toBe('1');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect.poll(shown, { timeout: 600 }).toBe('0');
    await close();
  }, 30_000);

  it('a window made narrower is never wider than its page, not even before the light has measured again', async () => {
    for (const toolbar of [HERO, FOOTER]) {
      const { page, close } = await open({ width: 1000, toolbar });
      await turn(page, 4);
      for (const width of [1000, 700, 390, 900, 320]) {
        await page.setViewportSize({ width, height: 900 });
        // read at once: the light measures again a frame later
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${toolbar} at ${width}`).toBe(0);
      }
      await close();
    }
  }, 60_000);

  it('it is hidden from screen readers, takes no pointer, and only ever writes transform and opacity', async () => {
    await withMouse({}, async (page) => {
      const cells = await icons(page);
      await turn(page, 1);
      await to(page, cells[1].x, cells[1].y);
      await turn(page, 0.1);
      expect(
        await page.evaluate((s: string) => {
          const svg = document.querySelector<SVGElement>(`${s} .ai-toolbar__light`)!;
          const written = new Set<string>();
          for (const el of [svg, ...svg.querySelectorAll<SVGElement>('*')]) for (const name of Array.from(el.style)) written.add(name);
          return [svg.getAttribute('aria-hidden'), getComputedStyle(svg).pointerEvents, [...written].sort()];
        }, HERO),
      ).toEqual(['true', 'none', ['opacity', 'transform']]);
    });
  }, 30_000);
});
