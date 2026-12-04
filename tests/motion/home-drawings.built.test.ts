// Home's small drawings in motion (ruling 194) on the built site (.vercel/output/static; run the build first), in
// Chromium (Playwright), with a motion clock the test turns by hand:
// - the first frame of a story (the start of its fade), its last frame and the page without script are the still
//   with reduced motion, pixel for pixel within Chromium's own smoothing, and a frame mid-story is not;
// - the section's wave starts once its drawings are whole on screen, and a mouse resting on a cell replays it.
// The times, the gaps and what replays are checked in home-drawings.test.ts.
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
let browser: Any;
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
  browser = await loadPlaywright().chromium.launch();
}, 60_000);

afterAll(async () => {
  await browser?.close();
  await new Promise((ok) => server?.close(ok));
});

const SECTIONS = { now: ['.home-now__cells', '.home-now__drawing', '.home-now__cell'], work: ['.home-work__board', '.home-work__drawing', '.home-work__head-cell'] } as const;

/** Home with one section in view. The clock moves only when turned. */
async function open(width: number, section: keyof typeof SECTIONS, { reduce = false, script = true, center = true, height = 1000, scale = 2 } = {}) {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: scale,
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
    w.__turn = (seconds: number) => {
      for (let i = 0; i < Math.round(seconds / 0.01); i++) [...ticks].forEach((tick) => tick(0.01));
    };
  });
  await page.goto(`${origin}/`);
  if (script) await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const [root] = SECTIONS[section];
  if (center) await page.locator(root).evaluate((el: Element) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  return { page, context, problems };
}

/** Whether each drawing of the section is playing (it hides the parts it plays in place of). */
const playing = (page: Any, section: keyof typeof SECTIONS) =>
  page.evaluate(
    (sel: string) => [...document.querySelectorAll(sel)].map((svg) => svg.querySelector('[style*="visibility"]') !== null),
    SECTIONS[section][1],
  );

/** Pictures of each drawing of the section, once Chromium has settled (a page without script runs no frame callbacks,
 * so this waits on the test's side). */
async function pictures(page: Any, section: keyof typeof SECTIONS): Promise<Buffer[]> {
  await page.waitForTimeout(120);
  const drawings = page.locator(SECTIONS[section][1]);
  const shots: Buffer[] = [];
  for (let i = 0; i < (await drawings.count()); i++) shots.push(await drawings.nth(i).screenshot({ animations: 'allow' }));
  return shots;
}

/** The largest change of a colour (of 255) between two pictures. */
async function apart(a: Buffer, b: Buffer): Promise<number> {
  const page = await browser.newPage();
  const largest = await page.evaluate(async (sources: string[]) => {
    const [x, y] = await Promise.all(
      sources.map(async (source) => {
        const image = new Image();
        image.src = `data:image/png;base64,${source}`;
        await image.decode();
        const canvas = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
        canvas.drawImage(image, 0, 0);
        return canvas.getImageData(0, 0, image.width, image.height);
      }),
    );
    if (x.width !== y.width || x.height !== y.height) return 255;
    return x.data.reduce((most, v, i) => Math.max(most, Math.abs(v - y.data[i])), 0);
  }, [a, b].map((p) => p.toString('base64')));
  await page.close();
  return largest;
}

