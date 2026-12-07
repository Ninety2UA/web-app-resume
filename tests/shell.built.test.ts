// The shared shell: header and phone menu, footer, the close and the hero computer, the favicon set and the Open Graph
// image. Three kinds of test live here:
// - components rendered through Astro's container API (the close and the computer are not on the pages yet);
// - the prerendered site in .vercel/output/static (run the build first);
// - a real browser (Playwright) on that output, for what jsdom cannot do: the native popover's Escape and focus
//   return, and the clock slot's measured width.
// Astro renders components on the server side only, so the file runs in node and parses HTML with jsdom.
// @vitest-environment node
import { execFileSync, execSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
// @ts-expect-error jsdom ships no types and @types/jsdom is not installed; only window.document is used
import { JSDOM } from 'jsdom';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import Close from '../src/components/shell/Close.astro';
import Computer from '../src/components/shell/Computer.astro';
import Footer from '../src/components/shell/Footer.astro';
import Header from '../src/components/shell/Header.astro';
import { fillClocks } from '../src/components/shell/clock';

/* Reduced motion switched on, then two frames once the page reports it: a page under load can take more than a fixed
   60 ms to hear the change (Fable, round 36), and what it does on hearing it is done by the second frame. */
type Calmable = {
  emulateMedia(o: object): Promise<unknown>;
  waitForFunction(f: () => boolean): Promise<unknown>;
  evaluate(f: () => Promise<unknown>): Promise<unknown>;
};
async function calm(page: Calmable): Promise<void> {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForFunction(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))));
}


const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const STATIC = `${ROOT}/.vercel/output/static/`;
const PAGES = ['/', '/experience', '/projects', '/collaboration', '/contact', '/blog'] as const;
const fileFor = (path: string) => (path === '/' ? 'index.html' : `${path.slice(1)}/index.html`);
const parse = (html: string): Document => new JSDOM(html).window.document;
const text = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

const BOOKING = 'https://calendar.app.google/NFqGMfy3RVgLcJHPA';
const EMAIL = 'mailto:domi@dbenger.com';
const RESUME = '/resume/Dominik_Benger_Resume.pdf';

let container: AstroContainer;
beforeAll(async () => {
  container = await AstroContainer.create();
});
const render = async (component: Parameters<AstroContainer['renderToString']>[0], props: Record<string, unknown>) =>
  parse(await container.renderToString(component, { props }));

describe('the close on every page', () => {
  it.each([
    ['/', 'working on.', [['Book a call', BOOKING], ['Email me', EMAIL]]],
    ['/collaboration', 'hiring for.', [['Book a call', BOOKING], ['Email me', EMAIL]]],
    ['/experience', 'looking for.', [['Book a call', BOOKING], ['Resume (PDF)', RESUME]]],
    ['/projects', 'building.', [['Book a call', BOOKING], ['Email me', EMAIL]]],
    ['/blog', 'thinking.', [['Book a call', BOOKING], ['Email me', EMAIL]]],
    ['/contact', 'looking for.', []],
  ] as const)('%s types "%s" with its own buttons', async (route, words, buttons) => {
    const doc = await render(Close, { route });
    const close = doc.querySelector('[data-close]')!;
    expect(text(close.querySelector('h2'))).toBe(`Tell me what you're ${words}`);
    expect(text(close.querySelector('[data-close-word]'))).toBe(words);
    const shown = [...close.querySelectorAll('[data-close-actions] a')].map((a) => [text(a), a.getAttribute('href')]);
    expect(shown).toEqual(buttons);
    // the Agent pointer rides with the buttons; Contact has neither
    expect(close.querySelectorAll('[data-close-pointer]').length).toBe(buttons.length ? 1 : 0);
  });

  it.each(PAGES)('%s carries the four icon cells, named as a group, each with its tooltip', async (route) => {
    const doc = await render(Close, { route });
    const strip = doc.querySelector('[data-close] [role="group"]')!;
    expect(strip.getAttribute('aria-label')).toBe('Contact me');
    const cells = [...strip.querySelectorAll('a')];
    expect(cells.map((a) => a.getAttribute('href'))).toEqual([
      EMAIL,
      BOOKING,
      'https://www.linkedin.com/in/dombenger',
      'https://github.com/Ninety2UA',
    ]);
    expect(cells.map((a) => a.dataset.tip)).toEqual(['domi@dbenger.com', 'Book a 30-minute call', 'LinkedIn', 'GitHub']);
    for (const a of cells) expect(a.getAttribute('aria-label'), a.dataset.tip).toBeTruthy();
  });

  it.each(PAGES)('the close on %s never names Berlin', async (route) => {
    const doc = await render(Close, { route });
    const close = doc.querySelector('[data-close]')!;
    const strings = [close.textContent ?? '', ...[...close.querySelectorAll('*')].flatMap((e) =>
      [...e.attributes].map((a) => a.value))];
    for (const s of strings) expect(s).not.toMatch(/berlin/i);
  });
});

describe('the hero computer', () => {
  const mountComputer = async (route: string) => {
    const html = await container.renderToString(Computer, {
      props: { route },
      slots: { default: '<button type="button" tabindex="-1">Open</button>' },
    });
    return parse(`<!doctype html><body>${html}</body>`).querySelector<HTMLElement>('[data-computer]')!;
  };

  it.each([
    ['/experience', 'Experience'],
    ['/projects', 'Projects'],
    ['/collaboration', 'Collaboration'],
    ['/contact', 'Contact'],
    ['/blog', 'Blog'],
  ])('%s shows "%s" in the title bar, an empty clock slot before any script runs, and no city', async (route, label) => {
    const computer = await mountComputer(route);
    expect(text(computer.querySelector('[data-computer-label]'))).toBe(label);
    expect(computer.querySelector('[data-clock-time]')!.textContent).toBe('');
    expect(computer.outerHTML).not.toMatch(/berlin/i);
  });

  it('the screen is hidden from assistive technology but not inert, so its targets take pointer clicks', async () => {
    const computer = await mountComputer('/experience');
    const screen = computer.querySelector('[data-computer-screen]')!;
    expect(screen.getAttribute('aria-hidden')).toBe('true');
    expect(computer.querySelector('[inert]')).toBeNull();
    expect(computer.hasAttribute('inert')).toBe(false);
    expect(screen.querySelector('button')!.getAttribute('tabindex')).toBe('-1');
  });

  it('the clock slot keeps one declared width before and after the time fills in', async () => {
    const computer = await mountComputer('/projects');
    const slot = computer.querySelector<HTMLElement>('[data-clock-time]')!;
    const before = slot.getAttribute('style');
    expect(before).toMatch(/^inline-size: \d+(\.\d+)?(em|px)$/);
    fillClocks(computer, new Date('2026-11-27T09:40:00Z')); // 10:40 in Berlin (UTC+1 in November)
    expect(slot.textContent).toBe('10:40');
    expect(slot.getAttribute('style')).toBe(before);
    fillClocks(computer, new Date('2026-07-01T21:59:00Z')); // 23:59 in Berlin (UTC+2 in summer)
    expect(slot.textContent).toBe('23:59');
    expect(slot.getAttribute('style')).toBe(before);
  });
});

describe('header and footer', () => {
  it.each([
    ['/experience', 'Experience'],
    ['/projects', 'Projects'],
    ['/collaboration', 'Collaboration'],
    ['/blog', 'Blog'],
    ['/contact', 'Contact'],
  ])('on %s the header marks "%s" as the current page, and only it', async (route, label) => {
    const doc = await render(Header, { route });
    const current = [...doc.querySelectorAll('[aria-current="page"]')];
    expect(current.length).toBeGreaterThan(0);
    for (const a of current) expect(text(a)).toBe(label);
    expect([...doc.querySelectorAll('a')].filter((a) => text(a) === 'Book a call').map((a) => a.getAttribute('href')))
      .toContain(BOOKING);
  });

  it('the header links the five pages in order and the menu button controls the phone panel', async () => {
    const doc = await render(Header, { route: '/' });
    const panel = doc.querySelector('[popover]')!;
    expect([...panel.querySelectorAll('li a')].map((a) => [text(a), a.getAttribute('href')])).toEqual([
      ['Experience', '/experience'],
      ['Projects', '/projects'],
      ['Collaboration', '/collaboration'],
      ['Blog', '/blog'],
      ['Contact', '/contact'],
    ]);
    const button = doc.querySelector(`button[popovertarget="${panel.id}"]`)!;
    expect(button.getAttribute('aria-controls')).toBe(panel.id);
    // the popover names its state until the script does (round 19)
    expect(button.hasAttribute('aria-expanded')).toBe(false);
  });

  it('the header carries the Gmail, LinkedIn and GitHub marks, in that order, right before "Book a call" (ruling 139i)', async () => {
    const doc = await render(Header, { route: '/' });
    const marks = doc.querySelector('.site-header__marks')!;
    expect([...marks.querySelectorAll('a')].map((a) => [a.getAttribute('aria-label'), a.getAttribute('href')])).toEqual([
      ['Email domi@dbenger.com', 'mailto:domi@dbenger.com'],
      ['LinkedIn', 'https://www.linkedin.com/in/dombenger'],
      ['GitHub', 'https://github.com/Ninety2UA'],
    ]);
    expect(text(marks.nextElementSibling!)).toBe('Book a call');
  });

  it('the footer says "Product, analytics and AI.", names no city, and lists the five Elsewhere links', async () => {
    const doc = await render(Footer, { route: '/' });
    const footer = doc.querySelector('footer')!;
    expect(text(footer)).toContain('Product, analytics and AI.');
    expect(footer.outerHTML).not.toMatch(/berlin/i);
    expect(text(footer)).toContain('© 2026 Dominik Benger');
    const elsewhere = [...footer.querySelectorAll('[data-footer-column="elsewhere"] a')];
    expect(elsewhere.map((a) => [text(a), a.getAttribute('href')])).toEqual([
      ['three-dots.dev', 'https://three-dots.dev'],
      ['My System', 'https://my-system.dbenger.com'],
      ['Agent Blueprint', 'https://agent-blueprint.dbenger.com'],
      ['Agent Triforge', 'https://agent-triforge.dbenger.com'],
      ['PM Operating System', 'https://ninety2ua.github.io/pm-operating-system/'],
    ]);
    expect(footer.querySelector('[data-ask-ai]')).not.toBeNull();
  });
});

