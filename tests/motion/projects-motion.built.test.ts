// The Projects drawings in motion on the built site (.vercel/output/static; run the build first), in Chromium through
// Playwright, with the page's motion clock turned by hand (the test puts its own in its place before the page's
// scripts run):
// - each open panel's drawing is the page's markup until its loop plays, the same picture after one whole loop, on the
//   desktop and on the phone, and something moves in between;
// - closing a row stops its loop at once; once folded, the drawing is the still, and it opens on the still again;
// - the row drawings play one wave as they come into view and end on the picture they had without script;
// - a mouse resting 200 ms on a row replays its drawing; one passing over it does not;
// - under reduced motion nothing asks for a frame;
// - on the desktop the live-page window sits 48 px under the drawing, 16 px on the phone (ruling 203).
// @vitest-environment node
import { execSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const STATIC = `${ROOT}/.vercel/output/static/`;
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2',
};
const PANELS = {
  'agent-blueprint': 9.4,
  'agent-triforge': 9.4,
  'pm-operating-system': 6.6,
  'creative-health': 8.4,
  'campaign-health': 8.6,
  'geo-health': 8.4,
  'concept-sandbox': 9.4,
  'pmax-performance-pack': 7.2,
  'awesome-agents-and-apps': 8.4,
} as const;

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
let browser: Any;
let server: Server;
let origin = '';

beforeAll(async () => {
  if (!existsSync(`${STATIC}index.html`)) throw new Error(`no prerendered site in ${STATIC}: run the build first`);
  server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
    const file = [path, `${path}/index.html`, `${path}.html`]
      .map((p) => `${STATIC}${p.replace(/^\//, '')}`)
      .find((f) => existsSync(f) && statSync(f).isFile());
    if (!file) return res.writeHead(404).end();
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
  });
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  const address = server.address();
  origin = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
  browser = await playwright.chromium.launch();
}, 60_000);

afterAll(async () => {
  await browser?.close();
  await new Promise((ok) => server?.close(ok));
});

/** Projects, its problems collected; with script, a motion clock that moves only when the test turns it. */
async function open(width: number, height: number, { reduce = false, script = true } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: reduce ? 'reduce' : 'no-preference', javaScriptEnabled: script });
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
    w.__ticks = () => ticks.size;
  });
  await page.goto(`${origin}/projects`);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  return { page, context, problems };
}

/** Turns the clock by `seconds` in steps of a 60 Hz frame. */
const turn = (page: Any, seconds: number) =>
  page.evaluate((seconds: number) => {
    for (let i = 0; i < Math.round(seconds * 60); i++) (window as Any).__turn(1 / 60);
  }, seconds);
const ticks = (page: Any): Promise<number> => page.evaluate(() => (window as Any).__ticks?.() ?? 0);
/** Two frames, and the observers made before this one have been told where things are. */
const settle = (page: Any, selector: string) =>
  page.evaluate(async (selector: string) => {
    await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
    await new Promise<void>((ok) => {
      const observer = new IntersectionObserver(() => (observer.disconnect(), ok()));
      observer.observe(document.querySelector(selector)!);
    });
  }, selector);
/** Scrolls an element to 200 px under the screen's top. */
const scrollTo = async (page: Any, selector: string) => {
  await page.evaluate((selector: string) => {
    const el = document.querySelector(selector)!;
    window.scrollTo({ top: scrollY + el.getBoundingClientRect().top - 200, behavior: 'instant' });
  }, selector);
  await settle(page, selector);
};
const shot = (page: Any, selector: string): Promise<Buffer> => page.locator(selector).screenshot({ animations: 'allow' });
/** How many pixels of two pictures of one size differ by more than `levels` in a channel. */
async function differ(a: Buffer, b: Buffer, levels = 40): Promise<number> {
  const [x, y] = await Promise.all([a, b].map((png) => sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true })));
  expect([x.info.width, x.info.height]).toEqual([y.info.width, y.info.height]);
  let n = 0;
  for (let i = 0; i < x.data.length; i += 3)
    if (Math.max(Math.abs(x.data[i] - y.data[i]), Math.abs(x.data[i + 1] - y.data[i + 1]), Math.abs(x.data[i + 2] - y.data[i + 2])) > levels) n++;
  return n;
}
/** Opens a row with its toggle (Agent Blueprint is open as the page loads) and waits for its fold. */
async function openRow(page: Any, slug: string) {
  const open = await page.evaluate((slug: string) => document.getElementById(slug)!.hasAttribute('data-open'), slug);
  if (!open) {
    await scrollTo(page, `#${slug}`);
    await page.click(`#${slug} .pjrow__button`);
    await page.waitForTimeout(700);
  }
}

