// A row's open and close on the built site (.vercel/output/static; run the build first). The close once ran on grid
// rows down to 0fr, which keep the content's own padding: a row closed to 68 or 72 px, stopped there for five frames
// and jumped shut. It also moved a tall row's whole height, so a third of 2,272 px went in one frame and most of the
// time was spent below the screen. The animations are paused and stepped here, so a busy machine changes nothing.
// @vitest-environment node
import { execSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const STATIC = `${ROOT}/.vercel/output/static/`;
const TYPES: Record<string, string> = {
  '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml',
  '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2',
};

const load = () => {
  try {
    return createRequire(`${ROOT}/`)('playwright');
  } catch {
    return createRequire(`${execSync('npm root -g', { encoding: 'utf8' }).trim()}/`)('playwright');
  }
};

let server: Server;
let origin = '';

beforeAll(async () => {
  if (!existsSync(STATIC)) throw new Error(`no build at ${STATIC}: run the build first`);
  server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
    const file = [path, `${path}/index.html`].map((p) => join(STATIC, p)).find((p) => existsSync(p) && statSync(p).isFile());
    if (!file) return void res.writeHead(404).end();
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});

afterAll(() => {
  server?.close();
});

const engines = (['chromium', 'webkit', 'firefox'] as const).filter((e) => existsSync(load()[e].executablePath()));

describe.each(engines)('a row opening and closing in %s', (engine) => {
  let browser: any;
  beforeAll(async () => {
    browser = await load()[engine].launch();
  }, 60_000);
  afterAll(async () => {
    await browser?.close();
  });

  /** A page whose first row (open on arrival) has its line in the middle of the screen, and the steps to run on it. */
  const open = async (path: string, width: number) => {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    await page.goto(`${origin}${path}`);
    await page.waitForFunction(() => document.querySelector('[data-rows-toggle]')?.getAttribute('aria-expanded') === 'true');
    await page.evaluate(async () => {
      await document.fonts.ready;
      const toggle = document.querySelector<HTMLElement>('[data-rows-toggle]')!;
      const panel = toggle.closest('[data-rows-item]')!.querySelector<HTMLElement>('[data-rows-panel]')!;
      const content = panel.firstElementChild as HTMLElement;
      toggle.scrollIntoView({ block: 'center', behavior: 'instant' });
      const height = () => panel.getBoundingClientRect().height;
      const all = () => [...panel.getAnimations(), ...content.getAnimations()];
      (window as any).fold = {
        toggle,
        panel,
        height,
        opacity: () => Number(getComputedStyle(content).opacity),
        onScreen: () => Math.min(height(), innerHeight - panel.getBoundingClientRect().top),
        /** The panel's height at this many ms of the move now running. */
        at(ms: number) {
          for (const a of all()) {
            a.pause();
            a.currentTime = ms;
          }
          return height();
        },
        length: () => Number(panel.getAnimations()[0].effect!.getComputedTiming().duration),
        async finish() {
          for (const a of all()) a.finish();
          await new Promise((ok) => setTimeout(ok, 30));
        },
      };
    });
    return page;
  };

  it.each([
    ['/experience', 1440],
    ['/experience', 390],
    ['/projects', 1440],
    ['/projects', 390],
  ])('%s at %i px: it closes evenly to nothing, and opens the same way', async (path, width) => {
    const page = await open(path, width);
    try {
      const run = await page.evaluate(async () => {
        const { fold } = window as any;
        const steps = () => {
          const length = fold.length();
          const list: number[] = [];
          for (let t = 0; t < length; t += 1000 / 60) list.push(fold.at(t));
          list.push(fold.at(length - 0.01));
          return list;
        };
        const full = fold.height();
        const seen = fold.onScreen();
        fold.toggle.click();
        const closing = steps();
        await fold.finish();
        const closed = { hidden: fold.panel.getAttribute('hidden'), inert: fold.panel.inert, style: fold.panel.getAttribute('style') ?? '' };
        fold.toggle.click();
        const opening = steps();
        await fold.finish();
        return { full, seen, closing, opening, closed, after: fold.height(), style: fold.panel.getAttribute('style') ?? '', left: fold.panel.getAnimations().length };
      });
      const biggest = (list: number[]) => Math.max(...list.slice(1).map((h, i) => Math.abs(h - list[i])));
      // it starts from what is on the screen, and nothing is left for the end
      expect(Math.abs(run.closing[0] - run.seen)).toBeLessThanOrEqual(1);
      expect(run.closing.at(-1)).toBeLessThanOrEqual(1);
      expect(run.opening[0]).toBeLessThanOrEqual(1);
      expect(Math.abs(run.opening.at(-1) - run.seen)).toBeLessThanOrEqual(1);
      // no frame covers more than a sixth of the way, and it never stands still before it is nearly closed
      expect(biggest(run.closing)).toBeLessThan(run.seen / 6);
      expect(biggest(run.opening)).toBeLessThan(run.seen / 6);
      for (const [i, h] of run.closing.entries()) if (i && run.closing[i - 1] > 8) expect(h).toBeLessThan(run.closing[i - 1]);
      expect(run.closed).toEqual({ hidden: 'until-found', inert: false, style: '' });
      expect(Math.abs(run.after - run.full)).toBeLessThanOrEqual(1);
      expect([run.style, run.left]).toEqual(['', 0]);
    } finally {
      await page.close();
    }
  }, 60_000);

  it('a row turned round partway goes on from its height and its fade', async () => {
    const page = await open('/experience', 1440);
    try {
      const run = await page.evaluate(async () => {
        const { fold } = window as any;
        const now = () => [fold.height(), fold.opacity()];
        const full = fold.height();
        fold.toggle.click();
        fold.at(80);
        const closing = now();
        fold.toggle.click();
        fold.at(0);
        const reopened = now();
        fold.at(60);
        const opening = now();
        fold.toggle.click();
        fold.at(0);
        const reclosed = now();
        fold.toggle.click();
        await fold.finish();
        return { closing, reopened, opening, reclosed, full, after: fold.height(), opacity: fold.opacity(), inert: fold.panel.inert };
      });
      for (const [was, is] of [[run.closing, run.reopened], [run.opening, run.reclosed]]) {
        expect(Math.abs(was[0] - is[0])).toBeLessThanOrEqual(1);
        expect(Math.abs(was[1] - is[1])).toBeLessThan(0.02);
        expect(was[1]).toBeGreaterThan(0.02);
        expect(was[1]).toBeLessThan(0.98);
      }
      expect(Math.abs(run.after - run.full)).toBeLessThanOrEqual(1);
      expect([run.opacity, run.inert]).toEqual([1, false]);
    } finally {
      await page.close();
    }
  }, 60_000);

  // ruling 171e
  it.each(['/experience', '/projects'])('%s: reduced motion switched on partway is the end of a close and of an open', async (path) => {
    const page = await open(path, 1440);
    try {
      const partway = () =>
        page.evaluate(() => {
          const { fold } = window as any;
          fold.toggle.click();
          fold.at(80);
          return fold.panel.getAnimations().length;
        });
      const settled = async () => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.waitForTimeout(200);
        const now = await page.evaluate(() => {
          const { fold } = window as any;
          return {
            hidden: fold.panel.getAttribute('hidden'), inert: fold.panel.inert, style: fold.panel.getAttribute('style') ?? '',
            moving: fold.panel.getAnimations().length + fold.panel.firstElementChild.getAnimations().length, height: fold.height(), opacity: fold.opacity(),
          };
        });
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        return now;
      };
      const full = await page.evaluate(() => (window as any).fold.height());
      expect(await partway()).toBe(1);
      expect(await settled()).toMatchObject({ hidden: 'until-found', inert: false, style: '', moving: 0 });
      expect(await partway()).toBe(1);
      const opened = await settled();
      expect(opened).toMatchObject({ hidden: null, inert: false, style: '', moving: 0, opacity: 1 });
      expect(Math.abs(opened.height - full)).toBeLessThanOrEqual(1);
    } finally {
      await page.close();
    }
  }, 60_000);

  it('a row an index link opens is drawn for the whole screen, as the page is still on its way to it', async () => {
    const page = await open('/experience', 1440);
    try {
      const run = await page.evaluate(() => {
        const items = [...document.querySelectorAll<HTMLElement>('[data-rows-item][id]')];
        const item = items.find((i) => i.querySelector('[data-rows-toggle][aria-expanded="false"]'))!;
        const panel = item.querySelector<HTMLElement>('[data-rows-panel]')!;
        document.querySelector<HTMLElement>(`[data-rows-index] a[href="#${item.id}"]`)!.click();
        for (const a of panel.getAnimations()) {
          a.pause();
          a.currentTime = Number(a.effect!.getComputedTiming().duration) - 0.01;
        }
        return { moving: panel.getAnimations().length, height: panel.getBoundingClientRect().height, screen: innerHeight, all: panel.scrollHeight };
      });
      expect(run.moving).toBe(1);
      expect(run.all).toBeGreaterThan(run.screen);
      expect(Math.abs(run.height - run.screen)).toBeLessThanOrEqual(1);
    } finally {
      await page.close();
    }
  }, 60_000);
});

