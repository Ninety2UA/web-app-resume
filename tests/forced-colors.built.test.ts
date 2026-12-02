// Forced colours (Windows contrast themes; ruling 171b to d and g) on the built site (.vercel/output/static; run the
// build first), in real browsers (Playwright; Firefox and WebKit where they are installed), in the light and dark
// colours each has (SCHEMES): a fill turns into the page's colour there, so what only a fill shows needs something
// else. Checked by its pixels where it can be:
// - what is chosen is filled with the highlight colour, and its words can be read;
// - a strip has its lines between its cells;
// - a black button has an edge, without a change of size, and the highlight colour under the mouse; Home's light green
//   Ask buttons have the edge (174b);
// - every filled box without words is still there, also those that only the loops draw (174a);
// - a drawing can be seen: its lines and fills are not forced, so they take the system's colours (ruling 173f);
// - Projects' computer shows its picture (173g).
// The toolbar is in toolbar-light.built.test.ts, and what answers the mouse in hover.built.test.ts.
// Collaboration's computer is here too: its controls take 44 px of height to the finger wherever its drawing is scaled.
// @vitest-environment node
import { execSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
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
let postOrigin = ''; // the site built with the one fixture post

async function serve(folder: string): Promise<string> {
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
    const file = [path, `${path}/index.html`].map((p) => `${folder}${p.replace(/^\//, '')}`).find((f) => existsSync(f) && statSync(f).isFile());
    if (!file) return void res.writeHead(404).end();
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
  });
  servers.push(server);
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  return `http://127.0.0.1:${(server.address() as { port: number }).port}`;
}

beforeAll(async () => {
  if (!existsSync(`${STATIC}index.html`)) throw new Error(`no prerendered site in ${STATIC}: run the build first`);
  origin = await serve(STATIC);
  postOrigin = await serve(`${await buildSite(FIXTURE_POSTS)}static/`);
  for (const engine of ENGINES) browsers[engine] = await playwright[engine].launch();
}, 600_000);

afterAll(async () => {
  await Promise.all(Object.values(browsers).map((b) => b.close()));
  await Promise.all(servers.map((server) => new Promise((ok) => server.close(ok))));
  removeBuilds();
});

type Scheme = 'light' | 'dark';
/** Playwright's Firefox has light forced colours whatever it is asked for, and its WebKit forces none (ruling 174f). */
const SCHEMES: Record<string, Scheme[]> = { chromium: ['light', 'dark'], webkit: ['light'], firefox: ['light'] };

interface Options {
  scheme?: Scheme;
  width?: number;
  forced?: boolean;
  motion?: boolean;
}

async function onPage(
  engine: string, path: string, run: (page: Any) => Promise<void>,
  { scheme = SCHEMES[engine].at(-1), width = 1440, forced = true, motion = false }: Options = {},
) {
  const context = await browsers[engine].newContext({
    viewport: { width, height: 1000 }, colorScheme: scheme, forcedColors: forced ? 'active' : 'none',
    reducedMotion: motion ? 'no-preference' : 'reduce',
  });
  try {
    const page = await context.newPage();
    await page.goto(`${path.startsWith('/blog/') ? postOrigin : origin}${path}`);
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => matchMedia('(forced-colors: active)').matches)).toBe(forced);
    const [ground, ink] = scheme === 'dark' ? ['rgb(0, 0, 0)', 'rgb(255, 255, 255)'] : ['rgb(255, 255, 255)', 'rgb(0, 0, 0)'];
    if (forced) expect([await system(page, 'Canvas'), await system(page, 'CanvasText')], `the ${scheme} colours`).toEqual([ground, ink]);
    await run(page);
  } finally {
    await context.close();
  }
}

/** The share of an element's picture (or of a part of it) that has each colour, the system's colours by name. The
 * picture is read on an empty page: the site's policy does not let its own pages read it. */