describe.each([
  [1440, 900],
  [390, 844],
])('the panel loops at %i px', (width, height) => {
  /** The drawing without script, and with script before its loop has drawn a frame: the same markup. */
  const markupOf = (page: Any, slug: string) => page.evaluate((slug: string) => document.querySelector(`[data-panel-drawing="${slug}"]`)!.innerHTML, slug);
  const stills = new Map<string, string>();
  beforeAll(async () => {
    const { page, context } = await open(width, height, { script: false });
    for (const slug of Object.keys(PANELS)) stills.set(slug, await markupOf(page, slug));
    await context.close();
  }, 60_000);

  it.each(Object.entries(PANELS))('%s: the still at the loop\'s start is the page without script, and comes back after a whole loop; it moves in between', async (slug, length) => {
    const { page, context, problems } = await open(width, height);
    const drawing = `[data-panel-drawing="${slug}"]`;
    await openRow(page, slug);
    await scrollTo(page, drawing);
    expect(await markupOf(page, slug)).toBe(stills.get(slug));
    const still = await shot(page, drawing);
    expect(await ticks(page)).toBeGreaterThan(0);
    // halfway through, the picture is not the still
    await turn(page, length / 2);
    expect(await differ(still, await shot(page, drawing))).toBeGreaterThan(20);
    await turn(page, length / 2);
    expect(await differ(still, await shot(page, drawing))).toBeLessThanOrEqual(2);
    expect(problems).toEqual([]);
    await context.close();
  }, 60_000);

  it('closing a row mid-loop stops it at once; folded, the drawing is the still, and it opens on the still', async () => {
    const { page, context } = await open(width, height);
    const slug = 'creative-health';
    const drawing = `[data-panel-drawing="${slug}"]`;
    await openRow(page, slug);
    await scrollTo(page, drawing);
    const still = await shot(page, drawing);
    await turn(page, 3);
    const mid = await markupOf(page, slug);
    await page.click(`#${slug} .pjrow__button`);
    // the loop stopped with the click: turning the clock changes nothing
    await turn(page, 0.5);
    expect(await markupOf(page, slug)).toBe(mid);
    await page.waitForTimeout(800);
    expect(await page.evaluate((s: string) => document.querySelector(`#${s} [data-rows-panel]`)!.getAttribute('hidden'), slug)).toBe('until-found');
    expect((await markupOf(page, slug)).replaceAll(' style=""', '')).toBe(stills.get(slug));
    await page.click(`#${slug} .pjrow__button`);
    await page.waitForTimeout(700);
    await scrollTo(page, drawing);
    expect(await differ(still, await shot(page, drawing))).toBeLessThanOrEqual(2);
    await context.close();
  }, 60_000);
});

