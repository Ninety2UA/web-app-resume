// The Contact and Blog hero computers on the built site (.vercel/output/static; run the build first), in a real
// browser (Playwright, Chromium), at 1440 and 390:
// - each plays its loop while its screen is on screen and holds its frame once it is scrolled away;
// - its first frame is the designed still: the same pixels as the reduced-motion page;
// - the largest text is painted before the scene plays its first frame;
// - with reduced motion it shows the still and writes nothing;
// - the Contact window's foot rises to the receipt, which reads back jane@example.com; the Blog's caret rides 3 px
//   after the line it writes, and the phone draft's third line opens its own room (the window grows by 14 px);
// - no console error and no content security policy violation.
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
const SIZES = [[1440, 900], [390, 844]] as const;
const SCENES = [
  { path: '/contact', root: '[data-contact-screen]', mark: 'motion:contact' },
  { path: '/blog', root: '[data-blog-desk]', mark: 'motion:blog' },
] as const;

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

/** A page that collects console errors, page errors, CSP violations and the largest contentful paints. */
async function open(width: number, height: number, reduce = false) {
  const page: Page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: reduce ? 'reduce' : 'no-preference' });
  const problems: string[] = [];
  page.on('console', (m: { type(): string; text(): string }) => m.type() === 'error' && problems.push(m.text()));
  page.on('pageerror', (e: Error) => problems.push(String(e)));
  await page.addInitScript(() => {
    const w = window as unknown as { __csp: string[]; __lcp: { t: number; size: number; text: boolean }[] };
    w.__csp = [];
    w.__lcp = [];
    document.addEventListener('securitypolicyviolation', (e) => w.__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as PerformanceEntry[] & { size: number; url: string }[]) w.__lcp.push({ t: e.startTime, size: e.size, text: !e.url });
    }).observe({ type: 'largest-contentful-paint', buffered: true });
  });
  return { page, problems };
}
const violations = (page: Page): Promise<string[]> => page.evaluate(() => (window as unknown as { __csp: string[] }).__csp);
const markAt = (page: Page, name: string): Promise<number | null> =>
  page.evaluate((n: string) => performance.getEntriesByName(n)[0]?.startTime ?? null, name);
/** Every inline style the scene can write under its screen, as one string. */
const state = (page: Page, root: string): Promise<string> =>
  page.evaluate((r: string) => [...document.querySelectorAll<HTMLElement>(`${r} *`)].map((el) => el.style.cssText).join('|'), root);
/** The screen's box on the page, for a clipped screenshot (a locator screenshot would wait on the page's frames). */
const clipOf = (page: Page, root: string) =>
  page.evaluate((r: string) => {
    const b = document.querySelector(r)!.closest('[data-computer-screen]')!.getBoundingClientRect();
    return { x: b.x, y: b.y, width: b.width, height: b.height };
  }, root);

/** The share of pixels that differ by more than a hair between two PNGs (decoded in the browser). */
async function differ(a: Buffer, b: Buffer): Promise<number> {
  const page: Page = await browser.newPage();
  const share = await page.evaluate(
    async ([x, y]: string[]) => {
      const load = async (src: string) => {
        const img = new Image();
        img.src = `data:image/png;base64,${src}`;
        await img.decode();
        const c = document.createElement('canvas');
        c.width = img.width;
        c.height = img.height;
        const g = c.getContext('2d')!;
        g.drawImage(img, 0, 0);
        return g.getImageData(0, 0, c.width, c.height);
      };
      const [p, q] = await Promise.all([load(x), load(y)]);
      if (p.width !== q.width || p.height !== q.height) return 1;
      let off = 0;
      for (let i = 0; i < p.data.length; i += 4) {
        const d = Math.max(Math.abs(p.data[i] - q.data[i]), Math.abs(p.data[i + 1] - q.data[i + 1]), Math.abs(p.data[i + 2] - q.data[i + 2]));
        if (d > 24) off++;
      }
      return off / (p.width * p.height);
    },
    [a.toString('base64'), b.toString('base64')],
  );
  await page.close();
  return share;
}

