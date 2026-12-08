// The Projects and Collaboration hero loops on the built site (.vercel/output/static; run the build first), in real
// browsers (Playwright):
// - each hero's first frame is its still (the Agent where the page draws it), its largest text lands before the
//   loop's first frame, and the loop plays at 1440 and 390;
// - Home opens on its film's rest frame and plays the film from L 0 (Ask opens no earlier than 2.7 s) with no layout
//   shift, and a page opened at #ask holds the hero's entrance until the hero is seen;
// - Collaboration, in Chromium and WebKit: the loop switches sides; a visitor's press stops it on the spot, clears
//   everything it wrote, and the press switches the visitor's own window;
// - reduced motion: every one of them, and the system drawing (system-drawing.built.test.ts), is its still, nothing
//   written.
// @vitest-environment node
import { execSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/* Reduced motion switched on, then two frames once the page reports it: a page under load can take more than a fixed
   60 ms to hear the change (Fable, round 36), and what it does on hearing it is done by the second frame. */
type Calmable = {
  emulateMedia(o: object): Promise<unknown>;
  waitForFunction(f: () => boolean): Promise<unknown>;
  evaluate(f: () => Promise<unknown>): Promise<unknown>;
};
async function calm(page: Calmable): Promise<void> {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForFunction(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))));
}


const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const STATIC = `${ROOT}/.vercel/output/static/`;
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.pdf': 'application/pdf', '.xml': 'application/xml',
};
const DESK = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const browsers: Record<string, Any> = {};
let server: Server;
let origin = '';

function loadPlaywright() {
  const local = createRequire(`${ROOT}/package.json`);
  try {
    return local('playwright');
  } catch {
    const globalRoot = execSync('npm root -g', { encoding: 'utf8' }).trim();
    return createRequire(`${globalRoot}/`)('playwright');
  }
}

beforeAll(async () => {
  if (!existsSync(`${STATIC}index.html`)) throw new Error(`no prerendered site in ${STATIC}: run the build first`);
  server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
    const candidates = [path, `${path}/index.html`, `${path}.html`].map((p) => `${STATIC}${p.replace(/^\//, '')}`);
    const file = candidates.find((f) => existsSync(f) && statSync(f).isFile());
    if (!file) return res.writeHead(404).end();
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
  });
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  const address = server.address();
  origin = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
  const pw = loadPlaywright();
  browsers.chromium = await pw.chromium.launch();
  browsers.webkit = await pw.webkit.launch();
  browsers.firefox = await pw.firefox.launch();
}, 60000);

afterAll(async () => {
  await Promise.all(Object.values(browsers).map((b) => b.close()));
  await new Promise((ok) => server?.close(ok));
});

/** A page with its problems collected: console errors, page errors, CSP violations; frames and paints counted. */
async function open(path: string, { engine = 'chromium', viewport = DESK, reduce = false, hasTouch = false } = {}) {
  const context = await browsers[engine].newContext({ viewport, hasTouch, reducedMotion: reduce ? 'reduce' : 'no-preference' });
  const page = await context.newPage();
  const problems: string[] = [];
  page.on('console', (m: Any) => m.type() === 'error' && problems.push(m.text()));
  page.on('pageerror', (e: Error) => problems.push(String(e)));
  await page.addInitScript(() => {
    const w = window as unknown as { __frames: number; __csp: string[]; __lcp: { t: number; size: number; text: boolean }[] };
    w.__frames = 0;
    w.__csp = [];
    w.__lcp = [];
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) => {
      w.__frames++;
      return raf(cb);
    };
    document.addEventListener('securitypolicyviolation', (e) => w.__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
    if (PerformanceObserver.supportedEntryTypes?.includes('largest-contentful-paint'))
      new PerformanceObserver((list) => {
        for (const e of list.getEntries() as PerformanceEntry[] & { size: number; url: string }[])
          w.__lcp.push({ t: e.startTime, size: e.size, text: !e.url });
      }).observe({ type: 'largest-contentful-paint', buffered: true });
  });
  await page.goto(`${origin}${path}`);
  return { page, context, problems };
}
const violations = (page: Any): Promise<string[]> => page.evaluate(() => (window as unknown as { __csp: string[] }).__csp);
const firstMark = (page: Any, name: string) =>
  page.waitForFunction((n: string) => performance.getEntriesByName(`motion:${n}`).length > 0, name, { timeout: 10000 });