describe('the row drawings', () => {
  it('play one wave as they come into view, and end on the picture they have without script', async () => {
    const quiet = await open(1440, 900, { script: false });
    const before: Buffer[] = [];
    await quiet.page.evaluate(() => document.querySelector('[data-row-drawing]')!.scrollIntoView({ block: 'start' }));
    const slugs: string[] = await quiet.page.evaluate(() => [...document.querySelectorAll('[data-row-drawing]')].map((svg) => svg.getAttribute('data-row-drawing')));
    for (const slug of slugs) before.push(await shot(quiet.page, `[data-row-drawing="${slug}"]`));
    await quiet.context.close();

    const { page, context, problems } = await open(1440, 900);
    // a drawing that has played carries what its story added (hidden at rest), so its markup tells whether it played
    const played = (): Promise<boolean[]> => page.evaluate(() => [...document.querySelectorAll('[data-row-drawing]')].map((svg) => !!svg.querySelector('defs, [display]')));
    // the page opens on the hero: no row drawing is on screen yet, so none plays
    await page.waitForTimeout(200);
    await turn(page, 1);
    expect((await played()).some(Boolean)).toBe(false);
    await page.evaluate(() => {
      const list = document.querySelector('[data-rows-list]')!;
      window.scrollTo({ top: scrollY + list.getBoundingClientRect().top - 120, behavior: 'instant' });
    });
    await settle(page, '[data-row-drawing]');
    await page.waitForTimeout(50);
    expect((await played())[0]).toBe(true);
    await turn(page, 0.35);
    // partway through, the first drawing is not its still
    expect(await differ(before[0], await shot(page, `[data-row-drawing="${slugs[0]}"]`))).toBeGreaterThan(5);
    await turn(page, 2);
    for (const [i, slug] of slugs.entries()) {
      const selector = `[data-row-drawing="${slug}"]`;
      await page.evaluate((s: string) => document.querySelector(s)!.scrollIntoView({ block: 'center' }), selector);
      await settle(page, selector);
      await page.waitForTimeout(30);
      await turn(page, 2);
      expect(await differ(before[i], await shot(page, selector)), slug).toBeLessThanOrEqual(2);
    }
    expect(problems).toEqual([]);
    await context.close();
  }, 90_000);

  it('a mouse resting 200 ms on a row replays its drawing; passing over it does not', async () => {
    const { page, context } = await open(1440, 900);
    await scrollTo(page, '#geo-health');
    await page.waitForTimeout(50);
    await turn(page, 3);
    expect(await ticks(page)).toBe(0);
    const box = async (slug: string) => (await page.locator(`#${slug} [data-row-line]`).boundingBox()) as Any;
    const [a, b, c] = [await box('creative-health'), await box('campaign-health'), await box('geo-health')];
    // a sweep down three rows, 80 ms on each
    for (const r of [a, b, c]) {
      await page.mouse.move(r.x + 300, r.y + r.height / 2);
      await page.waitForTimeout(80);
    }
    await page.mouse.move(c.x + 300, c.y + c.height + 400);
    await page.waitForTimeout(300);
    expect(await ticks(page)).toBe(0);
    // a rest
    await page.mouse.move(b.x + 300, b.y + b.height / 2);
    await page.waitForTimeout(300);
    expect(await ticks(page)).toBe(1);
    await context.close();
  }, 60_000);
});

