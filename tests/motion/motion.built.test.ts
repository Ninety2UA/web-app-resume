// The motion on the built site (.vercel/output/static; run the build first), in a real browser (Playwright, Chromium):
// - the Home loop advances while the workstation is on screen and stops, frame and all, once it is scrolled away;
// - the largest text of each page with a scene lands before any scene plays its first frame;
// - with reduced motion every scene shows its still and none starts;
// - the logo intro plays on every page load, the first and the second, and no page touches a storage API for it;
// - no page logs a console error or a content security policy violation.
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
const PAGES = ['/', '/experience', '/projects', '/collaboration', '/contact', '/blog'];
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.pdf': 'application/pdf', '.xml': 'application/xml',
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Page = any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let browser: any;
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
  browser = await loadPlaywright().chromium.launch();
}, 30000);

afterAll(async () => {
  await browser?.close();
  await new Promise((ok) => server?.close(ok));
});

/** Collects console errors, page errors and CSP violations, and counts animation frame requests. */
async function open(options: { width: number; height: number; reduce?: boolean }, context?: { newPage(): Promise<Page> }) {
  const page: Page = context
    ? await context.newPage()
    : await browser.newPage({ viewport: { width: options.width, height: options.height }, reducedMotion: options.reduce ? 'reduce' : 'no-preference' });
  const problems: string[] = [];
  page.on('console', (m: { type(): string; text(): string }) => m.type() === 'error' && problems.push(m.text()));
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
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as PerformanceEntry[] & { size: number; url: string; element: Element | null }[])
        w.__lcp.push({ t: e.startTime, size: e.size, text: !e.url });
    }).observe({ type: 'largest-contentful-paint', buffered: true });
  });
  return { page, problems };
}
const frames = (page: Page): Promise<number> => page.evaluate(() => (window as unknown as { __frames: number }).__frames);
const violations = (page: Page): Promise<string[]> => page.evaluate(() => (window as unknown as { __csp: string[] }).__csp);
const marks = (page: Page): Promise<{ name: string; t: number }[]> =>
  page.evaluate(() => performance.getEntriesByType('mark').filter((m) => m.name.startsWith('motion:')).map((m) => ({ name: m.name, t: m.startTime })));

/** What the workstation shows: every value its loop writes. */
const station = (page: Page) =>
  page.evaluate(() => {
    const q = (s: string) => document.querySelector<HTMLElement>(s)!;
    return JSON.stringify([
      q('[data-station-pointer]').style.transform,
      q('[data-station-window="ask"]').style.cssText,
      q('[data-station-window="triforge"]').style.cssText,
      q('[data-station-typed]').style.clipPath,
      q('[data-station-caret]').style.cssText,
      [...document.querySelectorAll<HTMLElement>('[data-station-word]')].map((w) => w.style.opacity).join(),
    ]);
  });

describe('the Home loop on the built page', () => {
  it('advances while the workstation is on screen and stops, frame and all, once it is scrolled away', async () => {
    const { page, problems } = await open({ width: 1440, height: 900 });
    await page.goto(`${origin}/`);
    await page.waitForFunction(() => performance.getEntriesByName('motion:home').length > 0, null, { timeout: 10000 });
    // the loop starts from its rest at 1.1 s and the Agent opens Ask at L 1.66, about 2.8 s into the page
    await page.waitForFunction(() => document.querySelector<HTMLElement>('[data-station-window="ask"]')!.style.visibility === 'visible', null, { timeout: 8000 });
    const playing = await station(page);
    const before = await frames(page);
    await page.waitForTimeout(2000);
    expect(await station(page)).not.toBe(playing);
    expect((await frames(page)) - before).toBeGreaterThan(30);

    // scrolled away: the workstation is far above the view
    await page.evaluate(() => document.getElementById('ask')!.scrollIntoView({ block: 'start' }));
    await page.waitForTimeout(300);
    const away = await station(page);
    const awayFrames = await frames(page);
    await page.waitForTimeout(2000);
    expect(await station(page)).toBe(away);
    expect((await frames(page)) - awayFrames).toBeLessThan(5);

    // back on screen it goes on from where it stopped
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(2500);
    expect(await station(page)).not.toBe(away);
    expect(problems).toEqual([]);
    expect(await violations(page)).toEqual([]);
    await page.close();
  }, 40000);
});