/** The Agent's offset from where the page draws it, read from the loop's translate. */
const agentOffset = (page: Any, sel: string) =>
  page.evaluate((s: string) => {
    const m = /translate3d\((-?[\d.]+)px, (-?[\d.]+)px/.exec(document.querySelector<HTMLElement>(s)!.style.transform);
    return m ? [Number(m[1]), Number(m[2])] : null;
  }, sel);

describe('the Projects hero', () => {
  it.each([
    ['desktop', DESK],
    ['phone', PHONE],
  ])('%s: starts on its still, minimizes the window and opens Agent Triforge again', async (_, viewport) => {
    const { page, context, problems } = await open('/projects', { viewport });
    await firstMark(page, 'projects');
    // the first frames are the still: the window open, the Agent where the page draws it
    expect(await page.evaluate(() => document.querySelector<HTMLElement>('[data-scene-window="browser"]')!.style.visibility)).toBe('visible');
    const [dx, dy] = (await agentOffset(page, '[data-scene-agent]')) ?? [NaN, NaN];
    expect(Math.abs(dx) + Math.abs(dy)).toBeLessThan(0.5);
    const hidden = () => page.evaluate(() => document.querySelector<HTMLElement>('[data-scene-window="browser"]')!.style.visibility === 'hidden');
    await page.waitForFunction(() => document.querySelector<HTMLElement>('[data-scene-window="browser"]')!.style.visibility === 'hidden', null, { timeout: 6000 });
    await page.waitForFunction(() => document.querySelector<HTMLElement>('[data-scene-window="browser"]')!.style.visibility === 'visible', null, { timeout: 8000 });
    expect(await hidden()).toBe(false);
    expect(problems).toEqual([]);
    expect(await violations(page)).toEqual([]);
    await context.close();
  }, 30000);
});

describe('the largest text comes first', () => {
  it.each([
    ['/projects', 'projects', DESK],
    ['/projects', 'projects', PHONE],
    ['/collaboration', 'collaboration', DESK],
    ['/collaboration', 'collaboration', PHONE],
  ] as const)('on %s (%s) at %o the largest text lands before the loop starts', async (path, name, viewport) => {
    const { page, context } = await open(path, { viewport });
    await firstMark(page, name);
    await page.waitForTimeout(500);
    const lcp = await page.evaluate(() => (window as unknown as { __lcp: { t: number; size: number; text: boolean }[] }).__lcp);
    // the plan's rule (Verification): the largest text is painted before the motion starts. The preloaded
    // wallpaper may land a frame after the scene's first mark; when it outgrows the text before any text entry
    // is recorded, the first contentful paint stands for the text
    expect(lcp.length).toBeGreaterThan(0);
    const texts = lcp.filter((e: { text: boolean }) => e.text);
    const fcp: number = await page.evaluate(() => performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? Infinity);
    const largest = texts.length ? texts.reduce((a: { size: number }, b: { size: number }) => (b.size > a.size ? b : a)) : { t: fcp };
    const start = await page.evaluate((n: string) => performance.getEntriesByName(`motion:${n}`)[0].startTime, name);
    // the scene sets its mark in the animation frame that draws the loop's first frame, before that frame is painted,
    // so text painted in that same frame carries the frame's paint time, a few ms after the mark (56.0 against 55.3 in
    // round 16). The rule holds when the text is painted no later than that frame: within one frame of the mark (a
    // frame later would be 16.7 ms more), and every timestamp is in the message when it does not
    const FRAME = 1000 / 60;
    expect(largest.t, `largest text ${largest.t} ms, first contentful paint ${fcp} ms, first motion frame ${start} ms`).toBeLessThan(start + FRAME);
    await context.close();
  }, 30000);
});

/** The page's layout shift so far that no input caused (the buffered entries; none come when there was none). */
const layoutShift = (page: Any) =>
  page.evaluate(
    () =>
      new Promise<number>((done) => {
        let sum = 0;
        new PerformanceObserver((list) => {
          for (const e of list.getEntries() as unknown as { value: number; hadRecentInput: boolean }[])
            if (!e.hadRecentInput) sum += e.value;
        }).observe({ type: 'layout-shift', buffered: true });
        setTimeout(() => done(sum), 300);
      }),
  );

/** Everything the Collaboration loop may write on the window, and the side it shows. */
const windowState = (page: Any) =>
  page.evaluate(() => {
    const win = document.querySelector<HTMLElement>('[data-collab-window]')!;
    const parts = [win, ...win.querySelectorAll<HTMLElement>('*')];
    return { side: win.dataset.side, styled: parts.filter((el) => el.getAttribute('style')?.length).length };
  });

describe.each(['chromium', 'webkit'])('the Collaboration hero, %s', (engine) => {
  it.each([
    ['desktop', DESK, 163],
    ['phone', PHONE, 141],
  ])("%s: the loop switches sides; the visitor's press stops it, clears it and switches their own window", async (_, viewport, teamHeight) => {
    const { page, context, problems } = await open('/collaboration', { engine, viewport });
    await firstMark(page, 'collaboration');
    // the first frame is the poster: the Agent where the page draws it
    const [dx, dy] = (await agentOffset(page, '[data-collab-agent]')) ?? [NaN, NaN];
    expect(Math.abs(dx) + Math.abs(dy)).toBeLessThan(1);
    // the loop presses "Join your team" about two seconds in
    await page.waitForFunction(() => document.querySelector<HTMLElement>('[data-collab-window]')!.dataset.side === 'team', null, { timeout: 6000 });
    await page.waitForTimeout(600);
    expect((await windowState(page)).side).toBe('team');
    // the switch moved its parts by transform only: no layout shift (Chromium reports them; WebKit has no such entry)
    if (engine === 'chromium') expect(await layoutShift(page)).toBe(0);

    // the visitor presses "Projects" while the loop shows the team side
    await page.click('[data-collab-switch-option="projects"]');
    expect(await windowState(page)).toEqual({ side: 'projects', styled: 0 });
    expect(await page.getAttribute('[data-computer]', 'data-visitor-took-over')).toBe('');
    // nothing moves by the loop any more
    const still = JSON.stringify(await windowState(page));
    await page.waitForTimeout(2500);
    expect(JSON.stringify(await windowState(page))).toBe(still);

    // and their next press switches their window, the page's own way
    await page.click('[data-collab-switch-option="team"]');
    await page.waitForTimeout(600);
    expect((await windowState(page)).side).toBe('team');
    expect(await page.isVisible('[data-collab-action="resume"]')).toBe(true);
    expect(await page.evaluate(() => document.querySelector<HTMLElement>('[data-collab-window]')!.offsetHeight)).toBe(teamHeight);
    expect(problems).toEqual([]);
    expect(await violations(page)).toEqual([]);
    await context.close();
  }, 40000);
});

describe('the Experience hero', () => {
  it.each([
    ['desktop', DESK],
    ['phone', PHONE],
  ])('%s: the command types and the career prints with no layout shift, and rests whole', async (_, viewport) => {
    const { page, context, problems } = await open('/experience', { viewport });
    await firstMark(page, 'experience');
    const command = () =>
      page.evaluate(() => {
        const typed = document.querySelector<HTMLElement>('[data-scene-typed]')!;
        const caret = document.querySelector<HTMLElement>('[data-scene-typing]')!;
        return { text: typed.textContent, clip: typed.style.clipPath, caret: caret.style.transform };
      });
    const whole = (await command()).text;
    // mid-typing: the command is laid out whole, a clip uncovers part of it and the caret sits at its edge
    await page.waitForFunction(
      (length: number) => {
        const m = /inset\(0(?:px)? (\d+)ch/.exec(document.querySelector<HTMLElement>('[data-scene-typed]')!.style.clipPath);
        return !!m && Number(m[1]) > 0 && Number(m[1]) < length;
      },
      whole!.length,
      { timeout: 15000 },
    );
    const mid = await command();
    expect(mid.text).toBe(whole);
    const hidden = Number(/(\d+)ch/.exec(mid.clip)![1]);
    expect(mid.caret).toBe(`translate3d(-${hidden}ch, 0px, 0px)`);
    // the new prompt waits once the lines have printed
    await page.waitForFunction(() => document.querySelector<HTMLElement>('[data-scene-prompt]')!.style.opacity === '1', null, { timeout: 20000 });
    expect(await command()).toEqual({ text: whole, clip: 'none', caret: 'none' });
    expect(await layoutShift(page)).toBe(0);
    expect(problems).toEqual([]);
    await context.close();
  }, 40000);
});

describe('the Home hero', () => {
  it.each([
    ['desktop', DESK],
    ['phone', PHONE],
  ])('%s: opens on the film\'s rest and plays it from L 0, with no layout shift', async (_, viewport) => {
    const { page, context, problems } = await open('/', { viewport });
    const ask = () =>
      page.evaluate(() => {
        const el = document.querySelector<HTMLElement>('[data-station-window="ask"]')!;
        return getComputedStyle(el).visibility;
      });
    const selected = () =>
      page.evaluate(() => getComputedStyle(document.querySelector('[data-app="ask"] [data-station-selected]')!).opacity);
    // before the script: the markup's rest, no window open and no label selected
    expect(await ask()).toBe('hidden');
    expect(await selected()).toBe('0');
    await firstMark(page, 'home');
    // the scene's first frames draw that same rest: the Agent where the page draws it
    const [dx, dy] = (await agentOffset(page, '[data-station-pointer]')) ?? [NaN, NaN];
    expect(Math.abs(dx) + Math.abs(dy)).toBeLessThan(0.5);
    expect(await ask()).toBe('hidden');
    // the loop starts at 1.1 s into the page, so Ask is still closed at 2.5 s and opens at L 1.66 (2.76 s) or later
    await page.waitForFunction(() => performance.now() > 2500, null, { timeout: 6000 });
    expect(await ask()).toBe('hidden');
    await page.waitForFunction(() => document.querySelector<HTMLElement>('[data-station-window="ask"]')!.style.visibility === 'visible', null, { timeout: 6000 });
    expect(await page.evaluate(() => performance.now())).toBeGreaterThan(2700);
    // the question types and the answer streams in, its last word by L 6.3 (7.4 s)
    await page.waitForFunction(() => [...document.querySelectorAll<HTMLElement>('[data-station-word]')].at(-1)!.style.opacity === '1', null, { timeout: 8000 });
    // typing and streaming move nothing in the layout
    expect(await layoutShift(page)).toBe(0);
    expect(problems).toEqual([]);
    expect(await violations(page)).toEqual([]);
    await context.close();
  }, 30000);

  it.each([
    ['chromium', DESK],
    ['chromium', PHONE],
    ['webkit', DESK],
    ['webkit', PHONE],
  ])('the computer is in its place from the first frame on every landing (%s, %o)', async (engine, viewport) => {
    const { page, context } = await open('/experience', { engine, viewport });
    // where the computer is drawn, frame by frame, on every page this context opens from here
    await page.addInitScript(() => {
      const w = window as unknown as { __tops: number[] };
      w.__tops = [];
      const frame = () => {
        const el = document.querySelector('.home-station');
        if (el) w.__tops.push(el.getBoundingClientRect().top + window.scrollY);
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
    /** How far the computer was drawn from where it ended, at its furthest, in the 1.8 s after a landing. */
    const travel = async () => {
      await page.waitForSelector('.home-station');
      await page.waitForTimeout(1800);
      const tops: number[] = await page.evaluate(() => (window as unknown as { __tops: number[] }).__tops);
      expect(tops.length).toBeGreaterThan(20);
      return Math.max(...tops.map((top) => Math.abs(top - tops.at(-1)!)));
    };
    await page.goto(`${origin}/`);
    expect(await travel(), 'a fresh visit').toBeLessThan(0.5);
    await page.reload();
    expect(await travel(), 'a reload').toBeLessThan(0.5);
    await page.goto(`${origin}/experience`);
    await page.click('header a[href="/"]');
    expect(await travel(), 'the logo').toBeLessThan(0.5);
    await context.close();
  }, 30000);

  it('a page opened at #ask holds the entrance while the hero is off screen and plays it once the hero is seen', async () => {
    const { page, context, problems } = await open('/#ask', { viewport: DESK });
    const entrance = () =>
      page.evaluate(() =>
        document
          .getAnimations()
          .filter((a) => (a as CSSAnimation).animationName === 'home-rise')
          .map((a) => ({ state: a.playState, t: Math.round(Number(a.currentTime)) })),
      );
    await page.waitForTimeout(300);
    const held = await entrance();
    expect(held).toHaveLength(5);
    expect(held.every((a: { state: string }) => a.state === 'paused')).toBe(true);
    await page.waitForTimeout(800);
    expect(await entrance()).toEqual(held);
    await page.evaluate(() => window.scrollTo(0, 0));
    // seen, it plays on and ends (the note's rise is the last, 0.92 s)
    await page.waitForFunction(() => document.getAnimations().every((a) => (a as CSSAnimation).animationName !== 'home-rise'), null, { timeout: 3000 });
    expect(problems).toEqual([]);
    await context.close();
  }, 30000);
  // Astra, round 28: a page opened at #ask, scrolled back until the title sits under the opaque header, finished the
  // title's rise there
  it.each(['chromium', 'webkit'])('at 390 px the title holds its rise while the sticky header covers it, %s', async (engine) => {
    const { page, context, problems } = await open('/#ask', { engine, viewport: PHONE });
    const rise = () =>
      page.evaluate(() => {
        const a = document
          .getAnimations()
          .find((x) => (x as CSSAnimation).animationName === 'home-rise' && (x as CSSAnimation & { effect: KeyframeEffect }).effect.target?.id === 'home-title');
        return a ? { state: a.playState, t: Math.round(Number(a.currentTime)) } : null;
      });
    await page.waitForTimeout(300);
    const held = await rise();
    expect(held?.state).toBe('paused');
    // the title wholly under the 56 px header
    const box = await page.evaluate(() => {
      const el = document.getElementById('home-title')!;
      window.scrollTo(0, scrollY + el.getBoundingClientRect().top - 6);
      const b = el.getBoundingClientRect();
      return { top: b.top, bottom: b.bottom, header: document.querySelector('.site-header')!.getBoundingClientRect().bottom };
    });
    expect(box.bottom).toBeLessThan(box.header);
    await page.waitForTimeout(900);
    expect(await rise()).toEqual(held);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForFunction(() => !document.getAnimations().some((a) => (a as CSSAnimation).animationName === 'home-rise' && ((a as CSSAnimation & { effect: KeyframeEffect }).effect.target as Element | null)?.id === 'home-title'), null, { timeout: 3000 });
    expect(problems).toEqual([]);
    await context.close();
  }, 30000);

  // Sol, Astra and Neon, round 29: the open phone menu hangs from the header and covers the title as the header does
  it.each([
    ['chromium', { width: 390, height: 844 }],
    ['webkit', { width: 390, height: 844 }],
    ['chromium', { width: 844, height: 390 }],
  ] as const)('the title holds its rise while the open phone menu covers it, and plays once the menu has rolled up, %s %o', async (engine, viewport) => {
    const { page, context, problems } = await open('/#ask', { engine, viewport });
    const rise = () =>
      page.evaluate(() => {
        const a = document
          .getAnimations()
          .find((x) => (x as CSSAnimation).animationName === 'home-rise' && (x as CSSAnimation & { effect: KeyframeEffect }).effect.target?.id === 'home-title');
        return a ? { state: a.playState, t: Math.round(Number(a.currentTime)) } : null;
      });
    await page.waitForTimeout(300);
    expect((await rise())?.state).toBe('paused');
    // the menu opened from inside the page, then the page taken back to its top under it
    await page.evaluate(() => document.querySelector<HTMLElement>('[data-phone-menu-button]')!.click());
    await page.waitForTimeout(400);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(100);
    const covered = await page.evaluate(() => {
      const b = document.getElementById('home-title')!.getBoundingClientRect();
      const menu = document.querySelector('[data-phone-menu-panel]')!.getBoundingClientRect();
      return scrollY === 0 && b.top >= menu.top && Math.min(b.bottom, innerHeight) <= menu.bottom;
    });
    expect(covered).toBe(true);
    const held = await rise();
    expect(held?.state).toBe('paused');
    await page.waitForTimeout(900);
    expect(await rise()).toEqual(held);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.getAnimations().some((a) => (a as CSSAnimation).animationName === 'home-rise' && ((a as CSSAnimation & { effect: KeyframeEffect }).effect.target as Element | null)?.id === 'home-title'), null, { timeout: 3000 });
    expect(problems).toEqual([]);
    await context.close();
  }, 30000);
});

describe('the Home workstation link (Neon, round 32)', () => {
  // its glide to Ask lands at once when reduced motion is switched on while it runs
  it.each([
    ['chromium', DESK],
    ['chromium', { width: 390, height: 844 }],
  ] as const)('reduced motion switched on mid-glide lands it at once, %s %o', async (engine, viewport) => {
    const { page, context, problems } = await open('/', { engine, viewport });
    await page.waitForTimeout(300);
    await page.evaluate(() => document.querySelector<HTMLElement>('a[data-station-link]')!.click());
    await page.waitForTimeout(75);
    await calm(page);
    const landed: number = await page.evaluate(() => scrollY);
    await page.waitForTimeout(500);
    expect(landed).toBeGreaterThan(0);
    expect(await page.evaluate(() => scrollY)).toBe(landed);
    expect(problems).toEqual([]);
    await context.close();
  }, 30000);
});

describe("the Home workstation link under a wheel (Astra and Sol, Contact's rounds 42 and 43)", () => {
  // the visitor's wheel stopped watching the glide, but the browser's own smooth scroll carried the page on to Ask
  // (Chromium, WebKit), or Firefox's on to Ask less the wheel's turn
  // a turn of 400 ends above where it began and looks like a stop; a small one does not (Fable, Contact's round 43)
  it.each([
    ['chromium', -400],
    ['webkit', -400],
    ['firefox', -400],
    ['chromium', -40],
    ['webkit', -40],
    ['firefox', -40],
  ] as const)('a wheel turned up during the glide stops it there, %s (%i px)', async (engine, delta) => {
    const { page, context, problems } = await open('/', { engine, viewport: DESK });
    await page.waitForTimeout(300);
    await page.evaluate(() => {
      const stops: number[] = ((window as unknown as { stops: number[] }).stops = []);
      const native = window.scrollTo.bind(window);
      window.scrollTo = ((options: ScrollToOptions) => {
        if (options?.behavior === 'instant') stops.push(scrollY);
        return native(options);
      }) as typeof window.scrollTo;
    });
    await page.evaluate(() => document.querySelector<HTMLElement>('a[data-station-link]')!.click());
    await page.waitForTimeout(120);
    await page.mouse.move(700, 450);
    await page.mouse.wheel(0, delta);
    await page.waitForTimeout(900);
    // a turn of 400 leaves Ask well below the header; a small one may end near it if the glide was nearly there
    if (delta === -400) expect(await page.evaluate(() => Math.round(document.getElementById('ask')!.getBoundingClientRect().top))).toBeGreaterThan(300);
    // from where the takeover stopped the page (its first instant scroll), not from where the glide was going: Firefox
    // added the wheel to that (Astra, Contact's round 43)
    const { stops, end } = await page.evaluate(() => ({ stops: (window as unknown as { stops: number[] }).stops, end: scrollY }));
    expect(stops.length).toBeGreaterThan(0);
    expect(end).toBeLessThanOrEqual(stops[0]!);
    const a: number = await page.evaluate(() => scrollY);
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => scrollY)).toBe(a);
    expect(problems).toEqual([]);
    await context.close();
  }, 30000);
});

describe('the Home workstation link after input that does not scroll (Astra and Sol, round 34)', () => {
  // a press on the page's margin or a sideways wheel counted as the visitor taking the scroll over, though the glide ran
  // on; reduced motion switched on then let it glide up to 1,527 px more
  it.each([
    ['chromium', 'margin'],
    ['chromium', 'sideways'],
    ['firefox', 'margin'],
    ['firefox', 'sideways'],
  ] as const)('reduced motion switched on mid-glide still lands it at once, %s (%s)', async (engine, how) => {
    const { page, context, problems } = await open('/', { engine, viewport: DESK });
    await page.waitForTimeout(300);
    await page.evaluate(() => document.querySelector<HTMLElement>('a[data-station-link]')!.click());
    await page.waitForTimeout(50);
    if (how === 'margin') await page.mouse.click(2, 450);
    else {
      await page.mouse.move(700, 450);
      await page.mouse.wheel(200, 0);
    }
    await page.waitForTimeout(40);
    await calm(page);
    const landed: number = await page.evaluate(() => scrollY);
    await page.waitForTimeout(500);
    expect(landed).toBeGreaterThan(0);
    expect(await page.evaluate(() => scrollY)).toBe(landed);
    expect(problems).toEqual([]);
    await context.close();
  }, 30000);
});

describe('the Home workstation link, round 35 (Sol, Fable and Astra)', () => {
  // Sol and Fable: Shift+Tab during the glide took focus back to the link, and the second landing a frame later put
  // the page back at Ask, the focused link 1,277 px above the screen
  it.each([
    ['chromium', DESK],
    ['chromium', { width: 390, height: 844 }],
    ['firefox', DESK],
  ] as const)('Shift+Tab during the glide leaves the link it focuses on screen, %s %o', async (engine, viewport) => {
    const { page, context, problems } = await open('/', { engine, viewport });
    await page.waitForTimeout(300);
    await page.evaluate(() => document.querySelector<HTMLElement>('a[data-station-link]')!.click());
    await page.waitForTimeout(80);
    await page.keyboard.press('Shift+Tab');
    await page.waitForTimeout(1500);
    const seen = await page.evaluate(() => {
      const active = document.activeElement as HTMLElement;
      const r = active.getBoundingClientRect();
      return { link: active.matches('a[data-station-link]'), onScreen: r.bottom > 0 && r.top < innerHeight };
    });
    expect(seen).toEqual({ link: true, onScreen: true });
    expect(problems).toEqual([]);
    await context.close();
  }, 30000);

  // Astra: the landing was chosen by the window's height at the press, so a window shrunk during the glide put the field
  // 134 px below it, and one turned on its side left the form's foot 29 px below
  it.each(['chromium', 'firefox'] as const)('a window resized during the glide lands with the field and its button in view, %s', async (engine) => {
    for (const [from, to, type] of [
      [{ width: 320, height: 640 }, { width: 320, height: 256 }, true],
      [{ width: 390, height: 844 }, { width: 844, height: 390 }, false],
    ] as const) {
      const { page, context, problems } = await open('/', { engine, viewport: from });
      await page.waitForTimeout(300);
      await page.evaluate(() => document.querySelector<HTMLElement>('a[data-station-link]')!.click());
      await page.waitForTimeout(80);
      await page.setViewportSize(to);
      await page.waitForTimeout(60);
      if (type) await page.keyboard.type('a');
      await page.waitForTimeout(1500);
      const seen = await page.evaluate(() => {
        const inView = (r: DOMRect) => r.top >= 0 && r.bottom <= innerHeight + 1;
        return {
          focused: document.activeElement?.id,
          field: inView(document.getElementById('ask-question')!.getBoundingClientRect()),
          button: inView(document.querySelector('.home-ask__go')!.getBoundingClientRect()),
        };
      });
      expect(seen, `${from.width}x${from.height} to ${to.width}x${to.height}`).toEqual({ focused: 'ask-question', field: true, button: true });
      expect(problems).toEqual([]);
      await context.close();
    }
  }, 60000);

  // Astra: a middle-button press on the margin counted as taking the scroll over, so reduced motion let the glide run on
  it('reduced motion switched on after a middle-button press on the margin still lands the glide at once', async () => {
    const { page, context, problems } = await open('/', { engine: 'chromium', viewport: DESK });
    await page.waitForTimeout(300);
    await page.evaluate(() => document.querySelector<HTMLElement>('a[data-station-link]')!.click());
    await page.waitForTimeout(50);
    await page.mouse.click(2, 450, { button: 'middle' });
    await page.waitForTimeout(40);
    await calm(page);
    const landed: number = await page.evaluate(() => scrollY);
    await page.waitForTimeout(500);
    expect(landed).toBeGreaterThan(0);
    expect(await page.evaluate(() => scrollY)).toBe(landed);
    expect(problems).toEqual([]);
    await context.close();
  }, 30000);
});

describe('the Home workstation link, round 36 (Astra)', () => {
  // a sideways swipe counted as taking the scroll over, so reduced motion let the glide run on 1,225 px
  it('at 390 px a sideways swipe during the glide leaves it landing at once under reduced motion', async () => {
    const { page, context, problems } = await open('/', { engine: 'chromium', viewport: { width: 390, height: 844 }, hasTouch: true });
    await page.waitForTimeout(300);
    await page.evaluate(() => document.querySelector<HTMLElement>('a[data-station-link]')!.click());
    await page.waitForTimeout(60);
    const cdp = await context.newCDPSession(page);
    const point = (x: number) => [{ x, y: 360, id: 1 }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point(75) });
    for (let x = 90; x <= 148; x += 15) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: point(x) });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await calm(page);
    const landed: number = await page.evaluate(() => scrollY);
    await page.waitForTimeout(500);
    expect(landed).toBeGreaterThan(0);
    expect(await page.evaluate(() => scrollY)).toBe(landed);
    expect(problems).toEqual([]);
    await context.close();
  }, 30000);
});