describe('under the sticky header (Sol, round 26)', () => {
  /** Scrolls an element so its top edge sits `y` px under the screen's top. */
  const place = async (page: Any, selector: string, y: number) => {
    await page.evaluate(
      ([selector, y]: [string, number]) => {
        const el = document.querySelector(selector)!;
        window.scrollTo({ top: scrollY + el.getBoundingClientRect().top - y, behavior: 'instant' });
      },
      [selector, y],
    );
    await settle(page, selector);
    await page.waitForTimeout(50);
  };
  const played = (page: Any): Promise<boolean> => page.evaluate(() => !!document.querySelector('[data-row-drawing]')!.querySelector('defs, [display]'));

  it.each([
    [1440, 900],
    [390, 844],
  ])('at %i px a row drawing the header covers does not play; it plays once it comes out from under it', async (width, height) => {
    const { page, context, problems } = await open(width, height);
    const first = '[data-row-drawing]';
    const covered = await page.evaluate(() => {
      const header = document.querySelector('.site-header')!.getBoundingClientRect();
      const svg = document.querySelector('[data-row-drawing]')!.getBoundingClientRect();
      return svg.height < header.height - 2;
    });
    expect(covered).toBe(true);
    await place(page, first, 1);
    await turn(page, 2);
    expect(await played(page)).toBe(false);
    await place(page, first, 200);
    expect(await played(page)).toBe(true);
    expect(problems).toEqual([]);
    await context.close();
  }, 60_000);

  it('at 390 px a row drawing under the shown index bar does not play; it plays once it comes out from under it (Astra, round 26)', async () => {
    const { page, context, problems } = await open(390, 844);
    const drawing = '[data-row-drawing="agent-triforge"]';
    const done = (): Promise<boolean> => page.evaluate((s: string) => !!document.querySelector(s)!.querySelector('defs, [display]'), drawing);
    // the bar is fixed under the header, 56 to 120 px; the drawing at 65 px is under it, the header clear of it
    await place(page, drawing, 65);
    expect(await page.evaluate(() => document.querySelector('[data-rows-bar]')!.hasAttribute('data-shown'))).toBe(true);
    const bar = await page.evaluate(() => document.querySelector('[data-rows-bar]')!.getBoundingClientRect().bottom);
    const box = await page.evaluate((s: string) => document.querySelector(s)!.getBoundingClientRect().bottom, drawing);
    expect(box).toBeLessThan(bar);
    await turn(page, 2);
    expect(await done()).toBe(false);
    await place(page, drawing, 300);
    expect(await done()).toBe(true);
    expect(problems).toEqual([]);
    await context.close();
  }, 60_000);

  // Sol and Astra, round 27: the phone menu and the index sheet cover an open panel's drawing as the header does
  it.each(['menu', 'sheet'] as const)("at 390 px an open panel's loop holds still under the %s, and plays again once it closes", async (cover) => {
    const { page, context, problems } = await open(390, 844);
    const slug = 'creative-health';
    const drawing = `[data-panel-drawing="${slug}"]`;
    const markup = () => page.evaluate((s: string) => document.querySelector(s)!.innerHTML, drawing);
    await openRow(page, slug);
    await scrollTo(page, drawing);
    await turn(page, 1);
    // pressed from inside the page: Playwright's own click scrolls a sticky header's button "into view", which moves the
    // page and the drawing out from under the menu
    const before: number = await page.evaluate(() => scrollY);
    await page.evaluate((s: string) => document.querySelector<HTMLElement>(s)!.click(), cover === 'menu' ? '[data-phone-menu-button]' : '[data-rows-sheet-open]');
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => scrollY)).toBe(before);
    // whatever covers it is opaque over the whole drawing
    const hit = await page.evaluate((s: string) => {
      const b = document.querySelector(s)!.getBoundingClientRect();
      return [[b.left + 2, b.top + 2], [b.right - 2, b.bottom - 2]].map(([x, y]) => !document.querySelector(s)!.contains(document.elementFromPoint(x, y)));
    }, drawing);
    expect(hit).toEqual([true, true]);
    await settle(page, drawing);
    const held = await markup();
    await turn(page, 1.5);
    expect(await markup()).toBe(held);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);
    await settle(page, drawing);
    await turn(page, 1.5);
    expect(await markup()).not.toBe(held);
    expect(problems).toEqual([]);
    await context.close();
  }, 60_000);

  /** Creative Health open, its drawing 300 px under the screen's top, the index sheet open over it and the loop held. */
  const underSheet = async () => {
    const { page, context, problems } = await open(390, 844);
    const drawing = '[data-panel-drawing="creative-health"]';
    const markup = (): Promise<string> => page.evaluate((s: string) => document.querySelector(s)!.innerHTML, drawing);
    await openRow(page, 'creative-health');
    await place(page, drawing, 300);
    await turn(page, 1);
    await page.evaluate(() => document.querySelector<HTMLElement>('[data-rows-sheet-open]')!.click());
    await page.waitForTimeout(500);
    const edges = await page.evaluate((s: string) => {
      const box = document.querySelector(s)!.getBoundingClientRect();
      return { top: box.top, bottom: box.bottom, sheet: document.querySelector('[data-rows-sheet]')!.getBoundingClientRect().top };
    }, drawing);
    expect(edges.sheet).toBeLessThan(edges.top);
    await settle(page, drawing);
    const held = await markup();
    await turn(page, 1.5);
    expect(await markup()).toBe(held);
    return { page, context, problems, drawing, markup, edges };
  };

  it('at 390 px a finger holding the sheet below the drawing lets it play, and holds it again as the sheet comes back up (Astra, round 28)', async () => {
    const { page, context, problems, drawing, markup, edges } = await underSheet();
    const grab = await page.evaluate(() => {
      const b = document.querySelector('[data-rows-sheet-grab]')!.getBoundingClientRect();
      return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
    });
    await page.mouse.move(grab.x, grab.y);
    await page.mouse.down();
    await page.mouse.move(grab.x, grab.y + 580, { steps: 12 });
    await page.waitForTimeout(100);
    // held, not let go: the sheet's top is under the drawing's bottom edge
    expect(await page.evaluate(() => document.querySelector('[data-rows-sheet]')!.getBoundingClientRect().top)).toBeGreaterThan(edges.bottom);
    await settle(page, drawing);
    const seen = await markup();
    await turn(page, 1.5);
    expect(await markup()).not.toBe(seen);
    // pushed back up over it, still held
    await page.mouse.move(grab.x, grab.y, { steps: 12 });
    await page.waitForTimeout(100);
    await settle(page, drawing);
    const held = await markup();
    await turn(page, 1.5);
    expect(await markup()).toBe(held);
    await page.mouse.up();
    expect(problems).toEqual([]);
    await context.close();
  }, 60_000);

  it('at 390 px the closing sheet keeps the drawing still while its slide still covers it (Sol, round 28)', async () => {
    const { page, context, problems, drawing, markup } = await underSheet();
    // the close begins and its slide is stopped at its first frame, the sheet still where it was
    await page.evaluate(() => {
      const sheet = document.querySelector('[data-rows-sheet]')!;
      sheet.dispatchEvent(new Event('cancel', { cancelable: true }));
      for (const a of sheet.getAnimations()) {
        a.pause();
        a.currentTime = 0;
      }
    });
    expect(await page.evaluate(() => document.querySelector('[data-rows-sheet]')!.hasAttribute('data-closing'))).toBe(true);
    await page.waitForTimeout(100);
    await settle(page, drawing);
    const held = await markup();
    await turn(page, 1.5);
    expect(await markup()).toBe(held);
    // the slide ends, the sheet is gone, and the drawing plays
    await page.evaluate(() => document.querySelector('[data-rows-sheet]')!.getAnimations().forEach((a) => a.finish()));
    await page.waitForTimeout(100);
    expect(await page.evaluate(() => (document.querySelector('[data-rows-sheet]') as HTMLDialogElement).open)).toBe(false);
    await settle(page, drawing);
    await turn(page, 1.5);
    expect(await markup()).not.toBe(held);
    expect(problems).toEqual([]);
    await context.close();
  }, 60_000);

  // Astra, round 31: a row plays whole or not at all ("threshold 1 on the 96 x 40 SVG"), and stops once cut
  it('at 768 px a row story stops once the screen\'s edge cuts its drawing, after a first cut of a third of a pixel', async () => {
    const { page, context, problems } = await open(768, 844);
    // a row far enough down the page for its bottom edge to reach the screen's
    const first = '[data-row-drawing="agent-triforge"]';
    const markup = (): Promise<string> => page.evaluate((s: string) => document.querySelector(s)!.innerHTML, first);
    await place(page, first, 300);
    await turn(page, 0.2);
    const playing = await markup();
    await turn(page, 0.1);
    expect(await markup()).not.toBe(playing);
    // its bottom cut by a third of a pixel, then 25 px more, by the screen's bottom edge
    for (const cut of [0.33, 25.33]) {
      await page.evaluate(
        ([s, cut]: [string, number]) => {
          const el = document.querySelector(s)!;
          const b = el.getBoundingClientRect();
          window.scrollTo({ top: scrollY + b.bottom - innerHeight - cut, behavior: 'instant' });
        },
        [first, cut],
      );
      await settle(page, first);
    }
    const seen: number = await page.evaluate((s: string) => {
      const b = document.querySelector(s)!.getBoundingClientRect();
      return innerHeight - b.top;
    }, first);
    expect(seen).toBeLessThan(20);
    const held = await markup();
    await turn(page, 0.3);
    expect(await markup()).toBe(held);
    expect(problems).toEqual([]);
    await context.close();
  }, 60_000);

  // Astra, round 31: a panel loop "plays only while 15% of a drawing is on screen"
  it('at 390 px an open panel\'s loop stops below 15% on screen, after a report of 14.9%', async () => {
    const { page, context, problems } = await open(390, 844);
    const drawing = '[data-panel-drawing="agent-blueprint"]';
    const markup = (): Promise<string> => page.evaluate((s: string) => document.querySelector(s)!.innerHTML, drawing);
    await openRow(page, 'agent-blueprint');
    await place(page, drawing, 300);
    await turn(page, 0.5);
    // its top 14.9%, then 3.1%, above the screen's bottom edge
    for (const share of [0.149, 0.031]) {
      await page.evaluate(
        ([s, share]: [string, number]) => {
          const b = document.querySelector(s)!.getBoundingClientRect();
          window.scrollTo({ top: scrollY + b.top - innerHeight + b.height * share, behavior: 'instant' });
        },
        [drawing, share],
      );
      await settle(page, drawing);
    }
    const held = await markup();
    await turn(page, 1);
    expect(await markup()).toBe(held);
    expect(problems).toEqual([]);
    await context.close();
  }, 60_000);

  // Fable, round 31: a clip edge resting on a half pixel over a line starting on it left a quarter-inked speck on screens
  // under 2x; the pen waiting at the cut and the drop before it fall rest on whole pixels
  it('Campaign Health\'s clips rest on whole pixels: the pen at the cut and the drop before it falls', async () => {
    const { page, context, problems } = await open(1440, 900);
    const drawing = '[data-panel-drawing="campaign-health"]';
    await openRow(page, 'campaign-health');
    await scrollTo(page, drawing);
    // how many frames of a whole loop each clip spends at each value (passing a half pixel for a frame is not resting)
    const seen: { lead: Record<string, number>; drop: Record<string, number> } = await page.evaluate((s: string) => {
      const svg = document.querySelector(s)!;
      const lead: Record<string, number> = {};
      const drop: Record<string, number> = {};
      for (let i = 0; i < 9 * 60; i++) {
        (window as Any).__turn(1 / 60);
        const l = svg.querySelector('[data-part="lead"]')!.getAttribute('transform') ?? '';
        const d = svg.querySelector('[data-part="drop"]')!.getAttribute('transform') ?? '';
        lead[l] = (lead[l] ?? 0) + 1;
        drop[d] = (drop[d] ?? 0) + 1;
      }
      return { lead, drop };
    }, drawing);
    expect(seen.lead['translate(184.5 0)'] ?? 0).toBeLessThanOrEqual(2);
    expect(seen.lead['translate(184 0)']).toBeGreaterThan(20);
    expect(seen.drop['translate(0 30.5)'] ?? 0).toBeLessThanOrEqual(2);
    expect(seen.drop['translate(0 30)']).toBeGreaterThan(20);
    expect(problems).toEqual([]);
    await context.close();
  }, 60_000);

  // Astra and Neon, round 29: the screen helper asked for a frame every frame while the sheet was open, at rest too
  it.each([false, true])('at 390 px an open sheet at rest asks for no frame (reduced motion: %s)', async (reduce) => {
    const { page, context, problems } = await open(390, 844, { reduce });
    await openRow(page, 'creative-health');
    await page.evaluate(() => document.querySelector<HTMLElement>('[data-rows-sheet-open]')!.click());
    await page.waitForTimeout(600);
    const frames: number = await page.evaluate(
      () =>
        new Promise<number>((ok) => {
          let n = 0;
          const own = window.requestAnimationFrame.bind(window);
          window.requestAnimationFrame = (cb: FrameRequestCallback) => (n++, own(cb));
          setTimeout(() => {
            window.requestAnimationFrame = own;
            ok(n);
          }, 500);
        }),
    );
    expect(await page.evaluate(() => (document.querySelector('[data-rows-sheet]') as HTMLDialogElement).open)).toBe(true);
    expect(frames).toBeLessThanOrEqual(2);
    expect(problems).toEqual([]);
    await context.close();
  }, 60_000);

  it('at 1440 px an open panel\'s loop holds still while the header covers its drawing, and plays again below it', async () => {
    const { page, context } = await open(1440, 900);
    const slug = 'campaign-health';
    const drawing = `[data-panel-drawing="${slug}"]`;
    const markup = () => page.evaluate((s: string) => document.querySelector(s)!.innerHTML, drawing);
    await openRow(page, slug);
    await scrollTo(page, drawing);
    await turn(page, 1);
    // the drawing's bottom 40 px under the screen's top: every part of it on screen is under the header
    const tall: number = await page.evaluate((s: string) => document.querySelector(s)!.getBoundingClientRect().height, drawing);
    await place(page, drawing, 40 - tall);
    const held = await markup();
    await turn(page, 1.5);
    expect(await markup()).toBe(held);
    await scrollTo(page, drawing);
    await turn(page, 1.5);
    expect(await markup()).not.toBe(held);
    await context.close();
  }, 60_000);
});

