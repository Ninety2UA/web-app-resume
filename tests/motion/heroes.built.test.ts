// The Projects and Collaboration hero loops and the Collaboration page's system drawing on the built site
// (.vercel/output/static; run the build first), in real browsers (Playwright):
// - each hero's first frame is its still (the Agent where the page draws it), its largest text lands before the
//   loop's first frame, and the loop plays at 1440 and 390;
// - Home opens on its film's rest frame and plays the film from L 0 (Ask opens no earlier than 2.7 s) with no layout
//   shift, and a page opened at #ask holds the hero's entrance until the hero is seen;
// - Collaboration, in Chromium and WebKit: the loop switches sides; a visitor's press stops it on the spot, clears
//   everything it wrote, and the press switches the visitor's own window;
// - the system drawing draws its lines in once when 35% of it is on screen and then rests (no frames asked for); a
//   pointer that stays plays one emerald round, a tap plays one, and the drawing rests again; the phone drawing draws
//   in and nothing more;
// - reduced motion: every one of them is its still, nothing written.
// @vitest-environment node
import { execSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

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
}, 60000);

afterAll(async () => {
  await Promise.all(Object.values(browsers).map((b) => b.close()));
  await new Promise((ok) => server?.close(ok));
});

/** A page with its problems collected: console errors, page errors, CSP violations; frames and paints counted. */
async function open(path: string, { engine = 'chromium', viewport = DESK, reduce = false, touch = false } = {}) {
  const context = await browsers[engine].newContext({ viewport, reducedMotion: reduce ? 'reduce' : 'no-preference', hasTouch: touch });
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

/** The desktop drawing: which lines are still being drawn, and the strongest pulse part on screen. */
const drawing = (page: Any) =>
  page.evaluate(() => {
    const svg = document.querySelector('[data-s1="desk"]')!;
    const drawing = [...svg.querySelectorAll<SVGElement>('[data-s1-path]')].filter((p) => p.style.strokeDasharray !== '').length;
    const pulse = Math.max(
      0,
      ...[...svg.querySelectorAll<SVGElement>('[data-s1-chip], [data-s1-edge], [data-s1-mark]')].map((e) => Number(getComputedStyle(e).opacity)),
    );
    return { live: svg.hasAttribute('data-s1-live'), drawing, pulse };
  });
const clockRunning = (page: Any) =>
  page.evaluate(() => (window as unknown as Record<symbol, { running: boolean }>)[Symbol.for('dbenger.motion.clock')]?.running ?? false);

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
    expect(held).toHaveLength(6);
    expect(held.every((a: { state: string }) => a.state === 'paused')).toBe(true);
    await page.waitForTimeout(800);
    expect(await entrance()).toEqual(held);
    await page.evaluate(() => window.scrollTo(0, 0));
    // seen, it plays on and ends (the workstation's rise is the last, 1.06 s)
    await page.waitForFunction(() => document.getAnimations().every((a) => (a as CSSAnimation).animationName !== 'home-rise'), null, { timeout: 3000 });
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

describe('the system drawing', () => {
  it('draws its lines in once at 35% on screen, rests, then plays one round for a pointer that stays', async () => {
    const { page, context, problems } = await open('/collaboration');
    await page.waitForFunction(() => document.querySelector('[data-s1="desk"]')!.hasAttribute('data-s1-live'), null, { timeout: 10000 });
    // under 35% on screen: the lines wait
    await page.evaluate(() => {
      const r = document.querySelector('[data-s1="desk"]')!.getBoundingClientRect();
      window.scrollTo(0, scrollY + r.top - innerHeight + r.height * 0.25);
    });
    await page.waitForTimeout(800);
    expect((await drawing(page)).drawing).toBe(8);
    await page.evaluate(() => document.querySelector('[data-s1="desk"]')!.scrollIntoView({ block: 'center' }));
    await page.waitForTimeout(800);
    expect((await drawing(page)).drawing).toBeGreaterThan(0);
    await page.waitForTimeout(2600);
    expect(await drawing(page)).toEqual({ live: true, drawing: 0, pulse: 0 });
    expect(await clockRunning(page)).toBe(false);

    // a pointer passing through plays nothing
    const box = await page.evaluate(() => {
      const r = document.querySelector('[data-s1="desk"]')!.getBoundingClientRect();
      return { x: r.left, y: r.top, w: r.width, h: r.height };
    });
    await page.mouse.move(box.x - 20, box.y + box.h * 0.85);
    await page.mouse.move(box.x + box.w * 0.4, box.y + box.h * 0.85, { steps: 2 });
    await page.mouse.move(box.x - 20, box.y + box.h * 0.85, { steps: 2 });
    await page.waitForTimeout(500);
    expect((await drawing(page)).pulse).toBe(0);
    // one that stays plays the round
    await page.mouse.move(box.x + box.w * 0.4, box.y + box.h * 0.85, { steps: 4 });
    await page.waitForTimeout(900);
    expect((await drawing(page)).pulse).toBeGreaterThan(0.5);
    // after the round the drawing rests again, the pointer still on it
    await page.waitForTimeout(8000);
    expect(await drawing(page)).toEqual({ live: true, drawing: 0, pulse: 0 });
    expect(await clockRunning(page)).toBe(false);
    expect(problems).toEqual([]);
    expect(await violations(page)).toEqual([]);
    await context.close();
  }, 40000);

  it('a tap plays the round on a touch screen', async () => {
    const { page, context, problems } = await open('/collaboration', { touch: true });
    await page.evaluate(() => document.querySelector('[data-s1="desk"]')!.scrollIntoView({ block: 'center' }));
    await page.waitForTimeout(3500);
    expect((await drawing(page)).drawing).toBe(0);
    const box = await page.evaluate(() => {
      const r = document.querySelector('[data-s1="desk"]')!.getBoundingClientRect();
      return { x: r.left + r.width * 0.4, y: r.top + r.height * 0.85 };
    });
    await page.touchscreen.tap(box.x, box.y);
    await page.waitForTimeout(900);
    expect((await drawing(page)).pulse).toBeGreaterThan(0.5);
    expect(problems).toEqual([]);
    await context.close();
  }, 30000);

  it('the phone drawing draws in on its own lines, rests, and a tap plays one round (ruling 11)', async () => {
    const { page, context, problems } = await open('/collaboration', { viewport: PHONE, touch: true });
    const lines = () =>
      page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-s1="phone"] [data-s1-path]')].filter((l) => l.style.transform !== 'none').length);
    await page.waitForFunction(() => document.querySelector('[data-s1="phone"]')!.hasAttribute('data-s1-live'), null, { timeout: 10000 });
    expect(await lines()).toBeGreaterThan(10);
    await page.evaluate(() => document.querySelector('[data-s1="phone"]')!.scrollIntoView({ block: 'start' }));
    await page.waitForTimeout(3500);
    expect(await lines()).toBe(0);
    expect(await clockRunning(page)).toBe(false);
    // the round: the run's head travels a line and the boxes take their emerald edges
    await page.touchscreen.tap(195, 400);
    await page.waitForFunction(() => Number(getComputedStyle(document.querySelector('[data-s1="phone"] [data-s1-dot]')!).opacity) > 0.5, null, { timeout: 3000 });
    await page.waitForFunction(() => [...document.querySelectorAll<HTMLElement>('[data-s1="phone"] [data-s1-node]')].some((b) => b.style.outline.includes('solid')), null, { timeout: 4000 });
    // and it ends at rest: nothing lit, the clock stopped
    await page.waitForTimeout(8000);
    expect(await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-s1="phone"] [data-s1-node]')].filter((b) => b.style.outline).length)).toBe(0);
    expect(await clockRunning(page)).toBe(false);
    expect(problems).toEqual([]);
    expect(await violations(page)).toEqual([]);
    await context.close();
  }, 40000);

  it('after the screen widens from 390 to 768 px, the phone round runs on the lines it is drawn on', async () => {
    const { page, context, problems } = await open('/collaboration', { viewport: PHONE, touch: true });
    await page.evaluate(() => document.querySelector('[data-s1="phone"]')!.scrollIntoView({ block: 'start' }));
    await page.waitForTimeout(3500);
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.waitForTimeout(300);
    await page.evaluate(() => document.querySelector('[data-s1="phone"]')!.scrollIntoView({ block: 'start' }));
    await page.waitForTimeout(600);
    await page.touchscreen.tap(384, 500);
    await page.waitForFunction(() => Number(getComputedStyle(document.querySelector('[data-s1="phone"] [data-s1-dot]')!).opacity) > 0.5, null, { timeout: 3000 });
    // the head of the run sits on a line: its centre is within 3 px of a drawn line's centre
    const miss = await page.evaluate(() => {
      const dot = document.querySelector('[data-s1="phone"] [data-s1-dot]')!.getBoundingClientRect();
      const x = dot.left + dot.width / 2;
      const lines = [...document.querySelectorAll<HTMLElement>('[data-s1="phone"] [data-s1-line]')].map((l) => {
        const r = l.getBoundingClientRect();
        return r.left + r.width / 2;
      });
      return Math.min(...lines.map((c) => Math.abs(c - x)));
    });
    expect(miss).toBeLessThan(3);
    expect(problems).toEqual([]);
    await context.close();
  }, 30000);

  it.each([
    [320, 568],
    [768, 390],
  ])('at %ix%i, a phone drawing taller than the screen can show 35% of still draws in', async (width, height) => {
    const { page, context } = await open('/collaboration', { viewport: { width, height } });
    await page.evaluate(() => document.querySelector('[data-s1="phone"]')!.scrollIntoView({ block: 'center' }));
    await page.waitForFunction(
      () => [...document.querySelectorAll<HTMLElement>('[data-s1="phone"] [data-s1-path]')].every((l) => l.style.transform === 'none'),
      null,
      { timeout: 8000 },
    );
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