describe('the built pages', () => {
  const read = (file: string) => readFileSync(`${STATIC}${file}`, 'utf8');
  beforeAll(() => {
    if (!existsSync(`${STATIC}index.html`)) throw new Error(`no prerendered site in ${STATIC}: run the build first`);
  });

  it.each([...PAGES, '/404'])('%s links the favicon set and the Open Graph image, and each file is built', (path) => {
    const doc = parse(read(path === '/404' ? '404.html' : fileFor(path)));
    const href = (sel: string) => doc.head.querySelector(sel)?.getAttribute('href');
    const meta = (sel: string) => doc.head.querySelector(sel)?.getAttribute('content');
    expect(href('link[rel="icon"][type="image/svg+xml"]')).toBe('/favicon.svg');
    expect(href('link[rel="icon"][sizes="192x192"]')).toBe('/favicon-192.png');
    expect(href('link[rel="icon"][sizes="32x32"]')).toBe('/favicon-32.png');
    expect(href('link[rel="icon"][sizes="16x16"]')).toBe('/favicon-16.png');
    expect(href('link[rel="apple-touch-icon"]')).toBe('/apple-touch-icon.png');
    expect(meta('meta[property="og:image"]')).toBe('https://dbenger.com/og-image.png');
    expect(meta('meta[name="twitter:card"]')).toBe('summary_large_image');
    expect(meta('meta[name="twitter:image"]')).toBe('https://dbenger.com/og-image.png');
    // the site's name, language and what the share image shows
    expect(meta('meta[property="og:site_name"]')).toBe('Dominik Benger');
    expect(meta('meta[property="og:locale"]')).toBe('en_US');
    expect(meta('meta[property="og:image:alt"]')).toMatch(/^Dominik Benger\. Product, analytics and AI\./);
    expect(meta('meta[name="twitter:image:alt"]')).toBe(meta('meta[property="og:image:alt"]'));
    for (const file of ['favicon.svg', 'favicon.ico', 'favicon-192.png', 'favicon-32.png', 'favicon-16.png', 'apple-touch-icon.png', 'og-image.png']) {
      expect(existsSync(`${STATIC}${file}`), file).toBe(true);
    }
  });

  it('the favicon files are the logo workspace files, unchanged, and the old teal mark is gone', () => {
    const logos = '/Users/dbenger/projects/dbenger-site-design/logos/rising';
    if (existsSync(logos)) {
      for (const [built, source] of [
        ['favicon.svg', 'svg/favicon.svg'],
        ['favicon-32.png', 'png/favicon-32.png'],
        ['favicon-16.png', 'png/favicon-16.png'],
        ['apple-touch-icon.png', 'png/apple-touch-180.png'],
      ]) {
        expect(readFileSync(`${STATIC}${built}`).equals(readFileSync(`${logos}/${source}`)), built).toBe(true);
      }
    }
    expect(existsSync(`${STATIC}icon.svg`)).toBe(false);
  });

  // Google Search recommends a square icon larger than 48 px in a listed format (PNG or ICO, no SVG;
  // developers.google.com/search/docs/appearance/favicon-in-search); /favicon.ico is what anything asks for that
  // reads no link
  it('the 192 px icon is an opaque square and favicon.ico packs the approved 16 and 32 px PNGs', () => {
    const png = readFileSync(`${STATIC}favicon-192.png`);
    expect(png.subarray(1, 4).toString('latin1')).toBe('PNG');
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([192, 192]);
    // colour type 2: RGB, no alpha channel, so no transparent corners on a dark results page
    expect(png[25]).toBe(2);
    const ico = readFileSync(`${STATIC}favicon.ico`);
    expect([ico.readUInt16LE(0), ico.readUInt16LE(2), ico.readUInt16LE(4)]).toEqual([0, 1, 2]);
    for (const [i, size] of [16, 32].entries()) {
      const entry = 6 + 16 * i;
      expect(ico[entry], `entry ${i}`).toBe(size);
      const data = ico.subarray(ico.readUInt32LE(entry + 12), ico.readUInt32LE(entry + 12) + ico.readUInt32LE(entry + 8));
      expect(data.equals(readFileSync(`${STATIC}favicon-${size}.png`)), `${size} px`).toBe(true);
    }
  });

  it.each([...PAGES, '/404'])('%s opens on a skip link to its content, then the header, and ends on the footer', (path) => {
    const doc = parse(read(path === '/404' ? '404.html' : fileFor(path)));
    const first = doc.body.querySelector('a[href]')!;
    expect(text(first)).toBe('Skip to content');
    expect(doc.getElementById(first.getAttribute('href')!.slice(1))).not.toBeNull();
    expect(doc.body.querySelector('header nav')).not.toBeNull();
    expect(text(doc.body.querySelector('footer'))).toContain('Product, analytics and AI.');
  });

  it.each([...PAGES, '/404'])('%s links the RSS feed from the footer exactly when the feed is built', (path) => {
    const doc = parse(read(path === '/404' ? '404.html' : fileFor(path)));
    const feed = doc.querySelector('footer a[href="/feed.xml"]');
    expect(feed !== null, 'footer feed link').toBe(existsSync(`${STATIC}feed.xml`));
    if (feed) expect(text(feed)).toBe('RSS feed');
  });

  it('git ignores none of the new images', () => {
    const files = ['favicon-32.png', 'favicon-16.png', 'favicon-192.png', 'favicon.ico', 'apple-touch-icon.png', 'og-image.png'].map((f) => `public/${f}`);
    let ignored = '';
    try {
      ignored = execFileSync('git', ['check-ignore', ...files], { cwd: ROOT, encoding: 'utf8' });
    } catch (error) {
      // exit 1: none of them is ignored
      if ((error as { status?: number }).status !== 1) throw error;
    }
    expect(ignored.trim()).toBe('');
  });
});