describe('reduced motion', () => {
  it('asks for no frame: not for the open panel, not for the rows, not under the mouse', async () => {
    const { page, context } = await open(1440, 900, { reduce: true });
    const markup = await page.evaluate(() => document.querySelector('[data-panel-drawing="agent-blueprint"]')!.innerHTML);
    await scrollTo(page, '[data-panel-drawing="agent-blueprint"]');
    const line = (await page.locator('#agent-blueprint [data-row-line]').boundingBox()) as Any;
    await page.mouse.move(line.x + 300, line.y + line.height / 2);
    await page.waitForTimeout(400);
    expect(await ticks(page)).toBe(0);
    expect(await page.evaluate(() => document.querySelector('[data-panel-drawing="agent-blueprint"]')!.innerHTML)).toBe(markup);
    await context.close();
  }, 60_000);
});

describe('the panel window under the drawing (ruling 203)', () => {
  it.each([
    [1440, 48],
    [1024, 48],
    [768, 16],
    [390, 16],
    [320, 16],
  ])('at %i px the window sits %i px under the drawing', async (width, gap) => {
    const { page, context } = await open(width, 900, { script: false });
    const space = await page.evaluate(() => {
      const panel = document.querySelector('#agent-blueprint [data-panel-media]')!;
      return panel.querySelector('.pj-window')!.getBoundingClientRect().top - panel.querySelector('[data-panel-drawing]')!.getBoundingClientRect().bottom;
    });
    expect(space).toBeCloseTo(gap, 1);
    await context.close();
  }, 30_000);
});