/** A page on a paused clock: the scene plays only as far as the test runs the clock. */
async function paused(path: string, width: number, height: number) {
  const { page, problems } = await open(width, height);
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1);
  await page.goto(`${origin}${path}`, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  // let the IntersectionObserver report (it runs with rendering, not with the paused clock)
  await page.waitForTimeout(400);
  return { page, problems };
}

describe.each(SCENES)('$path', ({ path, root, mark }) => {
  it.each(SIZES)('at %i px it plays while on screen and holds its frame once scrolled away', async (width, height) => {
    const { page, problems } = await open(width, height);
    await page.goto(`${origin}${path}`);
    await page.waitForFunction((n: string) => performance.getEntriesByName(n).length > 0, mark, { timeout: 10000 });
    const first = await state(page, root);
    await page.waitForTimeout(2000);
    expect(await state(page, root)).not.toBe(first);
    // scrolled away: the hero is far above the view
    await page.evaluate(() => document.querySelector('[data-close]')!.scrollIntoView({ block: 'end' }));
    await page.waitForTimeout(300);
    const away = await state(page, root);
    await page.waitForTimeout(2000);
    expect(await state(page, root)).toBe(away);
    // back on screen it goes on from where it stopped
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(2000);
    expect(await state(page, root)).not.toBe(away);
    expect(problems).toEqual([]);
    expect(await violations(page)).toEqual([]);
    await page.close();
  }, 40000);

  it.each(SIZES)('at %i px its first frame is the designed still, painted after the largest text', async (width, height) => {
    const still = await open(width, height, true);
    await still.page.goto(`${origin}${path}`, { waitUntil: 'load' });
    await still.page.evaluate(() => document.fonts.ready);
    await still.page.waitForTimeout(400);
    const stillShot = await still.page.screenshot({ clip: await clipOf(still.page, root) });
    // reduced motion: no scene starts, nothing is written
    expect(await markAt(still.page, mark)).toBeNull();
    expect(
      await still.page.evaluate(
        (r: string) => [...document.querySelectorAll<HTMLElement>(`${r} *`)].filter((el) => el.style.transform || el.style.opacity || el.style.visibility).length,
        root,
      ),
    ).toBe(0);
    expect(still.problems).toEqual([]);
    expect(await violations(still.page)).toEqual([]);
    await still.page.close();

    const { page, problems } = await paused(path, width, height);
    await page.clock.runFor(150);
    // the scene has drawn its first frames (the paused clock's performance object keeps no marks)
    expect(await state(page, root)).toContain('translate3d(0px, 0px, 0px)');
    const shot = await page.screenshot({ clip: await clipOf(page, root) });
    expect(await differ(stillShot, shot)).toBeLessThan(0.002);
    expect(problems).toEqual([]);
    await page.close();

    // the largest text lands before the scene's first frame
    const live = await open(width, height);
    await live.page.goto(`${origin}${path}`);
    await live.page.waitForFunction((n: string) => performance.getEntriesByName(n).length > 0, mark, { timeout: 10000 });
    await live.page.waitForTimeout(500);
    const lcp = await live.page.evaluate(() => (window as unknown as { __lcp: { t: number; size: number; text: boolean }[] }).__lcp);
    // the plan's rule (Verification): the largest text is painted before the motion starts. The preloaded
    // wallpaper may land a frame after the scene's first mark; when it outgrows the text before any text entry
    // is recorded, the first contentful paint stands for the text
    expect(lcp.length).toBeGreaterThan(0);
    const texts = lcp.filter((e: { text: boolean }) => e.text);
    const fcp: number = await live.page.evaluate(() => performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? Infinity);
    const largest = texts.length ? texts.reduce((a: { size: number }, b: { size: number }) => (b.size > a.size ? b : a)) : { t: fcp };
    expect(largest.t).toBeLessThanOrEqual((await markAt(live.page, mark))!);
    await live.page.close();
  }, 40000);
});

