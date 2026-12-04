// Home's "Audit, build, operate" in motion on the built site (.vercel/output/static; run the build first), in real
// browsers (Playwright; Firefox and WebKit where they are installed), with a motion clock the test turns by hand:
// - what moves sits exactly on the drawing at every width, also where it is scaled and after the window changes width
//   in the middle of a round, and each ink time covers its grey one;
// - the first frame, the still with reduced motion and the page without script are the same picture;
// - it moves nothing else, and print shows the drawing alone.
// The times are checked in method.test.ts.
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
let server: Server;
let origin = '';

beforeAll(async () => {
  if (!existsSync(`${STATIC}index.html`)) throw new Error(`no prerendered site in ${STATIC}: run the build first`);
  server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
    const file = [path, `${path}/index.html`].map((p) => `${STATIC}${p.replace(/^\//, '')}`).find((f) => existsSync(f) && statSync(f).isFile());
    if (!file) return res.writeHead(404).end();
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
  });
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  const address = server.address();
  origin = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
  for (const engine of ENGINES) browsers[engine] = await playwright[engine].launch();
}, 60_000);

afterAll(async () => {
  await Promise.all(Object.values(browsers).map((b) => b.close()));
  await new Promise((ok) => server?.close(ok));
});

/** Home with the section in the middle of the screen, its problems collected. The clock moves only when turned. */
async function open(width: number, { engine = 'chromium', reduce = false, script = true } = {}) {
  const context = await browsers[engine].newContext({
    viewport: { width, height: 1000 },
    reducedMotion: reduce ? 'reduce' : 'no-preference',
    javaScriptEnabled: script,
  });
  const page = await context.newPage();
  const problems: string[] = [];
  page.on('console', (m: Any) => m.type() === 'error' && problems.push(m.text()));
  page.on('pageerror', (e: Error) => problems.push(String(e)));
  await page.addInitScript(() => {
    const ticks = new Set<(dt: number) => void>();
    const w = window as Any;
    w[Symbol.for('dbenger.motion.clock')] = {
      add: (tick: (dt: number) => void) => ticks.add(tick),
      remove: (tick: (dt: number) => void) => ticks.delete(tick),
      get running() {
        return ticks.size > 0;
      },
    };
    w.__turn = (dt: number) => [...ticks].forEach((tick) => tick(dt));
  });
  await page.goto(`${origin}/`);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.evaluate(() => document.querySelector('.home-method__body')!.scrollIntoView({ block: 'center', behavior: 'instant' }));
  return { page, context, problems };
}

/** Turns the clock until the job shows, so the scene is known to be on screen, then on to `t` seconds in. The scene is
 * first waited for on its own (its first frame leaves the "motion:method" mark), with a wall-clock limit that a busy
 * machine stays well inside; the clock is then turned inside the page, so the time reached never depends on how fast a
 * round trip is (Astra, round 27: Firefox ran out of its one second at 50 ms of scene time per trip). */
async function turnTo(page: Any, t: number) {
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          (window as Any).__turn(0.05);
          return performance.getEntriesByName('motion:method').length > 0;
        }),
      { timeout: 15_000, interval: 50 },
    )
    .toBe(true);
  // the job starts to fade in at 0.40 s, so it first shows at 0.45 s
  const shown: boolean = await page.evaluate(() => {
    const job = () => Number((document.querySelector('.home-method__job:last-child') as HTMLElement | null)?.style.opacity ?? 0) > 0;
    for (let i = 0; i < 40 && !job(); i++) (window as Any).__turn(0.05);
    return job();
  });
  expect(shown).toBe(true);
  await page.evaluate((more: number) => {
    for (let i = 0; i < Math.round(more / 0.05); i++) (window as Any).__turn(0.05);
  }, t - 0.45);
}

/** The drawing that shows and what is over it: the two boxes, the job's middle in the drawing's own units, and how
 * far each ink time is from its grey one. */