// Sol and Fable, round 23: with 1x and 2x files a standard tablet screen drew the 360 px picture 734 px wide. The files
// now carry their widths, so the browser takes the one the window's drawn width needs.
describe('the window picture for the width it is drawn at', () => {
  it.each([
    [1440, '@1x'],
    [768, '@2x'],
  ])('at %i px on a standard screen the window shows the %s file', async (width, file) => {
    const { page, context } = await open(width, 900);
    await scrollTo(page, '#agent-blueprint .pj-window');
    await page.waitForFunction(() => document.querySelector<HTMLImageElement>('#agent-blueprint .pj-window__page')?.complete);
    const src = await page.evaluate(() => document.querySelector<HTMLImageElement>('#agent-blueprint .pj-window__page')!.currentSrc);
    expect(src).toContain(file);
    await context.close();
  }, 30_000);
});

// Fable, round 24: a 2x tablet drew the 720 px file over 1,468 device pixels; the Health demos carry their 876 px source
describe('the Health pictures at their full size', () => {
  it('offer the 876 px file beside the 360 and 720 px ones', async () => {
    const { page, context } = await open(1440, 900, { script: false });
    const sets = await page.evaluate(() =>
      ['creative-health', 'campaign-health', 'geo-health'].map((slug) => document.querySelector<HTMLImageElement>(`#${slug} .pj-window__page`)!.srcset),
    );
    for (const set of sets as string[]) expect(set.split(', ').map((s: string) => s.split(' ')[1])).toEqual(['360w', '720w', '876w']);
    await context.close();
  }, 30_000);
});
