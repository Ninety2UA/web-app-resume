// The hero computers between the phone and the desktop, from a 600 px window (ruling 159c), on the built site
// (.vercel/output/static; run the build first), in real browsers (Playwright; Firefox and WebKit where installed):
// - Home has its icons in a column on each side, with nothing over them, and its window and dock on one centre line;
// - Experience, Projects, Collaboration and Contact show the desktop's desk, as wide as the computer up to 787 px;
// - the width the page has left beside a scrollbar decides, and a page resized across the two ends changes with it;
// - each loop presses what it presses on the desktop (Home without room for its Ask button: what it presses on a phone).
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
/** Each page's desk as drawn for the desktop (702 x 446). */
const DESKS = {
  '/experience': '.xh__desk',
  '/projects': '.pjh__desk',
  '/collaboration': '.cs__desk',
  '/contact': '.contact-screen__desk .contact-screen__stage',
} as const;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

const playwright: Any = (() => {
  try {
    return createRequire(`${ROOT}/package.json`)('playwright');
  } catch {
    return createRequire(`${execSync('npm root -g', { encoding: 'utf8' }).trim()}/`)('playwright');
  }
})();
const ENGINES = (['chromium', 'webkit', 'firefox'] as const).filter((engine) => existsSync(playwright[engine].executablePath()));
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

const still = async (engine: string, path: string, width: number) => {
  const page = await browsers[engine].newPage({ viewport: { width, height: 1180 }, reducedMotion: 'reduce' });
  await page.goto(`${origin}${path}`);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  return page;
};