const measure = (page: Any) =>
  page.evaluate(() => {
    const shown = (el: Element) => el.getBoundingClientRect().width > 0;
    const drawing = [...document.querySelectorAll('.home-method__drawing:not(.home-method__over)')].find(shown) as SVGSVGElement;
    const over = [...document.querySelectorAll('.home-method__over')].filter(shown) as SVGSVGElement[];
    const box = (el: Element) => {
      const r = el.getBoundingClientRect();
      return [r.left, r.top, r.width, r.height];
    };
    const job = over[0].lastElementChild!.getBoundingClientRect();
    const d = drawing.getBoundingClientRect();
    const unit = d.width / drawing.viewBox.baseVal.width;
    const off = (a: number[], b: number[]) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
    const words = (el: Node) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      const r = range.getBoundingClientRect();
      return [r.left, r.top, r.width, r.height];
    };
    return {
      overs: over.length,
      apart: off(box(drawing), box(over[0])),
      job: [(job.left + job.width / 2 - d.left) / unit, (job.top + job.height / 2 - d.top) / unit],
      inks: [...document.querySelectorAll('.home-method__duration')].map((p) => off(words(p.firstChild!), words(p.lastElementChild!.firstChild!))),
      wide: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });

/** Where the job is at 13.7 s, halfway through its one and a half rounds. It comes in from the left on the desktop, so
 * it is at the bottom of the circle, and from the top on the phone, so it is on the left. */
const HALFWAY = { across: [872, 156], down: [4, 346] };

describe('"Audit, build, operate" in a browser', () => {
  describe.each(ENGINES)('%s', (engine) => {
    it.each([1440, 1100, 1024, 1023, 768, 390, 320])('at %i px the job sits on the drawing and the ink times on the grey ones', async (width) => {
      const { page, context, problems } = await open(width, { engine });
      await turnTo(page, 13.7);
      const m = await measure(page);
      expect(m.overs).toBe(1);
      expect(m.apart).toBeLessThan(0.02);
      const [x, y] = width >= 1024 ? HALFWAY.across : HALFWAY.down;
      expect(Math.abs(m.job[0] - x)).toBeLessThan(0.1);
      expect(Math.abs(m.job[1] - y)).toBeLessThan(0.1);
      expect(Math.max(...m.inks)).toBeLessThan(0.02);
      expect(m.wide).toBe(0);
      expect(problems).toEqual([]);
      await context.close();
    }, 30_000);

    it('a window that changes width in the middle of a round keeps the job in its place, also between the layouts', async () => {
      const { page, context } = await open(1440, { engine });
      await turnTo(page, 13.7);
      for (const width of [1040, 600, 320, 1440]) {
        await page.setViewportSize({ width, height: 1000 });
        const at = width >= 1024 ? HALFWAY.across : HALFWAY.down;
        await expect.poll(async () => (await measure(page)).job.map((v: number, i: number) => Math.abs(v - at[i]) < 0.1)).toEqual([true, true]);
        expect((await measure(page)).apart).toBeLessThan(0.02);
      }
      await context.close();
    }, 30_000);
  });

  // taken as soon as the page is there, so the hero's entrance may still be playing
  it.each([1440, 390])('at %i px the page before the scene plays, with reduced motion and without script is the same picture', async (width) => {
    const picture = async (options: object) => {
      const { page, context } = await open(width, options);
      expect(await page.locator('[data-method-added]').count()).toBe(0);
      const shot = await page.locator('.home-method__body').screenshot();
      await context.close();
      return shot as Buffer;
    };
    const still = await picture({ script: false, reduce: true });
    expect((await picture({ reduce: true })).equals(still), 'reduced motion').toBe(true);
    expect((await picture({ script: false })).equals(still), 'without script').toBe(true);
    expect((await picture({})).equals(still), 'before the scene plays').toBe(true);
  }, 30_000);

  it('the page stays where it is while the scene starts and plays', async () => {
    const boxes = (page: Any) =>
      page.evaluate(() =>
        [...document.querySelectorAll('.home-method, .home-method *:not([data-method-added], [data-method-added] *)')].map((el) => {
          const r = el.getBoundingClientRect();
          return [r.left, r.top + scrollY, r.width, r.height].map((v) => Math.round(v * 100) / 100).join();
        }),
      );
    for (const width of [1440, 390]) {
      const still = await open(width, { reduce: true });
      const before = await boxes(still.page);
      await still.context.close();
      const { page, context } = await open(width);
      await turnTo(page, 7);
      expect(await boxes(page)).toEqual(before);
      await context.close();
    }
  }, 30_000);

  it.each([1440, 390])('at %i px print shows the drawing alone, mid-round', async (width) => {
    const { page, context } = await open(width);
    await turnTo(page, 7);
    await page.emulateMedia({ media: 'print' });
    expect(
      await page.evaluate(() => [...document.querySelectorAll('[data-method-added]')].map((el) => getComputedStyle(el).display)),
    ).toEqual(['none', 'none', 'none', 'none', 'none']);
    await context.close();
  }, 30_000);
});
