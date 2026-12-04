// Drawings that scale as one (the hero computers, the close) get their factor from tan(atan2(width, drawn width)).
// Safari 26.5 reads the angle's degrees as radians when atan2 is given a length it can only work out later (cqw, vw):
// 1 comes out as tan(45 rad) = 1.62, and a phone's 0.95 as a negative number, so drawings were too large or mirrored.
// A length registered with @property is already in pixels when atan2 reads it, and comes out right.
// Playwright's WebKit is newer than that Safari and does not have the bug, so the built styles are checked instead,
// and the factors themselves in Chromium and WebKit. Run the build first.
// @vitest-environment node
import { execSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const STATIC = `${ROOT}/.vercel/output/static/`;

const files = (dir: string, ext: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path, ext) : extname(path) === ext ? [path] : [];
  });

/** Every style the build ships: the stylesheets and the pages' own style elements. */
const builtStyles = () =>
  [
    ...files(STATIC, '.css').map((path) => readFileSync(path, 'utf8')),
    ...files(STATIC, '.html').flatMap((path) =>
      [...readFileSync(path, 'utf8').matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]),
    ),
  ].join('\n');

describe('the scale factors in the built styles', () => {
  let css = '';
  beforeAll(() => {
    if (!existsSync(STATIC)) throw new Error(`no build at ${STATIC}: run the build first`);
    css = builtStyles();
  });

  it('each takes a registered length over a fixed width, never a container or viewport length', () => {
    const factors = [...css.matchAll(/\batan2\(/g)].map((m) => css.slice(m.index, m.index + 48));
    expect(new Set(factors.map((f) => /,\s*(\d+px)\)/.exec(f)?.[1]))).toEqual(
      new Set(['356px', '358px', '702px', '704px', '1040px', '1440px']),
    );
    for (const factor of factors) expect(factor).toMatch(/^atan2\(var\(--fit-width\),\s*\d+px\)/);
  });

  it('the length is registered, so it is in pixels before atan2 reads it', () => {
    const rule = /@property --fit-width\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(rule).toMatch(/syntax:\s*["']<length>["']/);
    expect(rule).toMatch(/inherits:\s*false/);
    expect(rule).toMatch(/initial-value:\s*0(px)?/);
  });
});

const load = () => {
  try {
    return createRequire(`${ROOT}/`)('playwright');
  } catch {
    return createRequire(`${execSync('npm root -g', { encoding: 'utf8' }).trim()}/`)('playwright');
  }
};

const TYPES: Record<string, string> = {
  '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml',
  '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2',
};

/** Serves the built pages at their clean addresses. */
const serve = async (): Promise<{ server: Server; origin: string }> => {
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
    const file = [path, `${path}/index.html`].map((p) => join(STATIC, p)).find((p) => existsSync(p) && statSync(p).isFile());
    if (!file) return void res.writeHead(404).end();
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return { server, origin: `http://127.0.0.1:${(server.address() as { port: number }).port}` };
};

describe.each(['chromium', 'webkit'] as const)('the scaled drawings in %s', (engine) => {
  let server: Server;
  let browser: any;
  let origin = '';

  beforeAll(async () => {
    ({ server, origin } = await serve());
    browser = await load()[engine].launch();
  }, 60_000);

  afterAll(async () => {
    await browser?.close();
    server?.close();
  });

  // each drawing and the width it is drawn at: scaled, it is never wider than its frame, and full size when it fits
  const DRAWINGS: [string, string, number[]][] = [
    ['/', '.home-station__stage', [1600, 1280, 1024]],
    ['/', '.home-station__desk', [430, 390, 375, 320]],
    ['/experience', '.computer__stage', [1600, 1280, 1024]],
    ['/experience', '.xh__desk', [430, 390, 375, 320]],
    ['/projects', '.pjh__desk', [430, 390, 375, 320]],
    ['/collaboration', '.cs__desk', [430, 390, 375, 320]],
    ['/contact', '.contact-screen__phone .contact-screen__stage', [430, 390, 375, 320]],
    ['/contact', '.close__stage', [1600, 1280, 1024, 430, 390, 375, 320]],
  ];

  it.each(DRAWINGS)('%s %s fits its frame, also after the window changes size', async (path, selector, widths) => {
    const context = await browser.newContext({ viewport: { width: widths[0], height: 900 }, reducedMotion: 'reduce' });
    const page = await context.newPage();
    await page.goto(`${origin}${path}`);
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      const read = () =>
        page.evaluate((s: string) => {
          const el = document.querySelector<HTMLElement>(s)!;
          const scale = Number(getComputedStyle(el).scale.replace('none', '1'));
          return { scale, drawn: el.offsetWidth, room: Number.parseFloat(getComputedStyle(el).getPropertyValue('--fit-width')) };
        }, selector);
      await expect.poll(async () => { const r = await read(); return Math.abs(r.scale - r.room / r.drawn) < 0.001; }).toBe(true);
      const { scale } = await read();
      expect(scale, `${selector} at ${width}`).toBeGreaterThan(0.6);
      expect(scale, `${selector} at ${width}`).toBeLessThanOrEqual(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    }
    await context.close();
  }, 60_000);
});

// Firefox counted the Home computer's unscaled width while it rose on arrival: 1040 px in a 1024 px window, so the page
// could be scrolled sideways for a moment. It no longer rises (ruling 139f); nothing else may bring that back. Firefox comes with Playwright only where it was installed.
const firefox = existsSync(load().firefox.executablePath());

describe('Home as it arrives in Firefox', () => {
  it.skipIf(!firefox)('never scrolls sideways at 1024 px', async () => {
    const { server, origin } = await serve();
    const browser = await load().firefox.launch();
    try {
      const context = await browser.newContext({ viewport: { width: 1024, height: 900 } });
      const page = await context.newPage();
      // watched from the page's first frame, not from the end of its load (Astra, round 23: a module that loaded late
      // could end the rise before a watcher started after goto, and the test failed a page that was right)
      await page.addInitScript(() => {
        const seen = { over: 0, rose: false, done: false };
        (window as unknown as { arrival: typeof seen }).arrival = seen;
        const start = performance.now();
        const frame = () => {
          const root = document.documentElement;
          if (root) seen.over = Math.max(seen.over, root.scrollWidth - root.clientWidth);
          seen.rose ||= document.getAnimations().some((a) => (a as CSSAnimation).animationName === 'home-rise');
          if (performance.now() - start < 4000) requestAnimationFrame(frame);
          else seen.done = true;
        };
        requestAnimationFrame(frame);
      });
      await page.goto(`${origin}/`);
      type Arrival = { over: number; rose: boolean; done: boolean };
      const arrival = () => page.evaluate(() => (window as unknown as { arrival: Arrival }).arrival);
      await expect.poll(async () => (await arrival()).done, { timeout: 10_000 }).toBe(true);
      const { over, rose } = await arrival();
      const seen = { over, rose };
      // the rows above it did rise, so the arrival was seen
      expect(seen).toEqual({ over: 0, rose: true });
    } finally {
      await browser.close();
      server.close();
    }
  }, 60_000);
});

// Firefox rounds each line of a shrunken drawing to whole screen pixels, so on a standard screen some 1 px borders were
// not painted at all. Only the painted pixels show it, so this reads them.
describe('thin lines in Firefox on a standard screen', () => {
  let server: Server;
  let browser: any;
  let origin = '';

  beforeAll(async () => {
    if (!firefox) return;
    ({ server, origin } = await serve());
    browser = await load().firefox.launch();
  }, 60_000);

  afterAll(async () => {
    await browser?.close();
    server?.close();
  });

  const icons = '.computer__stage *';
  const buttons = '.close__button';
  it.skipIf(!firefox).each([
    ['/projects', icons, 1024],
    ['/projects', icons, 1152],
    ['/projects', icons, 1280],
    ['/projects', icons, 1366],
    ['/projects', icons, 340],
    ['/projects', icons, 320],
    ['/contact', icons, 360],
    ['/collaboration', icons, 340],
    ['/', buttons, 320],
  ])('%s %s keeps all four sides at %i px', async (path, selector, width) => {
    const page = await browser.newPage({ viewport: { width, height: 1400 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
    await page.goto(`${origin}${path}`);
    await page.evaluate(() => document.fonts.ready);
    const boxes: number[][] = await page.evaluate((selector: string) => {
      // without the wallpaper, whose hills are as dark as a line, every side lies between two light areas
      document.querySelector<HTMLElement>('.computer__screen')?.style.setProperty('background', '#e0e0e0');
      if (selector === '.close__button') document.querySelector('.close__band')!.scrollIntoView({ block: 'center', behavior: 'instant' });
      return [...document.querySelectorAll(selector)]
        .filter((el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
        .map((el) => ({ r: el.getBoundingClientRect(), s: getComputedStyle(el) }))
        .filter(
          ({ r, s }) =>
            r.width > 20 && (selector === '.close__button' || r.width < 60) &&
            ['Top', 'Right', 'Bottom', 'Left'].every((side) => s.getPropertyValue(`border-${side.toLowerCase()}-width`) === '1px') &&
            // dark lines only: a light grey one shrunk across two rows of pixels is too faint to tell from none
            Number.parseInt(s.borderTopColor.slice(4), 10) < 100,
        )
        .map(({ r }) => [r.left, r.top, r.right, r.bottom]);
    }, selector);
    expect(boxes.length).toBeGreaterThan(selector === buttons ? 0 : 4);
    // a blank page reads the picture: the site's own pages allow no inline image
    const reader = await browser.newPage();
    const missing = await reader.evaluate(
      async ({ png, boxes }: { png: string; boxes: number[][] }) => {
        const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0));
        const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
        const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
        const ctx = canvas.getContext('2d')!;
        ctx.drawImage(image, 0, 0);
        const { data } = ctx.getImageData(0, 0, image.width, image.height);
        // a painted line is darker than what lies on both sides of it; shrunk to 0.7 px it is grey in every browser
        const painted = (points: number[][]) => {
          const [outside, ...line] = points.map(([x, y]) => data[(y * image.width + x) * 4 + 1]);
          const inside = line.pop()!;
          return Math.min(...line) < Math.min(outside, inside) - 20;
        };
        const near = [-3, -2, -1, 0, 1, 2, 3];
        return boxes.flatMap(([left, top, right, bottom], i) => {
          // a fifth of the way along each side, clear of what is drawn in the middle
          const x = Math.round(left + (right - left) / 5);
          const y = Math.round(top + (bottom - top) / 5);
          const sides = {
            top: near.map((d) => [x, Math.round(top) + d]),
            right: near.map((d) => [Math.round(right) - 1 + d, y]),
            bottom: near.map((d) => [x, Math.round(bottom) - 1 + d]),
            left: near.map((d) => [Math.round(left) + d, y]),
          };
          return Object.entries(sides).filter(([, points]) => !painted(points)).map(([side]) => `box ${i + 1} ${side}`);
        });
      },
      { png: (await page.screenshot()).toString('base64'), boxes },
    );
    await reader.close();
    expect(missing).toEqual([]);
    await page.close();
  }, 60_000);

  // a turn would drop part of a line of text by a row of pixels, so only a slant will do
  it.skipIf(!firefox).each([
    ['/experience', '.computer__stage', 1280, 1600],
    ['/', '.home-station__stage', 1024, 1280],
    ['/contact', '.close__stage', 1280, 1600],
    ['/', '.home-station__desk', 320, 430],
    ['/experience', '.xh__desk', 320, 430],
    ['/projects', '.pjh__desk', 320, 430],
    ['/collaboration', '.cs__desk', 320, 430],
    ['/contact', '.contact-screen__phone .contact-screen__stage', 320, 430],
    ['/blog', '.close__stage', 320, 430],
    ['/collaboration', '.cs__desk', 320, 1600],
  ])('%s %s is slanted out of sight while it is shrunk, never turned, and straight at full size', async (path, selector, shrunk, full) => {
    const page = await browser.newPage({ reducedMotion: 'reduce' });
    const shape = async (width: number) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${origin}${path}`);
      return page.evaluate((s: string) => {
        const style = getComputedStyle(document.querySelector(s)!);
        const { b, c } = new DOMMatrix(style.transform);
        return { turn: style.rotate, down: b, slant: Number(c.toFixed(6)) };
      }, selector);
    };
    expect(await shape(shrunk)).toEqual({ turn: 'none', down: 0, slant: 0.000175 });
    expect(await shape(full)).toEqual({ turn: 'none', down: 0, slant: 0 });
    await page.close();
  }, 60_000);
});

// Headless browsers hide their scrollbars, so a page that is too wide only beside one goes unseen: here Chromium shows
// its own, as any browser does on a computer with a mouse. On a Mac with only a trackpad they take no room unless
// OverlayScrollbar is off. This flag replaces Playwright's own list, which these layout checks do not need.
describe('beside a scrollbar that is always shown', () => {
  let server: Server;
  let browser: any;
  let origin = '';

  beforeAll(async () => {
    ({ server, origin } = await serve());
    browser = await load().chromium.launch({
      ignoreDefaultArgs: ['--hide-scrollbars'],
      args: ['--disable-features=OverlayScrollbar'],
    });
  }, 60_000);

  afterAll(async () => {
    await browser?.close();
    server?.close();
  });

  it.each([
    ['/', '.home-station__desk'],
    ['/experience', '.xh__desk'],
    ['/projects', '.pjh__desk'],
    ['/collaboration', '.cs__desk'],
    ['/contact', '.contact-screen__phone .contact-screen__stage'],
  ])('%s %s fits inside the screen that clips it on a narrow window', async (path, selector) => {
    const page = await browser.newPage();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const width of [390, 360, 340, 320]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(`${origin}${path}`);
      const { bar, cut } = await page.evaluate((s: string) => {
        const desk = document.querySelector(s)!;
        let screen = desk.parentElement!;
        while (getComputedStyle(screen).overflowX === 'visible') screen = screen.parentElement!;
        const [inner, outer] = [desk.getBoundingClientRect(), screen.getBoundingClientRect()];
        const line = Number.parseFloat(getComputedStyle(screen).borderLeftWidth);
        return {
          bar: innerWidth - document.documentElement.clientWidth,
          cut: Math.max(outer.left + line - inner.left, inner.right - (outer.right - line)),
        };
      }, selector);
      expect(bar, 'the scrollbar takes room').toBeGreaterThan(0);
      expect(cut, `${selector} at ${width}`).toBeLessThan(0.6);
    }
    await page.close();
  }, 60_000);

  it.each(['/', '/experience', '/projects', '/collaboration', '/contact', '/blog'])(
    '%s never scrolls sideways, and the computer starts on the centre line',
    async (path) => {
      // with JavaScript and without: the layout alone keeps the margin (round 20)
      for (const javaScriptEnabled of [true, false]) {
        const page = await browser.newPage({ javaScriptEnabled });
        await page.emulateMedia({ reducedMotion: 'reduce' });
        for (const width of [1024, 1040, 1056, 1280, 1440, 1600]) {
          await page.setViewportSize({ width, height: 900 });
          await page.goto(`${origin}${path}`);
          const at = await page.evaluate(() => {
            const root = document.documentElement;
            const box = document.querySelector('.computer')?.getBoundingClientRect();
            return {
              bar: innerWidth - root.clientWidth,
              over: root.scrollWidth - root.clientWidth,
              off: box ? Math.abs(box.left - root.clientWidth / 2) : 0,
              right: box ? root.clientWidth - box.right : 1,
              page: box ? root.clientWidth : 0,
              // how far the computer's height is from its width's 704 x 488 (round 21: it kept 488 px below 1440)
              ratio: box ? Math.abs(box.height - (box.width * 488) / 704) : 0,
            };
          });
          expect(at.bar, 'the scrollbar takes room').toBeGreaterThan(0);
          expect(at.over, `${path} at ${width}`).toBe(0);
          expect(at.off, `${path} at ${width}`).toBeLessThan(1);
          expect(at.right, `${path} at ${width}`).toBeGreaterThan(0);
          expect(at.ratio, `${path} at ${width}: the computer's height follows its width`).toBeLessThan(1);
          // round 19: 16 px short of the page's right edge beside the scrollbar too (ruling 64), until the computer
          // reaches its 704 px
          if (at.page && at.page <= 1440) expect(at.right, `${path} at ${width}, scripts ${javaScriptEnabled}`).toBeCloseTo(16, 0);
          else if (at.page) expect(at.right, `${path} at ${width}`).toBeGreaterThanOrEqual(16);
        }
        await page.close();
      }
    },
    60_000,
  );
});

describe("the answer in Home's computer", () => {
  // Firefox and WebKit may break an address after a slash or a hyphen, Chrome does not: at the phone size that made the
  // answer's window 20 px shorter in Firefox
  const here = (['chromium', 'webkit', 'firefox'] as const).filter((engine) => existsSync(load()[engine].executablePath()));

  it.each(here)('%s keeps the address in it on one line, inside its window', async (engine) => {
    const { server, origin } = await serve();
    const browser = await load()[engine].launch();
    try {
      for (const width of [1440, 1024, 768, 390, 320]) {
        const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
        await page.goto(origin);
        const links = await page.evaluate(() =>
          [...document.querySelectorAll<HTMLElement>('.home-station__lnk')]
            .filter((link) => link.getBoundingClientRect().width > 0)
            .map((link) => ({ lines: link.getClientRects().length, room: link.parentElement!.offsetWidth - link.offsetWidth })),
        );
        expect(links, `${width} px`).toHaveLength(1);
        expect(links[0].lines, `${width} px`).toBe(1);
        expect(links[0].room, `${width} px`).toBeGreaterThan(0);
        await page.close();
      }
    } finally {
      await browser.close();
      server.close();
    }
  }, 60_000);
});

describe('Home as it arrives', () => {
  const here = (['chromium', 'webkit', 'firefox'] as const).filter((engine) => existsSync(load()[engine].executablePath()));

  it.each(here)('in %s the computer stays in its place (ruling 139f)', async (engine) => {
    const { server, origin } = await serve();
    const browser = await load()[engine].launch();
    try {
      for (const width of [1440, 390]) {
        const context = await browser.newContext({ viewport: { width, height: 900 } });
        const page = await context.newPage();
        // from the first frame it is in the page
        await page.addInitScript(() => {
          const seen: { tops: number[]; rose: boolean } = { tops: [], rose: false };
          (window as unknown as { seen: typeof seen }).seen = seen;
          const frame = () => {
            const box = document.querySelector('.home-station')?.getBoundingClientRect();
            if (box?.height) seen.tops.push(Math.round((box.top + scrollY) * 10) / 10);
            seen.rose ||= document.getAnimations().some((a) => (a as CSSAnimation).animationName === 'home-rise');
            requestAnimationFrame(frame);
          };
          requestAnimationFrame(frame);
        });
        await page.goto(origin);
        await page.waitForTimeout(2500);
        const seen: { tops: number[]; rose: boolean } = await page.evaluate(() => (window as unknown as { seen: { tops: number[]; rose: boolean } }).seen);
        expect(seen.rose, 'the rows above it rose').toBe(true);
        expect(seen.tops.length).toBeGreaterThan(20);
        expect(new Set(seen.tops).size, `${width} px: ${[...new Set(seen.tops)].slice(0, 5)}`).toBe(1);
        await context.close();
      }
    } finally {
      await browser.close();
      server.close();
    }
  }, 60_000);
});

describe('paragraphs', () => {
  const here = (['chromium', 'webkit'] as const).filter((engine) => existsSync(load()[engine].executablePath()));
  const all = (['chromium', 'webkit', 'firefox'] as const).filter((engine) => existsSync(load()[engine].executablePath()));

  it.each(here)('in %s the long ones wrap as they are meant to', async (engine) => {
    const { server, origin } = await serve();
    const browser = await load()[engine].launch();
    try {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
      await page.goto(`${origin}/experience`);
      // Safari would lay the whole paragraph out again with pretty, so it has plain wrapping
      expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--wrap-pretty').trim())).toBe(
        engine === 'webkit' ? 'wrap' : 'pretty',
      );
    } finally {
      await browser.close();
      server.close();
    }
  }, 30_000);

  it("Contact's steps are as tall in every engine", async () => {
    const { server, origin } = await serve();
    const heights: Record<string, number[][]> = {};
    try {
      for (const engine of (['chromium', 'webkit', 'firefox'] as const).filter((e) => existsSync(load()[e].executablePath()))) {
        const browser = await load()[engine].launch();
        heights[engine] = [];
        for (const width of [1440, 1280, 1024, 768, 390, 320]) {
          const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
          await page.goto(`${origin}/contact`);
          await page.evaluate(() => document.fonts.ready.then(() => undefined));
          heights[engine].push(
            await page.evaluate(() =>
              [...document.querySelectorAll('#what-to-expect .expect__step')].map((step) => Math.round(step.getBoundingClientRect().height * 10) / 10),
            ),
          );
          await page.close();
        }
        await browser.close();
      }
      expect(heights.chromium.every((steps) => steps.length === 3)).toBe(true);
      for (const engine of Object.keys(heights)) expect(heights[engine], engine).toEqual(heights.chromium);
    } finally {
      server.close();
    }
  }, 60_000);

  it("Experience's addresses take as many lines in every engine as in Chrome, and never make the page wider", async () => {
    const { server, origin } = await serve();
    const lines: Record<string, Record<string, number>> = {};
    // the phones, then every 16 px: the links break at only some widths
    const widths = [320, 360, 390, 430, 545, ...Array.from({ length: 57 }, (_, i) => 544 + 16 * i)];
    try {
      for (const engine of (['chromium', 'webkit', 'firefox'] as const).filter((e) => existsSync(load()[e].executablePath()))) {
        const browser = await load()[engine].launch();
        const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
        await page.goto(`${origin}/experience`);
        await page.evaluate(() => document.fonts.ready.then(() => undefined));
        lines[engine] = {};
        for (const width of widths) {
          await page.setViewportSize({ width, height: 900 });
          const found: [string, number][] = await page.evaluate(() =>
            [...document.querySelectorAll('.xp-bullets .xp-link')]
              .filter((link) => link.getClientRects().length > 0)
              .map((link) => [link.textContent!, new Set([...link.getClientRects()].map((r) => Math.round(r.bottom))).size]),
          );
          expect(found.map(([text]) => text), `${engine} at ${width}`).toEqual(
            expect.arrayContaining(['dbenger.com/#projects', 'agent-blueprint.dbenger.com', 'agent-triforge.dbenger.com']),
          );
          for (const [text, count] of found) lines[engine][`${text} at ${width}`] = count;
        }
        // a visitor's own text spacing
        await page.evaluate(() => {
          const sheet = new CSSStyleSheet();
          sheet.replaceSync('* { letter-spacing: 0.12em !important; word-spacing: 0.16em !important; line-height: 1.5 !important; }');
          document.adoptedStyleSheets = [sheet];
        });
        for (const width of [320, 390, 544, 768, 1024, 1440]) {
          await page.setViewportSize({ width, height: 900 });
          const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
          expect(over, `${engine} at ${width}, wider text`).toBeLessThanOrEqual(0);
        }
        await browser.close();
      }
      const apart = (engine: string) => Object.keys(lines.chromium).filter((k) => lines[engine][k] !== lines.chromium[k]);
      for (const engine of Object.keys(lines)) expect(apart(engine), engine).toEqual([]);
    } finally {
      server.close();
    }
  }, 120_000);

  it('no line in an Experience or Projects row ends after the slash inside a word, at any width', async () => {
    const { server, origin } = await serve();
    try {
      for (const engine of all) {
        const browser = await load()[engine].launch();
        for (const path of ['/experience', '/projects']) {
          const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
          await page.goto(`${origin}${path}`);
          await page.evaluate(async () => {
            for (const panel of document.querySelectorAll('[data-rows-panel]')) panel.removeAttribute('hidden');
            await document.fonts.ready;
          });
          let slashes = 0;
          for (let width = 1440; width >= 320; width -= 8) {
            await page.setViewportSize({ width, height: 900 });
            const found: { seen: number; split: string[] } = await page.evaluate(() => {
              const split: string[] = [];
              let seen = 0;
              for (const block of document.querySelectorAll('[data-rows-panel] :is(p, li)')) {
                if (!block.getClientRects().length) continue;
                const chars: [Text, number][] = [];
                const texts = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
                while (texts.nextNode()) for (let i = 0; i < (texts.currentNode as Text).data.length; i++) chars.push([texts.currentNode as Text, i]);
                const top = ([node, i]: [Text, number]) => {
                  const range = document.createRange();
                  range.setStart(node, i);
                  range.setEnd(node, i + 1);
                  return range.getBoundingClientRect().top;
                };
                const text = chars.map(([node, i]) => node.data[i]).join('');
                for (const { index } of text.matchAll(/(?<=[^\s/])\/(?=[^\s/])/g)) {
                  seen += 1;
                  if (Math.abs(top(chars[index]) - top(chars[index + 1])) > 6) split.push(text.slice(Math.max(0, index - 12), index + 12));
                }
              }
              return { seen, split };
            });
            slashes = Math.max(slashes, found.seen);
            expect(found.split, `${engine} ${path} at ${width}`).toEqual([]);
          }
          expect(slashes, path).toBeGreaterThan(path === '/experience' ? 20 : 1);
          // at 320 px, with a visitor's own text spacing, the words that stay whole still fit their text
          const out: string[] = await page.evaluate(() => {
            const sheet = new CSSStyleSheet();
            sheet.replaceSync('* { letter-spacing: 0.12em !important; word-spacing: 0.16em !important; line-height: 1.5 !important; }');
            document.adoptedStyleSheets = [sheet];
            return [...document.querySelectorAll('main .keep')]
              .filter((word) => word.getBoundingClientRect().right > word.closest('p, li, h2')!.getBoundingClientRect().right + 1)
              .map((word) => word.textContent!);
          });
          expect(out, `${engine} ${path}, wider text`).toEqual([]);
          await page.close();
        }
        await browser.close();
      }
    } finally {
      server.close();
    }
  }, 240_000);

  it("balanced text, and Home's text at every size, ends its lines at the same words in every engine, and still fits with wider spacing", async () => {
    const { server, origin } = await serve();
    const lines: Record<string, Record<string, string[]>> = {};
    const HERO = 'Product, analytics and AI. I ';
    try {
      for (const engine of all) {
        const browser = await load()[engine].launch();
        lines[engine] = {};
        for (const path of ['/', '/experience', '/projects', '/collaboration']) {
          const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
          await page.goto(`${origin}${path}`);
          await page.evaluate(() => document.fonts.ready.then(() => undefined));
          // not the pixel at which a text goes from one number of lines to another: the engines differ by one there
          for (const width of [1440, 1100, 1024, 1023, 768, 600, 480, 430, 412, 390, 375, 360, 354, 353, 340, 326, 320]) {
            await page.setViewportSize({ width, height: 900 });
            const found: [string, string[]][] = await page.evaluate(() =>
              [...document.querySelectorAll<HTMLElement>('main *')]
                .filter((el) => el.matches('.home-hero__sentence, .home-now__text') || getComputedStyle(el).getPropertyValue('text-wrap-style') === 'balance')
                .filter((el) => el.getClientRects().length > 0)
                .filter((el) => [...el.childNodes].some((node) => node.nodeType === 3 && node.textContent!.trim()))
                .map((el) => {
                  const ends: string[] = [];
                  let last: number | null = null;
                  const texts = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
                  while (texts.nextNode())
                    for (const word of (texts.currentNode as Text).data.matchAll(/\S+/g)) {
                      const range = document.createRange();
                      range.setStart(texts.currentNode, word.index);
                      range.setEnd(texts.currentNode, word.index + word[0].length);
                      const { top } = range.getBoundingClientRect();
                      if (last === null || Math.abs(top - last) > 6) ends.push(word[0]);
                      else ends[ends.length - 1] = `${ends[ends.length - 1]} ${word[0]}`;
                      last = top;
                    }
                  return [el.textContent!.trim(), ends];
                }),
            );
            for (const [text, ends] of found) lines[engine][`${path} at ${width}: ${text}`] = ends;
          }
          await page.evaluate(() => {
            const sheet = new CSSStyleSheet();
            sheet.replaceSync('* { letter-spacing: 0.12em !important; word-spacing: 0.16em !important; line-height: 1.5 !important; }');
            document.adoptedStyleSheets = [sheet];
          });
          const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
          expect(over, `${engine} ${path} at 320, wider text`).toBeLessThanOrEqual(0);
          await page.close();
        }
        await browser.close();
      }
      const hero = (width: number) => Object.entries(lines.chromium).find(([key]) => key.startsWith(`/ at ${width}: ${HERO}`))?.[1];
      for (const width of [1440, 1024])
        expect(hero(width)).toEqual(['Product, analytics and AI. I build agents, data products and', 'automation, from the growth team to the back office.']);
      for (const width of [390, 354])
        expect(hero(width)).toEqual(['Product, analytics and AI. I build agents,', 'data products and automation, from', 'the growth team to the back office.']);
      for (const width of [353, 320])
        expect(hero(width)).toEqual(['Product, analytics and AI. I', 'build agents, data products', 'and automation, from the', 'growth team to the back office.']);
      for (const engine of Object.keys(lines))
        for (const [key, ends] of Object.entries(lines[engine])) expect(ends, `${engine} ${key}`).toEqual(lines.chromium[key]);
    } finally {
      server.close();
    }
  }, 240_000);

  // Sol and Astra, round 27: Geist is an optional font, so a first visit may keep its stand-in for the whole page
  it("with Geist's stand-in, Home's sentence ends its phone lines at the drawn words in every engine", async () => {
    const { server, origin } = await serve();
    try {
      for (const engine of all) {
        const browser = await load()[engine].launch();
        const page = await browser.newPage({ viewport: { width: 480, height: 900 }, reducedMotion: 'reduce' });
        await page.route('**/*.woff2', (route: { abort: () => Promise<void> }) => route.abort());
        await page.goto(origin);
        await page.evaluate(() => document.fonts.ready.then(() => undefined));
        expect(await page.evaluate(() => [...document.fonts].some((f) => f.family.includes('Geist') && !f.family.includes('Fallback') && f.status === 'loaded'))).toBe(false);
        for (const width of [480, 430, 412, 390, 375, 360, 340, 320]) {
          await page.setViewportSize({ width, height: 900 });
          const ends: string[] = await page.evaluate(() => {
            const el = document.querySelector('.home-hero__sentence')!;
            const ends: string[] = [];
            let last: number | null = null;
            const texts = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
            while (texts.nextNode())
              for (const word of (texts.currentNode as Text).data.matchAll(/\S+/g)) {
                const range = document.createRange();
                range.setStart(texts.currentNode, word.index);
                range.setEnd(texts.currentNode, word.index + word[0].length);
                const { top } = range.getBoundingClientRect();
                if (last === null || Math.abs(top - last) > 6) ends.push(word[0]);
                else ends[ends.length - 1] = word[0];
                last = top;
              }
            return ends;
          });
          expect(ends, `${engine} at ${width} px`).toEqual(width >= 354 ? ['agents,', 'from', 'office.'] : ['I', 'products', 'the', 'office.']);
        }
        await browser.close();
      }
    } finally {
      server.close();
    }
  }, 240_000);

  it("the answer in Home's Ask section is as tall in every engine, its full stop follows the address, and a long address wraps inside it", async () => {
    const { server, origin } = await serve();
    const heights: Record<string, number[]> = {};
    try {
      for (const engine of (['chromium', 'webkit', 'firefox'] as const).filter((e) => existsSync(load()[e].executablePath()))) {
        const browser = await load()[engine].launch();
        heights[engine] = [];
        for (const width of [1440, 768, 430, 412, 390, 375, 360, 320]) {
          const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
          await page.goto(origin);
          await page.waitForSelector('.home-ask__text a');
          await page.evaluate(() => document.fonts.ready.then(() => undefined));
          heights[engine].push(await page.evaluate(() => Math.round(document.querySelector('.home-ask__text')!.getBoundingClientRect().height)));
          const apart = await page.evaluate(() => {
            const link = document.querySelector('.home-ask__text a')!;
            const stop = document.createRange();
            stop.setStart(link.nextSibling!, 0);
            stop.setEnd(link.nextSibling!, 1);
            const end = [...link.getClientRects()].at(-1)!;
            return [stop.toString(), Math.abs(stop.getBoundingClientRect().bottom - end.bottom), stop.getBoundingClientRect().left - end.right];
          });
          expect(apart[0]).toBe('.');
          expect(apart[1], `${engine} at ${width} px: the full stop is on the address's last line`).toBeLessThan(4);
          expect(Math.abs(apart[2]), `${engine} at ${width} px: and right after it`).toBeLessThan(1);
          const over = await page.evaluate(() => {
            const text = document.querySelector('.home-ask__text')!;
            const link = text.querySelector('a')!;
            const long = 'github.com/Ninety2UA/a-name-that-is-longer-than-any-line-of-this-answer-on-a-phone-or-a-desktop-screen';
            link.replaceChildren(
              ...long.split(/(\/[^/])/).map((part) => {
                const keep = document.createElement('span');
                if (/^\/[^/]$/.test(part)) keep.className = 'home-ask__keep';
                keep.textContent = part;
                return keep;
              }),
            );
            return [link.getBoundingClientRect().right - text.getBoundingClientRect().right, document.documentElement.scrollWidth - innerWidth];
          });
          expect(Math.max(...over), `${engine} at ${width} px`).toBeLessThan(1);
          await page.close();
        }
        await browser.close();
      }
      for (const engine of Object.keys(heights)) expect(heights[engine], engine).toEqual(heights.chromium);
    } finally {
      server.close();
    }
  }, 120_000);
});