describe('the Home workstation link once the visitor scrolls away (Sol, Astra and Fable, round 33)', () => {
  // arrived at Ask and scrolled away from it, by wheel or by a scroll the page hears no input for, the visitor is not
  // pulled back to Ask when reduced motion is switched on
  it.each(['wheel', 'script'] as const)('reduced motion switched on after scrolling away moves nothing (%s)', async (how) => {
    const { page, context, problems } = await open('/', { engine: 'chromium', viewport: DESK });
    await page.waitForTimeout(300);
    await page.evaluate(() => document.querySelector<HTMLElement>('a[data-station-link]')!.click());
    await page.waitForTimeout(how === 'wheel' ? 200 : 1000);
    if (how === 'wheel') {
      await page.mouse.move(700, 450);
      await page.mouse.wheel(0, -600);
    } else await page.evaluate(() => window.scrollBy({ top: -600, behavior: 'instant' }));
    // the page still again: no scroll for 300 ms
    await page.evaluate(
      () =>
        new Promise<void>((ok) => {
          let t = setTimeout(ok, 300);
          addEventListener('scroll', () => (clearTimeout(t), (t = setTimeout(ok, 300))));
        }),
    );
    const away: number = await page.evaluate(() => scrollY);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.waitForTimeout(300);
    // not pulled back the 600 px to Ask (a wheel's own last pixels may still settle)
    expect(Math.abs((await page.evaluate(() => scrollY)) - away)).toBeLessThan(20);
    expect(problems).toEqual([]);
    await context.close();
  }, 30000);
});

