// The close's wave and mouse light (ruling 153) on the built site (.vercel/output/static; run the build first), in real
// browsers (Playwright; Firefox and WebKit where they are installed) with a real mouse:
// - the outlined square is the one closest to the pointer at every desktop scale, also after a resize;
// - every link, button and tooltip in the close works with squares lit, and nothing it adds takes the pointer;
// - below 1024 px the mouse draws nothing;
// - until it plays, the close is the same picture with and without it, also while Home's entrance is playing;
// - reduced motion switched on mid-play gives the still back, print leaves it out, and the page's policy allows it.
// On most pages the test turns the motion clock by hand, so a light is drawn only when it says so. The times, and what
// is drawn when, are checked in close-lights.test.ts.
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

/** The motion clock, turned by hand: `__turn(dt)` runs every tick on it once. */
const handClock = () => {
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
};

/** A page with the close in the middle of the screen and its light built, the mouse's reported places noted. */
async function open(path: string, width: number, { engine = 'chromium', clock = true, reduce = false } = {}) {
  const context = await browsers[engine].newContext({ viewport: { width, height: 900 }, reducedMotion: reduce ? 'reduce' : 'no-preference' });
  const page = await context.newPage();
  const problems: string[] = [];
  page.on('console', (m: Any) => m.type() === 'error' && problems.push(m.text()));
  page.on('pageerror', (e: Error) => problems.push(String(e)));
  if (clock) await page.addInitScript(handClock);
  await page.addInitScript(() => {
    const w = window as Any;
    w.__csp = [];
    w.__at = null;
    document.addEventListener('securitypolicyviolation', (e) => w.__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
    window.addEventListener('pointermove', (e) => void (w.__at = [e.clientX, e.clientY]), true);
  });
  await page.goto(`${origin}${path}`);
  await center(page);
  if (!reduce) await page.waitForFunction(() => document.querySelector('.close__light'));
  // the light listens once the browser has said the band is on screen
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 50)))));
  return { page, context, problems };
}
const center = (page: Any) => page.evaluate(() => document.querySelector('[data-close]')!.scrollIntoView({ block: 'center', behavior: 'instant' }));
const bandOf = (page: Any): Promise<{ x: number; y: number; w: number; h: number; k: number }> =>
  page.evaluate(() => {
    const band = document.querySelector<HTMLElement>('.close__band')!;
    const r = band.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height, k: r.width / band.offsetWidth };
  });
const turn = (page: Any, times = 3) =>
  page.evaluate((times: number) => {
    for (let i = 0; i < times; i++) (window as Any).__turn(1 / 60);
  }, times);

/**
 * Moves the real mouse to a point and checks that the browser reported it there. Playwright's WebKit sometimes reports
 * a move far away, or not at all, for a few seconds (learnings, 2026-11-29): such a move says nothing about the page,
 * so it is made again; a mouse that never arrives fails.
 */
async function aim(page: Any, x: number, y: number) {
  for (let tries = 0; tries < 20; tries++) {
    if (tries) await page.waitForTimeout(500);
    await page.evaluate(() => void ((window as Any).__at = null));
    await page.mouse.move(x - 2, y);
    await page.mouse.move(x, y);
    const at = await page
      .waitForFunction(([x, y]: number[]) => {
        const at = (window as Any).__at;
        return at && Math.abs(at[0] - x) < 1.5 && Math.abs(at[1] - y) < 1.5;
      }, [x, y], { timeout: 1000 })
      .catch((error: Error) => {
        if (error.name === 'TimeoutError') return null;
        throw error;
      });
    if (at) return;
  }
  expect.fail(`the browser never reported the mouse at ${x}, ${y}`);
}

/** How much farther from the reported pointer the fully outlined square is than the closest one, in the band's pixels
 * (a hair at most where the pointer is halfway between two), and how many squares are lit. */