/** Home's computer: its size, what is over an icon or a label, and what is outside its screen. */
const home = (page: Any) =>
  page.evaluate(() => {
    const box = (s: string) => document.querySelector(s)!.getBoundingClientRect();
    // the second window is in the loop only, so it is shown to measure it
    const opened = document.querySelector<HTMLElement>('.home-station__window--triforge')!;
    opened.style.setProperty('display', 'flex', 'important');
    const [station, screen, ask, dock, second] = ['.home-station', '.home-station__screen', '.home-station__window--ask', '.home-station__dock', '.home-station__window--triforge'].map(box);
    const pointer = [box('.home-station__pointer svg'), box('.home-station__tag')];
    const meet = (a: DOMRect, b: DOMRect) => a.left < b.right - 0.5 && a.right > b.left + 0.5 && a.top < b.bottom - 0.5 && a.bottom > b.top + 0.5;
    const icons = [...document.querySelectorAll<HTMLElement>('.home-station__icon')].map((el) => ({
      id: el.dataset.app!,
      parts: [el.querySelector('.home-station__frame')!, el.querySelector('.home-station__name')!].map((part) => part.getBoundingClientRect()),
    }));
    const middle = (r: DOMRect) => (r.left + r.right) / 2;
    const field = document.querySelector<HTMLElement>('.home-station__field')!;
    const answer = document.querySelector('.home-station__atext')!;
    const ends: string[] = [];
    let last: number | null = null;
    const texts = document.createTreeWalker(answer, NodeFilter.SHOW_TEXT);
    while (texts.nextNode())
      for (const word of (texts.currentNode as Text).data.matchAll(/\S+/g)) {
        const range = document.createRange();
        range.setStart(texts.currentNode, word.index);
        range.setEnd(texts.currentNode, word.index + word[0].length);
        const { top } = range.getClientRects()[0];
        if (last === null || Math.abs(top - last) > 6) ends.push(word[0]);
        else ends[ends.length - 1] += ` ${word[0]}`;
        last = top;
      }
    return {
      height: station.height,
      left: icons.filter((i) => middle(i.parts[0]) < ask.left).map((i) => i.id),
      right: icons.filter((i) => middle(i.parts[0]) > ask.right).map((i) => i.id),
      covered: icons.filter((i) => i.parts.some((p) => [ask, dock, second, ...pointer].some((r) => meet(p, r)))).map((i) => i.id),
      touching: icons.filter((i, k) => icons.some((j, n) => n > k && i.parts.some((p) => j.parts.some((r) => meet(p, r))))).map((i) => i.id),
      outside: icons.filter((i) => i.parts.some((p) => p.left < screen.left || p.right > screen.right || p.bottom > screen.bottom)).map((i) => i.id),
      apart: Math.max(Math.abs(middle(ask) - middle(dock)), Math.abs(middle(ask) - middle(screen))),
      second: second.width > 0 && second.left >= ask.left - 0.5 && second.right <= ask.right + 0.5 && Math.abs(middle(second) - middle(ask)) < 0.6,
      // the window's top and the first icons' are on one line, as on the desktop
      tops: Math.abs(ask.top - Math.min(...icons.map((i) => i.parts[0].top))),
      edges: Math.min(...icons.flatMap((i) => i.parts.map((p) => Math.min(p.left - screen.left, screen.right - p.right)))),
      room: dock.top - ask.bottom,
      gap: Math.min(...icons.flatMap((i) => i.parts.map((p) => Math.max(ask.left - p.right, p.left - ask.right)))),
      button: box('.home-station__go').width > 0,
      rests: ((tip: DOMRect) =>
        ['.home-station__go', '.home-station__dock', '.home-station__field', '.home-station__atext'].filter((s) => {
          const r = box(s);
          return r.width > 0 && tip.left + 1.5 > r.left && tip.left + 1.5 < r.right && tip.top + 1.5 > r.top && tip.top + 1.5 < r.bottom;
        }))(pointer[0]),
      cut: field.scrollWidth > field.clientWidth,
      alone: ends.slice(0, -1).filter((line) => !/\s/.test(line) && !line.startsWith('github.com/')),
      over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });

describe.each(ENGINES)("Home's computer on a tablet, %s", (engine) => {
  it('has an icon column on each side, nothing over them, and its window and dock on one centre line', async () => {
    const page = await still(engine, '/', 1023);
    for (let width = 1023; width >= 600; width -= 7) {
      // both sides of every width at which something changes, and the ones in between
      for (const at of [width, ...(width === 1023 ? [600, 601, 719, 720, 768, 799, 800, 820] : [])]) {
        await page.setViewportSize({ width: at, height: 1180 });
        // two frames, so the page's own resize work has run before anything is measured
        await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))));
        const seen = await home(page);
        expect(seen, `${at} px`).toMatchObject({
          left: ['blueprint', 'triforge', 'pmos', 'ask', 'resume'],
          right: ['mysystem', 'creative', 'campaign', 'geo'],
          covered: [], touching: [], outside: [], alone: [],
          button: at >= 720, cut: false, over: 0, second: true,
          // without motion the pointer is on the Ask button, or beside the dock where there is none
          rests: at >= 720 ? ['.home-station__go'] : [],
        });
        expect(seen.apart, `${at} px`).toBeLessThan(0.6);
        expect(seen.tops, `${at} px`).toBeLessThan(1.1);
        if (at >= 720) expect(seen.edges, `${at} px, between a label and the screen's edge`).toBeGreaterThan(6);
        expect(seen.room, `${at} px, between the window and the dock`).toBeGreaterThan(8);
        expect(seen.gap, `${at} px, between the window and the labels`).toBeGreaterThan(4);
        expect(Math.abs(seen.height - (440 + at / 10)), `${at} px`).toBeLessThan(0.6);
      }
    }
    await page.close();
  }, 180_000);
});

// Before Geist arrives, or if it never does, the labels are set in its stand-in: Firefox sets the widest a pixel wider
// (Astra, round 26), and it still keeps more than 6 px from the screen's edge.
it.each(ENGINES)("with Geist's stand-in the tablet labels keep clear of the screen's edge, %s", async (engine) => {
  const page = await browsers[engine].newPage({ viewport: { width: 1023, height: 1180 }, reducedMotion: 'reduce' });
  await page.route('**/*.woff2', (route: Any) => route.abort());
  await page.goto(`${origin}/`);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  expect(await page.evaluate(() => [...document.fonts].some((f) => f.family.includes('Geist') && !f.family.includes('Fallback') && f.status === 'loaded'))).toBe(false);
  for (const at of [720, 768, 820, 1023]) {
    await page.setViewportSize({ width: at, height: 1180 });
    await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))));
    expect((await home(page)).edges, `${at} px`).toBeGreaterThan(6);
  }
  await page.close();
}, 120_000);

