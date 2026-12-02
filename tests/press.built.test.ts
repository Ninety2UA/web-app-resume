// Real mouse presses on the built site (.vercel/output/static; run the build first). A row's button covers its whole
// line with a pseudo-element, so whatever is drawn in the line lies under it. A press effect on one of those parts (the
// + and - square's 0.97 scale) lifted it above the button while the mouse was down: the press landed on the button and
// the release on the square, so no click reached the button and the row neither opened nor closed. A click on the
// button's own words, from script, or with reduced motion (which drops the effect) never shows that.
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

/** The links and buttons whose whole row or card is theirs. */
const LARGER: Record<string, string[]> = {
  '/': ['.home-work__link', '.home-work__see'],
  '/experience': ['.xrow__button'],
  '/projects': ['.pjrow__button'],
};

const engines = (['chromium', 'webkit', 'firefox'] as const).filter((e) => existsSync(load()[e].executablePath()));

describe.each(engines)('a mouse press in %s', (engine) => {
  let browser: any;

  beforeAll(async () => {
    browser = await load()[engine].launch();
  }, 60_000);

  afterAll(async () => {
    await browser?.close();
  });

  /**
   * Presses and releases the mouse at a point, with the press held as long as a person's. Returns whether the browser
   * reported the press and the release at that point: on a busy machine Playwright's WebKit sometimes reports them far
   * away (pressed at 598, reported at -175680) while the page has not moved, and such a press says nothing about it.
   * The place drifts out from the middle of the window, and once it is outside no event comes at all, so no event within
   * two seconds counts as reported elsewhere too. A page that never gets the mouse still fails: every try runs out.
   */
  const press = async (page: any, x: number, y: number): Promise<boolean> => {
    type Seen = { pressSeen?: [string, number, number][] };
    await page.evaluate(() => {
      const w = window as unknown as Seen;
      if (!w.pressSeen) {
        for (const type of ['mousemove', 'mousedown', 'mouseup'] as const) {
          window.addEventListener(type, (e) => w.pressSeen!.push([type, e.clientX, e.clientY]), true);
        }
      }
      w.pressSeen = [];
    });
    const at = async (type: string): Promise<boolean> => {
      const last = await page
        .waitForFunction((t: string) => (window as unknown as Seen).pressSeen!.filter(([seen]) => seen === t).at(-1), type, { timeout: 2000 })
        .then((handle: any) => handle.jsonValue())
        .catch((error: Error) => {
          if (error.name === 'TimeoutError') return null;
          throw error;
        });
      return last !== null && Math.abs(last[1] - x) < 1.5 && Math.abs(last[2] - y) < 1.5;
    };
    await page.mouse.move(x - 5, y);
    await page.mouse.move(x, y);
    if (!(await at('mousemove'))) return false;
    await page.mouse.down();
    await page.waitForTimeout(80);
    await page.mouse.up();
    return (await at('mousedown')) && (await at('mouseup'));
  };

  it.each([
    ['/experience', '.xrow__cell', 1440],
    ['/experience', '.xrow__cell', 390],
    ['/projects', '.pjrow__cell', 1440],
    ['/projects', '.pjrow__cell', 390],
  ])('%s: the + and - squares (%s) open and close their rows at %i px', async (path, selector, width) => {
    // the second row is closed on arrival: it opens, then closes again; a press reported elsewhere starts a fresh page
    const run = async (): Promise<boolean> => {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      try {
        await page.goto(`${origin}${path}`);
        const cell = page.locator(selector).nth(1);
        const open = () =>
          cell.evaluate((el: Element) => el.closest('[data-rows-item]')!.querySelector('[data-rows-toggle]')!.getAttribute('aria-expanded'));
        await expect.poll(open).toBe('false');
        for (const state of ['true', 'false']) {
          await cell.evaluate((el: Element) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
          const box = await cell.boundingBox();
          if (!(await press(page, box.x + box.width / 2, box.y + box.height / 2))) return false;
          await expect.poll(open).toBe(state);
        }
        return true;
      } finally {
        await page.close();
      }
    };
    let ran = false;
    for (let tries = 0; tries < 8 && !ran; tries++) ran = await run();
    expect(ran, 'the browser reported the presses where they were made').toBe(true);
  }, 60_000);

  it.each(['/', '/experience', '/projects', '/collaboration', '/contact', '/blog'])(
    '%s: anywhere on a link or button that covers more than its own words reaches it',
    async (path) => {
      for (const width of [1440, 390]) {
        const page = await browser.newPage({ viewport: { width, height: 900 } });
        await page.goto(`${origin}${path}`);
        await page.waitForTimeout(1500);
        const count: number = await page.evaluate(() => {
          const state = window as unknown as { wide: Element[]; reached: Element | null };
          // the links and buttons whose pseudo-element is larger than they are
          // outside the hero computers: they move their own windows about and a press changes what they show, so a target
          // there is no longer where it was; their own tests press them (heroes.built.test.ts and each page's tests)
          state.wide = [...document.querySelectorAll('main a, main button')].filter((el) => {
            if (el.closest('.computer__stage, .home-station')) return false;
            const box = el.getBoundingClientRect();
            return (['::before', '::after'] as const).some((pseudo) => {
              const s = getComputedStyle(el, pseudo);
              const [w, h] = [Number.parseFloat(s.width), Number.parseFloat(s.height)];
              return s.content !== 'none' && s.position === 'absolute' && box.width > 0 && w * h > box.width * box.height * 1.5;
            });
          });
          // nothing is followed or opened: the click is only noted
          document.addEventListener(
            'click',
            (event) => {
              state.reached = (event.target as Element).closest('a, button');
              event.preventDefault();
              event.stopImmediatePropagation();
            },
            true,
          );
          return state.wide.length;
        });
        // the ones the design makes larger, by name: if one lost its larger area, the list above would only be shorter
        const named = LARGER[path] ?? [];
        for (const name of named) {
          const missing: [number, number] = await page.evaluate((name: string) => {
            const all = [...document.querySelectorAll(`main ${name}`)];
            return [all.length, all.filter((el) => !(window as unknown as { wide: Element[] }).wide.includes(el)).length];
          }, name);
          expect(missing[0], `${path} at ${width} px has ${name}`).toBeGreaterThan(0);
          expect(missing[1], `${path} at ${width} px: every ${name} covers more than its own words`).toBe(0);
        }
        for (let i = 0; i < count; i++) {
          const points: [number, number][] = await page.evaluate((i: number) => {
            const el = (window as unknown as { wide: HTMLElement[] }).wide[i];
            // the area is the positioned box the pseudo-element fills, or the element's own when that is itself
            const holder = getComputedStyle(el).position === 'static' ? (el.offsetParent ?? el) : el;
            // the area, not its link, in the middle: My System's link is at the foot of a tall card
            holder.scrollIntoView({ block: 'center', behavior: 'instant' });
            const r = holder.getBoundingClientRect();
            const at = (k: number, from: number, size: number) => from + 10 + (k * Math.max(0, size - 20)) / 2;
            return [0, 1, 2]
              .flatMap((row) => [0, 1, 2].map((col) => [at(col, r.left, r.width), at(row, r.top, r.height)] as [number, number]))
              .filter(([x, y]) => document.elementFromPoint(x, y)?.closest('a, button') === el);
          }, i);
          const own: boolean = await page.evaluate(
            ([i, named]: [number, string[]]) => named.some((name) => (window as unknown as { wide: Element[] }).wide[i].matches(name)),
            [i, named] as [number, string[]],
          );
          // nine points over the whole area; one may lie under the page's own bars
          if (own) expect(points.length, `${path} at ${width} px: target ${i} is reached over its whole area`).toBeGreaterThanOrEqual(8);
          for (const [x, y] of points) {
            const place = () =>
              page.evaluate((i: number) => {
                const r = (window as unknown as { wide: Element[] }).wide[i].getBoundingClientRect();
                return [r.left, r.top];
              }, i);
            const before = await place();
            let landed = false;
            for (let tries = 0; tries < 20 && !landed; tries++) {
              if (tries) await page.waitForTimeout(500);
              await page.evaluate(() => void ((window as unknown as { reached: Element | null }).reached = null));
              landed = await press(page, x, y);
            }
            expect(landed, `${path} at ${width} px: the browser reported the press at ${Math.round(x)}, ${Math.round(y)}`).toBe(true);
            // a press effect may still be easing back, so a pixel or two is not a move
            const after = await place();
            expect(Math.max(...after.map((v: number, k: number) => Math.abs(v - before[k]))), `${path} at ${width} px: target ${i} stayed`).toBeLessThan(3);
            const reached = await page.evaluate((i: number) => {
              const state = window as unknown as { wide: Element[]; reached: Element | null };
              return state.reached === state.wide[i] ? 'reached' : `missed: ${state.wide[i].outerHTML.slice(0, 80)}`;
            }, i);
            expect(reached, `${path} at ${width} px, pressed at ${Math.round(x)}, ${Math.round(y)}`).toBe('reached');
          }
        }
        await page.close();
      }
    },
    180_000,
  );
});

describe('the Collaboration tabs', () => {
  it.each([1440, 390])('a fresh visit starts on the first one, Ways to work (%i px)', async (width) => {
    const browser = await load().chromium.launch();
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    await page.goto(`${origin}/collaboration`);
    const current = () =>
      page.evaluate(() => [...document.querySelectorAll('.co-index--page [aria-current="true"]')].map((el) => el.textContent?.trim()));
    await expect.poll(current).toEqual(['Ways to work']);
    // and still once the page has settled
    await page.waitForTimeout(1500);
    expect(await current()).toEqual(['Ways to work']);
    await browser.close();
  }, 30_000);
});