const outlined = (page: Any): Promise<{ farther: number | null; lit: number; full: number }> =>
  page.evaluate(() => {
    const band = document.querySelector<HTMLElement>('.close__band')!;
    const k = band.getBoundingClientRect().width / band.offsetWidth;
    const [x, y] = (window as Any).__at;
    const away = (el: Element) => {
      const r = el.getBoundingClientRect();
      return Math.hypot(r.x + r.width / 2 - x, r.y + r.height / 2 - y) / k;
    };
    const lights = [...document.querySelectorAll<SVGElement>('.close__light')];
    const full = [...document.querySelectorAll<SVGElement>('.close__near')].filter((el) => el.style.opacity === '1');
    return {
      farther: full.length === 1 ? away(full[0]) - Math.min(...lights.map(away)) : null,
      lit: lights.filter((el) => Number(el.style.opacity) > 0).length,
      full: full.length,
    };
  });

describe.each(ENGINES)('a real mouse in %s', (engine) => {
  it.each([1024, 1100, 1280, 1440, 1920])('outlines the square closest to it at %i px', async (width) => {
    const { page, context, problems } = await open('/', width, { engine });
    const band = await bandOf(page);
    for (const [x, y] of [[20, 20], [300, 40], [1380, 40], [1395, 260], [1090, 300], [350, 490], [200, 330], [130, 170], [300, 226]]) {
      await aim(page, Math.round(band.x + x * band.k), Math.round(band.y + y * band.k));
      await turn(page);
      const seen = await outlined(page);
      expect(seen.full, `one outline with the pointer at ${x}, ${y}`).toBe(1);
      expect(seen.farther!, `the closest square with the pointer at ${x}, ${y}`).toBeLessThan(0.15);
      expect(seen.lit).toBeGreaterThan(5);
    }
    expect(problems).toEqual([]);
    await context.close();
  }, 90_000);

  // ruling 173d
  it.each(['pen', 'touch'])('only a mouse lights them: a %s lights nothing, and puts out what the mouse lit', async (pointerType) => {
    // a page of its own for each, before its first wave
    for (const type of ['pointermove', 'pointerdown']) {
      const { page, context } = await open('/', 1440, { engine });
      const band = await bandOf(page);
      const [x, y] = [Math.round(band.x + 150), Math.round(band.y + 200)];
      /** What the page is told when one moves over the band, or lands on it. */
      const tell = () =>
        page.evaluate(([type, pointerType, x, y]: [string, string, number, number]) => {
          document.querySelector('.close__band')!.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType, clientX: x, clientY: y }));
        }, [type, pointerType, x, y]);
      await page.evaluate(() => void ((window as Any).__at = [0, 0]));
      await tell();
      await turn(page, 6);
      expect(await outlined(page)).toMatchObject({ lit: 0, full: 0 });
      await aim(page, x, y);
      await turn(page, 6);
      expect((await outlined(page)).lit).toBeGreaterThan(5);
      await tell();
      await turn(page, 45);
      expect(await outlined(page), type).toMatchObject({ lit: 0, full: 0 });
      await context.close();
    }
  }, 60_000);

  it('still outlines the closest square after the window changes width under a still mouse', async () => {
    const { page, context } = await open('/', 1440, { engine });
    const band = await bandOf(page);
    await aim(page, Math.round(band.x + 150), Math.round(band.y + 200));
    await turn(page);
    const before = await outlined(page);
    expect(before.farther!).toBeLessThan(0.15);
    await page.setViewportSize({ width: 1180, height: 900 });
    await expect.poll(async () => (await bandOf(page)).k, { timeout: 5000 }).toBeLessThan(0.9);
    await page.waitForTimeout(200);
    await turn(page, 30);
    const after = await outlined(page);
    expect(after.full).toBe(1);
    expect(after.farther!).toBeLessThan(0.15);
    await context.close();
  }, 60_000);

  it.each([['/', 6], ['/contact', 4]] as const)('%s: all %i links work with the squares lit, and nothing takes the pointer', async (path, count) => {
    const { page, context } = await open(path, 1440, { engine });
    await page.evaluate(() => {
      const w = window as Any;
      w.__links = [...document.querySelectorAll('.close__band a')];
      document.addEventListener('click', (e) => {
        w.__clicked = (e.target as Element).closest('a');
        e.preventDefault();
        e.stopImmediatePropagation();
      }, true);
    });
    const links: { x: number; y: number; tip: boolean }[] = await page.evaluate(() =>
      (window as Any).__links.map((el: HTMLElement) => {
        const r = el.getBoundingClientRect();
        return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2), tip: el.hasAttribute('data-tip') };
      }),
    );
    expect(links.length).toBe(count);
    const band = await bandOf(page);
    for (const [i, link] of links.entries()) {
      // across the squares and straight onto the link, with the squares still lit
      await aim(page, Math.round(band.x + 300), Math.round(band.y + 480));
      await turn(page, 1);
      expect((await outlined(page)).lit).toBeGreaterThan(5);
      const ours = await page.evaluate(() => {
        const r = document.querySelector('.close__band')!.getBoundingClientRect();
        let hit = 0;
        for (let x = 4; x < r.width; x += 16) for (let y = 4; y < r.height; y += 16) if (document.elementFromPoint(r.x + x, r.y + y)?.closest('.close__lights, .close__rings')) hit++;
        // the content's box covers the whole band, so a drawing under it is asked itself too
        const taking = [...document.querySelectorAll('.close__lights rect, .close__rings rect')].filter((el) => getComputedStyle(el).pointerEvents !== 'none').length;
        return [hit, taking];
      });
      expect(ours, 'points where a drawing of the light takes the pointer, and drawings that could').toEqual([0, 0]);
      let pressed = false;
      for (let tries = 0; tries < 5 && !pressed; tries++) {
        await aim(page, link.x, link.y);
        if (link.tip) {
          const shown = () => page.evaluate((i: number) => getComputedStyle((window as Any).__links[i], '::after').opacity, i);
          await expect.poll(shown, { timeout: 3000 }).toBe('1');
        }
        await page.evaluate(() => {
          const w = window as Any;
          w.__clicked = null;
          w.__presses = [];
          for (const type of ['mousedown', 'mouseup']) window.addEventListener(type, (e) => w.__presses.push([(e as MouseEvent).clientX, (e as MouseEvent).clientY]), { capture: true, once: true });
        });
        await page.mouse.down();
        await page.waitForTimeout(80);
        await page.mouse.up();
        pressed = await page
          .waitForFunction(() => (window as Any).__presses.length === 2, null, { timeout: 2000 })
          .then(() => page.evaluate(([x, y]: number[]) => (window as Any).__presses.every(([a, b]: number[]) => Math.abs(a - x) < 1.5 && Math.abs(b - y) < 1.5), [link.x, link.y]))
          .catch((error: Error) => {
            if (error.name === 'TimeoutError') return false;
            throw error;
          });
      }
      expect(pressed, 'the browser reported the press where it was made').toBe(true);
      expect(await page.evaluate((i: number) => (window as Any).__clicked === (window as Any).__links[i], i), `link ${i} got its click`).toBe(true);
    }
    await context.close();
  }, 120_000);

  it.each([1000, 390])('draws nothing with the mouse at %i px', async (width) => {
    const { page, context } = await open('/', width, { engine });
    const band = await bandOf(page);
    await aim(page, Math.round(band.x + 30), Math.round(band.y + 30));
    await turn(page);
    await aim(page, Math.round(band.x + 120), Math.round(band.y + 60));
    await page.evaluate(() => new Promise(requestAnimationFrame));
    const seen = await page.evaluate(() => ({
      phone: document.querySelectorAll('.close__field--phone .close__light').length,
      rings: document.querySelectorAll('.close__near').length,
      desktop: document.querySelectorAll('.close__field--desktop .close__light').length,
      lit: [...document.querySelectorAll<SVGElement>('.close__light')].filter((el) => Number(el.style.opacity) > 0).length,
    }));
    expect(seen).toEqual({ phone: 66, rings: 0, desktop: 0, lit: 0 });
    await context.close();
  }, 60_000);
});