// Safari cuts each line's height down to a whole pixel (Playwright's WebKit does not), so the text's must be whole.
it.each(ENGINES)("every line of text on a tablet's computers is a whole number of pixels tall, %s", async (engine) => {
  const page = await still(engine, '/', 1023);
  for (const path of ['/', ...Object.keys(DESKS)]) {
    await page.goto(`${origin}${path}`);
    for (let width = 600; width <= 1023; width += 9) {
      await page.setViewportSize({ width, height: 1180 });
      const broken = await page.evaluate(() =>
        [...document.querySelectorAll('.home-station *, .computer *')]
          .filter((el) => el.getClientRects().length && getComputedStyle(el).display !== 'inline')
          .filter((el) => [...el.childNodes].some((node) => node.nodeType === 3 && node.textContent!.trim()))
          .map((el) => [el.className, getComputedStyle(el).lineHeight])
          .filter(([, line]) => line !== 'normal' && Math.abs(parseFloat(line) - Math.round(parseFloat(line))) > 0.01),
      );
      expect(broken, `${path} at ${width} px`).toEqual([]);
    }
  }
  await page.close();
}, 60_000);

describe.each(ENGINES)("the other pages' computers on a tablet, %s", (engine) => {
  it.each(Object.entries(DESKS))("%s shows the desktop's desk across its screen", async (path, desk) => {
    const page = await still(engine, path, 1023);
    for (const width of [1023, 900, 834, 820, 819, 768, 736, 700, 640, 601, 600]) {
      await page.setViewportSize({ width, height: 1180 });
      const seen = await page.evaluate((desk: string) => {
        const box = (s: string) => document.querySelector(s)!.getBoundingClientRect();
        const [computer, stage, screen, drawn] = ['.computer', '.computer__stage', '.computer__screen', desk].map(box);
        const root = document.documentElement;
        return {
          computer: computer.width, height: computer.height, stage: stage.height, screen: screen.height,
          desk: drawn.width, tall: drawn.height,
          apart: Math.abs((drawn.left + drawn.right) / 2 - (screen.left + screen.right) / 2), top: drawn.top - screen.top,
          over: root.scrollWidth - root.clientWidth,
          // Contact holds a drawing for each layout
          drawings: [...document.querySelectorAll('.contact-screen__desk, .contact-screen__phone')].filter((el) => el.getClientRects().length).map((el) => el.className),
        };
      }, desk);
      const wide = Math.min(width - 34, 787);
      expect(seen.computer, `${width} px`).toBe(width - 32);
      expect(Math.abs(seen.desk - wide), `${width} px: ${seen.desk} wide`).toBeLessThan(0.6);
      expect(Math.abs(seen.tall - (wide * 446) / 702), `${width} px: ${seen.tall} tall`).toBeLessThan(0.6);
      // the screen is as tall as the desk, and the computer takes the room its stage needs
      expect(Math.abs(seen.screen - seen.tall), `${width} px`).toBeLessThan(0.6);
      expect(Math.abs(seen.stage - seen.height), `${width} px`).toBeLessThan(0.1);
      expect(Math.max(seen.apart, Math.abs(seen.top)), `${width} px`).toBeLessThan(0.6);
      expect(seen.over, `${width} px`).toBe(0);
      expect(seen.drawings, `${width} px`).toEqual(path === '/contact' ? ['contact-screen__desk'] : []);
    }
    await page.close();
  }, 60_000);

  it('a phone keeps its layout up to 599 px, and Blog keeps its own', async () => {
    for (const path of ['/', ...Object.keys(DESKS), '/blog'])
      for (const width of path === '/blog' ? [599, 600, 820, 1023] : [320, 599]) {
        const page = await still(engine, path, width);
        const height = await page.evaluate(() => document.querySelector('.home-station, .computer')!.getBoundingClientRect().height);
        expect(height, `${path} at ${width} px`).toBe(400);
        await page.close();
      }
  }, 60_000);
});