describe('the Home title back through the header\'s edge (Sol, round 30)', () => {
  // the title's bottom edge resting exactly on the header's: a share of 0, after which Firefox reported nothing more
  it.each([
    ['firefox', { width: 390, height: 844 }],
    ['firefox', { width: 844, height: 390 }],
    ['chromium', { width: 390, height: 844 }],
  ] as const)('the rise plays on once the title is uncovered, %s %o', async (engine, viewport) => {
    const { page, context, problems } = await open('/#ask', { engine, viewport });
    await page.waitForTimeout(300);
    const bottomAt = async (delta: number) => {
      await page.evaluate((delta: number) => {
        const el = document.getElementById('home-title')!;
        const header = document.querySelector('.site-header')!.getBoundingClientRect().bottom;
        window.scrollTo({ top: scrollY + el.getBoundingClientRect().bottom - header - delta, behavior: 'instant' });
      }, delta);
      await page.waitForTimeout(120);
    };
    await bottomAt(-20);
    await bottomAt(0);
    await bottomAt(20);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.waitForFunction(() => document.getElementById('home-title')!.hasAttribute('data-entrance-done'), null, { timeout: 3000 });
    expect(problems).toEqual([]);
    await context.close();
  }, 30000);
});

describe('the Home entrance and a motion preference changed mid-visit', () => {
  const rises = (page: Any) =>
    page.evaluate(() => document.getAnimations().filter((a) => (a as CSSAnimation).animationName === 'home-rise').length);

  it.each([DESK, { width: 390, height: 844 }])('motion allowed only after arriving at #ask with reduced motion starts no entrance, off screen or back at the hero (%o)', async (viewport) => {
    const { page, context, problems } = await open('/#ask', { viewport, reduce: true });
    await page.waitForTimeout(300);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.waitForTimeout(400);
    expect(await rises(page)).toBe(0);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(300);
    expect(await rises(page)).toBe(0);
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('.home-hero__title')!).opacity)).toBe('1');
    expect(problems).toEqual([]);
    await context.close();
  }, 30000);

  it('an entrance that has played does not play again when reduced motion is turned on and off', async () => {
    const { page, context, problems } = await open('/', { viewport: DESK });
    await page.waitForFunction(() => document.getAnimations().every((a) => (a as CSSAnimation).animationName !== 'home-rise'), null, { timeout: 3000 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.waitForTimeout(150);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.waitForTimeout(150);
    expect(await rises(page)).toBe(0);
    expect(problems).toEqual([]);
    await context.close();
  }, 30000);
});