describe('the drawing before it plays', () => {
  /** Home in a window as tall as the page, so its entrance plays while the close is on screen, at once after loading. */
  async function atOnce(width: number, state: 'noscript' | 'held' | 'mounted') {
    const probe = await browsers.chromium.newPage({ viewport: { width, height: 900 } });
    await probe.goto(`${origin}/`);
    const height: number = await probe.evaluate(() => document.documentElement.scrollHeight);
    await probe.close();
    const context = await browsers.chromium.newContext({ viewport: { width, height }, javaScriptEnabled: state !== 'noscript' });
    const page = await context.newPage();
    // held: no animation frame is ever given, so no scene starts. mounted: the scene has built its light and drawn its
    // first frame, and its clock is never turned
    if (state === 'held') await page.addInitScript(() => void (window.requestAnimationFrame = () => 1));
    if (state === 'mounted') await page.addInitScript(handClock);
    await page.goto(`${origin}/`, { waitUntil: 'load' });
    if (state === 'mounted') await page.waitForFunction(() => document.querySelector('.close__light'), null, { polling: 5 });
    const r = await bandOf(page);
    const picture = (): Promise<Buffer> => page.screenshot({ clip: { x: r.x, y: r.y, width: r.w, height: r.h } });
    const playing = () => page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length);
    return { page, context, picture, playing };
  }

  it.each([1440, 1024, 390])('at %i px is the same picture without script and before the scene starts', async (width) => {
    const still = await atOnce(width, 'noscript');
    const without = await still.picture();
    await still.context.close();
    const held = await atOnce(width, 'held');
    const waiting = await held.picture();
    expect(await held.playing(), "Home's entrance is playing").toBeGreaterThan(0);
    await held.context.close();
    expect(without.equals(waiting)).toBe(true);
  }, 60_000);

  it.each([1440, 1024, 390])('at %i px, once built and before anything lights up, the light changes no pixel', async (width) => {
    const { page, context, picture, playing } = await atOnce(width, 'mounted');
    const built = await picture();
    expect(await playing(), "Home's entrance is playing").toBeGreaterThan(0);
    const gone = await page.evaluate(() => {
      const groups = document.querySelectorAll('.close__lights, .close__rings');
      const rects = document.querySelectorAll('.close__lights rect, .close__rings rect').length;
      groups.forEach((g) => g.remove());
      return rects;
    });
    expect(gone).toBeGreaterThan(130);
    const removed = await picture();
    expect(built.equals(removed)).toBe(true);
    await context.close();
  }, 60_000);

  it('is not in the markup of any page, which has no style attribute in the close', () => {
    for (const page of ['', 'experience/', 'projects/', 'collaboration/', 'contact/', 'blog/']) {
      const html = readFileSync(`${STATIC}${page}index.html`, 'utf8');
      const close = html.match(/<section class="close[ "][\s\S]*?<\/section>/)?.[0] ?? '';
      expect(close.length, page).toBeGreaterThan(1000);
      expect(close).not.toMatch(/close__(light|edge|near|answer|lift|rings)/);
      expect(close).not.toMatch(/\sstyle=/);
    }
  });
});