describe.each([1440, 390])('at %i px', (width) => {
  describe.each(['now', 'work'] as const)('the %s drawings', (section) => {
    it('start and end on the still, and the page without script shows it too; mid-story they move', async () => {
      const still = await open(width, section, { reduce: true });
      const stills = await pictures(still.page, section);
      expect(await playing(still.page, section)).toEqual(stills.map(() => false));
      await still.context.close();

      const bare = await open(width, section, { script: false });
      const bares = await pictures(bare.page, section);
      await bare.context.close();

      const { page, context, problems } = await open(width, section);
      let first: Buffer[] = [];
      let middle: Buffer[] = [];
      let last: Buffer[] = [];
      if (width < 1024) {
        // on the phone each drawing is its own unit, and one that leaves the screen goes back to its still (round
        // 23): each is brought in whole and seen through its story before the next
        const drawings = page.locator(SECTIONS[section][1]);
        const one = async (i: number) => {
          await page.waitForTimeout(120);
          return drawings.nth(i).screenshot({ animations: 'allow' });
        };
        first = stills.map(() => Buffer.alloc(0));
        middle = stills.map(() => Buffer.alloc(0));
        last = stills.map(() => Buffer.alloc(0));
        const seen = new Set<number>();
        for (let i = 0; i < stills.length; i++) {
          if (seen.has(i)) continue;
          await drawings.nth(i).evaluate((el: Element) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
          await expect.poll(async () => (await playing(page, section))[i], { timeout: 5000 }).toBe(true);
          // a fresh look by the page's observers, then the drawings whole on the screen with it, which play in the
          // same wave (Astra, round 25: one still marked playing below the screen was scrolled to by its picture,
          // which cut the others)
          await page.evaluate(async (sel: string) => {
            await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
            await new Promise<void>((ok) => {
              const o = new IntersectionObserver(() => (o.disconnect(), ok()));
              o.observe(document.querySelector(sel)!);
            });
          }, SECTIONS[section][1]);
          const inView: boolean[] = await page.evaluate(
            (sel: string) => [...document.querySelectorAll(sel)].map((el) => { const r = el.getBoundingClientRect(); return r.top >= -1 && r.bottom <= innerHeight + 1; }),
            SECTIONS[section][1],
          );
          // every drawing playing now is in the group, since the clock turns them all; each is whole in view, so its
          // picture scrolls nothing
          const group = (await playing(page, section)).flatMap((on: boolean, k: number) => (on ? [k] : []));
          expect(group).toContain(i);
          expect(group.filter((k: number) => !inView[k]), 'playing out of view').toEqual([]);
          for (const k of group) first[k] = await one(k);
          await page.evaluate(() => (window as Any).__turn(0.24 + 0.55));
          for (const k of group) middle[k] = await one(k);
          await page.evaluate(() => (window as Any).__turn(3));
          expect(await playing(page, section)).toEqual(stills.map(() => false));
          for (const k of group) {
            last[k] = await one(k);
            seen.add(k);
          }
        }
        expect(seen.size).toBe(stills.length);
      } else {
        await expect.poll(() => playing(page, section), { timeout: 5000 }).toEqual(stills.map(() => true));
        // the clock has not moved, so every drawing is on the first frame of its fade
        first = await pictures(page, section);
        await page.evaluate(() => (window as Any).__turn(0.24 + 0.55));
        middle = await pictures(page, section);
        await page.evaluate(() => (window as Any).__turn(3));
        expect(await playing(page, section)).toEqual(stills.map(() => false));
        last = await pictures(page, section);
      }
      expect(problems).toEqual([]);
      await context.close();

      for (let i = 0; i < stills.length; i++) {
        expect(await apart(stills[i], bares[i]), `drawing ${i} without script`).toBeLessThanOrEqual(100);
        expect(await apart(stills[i], last[i]), `drawing ${i} at its end`).toBeLessThanOrEqual(100);
        expect(await apart(stills[i], middle[i]), `drawing ${i} mid-story`).toBeGreaterThan(150);
        expect(await apart(stills[i], first[i]), `drawing ${i} first frame`).toBeLessThanOrEqual(100);
      }
    }, 120_000);
  });
});

describe('in a browser, the triggers', () => {
  it('the wave waits for the whole grid on the desktop; a mouse resting on a cell replays it, a pass does not', async () => {
    const { page, context, problems } = await open(1440, 'now');
    await expect.poll(() => playing(page, 'now'), { timeout: 5000 }).toEqual([true, true, true, true, true, true]);
    await page.evaluate(() => (window as Any).__turn(3));
    expect(await playing(page, 'now')).toEqual([false, false, false, false, false, false]);
    const cell = page.locator('.home-now__cell').nth(4);
    const box = await cell.boundingBox();
    // a pass: in and out within 80 ms
    await page.mouse.move(box.x + 20, box.y + 20);
    await page.waitForTimeout(60);
    // out of the grid, to the left of it
    await page.mouse.move(2, box.y + 30);
    await page.waitForTimeout(300);
    expect(await playing(page, 'now')).toEqual([false, false, false, false, false, false]);
    // a rest
    await page.mouse.move(box.x + 30, box.y + 30);
    await expect.poll(() => playing(page, 'now'), { timeout: 2000 }).toEqual([false, false, false, false, true, false]);
    await page.evaluate(() => (window as Any).__turn(2));
    expect(await playing(page, 'now')).toEqual([false, false, false, false, false, false]);
    expect(problems).toEqual([]);
    await context.close();
  }, 60_000);

  it('at 390 px a drawing the sticky header covers does not play; it plays once it comes out from under it (Sol, round 26)', async () => {
    const { page, context, problems } = await open(390, 'now', { center: false });
    const place = async (y: number) => {
      await page.evaluate((y: number) => {
        const el = document.querySelector('.home-now__drawing')!;
        window.scrollTo({ top: scrollY + el.getBoundingClientRect().top - y, behavior: 'instant' });
      }, y);
      // two frames, then a fresh observer has been told where things are: the page's own were told before it
      await page.evaluate(async () => {
        await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
        await new Promise<void>((ok) => {
          const io = new IntersectionObserver(() => (io.disconnect(), ok()));
          io.observe(document.querySelector('.home-now__drawing')!);
        });
      });
      await page.waitForTimeout(50);
    };
    expect(
      await page.evaluate(() => document.querySelector('.home-now__drawing')!.getBoundingClientRect().height < document.querySelector('.site-header')!.getBoundingClientRect().height - 2),
    ).toBe(true);
    await place(1);
    expect((await playing(page, 'now'))[0]).toBe(false);
    await page.evaluate(() => (window as Any).__turn(2));
    expect((await playing(page, 'now'))[0]).toBe(false);
    await place(300);
    await expect.poll(async () => (await playing(page, 'now'))[0], { timeout: 2000 }).toBe(true);
    expect(problems).toEqual([]);
    await context.close();
  }, 60_000);

  // Fable and Astra, round 32: a story that began whole stops once the header cuts its drawing, even when the first cut
  // the browser reports is a sliver of a pixel (0.9997 of it on screen)
  it('at 1440 px a story stops under the header after a first cut of 1/64 px', async () => {
    const { page, context, problems } = await open(1440, 'now', { center: false, scale: 1 });
    const place = async (y: number) => {
      await page.evaluate((y: number) => {
        const el = document.querySelector('.home-now__drawing')!;
        window.scrollTo({ top: scrollY + el.getBoundingClientRect().top - y, behavior: 'instant' });
      }, y);
      await page.evaluate(async () => {
        await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
        await new Promise<void>((ok) => {
          const io = new IntersectionObserver(() => (io.disconnect(), ok()));
          io.observe(document.querySelector('.home-now__drawing')!);
        });
      });
      await page.waitForTimeout(50);
    };
    const header: number = await page.evaluate(() => document.querySelector('.site-header')!.getBoundingClientRect().bottom);
    await place(300);
    await page.evaluate(() => (window as Any).__turn(0.6));
    expect((await playing(page, 'now'))[0]).toBe(true);
    // its top 1/64 px under the header, then 35 px: 25 of its 60 px left on screen
    await place(header - 1 / 64);
    await place(header - 35);
    await page.evaluate(() => (window as Any).__turn(0.05));
    expect((await playing(page, 'now'))[0]).toBe(false);
    expect(problems).toEqual([]);
    await context.close();
  }, 60_000);

  // Astra, round 27: on a short desktop window the grid is taller than the screen below the header
  it.each([320, 298])('in a 1440 x %i window the row of drawings whole on screen plays, the row cut by its edge does not', async (height) => {
    const { page, context, problems } = await open(1440, 'now', { center: false, height });
    await page.evaluate(() => {
      const el = document.querySelector('.home-now__drawing')!;
      window.scrollTo({ top: scrollY + el.getBoundingClientRect().top - 66, behavior: 'instant' });
    });
    await page.evaluate(async () => {
      await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
      await new Promise<void>((ok) => {
        const io = new IntersectionObserver(() => (io.disconnect(), ok()));
        io.observe(document.querySelector('.home-now__drawing')!);
      });
    });
    const seen: { top: number; bottom: number }[] = await page.evaluate(() =>
      [...document.querySelectorAll('.home-now__drawing')].map((el) => {
        const b = el.getBoundingClientRect();
        return { top: b.top, bottom: b.bottom };
      }),
    );
    const whole = seen.map((b) => b.top >= 64 && b.bottom <= height);
    expect(whole.slice(0, 3)).toEqual([true, true, true]);
    expect(whole.slice(3)).toEqual([false, false, false]);
    await expect.poll(() => playing(page, 'now'), { timeout: 2000 }).toEqual(whole);
    expect(problems).toEqual([]);
    await context.close();
  }, 60_000);

  it('with reduced motion nothing plays, under the mouse either', async () => {
    const { page, context } = await open(1440, 'work', { reduce: true });
    const box = await page.locator('.home-work__head-cell').first().boundingBox();
    await page.mouse.move(box.x + 30, box.y + 30);
    await page.waitForTimeout(400);
    expect(await playing(page, 'work')).toEqual([false, false, false, false]);
    expect(await page.evaluate(() => (window as Any)[Symbol.for('dbenger.motion.clock')].running)).toBe(false);
    await context.close();
  }, 60_000);
});