async function colours(page: Any, selector: string, part?: (box: { x: number; y: number; width: number; height: number }) => object) {
  const el = page.locator(selector).first();
  await el.evaluate((e: Element) => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await page.waitForTimeout(300);
  const box = await el.boundingBox();
  const png = (await page.screenshot({ clip: part ? part(box) : box })).toString('base64');
  const other = await page.context().newPage();
  try {
    return (await other.evaluate(async (png: string) => {
      const image = new Image();
      image.src = `data:image/png;base64,${png}`;
      await image.decode();
      const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
      const context = canvas.getContext('2d')!;
      // the highlight colour can be partly clear, so it is taken as it looks on the page
      const named = ['Canvas', 'CanvasText', 'Highlight', 'HighlightText'].map((name) => {
        context.fillStyle = 'Canvas';
        context.fillRect(0, 0, 1, 1);
        context.fillStyle = name;
        context.fillRect(0, 0, 1, 1);
        return [name, [...context.getImageData(0, 0, 1, 1).data]] as const;
      });
      context.drawImage(image, 0, 0);
      const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
      const share: Record<string, number> = { Canvas: 0, CanvasText: 0, Highlight: 0, HighlightText: 0 };
      for (let i = 0; i < data.length; i += 4)
        for (const [name, colour] of named) if ([0, 1, 2].every((c) => Math.abs(data[i + c] - colour[c]) < 12)) share[name] += 4 / data.length;
      return { share, same: String(named[0][1]) === String(named[3][1]) };
    }, png)) as { share: Record<string, number>; same: boolean };
  } finally {
    await other.close();
  }
}

/** A system colour as the browser computes it. */
const system = (page: Any, name: string): Promise<string> =>
  page.evaluate((name: string) => {
    const probe = document.body.appendChild(document.createElement('i'));
    probe.style.cssText = `forced-color-adjust: none; color: ${name}`;
    const { color } = getComputedStyle(probe);
    probe.remove();
    return color;
  }, name);

describe.each(ENGINES)('forced colours in %s', (engine) => {
  const schemes = SCHEMES[engine];

  it.each(schemes.flatMap((scheme) => [
    ['/experience', '.xp-filter__fill', scheme],
    ['/projects', '.pj-filter__cells > .pj-filter__cell:first-child', scheme],
    ['/collaboration', 'button[data-collab-switch-option="projects"]', scheme],
  ] as const))('%s: %s is filled with the highlight colour and its words can be read (%s)', async (path, selector, scheme) => {
    await onPage(engine, path, async (page) => {
      const { share, same } = await colours(page, selector);
      expect(share.Highlight, JSON.stringify(share)).toBeGreaterThan(0.5);
      // the words, and no box of the page's colour behind them
      const words = same ? share.Canvas : share.HighlightText;
      expect(words, JSON.stringify(share)).toBeGreaterThan(0.005);
      expect(words, JSON.stringify(share)).toBeLessThan(0.2);
    }, { scheme });
  }, 30_000);

  it.each([
    ['/contact', '.contact-chip', 1440],
    ['/collaboration', '.co-index__link[aria-current="true"]', 390],
  ])('%s: %s, when chosen, takes the highlight colour and the one for words on it (%i px)', async (path, selector, width) => {
    await onPage(engine, path, async (page) => {
      if (path === '/contact') {
        await page.waitForSelector('.contact-chip[aria-pressed]');
        await page.locator(selector).first().evaluate((el: HTMLElement) => el.click());
        await page.waitForSelector('.contact-chip[aria-pressed="true"]');
        await page.waitForTimeout(400);
      }
      const chosen = path === '/contact' ? '.contact-chip[aria-pressed="true"]' : selector;
      const [ground, ink, adjust] = await page.evaluate((s: string) => {
        const c = getComputedStyle(document.querySelector(s)!);
        return [c.backgroundColor, c.color, c.forcedColorAdjust ?? 'none']; // WebKit forces no colours and has no such property
      }, chosen);
      expect([ground, ink, adjust]).toEqual([await system(page, 'Highlight'), await system(page, 'HighlightText'), 'none']);
    }, { width });
  }, 30_000);

  it('the choice moves with the filter: one cell is filled, and then another', async () => {
    for (const [path, name] of [['/experience', 'xp'], ['/projects', 'pj']])
      await onPage(engine, path, async (page) => {
        const cell = (i: number) => `.${name}-filter__cells > .${name}-filter__cell:nth-child(${i})`;
        for (const at of [1, 2]) {
          await page.locator(`${cell(at)} input`).evaluate((el: HTMLInputElement) => el.click());
          await page.mouse.move(2, 2);
          await page.waitForTimeout(500);
          const filled = [];
          for (const i of [1, 2, 3]) filled.push((await colours(page, cell(i))).share.Highlight > 0.5);
          expect(filled, path).toEqual([1, 2, 3].map((i) => i === at));
        }
      });
  }, 60_000);

  it.each([
    ['/experience', '.xp-filter__cells', 1440],
    ['/projects', '.pj-filter__cells', 1440],
    ['/collaboration', '.co-index__list', 390],
  ])('%s: %s has a line round it and between its cells (%i px)', async (path, selector, width) => {
    await onPage(engine, path, async (page) => {
      // its lower edge, a line 1 px high over its whole width
      const edge = await colours(page, selector, (b) => ({ x: Math.ceil(b.x) + 1, y: Math.round(b.y + b.height) - 1, width: Math.floor(b.width) - 2, height: 1 }));
      expect(edge.share.CanvasText, JSON.stringify(edge.share)).toBeGreaterThan(0.9);
      const [ground, cell] = await page.evaluate((s: string) => {
        const strip = document.querySelector(s)!;
        return [getComputedStyle(strip).backgroundColor, getComputedStyle(strip.children[1]).forcedColorAdjust ?? 'auto'];
      }, selector);
      expect([ground, cell]).toEqual([await system(page, 'CanvasText'), 'auto']);
    }, { width });
  }, 30_000);

  // ruling 172c
  it.each([1024, 1440])("from 1024 px Collaboration's tabs are plain words on the page, with a line under the chosen one (%i px)", async (width) => {
    for (const scheme of schemes)
      await onPage(engine, '/collaboration', async (page) => {
        const { share } = await colours(page, '.co-index--page .co-index__list');
        expect(share.Canvas, JSON.stringify(share)).toBeGreaterThan(0.75);
        expect(share.CanvasText, JSON.stringify(share)).toBeLessThan(0.2);
        const list = await page.evaluate(() => getComputedStyle(document.querySelector('.co-index--page .co-index__list')!).backgroundColor);
        expect(list).toMatch(/, 0\)$|^transparent$/);
      }, { width, scheme });
  }, 60_000);

  // ruling 174a. Looked for, not listed: every box without words that has a fill in the site's own colours, so that a
  // new one is found too. Not in WebKit, which forces nothing
  it.skipIf(engine === 'webkit').each(schemes.flatMap((scheme) => [390, 820, 1440].flatMap((width) =>
    ['/', '/experience', '/projects', '/collaboration', '/contact', '/blog', '/blog/fixture-post', '/privacy'].map((path) => [path, scheme, width] as const))))(
    '%s, %s, %i px: every filled box without words is still there',
    async (path, scheme, width) => {
      /** By box: is it clearly apart from what is behind it, by its fill or by an edge? On a page of its own each time:
       * Firefox keeps its forced colours when they are switched off on an open page. */
      const boxes = async (forced: boolean) => {
        let read: Record<string, boolean> = {};
        await onPage(engine, path, async (page) => {
          read = await page.evaluate(() => {
            document.querySelectorAll('[data-rows-panel][hidden]').forEach((panel) => panel.removeAttribute('hidden'));
            const context = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })!;
            const read = (colour: string) => {
              context.clearRect(0, 0, 1, 1);
              context.fillStyle = colour;
              context.fillRect(0, 0, 1, 1);
              return [...context.getImageData(0, 0, 1, 1).data];
            };
            const found: Record<string, boolean> = {};
            const count: Record<string, number> = {};
            document.querySelectorAll('body *').forEach((el) => {
              if (el.closest('svg, script, style, template, noscript') || !el.getClientRects().length) return;
              for (const pseudo of [null, '::before', '::after']) {
                const s = getComputedStyle(el, pseudo);
                if (pseudo ? s.content !== '""' || s.width === '0px' || s.height === '0px' : el.childElementCount || el.textContent!.trim()) continue;
                if (s.display === 'none' || s.visibility !== 'visible' || Number(s.opacity) === 0) continue;
                let behind = pseudo ? el : el.parentElement!;
                while (behind.parentElement && read(getComputedStyle(behind).backgroundColor)[3] === 0) behind = behind.parentElement;
                const ground = read('Canvas');
                const under = read(getComputedStyle(behind).backgroundColor);
                const [from, fill] = [under[3] ? under : ground, read(s.backgroundColor)];
                const filled = fill[3] > 0 && [0, 1, 2].some((c) => (Math.abs(fill[c] - from[c]) * fill[3]) / 255 > 12);
                const edged = ['Top', 'Right', 'Bottom', 'Left'].some((side) => parseFloat(s.getPropertyValue(`border-${side.toLowerCase()}-width`)) > 0 && read(s.getPropertyValue(`border-${side.toLowerCase()}-color`))[3] > 0);
                const outlined = s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0;
                const name = `${el.tagName.toLowerCase()}.${el.getAttribute('class') ?? `in ${el.parentElement!.getAttribute('class')}`}${pseudo ?? ''}`;
                found[`${(count[name] = (count[name] ?? 0) + 1)} ${name}`] = filled || edged || outlined;
              }
            });
            return found;
          });
        }, { scheme, width, forced });
        return read;
      };
      const plain = Object.entries(await boxes(false)).flatMap(([box, seen]) => (seen ? [box] : []));
      const forced = await boxes(true);
      // on the desktop Collaboration has none: its drawing is an SVG there
      if (path !== '/collaboration' || width < 1024) expect(plain.length).toBeGreaterThan(0);
      expect([...new Set(plain.filter((box) => !forced[box]).map((box) => box.replace(/^\d+ /, '')))]).toEqual([]);
    },
    30_000,
  );

  // in their pictures: how much of each has the text's colour
  it.skipIf(engine === 'webkit').each(schemes.flatMap((scheme) => ([
    ['/experience', '.xp-bullets > li', 'bullet', 1440, 0.4, 1],
    ['/projects', '.pj-bullets > li', 'bullet', 1440, 0.4, 1],
    ['/', '.home-station__caret', null, 1440, 0.4, 1],
    ['/experience', '.xh-term__caret:not(.xh-term__caret--typing)', null, 1440, 0.4, 1],
    ['/blog', '.blog-desk__caret', null, 1440, 0.4, 1],
    ['/blog', '.blog-desk__line', null, 1440, 0.1, 0.6],
    ['/collaboration', '.s1p__line', null, 390, 0.4, 1],
    ['/collaboration', '.s1p__port', null, 820, 0.4, 1],
    ['/collaboration', '.s1p__return', null, 820, 0.4, 1],
    ['/collaboration', '.s1p__signal', null, 390, 0.4, 1],
    ['/collaboration', '.s1p__day--today', null, 390, 0.7, 1],
    ['/collaboration', '.s1p__day', null, 820, 0.1, 0.6],
  ] as const).map((box) => [...box, scheme] as const)))('%s: %s (%s, %i px) can be seen: %d to %d of it, %s', async (path, selector, part, width, least, most, scheme) => {
    await onPage(engine, path, async (page) => {
      await page.evaluate(() => document.querySelectorAll('[data-rows-panel][hidden]').forEach((panel) => panel.removeAttribute('hidden')));
      const { share } = await colours(page, `${selector}:visible`, part ? (box) => ({ x: box.x, y: box.y + 10, width: 4, height: 4 }) : undefined);
      expect(share.CanvasText, JSON.stringify(share)).toBeGreaterThan(least);
      expect(share.CanvasText, JSON.stringify(share)).toBeLessThanOrEqual(most + 0.001);
    }, { scheme, width });
  }, 30_000);

  it.each([
    ['/blog', '.close__caret', 'fill'],
    ['/experience', '.xh-term__caret--typing', 'fill'],
    ['/collaboration', '.s1p__mark', 'fill'],
    ['/collaboration', '.s1p__mark--dark', 'fill'],
    ['/collaboration', '.s1p__tint--day', 'fill'],
    ['/collaboration', '.s1p__pale', 'edge'],
  ])('%s: so can %s, which only a loop draws (%s)', async (path, selector, kind) => {
    await onPage(engine, path, async (page) => {
      if (selector.startsWith('.s1p')) await page.locator('.s1p').first().evaluate((el: Element) => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
      await page.waitForSelector(selector, { state: 'attached' });
      const drawn = await page.evaluate(([s, kind]: string[]) => {
        const c = getComputedStyle(document.querySelector(s)!);
        return kind === 'fill' ? c.backgroundColor : `${c.outlineStyle} ${c.outlineWidth} ${c.outlineOffset} ${c.outlineColor}`;
      }, [selector, kind]);
      const text = await system(page, 'CanvasText');
      expect(drawn).toBe(kind === 'fill' ? text : `solid 1px -1px ${text}`);
    }, { width: 820, motion: true });
  }, 30_000);

  // ruling 186
  it.skipIf(engine === 'webkit').each(schemes.flatMap((scheme) => [390, 1024, 1440].flatMap((width) => ['/', '/contact'].map((path) => [path, width, scheme] as const))))(
    "the close's lead is not under its big word (%s, %i px, %s)",
    async (path, width, scheme) => {
      await onPage(engine, path, async (page) => {
        // its letters cover 4.5 to 7.2% of its box in the text's colour; under the word's plate, none
        const { share } = await colours(page, '.close__lead');
        expect(share.CanvasText).toBeGreaterThan(0.02);
      }, { scheme, width });
    },
    30_000,
  );

  it('the marks that are small filled boxes are still there', async () => {
    for (const [path, selector, pseudo] of [
      ['/experience', '.xp-index__rule', null],
      ['/projects', '.pj-index__rule', null],
      ['/blog/fixture-post', '.article-body ul > li', '::before'],
    ] as const)
      await onPage(engine, path, async (page) => {
        const ground = await page.evaluate(
          ([s, pseudo]: [string, string | null]) => getComputedStyle(document.querySelector(s)!, pseudo).backgroundColor,
          [selector, pseudo],
        );
        expect(ground, selector).toBe(await system(page, 'CanvasText'));
      });
  }, 60_000);

  it("so is the mark of the chosen tone in the draft's menu", async () => {
    await onPage(engine, '/contact', async (page) => {
      await page.waitForSelector('.contact-chip[aria-pressed]');
      await page.locator('.drafter textarea').fill('A note of four');
      const tone = page.locator('button.drafter__tone');
      await page.waitForFunction(() => getComputedStyle(document.querySelector('button.drafter__tone')!).visibility === 'visible');
      await tone.evaluate((el: HTMLElement) => el.click());
      await page.waitForSelector('.drafter__menu button[aria-checked="true"]');
      const ground = await page.evaluate(() => getComputedStyle(document.querySelector('.drafter__menu button[aria-checked="true"]')!, '::after').backgroundColor);
      expect(ground).toBe(await system(page, 'CanvasText'));
    });
  }, 30_000);

  it.each([
    ['/', '.site-header__book', 1],
    ['/', '.home-button:not(.home-button--ghost)', 1],
    ['/', '.close__button:not(.close__button--ghost)', 2],
    ['/collaboration', '.co-button--filled', 1],
    ['/collaboration', '.cs-button--book', null],
    ['/contact', '.contact-button--filled', null],
    ['/contact', '.drafter__action:not(.drafter__action--undo)', 1],
  ] as const)('%s: %s has an edge, keeps its size, and takes the highlight colour under the mouse', async (path, selector, edge) => {
    const sizes: string[] = [];
    for (const forced of [false, true])
      await onPage(engine, path, async (page) => {
        const read = () =>
          page.evaluate((s: string) => {
            const el = document.querySelector(s)!;
            const c = getComputedStyle(el);
            const r = el.getBoundingClientRect();
            return { size: `${r.width.toFixed(1)} x ${r.height.toFixed(1)}`, border: parseFloat(c.borderTopWidth), outline: [c.outlineStyle, c.outlineWidth], colour: c.outlineColor };
          }, selector);
        await page.locator(selector).first().evaluate((el: Element) => el.closest('.site-header') || el.scrollIntoView({ block: 'center', behavior: 'instant' }));
        // Draft shows from three words on. It is never pressed
        if (selector.startsWith('.drafter')) {
          await page.locator('.drafter textarea').fill('A note of four');
          await page.waitForFunction((s: string) => getComputedStyle(document.querySelector(s)!).visibility === 'visible', selector);
        }
        await page.mouse.move(2, 2);
        await page.waitForTimeout(300);
        const rest = await read();
        sizes.push(rest.size);
        if (!forced) return;
        if (edge) expect(rest.outline).toEqual(['solid', `${edge}px`]);
        else expect(rest.border).toBeGreaterThan(0);
        const highlight = await system(page, 'Highlight');
        expect(rest.colour).not.toBe(highlight);
        for (let tries = 0; ; tries++) {
          const box = await page.locator(selector).first().boundingBox();
          await page.mouse.move(box.x + box.width / 2 - 3, box.y + box.height / 2);
          await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
          const there = await page.waitForFunction((s: string) => document.querySelector(s)!.matches(':hover'), selector, { timeout: 2000 }).then(() => true, () => false);
          if (there) break;
          if (tries === 8) throw new Error(`the mouse never got to ${selector}`);
        }
        await page.waitForTimeout(300);
        expect(await read()).toMatchObject({ size: rest.size, outline: ['solid', '2px'], colour: highlight });
      }, { forced });
    expect(sizes[1]).toBe(sizes[0]);
  }, 60_000);

  /** Moves the mouse there, as often as it takes: WebKit can report it somewhere else. */
  async function hover(page: Any, selector: string) {
    for (let tries = 0; ; tries++) {
      const box = await page.locator(selector).first().boundingBox();
      await page.mouse.move(box.x + box.width / 2 - 3, box.y + box.height / 2);
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      if (await page.waitForFunction((s: string) => document.querySelector(s)!.matches(':hover'), selector, { timeout: 2000 }).then(() => true, () => false)) break;
      if (tries === 8) throw new Error(`the mouse never got to ${selector}`);
    }
    await page.waitForTimeout(300);
  }
  const show = (page: Any, selector: string) =>
    page.locator(selector).first().evaluate((el: Element) => el.closest('.site-header') || el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  /** Presses a side of Collaboration's computer, which stops its loop. */
  const choose = async (page: Any, side: string) => {
    await page.locator(`button[data-collab-switch-option="${side}"]`).evaluate((el: HTMLElement) => el.click());
    await page.waitForTimeout(700);
  };

  // ruling 173f. What has the page's own colour is a cut-out, so its drawing needs something else to see. Not in WebKit,
  // which only answers the media query: it forces nothing, so its dark tiles and windows stay dark
  it.skipIf(engine === 'webkit').each(schemes.flatMap((scheme) => [390, 1440].flatMap((width) =>
    ['/', '/experience', '/projects', '/collaboration', '/contact', '/blog', '/blog/fixture-post', '/privacy'].map((path) => [path, scheme, width] as const))))(
    '%s, %s, %i px: every drawing can be seen',
    async (path, scheme, width) => {
      await onPage(engine, path, async (page) => {
        const { all, lost } = await page.evaluate((canvas: string) => {
          document.querySelectorAll('[data-rows-panel][hidden]').forEach((panel) => panel.removeAttribute('hidden'));
          const context = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })!;
          const read = (colour: string) => {
            context.clearRect(0, 0, 1, 1);
            context.fillStyle = colour;
            context.fillRect(0, 0, 1, 1);
            return [...context.getImageData(0, 0, 1, 1).data];
          };
          const light = (rgb: number[]) => {
            const [r, g, b] = rgb.slice(0, 3).map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
            return 0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05;
          };
          const ground = read(canvas);
          const lost: string[] = [];
          // the toolbar's light and fill have their own test. The system drawing has grounds of its own, and what it has
          // on the page is looked for below. The grid behind the close and the logo's empty cells are faint as drawn
          const drawings = [...document.querySelectorAll('svg')].filter(
            (svg) => svg.getClientRects().length && getComputedStyle(svg).visibility === 'visible' && !svg.closest('.ai-toolbar__light, .ai-toolbar__fill, .s1-desk'),
          );
          for (const svg of drawings) {
            const name = [...(svg.closest('[class]')?.classList ?? [])].join('.') || `in ${svg.parentElement!.closest('[class]')!.getAttribute('class')}`;
            // a colour set on the SVG itself is not forced, and the one around it is
            if (getComputedStyle(svg).color !== getComputedStyle(svg.parentElement!).color) lost.push(`${name}: a colour of its own`);
            let seen = 0;
            for (const part of svg.querySelectorAll('path, rect, circle, ellipse, line, polyline, polygon, text')) {
              if (part.closest('.close__outlines') || part.getAttribute('stroke') === '#9F9FA9') continue;
              const style = getComputedStyle(part);
              // white inside a drawing is the page's colour: left white, a shape and its edge run together on a dark
              // theme. A white mark alone on a dark tile is not inside one
              const white = (name: string) => /^#(fff|ffffff|e4e4e7)$/i.test(part.getAttribute(name) ?? '');
              const inked = svg.querySelector('[fill="#09090B" i], [stroke="#09090B" i], [fill="currentColor" i]');
              if (white('fill') && style.fill !== canvas) lost.push(`${name}: a white shape is ${style.fill}`);
              if (white('stroke') && inked && style.stroke !== canvas) lost.push(`${name}: a white line is ${style.stroke}`);
              if (Number(style.opacity) === 0) continue;
              const colours = [style.fill, style.stroke].filter((colour) => colour !== 'none').map(read).filter((c) => c[3] > 0);
              const apart = Math.max(...colours.map((c) => Math.max(light(c), light(ground)) / Math.min(light(c), light(ground))));
              if (apart >= 3) seen++;
              else if (!colours.every((c) => String(c.slice(0, 3)) === String(ground.slice(0, 3)))) lost.push(`${name}: ${style.fill} and ${style.stroke}`);
            }
            if (!seen) lost.push(`${name}: nothing to see`);
          }
          return { all: drawings.length, lost: [...new Set(lost)] };
        }, await system(page, 'Canvas'));
        expect(all).toBeGreaterThan(3);
        expect(lost).toEqual([]);
      }, { scheme, width });
    },
    30_000,
  );

  it.skipIf(engine === 'webkit').each(schemes.flatMap((scheme) => ([
    ['/', '.site-header__mark', 0.2],
    ['/', '.home-station__dock-app--on svg', 0.02],
    ['/', '.home-station__tile svg', 0.02],
    ['/', '.home-station__frame svg', 0.02],
    ['/', '.home-now__drawing', 0.01],
    ['/', '.home-work__drawing', 0.01],
    ['/', '.desks svg', 0.01],
    ['/', '.home-method__drawing', 0.001],
    ['/', '.close__field', 0.02],
    ['/experience', '.xh-icon__tile svg', 0.02],
    ['/experience', '.xh-dock__item--ask svg', 0.02],
    ['/projects', '.pjh-dock__item--on svg', 0.02],
    ['/projects', '.pjh-icon__frame svg', 0.02],
    ['/projects', '.pjrow__drawing', 0.01],
    ['/collaboration', '.cs-dock__item--ask svg', 0.02],
    ['/collaboration', '.s1-t-group', 0.01],
    ['/contact', '.contact-screen__tile--terminal svg', 0.02],
    ['/blog', '.blog-desk__app--terminal svg', 0.02],
  ] as const).map((drawing) => [...drawing, scheme] as const)))("%s: %s has the text's colour in its picture (more than %d of it, %s)", async (path, selector, least, scheme) => {
    await onPage(engine, path, async (page) => {
      expect((await colours(page, `${selector}:visible`)).share.CanvasText).toBeGreaterThan(least);
    }, { scheme });
  }, 30_000);

  it.each(schemes)("the system drawing's parts have edges on the page (%s)", async (scheme) => {
    await onPage(engine, '/collaboration', async (page) => {
      const edges = await page.evaluate(() => ['.s1-group', '.s1-card', '.s1-chip', '.s1-dark'].map((s) => getComputedStyle(document.querySelector(s)!).stroke));
      const text = await system(page, 'CanvasText');
      expect(edges).toEqual([text, text, text, text]);
    }, { scheme });
  }, 30_000);

  // shown only while something is worked on, so the pages above never have them in sight
  it.each([['/', '.home-ask__mark-cell:not(.home-ask__mark-cell--top)'], ['/contact', '.stair-mark__cell:not(.stair-mark__cell--5)']])(
    "%s: so can the staircase that climbs in a button (%s)",
    async (path, selector) => {
      await onPage(engine, path, async (page) => {
        await page.waitForSelector(selector, { state: 'attached' });
        const fills = await page.evaluate((s: string) => [...new Set([...document.querySelectorAll(s)].map((el) => getComputedStyle(el).fill))], selector);
        expect(fills).toEqual([await system(page, 'CanvasText')]);
      });
    },
    30_000,
  );

  // ruling 173h
  it.each([390, 1440])("so does the black button drawn in Contact's computer, inside its own size (%i px)", async (width) => {
    await onPage(engine, '/contact', async (page) => {
      const edge = await page.locator('.contact-screen__send:visible').first().evaluate((el: Element) => {
        const { outlineStyle, outlineWidth, outlineOffset } = getComputedStyle(el);
        return [outlineStyle, outlineWidth, outlineOffset];
      });
      expect(edge).toEqual(['solid', '1px', '-1px']);
    }, { width });
  }, 30_000);

  // ruling 174b
  it.each(['.home-ask__go', '.home-station__go'])("so do Home's light green Ask buttons, inside their own size (%s)", async (selector) => {
    const sizes: string[] = [];
    for (const forced of [false, true])
      await onPage(engine, '/', async (page) => {
        const button = page.locator(`${selector}:visible`).first();
        const { size, edge } = await button.evaluate((el: Element) => {
          const { outlineStyle, outlineWidth, outlineOffset, outlineColor } = getComputedStyle(el);
          const { width, height } = el.getBoundingClientRect();
          return { size: `${width.toFixed(1)} x ${height.toFixed(1)}`, edge: [outlineStyle, outlineWidth, outlineOffset, outlineColor] };
        });
        sizes.push(size);
        if (!forced) return void expect(edge[0]).toBe('none');
        // its colour is the button's own, which WebKit does not force
        expect(edge.slice(0, 3)).toEqual(['solid', '1px', '-1px']);
        if (engine === 'webkit') return;
        const { share } = await colours(page, `${selector}:visible`, (box) => ({ x: Math.round(box.x) + 2, y: Math.round(box.y) - 1, width: Math.round(box.width) - 4, height: 3 }));
        expect(share.CanvasText + share.HighlightText, JSON.stringify(share)).toBeGreaterThan(0.25);
      }, { forced });
    expect(sizes[1]).toBe(sizes[0]);
  }, 30_000);

  // ruling 173g
  it.each(schemes.flatMap((scheme) => [390, 820, 1440].map((width) => [width, scheme] as const)))(
    "Projects' computer shows its picture (%i px, %s)",
    async (width, scheme) => {
      await onPage(engine, '/projects', async (page) => {
        await page.waitForLoadState('networkidle');
        const el = page.locator('.pjh-window__page');
        expect(await el.evaluate((e: Element) => getComputedStyle(e).backgroundImage)).toMatch(/hero-(phone|desktop)@\dx/);
        // the picture's own white, and its words, whatever the scheme
        const { share } = await colours(page, '.pjh-window__page', (box) => ({ x: box.x + 8, y: box.y + 8, width: 160, height: 60 }));
        expect(share[scheme === 'dark' ? 'CanvasText' : 'Canvas']).toBeGreaterThan(0.5);
        expect(share.Canvas).toBeLessThan(0.995);
      }, { scheme, width });
    },
    30_000,
  );

  // ruling 172c
  it.each([
    ['/', '.home-button--ghost', ''],
    ['/', '.home-outline-link', ''],
    ['/', '.home-ask__chip', ''],
    ['/', '.close__button--ghost', ''],
    ['/collaboration', '.co-button:not(.co-button--filled)', ''],
    ['/collaboration', '.cs-button--book', 'team'],
    ['/contact', '.contact-button:not(.contact-button--filled)', ''],
    ['/blog', '.blog-button', ''],
  ])('%s: %s, outlined, shows one frame under the mouse: its border %s', async (path, selector, side) => {
    await onPage(engine, path, async (page) => {
      if (side) await choose(page, side);
      await show(page, selector);
      await hover(page, selector);
      const [border, outline] = await page.evaluate((s: string) => {
        const c = getComputedStyle(document.querySelector(s)!);
        return [[c.borderTopColor, c.borderLeftColor], c.outlineStyle];
      }, selector);
      const highlight = await system(page, 'Highlight');
      expect([border, outline]).toEqual([[highlight, highlight], 'none']);
    });
  }, 30_000);

  it.each([
    ['/collaboration', '.cs-button--book', 'projects'],
    ['/collaboration', '.cs-button--resume', 'team'],
    ['/contact', '.contact-button--filled', ''],
  ])('%s: %s, black with a border, has one colour under the mouse %s', async (path, selector, side) => {
    await onPage(engine, path, async (page) => {
      if (side) await choose(page, side);
      await show(page, selector);
      await hover(page, selector);
      const { border, outline, offset } = await page.evaluate((s: string) => {
        const c = getComputedStyle(document.querySelector(s)!);
        return { border: [c.borderTopColor, c.borderTopWidth], outline: [c.outlineColor, c.outlineWidth, c.outlineStyle], offset: c.outlineOffset };
      }, selector);
      const highlight = await system(page, 'Highlight');
      expect({ border, outline, offset }).toEqual({ border: [highlight, '1px'], outline: [highlight, '2px', 'solid'], offset: '-1px' });
    });
  }, 30_000);

  it.each(schemes.flatMap((scheme) => ([
    ['/', '.site-header__marks a', 1440, scheme],
    ['/', '.phone-menu__button', 820, scheme],
    ['/projects', '.pjrow__link', 1440, scheme],
    ['/contact', '.ledger__copy', 1440, scheme],
    ['/collaboration', '.cs-cells__cell', 1440, scheme],
  ] as const)))("%s: %s keeps its focus ring in view while the mouse fills it (%i px, %s)", async (path, selector, width, scheme) => {
    await onPage(engine, path, async (page) => {
      await show(page, selector);
      await page.waitForFunction((s: string) => !(document.querySelector(s) as HTMLButtonElement).disabled, selector);
      await page.locator(selector).first().evaluate((el: HTMLElement) => el.focus({ focusVisible: true } as FocusOptions));
      await hover(page, selector);
      const ring = await page.evaluate((s: string) => {
        const el = document.querySelector(s)!;
        const c = getComputedStyle(el);
        // it lies on the page: outside the fill, or in the 4 px round the menu button's
        const apart = parseFloat(c.outlineOffset) + (c.backgroundClip === 'content-box' ? parseFloat(c.paddingTop) : 0);
        return [el.matches(':hover:focus-visible'), c.outlineStyle, c.outlineWidth, apart >= 2, c.outlineColor];
      }, selector);
      expect(ring).toEqual([true, 'solid', '2px', true, await system(page, 'CanvasText')]);
    }, { width, scheme });
  }, 30_000);

  it("a black button with a key's focus has its focus ring, and not the edge", async () => {
    await onPage(engine, '/', async (page) => {
      const ring = await page.evaluate(() => {
        const el = document.querySelector<HTMLElement>('.home-button')!;
        el.focus({ focusVisible: true } as FocusOptions);
        const { outlineStyle, outlineWidth, outlineOffset } = getComputedStyle(el);
        return [el.matches(':focus-visible'), outlineStyle, outlineWidth, parseFloat(outlineOffset) > 0];
      });
      expect(ring).toEqual([true, 'solid', '2px', true]);
    });
  }, 30_000);
});

