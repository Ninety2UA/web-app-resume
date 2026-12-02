// What answers the mouse on the built site (.vercel/output/static; run the build first), with a real mouse (hover.css,
// ruling 166): something that is only an icon is filled, anything with words and a frame gets a frame, plain words get a
// line. The toolbar's own fill is in toolbar-light.built.test.ts. A colour change there must be at once, must not move
// anything, and must not leave a focused thing without a ring; and no link or button may stay as it is under the mouse.
// A frame is one line on every screen, with no pale line in it. All of it follows the pointer in use and not the device's
// main one (ruling 170a), and takes the system's colours where they are forced (170d).
// The Blog's post is the fixture's (build-site.ts).
// @vitest-environment node
import { execSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildSite, FIXTURE_POSTS, removeBuilds } from './build-site';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const STATIC = `${ROOT}/.vercel/output/static/`;
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2',
};
const GREEN = 'rgb(0, 122, 85)';
const WHITE = 'rgb(255, 255, 255)';
/** A frame as it is computed: its image, its width, and how far it lies outside. */
const FRAME = [`linear-gradient(${GREEN}, ${GREEN})`, '2px'];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

const load = () => {
  try {
    return createRequire(`${ROOT}/`)('playwright');
  } catch {
    return createRequire(`${execSync('npm root -g', { encoding: 'utf8' }).trim()}/`)('playwright');
  }
};
const playwright = load();
const ENGINES = ['chromium', 'webkit', 'firefox'].filter((engine) => existsSync(playwright[engine].executablePath()));
const browsers: Record<string, Any> = {};
const servers: Server[] = [];
let origin = '';
let postOrigin = '';

