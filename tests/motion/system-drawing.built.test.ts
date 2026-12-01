// The Collaboration page's system drawing in motion on the built site (.vercel/output/static; run the build first), in
// real browsers (Playwright; Firefox where it is installed):
// - the drawing is complete without script, with reduced motion and on the scene's first frame: the same picture;
// - it plays by itself, its time stands still while it is off screen, and it carries on when it is back;
// - what moves sits exactly on the drawing at every width, also where the desktop drawing is scaled and in Firefox,
//   and again after the window or the text changes size in the middle of a round;
// - nothing covers or fades a word, and nothing moves faster than in the film he approved (round 3), nor faster on a
//   tablet, whose drawing is the phone's, only wider, than on a phone: its three moves across it take longer;
// - with only part of it on screen, something in sight keeps moving;
// - reduced motion switched on mid-round gives the still back, and print shows it.
// Most tests turn the page's motion clock by hand: they put their own in its place before the page's scripts run.
// @vitest-environment node
import { execSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { extra, stretched, type Longer } from '../../src/motion/scenes/system-drawing-score';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const STATIC = `${ROOT}/.vercel/output/static/`;
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2',
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
type Kind = 'desk' | 'phone';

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
    const file = [path, `${path}/index.html`, `${path}.html`]
      .map((p) => `${STATIC}${p.replace(/^\//, '')}`)
      .find((f) => existsSync(f) && statSync(f).isFile());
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

/** Collaboration, its problems collected; with `turned`, a motion clock that moves only when the test turns it. */
async function open(
  width: number,
  height: number,
  { engine = 'chromium', reduce = false, script = true, turned = true }: { engine?: string; reduce?: boolean; script?: boolean; turned?: boolean } = {},
) {
  const context = await browsers[engine].newContext({
    viewport: { width, height },
    reducedMotion: reduce ? 'reduce' : 'no-preference',
    javaScriptEnabled: script,
  });
  const page = await context.newPage();
  const problems: string[] = [];
  page.on('console', (m: Any) => m.type() === 'error' && problems.push(m.text()));
  page.on('pageerror', (e: Error) => problems.push(String(e)));
  if (turned)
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
  await page.goto(`${origin}/collaboration`);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  return { page, context, problems };
}

/** Scrolls the drawing's top to `top` px from the screen's and waits until its scene knows it is on screen. */
async function showDrawing(page: Any, kind: Kind, top = 130) {
  await page.waitForFunction((kind: string) => document.querySelector(`[data-s1="${kind}"] [data-s1-part]`), kind, { timeout: 10_000 });
  await page.evaluate(
    async ([kind, top]: [string, number]) => {
      const root = document.querySelector(`[data-s1="${kind}"]`)!;
      scrollTo({ top: scrollY + root.getBoundingClientRect().top - top, behavior: 'instant' });
      await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
      // observers are told in the order they were made, so once this later one is told, the scene's own has been
      await new Promise<void>((ok) => {
        const observer = new IntersectionObserver(() => (observer.disconnect(), ok()));
        observer.observe(root);
      });
    },
    [kind, top],
  );
}
/** Turns the clock by `seconds`, as many small steps as the page would take. */
const turn = (page: Any, seconds: number) =>
  page.evaluate((seconds: number) => {
    for (let i = 0; i < Math.round(seconds * 50); i++) (window as Any).__turn(1 / 50);
  }, seconds);
const picture = (page: Any, kind: Kind) =>
  page.evaluate((kind: string) => {
    const box = document.querySelector(`[data-s1="${kind}"]`)!.getBoundingClientRect();
    return { x: box.left, y: box.top + scrollY, width: box.width, height: box.height };
  }, kind).then((clip: Any) => page.screenshot({ fullPage: true, clip }));

/** How far, in CSS pixels, the edge drawn around a box is from the line it covers, at its worst side. */
const edgeOff = (page: Any, kind: Kind, node: string): Promise<number> =>
  page.evaluate(
    ([kind, node]: [string, string]) => {
      const root = document.querySelector(`[data-s1="${kind}"]`)!;
      // each engine's getBoundingClientRect treats a stroke its own way, so shapes are measured by their geometry
      const measure = (el: SVGGraphicsElement) => {
        const b = el.getBBox();
        const m = el.getScreenCTM()!;
        const [a, c] = [new DOMPoint(b.x, b.y), new DOMPoint(b.x + b.width, b.y + b.height)].map((p) => p.matrixTransform(m));
        return [a.x, a.y, c.x, c.y];
      };
      const runs = [...root.querySelectorAll<SVGPathElement>('.s1-run')].filter((run) => run.style.opacity === '1').map(measure);
      if (runs.length !== 2) return Infinity;
      const ring = [0, 1].map((i) => Math.min(...runs.map((r) => r[i]))).concat([2, 3].map((i) => Math.max(...runs.map((r) => r[i]))));
      const el = root.querySelector(`[data-s1-node="${node}"]`)!;
      const box = el.getBoundingClientRect();
      const frame = kind === 'desk' ? measure(el.querySelector('rect')!) : [box.left, box.top, box.right, box.bottom];
      // the run is 2 px, its middle half a drawn pixel inside the desktop's line and 1 px inside the phone's border box
      const inside = kind === 'desk' ? 0.5 * (root.getBoundingClientRect().width / 1024) : 1;
      return Math.max(...ring.map((v, i) => Math.abs((i < 2 ? v - frame[i] : frame[i] - v) - inside)));
    },
    [kind, node],
  );
/** How far the job's middle is from the line it is on, side to side. */
const jobOff = (page: Any, kind: Kind, line: string): Promise<number> =>
  page.evaluate(
    ([kind, line]: [string, string]) => {
      const root = document.querySelector(`[data-s1="${kind}"]`)!;
      const job = root.querySelector<SVGElement>('.s1-job')!;
      const box = job.getBoundingClientRect();
      if (Number(job.style.opacity) < 1) return Infinity;
      const [x, y] = [(box.left + box.right) / 2, (box.top + box.bottom) / 2];
      const offs = [...root.querySelectorAll(`[data-s1-line="${line}"] [data-s1-path]`)].map((el) => {
        const r = el.getBoundingClientRect();
        // the desktop's lines are drawn half a pixel up and left of the middle of the run
        if (r.width > r.height) return x > r.left - 1 && x < r.right + 1 ? Math.abs((r.top + r.bottom) / 2 - y) : Infinity;
        return y > r.top - 1 && y < r.bottom + 1 ? Math.abs((r.left + r.right) / 2 - x) : Infinity;
      });
      return Math.min(...offs);
    },
    [kind, line],
  );

/** The moves the phone's drawing makes longer at this width, worked out from the drawing itself: none on a phone
 * (ruling 169d). */
async function longerMoves(page: Any, kind: Kind): Promise<Longer[]> {
  if (kind === 'desk' || (await page.evaluate(() => document.documentElement.clientWidth)) < 600) return [];
  const [there, back, around] = await page.evaluate(() => {
    const root = document.querySelector('[data-s1="phone"]')!;
    const box = (selector: string) => root.querySelector(selector)!.getBoundingClientRect();
    const middle = (r: DOMRect) => [(r.left + r.right) / 2, (r.top + r.bottom) / 2];
    const lane = middle(box('[data-s1-line="c8"] [data-s1-port]'))[0];
    const database = box('[data-s1-node="database"]');
    const agents = box('[data-s1-group="agents"]');
    const cells = [...root.querySelectorAll('[data-s1-node="database"] .s1p__db-cell')].map((el) => middle(el.getBoundingClientRect())[1]);
    const answer = box('.s1p__lane--return-in svg').top + 4.5;
    return [
      database.right - 1 - lane + cells[1] - database.top - 1,
      database.bottom - 1 - cells.at(-1)! + database.right - 1 - lane,
      agents.bottom - 0.5 - answer + agents.right - 0.5 - lane,
    ];
  });
  return [[19.1, 1.9, extra(1.9, there, 360)], [29.3, 2.5, extra(2.5, back, 360)], [45.6, 2, extra(2, around, 360)]];
}

/** Moments in a round: a box whose edge is full, or a line the job is on. */
const MOMENTS: Record<Kind, [at: number, box: string, line?: string][]> = {
  desk: [[2.2, 'requests'], [5.3, 'voice'], [9.4, 'workflows'], [10.7, '', 'c3'], [13.4, 'tools'], [30.8, 'ai-layer'], [37, '', 'c8'], [40.8, 'team']],
  phone: [
    [2.4, 'requests'], [5.9, 'voice'], [12.5, 'workflows'], [13.8, '', 'c3'], [17.1, 'tools'], [32.5, '', 'c6'], [37.7, 'ai-layer'],
    [41.5, '', 'c7'], [50.8, 'team'],
  ],
};

describe('the complete drawing', () => {
  it.each([
    ['desk', 1440],
    ['desk', 1024],
    ['phone', 390],
    ['phone', 320],
  ] as const)('%s at %i px: without script, with reduced motion and on the first frame, the same picture', async (kind, width) => {
    const bare = await open(width, 900, { script: false });
    const reduced = await open(width, 900, { reduce: true });
    const first = await open(width, 900);
    await first.page.waitForFunction((kind: string) => document.querySelector(`[data-s1="${kind}"] [data-s1-part]`), kind);
    const [a, b, c] = [await picture(bare.page, kind), await picture(reduced.page, kind), await picture(first.page, kind)];
    expect(a.length).toBeGreaterThan(5000);
    expect(b.equals(a), 'reduced motion').toBe(true);
    expect(c.equals(a), 'the first frame').toBe(true);
    expect(await reduced.page.locator('[data-s1-part]').count()).toBe(0);
    for (const { context } of [bare, reduced, first]) await context.close();
  }, 60_000);

  it('on paper, mid-round, is the drawing alone', async () => {
    for (const [kind, width, at] of [['desk', 1440, 23.9], ['phone', 390, 22.9]] as const) {
      const { page, context } = await open(width, 2400);
      await showDrawing(page, kind);
      await turn(page, at);
      const shown = () =>
        page.evaluate((kind: string) => {
          const root = document.querySelector(`[data-s1="${kind}"]`)!;
          const parts = [...root.querySelectorAll('[data-s1-part], .s1-chips')];
          return {
            // not checkVisibility(), which is true in Chromium for an SVG group that is not displayed
            parts: parts.filter((el) => getComputedStyle(el).display !== 'none').length,
            today: getComputedStyle(root.querySelector('[data-s1-today]')!).transform,
          };
        }, kind);
      expect((await shown()).parts).toBeGreaterThan(0);
      expect((await shown()).today).not.toBe('none');
      await page.emulateMedia({ media: 'print' });
      expect(await shown()).toEqual({ parts: 0, today: 'none' });
      await context.close();
    }
  }, 60_000);
});

describe.each(ENGINES)('in %s', (engine) => {
  it.each([
    ['desk', 1440, 900],
    ['phone', 390, 844],
  ] as const)('%s plays by itself, stands still off screen and carries on, with no error or policy violation', async (kind, width, height) => {
    const { page, context, problems } = await open(width, height, { engine, turned: false });
    const violations: string[] = [];
    await page.exposeFunction('__violation', (what: string) => violations.push(what));
    await page.evaluate(() =>
      document.addEventListener('securitypolicyviolation', (e) => (window as Any).__violation(`${e.violatedDirective} ${e.blockedURI}`)),
    );
    const root = `[data-s1="${kind}"]`;
    const running = () => page.evaluate(() => (window as Any)[Symbol.for('dbenger.motion.clock')].running);
    /** Where the edge of Requests has got to: the offset of the first run that shows. */
    const shown = () =>
      page.evaluate(
        (root: string) => [...document.querySelectorAll<SVGElement>(`${root} .s1-run`)].map((r) => (r.style.opacity === '1' ? r.style.strokeDashoffset : '')).join(),
        root,
      );
    await page.evaluate((root: string) => {
      const box = document.querySelector(root)!.getBoundingClientRect();
      scrollTo({ top: scrollY + box.top - 130, behavior: 'instant' });
    }, root);
    await page.waitForFunction(
      (root: string) => [...document.querySelectorAll<SVGElement>(`${root} .s1-run`)].some((run) => run.style.opacity === '1'),
      root,
      { timeout: 10_000 },
    );
    // off screen: nothing more is asked for, and nothing has moved when it comes back
    const y = await page.evaluate(() => scrollY);
    await page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
    await page.waitForFunction(
      (root: string) => document.querySelector(root)!.getBoundingClientRect().bottom < 0,
      root,
    );
    await page.waitForTimeout(400);
    const stopped = await shown();
    await page.waitForTimeout(1500);
    expect(await shown()).toBe(stopped);
    expect(stopped.replaceAll(',', '')).not.toBe('');
    await page.evaluate((y: number) => scrollTo({ top: y, behavior: 'instant' }), y);
    await page.waitForFunction(
      ([root, was]: [string, string]) =>
        [...document.querySelectorAll<SVGElement>(`${root} .s1-run`)].map((r) => (r.style.opacity === '1' ? r.style.strokeDashoffset : '')).join() !== was,
      [root, stopped],
      { timeout: 5000 },
    );
    expect(await running()).toBe(true);
    expect(problems).toEqual([]);
    expect(violations).toEqual([]);
    await context.close();
  }, 40_000);

  it.each([320, 360, 390, 768, 1023, 1024, 1055, 1100, 1440])('at %i px what moves sits exactly on the drawing', async (width) => {
    const kind = width < 1024 ? 'phone' : 'desk';
    const { page, context } = await open(width, 2600, { engine });
    await showDrawing(page, kind);
    const longer = await longerMoves(page, kind);
    let now = 0;
    for (const [designed, box, line] of MOMENTS[kind]) {
      const at = stretched(designed, longer);
      await turn(page, at - now);
      now = at;
      if (box) expect(await edgeOff(page, kind, box), `${box} at ${at} s`).toBeLessThan(0.1);
      // the job's middle is half a pixel past the desktop's 1 px line, as the film draws it
      else expect(await jobOff(page, kind, line!), `${line} at ${at} s`).toBeLessThan(0.6);
    }
    await context.close();
  }, 60_000);
});

describe('a change of size in the middle of a round', () => {
  it('the window, the layout and the text: it stays where it is in the round, on the drawing', async () => {
    const { page, context, problems } = await open(390, 2600);
    await showDrawing(page, 'phone');
    await turn(page, 12.5);
    expect(await edgeOff(page, 'phone', 'workflows')).toBeLessThan(0.1);
    // wider, in the same layout
    await page.setViewportSize({ width: 768, height: 2600 });
    await expect.poll(() => edgeOff(page, 'phone', 'workflows')).toBeLessThan(0.1);
    // a visitor's own line height: only the height changes
    await page.evaluate(() => {
      for (const el of document.querySelectorAll<HTMLElement>('.s1p__sub')) el.style.lineHeight = '44px';
    });
    expect(await edgeOff(page, 'phone', 'workflows')).toBeGreaterThan(5);
    // it looks every 0.2 s; Workflows' edge is on its way out by then, so Your tools' is the next whole one
    await turn(page, 17.1 - 12.5);
    expect(await edgeOff(page, 'phone', 'tools')).toBeLessThan(0.1);
    expect(await page.locator('.s1-job').count()).toBe(1);
    // the desktop layout: the phone's parts go and the desktop's come
    await page.setViewportSize({ width: 1100, height: 2600 });
    await expect.poll(() => page.locator('[data-s1="phone"] [data-s1-part]').count()).toBe(0);
    await showDrawing(page, 'desk');
    await turn(page, 2.2);
    expect(await edgeOff(page, 'desk', 'requests')).toBeLessThan(0.1);
    expect(problems).toEqual([]);
    await context.close();
  }, 60_000);
});

describe('a tablet turned in the middle of a move that is longer on the wider drawing', () => {
  it.each([
    [19.8, 'along the database'],
    [30.9, 'back along it'],
    [46.8, "round the agents' edge"],
    [38.2, 'between them'],
  ])('at %s s, %s: the job is at the same place in the round', async (at) => {
    const { page, context } = await open(390, 2600);
    await showDrawing(page, 'phone');
    await turn(page, at);
    const same = () => page.evaluate(() => {
      const root = document.querySelector('[data-s1="phone"]')!;
      const parts = [...root.querySelectorAll<SVGElement>('[data-s1-part]')];
      // how far each run has been drawn or has run out, and how full each tint is: the same at any width
      return parts.filter((el) => el.matches('.s1-run, .s1p__tint, .s1p__mark')).map((el) => [Number(el.style.strokeDashoffset) || 0, Number(/scale.\(([\d.]+)/.exec(el.style.transform)?.[1] ?? 0)]).flat();
    });
    // a still frame at each width: nothing turns the clock in between
    const narrow = await same();
    expect(await longerMoves(page, 'phone')).toEqual([]);
    await page.setViewportSize({ width: 1000, height: 2600 });
    await expect.poll(async () => page.evaluate(() => Number(document.querySelector('.s1p__layer')!.getAttribute('width')))).toBeGreaterThan(900);
    await turn(page, 0.02);
    const longer = await longerMoves(page, 'phone');
    for (const [, , more] of longer) expect(more).toBeGreaterThan(0.5);
    const wide = await same();
    expect(wide.length).toBe(narrow.length);
    // the job's own long run is shared out by its length, which is not the same at both widths: at most a few differ
    const apart = wide.filter((v: number, i: number) => Math.abs(v - narrow[i]) > 0.06).length;
    expect(apart, `${apart} of ${wide.length}`).toBeLessThanOrEqual(2);
    // and back again it is where it was
    await page.setViewportSize({ width: 390, height: 2600 });
    await expect.poll(async () => page.evaluate(() => Number(document.querySelector('.s1p__layer')!.getAttribute('width')))).toBeLessThan(400);
    await turn(page, 0.02);
    const again = await same();
    expect(Math.max(...again.map((v: number, i: number) => Math.abs(v - narrow[i])))).toBeLessThan(0.1);
    await context.close();
  }, 60_000);
});

// ruling 169e
describe("a window resized between the phone's drawing and the desktop's", () => {
  it('each keeps its own time: it stands still while the other shows, and carries on from there', async () => {
    const { page, context } = await open(820, 3200);
    /** How far each run has been drawn or has run out, how full each tint is, and where the job is. */
    const at = (kind: Kind): Promise<string> =>
      page.evaluate((kind: string) => [...document.querySelectorAll<HTMLElement>(`[data-s1="${kind}"] [data-s1-part]`)].map((el) => el.style.cssText).join('|'), kind);
    const to = async (width: number, kind: Kind) => {
      await page.setViewportSize({ width, height: 3200 });
      await showDrawing(page, kind);
      await turn(page, 0.02);
    };
    await showDrawing(page, 'phone');
    await turn(page, 5.88);
    expect(await edgeOff(page, 'phone', 'voice')).toBeLessThan(0.1);
    await to(1100, 'desk');
    // the first time, the desktop's starts at the beginning
    await turn(page, 2.18);
    expect(await edgeOff(page, 'desk', 'requests')).toBeLessThan(0.1);
    const desk = await at('desk');
    await to(820, 'phone');
    expect(await edgeOff(page, 'phone', 'voice'), 'not at the beginning, and not 2 s further on').toBeLessThan(0.1);
    const phone = await at('phone');
    await to(1100, 'desk');
    expect(await edgeOff(page, 'desk', 'requests')).toBeLessThan(0.1);
    await turn(page, 3.1);
    expect(await at('desk')).not.toBe(desk);
    expect(await edgeOff(page, 'desk', 'voice')).toBeLessThan(0.1);
    await to(820, 'phone');
    await turn(page, 2);
    expect(await at('phone')).not.toBe(phone);
    await context.close();
  }, 60_000);
});

describe.each(ENGINES)('a narrower window in %s', (engine) => {
  it('never makes the page wider than the screen, not even for one frame', async () => {
    const { page, context } = await open(1023, 900, { engine });
    await showDrawing(page, 'phone');
    for (const [from, to] of [[1023, 768], [768, 390], [844, 390], [390, 320]]) {
      await page.setViewportSize({ width: from, height: 900 });
      await page.waitForTimeout(300);
      await page.evaluate(() => {
        const w = window as Any;
        w.__over = [];
        w.__look = () => w.__over.push(document.documentElement.scrollWidth - document.documentElement.clientWidth);
        w.__looking = true;
        addEventListener('resize', w.__look);
        const frame = () => {
          w.__look();
          if (w.__looking) requestAnimationFrame(frame);
        };
        frame();
      });
      await page.setViewportSize({ width: to, height: 900 });
      await page.waitForFunction((to: number) => innerWidth === to, to);
      await page.waitForTimeout(300);
      const over: number[] = await page.evaluate(() => {
        const w = window as Any;
        w.__looking = false;
        removeEventListener('resize', w.__look);
        return w.__over;
      });
      expect(over.length).toBeGreaterThan(5);
      expect(Math.max(...over), `${from} to ${to} px`).toBe(0);
    }
    await context.close();
  }, 30_000);
});

describe('a change to reduced motion in the middle of a round', () => {
  it.each([
    ['desk', 1440, 23.9],
    ['phone', 390, 22.9],
  ] as const)('%s: on, the still comes back at once; off, the round starts again from its rest', async (kind, width, at) => {
    const still = await open(width, 2400, { reduce: true });
    const { page, context } = await open(width, 2400);
    await showDrawing(page, kind);
    await turn(page, at);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect.poll(() => page.locator('[data-s1-part]').count()).toBe(0);
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    // the top of the page again, so both pictures are taken with the bars in the same place
    await expect.poll(async () => (await picture(page, kind)).equals(await picture(still.page, kind))).toBe(true);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await showDrawing(page, kind);
    await turn(page, 2.2);
    expect(await edgeOff(page, kind, 'requests')).toBeLessThan(0.1);
    await context.close();
    await still.context.close();
  }, 60_000);
});

describe('over a whole round', () => {
  it.each([
    ['desk', 1440, 42.9],
    ['phone', 390, 52.9],
    ['phone', 570, 52.9],
    ['phone', 580, 52.9],
    ['phone', 599, 52.9],
  ] as const)('%s at %i px: a round takes %s s, to the frame', async (kind, width, loop) => {
    const { page, context } = await open(width, 2600);
    await showDrawing(page, kind);
    expect(stretched(loop, await longerMoves(page, kind)), 'a phone and the desktop keep the approved times').toBe(loop);
    const same = await page.evaluate(
      ([kind, loop]: [string, number]) => {
        const root = document.querySelector(`[data-s1="${kind}"]`)!;
        const frame = () => [...root.querySelectorAll<HTMLElement>('[data-s1-part], [data-s1-part] *, [data-s1-chip]')].map((el) => el.style.cssText).join('|');
        const step = () => (window as Any).__turn(0.05);
        const frames: string[] = [];
        for (let i = 0; i < Math.round((2 * loop + 12) * 20); i++) {
          step();
          frames.push(frame());
        }
        // 8 to 11 s into the second round against the same stretch of the third, and a tenth of a second to each side;
        // the first round is left out, because a part that cannot be seen still has no place from a round before
        const round = Math.round(loop * 20);
        const from = round + 160;
        const numbers = (f: string) => (f.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
        // how far apart the two stretches are at most; adding up steps of 0.05 s leaves a last digit's rounding
        const apart = (shift: number) =>
          Math.max(
            ...frames.slice(from, from + 60).map((f, i) => {
              const [a, b] = [numbers(f), numbers(frames[from + i + round + shift])];
              return a.length === b.length ? Math.max(0, ...a.map((v, k) => Math.abs(v - b[k]))) : Infinity;
            }),
          );
        return { moves: new Set(frames.slice(from, from + 60)).size, exact: apart(0), early: apart(-2), late: apart(2) };
      },
      [kind, loop] as [string, number],
    );
    expect(same.moves).toBeGreaterThan(10);
    expect(same.exact, JSON.stringify(same)).toBeLessThan(0.02);
    expect(Math.min(same.early, same.late), 'a tenth of a second off would show').toBeGreaterThan(1);
    await context.close();
  }, 60_000);

  it.each([
    ['desk', 1440, 42.9, 170],
    ['desk', 1024, 42.9, 170],
    ['phone', 390, 52.9, 370],
    ['phone', 320, 52.9, 400],
    ['phone', 599, 52.9, 400],
    ['phone', 600, 52.9, 360],
    ['phone', 768, 52.9, 360],
    ['phone', 820, 52.9, 360],
    ['phone', 1023, 52.9, 360],
  ] as const)('%s at %i px: nothing covers or fades a word, no run jumps, and the job keeps its speed', async (kind, width, designed, fastest) => {
    const { page, context } = await open(width, 2600);
    await showDrawing(page, kind);
    const longer = await longerMoves(page, kind);
    const loop = stretched(designed, longer);
    expect(longer.filter(([, , more]) => more > 0).length > 0, 'only a tablet has longer moves').toBe(kind === 'phone' && width >= 600);
    const seen = await page.evaluate(
      ([kind, loop]: [string, number]) => {
        const root = document.querySelector(`[data-s1="${kind}"]`)!;
        const words: { el: Element; text: string; left: number; right: number; top: number; bottom: number }[] = [];
        const texts = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        while (texts.nextNode()) {
          const node = texts.currentNode;
          const el = node.parentElement!;
          if (el.closest('[data-s1-chip]') || !node.textContent!.trim()) continue;
          const range = document.createRange();
          range.selectNode(node);
          const b = range.getBoundingClientRect();
          words.push({ el, text: node.textContent!, left: b.left, right: b.right, top: b.top + 3, bottom: b.bottom - 3 });
        }
        const covers = (l: number, t: number, r: number, b: number) =>
          words.filter((w) => r > w.left && l < w.right && b > w.top && t < w.bottom).map((w) => w.text);
        const job = root.querySelector<SVGElement>('.s1-job')!;
        const runs = [...root.querySelectorAll<SVGPathElement>('.s1-run')].map((el) => ({ el, length: el.getTotalLength(), ends: [0, 0], on: false }));
        const covered = new Set<string>();
        for (const { el, length } of runs)
          for (let along = 0; along <= length; along += 2) {
            const p = el.getPointAtLength(along).matrixTransform(el.getScreenCTM()!);
            for (const text of covers(p.x, p.y, p.x, p.y)) covered.add(text);
          }
        // a tint is under its box's words: before them in the desktop's SVG, behind them in the phone's boxes
        for (const tint of root.querySelectorAll<SVGGraphicsElement>('.s1-wash')) {
          const t = tint.getBBox();
          for (const el of root.querySelectorAll<SVGTextElement>('text:not([data-s1-chip] *)')) {
            const b = el.getBBox();
            const meet = b.x < t.x + t.width && b.x + b.width > t.x && b.y < t.y + t.height && b.y + b.height > t.y;
            if (meet && !(tint.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)) covered.add(`a tint: ${el.textContent}`);
          }
        }
        for (const tint of root.querySelectorAll('.s1p__tint'))
          if (getComputedStyle(tint).zIndex !== '-1' || getComputedStyle(tint.parentElement!).isolation !== 'isolate')
            covered.add(`a tint: ${tint.parentElement!.textContent}`);
        const faded = new Set<string>();
        let last: number[] | null = null;
        let jobSpeed = 0;
        let runSpeed = 0;
        let outSpeed = 0; // the end of a run that runs out
        const rate = 100;
        for (let i = 0; i < loop * rate; i++) {
          (window as Any).__turn(1 / rate);
          const b = job.getBoundingClientRect();
          const on = Number(job.style.opacity) > 0.01;
          if (on) for (const text of covers(b.left, b.top, b.right, b.bottom)) covered.add(text);
          const at = on ? [(b.left + b.right) / 2, (b.top + b.bottom) / 2] : null;
          // it fades out before it starts somewhere else, so a jump while it shows counts as well
          if (at && last) jobSpeed = Math.max(jobSpeed, Math.hypot(at[0] - last[0], at[1] - last[1]) * rate);
          last = at;
          for (const run of runs) {
            const offset = Number(run.el.style.strokeDashoffset);
            const ends = [Math.max(0, -offset), Math.min(1, 1 - offset)];
            const shows = run.el.style.opacity === '1';
            if (shows && run.on) {
              for (const e of [0, 1]) runSpeed = Math.max(runSpeed, Math.abs(ends[e] - run.ends[e]) * run.length * rate);
              outSpeed = Math.max(outSpeed, (ends[0] - run.ends[0]) * run.length * rate);
            }
            run.ends = ends;
            run.on = shows;
          }
          if (i % 20 === 0)
            for (const { el, text } of words)
              for (let n: Element = el; n !== root; n = n.parentElement!) if (Number(getComputedStyle(n).opacity) < 1) faded.add(text);
        }
        return { words: words.length, covered: [...covered], faded: [...faded], jobSpeed, runSpeed, outSpeed };
      },
      [kind, loop],
    );
    expect(seen.words).toBeGreaterThan(30);
    expect(seen.covered).toEqual([]);
    expect(seen.faded).toEqual([]);
    expect(seen.jobSpeed).toBeGreaterThan(50);
    // on a tablet that is ruling 167f's own limit. The drawing's fastest there is 358.0
    expect(seen.jobSpeed).toBeLessThan(fastest);
    // on a phone the fastest end of a run is the return line's as it runs out, over the whole height of the drawing; on
    // the widest tablet it is a box's edge as it is drawn
    expect(seen.runSpeed).toBeLessThan(kind === 'desk' ? 700 : width < 600 ? 950 : 1100);
    // rulings 167f and 171f: 1,000 px a second on a tablet, and no more for being rounded (the sixth decimal is 0.2 at most)
    expect(seen.outSpeed).toBeGreaterThan(100);
    if (kind === 'phone' && width >= 600) expect(seen.outSpeed).toBeLessThanOrEqual(1000.3);
    await context.close();
  }, 90_000);
});

describe('with part of the drawing on screen', () => {
  it.each([
    ['desk', 1440, 900, -500, 2.6],
    ['desk', 1440, 900, 560, 2.6],
    ['phone', 390, 844, 100, 2.6],
    ['phone', 390, 844, -350, 2.6],
    ['phone', 390, 844, -1000, 2.6],
    ['phone', 320, 568, -700, 2.6],
    ['phone', 768, 390, -600, 2.6],
    ['phone', 1023, 600, -300, 2.6],
    ['phone', 1023, 600, -900, 2.8],
  ] as const)('%s at %i x %i with its top at %i px: something in sight keeps moving (still for under %f s)', async (kind, width, height, top, most) => {
    const { page, context } = await open(width, height);
    await showDrawing(page, kind, top);
    const still = await page.evaluate((kind: string) => {
      const root = document.querySelector(`[data-s1="${kind}"]`)!;
      const parts = [...root.querySelectorAll<HTMLElement>('[data-s1-part]')].filter((el) => !el.matches('.s1-runs, .s1-jobs, .s1p__layer, .s1p__pale'));
      const bar = Math.max(...[...document.querySelectorAll('.site-header, [data-rows-bar][data-shown]')].map((el) => el.getBoundingClientRect().bottom));
      let longest = 0;
      let now = 0;
      let was = '';
      for (let i = 0; i < 800; i++) {
        (window as Any).__turn(0.1);
        const seen = parts
          .map((el) => {
            const b = el.getBoundingClientRect();
            const s = el.style;
            return b.bottom > bar && b.top < innerHeight && Number(s.opacity) > 0.01 ? s.opacity + s.transform + s.strokeDashoffset : '';
          })
          .join('|');
        now = seen === was ? now + 0.1 : 0;
        longest = Math.max(longest, now);
        was = seen;
      }
      return { longest, moved: longest < 80 };
    }, kind);
    expect(still.moved).toBe(true);
    // the rest is 1.6 s; a skip waits up to 0.8 s, and where the next part is just out of sight it is a little longer
    expect(still.longest).toBeLessThan(most);
    await context.close();
  }, 60_000);
});