describe('the largest text comes first', () => {
  it.each([
    ['/', 1440, 900],
    ['/', 390, 844],
    ['/experience', 1440, 900],
    ['/experience', 390, 844],
  ] as const)('on %s at %i px the largest text lands before any scene starts', async (path, width, height) => {
    const { page } = await open({ width, height });
    await page.goto(`${origin}${path}`);
    await page.waitForFunction(() => performance.getEntriesByType('mark').some((m) => m.name.startsWith('motion:')), null, { timeout: 10000 });
    await page.waitForTimeout(500);
    const lcp = await page.evaluate(() => (window as unknown as { __lcp: { t: number; size: number; text: boolean }[] }).__lcp);
    // the plan's rule (Verification): the largest text is painted before the motion starts. The preloaded
    // wallpaper may land a frame after the scene's first mark; when it outgrows the text before any text entry
    // is recorded, the first contentful paint stands for the text
    expect(lcp.length).toBeGreaterThan(0);
    const texts = lcp.filter((e: { text: boolean }) => e.text);
    const fcp: number = await page.evaluate(() => performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? Infinity);
    const largest = texts.length ? texts.reduce((a: { size: number }, b: { size: number }) => (b.size > a.size ? b : a)) : { t: fcp };
    const first = Math.min(...(await marks(page)).map((m) => m.t));
    expect(largest.t).toBeLessThanOrEqual(first);
    await page.close();
  }, 30000);
});

describe('reduced motion', () => {
  it.each([[1440, 900], [390, 844]] as const)('at %i px every scene shows its still and none starts', async (width, height) => {
    for (const path of ['/', '/experience', '/contact']) {
      const { page, problems } = await open({ width, height, reduce: true });
      await page.goto(`${origin}${path}`);
      await page.waitForTimeout(1500);
      const state = await page.evaluate(() => {
        const visible = (s: string) => {
          const el = document.querySelector(s);
          return el ? getComputedStyle(el).visibility === 'visible' && getComputedStyle(el).opacity === '1' : null;
        };
        // nothing a scene draws with: no transform written on any of their parts
        const written = [...document.querySelectorAll<HTMLElement>('[data-station-desk] *, [data-scene] *, [data-close] *')].filter(
          (el) => el.style.transform !== '',
        ).length;
        return {
          homeAsk: visible('[data-station-window="ask"]'),
          homeTriforge: visible('[data-station-window="triforge"]'),
          expAsk: visible('[data-scene-window="ask"]'),
          expFiles: visible('[data-scene-window="files"]'),
          expLines: [...document.querySelectorAll('[data-scene-line]')].every((l) => getComputedStyle(l).opacity === '1'),
          closeWord: getComputedStyle(document.querySelector('[data-close-word]')!).opacity,
          closeCaret: getComputedStyle(document.querySelector('[data-close-caret]')!).opacity,
          logoIntro: document.documentElement.hasAttribute('data-logo-intro'),
          written,
        };
      });
      expect(await marks(page)).toEqual([]);
      expect(state.closeWord).toBe('1');
      expect(state.closeCaret).toBe('0');
      expect(state.logoIntro).toBe(false);
      expect(state.written).toBe(0);
      if (path === '/') expect([state.homeAsk, state.homeTriforge]).toEqual([true, false]);
      if (path === '/experience') expect([state.expAsk, state.expFiles, state.expLines]).toEqual([true, false, true]);
      expect(problems).toEqual([]);
      expect(await violations(page)).toEqual([]);
      await page.close();
    }
  }, 40000);
});