// ruling 171d
describe.each(ENGINES)("Collaboration's computer in %s", (engine) => {
  it.each([320, 360, 390, 599, 600, 700, 768, 1023, 1024, 1100, 1280, 1440])(
    'at %i px its controls take 44 px of height to the finger, on both sides',
    async (width) => {
      await onPage(engine, '/collaboration', async (page) => {
        for (const side of ['projects', 'team']) {
          const tall: [string, number, number][] = await page.evaluate(async (side: string) => {
            document.querySelector<HTMLElement>(`button[data-collab-switch-option="${side}"]`)!.click();
            document.querySelector('.cs-win')!.scrollIntoView({ block: 'center', behavior: 'instant' });
            await new Promise((ok) => setTimeout(ok, 400));
            return [...document.querySelectorAll('button.cs-seg__opt, .cs-button, .cs-cells__cell')].flatMap((el) => {
              const box = el.getBoundingClientRect();
              if (!box.width) return [];
              // what takes the finger, less what is clipped off it by what it is in
              const s = getComputedStyle(el, '::before');
              const win = document.querySelector<HTMLElement>('.cs-win')!;
              const scale = win.getBoundingClientRect().width / win.offsetWidth;
              let top = box.top + ((el as HTMLElement).clientTop + parseFloat(s.top)) * scale;
              let bottom = top + parseFloat(s.height) * scale;
              for (let up = el.parentElement; up; up = up.parentElement)
                if (getComputedStyle(up).overflowY !== 'visible') {
                  const clip = up.getBoundingClientRect();
                  const by = up.offsetHeight ? clip.height / up.offsetHeight : 1;
                  if (up === document.body || up === document.documentElement) continue;
                  top = Math.max(top, clip.top + up.clientTop * by);
                  bottom = Math.min(bottom, clip.top + (up.clientTop + up.clientHeight) * by);
                }
              let height = 0;
              for (let y = box.top - 40; y < box.bottom + 40; y += 0.25) {
                const hit = document.elementFromPoint(box.left + box.width / 2, y);
                if (hit && el.contains(hit)) height += 0.25;
              }
              return [[el.className, height, bottom - top] as [string, number, number]];
            });
          }, side);
          expect(tall.length).toBeGreaterThanOrEqual(6);
          for (const [name, height, drawn] of tall) {
            // nothing cuts any of it off (ruling 172b); a length is rounded to a 64th of a pixel
            expect(drawn, `${name}, ${side}`).toBeGreaterThanOrEqual(43.95);
            // and nothing lies over it. A browser takes a point for the whole pixel it is in, so an end can be up to a
            // pixel off
            expect(height, `${name}, ${side}`).toBeGreaterThanOrEqual(43);
          }
        }
      }, { width, forced: false });
    },
    30_000,
  );
});