// Astra and Sol, Contact's round 42: the visitor's wheel stopped watching an index jump's glide, but the browser's own
// smooth scroll carried the page on to the row (Chromium and WebKit); Astra, Contact's round 43: Firefox's carried it on
// to the row less the wheel's turn
describe.each(engines)("the row pages' index jump under a wheel in %s", (engine) => {
  let browser: any;
  beforeAll(async () => {
    browser = await load()[engine].launch();
  }, 60_000);
  afterAll(async () => {
    await browser?.close();
  });

  // a turn of 400 ends above where it began and looks like a stop; a small one does not (Fable, Contact's round 43)
  it.each([-400, -40])('a wheel turned up %i px during the glide stops it there, and the page is the visitor\'s', async (delta) => {
    type Seen = { stops: number[]; moved: Promise<void>; lastScroll: number; underWay: boolean };
    // under a heavy load the glide can stop moving before the wheel arrives (held still for 200 ms, which the page rightly
    // takes as its end, or already arrived): such a run proves nothing and runs again, up to three times
    for (let attempt = 1; ; attempt++) {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      try {
        await page.goto(`${origin}/experience`);
        await page.waitForSelector('[data-rows-ready]');
        await page.mouse.move(700, 450);
        await page.evaluate(() => {
          const seen = window as unknown as Seen;
          seen.stops = [];
          const native = window.scrollTo.bind(window);
          window.scrollTo = ((options: ScrollToOptions) => {
            if (options?.behavior === 'instant') seen.stops.push(scrollY);
            return native(options);
          }) as typeof window.scrollTo;
          seen.moved = new Promise((ok) => addEventListener('scroll', () => ok(), { once: true }));
          seen.lastScroll = 0;
          addEventListener('scroll', () => (seen.lastScroll = performance.now()), { capture: true, passive: true });
          addEventListener('wheel', () => (seen.underWay = performance.now() - seen.lastScroll < 200), { capture: true, passive: true });
        });
        await page.evaluate(() => document.querySelector<HTMLElement>('[data-rows-index] a[href="#technical-apps-lead"]')!.click());
        // the wheel turns once the glide is under way
        await page.evaluate(() => (window as unknown as Seen).moved);
        await page.mouse.wheel(0, delta);
        await page.waitForTimeout(900);
        const underWay = await page.evaluate(() => (window as unknown as Seen).underWay);
        if (!underWay && attempt < 3) continue;
        expect(underWay, 'the glide was still moving when the wheel turned').toBe(true);
        // the row did not come up under the header: the page stayed where the wheel took it (a turn of 400; a small one
        // may end near the row if the glide was nearly there)
        if (delta === -400) expect(await page.evaluate(() => Math.round(document.getElementById('technical-apps-lead')!.getBoundingClientRect().top))).toBeGreaterThan(300);
        // from where the takeover stopped the page (its first instant scroll), not from where the glide was going: Firefox
        // added the wheel to that (Astra, Contact's round 43)
        const { stops, end } = await page.evaluate(() => ({ stops: (window as unknown as Seen).stops, end: scrollY }));
        expect(stops.length).toBeGreaterThan(0);
        expect(end).toBeLessThanOrEqual(stops[0]!);
        const a: number = await page.evaluate(() => scrollY);
        await page.waitForTimeout(300);
        expect(await page.evaluate(() => scrollY)).toBe(a);
        return;
      } finally {
        await page.close();
      }
    }
  }, 90_000);
});