async function serve(folder: string): Promise<string> {
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
    const file = [path, `${path}/index.html`].map((p) => `${folder}${p.replace(/^\//, '')}`).find((f) => existsSync(f) && statSync(f).isFile());
    if (!file) return res.writeHead(404).end();
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
  });
  servers.push(server);
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  const address = server.address();
  return `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
}

beforeAll(async () => {
  if (!existsSync(`${STATIC}index.html`)) throw new Error(`no prerendered site in ${STATIC}: run the build first`);
  origin = await serve(STATIC);
  postOrigin = await serve(`${await buildSite(FIXTURE_POSTS)}static/`);
  for (const engine of ENGINES) browsers[engine] = await playwright[engine].launch();
  // Chromium's own values: hover none 1 and hover 2, pointer coarse 2 and fine 4. Firefox's: coarse 1, fine 2, hover 4
  const pointers = (hover: number, pointer: number) =>
    [`--blink-settings=primaryHoverType=${hover},availableHoverTypes=3,primaryPointerType=${pointer},availablePointerTypes=6`];
  browsers['a laptop with a touch screen'] = await playwright.chromium.launch({ args: pointers(2, 4) });
  browsers['a tablet with a mouse (Chromium)'] = await playwright.chromium.launch({ args: pointers(1, 2) });
  if (ENGINES.includes('firefox'))
    browsers['a tablet with a mouse (Firefox)'] = await playwright.firefox.launch({
      firefoxUserPrefs: { 'ui.primaryPointerCapabilities': 1, 'ui.allPointerCapabilities': 7 },
    });
}, 600_000);

afterAll(async () => {
  await Promise.all(Object.values(browsers).map((b) => b.close()));
  await Promise.all(servers.map((server) => new Promise((ok) => server.close(ok))));
  removeBuilds();
});

const url = (path: string) => `${path.startsWith('/blog/') || path === '/blog?post' ? postOrigin : origin}${path}`;

/** Moves the mouse onto the first element that matches, in the middle of the screen; false when the browser put the
 * mouse somewhere else (learnings/2026-11-29-playwright-webkit-can-misplace-a-press.md). */
async function hover(page: Any, selector: string): Promise<boolean> {
  const el = page.locator(selector).first();
  await el.evaluate((e: Element) => e.closest('.site-header') || e.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const box = await el.boundingBox();
  await page.mouse.move(box.x + box.width / 2 - 3, box.y + box.height / 2);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  return page
    .waitForFunction((s: string) => document.querySelector(s)!.matches(':hover'), selector, { timeout: 2000 })
    .then(() => true, () => false);
}

/** Runs a test on a fresh page, again each time the browser misplaces the mouse. */
async function onPage(
  engine: string, path: string, width: number, run: (page: Any, on: (selector: string) => Promise<void>) => Promise<void>,
  { density = 1, turned = false }: { density?: number; turned?: boolean } = {},
) {
  class Misplaced extends Error {}
  for (let tries = 1; ; tries++) {
    const page = await browsers[engine].newPage({ viewport: { width, height: 900 }, deviceScaleFactor: density });
    try {
      // a motion clock that moves only when the test turns it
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
          w.__turn = (seconds: number) => {
            for (let i = 0; i < Math.round(seconds * 50); i++) [...ticks].forEach((tick) => tick(0.02));
          };
        });
      await page.goto(url(path));
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      await page.waitForTimeout(600);
      await run(page, async (selector) => {
        if (!(await hover(page, selector))) throw new Misplaced(selector);
      });
      return;
    } catch (error) {
      if (!(error instanceof Misplaced) || tries === 8) throw error;
    } finally {
      await page.close();
    }
  }
}

/** A picture's pixels on a line into each side of a box that fills it but for 4 px: G for green, K for black. */
async function sides(page: Any, selector: string, engine: string, density: number): Promise<string[]> {
  const box = await page.locator(selector).first().boundingBox();
  const clip = { x: Math.floor(box.x) - 4, y: Math.floor(box.y) - 4, width: Math.ceil(box.width) + 8, height: Math.ceil(box.height) + 8 };
  const png = (await page.screenshot({ clip })).toString('base64');
  // on a page of its own: the site's policy takes no data: pictures
  const blank = await browsers[engine].newPage();
  try {
    return await blank.evaluate(async ([png, density]: [string, number]) => {
      const image = new Image();
      image.src = `data:image/png;base64,${png}`;
      await image.decode();
      const { width, height } = image;
      const canvas = Object.assign(document.createElement('canvas'), { width, height });
      const context = canvas.getContext('2d')!;
      context.drawImage(image, 0, 0);
      const at = (x: number, y: number) => {
        const [red, green, blue] = context.getImageData(x, y, 1, 1).data;
        return red < 110 && green > 90 && blue < 160 ? 'G' : red < 70 ? 'K' : '.';
      };
      const line = (pixel: (i: number) => string) => Array.from({ length: Math.ceil(8 * density) }, (_, i) => pixel(i)).join('');
      const [x, y] = [Math.round(width * 0.2), Math.round(height / 2)];
      return [line((i) => at(i, y)), line((i) => at(width - 1 - i, y)), line((i) => at(x, i)), line((i) => at(x, height - 1 - i))];
    }, [png, density]);
  } finally {
    await blank.close();
  }
}

describe.each(ENGINES)('under the mouse in %s', (engine) => {
  // the page, what the mouse is on, and what fills (the same thing unless named)
  it.each([
    ['/', '.site-header__marks a', ''],
    ['/experience', '.xrow__button', '.xrow__cell'],
    ['/projects', '.pjrow__button', '.pjrow__cell'],
    ['/projects', '.pjrow__link', ''],
    ['/contact', '.ledger__copy', ''],
    ['/', '.close__cell', ''],
  ])('%s: %s is filled, its icon white, at once', async (path, selector, filled) => {
    await onPage(engine, path, 1440, async (page, on) => {
      const read = (pseudo: string | null) =>
        page.evaluate(([s, pseudo]: [string, string | null]) => {
          const el = document.querySelector(s)!;
          const own = getComputedStyle(el);
          const r = el.getBoundingClientRect();
          return { background: getComputedStyle(el, pseudo).backgroundColor, colour: own.color, eased: own.transitionProperty.split(', ').filter((p) => /^(all|color|background.*)$/.test(p) && own.transitionDuration !== '0s'), size: [r.width, r.height] };
        }, [filled || selector, pseudo]);
      const pseudo = selector === '.close__cell' ? '::before' : null;
      const before = await read(pseudo);
      await on(selector);
      expect(await read(pseudo)).toEqual({ background: GREEN, colour: WHITE, eased: [], size: before.size });
      // its icon has no colour of its own
      expect(
        await page.evaluate((s: string) => {
          const drawn = [...document.querySelector(s)!.querySelectorAll('svg, svg *')].flatMap((e) => [getComputedStyle(e).fill, getComputedStyle(e).stroke]);
          return drawn.filter((c) => c.startsWith('rgb') && c !== 'rgb(0, 0, 0)' && c !== 'rgb(255, 255, 255)');
        }, filled || selector),
      ).toEqual([]);
    });
  }, 60_000);

  it.each([
    ['/', '.home-button--ghost'],
    ['/', '.home-outline-link'],
    ['/', '.home-ask__chip'],
    ['/', '.close__button--ghost'],
    ['/collaboration', '.co-button:not(.co-button--filled)'],
    ['/contact', '.contact-button--ghost'],
    ['/contact', '.contact-chip[aria-pressed="false"]'],
    ['/blog', '.blog-button'],
    ['/blog/fixture-post', '.article-copy'],
  ])('%s: %s gets a 2 px frame, and keeps its words and its ground', async (path, selector) => {
    await onPage(engine, path, 1440, async (page, on) => {
      const read = () =>
        page.evaluate((s: string) => {
          const el = document.querySelector(s)!;
          const { color, backgroundColor, borderTopWidth, borderImageSource, borderImageWidth, borderImageOutset, outlineStyle } = getComputedStyle(el);
          const r = el.getBoundingClientRect();
          return {
            kept: [color, backgroundColor, borderTopWidth, r.width, r.height, outlineStyle],
            frame: [borderImageSource, borderImageWidth, Number.parseFloat(borderImageOutset)],
          };
        }, selector);
      const before = await read();
      await on(selector);
      const after = await read();
      expect(after.kept).toEqual(before.kept);
      expect(before.frame[0]).toBe('none');
      expect(after.frame).toEqual([...FRAME, 0]);
    });
  }, 60_000);

  it.each([
    ['/experience', '.xp-filter__cells > .xp-filter__cell:nth-child(2)', 1440],
    ['/experience', '.xp-filter__cells > .xp-filter__cell:nth-child(3)', 800],
    ['/projects', '.pj-filter__cells > .pj-filter__cell:nth-child(2)', 1440],
    ['/projects', '.pj-filter__cells > .pj-filter__cell:nth-child(4)', 800],
    ['/contact', '.drafter__tone', 1440],
  ] as const)('%s: %s gets a frame over the lines round it, on grey', async (path, selector, width) => {
    await onPage(engine, path, width, async (page, on) => {
      if (path === '/contact') {
        await page.locator('.drafter__box textarea').fill('We need help with measurement for our app next quarter.');
        await page.waitForSelector(selector, { state: 'visible' });
        await page.waitForTimeout(500);
      }
      await on(selector);
      await page.waitForTimeout(250);
      expect(
        await page.evaluate((s: string) => {
          const el = document.querySelector<HTMLElement>(s)!;
          const { backgroundColor, borderImageSource, borderImageWidth, borderImageOutset } = getComputedStyle(el);
          return [backgroundColor, borderImageSource, borderImageWidth, borderImageOutset, el.scrollWidth <= el.clientWidth];
        }, selector),
      ).toEqual(['rgb(244, 244, 245)', ...FRAME, '1px', true]);
    });
  }, 60_000);

  // a border and a shadow inside it were rounded apart: in Firefox at a density of 2 and in Chrome at 1.5, a pale line
  it.each(
    ([
      ['/', '.home-button--ghost'],
      ['/', '.home-outline-link'],
      ['/', '.close__button--ghost'],
      ['/blog', '.blog-button'],
      ['/contact', '.contact-chip[aria-pressed="false"]'],
      ['/experience', '.xp-filter__cells > .xp-filter__cell:nth-child(2)'],
      ['/projects', '.pj-filter__cells > .pj-filter__cell:nth-child(2)'],
    ] as const).flatMap(([path, selector]) => [1, 1.5, 2, 3].map((density) => [path, selector, density] as const)),
  )('%s: the frame of %s is one 2 px line at a density of %d', async (path, selector, density) => {
    await onPage(engine, path, 1440, async (page, on) => {
      await on(selector);
      await page.waitForTimeout(300);
      for (const side of await sides(page, selector, engine, density)) {
        expect(side.match(/G+/g)?.length, side).toBe(1);
        expect(Math.abs(side.match(/G+/)![0].length - 2 * density), side).toBeLessThanOrEqual(1);
      }
    }, { density });
  }, 60_000);

  it("the line of a project in Blog's list is one 2 px line, and moves nothing", async () => {
    await onPage(engine, '/blog', 1440, async (page, on) => {
      const size = () => page.locator('.blog-project').first().evaluate((el: Element) => [el.getBoundingClientRect().width, el.getBoundingClientRect().height]);
      const before = await size();
      await on('.blog-project');
      await page.waitForTimeout(250);
      expect(await size()).toEqual(before);
      const [left, right, top, bottom] = await sides(page, '.blog-project', engine, 2);
      for (const side of [left, right, top]) expect(side).not.toContain('G');
      expect(bottom.match(/G+/g)?.length, bottom).toBe(1);
      expect(Math.abs(bottom.match(/G+/)![0].length - 4), bottom).toBeLessThanOrEqual(1);
    }, { density: 2 });
  }, 60_000);

  it('the chosen filter stays as it is', async () => {
    for (const [path, name] of [['/experience', 'xp'], ['/projects', 'pj']]) {
      const selector = `.${name}-filter__cells > .${name}-filter__cell:first-child`;
      await onPage(engine, path, 1440, async (page, on) => {
        await on(selector);
        expect(await page.evaluate((s: string) => getComputedStyle(document.querySelector(s)!).borderImageSource, selector)).toBe('none');
      });
    }
  }, 60_000);

  it.each([
    ['/', '.site-header__nav a', [1440]],
    ['/', '.site-footer__column a', [1440, 800, 390]],
    ['/', '.site-footer__feed', [1440, 800, 390]],
    ['/', '.site-footer__legal a', [1440, 800, 390]],
    ['/blog', '.blog-topic__place', [1440, 800]],
    ['/blog', '.blog-meanwhile__all', [1440, 800]],
    ['/blog/fixture-post', '.article-crumbs a', [1440, 800]],
    ['/blog/fixture-post', '.article-filed__topic a', [1440, 800]],
    ['/blog/fixture-post', '.article-share', [1440, 800]],
  ] as [string, string, number[]][])('%s: %s gets a line just under its words', async (path, selector, widths) => {
    for (const width of widths) {
      await onPage(engine, path, width, async (page, on) => {
        await on(selector);
        await page.waitForTimeout(350);
        const line = await page.evaluate((s: string) => {
          const el = document.querySelector(s)!;
          const range = document.createRange();
          const words = [...el.childNodes].filter((n) => n.nodeType === 3 && n.textContent!.trim());
          range.selectNodeContents(words[0] ?? el);
          const text = range.getBoundingClientRect();
          const box = el.getBoundingClientRect();
          const after = getComputedStyle(el, '::after');
          const bottom = box.bottom - Number.parseFloat(after.bottom);
          return {
            under: bottom - Number.parseFloat(after.height) - (text.top + text.bottom) / 2,
            half: Number.parseFloat(getComputedStyle(el).fontSize) / 2,
            height: after.height, colour: after.backgroundColor, shown: after.opacity, transform: after.transform,
            wide: Math.abs(Number.parseFloat(after.width) - box.width) < 1,
            sideways: document.documentElement.scrollWidth - innerWidth,
          };
        }, selector);
        expect(line).toMatchObject({ height: '2px', colour: GREEN, shown: '1', transform: 'none', wide: true });
        // below the letters' tails, and no further than 10 px from them
        expect(line.under, `${selector} at ${width}`).toBeGreaterThan(line.half + 1);
        expect(line.under, `${selector} at ${width}`).toBeLessThan(line.half + 10);
        expect(line.sideways).toBeLessThanOrEqual(0);
      });
    }
  }, 90_000);

  // ruling 172d
  it('grey words turn dark under the mouse, and grey again when a touch takes over', async () => {
    for (const [path, selector] of [
      ['/', '.site-footer__column a'],
      ['/', '.site-footer__feed'],
      ['/', '.site-footer__legal a'],
      ['/blog/', '.blog-tabs__tab'],
      ['/blog/fixture-post', '.article-crumbs a'],
    ])
      await onPage(engine, path, 1440, async (page, on) => {
        // Blog's tabs come with posts on two topics, and the fixture is one post: a tab of the test's own
        if (selector === '.blog-tabs__tab')
          await page.evaluate(() => {
            const tab = Object.assign(document.createElement('a'), { className: 'blog-tabs__tab', href: '/blog', textContent: 'AI agents' });
            tab.style.width = 'fit-content';
            document.querySelector('.blog-index')!.prepend(tab);
          });
        const colour = () =>
          page.evaluate((s: string) => {
            const probe = document.body.appendChild(document.createElement('i'));
            const of = (name: string) => ((probe.style.color = `var(${name})`), getComputedStyle(probe).color);
            const names = { [of('--d1-muted')]: 'grey', [of('--d1-ink')]: 'dark' };
            probe.remove();
            return names[getComputedStyle(document.querySelector(s)!).color];
          }, selector);
        expect(await colour(), `${selector} at rest`).toBe('grey');
        await on(selector);
        expect(await colour(), `${selector} under the mouse`).toBe('dark');
        await page.evaluate(() => document.documentElement.toggleAttribute('data-touch', true));
        expect(await page.evaluate((s: string) => document.querySelector(s)!.matches(':hover'), selector)).toBe(true);
        expect(await colour(), `${selector} after a touch`).toBe('grey');
      });
  }, 90_000);

  it("a focus ring inside a filled icon is white, so it shows on the fill", async () => {
    await onPage(engine, '/', 1440, async (page, on) => {
      await page.evaluate(() => {
        const cells = document.querySelectorAll<HTMLElement>('.close__cell');
        cells[1].focus();
      });
      await page.keyboard.press(engine === 'webkit' ? 'Alt+Shift+Tab' : 'Shift+Tab');
      await on('.close__cell');
      expect(
        await page.evaluate(() => {
          const el = document.querySelector('.close__cell')!;
          const { outlineStyle, outlineColor } = getComputedStyle(el);
          return [el.matches(':focus-visible'), outlineStyle, outlineColor];
        }),
      ).toEqual([true, 'solid', WHITE]);
    });
  }, 60_000);
});

// its links and buttons are real, and its loop writes some of their colours inline (ruling 169a)
describe.each(ENGINES)("Collaboration's computer in %s", (engine) => {
  const look = (page: Any, selector: string, pseudo: string | null = null) =>
    page.evaluate(([s, pseudo]: [string, string | null]) => {
      const el = document.querySelector(s)!;
      const { color, borderImageSource, borderImageWidth, zIndex } = getComputedStyle(el);
      const { width, height } = el.getBoundingClientRect();
      return { color, background: getComputedStyle(el, pseudo).backgroundColor, frame: [borderImageSource, borderImageWidth], zIndex, size: [width, height] };
    }, [selector, pseudo]);
  const DARK = { background: 'rgb(0, 96, 69)', color: 'rgb(250, 250, 250)' };
  /** Presses a side, which stops the loop, so the window is as the page draws it. */
  const choose = async (page: Any, side: string) => {
    await page.locator(`button[data-collab-switch-option="${side}"]`).evaluate((el: HTMLElement) => el.click());
    await page.waitForSelector(`.cs-win[data-side="${side}"]:not([data-film])`);
    await page.waitForTimeout(700);
  };

  it.each(['projects', 'team'])('with %s chosen: icons fill, the black button turns green, and the rest gets a frame', async (side) => {
    const other = side === 'projects' ? 'team' : 'projects';
    const black = side === 'projects' ? '.cs-button--book' : '.cs-button--resume';
    await onPage(engine, '/collaboration', 1440, async (page, on) => {
      await choose(page, side);
      for (const cell of [1, 2, 3].map((n) => `.cs-cells__cell:nth-child(${n})`)) {
        const before = await look(page, cell);
        await on(cell);
        expect(await look(page, cell, '::after'), cell).toMatchObject({ background: GREEN, color: WHITE, size: before.size });
      }
      const before = await look(page, black);
      expect(before.background).not.toBe(DARK.background);
      await on(black);
      expect(await look(page, black)).toMatchObject({ ...DARK, frame: ['none', expect.anything()], size: before.size });
      if (side === 'team') {
        const book = await look(page, '.cs-button--book');
        await on('.cs-button--book');
        expect(await look(page, '.cs-button--book')).toEqual({ ...book, frame: FRAME });
      }
      const option = `button[data-collab-switch-option="${other}"]`;
      const left = await look(page, option);
      await on(option);
      expect(await look(page, option)).toEqual({ ...left, background: 'rgb(244, 244, 245)', frame: FRAME, zIndex: '1' });
      const chosen = `button[data-collab-switch-option="${side}"]`;
      const still = await look(page, chosen);
      await on(chosen);
      expect(await look(page, chosen)).toEqual(still);
    });
  }, 60_000);

  it('while its loop plays, on both sides', async () => {
    await onPage(engine, '/collaboration', 1440, async (page, on) => {
      await page.evaluate(() => document.querySelector('.cs-win')!.scrollIntoView({ block: 'center', behavior: 'instant' }));
      await page.waitForFunction(() => ((window as Any).__turn(0.02), document.querySelector('.cs-win[data-film][data-side="projects"]')));
      const inline = () => page.evaluate(() => document.querySelector<HTMLElement>('.cs-button--book')!.style.color);
      expect(await inline(), 'the loop writes its colours').not.toBe('');
      await on('.cs-button--book');
      expect(await look(page, '.cs-button--book')).toMatchObject(DARK);
      await on('.cs-cells__cell');
      expect(await look(page, '.cs-cells__cell', '::after')).toMatchObject({ background: GREEN, color: WHITE });
      await page.mouse.move(2, 2);
      for (let i = 0; i < 200 && (await page.evaluate(() => document.querySelector<HTMLElement>('.cs-win')!.dataset.side)) === 'projects'; i++)
        await page.evaluate(() => (window as Any).__turn(0.1));
      // the rest of the change of sides
      await page.evaluate(() => (window as Any).__turn(1.5));
      expect(await page.evaluate(() => document.querySelector('.cs-win')!.matches('[data-film][data-side="team"]'))).toBe(true);
      expect(await inline()).not.toBe('');
      const before = await look(page, '.cs-button--book');
      await on('.cs-button--book');
      expect(await look(page, '.cs-button--book')).toEqual({ ...before, frame: FRAME });
      await on('.cs-button--resume');
      expect(await look(page, '.cs-button--resume')).toMatchObject(DARK);
    }, { turned: true });
  }, 60_000);
});

// ruling 169b
describe.each(ENGINES)('the menu of phones and tablets in %s', (engine) => {
  it.each([390, 820])('at %i px a mouse draws a line under the words of each link in it', async (width) => {
    await onPage(engine, '/experience', width, async (page, on) => {
      await page.locator('.phone-menu__button').evaluate((el: HTMLElement) => el.click());
      await page.waitForSelector('.phone-menu__foot a', { state: 'visible' });
      await page.waitForTimeout(600);
      const links: string[] = await page.evaluate(() =>
        [...document.querySelectorAll('.phone-menu__pages a, .phone-menu__foot a')].map((el, i) => (el.setAttribute('data-link', String(i)), `[data-link="${i}"]`)));
      expect(links).toHaveLength(9);
      const line = (link: string) =>
        page.evaluate((s: string) => {
          const el = document.querySelector(s)!;
          const words = el.querySelector('[data-phone-menu-label]') ?? el;
          const { textDecorationLine, textDecorationColor, textDecorationThickness, textUnderlineOffset } = getComputedStyle(words);
          const { width, height } = el.getBoundingClientRect();
          return { line: [textDecorationLine, textDecorationColor, textDecorationThickness, textUnderlineOffset], size: [width, height] };
        }, link);
      for (const [i, link] of links.entries()) {
        const before = await line(link);
        expect(before.line[0]).toBe('none');
        await on(link);
        expect(await line(link), link).toEqual({ line: ['underline', GREEN, '2px', i < 5 ? '6px' : '4px'], size: before.size });
      }
    });
  }, 60_000);

  it('its button is filled, 36 px of it, and its icon is white and stays where it is', async () => {
    await onPage(engine, '/experience', 820, async (page, on) => {
      const read = () =>
        page.evaluate(() => {
          const el = document.querySelector('.phone-menu__button')!;
          const { backgroundColor, backgroundClip, color, paddingTop } = getComputedStyle(el);
          const [r, icon] = [el, el.querySelector('svg')!].map((e) => e.getBoundingClientRect());
          return {
            fill: [backgroundColor, backgroundClip, color, paddingTop],
            drawn: getComputedStyle(el.querySelector('path')!).stroke,
            place: [r.x, r.y, r.width, r.height, icon.x, icon.y, icon.width],
          };
        });
      const before = await read();
      await on('.phone-menu__button');
      expect(await read()).toEqual({ fill: [GREEN, 'content-box', WHITE, '4px'], drawn: WHITE, place: before.place });
    });
  }, 60_000);
});

// ruling 170a
describe('the pointer in use', () => {
  it('every sheet asks for any mouse, and for no touch since it was used', () => {
    const files = readdirSync(`${ROOT}/src`, { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.css'));
    const sheets = files.map((file) => [file, readFileSync(`${ROOT}/src/${file}`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')]);
    const asks = sheets.flatMap(([file, css]) => [...css.matchAll(/@media([^{]*(?:hover|pointer):[^{]*)\{\s*([^{]*)\{/g)].map((m) => [file, m[1].trim(), m[2].trim()]));
    expect(asks.length).toBeGreaterThan(9);
    for (const [file, query, next] of asks) expect([file, query, next]).toEqual([file, '(any-hover: hover) and (any-pointer: fine)', ':where(:root:not([data-touch]))']);
  });

  const look = (page: Any, selector: string): Promise<string> =>
    page.evaluate((s: string) => {
      const el = document.querySelector(s)!;
      const of = (pseudo?: string) => {
        const c = getComputedStyle(el, pseudo);
        return [c.backgroundColor, c.color, c.borderImageSource, c.textDecorationLine, pseudo && c.opacity].join(' ');
      };
      return [of(), of('::before'), of('::after')].join(' | ');
    }, selector);
  const media = (page: Any) =>
    page.evaluate(() => ['(hover: hover) and (pointer: fine)', '(any-hover: hover) and (any-pointer: fine)'].map((q) => matchMedia(q).matches));

  it.each([
    ['/', '.home-ask__chip'],
    ['/', '.home-button--ghost'],
    ['/', '.home-button:not(.home-button--ghost)'],
    ['/', '.site-header__book'],
    ['/', '.close__cell'],
    ['/collaboration', '.co-button--filled'],
    ['/contact', '.contact-button--filled'],
    ['/experience', '.xp-filter__cells > .xp-filter__cell:nth-child(2)'],
    ['/projects', '.pjrow__link'],
    ['/', '.site-header__nav a'],
    ['/blog', '.blog-project'],
    ['/contact', '.ledger__name'],
    // ruling 172d
    ['/', '.site-footer__column a'],
    ['/', '.site-footer__feed'],
    ['/', '.site-footer__legal a'],
    ['/blog/fixture-post', '.article-crumbs a'],
    // ruling 173b
    ['/', '.home-arrow-link'],
    ['/', '.home-work__link'],
    ['/', '.home-ask__notice a'],
    ['/projects', '.pj-index__link[href="#my-system"]'],
    ['/collaboration', '.co-ai__demo'],
    ['/collaboration', '.co-more'],
    ['/contact', '.contact-notice a'],
    ['/blog/fixture-post', '.article-body a'],
  ])('on a laptop with a touch screen, %s: a tap leaves %s as it was, and the mouse brings the hover back', async (path, selector) => {
    await onPage('a laptop with a touch screen', path, 1440, async (page, on) => {
      expect(await media(page)).toEqual([true, true]);
      // the tap presses nothing, so what is chosen stays as it is
      await page.evaluate(() => addEventListener('click', (e) => (e.preventDefault(), e.stopImmediatePropagation()), true));
      const cdp = await page.context().newCDPSession(page);
      await page.mouse.move(2, 450);
      const el = page.locator(selector).first();
      await el.evaluate((e: Element) => e.closest('.site-header') || e.scrollIntoView({ block: 'center', behavior: 'instant' }));
      await page.waitForTimeout(400);
      const rest = await look(page, selector);
      const tap = async () => {
        const box = await el.boundingBox();
        const touchPoints = [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }];
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await page.waitForFunction((s: string) => document.querySelector(s)!.matches(':hover'), selector, { timeout: 5000 });
        await page.waitForTimeout(400);
        expect(await look(page, selector), 'after a tap').toBe(rest);
      };
      await tap();
      await on(selector);
      await page.waitForTimeout(400);
      expect(await look(page, selector), 'under the mouse').not.toBe(rest);
      await tap();
    });
  }, 60_000);

  it.each(['a tablet with a mouse (Chromium)', 'a tablet with a mouse (Firefox)'])('%s: the mouse shows the hover', async (device) => {
    if (!browsers[device]) return;
    for (const [path, selector] of [
      ['/', '.home-ask__chip'],
      ['/', '.close__cell'],
      ['/', '.site-header__book'],
      ['/', '.site-footer__column a'],
      ['/', '.phone-menu__button'],
      ['/contact', '.contact-chip[aria-pressed="false"]'],
    ])
      await onPage(device, path, 820, async (page, on) => {
        expect(await media(page)).toEqual([false, true]);
        const rest = await look(page, selector);
        await on(selector);
        await page.waitForTimeout(400);
        expect(await look(page, selector), selector).not.toBe(rest);
      });
    await onPage(device, '/experience', 820, async (page, on) => {
      await page.locator('.phone-menu__button').evaluate((el: HTMLElement) => el.click());
      await page.waitForSelector('.phone-menu__foot a', { state: 'visible' });
      await page.waitForTimeout(600);
      await on('.phone-menu__pages a');
      expect(await page.evaluate(() => getComputedStyle(document.querySelector('.phone-menu__pages a [data-phone-menu-label]')!).textDecorationLine)).toBe('underline');
    });
  }, 90_000);
});

// ruling 173b. A hover comes with one on everything round it, and a rule can draw it beside the link or under it, so
// Chromium is told that the link and all it is in are hovered, and everything near it is read before and after.
describe('after a touch', () => {
  const PAGES = ['/', '/experience', '/projects', '/collaboration', '/contact', '/blog', '/blog/fixture-post', '/privacy'];

  /** Which kinds of link, button and field look different with a hover, out of how many. */
  async function changed(path: string, width: number, forced: boolean, touch: boolean): Promise<{ all: number; changed: string[] }> {
    const context = await browsers.chromium.newContext({
      viewport: { width, height: 900 }, reducedMotion: 'reduce', forcedColors: forced ? 'active' : 'none', bypassCSP: true,
    });
    try {
      const page = await context.newPage();
      await page.goto(url(path));
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      await page.waitForTimeout(800);
      await page.addStyleTag({ content: '*, ::before, ::after { transition: none !important; animation: none !important }' });
      if (path === '/contact') {
        // the draft's menu opens with its third word
        await page.waitForSelector('.contact-chip[aria-pressed]');
        await page.locator('.drafter textarea').fill('A note of four');
        await page.waitForFunction(() => getComputedStyle(document.querySelector('button.drafter__tone')!).visibility === 'visible');
        await page.locator('button.drafter__tone').evaluate((el: HTMLElement) => el.click());
        await page.waitForSelector('.drafter__menu button[aria-checked="true"]');
      }
      if (width < 1024) {
        await page.locator('.phone-menu__button').evaluate((el: HTMLElement) => el.click());
        await page.waitForSelector('.phone-menu__foot a', { state: 'visible' });
      }
      await page.evaluate((touch: boolean) => {
        document.documentElement.toggleAttribute('data-touch', touch);
        document.querySelectorAll('[data-rows-panel][hidden]').forEach((panel) => panel.removeAttribute('hidden'));
      }, touch);
      const kinds: string[] = await page.evaluate(() => {
        const kinds = new Map<string, Element>();
        for (const el of document.querySelectorAll('a, button, label, input, textarea, summary')) {
          const r = el.getBoundingClientRect();
          if (!r.width || !r.height) continue;
          const state = ['aria-current', 'aria-pressed', 'aria-checked', 'aria-expanded'].map((a) => el.getAttribute(a)).join();
          const kind = `${el.tagName}.${el.getAttribute('class') ?? ''}<${el.parentElement!.closest('[class]')?.getAttribute('class') ?? ''} ${state}`;
          if (!kinds.has(kind)) kinds.set(kind, el);
        }
        return [...kinds].map(([kind, el], i) => (el.setAttribute('data-kind', String(i)), kind));
      });
      const cdp = await context.newCDPSession(page);
      await cdp.send('DOM.enable');
      await cdp.send('CSS.enable');
      const { root } = await cdp.send('DOM.getDocument', { depth: -1 });
      // each kind's element and what it is in, as the protocol's node ids
      const chains = new Map<string, number[]>();
      const walk = (node: Any, above: number[]) => {
        const chain = node.nodeType === 1 ? [...above, node.nodeId] : above;
        const attributes: string[] = node.attributes ?? [];
        const at = attributes.indexOf('data-kind');
        if (at >= 0) chains.set(attributes[at + 1], chain);
        for (const child of node.children ?? []) walk(child, chain);
      };
      walk(root, []);
      const look = (i: number): Promise<string> =>
        page.evaluate((i: number) => {
          const READ = [
            'color', 'backgroundColor', 'backgroundImage', 'borderTopColor', 'borderRightColor', 'borderBottomColor', 'borderLeftColor',
            'borderTopWidth', 'borderBottomWidth', 'borderImageSource', 'boxShadow', 'outlineStyle', 'outlineColor', 'outlineOffset',
            'opacity', 'visibility', 'display', 'transform', 'scale', 'translate', 'rotate', 'filter', 'clipPath', 'zIndex', 'fill', 'stroke',
            'textDecorationLine', 'textDecorationColor', 'textDecorationThickness', 'textUnderlineOffset', 'paddingTop', 'paddingLeft',
            'fontWeight', 'width', 'height', 'content', 'pointerEvents',
          ] as const;
          let near = document.querySelector(`[data-kind="${i}"]`)!;
          for (let up = 0; up < 3 && near.parentElement && near.parentElement !== document.body && near.parentElement.tagName !== 'MAIN'; up++) near = near.parentElement;
          return [near, ...near.querySelectorAll('*')]
            .flatMap((el) => [null, '::before', '::after'].map((pseudo) => {
              const style = getComputedStyle(el, pseudo);
              if (pseudo && style.content === 'none') return '';
              // Chromium's own, on any page: with forced colours the border of a styled button or field is lit
              const own = !pseudo && matchMedia('(forced-colors: active)').matches && el.matches('button, input, textarea');
              return READ.map((property) => (own && /^border\w+Color$/.test(property) ? '' : style[property])).join();
            }))
            .join('|');
        }, i);
      const found: string[] = [];
      for (const [i, kind] of kinds.entries()) {
        const before = await look(i);
        const chain = chains.get(String(i))!;
        for (const nodeId of chain) await cdp.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: ['hover'] });
        expect(await page.evaluate((i: number) => document.querySelector(`[data-kind="${i}"]`)!.matches(':root:hover *:hover'), i), kind).toBe(true);
        if ((await look(i)) !== before) found.push(kind);
        for (const nodeId of chain) await cdp.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: [] });
      }
      return { all: kinds.length, changed: found };
    } finally {
      await context.close();
    }
  }

  it.each(PAGES.flatMap((path) => [390, 820, 1440].map((width) => [path, width] as const)))(
    '%s at %i px: nothing keeps a hover, also in forced colours',
    async (path, width) => {
      for (const forced of [false, true]) {
        // with the mouse it does find the hovers
        const mouse = await changed(path, width, forced, false);
        expect(mouse.changed.length, `${mouse.changed.length} of ${mouse.all}`).toBeGreaterThan(mouse.all / 3);
        const touch = await changed(path, width, forced, true);
        expect(touch.changed, `forced colours: ${forced}`).toEqual([]);
      }
    },
    180_000,
  );
});

// ruling 173a and i: a fill or a frame must not hide it, so it is looked for in the picture: what the mouse shows alone,
// and what it shows with a key's focus added. Each kind is looked at once, on the first page that has it
describe("a key's focus under the mouse", () => {
  const PAGES = ['/', '/experience', '/projects', '/collaboration', '/contact', '/blog', '/blog/fixture-post', '/privacy'];

  it.concurrent.each([390, 1440].flatMap((width) => (['none', 'light', 'dark'] as const).map((forced) => [width, forced] as const)))(
    'every kind of link, button and field shows it (%i px, forced colours: %s)',
    async (width, forced) => {
      const context = await browsers.chromium.newContext({
        viewport: { width, height: 900 }, reducedMotion: 'reduce', bypassCSP: true,
        forcedColors: forced === 'none' ? 'none' : 'active', colorScheme: forced === 'dark' ? 'dark' : 'light',
      });
      const blank = await context.newPage();
      const done: string[] = [];
      const unseen: string[] = [];
      for (const path of PAGES) {
        const page = await context.newPage();
        await page.goto(url(path));
        await page.evaluate(() => document.fonts.ready.then(() => undefined));
        await page.waitForTimeout(1200);
        const side = page.locator('button[data-collab-switch-option="projects"]');
        if (await side.count()) await side.evaluate((el: HTMLElement) => el.click());
        await page.waitForTimeout(700);
        await page.addStyleTag({ content: '*, ::before, ::after { transition: none !important }' });
        // the links in the closed rows as well
        await page.evaluate(() => document.querySelectorAll('[data-rows-panel][hidden]').forEach((panel) => panel.removeAttribute('hidden')));
        const kinds: string[] = await page.evaluate((done: string[]) => {
          const kinds = new Map<string, HTMLElement>();
          for (const el of document.querySelectorAll<HTMLElement>('a, button, input, textarea')) {
            const r = (el.closest('label') ?? el).getBoundingClientRect();
            if (!r.width || !r.height || el.tabIndex < 0 || el.closest('[aria-hidden="true"], [inert]') || (el as HTMLButtonElement).disabled) continue;
            if (getComputedStyle(el).visibility !== 'visible' || el.matches('.skip-link')) continue;
            const state = ['aria-current', 'aria-pressed', 'aria-checked', 'aria-expanded'].map((a) => el.getAttribute(a)).join();
            const kind = `${el.tagName}.${el.getAttribute('class') ?? ''}<${el.parentElement!.closest('[class]')?.getAttribute('class') ?? ''} ${state} ${el.matches(':checked')}`;
            if (!kinds.has(kind) && !done.includes(kind)) kinds.set(kind, el);
          }
          return [...kinds].map(([kind, el], i) => (el.setAttribute('data-kind', String(i)), kind));
        }, done);
        done.push(...kinds);
        for (const [i, kind] of kinds.entries()) {
          const el = page.locator(`[data-kind="${i}"]`);
          const at = await el.evaluate((e: HTMLElement) => {
            (document.activeElement as HTMLElement | null)?.blur();
            const box = e.closest('label') ?? e;
            if (!box.closest('.site-header')) box.scrollIntoView({ block: 'center', behavior: 'instant' });
            // a row, a card or a field can have the ring of what is in it
            let near: Element = box;
            for (let up = 0; up < 3 && near.parentElement!.offsetHeight < 400; up++) near = near.parentElement!;
            // and a link that covers its whole card has it round the card, however tall that is
            const cover = getComputedStyle(e, '::after');
            const covers = cover.content !== 'none' && cover.position === 'absolute' && cover.top === '0px' && cover.bottom === '0px';
            if (covers && getComputedStyle(e).position === 'static' && e.offsetParent?.contains(near)) near = e.offsetParent;
            const r = box.getClientRects()[0];
            const n = near.getBoundingClientRect();
            const [left, top] = [Math.max(0, Math.min(r.left, n.left) - 8), Math.max(0, Math.min(r.top, n.top) - 8)];
            return {
              x: r.left + Math.min(r.width / 2, 40), y: r.top + r.height / 2, longest: Math.max(r.width, r.height),
              clip: {
                x: left, y: top,
                width: Math.min(innerWidth, Math.max(r.right, n.right) + 8) - left,
                height: Math.min(innerHeight, Math.max(r.bottom, n.bottom) + 8) - top,
              },
            };
          });
          expect([at.clip.width > 0, at.clip.height > 0], `${path} ${kind} ${JSON.stringify(at)}`).toEqual([true, true]);
          await page.mouse.move(at.x - 1, at.y);
          await page.mouse.move(at.x, at.y);
          await page.waitForTimeout(300);
          const shot = async () => (await page.screenshot({ clip: at.clip, animations: 'disabled' })).toString('base64');
          const shots = [await shot()];
          expect(await el.evaluate((e: HTMLElement) => (e.focus({ focusVisible: true, preventScroll: true } as FocusOptions), e.matches(':focus-visible'))), kind).toBe(true);
          await page.waitForTimeout(250);
          shots.push(await shot());
          // how many of its points clearly change
          const points = await blank.evaluate(async (shots: string[]) => {
            const read = await Promise.all(shots.map(async (png) => {
              const image = new Image();
              image.src = `data:image/png;base64,${png}`;
              await image.decode();
              const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
              const context = canvas.getContext('2d')!;
              context.drawImage(image, 0, 0);
              return context.getImageData(0, 0, image.width, image.height).data;
            }));
            const light = (data: Uint8ClampedArray, at: number) => {
              const [r, g, b] = [0, 1, 2].map((c) => data[at + c] / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
              return 0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05;
            };
            let points = 0;
            for (let at = 0; at < read[0].length; at += 4) {
              const [a, b] = [light(read[0], at), light(read[1], at)];
              if (Math.max(a, b) / Math.min(a, b) >= 1.5) points++;
            }
            return points;
          }, shots);
          // at least a 1 px line along both of its longer sides, or round a row's square, which shows the row's focus
          if (points < Math.min(2 * at.longest - 20, 120)) unseen.push(`${path} ${kind}: ${points} of ${Math.round(at.longest)}`);
        }
        await page.close();
      }
      await context.close();
      expect(done.length).toBeGreaterThan(40);
      expect(unseen).toEqual([]);
    },
    300_000,
  );
});

// ruling 170d
describe.each(ENGINES)('forced colours in %s', (engine) => {
  it('fills, frames and lines take the highlight colour, and a focus ring stays in view', async () => {
    const context = await browsers[engine].newContext({ viewport: { width: 1440, height: 900 }, forcedColors: 'active' });
    const page = await context.newPage();
    const read = (selector: string, pseudo: string | null = null) =>
      page.evaluate(([s, pseudo]: [string, string | null]) => {
        const c = getComputedStyle(document.querySelector(s)!, pseudo);
        return {
          background: c.backgroundColor, border: c.borderTopColor, below: c.borderBottomColor, image: c.borderImageSource,
          outline: [c.outlineStyle, c.outlineWidth, c.outlineColor].join(' '),
        };
      }, [selector, pseudo]);
    const go = async (path: string) => {
      await page.goto(url(path));
      await page.waitForTimeout(800);
      return page.evaluate(() => {
        const probe = document.body.appendChild(document.createElement('i'));
        probe.style.cssText = 'forced-color-adjust: none; color: Highlight';
        const highlight = getComputedStyle(probe).color;
        probe.remove();
        return [matchMedia('(forced-colors: active)').matches, highlight];
      });
    };
    const [forced, highlight] = await go('/');
    expect(forced).toBe(true);
    expect(highlight).not.toBe(GREEN);
    const on = async (selector: string) => {
      for (let tries = 0; tries < 8; tries++) if (await hover(page, selector)) return void (await page.waitForTimeout(350));
      throw new Error(`the mouse never got to ${selector}`);
    };
    await on('.site-header__marks a');
    expect(await read('.site-header__marks a')).toMatchObject({ background: highlight });
    await on('.home-ask__chip');
    expect(await read('.home-ask__chip')).toMatchObject({ border: highlight, image: 'none' });
    await on('.site-header__nav a');
    expect(await read('.site-header__nav a', '::after')).toMatchObject({ background: highlight });
    await go('/blog');
    await on('.blog-project');
    expect(await read('.blog-project')).toMatchObject({ below: highlight, image: 'none' });
    await go('/experience');
    const cell = '.xp-filter__cells > .xp-filter__cell:nth-child(2)';
    await on(cell);
    expect(await read(cell)).toMatchObject({ image: 'none', outline: `solid 2px ${highlight}` });
    await context.close();
  }, 60_000);

  it('a tip is a box in the system colours, with a clear gap over it', async () => {
    const context = await browsers[engine].newContext({ viewport: { width: 1440, height: 900 }, forcedColors: 'active', colorScheme: 'dark' });
    const page = await context.newPage();
    await page.goto(url('/'));
    await page.waitForTimeout(800);
    expect(
      await page.evaluate(() => {
        const probe = document.body.appendChild(document.createElement('i'));
        probe.style.cssText = 'forced-color-adjust: none; color: CanvasText; background: Canvas';
        const [ink, ground] = [getComputedStyle(probe).color, getComputedStyle(probe).backgroundColor];
        return ['.ai-toolbar__cell', '.close__cell'].map((s) => {
          const c = getComputedStyle(document.querySelector(s)!, '::after');
          return [c.color === ink, c.backgroundColor === ground, c.borderTopColor, c.backgroundClip, c.boxShadow.includes(ink)];
        });
      }),
    ).toEqual([0, 1].map(() => [true, true, 'rgba(0, 0, 0, 0)', 'padding-box', true]));
    await context.close();
  }, 30_000);
});

describe('the rest', () => {
  it('a touch screen has none of it', async () => {
    const context = await browsers.chromium.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    await page.goto(url('/'));
    const seen = await page.evaluate(() => [
      matchMedia('(hover: hover) and (pointer: fine)').matches,
      getComputedStyle(document.querySelector('.site-footer__column a')!, '::after').content,
    ]);
    expect(seen).toEqual([false, 'none']);
    await context.close();
  }, 30_000);

  it('with reduced motion the line fades in where it is', async () => {
    const context = await browsers.chromium.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    const page = await context.newPage();
    await page.goto(url('/'));
    const seen = await page.evaluate(() => {
      const { transform, transitionProperty, opacity } = getComputedStyle(document.querySelector('.site-header__nav a')!, '::after');
      return [transform, transitionProperty, opacity];
    });
    expect(seen).toEqual(['none', 'opacity', '0']);
    await context.close();
  }, 30_000);

  // the logo and the skip link have no hover, nor has Home's computer (a picture of one), its Ask button (always
  // emerald), the chosen side of Collaboration's computer and the toolbar (its own script's, in its own test)
  const STILL = '.site-header__lockup, .skip-link, .home-station *, .home-ask__go, .ai-toolbar__cell, [data-side="projects"] [data-collab-switch-option="projects"], [aria-hidden="true"] *, [aria-current], .article-rail__item';
  it.each(['/', '/experience', '/projects', '/collaboration', '/contact', '/blog', '/blog/fixture-post', '/privacy'])(
    '%s: every kind of link and button answers the mouse',
    async (path) => {
      const page = await browsers.chromium.newPage({ viewport: { width: 1440, height: 900 } });
      await page.goto(url(path));
      await page.waitForTimeout(1500);
      // a press on its chosen side stops the loop of Collaboration's computer, which moves what is in it
      const side = page.locator('button[data-collab-switch-option="projects"]');
      if (await side.count()) await side.evaluate((el: HTMLElement) => el.click());
      await page.waitForTimeout(700);
      // the links in the closed rows as well
      await page.evaluate(() => document.querySelectorAll('[data-rows-panel][hidden]').forEach((panel) => panel.removeAttribute('hidden')));
      const kinds: string[] = await page.evaluate((still: string) => {
        const kinds = new Map<string, Element>();
        for (const el of document.querySelectorAll('a, button, label:has(input)')) {
          const r = el.getBoundingClientRect();
          if (!r.width || !r.height || el.matches(still) || el.matches(':has(input:checked)') || (el as HTMLButtonElement).disabled) continue;
          if (getComputedStyle(el).visibility !== 'visible') continue;
          const kind = `${el.tagName}.${el.getAttribute('class') ?? ''}<${el.parentElement!.getAttribute('class') ?? el.parentElement!.closest('[class]')?.getAttribute('class') ?? ''}`;
          if (!kinds.has(kind)) kinds.set(kind, el);
        }
        return [...kinds].map(([, el], i) => (el.setAttribute('data-kind', String(i)), `${i} ${el.tagName}.${el.getAttribute('class')} ${el.textContent!.trim().slice(0, 30)}`));
      }, STILL);
      expect(kinds.length).toBeGreaterThan(5);
      const same: string[] = [];
      for (const [i, kind] of kinds.entries()) {
        const look = () =>
          page.evaluate((i: number) => {
            const el = document.querySelector(`[data-kind="${i}"]`)!;
            // what it draws, with what lies in its row: a row's button lights the row's square
            const root = el.closest('.xrow__line, .pjrow__line, .blog-post, .ledger__entry') ?? el;
            const of = (e: Element, pseudo?: string) => {
              const s = getComputedStyle(e, pseudo);
              return [s.color, s.backgroundColor, s.borderTopColor, s.borderBottomColor, s.boxShadow, s.borderImageSource, s.textDecorationLine, s.textDecorationColor, s.content, s.opacity].join();
            };
            return [root, ...root.querySelectorAll('*')].map((e) => [of(e), of(e, '::before'), of(e, '::after')].join(';')).join('|');
          }, i);
        await page.mouse.move(2, 450);
        await page.locator(`[data-kind="${i}"]`).evaluate((e: Element) => e.closest('.site-header') || e.scrollIntoView({ block: 'center', behavior: 'instant' }));
        await page.waitForTimeout(250);
        const before = await look();
        const box = await page.locator(`[data-kind="${i}"]`).boundingBox();
        // a link may wrap: its first line's start is always on it
        const at = await page.evaluate((i: number) => {
          const r = document.querySelector(`[data-kind="${i}"]`)!.getClientRects()[0];
          return [r.left + Math.min(r.width / 2, 40), r.top + r.height / 2];
        }, i);
        expect(box, kind).not.toBeNull();
        await page.mouse.move(at[0], at[1]);
        await page.waitForTimeout(300);
        if ((await look()) === before) same.push(kind);
      }
      expect(same).toEqual([]);
      await page.close();
    },
    120_000,
  );
});