describe('beside a scrollbar that takes room', () => {
  it.each(['/', ...Object.keys(DESKS)])("%s: the tablet's layout starts where the page has 600 px left", async (path) => {
    const browser = await playwright.chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'], args: ['--disable-features=OverlayScrollbar'] });
    const page = await browser.newPage({ viewport: { width: 700, height: 900 }, reducedMotion: 'reduce' });
    await page.goto(`${origin}${path}`);
    const bar = await page.evaluate(() => innerWidth - document.documentElement.clientWidth);
    expect(bar, 'the scrollbar takes room').toBeGreaterThan(0);
    const tall = async (width: number) => {
      await page.setViewportSize({ width, height: 900 });
      return page.evaluate(() => document.querySelector('.home-station, .computer')!.getBoundingClientRect().height);
    };
    // Projects' window shows the layout's own picture
    const shown = () =>
      page.evaluate(() => [...document.querySelectorAll('[data-scene-shot]')].map((el) => /hero-(\w+)@\dx/.exec(getComputedStyle(el).backgroundImage)?.[1]));
    const pictures = (name: string) => (path === '/projects' ? [name] : []);
    expect(await tall(599 + bar)).toBe(400);
    expect(await shown()).toEqual(pictures('phone'));
    expect(await tall(600 + bar)).toBeGreaterThan(401);
    expect(await shown()).toEqual(pictures('desktop'));
    await browser.close();
  }, 30_000);
});

// Firefox keeps container queries from before a scrollbar took its room, so it keeps that room from the start.
// Playwright's Firefox has no scrollbar that takes room, so only the rule is tested here (the learning of 2026-11-29,
// firefox-keeps-container-queries-from-before-the-scrollbar, has the check in real Firefox).
it.each(ENGINES)('%s keeps room for a scrollbar from the start only if it is Firefox', async (engine) => {
  const page = await still(engine, '/', 820);
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollbarGutter || 'auto')).toBe(engine === 'firefox' ? 'stable' : 'auto');
  await page.close();
});

/** The file Projects' window loads: on a tablet it is drawn larger than the 1x one, so it is always the 2x (ruling 173e). */
const fileAt = (width: number, density: number) =>
  width < 600 ? `hero-phone@${density}x` : `hero-desktop@${width < 1024 ? 2 : density}x`;

