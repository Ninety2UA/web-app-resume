// Home's desks (ruling 185) on the built site (.vercel/output/static; run the build first), in real browsers (Playwright;
// Firefox and WebKit where they are installed), with a motion clock the test turns by hand:
// - the mouse reaches the drawing through the card's link, which lies over all of it, and a press there still opens it;
// - the still with reduced motion, the page without script and the finished frame are the same picture.
// The times, and what ends the mouse's part, are checked in desks.test.ts, the layout in home.built.test.ts.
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

/** Home with the card in the middle of the screen. The clock moves only when turned. */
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
    w.__turn = (seconds: number) => {
      for (let i = 0; i < Math.round(seconds / 0.025); i++) [...ticks].forEach((tick) => tick(0.025));
    };
  });
  await page.goto(`${origin}/`);
  if (script) await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.locator('.home-work__system').evaluate((el: Element) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  return { page, context, problems };
}

/** Turns the clock until a job comes in (0.125 s into a round), then on to the finished drawing, its wave gone. A
 * drawing that was on screen as its scene began starts with its ending, so the job can be a part of a round away. */
async function finish(page: Any) {
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const w = window as Any;
          for (let i = 0; i < 400; i++) {
            w.__turn(0.025);
            if ([...document.querySelectorAll<SVGElement>('.desks__head')].some((head) => Number(head.style.opacity) > 0)) return true;
          }
          return false;
        }),
      { timeout: 10_000 },
    )
    .toBe(true);
  await page.evaluate(() => (window as Any).__turn(4.8));
}

/** The largest change of a colour (of 255) between two pictures, read in a page of its own. Chromium smooths the same
 * lines differently from one run to the next, by up to 51 measured. One lane's line missing changes a pixel by 251. */
async function apart(engine: string, pictures: Buffer[]): Promise<number> {
  const page = await browsers[engine].newPage();
  const largest = await page.evaluate(async (sources: string[]) => {
    const [a, b] = await Promise.all(
      sources.map(async (source) => {
        const image = new Image();
        image.src = `data:image/png;base64,${source}`;
        await image.decode();
        const canvas = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
        canvas.drawImage(image, 0, 0);
        return canvas.getImageData(0, 0, image.width, image.height);
      }),
    );
    if (a.width !== b.width || a.height !== b.height) return 255;
    return a.data.reduce((most, v, i) => Math.max(most, Math.abs(v - b.data[i])), 0);
  }, pictures.map((picture) => picture.toString('base64')));
  await page.close();
  return largest;
}

const deck = (page: Any) => page.evaluate(() => document.querySelectorAll('.desks__deck')[1].getAttribute('transform'));

describe.each(ENGINES)("Home's desks in %s", (engine) => {
  it('the mouse reaches the desk through the link; a press dips it and opens the link', async () => {
    const { page, context, problems } = await open(1440, { engine });
    await finish(page);
    expect(await deck(page)).toBeNull();
    const box = await page.locator('.desks').boundingBox();
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    expect(await page.evaluate(([x, y]: number[]) => document.elementFromPoint(x, y)?.className, [x, y])).toContain('home-work__see');
    // a busy machine's WebKit can lose a move, so each try moves the mouse again
    await expect
      .poll(async () => {
        await page.mouse.move(x - 2, y);
        await page.mouse.move(x, y);
        return page.evaluate(() => {
          (window as Any).__turn(0.05);
          return Number(/ (-?[\d.]+)\)/.exec(document.querySelectorAll('.desks__deck')[1].getAttribute('transform') ?? '')?.[1] ?? 0);
        });
      })
      .toBeLessThan(-1);
    expect(await page.evaluate(() => [...document.querySelectorAll('.desks__dots circle')].some((dot) => dot.hasAttribute('transform')))).toBe(true);
    const opened: string[] = [];
    await page.exposeFunction('opened', (href: string) => opened.push(href));
    await page.evaluate(() =>
      addEventListener('click', (event) => {
        event.preventDefault();
        (window as Any).opened((event.target as Element).closest('a')?.href);
      }),
    );
    const y1 = async () => Number(/ (-?[\d.]+)\)/.exec((await deck(page)) ?? '')?.[1] ?? 0);
    await expect
      .poll(async () => {
        const up = await y1();
        await page.mouse.down();
        await page.evaluate(() => (window as Any).__turn(0.075));
        const down = await y1();
        await page.mouse.up();
        return down - up;
      })
      .toBeGreaterThan(2);
    await expect
      .poll(async () => {
        if (!opened.length) await page.mouse.click(x, y);
        return opened[0];
      })
      .toBe('https://my-system.dbenger.com/');
    expect(problems).toEqual([]);
    await context.close();
  }, 60_000);

  it.each([390, 1440])('at %i px the still, the page without script and the finished frame are one picture', async (width) => {
    let still: Buffer | undefined;
    for (const how of [{ reduce: true }, { script: false }, {}]) {
      const { page, context, problems } = await open(width, { engine, ...how });
      if (!('reduce' in how) && !('script' in how)) await finish(page);
      // before the pictures: in WebKit, Playwright adds a style for each, which the page refuses
      expect(problems).toEqual([]);
      const picture: Buffer = await page.locator('.desks').screenshot();
      still ??= picture;
      expect(await apart(engine, [still, picture]), JSON.stringify(how)).toBeLessThanOrEqual(100);
      await context.close();
    }
  }, 60_000);
});

// only Chromium can print from here
it('paper gets the finished drawing before the card has been on screen', async () => {
  const { page, context, problems } = await open(1440);
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
  await page.reload();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const decks = () => [...document.querySelectorAll<SVGElement>('.desks__deck')].map((el) => getComputedStyle(el).opacity).join();
  await expect.poll(() => page.evaluate(decks)).toBe('0,0,0');
  await page.evaluate(`addEventListener('beforeprint', () => (window.__paper = (${decks})()))`);
  await page.pdf();
  expect(await page.evaluate(() => (window as Any).__paper)).toBe('1,1,1');
  await expect.poll(() => page.evaluate(decks)).toBe('0,0,0');
  expect(problems).toEqual([]);
  await context.close();
}, 60_000);