describe('in a browser', () => {
  // Playwright's own types are not installed in the project, so its objects stay untyped here
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  type Page = any;
  let server: Server;
  let origin = '';
  let browser: { newPage(): Promise<Page>; newContext(options: object): Promise<{ newPage(): Promise<Page>; close(): Promise<void> }>; close(): Promise<void> };

  // Playwright from the project when it is installed there, else the copy installed globally with npm
  function loadPlaywright() {
    const local = createRequire(`${ROOT}/package.json`);
    try {
      return local('playwright');
    } catch {
      const globalRoot = execSync('npm root -g', { encoding: 'utf8' }).trim();
      return createRequire(`${globalRoot}/`)('playwright');
    }
  }

  const TYPES: Record<string, string> = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
    '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.pdf': 'application/pdf',
  };

  beforeAll(async () => {
    if (!existsSync(`${STATIC}index.html`)) throw new Error(`no prerendered site in ${STATIC}: run the build first`);
    server = createServer((req, res) => {
      const path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
      const candidates = [path, `${path}/index.html`, `${path}.html`].map((p) => `${STATIC}${p.replace(/^\//, '')}`);
      const file = candidates.find((f) => existsSync(f) && statSync(f).isFile());
      if (!file) return res.writeHead(404).end();
      res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
    });
    await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
    const address = server.address();
    origin = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
    browser = await loadPlaywright().chromium.launch();
  }, 30000);

  afterAll(async () => {
    await browser?.close();
    await new Promise((ok) => server?.close(ok));
  });

  // WCAG 1.4.1: a link inside a sentence may not differ from the words around it by colour alone (axe's
  // link-in-text-block, which the 404 page failed until its link took the underline)
  it.each([...PAGES, '/404'])('%s underlines every link inside running text', async (path) => {
    const page = await browser.newPage();
    await page.goto(`${origin}${path}`);
    const bare = await page.evaluate(() =>
      [...document.querySelectorAll('main p a')]
        .filter((a) => !getComputedStyle(a).textDecorationLine.includes('underline'))
        .map((a) => a.outerHTML.slice(0, 120)));
    await page.close();
    expect(bare).toEqual([]);
  });

  // WCAG 1.4.13: a tip shown on hover stays while the pointer crosses the gap from its cell onto the tip
  it.each(['.ai-toolbar__cell[data-tip]', '.close__cell[data-tip]'])('the %s tip stays while the pointer moves onto it', async (selector) => {
    const page = await browser.newPage();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${origin}/`);
    const cell = page.locator(selector).first();
    await cell.scrollIntoViewIfNeeded();
    const box = await cell.boundingBox();
    const tip = () => cell.evaluate((el: Element) => getComputedStyle(el, '::after').opacity);
    const x = box.x + box.width / 2;
    await page.mouse.move(x, box.y + box.height / 2);
    await page.waitForTimeout(600);
    expect(await tip()).toBe('1');
    // down through the 7 px gap into the middle of the drawn 28 px tip
    await page.mouse.move(x, box.y + box.height + 3, { steps: 3 });
    await page.mouse.move(x, box.y + box.height + 21, { steps: 3 });
    await page.waitForTimeout(300);
    expect(await tip()).toBe('1');
    await page.close();
  });

  // ruling 173c: the mouse and a key can each ask for one, and they would cover each other
  it.each([
    ['/', '.ai-toolbar--hero .ai-toolbar__cell'],
    ['/blog', '.ai-toolbar--footer .ai-toolbar__cell'],
    ['/', '.close__cell'],
  ])('%s %s: one tip at a time, the one asked for last', async (path, selector) => {
    for (const forcedColors of ['none', 'active']) {
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, forcedColors, bypassCSP: true });
      const page = await context.newPage();
      await page.addInitScript(() => {
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => {} } });
        addEventListener('click', (e) => e.preventDefault(), true);
      });
      await page.goto(`${origin}${path}`);
      await page.waitForFunction((s: string) => [...document.querySelectorAll<HTMLButtonElement>(s)].every((el) => !el.disabled), selector);
      const cells = page.locator(selector);
      await cells.first().evaluate((el: Element) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
      await page.waitForTimeout(700);
      // the most that were ever in sight together, by each drawn frame
      await page.evaluate((s: string) => {
        const w = window as any;
        w.__most = 0;
        const look = () => {
          const seen = [...document.querySelectorAll(s)].filter((el) => Number(getComputedStyle(el, '::after').opacity) > 0.01).length;
          w.__most = Math.max(w.__most, seen);
          requestAnimationFrame(look);
        };
        look();
      }, selector);
      const shown = async () => {
        await page.waitForTimeout(700);
        return cells.evaluateAll((all: Element[]) => all.flatMap((el, i) => (getComputedStyle(el, '::after').opacity === '1' ? [i] : [])));
      };
      const at = async (i: number) => {
        const box = await cells.nth(i).boundingBox();
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 3 });
      };
      const key = async (i: number) => {
        await cells.nth(i - 1).focus();
        await page.keyboard.press('Tab');
        expect(await cells.nth(i).evaluate((el: Element) => el.matches(':focus-visible'))).toBe(true);
      };
      await at(3);
      expect(await shown(), 'the mouse').toEqual([3]);
      // the key's focus comes from outside, so it is never on a tip of its own on the way
      await key(1);
      expect(await shown(), 'then a key').toEqual([1]);
      await page.keyboard.press('Tab');
      expect(await shown(), 'and another').toEqual([2]);
      await at(0);
      expect(await shown(), 'the mouse again').toEqual([0]);
      // a press gives it the focus, which a key then shows
      await page.mouse.down();
      await page.mouse.up();
      await at(3);
      expect(await shown(), 'a press, and the mouse goes on').toEqual([3]);
      await page.keyboard.press('Shift');
      await page.keyboard.press('a');
      const ringed = await cells.evaluateAll((all: Element[]) => all.findIndex((el) => el.matches(':focus-visible')));
      expect(ringed, 'the pressed one').toBe(0);
      expect(await shown(), 'a key shows the focus').toEqual([0]);
      await page.keyboard.press('Escape');
      expect(await shown(), 'Escape').toEqual([]);
      await at(2);
      expect(await shown(), 'the mouse after Escape').toEqual([2]);
      await page.mouse.move(5, 450);
      expect(await shown(), 'the mouse leaves').toEqual([0]);
      expect(await page.evaluate(() => (window as any).__most)).toBe(1);
      await context.close();
    }
  }, 90_000);

  it('without script a tip is the key\'s, and the mouse shows its own when nothing has the focus', async () => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto(`${origin}/`);
    const cells = page.locator('.close__cell');
    await cells.first().scrollIntoViewIfNeeded();
    const shown = async () => {
      await page.waitForTimeout(700);
      return cells.evaluateAll((all: Element[]) => all.flatMap((el, i) => (getComputedStyle(el, '::after').opacity === '1' ? [i] : [])));
    };
    const box = await cells.nth(2).boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    expect(await shown()).toEqual([2]);
    await cells.nth(0).focus();
    await page.keyboard.press('Tab');
    expect(await shown()).toEqual([1]);
    await context.close();
  });

  // WCAG 1.4.13: Escape dismisses a tip, and it stays dismissed while the pointer moves within its control (onto
  // the icon, say); entering another control brings tips back
  it('a tip dismissed with Escape stays hidden while the pointer moves within its cell', async () => {
    const page = await browser.newPage();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${origin}/`);
    const cells = page.locator('.close__cell[data-tip]');
    await cells.first().scrollIntoViewIfNeeded();
    const box = await cells.first().boundingBox();
    const off = () => page.evaluate(() => document.documentElement.hasAttribute('data-tips-off'));
    await page.mouse.move(box.x + 4, box.y + 4);
    await page.waitForTimeout(600);
    await page.keyboard.press('Escape');
    expect(await off()).toBe(true);
    // across the cell, over its icon
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 6 });
    await page.mouse.move(box.x + box.width - 4, box.y + box.height - 4, { steps: 6 });
    expect(await off()).toBe(true);
    // into the next cell
    const next = await cells.nth(1).boundingBox();
    await page.mouse.move(next.x + next.width / 2, next.y + next.height / 2, { steps: 4 });
    expect(await off()).toBe(false);
    await page.close();
  });

  // WCAG 2.4.7: the first Tab shows the skip link, drawn over the sticky header, not under it
  it.each([[390, '/'], [1440, '/experience']])('at %i px the focused skip link on %s is in sight', async (width, path) => {
    const page = await browser.newPage();
    await page.setViewportSize({ width, height: 844 });
    await page.goto(`${origin}${path}`);
    await page.keyboard.press('Tab');
    const seen = await page.evaluate(() => {
      const link = document.activeElement as HTMLElement;
      const box = link.getBoundingClientRect();
      const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      return { skip: link.classList.contains('skip-link'), seen: !!hit && link.contains(hit) };
    });
    expect(seen).toEqual({ skip: true, seen: true });
    await page.close();
  });

  it.each(['/legal', '/privacy', '/cookies'])('at 390 px the "On this page" rail on %s follows a jump to the foot and back to the top', async (path) => {
    const page = await browser.newPage();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${origin}${path}`);
    const state = () =>
      page.evaluate(() => {
        const links = [...document.querySelectorAll('.article-rail__item')];
        const line = window.innerHeight / 4;
        let expected = 0;
        links.forEach((link, i) => {
          const target = document.getElementById(decodeURIComponent((link as HTMLAnchorElement).hash.slice(1)));
          if (target && target.getBoundingClientRect().top <= line) expected = i;
        });
        return { current: links.findIndex((l) => l.getAttribute('aria-current') === 'true'), expected };
      });
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(200);
    const foot = await state();
    expect(foot.current).toBe(foot.expected);
    expect(foot.current).toBeGreaterThan(0);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(200);
    expect(await state()).toEqual({ current: 0, expected: 0 });
    await page.close();
  });

  // WCAG 1.4.3 in every frame: a chosen chip or tab never passes through a fill its label cannot be read on
  it.each([
    ['/contact', '.contact-chip', '.contact-chip[data-label="Workshops"]'],
    ['/collaboration', '.co-index--page .co-index__link', '.co-index--page .co-index__item:nth-child(3) .co-index__link'],
  ])('at 390 px on %s, the label of a chip or tab being chosen keeps 4.5:1 in every frame', async (path, all, pick) => {
    const page = await browser.newPage();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${origin}${path}`);
    await page.evaluate((s: string) => document.querySelector(s)!.scrollIntoView({ block: 'center' }), pick);
    await page.waitForTimeout(400);
    const worst = await page.evaluate(
      ([allSel, pickSel]: string[]) =>
        new Promise<number>((done) => {
          const rgb = (c: string) => (c.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
          const lum = (c: string) => {
            const [r, g, b] = rgb(c).map((v) => {
              const s = v / 255;
              return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
            });
            return 0.2126 * r + 0.7152 * g + 0.0722 * b;
          };
          const ratio = (a: string, b: string) => {
            const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
            return (x + 0.05) / (y + 0.05);
          };
          let min = Infinity;
          const sample = () => {
            for (const el of document.querySelectorAll<HTMLElement>(allSel)) {
              const style = getComputedStyle(el);
              if (style.backgroundColor.includes('0, 0, 0, 0')) continue;
              min = Math.min(min, ratio(style.color, style.backgroundColor));
            }
          };
          document.querySelector<HTMLElement>(pickSel)!.click();
          const start = performance.now();
          const tick = () => {
            sample();
            if (performance.now() - start < 1500) requestAnimationFrame(tick);
            else done(min);
          };
          sample();
          requestAnimationFrame(tick);
        }),
      [all, pick],
    );
    expect(worst).toBeGreaterThanOrEqual(4.5);
    await page.close();
  });

  it.each([320, 390])('at %i px the focused skip link is a 44 px target', async (width) => {
    const page = await browser.newPage();
    await page.setViewportSize({ width, height: 844 });
    await page.goto(`${origin}/`);
    await page.keyboard.press('Tab');
    const box = await page.evaluate(() => {
      const r = (document.activeElement as HTMLElement).getBoundingClientRect();
      return { skip: document.activeElement!.classList.contains('skip-link'), height: Math.round(r.height) };
    });
    expect(box).toEqual({ skip: true, height: 44 });
    await page.close();
  });

  // WCAG 2.4.3 and 2.4.7: Tab right after a row is closed never stops inside the panel that is folding away
  it.each(['/experience', '/projects'])('at 1440 px Tab after closing an open row on %s stays out of its closing panel', async (path) => {
    const page = await browser.newPage();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${origin}${path}`);
    await page.waitForFunction(() => !!document.querySelector('[data-rows-toggle][aria-expanded="true"]'));
    await page.evaluate(() => {
      const toggle = document.querySelector<HTMLButtonElement>('[data-rows-toggle][aria-expanded="true"]')!;
      toggle.scrollIntoView({ block: 'center' });
      toggle.focus();
    });
    const panelId = await page.evaluate(() => document.activeElement!.getAttribute('aria-controls'));
    await page.keyboard.press('Enter');
    const inside: string[] = [];
    for (let i = 0; i < 4; i++) {
      await page.keyboard.press('Tab');
      const at = await page.evaluate((id: string) => (document.getElementById(id)?.contains(document.activeElement) ? document.activeElement!.textContent!.trim() : ''), panelId!);
      if (at) inside.push(at);
    }
    expect(inside).toEqual([]);
    await page.close();
  });

  // WCAG 2.4.11: on the phone, Shift+Tab up through the rows never stops on a control hidden under the index bar
  it.each(['/experience', '/projects'])('at 390 px focus moving up %s stays clear of the index bar', async (path) => {
    const page = await browser.newPage();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(`${origin}${path}`);
    await page.evaluate(() => {
      for (const toggle of document.querySelectorAll<HTMLButtonElement>('[data-rows-toggle][aria-expanded="false"]')) toggle.click();
      const targets = document.querySelectorAll<HTMLElement>('[data-rows-list] :is(a[href], button)');
      targets[targets.length - 1].focus();
    });
    const covered: string[] = [];
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press('Shift+Tab');
      const stop = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement;
        const bar = document.querySelector('[data-rows-bar]');
        if (!el.closest('[data-rows-list]') || !bar?.hasAttribute('data-shown')) return null;
        const box = el.getBoundingClientRect();
        return box.bottom <= bar.getBoundingClientRect().bottom ? (el.textContent ?? '').trim().slice(0, 30) : null;
      });
      if (stop) covered.push(stop);
    }
    expect(covered).toEqual([]);
    await page.close();
  }, 60000);

  // the close's Book a call focused, the page scrolled back by hand until a link sits under the bar, then Shift+Tab:
  // the link that takes focus is brought clear of the header and the bar (WCAG 2.4.11)
  it('at 390 px on /collaboration, a link Shift+Tab reaches under the index bar is brought clear of it', async () => {
    const page = await browser.newPage();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(`${origin}/collaboration`);
    await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.close a')].find((a) => /Book a call/.test(a.textContent ?? ''))!.focus());
    await page.evaluate(() => {
      const link = [...document.querySelectorAll('main a')].find((a) => a.textContent?.includes('See Agent Triforge'))!;
      window.scrollBy(0, link.getBoundingClientRect().top - 65);
    });
    await page.waitForTimeout(400);
    for (let i = 0; i < 30; i++) {
      await page.keyboard.press('Shift+Tab');
      if (await page.evaluate(() => !!document.activeElement?.textContent?.includes('See Agent Triforge'))) break;
    }
    await page.waitForTimeout(300);
    const seen = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement;
      const bar = document.querySelector('[data-rows-bar]')!.getBoundingClientRect();
      const box = el.getBoundingClientRect();
      return { on: (el.textContent ?? '').includes('See Agent Triforge'), clear: box.top >= Math.round(bar.bottom) - 1 };
    });
    expect(seen).toEqual({ on: true, clear: true });
    await page.close();
  }, 60000);

  it.each([
    [1440, 124],
    [390, 72],
  ])('the 404 page at %i px sets its title %i px under the header, as the legal pages do', async (width, gap) => {
    const page = await browser.newPage();
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${origin}/404.html`);
    const [header, title] = await page.evaluate(() => [
      document.querySelector('header')!.getBoundingClientRect().bottom,
      document.querySelector('main h1')!.getBoundingClientRect().top,
    ]);
    expect(Math.round(title - header)).toBeGreaterThanOrEqual(gap - 2);
    expect(Math.round(title - header)).toBeLessThanOrEqual(gap + 16);
    await page.close();
  });

  it.each([390, 1024, 1440])('at %i px the 404 title starts where the legal pages\' title starts', async (width) => {
    const page = await browser.newPage();
    await page.setViewportSize({ width, height: 900 });
    const left = async (path: string) => {
      await page.goto(`${origin}${path}`);
      return page.evaluate(() => Math.round(document.querySelector('main h1')!.getBoundingClientRect().left));
    };
    expect(await left('/404.html')).toBe(await left('/legal'));
    await page.close();
  });

  it.each(['/', '/experience', '/projects', '/collaboration', '/blog'])('at 1440 px the close on %s is nine rows tall, its buttons at 345 and the 40 px strip at 419', async (path) => {
    const page = await browser.newPage();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${origin}${path}`);
    const at = await page.evaluate(() => {
      const close = document.querySelector('[data-close]')!;
      close.scrollIntoView({ block: 'center' });
      const band = close.querySelector('.close__band')!.getBoundingClientRect();
      const box = (sel: string) => {
        const b = close.querySelector(sel)!.getBoundingClientRect();
        return [Math.round((b.top - band.top) * 2) / 2, Math.round((b.bottom - band.top) * 2) / 2];
      };
      return { band: band.height, button: box('.close__button')[0], strip: box('.close__strip') };
    });
    expect(at).toEqual({ band: 576, button: 345, strip: [419, 459] });
    await page.close();
  });

  it('the close\'s squares fill nine rows and leave the words\' box clear, the left staircase on the bottom row', async () => {
    const page = await browser.newPage();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${origin}/`);
    const { outlines, ink, svg }: { outlines: number[][]; ink: number[][]; svg: string | null } = await page.evaluate(() => {
      const field = document.querySelector('.close__field--desktop')!;
      const at = (sel: string) => [...field.querySelectorAll(sel)].map((r) => [Number(r.getAttribute('x')), Number(r.getAttribute('y'))]);
      return { outlines: at('.close__outlines rect'), ink: at('.close__ink rect'), svg: field.getAttribute('viewBox') };
    });
    expect(svg).toBe('0 0 1408 576');
    expect(outlines).toHaveLength(94);
    expect(outlines.filter(([x, y]) => x + 47 > 306 && x < 1102 && y + 47 > 100 && y < 475)).toEqual([]);
    expect(Math.max(...ink.map(([, y]) => y))).toBe(8 * 64 + 8);
    expect(ink.at(-1)).toEqual([21 * 64 + 8, 8]);
    await page.close();
  });

  it('at 1440 px the close\'s typing line ends above the buttons and the Agent at rest', async () => {
    const page = await browser.newPage();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${origin}/`);
    const [caret, button, pointer] = await page.evaluate(() =>
      ['.close__caret', '.close__button', '.close__pointer'].map((sel) => {
        const r = document.querySelector(sel)!.getBoundingClientRect();
        return { top: r.top, bottom: r.bottom, height: r.height };
      }),
    );
    expect(caret.height).toBeCloseTo(148, 0);
    expect(button.top - caret.bottom).toBeGreaterThan(24);
    expect(pointer.top - caret.bottom).toBeGreaterThan(24);
    await page.close();
  });

  it.each([1024, 1100, 1199, 1200, 1440])('at %i px the close\'s button text is at least 12.5 px on screen and fits its button', async (width) => {
    const page = await browser.newPage();
    await page.setViewportSize({ width, height: 900 });
    for (const path of ['/', '/experience', '/projects', '/collaboration', '/blog']) {
      await page.goto(`${origin}${path}`);
      const buttons = await page.evaluate(() => {
        const stage = document.querySelector<HTMLElement>('.close__stage')!;
        const scale = stage.getBoundingClientRect().width / stage.offsetWidth;
        return [...document.querySelectorAll<HTMLElement>('.close__button')].map((b) => ({
          size: Number.parseFloat(getComputedStyle(b).fontSize) * scale,
          fits: b.scrollWidth <= b.clientWidth && b.offsetHeight === 48,
        }));
      });
      expect(buttons.length).toBeGreaterThan(0);
      for (const b of buttons) {
        expect(b.size, path).toBeGreaterThanOrEqual(12.5);
        expect(b.fits, path).toBe(true);
      }
    }
    await page.close();
  });

  it('at 390 px with the hero film running, the Collaboration window\'s switch and buttons still take 44 px', async () => {
    const page = await browser.newPage();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${origin}/collaboration`);
    await page.waitForSelector('.cs-win[data-film]');
    expect(await smallTargets(page, '.cs-win')).toEqual([]);
    await page.close();
  });

  // WCAG 1.4.12: with a visitor's text spacing (line height 1.5, letter spacing 0.12em, word spacing 0.16em, paragraph
  // spacing 2em) nothing is lost. The override is a user stylesheet, which the page's content security policy would
  // refuse from a page script, so these pages bypass it.
  const TEXT_SPACING =
    '* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; } p { margin-bottom: 2em !important; }';
  const spaced = async (path: string, width: number) => {
    const page = await (browser as unknown as { newPage(o: object): Promise<Page> }).newPage({ viewport: { width, height: 900 }, bypassCSP: true });
    await page.goto(`${origin}${path}`);
    await page.addStyleTag({ content: TEXT_SPACING });
    await page.waitForTimeout(150);
    return page;
  };
  /** Elements in scope whose content overflows their own clipped box. */
  const clipped = (page: Page, sel: string) =>
    page.evaluate((s: string) =>
      [...document.querySelectorAll<HTMLElement>(s)]
        .filter((el) => el.getClientRects().length && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1))
        .map((el) => `${el.className}: ${el.scrollWidth}x${el.scrollHeight} in ${el.clientWidth}x${el.clientHeight}`),
    sel);

  it.each(PAGES)('at 320 px with WCAG text spacing, %s keeps its header inside the screen', async (path) => {
    const page = await spaced(path, 320);
    const at = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      menu: Math.round(document.querySelector('.phone-menu__button')!.getBoundingClientRect().right),
      book: Math.round(document.querySelector('.site-header__book')!.getBoundingClientRect().right),
    }));
    expect(at.scroll).toBeLessThanOrEqual(320);
    expect(at.menu).toBeLessThanOrEqual(320);
    expect(at.book).toBeLessThanOrEqual(at.menu);
    await page.close();
  });

  it.each([
    [1024, false],
    [1024, true],
    [1440, false],
  ])('at %i px the header\'s parts stand apart in one line inside the screen (WCAG text spacing: %s)', async (width, spacing) => {
    const page = spacing ? await spaced('/', width) : await browser.newPage();
    if (!spacing) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${origin}/`);
    }
    const parts = await page.evaluate(() =>
      ['.site-header__lockup', '.site-header__nav', '.site-header__marks', '.site-header__book'].map((sel) => {
        const r = document.querySelector(sel)!.getBoundingClientRect();
        return { left: r.left, right: r.right, height: r.height };
      }));
    for (let i = 1; i < parts.length; i++) expect(parts[i].left - parts[i - 1].right, `part ${i}`).toBeGreaterThanOrEqual(8);
    expect(parts[3].right).toBeLessThanOrEqual(width - 16);
    // the page links stand in the middle of the screen (ruling 140)
    if (!spacing) expect(Math.abs((parts[1].left + parts[1].right) / 2 - width / 2)).toBeLessThanOrEqual(0.5);
    for (const part of parts) expect(part.height).toBeLessThanOrEqual(36);
    await page.close();
  });

  it('below 1024 px the marks leave the bar for the menu', async () => {
    const page = await browser.newPage();
    await page.setViewportSize({ width: 1023, height: 900 });
    await page.goto(`${origin}/`);
    expect(await page.locator('.site-header__marks').isVisible()).toBe(false);
    await page.close();
  });

  it('at 320 px with WCAG text spacing, every Experience filter cell shows its whole label and count', async () => {
    const page = await spaced('/experience', 320);
    // each label and count inside its own cell, and the cells inside the screen
    const outside = await page.evaluate(() =>
      [...document.querySelectorAll('[data-rows-filter] .xp-filter__cell:not(.xp-filter__cell--copy)')].flatMap((cell) => {
        const c = cell.getBoundingClientRect();
        return [...cell.querySelectorAll('.xp-filter__label, .xp-filter__count')]
          .filter((el) => {
            const r = el.getBoundingClientRect();
            return r.left < c.left - 0.5 || r.right > c.right + 0.5 || r.top < c.top - 0.5 || r.bottom > c.bottom + 0.5 || c.right > window.innerWidth;
          })
          .map((el) => el.textContent?.trim());
      }),
    );
    expect(outside).toEqual([]);
    await page.close();
  });

  it.each([320, 390, 1024, 1440])('at %i px at the drawn spacing, every Experience filter label sits on one line', async (width) => {
    const page = await browser.newPage();
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${origin}/experience`);
    const heights = await page.$$eval('.xp-filter__cells > .xp-filter__cell .xp-filter__label', (els: Element[]) =>
      els.map((el) => Math.round(el.getBoundingClientRect().height)),
    );
    expect(heights).toEqual([18, 18, 18, 18, 18, 18]);
    await page.close();
  });

  /* The sweep (after the round-5 scorer's script): every text line a visitor sees (outside aria-hidden pictures, in the
     reduced-motion stills) that the spacing overrides newly cut by a clipping box, push off the screen, or print over
     another line. Lines already so at the drawn spacing are the design's own (a crop, a marquee) and are left out. */
  const textScan = () => {
    const shown = (el: Element) => {
      for (let a: Element | null = el; a; a = a.parentElement) {
        const st = getComputedStyle(a);
        if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) === 0) return false;
        // visually hidden until focused (the skip link): clipped to nothing
        if (/inset\(50%/.test(st.clipPath)) return false;
        if (a.hasAttribute('inert') || a.getAttribute('aria-hidden') === 'true' || a.classList.contains('sr-only') || a.hasAttribute('hidden')) return false;
        if (a.tagName === 'DIALOG' && !(a as HTMLDialogElement).open) return false;
      }
      return true;
    };
    const name = (el: Element) => `${el.tagName.toLowerCase()}.${String((el as HTMLElement).className).split(' ')[0]}`;
    const lines: { el: Element; name: string; text: string; l: number; r: number; t: number; b: number }[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const n = walker.currentNode;
      const el = n.parentElement;
      if (!n.textContent?.trim() || !el || el.closest('svg') || !shown(el)) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      for (const b of range.getClientRects())
        if (b.width >= 2 && b.height >= 2)
          lines.push({ el, name: name(el), text: n.textContent.trim().slice(0, 26), l: b.left, r: b.right, t: b.top + scrollY, b: b.bottom + scrollY });
    }
    const out: string[] = [];
    for (const ln of lines) {
      for (let a: Element | null = ln.el; a && a !== document.body; a = a.parentElement) {
        const st = getComputedStyle(a);
        const cx = /(hidden|clip)/.test(st.overflowX);
        const cy = /(hidden|clip)/.test(st.overflowY);
        if (!cx && !cy) continue;
        const ab = a.getBoundingClientRect();
        const lead = (ln.b - ln.t) * 0.17; // the half-leading around the glyphs at line height 1.5
        const dx = cx ? Math.max(ab.left - ln.l, ln.r - ab.right) : 0;
        const dy = cy ? Math.max(ab.top + scrollY - (ln.t + lead), ln.b - lead - (ab.bottom + scrollY)) : 0;
        if (dx > 2 || dy > 2) {
          out.push(`CUT ${ln.name} "${ln.text}" by ${name(a)}`);
          break;
        }
      }
      if (ln.r > document.documentElement.clientWidth + 2 || ln.l < -2) out.push(`OFFSCREEN ${ln.name} "${ln.text}"`);
    }
    const sorted = lines.slice().sort((a, b) => a.t - b.t);
    for (let i = 0; i < sorted.length; i++)
      for (let j = i + 1; j < sorted.length && sorted[j].t < sorted[i].b; j++) {
        const a = sorted[i];
        const b = sorted[j];
        if (a.el === b.el || a.el.contains(b.el) || b.el.contains(a.el)) continue;
        const lead = Math.min(a.b - a.t, b.b - b.t) * 0.17;
        const ox = Math.min(a.r, b.r) - Math.max(a.l, b.l);
        const oy = Math.min(a.b, b.b) - Math.max(a.t, b.t) - 2 * lead;
        if (ox > 3 && oy > 3) out.push(`OVERLAP ${a.name} "${a.text}" x ${b.name} "${b.text}"`);
      }
    return [...new Set(out)];
  };
  it.each([320, 390, 1024, 1440])('at %i px WCAG text spacing cuts, pushes off or overprints no text on any page', async (width) => {
    const context = await browser.newContext({
      viewport: { width, height: 900 },
      reducedMotion: 'reduce',
      bypassCSP: true,
      hasTouch: width < 1024,
    });
    const found: string[] = [];
    for (const path of [...PAGES, '/legal', '/privacy', '/cookies', '/404.html']) {
      const page = await context.newPage();
      await page.goto(`${origin}${path}`, { waitUntil: 'load' });
      await page.waitForTimeout(400);
      const before = new Set(await page.evaluate(textScan));
      await page.addStyleTag({ content: TEXT_SPACING });
      await page.waitForTimeout(300);
      for (const line of await page.evaluate(textScan)) if (!before.has(line)) found.push(`${path}: ${line}`);
      await page.close();
    }
    await context.close();
    expect(found).toEqual([]);
  }, 120000);

  it.each(['/', '/contact', '/collaboration'])('at 390 px with WCAG text spacing, the close on %s shows its whole typed word', async (path) => {
    const page = await spaced(path, 390);
    const fit = await page.evaluate(() => {
      const close = document.querySelector('[data-close]')!;
      close.scrollIntoView({ block: 'center' });
      const band = close.querySelector('.close__band')!.getBoundingClientRect();
      const word = close.querySelector('[data-close-word]')!.getBoundingClientRect();
      return { left: word.left >= band.left - 0.5, right: word.right <= band.right + 0.5 };
    });
    expect(fit).toEqual({ left: true, right: true });
    await page.close();
  });

  it.each([1024, 1440])('at %i px with WCAG text spacing, every Home project keeps its link inside its own cell', async (width) => {
    const page = await spaced('/', width);
    const outside = await page.evaluate(() =>
      [...document.querySelectorAll('.home-work__cell, .home-work__system')]
        .filter((cell) => {
          const c = cell.getBoundingClientRect();
          const link = cell.querySelector('.home-work__link, .home-work__see')!.getBoundingClientRect();
          return link.bottom > c.bottom + 0.5 || link.top < c.top - 0.5;
        })
        .map((cell) => cell.querySelector('.home-work__name')?.textContent?.trim()),
    );
    expect(outside).toEqual([]);
    await page.close();
  });

  it('at 390 px with WCAG text spacing and the longest tone, "Draft my message" shows whole', async () => {
    const page = await spaced('/contact', 390);
    await page.evaluate(() => document.querySelector('#contact-message')?.scrollIntoView({ block: 'center' }));
    await page.waitForFunction(() => document.querySelector('.contact-send button')?.getAttribute('type') === 'submit');
    await page.click('#contact-message');
    await page.keyboard.type('audit of our iOS SKAdNetwork setup, free next month?');
    await page.waitForSelector('.drafter__unit[data-shown]');
    await page.click('.drafter__tone');
    await page.click('[role="menuitemradio"]:has-text("Friendly & Casual")');
    await page.waitForFunction(() => document.querySelector('.drafter__tone')?.getAttribute('aria-label')?.includes('Friendly'));
    const seen = await page.evaluate(() => {
      const action = document.querySelector('.drafter__action:not(.drafter__action--undo)')!.getBoundingClientRect();
      const label = document.querySelector('.drafter__labels > span:not(.is-off)')!.getBoundingClientRect();
      const bar = document.querySelector('.drafter__bar')!;
      const shown = bar.getBoundingClientRect();
      return {
        inAction: label.left >= action.left - 0.5 && label.right <= action.right + 0.5 && label.bottom <= action.bottom + 0.5,
        // the bar clips what leaves it: the label and its button stay inside the bar's box
        inBar: label.right <= shown.right + 0.5 && action.right <= shown.right + 0.5 && label.bottom <= shown.bottom + 0.5,
        barClips: bar.scrollHeight > bar.clientHeight + 1 || bar.scrollWidth > bar.clientWidth + 1,
      };
    });
    expect(seen).toEqual({ inAction: true, inBar: true, barClips: false });
    await page.close();
  });

  it.each([1024, 1440])('at %i px with WCAG text spacing, the Contact drafter bar shows its whole hint', async (width) => {
    const page = await spaced('/contact', width);
    await page.evaluate(() => document.querySelector('#contact-message')?.scrollIntoView({ block: 'center' }));
    await page.waitForFunction(() => document.querySelector('.contact-send button')?.getAttribute('type') === 'submit');
    expect(await clipped(page, '.drafter__bar')).toEqual([]);
    await page.close();
  });

  it('a phone menu opened before its script arrives is held like any other: page out of reach, focus inside, state said', async () => {
    const page = await browser.newPage();
    await page.setViewportSize({ width: 390, height: 844 });
    let release!: () => void;
    const gate = new Promise<void>((done) => (release = done));
    await page.route('**/_astro/PhoneMenu*.js', async (route: { continue(): Promise<void> }) => {
      await gate;
      await route.continue();
    });
    // module scripts hold DOMContentLoaded back, so the page is taken as soon as the button is drawn
    await page.goto(`${origin}/blog`, { waitUntil: 'commit' });
    await page.waitForSelector('[data-phone-menu-button]');
    // the button opens the panel without the script (popovertarget)
    await page.click('[data-phone-menu-button]');
    expect(await page.evaluate(() => document.getElementById('phone-menu')!.matches(':popover-open'))).toBe(true);
    release();
    await page.waitForFunction(() => document.querySelector('[data-phone-menu-button]')!.getAttribute('aria-expanded') === 'true');
    expect(await page.evaluate(() => !!document.activeElement?.closest('#phone-menu'))).toBe(true);
    expect(await page.evaluate(() => (document.getElementById('content') as HTMLElement).inert)).toBe(true);
    await page.close();
  });

  it('a phone menu opened before its script arrives, the screen turned to a desktop width since, closes and holds nothing', async () => {
    const page = await browser.newPage();
    await page.setViewportSize({ width: 768, height: 1024 });
    let release!: () => void;
    const gate = new Promise<void>((done) => (release = done));
    await page.route('**/_astro/PhoneMenu*.js', async (route: { continue(): Promise<void> }) => {
      await gate;
      await route.continue();
    });
    await page.goto(`${origin}/projects`, { waitUntil: 'commit' });
    await page.waitForSelector('[data-phone-menu-button]');
    await page.click('[data-phone-menu-button]');
    await page.setViewportSize({ width: 1024, height: 768 });
    release();
    await page.waitForFunction(() => !document.getElementById('phone-menu')!.matches(':popover-open'), null, { timeout: 5000 });
    expect(await page.evaluate(() => [...document.body.children].filter((el) => (el as HTMLElement).inert).length)).toBe(0);
    await page.close();
  });

  /** A phone page whose menu script is held back until `release` is called, with the menu opened from the keyboard. */
  async function menuBeforeScript(path: string) {
    const page = await browser.newPage();
    await page.setViewportSize({ width: 390, height: 844 });
    let release!: () => void;
    const gate = new Promise<void>((done) => (release = done));
    await page.route('**/_astro/PhoneMenu*.js', async (route: { continue(): Promise<void> }) => {
      await gate;
      await route.continue();
    });
    await page.goto(`${origin}${path}`, { waitUntil: 'commit' });
    await page.waitForSelector('[data-phone-menu-button]');
    await page.focus('[data-phone-menu-button]');
    await page.keyboard.press('Enter');
    expect(await page.evaluate(() => document.getElementById('phone-menu')!.matches(':popover-open'))).toBe(true);
    return { page, release };
  }

  it('while the phone menu script is still loading, Tab through the open menu never reaches the page behind the veil', async () => {
    const { page, release } = await menuBeforeScript('/projects');
    const behind: string[] = [];
    for (let i = 0; i < 14; i++) {
      await page.keyboard.press('Tab');
      const at = await page.evaluate(() => (document.activeElement?.closest('#content, footer, .skip-link') ? document.activeElement.outerHTML.slice(0, 80) : ''));
      if (at) behind.push(at);
    }
    expect(behind).toEqual([]);
    // once the script has arrived it holds the page itself (inert), and the page shows again behind the veil
    release();
    await page.waitForFunction(() => document.querySelector('[data-phone-menu-root]')!.hasAttribute('data-ready'));
    expect(await page.evaluate(() => (document.getElementById('content') as HTMLElement).inert)).toBe(true);
    expect(await page.evaluate(() => getComputedStyle(document.getElementById('content')!).visibility)).toBe('visible');
    await page.close();
  });

  it('a link reached in the menu before its script arrives keeps focus when the script does', async () => {
    const { page, release } = await menuBeforeScript('/projects');
    for (let i = 0; i < 3; i++) await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.activeElement?.getAttribute('href'))).toBe('/collaboration');
    release();
    await page.waitForFunction(() => document.querySelector('[data-phone-menu-button]')!.getAttribute('aria-expanded') === 'true');
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => document.activeElement?.getAttribute('href'))).toBe('/collaboration');
    await page.close();
  });

  it('with scripting off, Tab through the open phone menu never reaches the page behind the veil', async () => {
    const page = await (browser as unknown as { newPage(o: object): Promise<Page> }).newPage({ viewport: { width: 390, height: 844 }, javaScriptEnabled: false });
    await page.goto(`${origin}/blog`);
    await page.click('[data-phone-menu-button]');
    expect(await page.evaluate(() => document.getElementById('phone-menu')!.matches(':popover-open'))).toBe(true);
    const behind: string[] = [];
    for (let i = 0; i < 14; i++) {
      await page.keyboard.press('Tab');
      const at = await page.evaluate(() => (document.activeElement?.closest('#content, footer, .skip-link') ? document.activeElement.textContent?.trim() ?? '?' : ''));
      if (at) behind.push(at);
    }
    expect(behind).toEqual([]);
    await page.close();
  });

  it('with scripting off, the menu button reads expanded while its panel is open (round 19)', async () => {
    const page = await (browser as unknown as { newPage(o: object): Promise<Page> }).newPage({ viewport: { width: 390, height: 844 }, javaScriptEnabled: false });
    await page.goto(`${origin}/blog`);
    /* The browser names a popover button's state from the popover. Firefox and WebKit let an aria-expanded in the
       markup win over it, so a fixed "false" said closed while the menu was open; Chromium's tree prefers the popover,
       so it alone would not show that fault, and the open state is read from it while the attribute must be absent. */
    const cdp = await page.context().newCDPSession(page);
    const state = async () => {
      const { result } = await cdp.send('Runtime.evaluate', { expression: 'document' });
      const { nodes } = await cdp.send('Accessibility.queryAXTree', { objectId: result.objectId, accessibleName: 'Menu', role: 'button' });
      return (nodes[0]?.properties ?? []).find((p: { name: string }) => p.name === 'expanded')?.value.value;
    };
    const attribute = () => page.locator('[data-phone-menu-button]').getAttribute('aria-expanded');
    expect(await state()).toBe(false);
    await page.click('[data-phone-menu-button]');
    expect(await page.evaluate(() => document.getElementById('phone-menu')!.matches(':popover-open'))).toBe(true);
    expect(await state()).toBe(true);
    expect(await attribute()).toBeNull();
    await page.close();
  });

  it('with scripting off, a phone menu left open as the screen turns to a desktop width hides nothing', async () => {
    const page = await (browser as unknown as { newPage(o: object): Promise<Page> }).newPage({ viewport: { width: 768, height: 1024 }, javaScriptEnabled: false });
    await page.goto(`${origin}/projects`);
    await page.click('[data-phone-menu-button]');
    expect(await page.evaluate(() => document.getElementById('phone-menu')!.matches(':popover-open'))).toBe(true);
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.waitForTimeout(100);
    expect(await page.evaluate(() => ['main', 'footer'].map((s) => getComputedStyle(document.querySelector(s)!).visibility))).toEqual(['visible', 'visible']);
    await page.close();
  });

  it.each([
    ['narrowed from 1440 to 320 px', 1440, false],
    ['given WCAG text spacing at 390 px', 390, true],
  ])('a Message field already holding text, %s, keeps every line in reach', async (_case, width, spacing) => {
    const page = await (browser as unknown as { newPage(o: object): Promise<Page> }).newPage({ viewport: { width, height: 900 }, bypassCSP: true });
    await page.goto(`${origin}/contact`);
    await page.evaluate(() => document.querySelector('#contact-message')?.scrollIntoView({ block: 'center' }));
    await page.waitForFunction(() => document.querySelector('.contact-form')?.hasAttribute('data-ready'));
    // lines long enough to wrap, so the field's height depends on its width and on the text's spacing
    const lines = spacing ? 4 : 5;
    const line = (i: number) => `Line ${i + 1}: we would like an audit of our iOS SKAdNetwork setup and its reporting.`;
    await page.fill('#contact-message', Array.from({ length: lines }, (_, i) => line(i)).join('\n'));
    await page.waitForTimeout(100);
    if (spacing) await page.addStyleTag({ content: TEXT_SPACING });
    else await page.setViewportSize({ width: 320, height: 900 });
    await page.waitForTimeout(300);
    const seen = await page.evaluate(() => {
      const field = document.querySelector<HTMLTextAreaElement>('#contact-message')!;
      const out = field.scrollHeight > field.clientHeight + 1;
      return { hidden: out && getComputedStyle(field).overflowY !== 'auto', grown: field.clientHeight >= Math.min(field.scrollHeight, 318) };
    });
    expect(seen).toEqual({ hidden: false, grown: true });
    await page.close();
  });

  // the phone index sheet: the page holds still under it, focus comes back to the chevron, a short drag does not eat the
  // next tap, and under reduced motion nothing slides
  it.each(['/experience', '/projects', '/collaboration'])('at 390 px the index sheet on %s takes no key once Escape starts its exit', async (path) => {
    const page = await browser.newPage();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${origin}${path}`);
    await page.evaluate(() => window.scrollBy(0, 1600));
    await page.waitForFunction(() => document.querySelector('[data-rows-bar]')?.hasAttribute('data-shown'));
    await page.focus('[data-rows-sheet-open]');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelector<HTMLDialogElement>('[data-rows-sheet]')!.open);
    await page.waitForTimeout(400);
    const hash = await page.evaluate(() => location.hash);
    // record whether focus ever stands inside the sheet once its exit has begun
    await page.evaluate(() => {
      const w = window as unknown as { inside: string[] };
      w.inside = [];
      document.addEventListener('focusin', (e) => {
        const sheet = document.querySelector('[data-rows-sheet]')!;
        if (sheet.hasAttribute('data-closing') && sheet.contains(e.target as Node)) w.inside.push((e.target as HTMLElement).textContent?.trim() ?? '');
      });
    });
    // the exit is held at its first frame while the keys arrive, so they land during it however slow the machine is
    // (Sol, round 27: a key after a 200 ms exit reached the chevron and opened the sheet again), then it runs on
    await page.evaluate(() => {
      const w = window as unknown as { held: Animation[] };
      w.held = [];
      const animate = Element.prototype.animate;
      Element.prototype.animate = function (this: Element, ...args: Parameters<Element['animate']>) {
        const run = animate.apply(this, args);
        if (this.matches('[data-rows-sheet]')) {
          run.pause();
          w.held.push(run);
        }
        return run;
      };
    });
    await page.keyboard.press('Escape');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    expect(await page.evaluate(() => (window as unknown as { held: Animation[] }).held.length)).toBe(1);
    expect(await page.evaluate(() => document.querySelector<HTMLDialogElement>('[data-rows-sheet]')!.open)).toBe(true);
    await page.evaluate(() => (window as unknown as { held: Animation[] }).held.forEach((run) => run.play()));
    await expect.poll(() => page.evaluate(() => document.querySelector<HTMLDialogElement>('[data-rows-sheet]')!.open)).toBe(false);
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => (window as unknown as { inside: string[] }).inside)).toEqual([]);
    expect(await page.evaluate(() => location.hash)).toBe(hash);
    expect(await page.evaluate(() => document.activeElement?.hasAttribute('data-rows-sheet-open'))).toBe(true);
    await page.close();
  });

  // Sol and Astra, round 31: under reduced motion "every scroll is an instant jump" (the XIa notes); switched on while a
  // jump through the index glides, the page lands on the row at once
  it.each(['/experience', '/projects'])('at 1440 px on %s, reduced motion switched on during an index jump lands it at once', async (path) => {
    const page = await browser.newPage();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${origin}${path}`);
    await page.waitForTimeout(300);
    const id: string = await page.evaluate(() => {
      const links = [...document.querySelectorAll<HTMLAnchorElement>('[data-rows-index] a[href^="#"]')].filter((a) => a.offsetParent);
      const last = links[links.length - 1];
      last.click();
      return decodeURIComponent(last.hash.slice(1));
    });
    await page.waitForTimeout(75);
    const moving: number = await page.evaluate(() => scrollY);
    await calm(page);
    const landed: number = await page.evaluate(() => scrollY);
    await page.waitForTimeout(500);
    expect(moving).toBeGreaterThan(0);
    // nothing more moves once the preference has arrived, and the page stands where the row lands
    expect(await page.evaluate(() => scrollY)).toBe(landed);
    // where the same jump lands with reduced motion on from the start
    const still = await browser.newPage();
    await still.setViewportSize({ width: 1440, height: 900 });
    await still.emulateMedia({ reducedMotion: 'reduce' });
    await still.goto(`${origin}${path}`);
    await still.waitForTimeout(300);
    await still.evaluate((id: string) => document.querySelector<HTMLAnchorElement>(`[data-rows-index] a[href="#${CSS.escape(id)}"]`)!.click(), id);
    await still.waitForTimeout(300);
    expect(Math.abs(landed - (await still.evaluate(() => scrollY)))).toBeLessThan(2);
    await still.close();
    await page.close();
  }, 30000);

  // Sol, round 32: an earlier wheel scroll's scrollend, arriving once the jump had begun, let it glide on
  it.each(['/experience', '/projects'])('at 1440 px on %s, a jump begun right after a wheel scroll lands at once too', async (path) => {
    const page = await browser.newPage();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${origin}${path}`);
    await page.waitForTimeout(300);
    await page.mouse.move(900, 450);
    await page.mouse.wheel(0, 200);
    await page.evaluate(() => {
      const links = [...document.querySelectorAll<HTMLAnchorElement>('[data-rows-index] a[href^="#"]')].filter((a) => a.offsetParent);
      links[links.length - 1].click();
    });
    await page.waitForTimeout(100);
    await calm(page);
    const landed: number = await page.evaluate(() => scrollY);
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => scrollY)).toBe(landed);
    await page.close();
  }, 30000);

  // Sol and Astra, round 33: Shift pressed during a jump counted as the visitor taking the scroll over
  it.each(['/experience', '/projects'])('at 1440 px on %s, Shift pressed during an index jump does not stop it landing under reduced motion', async (path) => {
    const page = await browser.newPage();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${origin}${path}`);
    await page.waitForTimeout(300);
    await page.evaluate(() => {
      const links = [...document.querySelectorAll<HTMLAnchorElement>('[data-rows-index] a[href^="#"]')].filter((a) => a.offsetParent);
      links[links.length - 1].click();
    });
    await page.waitForTimeout(50);
    await page.keyboard.down('Shift');
    await page.keyboard.up('Shift');
    await page.waitForTimeout(40);
    await calm(page);
    const landed: number = await page.evaluate(() => scrollY);
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => scrollY)).toBe(landed);
    await page.close();
  }, 30000);

  // Astra and Sol, round 34: a press on the page's margin, a sideways wheel and Space held on the row's own button counted
  // as taking the scroll over, though the browser's glide ran on; reduced motion then let it glide up to 2,823 px more
  it.each([
    ['/experience', 'margin'],
    ['/experience', 'sideways'],
    ['/experience', 'space'],
    ['/projects', 'margin'],
    ['/projects', 'sideways'],
    ['/projects', 'space'],
  ] as const)('at 1440 px on %s, an index jump still lands at once under reduced motion after input that does not scroll (%s)', async (path, how) => {
    const page = await browser.newPage();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${origin}${path}`);
    await page.waitForTimeout(300);
    // the last row the index reaches that opens by a button, which the jump gives focus
    const id: string = await page.evaluate(() => {
      const links = [...document.querySelectorAll<HTMLAnchorElement>('[data-rows-index] a[href^="#"]')].filter(
        (a) => a.offsetParent && document.getElementById(decodeURIComponent(a.hash.slice(1)))?.querySelector('[data-rows-toggle]'),
      );
      const last = links[links.length - 1];
      last.click();
      return decodeURIComponent(last.hash.slice(1));
    });
    await page.waitForTimeout(50);
    if (how === 'margin') await page.mouse.click(2, 450);
    else if (how === 'sideways') {
      await page.mouse.move(700, 450);
      await page.mouse.wheel(200, 0);
    } else {
      expect(await page.evaluate(() => document.activeElement?.tagName)).toBe('BUTTON');
      await page.keyboard.down(' ');
    }
    await page.waitForTimeout(40);
    await calm(page);
    const landed: number = await page.evaluate(() => scrollY);
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => scrollY)).toBe(landed);
    // where the same jump lands with reduced motion on from the start
    const still = await browser.newPage();
    await still.setViewportSize({ width: 1440, height: 900 });
    await still.emulateMedia({ reducedMotion: 'reduce' });
    await still.goto(`${origin}${path}`);
    await still.waitForTimeout(300);
    await still.evaluate((id: string) => document.querySelector<HTMLAnchorElement>(`[data-rows-index] a[href="#${CSS.escape(id)}"]`)!.click(), id);
    await still.waitForTimeout(300);
    expect(Math.abs(landed - (await still.evaluate(() => scrollY)))).toBeLessThan(2);
    await still.close();
    await page.close();
  }, 30000);

  // Astra, round 35: a middle-button press on the margin counted as taking the scroll over, though the glide ran on;
  // reduced motion then let it glide 6,515 px more on Collaboration
  it.each(['/experience', '/projects', '/collaboration'])('at 1440 px on %s, an index jump still lands at once under reduced motion after a middle-button press on the margin', async (path) => {
    const page = await browser.newPage();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${origin}${path}`);
    await page.waitForTimeout(300);
    const id: string = await page.evaluate(() => {
      const links = [...document.querySelectorAll<HTMLAnchorElement>('[data-rows-index] a[href^="#"]')].filter((a) => a.offsetParent);
      const last = links[links.length - 1];
      last.click();
      return decodeURIComponent(last.hash.slice(1));
    });
    await page.waitForTimeout(50);
    await page.mouse.click(2, 450, { button: 'middle' });
    await page.waitForTimeout(40);
    await calm(page);
    const landed: number = await page.evaluate(() => scrollY);
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => scrollY)).toBe(landed);
    const still = await browser.newPage();
    await still.setViewportSize({ width: 1440, height: 900 });
    await still.emulateMedia({ reducedMotion: 'reduce' });
    await still.goto(`${origin}${path}`);
    await still.waitForTimeout(300);
    await still.evaluate((id: string) => {
      const links = [...document.querySelectorAll<HTMLAnchorElement>(`[data-rows-index] a[href="#${CSS.escape(id)}"]`)].filter((a) => a.offsetParent);
      links[0].click();
    }, id);
    await still.waitForTimeout(300);
    expect(Math.abs(landed - (await still.evaluate(() => scrollY)))).toBeLessThan(2);
    await still.close();
    await page.close();
  }, 30000);

  // ruling 210: from 1024 px the tab row stays under the header as the page is read, centred on the page's line as the
  // main navigation is; a tab lands its heading under the row, and the row marks the section being read
  it.each([1024, 1440])('at %i px on /collaboration, the tab row is centred, stays under the header and lands each heading clear of it', async (width) => {
    const page = await browser.newPage();
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${origin}/collaboration`);
    await page.waitForTimeout(300);
    const row = () =>
      page.evaluate(() => {
        const list = document.querySelector('.co-index--page .co-index__list')!;
        const links = [...list.querySelectorAll('a')].map((a) => a.getBoundingClientRect());
        const header = document.querySelector('header')!.getBoundingClientRect();
        return {
          centre: Math.round((links[0].left + links[links.length - 1].right) / 2 - innerWidth / 2),
          fits: list.scrollWidth <= list.clientWidth && links.every((r) => Math.round(r.top) === Math.round(links[0].top)),
          below: Math.round(list.getBoundingClientRect().bottom - header.bottom),
          current: document.querySelector('.co-index--page [aria-current="true"]')?.getAttribute('href'),
        };
      });
    // centred at the top of the section too
    expect(Math.abs((await row()).centre)).toBeLessThanOrEqual(1);
    for (const href of ['#data', '#tools', '#ai']) {
      const link = page.locator(`.co-index--page a[href="${href}"]`);
      if (!(await link.count())) continue;
      await link.click();
      await page.waitForTimeout(1600);
      const seen = await row();
      expect(seen.fits).toBe(true);
      expect(Math.abs(seen.centre)).toBeLessThanOrEqual(1);
      // stuck 49 px under the header
      expect(seen.below).toBe(49);
      expect(seen.current).toBe(href);
      const heading = await page.evaluate((id: string) => document.getElementById(id)!.querySelector('h2')!.getBoundingClientRect().top, href.slice(1));
      expect(Math.round(heading)).toBe(64 + 49 + 32);
    }
    await page.close();
  }, 30000);

  // Astra, round 36: a sideways swipe counted as taking the scroll over, so reduced motion let a phone's jump run on
  // (614 to 7,260 px)
  it.each(['/experience', '/collaboration'])('at 390 px on %s, a jump still lands at once under reduced motion after a sideways swipe', async (path) => {
    const context = await (browser as unknown as { newContext(o: object): Promise<{ newPage(): Promise<Page>; newCDPSession(p: Page): Promise<{ send(m: string, o: object): Promise<unknown> }>; close(): Promise<void> }> }).newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
    });
    const page = await context.newPage();
    await page.goto(`${origin}${path}`);
    await page.waitForTimeout(300);
    await page.evaluate(() => {
      const links = [...document.querySelectorAll<HTMLAnchorElement>('[data-rows-index] a[href^="#"]')];
      links[links.length - 1].click();
    });
    await page.waitForTimeout(60);
    const cdp = await context.newCDPSession(page);
    const point = (x: number) => [{ x, y: 360, id: 1 }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point(75) });
    for (let x = 90; x <= 148; x += 15) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: point(x) });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await calm(page);
    const landed: number = await page.evaluate(() => scrollY);
    await page.waitForTimeout(500);
    expect(landed).toBeGreaterThan(0);
    expect(await page.evaluate(() => scrollY)).toBe(landed);
    await context.close();
  }, 30000);

  // ruling 209: Collaboration's tabs answer the mouse with ruling 166's emerald line, as Blog's do; the current tab keeps
  // its ink line
  it('at 1440 px on /collaboration, a tab that is not the current one draws the emerald line under its words on hover', async () => {
    const page = await browser.newPage();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${origin}/collaboration`);
    await page.waitForTimeout(300);
    const tab = page.locator('.co-index--page .co-index__link:not([aria-current="true"])').nth(2);
    const line = () =>
      tab.evaluate((el: Element) => {
        const after = getComputedStyle(el, '::before');
        const box = el.getBoundingClientRect();
        return { content: after.content, opacity: after.opacity, transform: after.transform, height: after.height, width: Math.round(box.width) };
      });
    const before = await line();
    expect(before.opacity).toBe('0');
    await tab.hover();
    await page.waitForTimeout(400);
    const over = await line();
    expect(over.content).toBe('""');
    expect(over.opacity).toBe('1');
    expect(over.transform).toBe('none');
    expect(over.height).toBe('2px');
    // its colour is the hover token, emerald
    expect(await tab.evaluate((el: Element) => getComputedStyle(el, '::before').backgroundColor)).toBe(
      await page.evaluate(() => {
        const probe = document.createElement('i');
        probe.style.color = 'var(--hover)';
        document.body.append(probe);
        const c = getComputedStyle(probe).color;
        probe.remove();
        return c;
      }),
    );
    // the tab keeps the width of its bold label
    expect(over.width).toBe(before.width);
    // the current tab has no hover line of its own
    expect(await page.locator('.co-index--page .co-index__link[aria-current="true"]').first().evaluate((el: Element) => getComputedStyle(el, '::before').content)).toBe('none');
    await page.close();
  }, 30000);

  // Astra, round 34: switched on inside the filter's fade out, reduced motion showed the choice but left the list 455 px
  // above the screen; the change now finishes there, the list's top 24 px under the screen's top
  it.each(['/experience', '/projects'])('at 1440 px on %s, reduced motion switched on inside a filter\'s fade out lands the list on screen', async (path) => {
    const page = await browser.newPage();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${origin}${path}`);
    await page.waitForTimeout(300);
    await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
    await page.waitForTimeout(100);
    const value: string = await page.evaluate(() => {
      const radio = [...document.querySelectorAll<HTMLInputElement>('[data-rows-filter] input[type="radio"]')].find((r) => !r.checked)!;
      radio.click();
      return radio.value;
    });
    await page.waitForTimeout(30);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.waitForTimeout(100);
    expect(await page.evaluate(() => document.querySelector('[data-rows-list]')!.getAnimations().length)).toBe(0);
    expect(await page.evaluate(() => document.querySelector<HTMLInputElement>('[data-rows-filter] input:checked')!.value)).toBe(value);
    expect(Math.abs((await page.evaluate(() => document.querySelector('[data-rows-list]')!.getBoundingClientRect().top)) - 24)).toBeLessThan(2);
    await page.close();
  }, 30000);

  // Fable, round 33: once a jump has arrived, a visitor who scrolls away is not pulled back by reduced motion, even by a
  // scroll the page hears no input for
  it('at 1440 px on /projects, reduced motion switched on after a jump has arrived and the page was scrolled away moves nothing', async () => {
    const page = await browser.newPage();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${origin}/projects`);
    await page.waitForTimeout(300);
    await page.evaluate(() => {
      const links = [...document.querySelectorAll<HTMLAnchorElement>('[data-rows-index] a[href^="#"]')].filter((a) => a.offsetParent);
      links[links.length - 1].click();
    });
    await page.waitForTimeout(1500);
    await page.evaluate(() => window.scrollBy({ top: -600, behavior: 'instant' }));
    await page.waitForTimeout(300);
    const away: number = await page.evaluate(() => scrollY);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => scrollY)).toBe(away);
    await page.close();
  }, 30000);

  // Astra, round 33: printed inside a filter's fade, the list printed blank
  it.each(['/experience', '/projects'])('at 1440 px the list on %s printed inside a filter\'s fade prints at full strength', async (path) => {
    const page = await browser.newPage();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${origin}${path}`);
    await page.waitForTimeout(300);
    await page.evaluate(() => [...document.querySelectorAll<HTMLInputElement>('[data-rows-filter] input[type="radio"]')].find((r) => !r.checked)!.click());
    await page.waitForTimeout(30);
    await page.evaluate(() => document.querySelector('[data-rows-list]')!.getAnimations().forEach((a) => (a.pause(), (a.currentTime = 80))));
    expect(Number(await page.evaluate(() => getComputedStyle(document.querySelector('[data-rows-list]')!).opacity))).toBeLessThan(0.5);
    await page.emulateMedia({ media: 'print' });
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('[data-rows-list]')!).opacity)).toBe('1');
    await page.close();
  }, 30000);

  // Neon, round 32: the filter's way back up to the list glided on once reduced motion was switched on
  it.each(['/experience', '/projects'])('at 1440 px on %s, reduced motion switched on while a filter scrolls back to the list lands it at once', async (path) => {
    const page = await browser.newPage();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${origin}${path}`);
    await page.waitForTimeout(300);
    await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
    await page.waitForTimeout(100);
    await page.evaluate(() => {
      const radios = [...document.querySelectorAll<HTMLInputElement>('[data-rows-filter] input[type="radio"]')];
      radios.find((r) => !r.checked)!.click();
    });
    // the 100 ms fade out, then the glide begins
    await page.waitForTimeout(220);
    await calm(page);
    const landed: number = await page.evaluate(() => scrollY);
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => scrollY)).toBe(landed);
    // the list's top 24 px under the screen's top, where the glide was going
    expect(Math.abs((await page.evaluate(() => document.querySelector('[data-rows-list]')!.getBoundingClientRect().top)) - 24)).toBeLessThan(2);
    await page.close();
  }, 30000);

  // Astra, round 32: print opens every row and hides the index (plan U5); the open phone menu printed over the page
  it.each([true, false])('at 390 px the open phone menu stays off the printed Experience page (script: %s)', async (script) => {
    const context = await (browser as unknown as { newContext(o: object): Promise<Page> }).newContext({ viewport: { width: 390, height: 844 }, javaScriptEnabled: script });
    const page = await context.newPage();
    await page.goto(`${origin}/experience`);
    await page.evaluate(() => document.querySelector<HTMLElement>('[data-phone-menu-button]')!.click());
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => document.querySelector('[data-phone-menu-panel]')!.matches(':popover-open'))).toBe(true);
    await page.emulateMedia({ media: 'print' });
    const seen = await page.evaluate(() => ({
      panel: getComputedStyle(document.querySelector('[data-phone-menu-panel]')!).display,
      veil: getComputedStyle(document.querySelector('[data-phone-menu-veil]')!).display,
      main: getComputedStyle(document.querySelector('main')!).visibility,
      // the header's menu button, its close cross included (Fable, round 33)
      button: getComputedStyle(document.querySelector('[data-phone-menu-root]')!).display,
    }));
    expect(seen).toEqual({ panel: 'none', veil: 'none', main: 'visible', button: 'none' });
    await context.close();
  }, 30000);

  // Astra, round 32: a row printed while it opened kept its fold's height, clip and fade
  it.each(['/experience', '/projects'])('at 1440 px a row on %s printed while it opens prints whole', async (path) => {
    const page = await browser.newPage();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${origin}${path}`);
    await page.waitForTimeout(300);
    const id: string = await page.evaluate(() => {
      const item = [...document.querySelectorAll<HTMLElement>('[data-rows-item][id]')].find((i) => !i.hasAttribute('data-open') && i.querySelector('[data-rows-toggle]'))!;
      item.scrollIntoView({ block: 'center', behavior: 'instant' });
      item.querySelector<HTMLElement>('[data-rows-toggle]')!.click();
      return item.id;
    });
    // the fold held a few frames in
    await page.waitForTimeout(40);
    await page.evaluate((id: string) => {
      const panel = document.getElementById(id)!.querySelector('[data-rows-panel]')!;
      for (const el of [panel, ...panel.querySelectorAll('*')]) for (const a of el.getAnimations()) (a.pause(), (a.currentTime = 30));
    }, id);
    await page.emulateMedia({ media: 'print' });
    const seen = await page.evaluate((id: string) => {
      const panel = document.getElementById(id)!.querySelector<HTMLElement>('[data-rows-panel]')!;
      return { short: panel.scrollHeight - panel.getBoundingClientRect().height, opacity: getComputedStyle(panel.firstElementChild!).opacity };
    }, id);
    expect(seen.short).toBeLessThan(1);
    expect(seen.opacity).toBe('1');
    await page.close();
  }, 30000);

  // reduced motion shows the close's designed still: the pointer at rest, not on "Book a call" (design inventory M4, M4b)
  it.each(['/', '/experience', '/projects', '/collaboration', '/blog'])('at 390 px under reduced motion the close on %s rests its pointer clear of "Book a call"', async (path) => {
    const page = await browser.newPage();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(`${origin}${path}`);
    await page.evaluate(() => document.querySelector('.close__band')!.scrollIntoView({ block: 'center' }));
    await page.waitForTimeout(300);
    const overlap = await page.evaluate(() => {
      const pointer = document.querySelector('[data-close-pointer] svg')!.getBoundingClientRect();
      const book = document.querySelector('[data-close-actions] .close__button')!.getBoundingClientRect();
      return pointer.right > book.left && pointer.left < book.right && pointer.bottom > book.top && pointer.top < book.bottom;
    });
    expect(overlap).toBe(false);
    await page.close();
  });

  describe.each(['/experience', '/projects'])('the index sheet on %s at 390 px', (path) => {
    const openSheet = async (options: object = {}) => {
      const context = await (browser as unknown as { newContext(o: object): Promise<Page> }).newContext({
        viewport: { width: 390, height: 844 },
        ...options,
      });
      const page = await context.newPage();
      await page.goto(`${origin}${path}`);
      await page.evaluate(() => window.scrollBy(0, document.querySelector<HTMLElement>('[data-rows-list]')!.getBoundingClientRect().top + 400));
      await page.waitForFunction(() => document.querySelector('[data-rows-bar]')!.hasAttribute('data-shown'));
      await page.click('[data-rows-sheet-open]');
      await page.waitForFunction(() => document.querySelector<HTMLDialogElement>('[data-rows-sheet]')!.open);
      await page.waitForTimeout(300);
      return { page, context };
    };
    const isOpen = (page: Page) => page.evaluate(() => document.querySelector<HTMLDialogElement>('[data-rows-sheet]')!.open);

    it('holds the page still under it, and Escape gives focus back to the chevron', async () => {
      const { page, context } = await openSheet();
      const before = await page.evaluate(() => scrollY);
      await page.mouse.move(195, 100);
      await page.mouse.wheel(0, 800);
      await page.waitForTimeout(300);
      expect(await page.evaluate(() => scrollY)).toBe(before);
      await page.keyboard.press('Escape');
      await expect.poll(() => isOpen(page)).toBe(false);
      expect(await page.evaluate(() => document.activeElement?.hasAttribute('data-rows-sheet-open'))).toBe(true);
      await context.close();
    });

    it('closes on a tap of its close cell made while a short drag is still springing back', async () => {
      const { page, context } = await openSheet({ hasTouch: true });
      const grab = await page.locator('[data-rows-sheet-grab]').boundingBox();
      const x = grab.x + 40;
      const y = grab.y + grab.height / 2;
      const cdp = await (context as unknown as { newCDPSession(p: Page): Promise<Page> }).newCDPSession(page);
      const touch = (type: string, dy: number) =>
        cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: y + dy }] });
      const close = await page.locator('[data-rows-sheet-close]').boundingBox();
      const tapAt = { x: close.x + close.width / 2, y: close.y + close.height / 2 };
      await touch('touchStart', 0);
      for (const dy of [4, 8, 12]) await touch('touchMove', dy);
      await touch('touchEnd', 12);
      // the spring-back runs 200 ms; the tap lands inside it
      const springing = await page.evaluate(() => document.querySelector('[data-rows-sheet]')!.getAnimations().length);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [tapAt] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      expect(springing).toBe(1);
      await expect.poll(() => isOpen(page), { timeout: 2000 }).toBe(false);
      await context.close();
    }, 30000);

    // Astra, round 31: print opens every row and hides the index (plan U5), the open sheet and its backdrop too
    it('printed while open, the sheet is not on the page', async () => {
      const { page, context } = await openSheet();
      await page.emulateMedia({ media: 'print' });
      expect(await page.evaluate(() => getComputedStyle(document.querySelector('[data-rows-sheet]')!).display)).toBe('none');
      await context.close();
    }, 30000);

    // Astra, round 30: reduced motion switched on while the sheet slides out or springs back ends the slide at once
    it('reduced motion switched on during its exit closes it at once', async () => {
      const { page, context } = await openSheet();
      await page.keyboard.press('Escape');
      // the exit held at its first frame, the sheet still in place
      await page.evaluate(() => document.querySelector('[data-rows-sheet]')!.getAnimations().forEach((a) => (a.pause(), (a.currentTime = 0))));
      expect(await isOpen(page)).toBe(true);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await expect.poll(() => isOpen(page), { timeout: 1000 }).toBe(false);
      await context.close();
    }, 30000);

    it('reduced motion switched on during a spring-back puts it in place at once', async () => {
      const { page, context } = await openSheet({ hasTouch: true });
      // at rest: its opening slide over
      await page.evaluate(() => Promise.all(document.querySelector('[data-rows-sheet]')!.getAnimations().map((a) => a.finished)));
      const rest: number = await page.evaluate(() => document.querySelector('[data-rows-sheet]')!.getBoundingClientRect().top);
      const grab = await page.locator('[data-rows-sheet-grab]').boundingBox();
      const x = grab.x + 40;
      const y = grab.y + grab.height / 2;
      const cdp = await (context as unknown as { newCDPSession(p: Page): Promise<Page> }).newCDPSession(page);
      const touch = (type: string, dy: number) =>
        cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: y + dy }] });
      await touch('touchStart', 0);
      for (const dy of [10, 20, 30, 40]) await touch('touchMove', dy);
      await page.waitForTimeout(250);
      await touch('touchEnd', 40);
      // the spring-back held at its first frame, 40 px down
      await page.evaluate(() => document.querySelector('[data-rows-sheet]')!.getAnimations().forEach((a) => (a.pause(), (a.currentTime = 0))));
      expect(await page.evaluate(() => document.querySelector('[data-rows-sheet]')!.getBoundingClientRect().top)).toBeGreaterThan(rest + 20);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.waitForTimeout(100);
      const now = await page.evaluate(() => ({
        top: document.querySelector('[data-rows-sheet]')!.getBoundingClientRect().top,
        moving: document.querySelector('[data-rows-sheet]')!.getAnimations().filter((a) => a.playState !== 'finished').length,
      }));
      expect(now.moving).toBe(0);
      expect(Math.abs(now.top - rest)).toBeLessThan(1);
      expect(await isOpen(page)).toBe(true);
      await context.close();
    }, 30000);

    // Astra, round 30: a fade left running from an earlier choice showed its own choice under the one now checked, and a
    // fade began after reduced motion was switched on
    const agrees = (page: Page) =>
      page.evaluate(() => {
        const value = [...document.querySelectorAll<HTMLInputElement>('[data-rows-filter] input[type="radio"]')].find((r) => r.checked)?.value ?? 'all';
        const wrong = [...document.querySelectorAll<HTMLElement>('[data-rows-item][id]')].filter((item) => {
          const shown = value === 'all' || (item.dataset.rowsTags ?? '').split(/\s+/).includes(value);
          return item.hidden === shown;
        });
        return { value, wrong: wrong.map((item) => item.id) };
      });
    const holdFade = (page: Page) =>
      page.evaluate(() => document.querySelector('[data-rows-list]')!.getAnimations().forEach((a) => a.pause()));
    const playFades = (page: Page) =>
      page.evaluate(() => document.querySelector('[data-rows-list]')!.getAnimations().forEach((a) => a.play()));

    it('the filter: reduced motion switched on between two choices leaves the rows of the choice now checked', async () => {
      const page = await browser.newPage();
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`${origin}${path}`);
      await page.focus('[data-rows-filter] input[type="radio"]:checked');
      await page.keyboard.press('ArrowRight');
      await holdFade(page);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.keyboard.press('ArrowRight');
      await playFades(page);
      await page.waitForTimeout(400);
      const seen = await agrees(page);
      expect(seen.value).not.toBe('all');
      expect(seen.wrong).toEqual([]);
      await page.close();
    }, 30000);

    it('the filter: reduced motion switched on during its fade shows the choice at once, with no fade in', async () => {
      const page = await browser.newPage();
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`${origin}${path}`);
      await page.focus('[data-rows-filter] input[type="radio"]:checked');
      await page.keyboard.press('ArrowRight');
      await holdFade(page);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await playFades(page);
      await page.waitForTimeout(150);
      const fades = await page.evaluate(() => document.querySelector('[data-rows-list]')!.getAnimations().length);
      expect(fades).toBe(0);
      expect(await page.evaluate(() => getComputedStyle(document.querySelector('[data-rows-list]')!).opacity)).toBe('1');
      expect((await agrees(page)).wrong).toEqual([]);
      await page.close();
    }, 30000);

    // Fable, round 29: a touch drag ends with no click, so the flag meant for the drag's own click ate the next key press
    it('after a finger\'s short drag springs back, Enter on its close cell closes it at the first press', async () => {
      const { page, context } = await openSheet({ hasTouch: true });
      const grab = await page.locator('[data-rows-sheet-grab]').boundingBox();
      const x = grab.x + 40;
      const y = grab.y + grab.height / 2;
      const cdp = await (context as unknown as { newCDPSession(p: Page): Promise<Page> }).newCDPSession(page);
      const touch = (type: string, dy: number) =>
        cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: y + dy }] });
      // 40 px, past the touch slop, and slow, so it springs back
      await touch('touchStart', 0);
      for (const dy of [10, 20, 30, 40]) await touch('touchMove', dy);
      await page.waitForTimeout(250);
      await touch('touchEnd', 40);
      // the spring-back is over, the sheet open and at rest
      await page.waitForTimeout(400);
      expect(await isOpen(page)).toBe(true);
      await page.focus('[data-rows-sheet-close]');
      await page.keyboard.press('Enter');
      await expect.poll(() => isOpen(page), { timeout: 2000 }).toBe(false);
      await context.close();
    }, 30000);

    it('turned on its side while open, the sheet scrolls by touch when its list no longer fits, and swipes from the grabber', async () => {
      const { page, context } = await openSheet({ hasTouch: true });
      const state = () =>
        page.evaluate(() => {
          const sheet = document.querySelector<HTMLElement>('[data-rows-sheet]')!;
          return { swipeAll: sheet.hasAttribute('data-rows-swipe-all'), touch: getComputedStyle(sheet).touchAction, scrolls: sheet.scrollHeight > sheet.clientHeight };
        });
      await page.setViewportSize({ width: 768, height: 390 });
      await page.waitForTimeout(200);
      expect(await state()).toEqual({ swipeAll: false, touch: expect.not.stringMatching(/^none$/), scrolls: true });
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(200);
      expect((await state()).swipeAll).toBe(!(await state()).scrolls);
      await context.close();
    }, 30000);

    it('closes on the first tap of its close cell after a short drag that springs back, with nothing sliding under reduced motion', async () => {
      const { page, context } = await openSheet({ hasTouch: true, reducedMotion: 'reduce' });
      const grab = await page.locator('[data-rows-sheet-grab]').boundingBox();
      const x = grab.x + 40;
      const y = grab.y + grab.height / 2;
      const cdp = await (context as unknown as { newCDPSession(p: Page): Promise<Page> }).newCDPSession(page);
      const touch = (type: string, dy: number) =>
        cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: y + dy }] });
      await touch('touchStart', 0);
      for (const dy of [5, 10, 15, 20, 25, 30]) {
        await touch('touchMove', dy);
        await page.waitForTimeout(40);
      }
      await touch('touchEnd', 30);
      await page.waitForTimeout(50);
      expect(await isOpen(page)).toBe(true);
      expect(await page.evaluate(() => document.querySelector('[data-rows-sheet]')!.getAnimations().length)).toBe(0);
      await page.tap('[data-rows-sheet-close]');
      await expect.poll(() => isOpen(page)).toBe(false);
      await context.close();
    }, 30000);
  });

  // the popover's toggle event is queued after the click, so the button's state is read until it settles
  const expanded = (page: Page) => () => page.locator('header button[popovertarget]').getAttribute('aria-expanded');

  it('the phone menu opens and closes with its button and Escape, and focus returns to the button', async () => {
    const page = await browser.newPage();
    const errors: string[] = [];
    page.on('console', (m: { type(): string; text(): string }) => m.type() === 'error' && errors.push(m.text()));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${origin}/projects`);
    const button = page.locator('header button[popovertarget]');
    const panel = page.locator('header [popover]');
    expect(await button.isVisible()).toBe(true);
    expect(await button.getAttribute('aria-expanded')).toBe('false');
    await expect.poll(() => panel.isVisible()).toBe(false);

    await button.click();
    await expect.poll(expanded(page)).toBe('true');
    expect(await panel.isVisible()).toBe(true);
    // the layout height: the panel may still be in its opening transition, which draws the rows a hair off 48
    const heights = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('header [popover] li a')].map((a) => a.offsetHeight));
    expect(heights).toEqual([48, 48, 48, 48, 48]);
    // "Book a call" stays in the bar, outside the panel, and in view
    expect(await page.locator('header [popover] a[href^="https://calendar"]').count()).toBe(0);
    expect(await page.locator('header a.site-header__book').isVisible()).toBe(true);

    await page.keyboard.press('Escape');
    await expect.poll(expanded(page)).toBe('false');
    await expect.poll(() => panel.isVisible()).toBe(false);
    expect(await page.evaluate(() => document.activeElement?.matches('header button[popovertarget]'))).toBe(true);

    // with focus inside the panel, Escape still hands focus back to the button
    await button.click();
    await expect.poll(expanded(page)).toBe('true');
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.activeElement?.closest('[popover]') !== null)).toBe(true);
    await page.keyboard.press('Escape');
    await expect.poll(expanded(page)).toBe('false');
    expect(await page.evaluate(() => document.activeElement?.matches('header button[popovertarget]'))).toBe(true);

    // and the button closes it as well
    await button.click();
    await expect.poll(expanded(page)).toBe('true');
    await button.click();
    await expect.poll(expanded(page)).toBe('false');
    await expect.poll(() => panel.isVisible()).toBe(false);
    expect(errors).toEqual([]);
  });

  it('a tap on a link in the phone menu closes it', async () => {
    const page = await browser.newPage();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${origin}/projects`);
    await page.locator('header button[popovertarget]').click();
    await expect.poll(expanded(page)).toBe('true');
    // hold the page where it is, so a closed menu is the tap's doing and not a new page's
    await page.evaluate(() => document.addEventListener('click', (e) => e.preventDefault()));
    await page.locator('header [popover] a[href="/blog"]').click();
    await expect.poll(expanded(page)).toBe('false');
    await expect.poll(() => page.locator('header [popover]').isVisible()).toBe(false);
  });

  // the desktop column is 1024 px but never closer than 16 px to the screen's edges, so at a 1024 px screen it is 992
  it.each([320, 390, 1024, 1040, 1440])('at %i px no page scrolls sideways and every word sits 16 px or more from the edges', async (width) => {
    const page = await browser.newPage();
    await page.setViewportSize({ width, height: 900 });
    for (const path of PAGES) {
      await page.goto(`${origin}${path}`);
      const m = await page.evaluate(() => {
        const W = document.documentElement.clientWidth;
        let left = Infinity;
        let right = Infinity;
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
          const node = walker.currentNode;
          const el = node.parentElement;
          if (!node.textContent?.trim() || !el || el.closest('[inert], [aria-hidden="true"], .skip-link')) continue;
          // text a visitor sees: not in a 1 px visually hidden box, not hidden by style
          let shown = getComputedStyle(el).visibility !== 'hidden';
          for (let a: Element | null = el; a && shown; a = a.parentElement) if (a.getBoundingClientRect().width <= 1) shown = false;
          if (!shown) continue;
          const range = document.createRange();
          range.selectNodeContents(node);
          for (const r of range.getClientRects()) {
            if (r.width < 1) continue;
            left = Math.min(left, r.left);
            right = Math.min(right, W - r.right);
          }
        }
        return { scroll: document.documentElement.scrollWidth - W, left: Math.round(left), right: Math.round(right) };
      });
      expect(m.scroll, `${path} at ${width}`).toBe(0);
      expect(m.left, `${path} at ${width}`).toBeGreaterThanOrEqual(16);
      expect(m.right, `${path} at ${width}`).toBeGreaterThanOrEqual(16);
    }
    await page.close();
  }, 60000);

  /** The targets inside `scope` that take less than 44 px of the finger either way, as "tag.class "name" WxH". */
  const smallTargets = (page: Page, scope = 'body') =>
    page.evaluate((scope: string) => {
      const out: string[] = [];
      // the controls, and the hero pictures' pointer targets (a click on one opens its row) where they take the pointer
      const targets = [...document.querySelectorAll<HTMLElement>(`${scope} :is(a[href], button, input, select, textarea, summary, [data-rows-target])`)].filter((el) => {
        if (el.closest('[inert], [hidden], #contact-website, .cs-cells')) return false;
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden' || cs.pointerEvents === 'none') return false;
        const box = el.getBoundingClientRect();
        if (box.width <= 1 || box.height <= 1) return false;
        const text = el.parentElement?.textContent?.trim().length ?? 0;
        return !(cs.display === 'inline' && text > (el.textContent?.trim().length ?? 0) + 2);
      });
      for (const el of targets) {
        el.scrollIntoView({ block: 'center', inline: 'center' });
        const box = el.getBoundingClientRect();
        const cx = box.left + box.width / 2;
        const cy = box.top + box.height / 2;
        const inside = (x: number, y: number) => {
          const hit = document.elementFromPoint(x, y);
          return !!hit && (hit === el || el.contains(hit));
        };
        const reach = (dx: number, dy: number) => {
          let n = 0;
          while (n < 30 && inside(cx + dx * (n + 1), cy + dy * (n + 1))) n++;
          return n;
        };
        // a picture's target lying under another part of the picture (a desktop folder under an open window) takes
        // no finger at all while it is covered
        if (el.matches('[data-rows-target]') && !inside(cx, cy)) continue;
        const h = reach(0, -1) + reach(0, 1) + 1;
        const w = reach(-1, 0) + reach(1, 0) + 1;
        if (h < 43.5 || w < 43.5) out.push(`${el.tagName.toLowerCase()}.${el.className} "${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 24)}" ${w}x${h}`);
      }
      return out;
    }, scope);

  // the scorecard's 44 px targets on the phone, measured where a finger lands (elementFromPoint), not by the box drawn.
  // Exempt: links inside running text (WCAG 2.5.8's inline exception), the contact form's hidden bot trap, and the
  // Collaboration window's three cells, side by side at 28 px (the close below carries the same links at 44 px).
  it.each(PAGES)('at 390 px every target on %s takes 44 px or more to the finger', async (path) => {
    const page = await browser.newPage();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(`${origin}${path}`);
    const small = await smallTargets(page);
    expect(small).toEqual([]);
    await page.close();
  }, 60000);

  // the same 44 px inside what opens: every row's panel, and the phone index sheet
  it.each(['/experience', '/projects'])('at 390 px every target in the open rows and the index sheet of %s takes 44 px', async (path) => {
    const page = await browser.newPage();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(`${origin}${path}`);
    await page.evaluate(() => {
      for (const toggle of document.querySelectorAll<HTMLButtonElement>('[data-rows-toggle][aria-expanded="false"]')) toggle.click();
    });
    expect(await smallTargets(page, '[data-rows-list]')).toEqual([]);
    // the list's top at the screen's top: well inside the list, where the index bar shows
    await page.evaluate(() => window.scrollBy(0, document.querySelector<HTMLElement>('[data-rows-list]')!.getBoundingClientRect().top));
    await page.click('[data-rows-sheet-open]');
    await page.waitForFunction(() => document.querySelector<HTMLDialogElement>('[data-rows-sheet]')!.open);
    expect(await smallTargets(page, '[data-rows-sheet]')).toEqual([]);
    await page.close();
  }, 60000);

  it.each([
    [390, 56],
    [1440, 64],
  ])('at %i px the header stays at the top of the screen (%i px tall) while the page scrolls under it', async (width, height) => {
    const page = await browser.newPage();
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${origin}/experience`);
    await page.evaluate(() => window.scrollTo(0, 2400));
    await page.waitForTimeout(100);
    const box = await page.evaluate(() => {
      const r = document.querySelector('.site-header')!.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return { top: Math.round(r.top), height: Math.round(r.height), onTop: !!hit?.closest('.site-header') };
    });
    expect(box).toEqual({ top: 0, height, onTop: true });
    await page.close();
  });

  it("the close's \"Book a call\" carries the emerald ring the drawing gives it", async () => {
    const page = await browser.newPage();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${origin}/experience`);
    const ring = await page.evaluate(() => {
      const cs = getComputedStyle(document.querySelector('.close__button:not(.close__button--ghost)')!);
      return `${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineColor} ${cs.outlineOffset}`;
    });
    expect(ring).toBe('solid 2px rgb(0, 122, 85) 4px');
    await page.close();
  });

  it('at 1440 the links sit in the bar and the menu button is gone', async () => {
    const page = await browser.newPage();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${origin}/projects`);
    expect(await page.locator('header button[popovertarget]').isVisible()).toBe(false);
    expect(await page.locator('header nav a[aria-current="page"]').first().isVisible()).toBe(true);
  });

  it('the clock slot measures the same width with no time, "00:00" and "23:59", so nothing in the bar moves', async () => {
    const page = await browser.newPage();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${origin}/projects`);
    const markup = await container.renderToString(Computer, { props: { route: '/projects' } });
    const sizes = await page.evaluate(async (html: string) => {
      await document.fonts.ready;
      const host = document.createElement('div');
      host.innerHTML = html;
      document.body.prepend(host);
      const slot = host.querySelector<HTMLElement>('[data-clock-time]')!;
      const icon = host.querySelector<SVGElement>('.computer__fullscreen')!;
      const measure = () => ({ slot: slot.getBoundingClientRect().width, icon: icon.getBoundingClientRect().left });
      const out = [measure()];
      for (const t of ['00:00', '23:59', '10:40']) {
        slot.textContent = t;
        out.push(measure());
      }
      const fits = slot.scrollWidth <= slot.clientWidth;
      return { out, fits };
    }, markup);
    expect(sizes.fits).toBe(true);
    for (const s of sizes.out) expect(s).toEqual(sizes.out[0]);
    expect(sizes.out[0].slot).toBeGreaterThan(0);
  });
});