describe.each(ENGINES)("Projects' picture, %s", (engine) => {
  it.each(
    ([[390, 'phone', '334px 226px'], [820, 'desktop', '360px 334px'], [1023, 'desktop', '360px 334px'], [1024, 'desktop', '360px 334px'], [1440, 'desktop', '360px 334px']] as const).flatMap(([width, name, size]) =>
      [true, false].flatMap((script) => [1, 2].map((density) => [width, name, size, script, density] as const)),
    ),
  )('at %i px only the %s one is loaded, at %s (script: %s, density %i)', async (width, _, size, script, density) => {
    const context = await browsers[engine].newContext({
      viewport: { width, height: 1180 }, reducedMotion: 'reduce', javaScriptEnabled: script, deviceScaleFactor: density,
    });
    const page = await context.newPage();
    const loaded: string[] = [];
    page.on('response', (response: Any) => {
      const file = /hero-(?:phone|desktop)@\dx/.exec(response.url());
      if (file && response.status() === 200) loaded.push(file[0]);
    });
    await page.goto(`${origin}/projects`, { waitUntil: 'networkidle' });
    await expect.poll(() => loaded.length).toBeGreaterThan(0);
    // anything else would be asked for at the same time
    await page.waitForTimeout(300);
    expect([...new Set(loaded)]).toEqual([fileAt(width, density)]);
    expect(
      await page.locator('[data-scene-shot]').evaluate((el: Element) => {
        const { width, height, printColorAdjust } = getComputedStyle(el) as CSSStyleDeclaration & { printColorAdjust?: string };
        return [`${width} ${height}`, printColorAdjust];
      }),
    ).toEqual([size, 'exact']);
    await context.close();
  }, 30_000);

  it.each([390, 599, 600, 787, 820, 1023, 1024, 1440])('at %i px it is never drawn larger than its file, on a screen of any density', async (width) => {
    for (const density of [1, 2]) {
      const page = await browsers[engine].newPage({ viewport: { width, height: 1180 }, reducedMotion: 'reduce', deviceScaleFactor: density });
      await page.goto(`${origin}/projects`, { waitUntil: 'networkidle' });
      const { drawn, url } = await page.locator('[data-scene-shot]').evaluate((el: Element, density: number) => {
        const urls = [...getComputedStyle(el).backgroundImage.matchAll(/url\("([^"]+)"\)\s*(\d)?/g)].map((m) => ({ url: m[1], x: Number(m[2] ?? density) }));
        return { drawn: el.getBoundingClientRect().width * density, url: urls.find((u) => u.x === density)!.url };
      }, density);
      const width_ = await page.evaluate(async (url: string) => {
        const image = new Image();
        image.src = url;
        await image.decode();
        return image.naturalWidth;
      }, url);
      // a 2x screen's tablet has no larger file: up to 1.13 times there
      expect(drawn / width_, `density ${density}`).toBeLessThan(density === 1 ? 1.005 : 1.13);
      await page.close();
    }
  }, 60_000);

  // Where Chromium's scrollbars would take room but are hidden, it first lays a page out with that room left free, so
  // these started out as a phone's and loaded both. OverlayScrollbar off gives it such scrollbars whatever the Mac does.
  const chromiums: Record<string, Any> = {};
  beforeAll(async () => {
    if (engine !== 'chromium') return;
    const args = ['--disable-features=OverlayScrollbar'];
    chromiums.hidden = await playwright.chromium.launch({ args });
    chromiums.shown = await playwright.chromium.launch({ args, ignoreDefaultArgs: ['--hide-scrollbars'] });
  });
  afterAll(async () => {
    await Promise.all(Object.values(chromiums).map((browser) => browser.close()));
  });
  it.each(
    [599, 600, 607, 614, 615, 619, 620].flatMap((width) => [true, false].flatMap((script) => [1, 2].map((density) => [width, script, density] as const))),
  )('at %i px only one is loaded, the one that shows (script: %s, density %i)', async (width, script, density) => {
    for (const [scrollbar, browser] of Object.entries({ own: browsers[engine], ...chromiums })) {
      const context = await browser.newContext({ viewport: { width, height: 1000 }, javaScriptEnabled: script, deviceScaleFactor: density });
      const page = await context.newPage();
      const asked = new Set<string>();
      page.on('request', (request: Any) => {
        const file = /hero-(phone|desktop)@\dx/.exec(request.url());
        if (file) asked.add(file[0]);
      });
      await page.goto(`${origin}/projects`, { waitUntil: 'networkidle' });
      await expect.poll(() => asked.size).toBeGreaterThan(0);
      await page.waitForTimeout(300);
      const room = await page.evaluate(() => document.documentElement.clientWidth);
      if (scrollbar === 'shown') expect(room, 'the scrollbar takes room').toBeLessThan(width);
      expect([...asked], `scrollbar: ${scrollbar}, ${room} px beside it`).toEqual([fileAt(room, density)]);
      await context.close();
    }
  }, 30_000);
});

/** What a loop presses, in order: the smallest part under the pointer's tip as its arrow starts to shrink. */
async function presses(engine: string, path: string, width: number, resizeFrom = width): Promise<string[]> {
  const context = await browsers[engine].newContext({ viewport: { width: resizeFrom, height: 1400 }, reducedMotion: 'no-preference' });
  const page = await context.newPage();
  await page.addInitScript(() => {
    const ticks = new Set<(dt: number) => void>();
    (window as Any)[Symbol.for('dbenger.motion.clock')] = {
      add: (tick: (dt: number) => void) => ticks.add(tick),
      remove: (tick: (dt: number) => void) => ticks.delete(tick),
      get running() {
        return ticks.size > 0;
      },
    };
    (window as Any).__turn = (dt: number) => [...ticks].forEach((tick) => tick(dt));
    (window as Any).__ticking = () => ticks.size;
  });
  await page.goto(`${origin}${path}`);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.evaluate(() => document.querySelector('.home-station, .computer')!.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await page.waitForFunction(() => (window as Any).__ticking() > 0, null, { timeout: 10_000 });
  if (resizeFrom !== width) {
    await page.evaluate(() => (window as Any).__turn(1));
    await page.setViewportSize({ width, height: 1400 });
    await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(ok, 100)))));
  }
  const seen: string[] = await page.evaluate(() => {
    const root = document.querySelector('.home-station, .computer')!;
    const tag = [...root.querySelectorAll<HTMLElement>('[class*="agent"], [class*="pointer"]')].filter((el) => el.querySelector(':scope > svg') && el.getClientRects().length)[0];
    const arrow = tag.querySelector<SVGElement>(':scope > svg')!;
    const parts = [...root.querySelectorAll<HTMLElement>('*')].filter((el) => !tag.contains(el) && !el.contains(tag) && !el.closest('svg svg'));
    const name = (el: Element) => {
      const app = el.closest<HTMLElement>('[data-app], [data-scene-icon], [class*="icon"], [class*="__app"], [class*="cs-app"]');
      const bar = el.closest('[class*="bar"]');
      const text = (from: Element) => from.textContent!.trim().replace(/\s+/g, ' ');
      if (bar && !bar.matches('.computer__bar, .home-station__bar') && !el.closest('[class*="seg"]')) return 'a window bar';
      if (app) return `icon ${app.dataset.app ?? text(app)}`;
      return text(el).slice(0, 24) || 'a part with no words';
    };
    const found: string[] = [];
    let was = 1;
    let down = false;
    for (let i = 0; i < 3200; i++) {
      (window as Any).__turn(0.01);
      const scale = Number(/scale\(([\d.]+)\)/.exec(arrow.style.transform)?.[1] ?? 1);
      if (scale < was - 0.001 && !down) {
        down = true;
        // the arrow's tip stays where it is while the arrow shrinks about it
        const a = arrow.getBoundingClientRect();
        const [x, y] = [a.left + 1.5, a.top + 1.5];
        const under = parts
          .filter((el) => {
            const r = el.getBoundingClientRect();
            return r.width > 0 && r.left <= x && r.right >= x && r.top <= y && r.bottom >= y && getComputedStyle(el).visibility !== 'hidden';
          })
          .sort((p, q) => {
            const [m, n] = [p.getBoundingClientRect(), q.getBoundingClientRect()];
            return m.width * m.height - n.width * n.height;
          });
        found.push(under.length ? name(under[0]) : 'nothing');
      } else if (scale > was) down = false;
      was = scale;
    }
    return found;
  });
  await context.close();
  return seen;
}