describe('narrow phones', () => {
  it.each([
    [320, 568],
    [360, 740],
  ])('at %i px every hero computer keeps its picture inside its screen: no word is cut at either edge', async (width, height) => {
    for (const reduce of [true, false])
      for (const path of ['/', '/experience', '/projects', '/collaboration', '/contact', '/blog']) {
        const { page, context } = await open(path, { viewport: { width, height }, reduce });
        await page.waitForTimeout(300);
        const cut = await page.evaluate(() => {
          // Home's workstation draws its own frame; every other hero sits in the shared computer
          const screen = document.querySelector('.computer__screen') ?? document.querySelector('.home-station__stage');
          if (!screen) return ['no screen'];
          const s = screen.getBoundingClientRect();
          // every element that carries words of its own, drawn, and past the screen's left or right edge
          return [...screen.querySelectorAll<HTMLElement>('*')]
            .filter((el) => {
              const r = el.getBoundingClientRect();
              const words = [...el.childNodes].some((n) => n.nodeType === 3 && (n.textContent ?? '').trim());
              return words && r.width > 0 && getComputedStyle(el).visibility !== 'hidden' && (r.left < s.left - 1 || r.right > s.right + 1);
            })
            .map((el) => `${el.className} "${(el.textContent ?? '').trim().slice(0, 24)}"`);
        });
        expect(cut, `${path} at ${width} px, reduced motion ${reduce}`).toEqual([]);
        await context.close();
      }
  }, 60000);
});