describe('the Contact loop', () => {
  it.each([
    [1440, 900, 'desk'],
    [390, 844, 'phone'],
  ] as const)('at %i px the window rises to the receipt, which reads back jane@example.com', async (width, height, layout) => {
    const { page, problems } = await paused('/contact', width, height);
    const at = `[data-screen-layout="${layout}"]`;
    const read = () =>
      page.evaluate((s: string) => {
        const l = document.querySelector(s)!;
        const mail = l.querySelector<HTMLElement>('[data-screen-window]')!;
        const sent = l.querySelector<HTMLElement>('[data-screen-sent]')!;
        const bar = mail.querySelector<HTMLElement>('.contact-screen__titlebar')!;
        return {
          height: mail.offsetHeight,
          receipt: bar.offsetHeight + sent.offsetHeight + 2,
          sent: getComputedStyle(sent).visibility,
          line: sent.querySelector('.contact-screen__sent-line')!.textContent,
        };
      }, at);
    await page.clock.runFor(150);
    const before = await read();
    expect(before.sent).toBe('hidden');
    expect(before.height).toBe(layout === 'desk' ? 380 : 247);
    // L 1.6: sent; the foot has risen (0.92 to 1.24 s) and the receipt holds
    await page.clock.runFor(1500);
    const after = await read();
    expect(after.sent).toBe('visible');
    expect(after.height).toBe(after.receipt);
    expect(after.receipt).toBe(layout === 'desk' ? 151 : 124);
    expect(after.line).toBe("I'll reply to jane@example.com within 24 hours.");
    expect(problems).toEqual([]);
    await page.close();
  }, 30000);
});

describe('the Blog loop', () => {
  it.each([
    [1440, 900, 'desktop'],
    [390, 844, 'phone'],
  ] as const)('at %i px the caret rides 3 px after the line it writes, and the phone draft opens room for its third line', async (width, height, layout) => {
    const { page, problems } = await paused('/blog', width, height);
    const at = `.blog-desk__${layout}`;
    const read = () =>
      page.evaluate((s: string) => {
        const l = document.querySelector(s)!;
        const caret = l.querySelector('[data-desk-caret]')!.getBoundingClientRect();
        const win = l.querySelector<HTMLElement>('[data-desk-window]')!;
        const lines = [...l.querySelectorAll('[data-desk-line]')].map((el) => el.getBoundingClientRect());
        return { caret: { x: caret.x, y: caret.y + caret.height / 2 }, lines: lines.map((b) => ({ right: b.right, mid: b.y + b.height / 2, w: b.width })), height: win.offsetHeight };
      }, at);
    await page.clock.runFor(150);
    const start = await read();
    // the poster: the caret 3 px after the board's 44% (phone 40%) line, on its middle
    const last = start.lines[1];
    expect(Math.abs(start.caret.x - (last.right + 3))).toBeLessThan(0.6);
    expect(Math.abs(start.caret.y - last.mid)).toBeLessThan(0.6);
    // L 6.9: the sentence goes on (6.30 to 7.55): the line has grown and the caret rides it
    await page.clock.runFor(1500);
    const typing = await read();
    expect(typing.lines[1].w).toBeGreaterThan(last.w + 20);
    expect(Math.abs(typing.caret.x - (typing.lines[1].right + 3))).toBeLessThan(0.6);
    // L 8.2: on to the third line (desktop 7.70 to 8.30; phone 7.90 to 8.45); the phone window has grown by its room
    await page.clock.runFor(1300);
    const third = await read();
    expect(third.lines[2].w).toBeGreaterThan(10);
    expect(Math.abs(third.caret.x - (third.lines[2].right + 3))).toBeLessThan(0.6);
    expect(Math.abs(third.caret.y - third.lines[2].mid)).toBeLessThan(0.6);
    expect(third.height - start.height).toBe(layout === 'phone' ? 14 : 0);
    expect(problems).toEqual([]);
    await page.close();
  }, 30000);
});