describe.each(ENGINES)('what each loop presses, %s', (engine) => {
  it.each([
    ['/', 820, 1440],
    ['/', 720, 1440],
    ['/', 650, 390],
    ...Object.keys(DESKS).flatMap((path) => [[path, 820, 1440], [path, 600, 1440]] as const),
  ] as const)('%s at %i px presses what it presses at %i px', async (path, width, like) => {
    const [tablet, known] = [await presses(engine, path, width), await presses(engine, path, like)];
    expect(known.length).toBeGreaterThan(1);
    expect(known).not.toContain('nothing');
    expect(tablet).toEqual(known);
  }, 60_000);
});

describe("Home's pointer", () => {
  it.each([[820], [720], [650], [600]])('at %i px the loop starts with it where the page draws it', async (width) => {
    const page = await browsers.chromium.newPage({ viewport: { width, height: 1400 }, reducedMotion: 'no-preference' });
    await page.addInitScript(() => {
      const ticks = new Set<(dt: number) => void>();
      (window as Any)[Symbol.for('dbenger.motion.clock')] = {
        add: (tick: (dt: number) => void) => ticks.add(tick),
        remove: (tick: (dt: number) => void) => ticks.delete(tick),
        get running() {
          return ticks.size > 0;
        },
      };
      (window as Any).__turn = () => [...ticks].forEach((tick) => tick(0.01));
      (window as Any).__ticking = () => ticks.size;
    });
    await page.goto(origin);
    await page.waitForFunction(() => (window as Any).__ticking() > 0, null, { timeout: 10_000 });
    const moved = await page.evaluate(() => {
      (window as Any).__turn();
      const pointer = document.querySelector<HTMLElement>('.home-station__pointer')!;
      const m = new DOMMatrix(getComputedStyle(pointer).transform);
      return { by: Math.hypot(m.e, m.f), written: pointer.style.transform !== '' };
    });
    expect(moved.written, 'the loop has drawn it').toBe(true);
    expect(moved.by).toBeLessThan(0.6);
    await page.close();
  }, 30_000);
});

describe('a window resized while the loops play', () => {
  it.each([
    ['/', 820, 390, 820],
    ['/', 820, 1440, 820],
    ['/', 650, 820, 650],
    ['/experience', 820, 390, 820],
    ['/projects', 820, 1440, 820],
    ['/collaboration', 820, 390, 820],
    ['/contact', 820, 390, 820],
    ['/contact', 390, 820, 390],
  ] as const)('%s at %i px after %i px presses what it presses when opened at %i px', async (path, width, from, like) => {
    const [after, known] = [await presses('chromium', path, width, from), await presses('chromium', path, like)];
    expect(known).not.toContain('nothing');
    // the first was turned once before the resize, so its presses may start later in the loop
    expect(after).not.toContain('nothing');
    expect(new Set(after)).toEqual(new Set(known));
  }, 60_000);
});