describe('the logo intro', () => {
  it('plays on the first page load and on the second, and touches no storage API', async () => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'no-preference' });
    // every reach for device storage, recorded before any page script runs
    await context.addInitScript(() => {
      const w = window as unknown as { __storage: string[] };
      w.__storage = [];
      for (const name of ['sessionStorage', 'localStorage'] as const) {
        const own = Object.getOwnPropertyDescriptor(Window.prototype, name) ?? Object.getOwnPropertyDescriptor(window, name);
        if (!own?.get) continue;
        Object.defineProperty(window, name, {
          configurable: true,
          get() {
            w.__storage.push(name);
            return own.get!.call(window);
          },
        });
      }
      const cookie = Object.getOwnPropertyDescriptor(Document.prototype, 'cookie')!;
      Object.defineProperty(document, 'cookie', {
        configurable: true,
        get() {
          w.__storage.push('cookie');
          return cookie.get!.call(document);
        },
        set(v) {
          w.__storage.push('cookie');
          cookie.set!.call(document, v);
        },
      });
    });
    const { page, problems } = await open({ width: 1440, height: 900 }, context);
    const intro = () =>
      page.evaluate(() => ({
        flag: document.documentElement.hasAttribute('data-logo-intro'),
        climbing: document.getAnimations().filter((a) => (a as CSSAnimation).animationName === 'mark-cell').length,
        storage: [...(window as unknown as { __storage: string[] }).__storage],
        kept: sessionStorage.length + localStorage.length,
      }));
    await page.goto(`${origin}/experience`);
    expect(await intro()).toEqual({ flag: true, climbing: 5, storage: [], kept: 0 });
    await page.goto(`${origin}/projects`);
    expect(await intro()).toEqual({ flag: true, climbing: 5, storage: [], kept: 0 });
    await page.reload();
    expect(await intro()).toEqual({ flag: true, climbing: 5, storage: [], kept: 0 });
    expect(problems).toEqual([]);
    expect(await violations(page)).toEqual([]);
    await context.close();
  }, 30000);
});

describe('the close', () => {
  it.each([
    [390, 0.16],
    [390, 0.48],
    [1440, 0.3],
  ])('types its words where a visitor stops, at %i px with %d of it on screen', async (width, share) => {
    const { page } = await open({ width, height: 900 });
    await page.goto(`${origin}/`);
    await page.evaluate(() => document.fonts.ready);
    const seen = await page.evaluate(async (share: number) => {
      const band = document.querySelector('.close__band')!;
      const box = band.getBoundingClientRect();
      const end = scrollY + box.top - innerHeight + box.height * share;
      for (let y = scrollY; y < end; y += 80) {
        scrollTo({ top: Math.min(end, y + 80), behavior: 'instant' });
        await new Promise(requestAnimationFrame);
      }
      scrollTo({ top: end, behavior: 'instant' });
      const now = band.getBoundingClientRect();
      return (innerHeight - now.top) / now.height;
    }, share);
    expect(seen).toBeCloseTo(share, 1);
    const letters = () =>
      page.evaluate(() => [...document.querySelectorAll('[data-close-char]')].map((c) => Number(getComputedStyle(c).opacity)));
    await expect.poll(async () => (await letters()).every((o: number) => o > 0.9), { timeout: 8000 }).toBe(true);
    expect((await letters()).length).toBeGreaterThan(0);
    await page.close();
  }, 40000);
});

describe('every page', () => {
  it.each(PAGES)('%s plays with no console error and no content security policy violation', async (path) => {
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      const { page, problems } = await open({ width, height });
      await page.goto(`${origin}${path}`);
      // down to the close, so it plays too
      await page.evaluate(() => document.querySelector('[data-close]')?.scrollIntoView({ block: 'center' }));
      await page.waitForTimeout(1500);
      expect(problems).toEqual([]);
      expect(await violations(page)).toEqual([]);
      expect((await marks(page)).map((m) => m.name)).toContain('motion:close');
      await page.close();
    }
  }, 40000);
});