describe('the words', () => {
  /** Each square by whether the words' own boxes reach into it, and how strongly it is lit. */
  const squares = (page: Any): Promise<{ covered: boolean; lit: number; x: number; y: number }[]> =>
    page.evaluate(() => {
      const desktop = matchMedia('(min-width: 1024px)').matches;
      const boxes: DOMRect[] = [];
      for (const el of document.querySelectorAll('.close__lead, .close__word, .close__button, .close__cell')) {
        const range = document.createRange();
        range.selectNodeContents(el);
        boxes.push(...(el.matches('.close__button, .close__cell') ? [el.getBoundingClientRect()] : range.getClientRects()));
      }
      const field = document.querySelector(`.close__field--${desktop ? 'desktop' : 'phone'}`)!;
      const edges = [...field.querySelectorAll<SVGElement>('.close__edge')];
      return [...field.querySelectorAll<SVGRectElement>('.close__light')].map((light, i) => {
        // the slot itself: the light is drawn smaller while it grows
        const at = field.getBoundingClientRect();
        const k = at.width / Number(field.getAttribute('width'));
        const n = (name: string) => Number(light.getAttribute(name)) * k;
        const [x, y, size] = [at.x + n('x'), at.y + n('y'), n('width')];
        const covered = boxes.some((b) => b.width > 0 && b.right > x && b.left < x + size && b.bottom > y && b.top < y + size);
        const lit = Math.max(Number(light.style.opacity || 0), Number(edges[i].style.opacity || 0));
        return { covered, lit, x: x + size / 2, y: y + size / 2 };
      });
    });
  /** Sets or clears a visitor's own text spacing; the page gets taller, so the close is brought back on screen. */
  const space = (page: Any, on: boolean) =>
    page.evaluate((on: boolean) => {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync('* { letter-spacing: 0.12em !important; word-spacing: 0.16em !important; line-height: 1.5 !important; }');
      document.adoptedStyleSheets = on ? [sheet] : [];
      document.querySelector('[data-close]')!.scrollIntoView({ block: 'center', behavior: 'instant' });
      return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 50))));
    }, on);

  it.each(ENGINES)('in %s no square reaches into them, on any page or layout', async (engine) => {
    for (const path of ['/', '/experience', '/projects', '/collaboration', '/contact', '/blog'])
      for (const width of [1440, 1100, 1024, 390, 320]) {
        const { page, context } = await open(path, width, { engine });
        const all = await squares(page);
        expect(all.length, `${path} at ${width}`).toBe(width < 1024 ? 66 : 104);
        expect(all.filter((s) => s.covered).length, `${path} at ${width}`).toBe(0);
        await context.close();
      }
  }, 120_000);

  it.each([['/', 1440], ['/', 390], ['/contact', 1440], ['/contact', 390]] as const)(
    '%s at %i px: in the normal text the wave lights every square',
    async (path, width) => {
      const { page, context } = await open(path, width);
      const dark = await page.evaluate((desktop: boolean) => {
        const lights = [...document.querySelectorAll<SVGElement>(`.close__field--${desktop ? 'desktop' : 'phone'} .close__light`)];
        const most = lights.map(() => 0);
        for (let i = 0; i < 60 * 12; i++) {
          (window as Any).__turn(1 / 60);
          lights.forEach((light, n) => void (most[n] = Math.max(most[n], Number(light.style.opacity || 0))));
        }
        return [lights.length, most.filter((v) => v < 0.02).length];
      }, width >= 1024);
      expect(dark).toEqual([width >= 1024 ? 104 : 66, 0]);
      await context.close();
    },
    60_000,
  );

  it.each(ENGINES)("in %s a square they reach into with a visitor's own text spacing stays dark", async (engine) => {
    const { page, context } = await open('/', 1440, { engine });
    await space(page, true);
    const behind = (await squares(page)).filter((s) => s.covered);
    expect(behind.length).toBeGreaterThan(7);
    // the mouse on one of them: its neighbours are lit, it is not, and the outline is elsewhere
    const target = behind.reduce((a, b) => (b.x < a.x ? b : a)); // under the first letter, away from the links
    await aim(page, target.x, target.y);
    await turn(page, 10);
    let now = await squares(page);
    expect(Math.max(...now.filter((s) => s.covered).map((s) => s.lit))).toBe(0);
    expect(Math.max(...now.filter((s) => !s.covered).map((s) => s.lit))).toBeGreaterThan(0.1);
    const outline = await page.evaluate(() =>
      [...document.querySelectorAll<SVGElement>('.close__near')]
        .filter((ring) => Number(ring.style.opacity || 0) > 0)
        .map((ring) => {
          const r = ring.getBoundingClientRect();
          return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
        }),
    );
    for (const ring of outline)
      expect(now.find((s) => Math.hypot(s.x - ring.x, s.y - ring.y) < 2), JSON.stringify(ring)).toMatchObject({ covered: false });
    // the wave passes them by too, over a whole loop
    await page.mouse.move(5, 5);
    const wave = await page.evaluate((covered: boolean[]) => {
      const lights = [...document.querySelectorAll<SVGElement>('.close__field--desktop .close__light')];
      const most = { covered: 0, clear: 0 };
      for (let i = 0; i < 60 * 10; i++) {
        (window as Any).__turn(1 / 60);
        lights.forEach((light, n) => {
          const lit = Number(light.style.opacity || 0);
          if (covered[n]) most.covered = Math.max(most.covered, lit);
          else most.clear = Math.max(most.clear, lit);
        });
      }
      return most;
    }, now.map((s) => s.covered));
    expect(wave.covered).toBe(0);
    expect(wave.clear).toBeGreaterThan(0.1);
    // with the spacing gone, the same square answers the mouse again
    await space(page, false);
    await aim(page, target.x, target.y);
    await turn(page, 10);
    now = await squares(page);
    expect(now.some((s) => s.covered)).toBe(false);
    expect(now.find((s) => Math.hypot(s.x - target.x, s.y - target.y) < 1)!.lit).toBeGreaterThan(0.1);
    await context.close();
  }, 60_000);
});