describe('reduced motion', () => {
  it.each([
    ['desktop', DESK],
    ['phone', PHONE],
  ])('%s: the heroes and the drawing are their stills, nothing written', async (_, viewport) => {
    for (const path of ['/projects', '/collaboration']) {
      const { page, context, problems } = await open(path, { viewport, reduce: true });
      await page.evaluate(() => document.querySelector('[data-s1]')?.scrollIntoView({ block: 'center' }));
      await page.waitForTimeout(1500);
      const state = await page.evaluate(() => ({
        // every style a scene writes (the still's own: the unselected labels' opacity:0)
        written: [...document.querySelectorAll<HTMLElement>('[data-scene] *, [data-s1], [data-s1] *')].filter(
          (el) =>
            /transform|opacity|visibility|stroke|clip-path|height/.test(el.getAttribute('style') ?? '') &&
            !(el.matches('[data-scene-selected]') && el.getAttribute('style') === 'opacity:0'),
        ).length,
        marks: performance.getEntriesByType('mark').filter((m) => m.name.startsWith('motion:')).length,
        lines: [...document.querySelectorAll('.s1-lines, .s1p [data-s1-path]')].every((el) => getComputedStyle(el).opacity === '1'),
      }));
      expect(state).toEqual({ written: 0, marks: 0, lines: true });
      expect(problems).toEqual([]);
      await context.close();
    }
  }, 40000);
});