describe('while it plays', () => {
  it.each([1440, 390])('at %i px reduced motion switched on mid-play gives back the still', async (width) => {
    // the heading is left out: once the scene has played, some edges of its letters are drawn a shade differently from a
    // page opened with reduced motion. They were before the light was added too, by the same pixels
    const picture = async (page: Any): Promise<Buffer> => {
      await page.evaluate(() => void (document.querySelector<HTMLElement>('.close__ask')!.style.visibility = 'hidden'));
      // "Book a call" also has a 75 ms colour transition of its own
      await page.waitForTimeout(300);
      const r = await bandOf(page);
      return page.screenshot({ clip: { x: r.x, y: r.y, width: r.w, height: r.h } });
    };
    const fresh = await open('/', width, { reduce: true });
    const still = await picture(fresh.page);
    await fresh.context.close();

    const { page, context } = await open('/', width);
    const lit = () =>
      page.evaluate(() => {
        (window as Any).__turn(0.05);
        return [...document.querySelectorAll<SVGElement>('.close__light')].filter((el) => Number(el.style.opacity) > 0.1).length;
      });
    // through the opening to the middle of the first wave
    await expect.poll(lit, { timeout: 20_000, interval: 20 }).toBeGreaterThan(15);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect.poll(() => page.evaluate(() => document.querySelectorAll('.close__lights, .close__rings').length)).toBe(0);
    expect((await picture(page)).equals(still)).toBe(true);
    await context.close();
  }, 60_000);

  it('print leaves the light out', async () => {
    const { page, context } = await open('/', 1440);
    const band = await bandOf(page);
    await aim(page, Math.round(band.x + 150), Math.round(band.y + 200));
    await turn(page);
    expect((await outlined(page)).lit).toBeGreaterThan(5);
    const shown = () => page.evaluate(() => [...document.querySelectorAll('.close__lights, .close__rings')].map((g) => getComputedStyle(g).display));
    expect(await shown()).toEqual(['inline', 'inline']);
    await page.emulateMedia({ media: 'print' });
    expect(await shown()).toEqual(['none', 'none']);
    await context.close();
  }, 60_000);

  it.each(['/', '/contact'])("%s: follows the mouse on the page's own clock and policy, and goes quiet off screen", async (path) => {
    const { page, context, problems } = await open(path, 1440, { clock: false });
    const band = await bandOf(page);
    await aim(page, Math.round(band.x + 150), Math.round(band.y + 200));
    await expect.poll(async () => (await outlined(page)).full, { timeout: 5000 }).toBe(1);
    expect(await page.evaluate(() => (window as Any).__csp)).toEqual([]);
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    const rings = () => page.evaluate(() => [...document.querySelectorAll<SVGElement>('.close__near')].filter((el) => Number(el.style.opacity) > 0).length);
    await expect.poll(rings, { timeout: 5000 }).toBe(0);
    await page.evaluate(() => {
      const w = window as Any;
      w.__changes = 0;
      new MutationObserver((list) => (w.__changes += list.length)).observe(document.querySelector('.close__field--desktop')!, { subtree: true, attributes: true, childList: true });
    });
    for (const x of [300, 600, 900]) await aim(page, x, 500);
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => (window as Any).__changes)).toBe(0);
    expect(problems).toEqual([]);
    await context.close();
  }, 60_000);
});
