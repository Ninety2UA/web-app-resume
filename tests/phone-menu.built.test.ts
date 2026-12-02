// The phone menu below 1024 px, as ruled "Go with this." (ruling 116a): Paper's "OPTIONS · Phone menu M1" and the
// motion study round2/phone-menu/m1-ledger.html in the design workspace. A full-width panel under the 56 px bar with
// the five pages at 48 px, each led by a mono index 01 to 05; the current page in ink with one 6 px emerald square
// under the close icon; a foot with domi@dbenger.com and Resume (PDF), then LinkedIn and GitHub (ruling 139i); the page
// behind under the light veil.
// The panel unrolls from the bar like a blind while the words stay still: 240 ms open, 170 ms close, transform and
// opacity only, reversible mid-way; with reduced motion a 150 ms fade with nothing moving.
// Two kinds of test: the prerendered pages in .vercel/output/static (run the build first), and a real browser
// (Playwright) on that output for the popover, focus, layout and the transitions.
// @vitest-environment node
import { execSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
// @ts-expect-error jsdom ships no types and @types/jsdom is not installed; only window.document is used
import { JSDOM } from 'jsdom';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const STATIC = `${ROOT}/.vercel/output/static/`;
const fileFor = (path: string) => (path === '/404' ? '404.html' : path === '/' ? 'index.html' : `${path.slice(1)}/index.html`);
const parse = (html: string): Document => new JSDOM(html).window.document;
const text = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

const EMAIL = 'mailto:domi@dbenger.com';
const RESUME = '/resume/Dominik_Benger_Resume.pdf';
const FIVE = [
  ['/experience', 'Experience'],
  ['/projects', 'Projects'],
  ['/collaboration', 'Collaboration'],
  ['/blog', 'Blog'],
  ['/contact', 'Contact'],
] as const;
const ROUTES = ['/', ...FIVE.map(([path]) => path), '/404'];
const currentLabel = (path: string) => FIVE.find(([p]) => p === path)?.[1];

// the board's colours (src/styles/tokens.css)
const INK = 'rgb(9, 9, 11)';
const MUTED = 'rgb(82, 82, 92)';
const EMERALD = 'rgb(0, 122, 85)';
const HAIR = 'rgb(228, 228, 231)';
const HAIR_STRONG = 'rgb(212, 212, 216)';
const VEIL = 'rgba(228, 228, 231, 0.68)';
/** Chrome writes a mixed colour as color(srgb r g b / a); this puts it back in rgba() terms, to the byte. */
const rgba = (colour: string) => {
  const m = colour.match(/^color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)(?: \/ ([\d.]+))?\)$/);
  if (!m) return colour;
  const [r, g, b] = [m[1], m[2], m[3]].map((v) => Math.round(Number(v) * 255));
  return `rgba(${r}, ${g}, ${b}, ${m[4] ?? 1})`;
};

describe('the phone menu in the built pages', () => {
  const load = (path: string) => parse(readFileSync(`${STATIC}${fileFor(path)}`, 'utf8'));
  beforeAll(() => {
    if (!existsSync(`${STATIC}index.html`)) throw new Error(`no prerendered site in ${STATIC}: run the build first`);
  });

  it.each(ROUTES)('%s: the panel is a navigation named "Main" with the five pages in order, led by 01 to 05', (path) => {
    const doc = load(path);
    const nav = doc.getElementById('phone-menu')!;
    expect(nav.tagName).toBe('NAV');
    expect(nav.getAttribute('aria-label')).toBe('Main');
    expect(nav.hasAttribute('popover')).toBe(true);
    const rows = [...nav.querySelectorAll('ol > li')];
    const indexes = rows.map((li) => li.querySelector('[data-phone-menu-index]'));
    expect(indexes.map(text)).toEqual(['01', '02', '03', '04', '05']);
    // the list already numbers its items for a screen reader; the printed index is for the eye
    for (const index of indexes) expect(index!.getAttribute('aria-hidden')).toBe('true');
    expect(rows.map((li) => [text(li.querySelector('a')), li.querySelector('a')!.getAttribute('href')])).toEqual(
      FIVE.map(([href, label]) => [label, href]),
    );
  });

  it.each(ROUTES)('%s: the menu button names itself and controls the panel, its state left to the popover', (path) => {
    const button = load(path).querySelector('header button[data-phone-menu-button]')!;
    expect(button.getAttribute('aria-label')).toBe('Menu');
    // round 19: a fixed aria-expanded="false" stayed false while the popover was open with scripting off; the browser
    // names the state of a popovertarget button itself, and the script names it once it runs
    expect(button.hasAttribute('aria-expanded')).toBe(false);
    expect(button.getAttribute('popovertarget')).toBe('phone-menu');
    expect(button.getAttribute('aria-controls')).toBe('phone-menu');
  });

  it.each(ROUTES)('%s marks its own page current with one square, and no other row', (path) => {
    const nav = load(path).getElementById('phone-menu')!;
    const label = currentLabel(path);
    const current = [...nav.querySelectorAll('[aria-current]')];
    expect(current.map((a) => [text(a), a.getAttribute('aria-current')])).toEqual(label ? [[label, 'page']] : []);
    const squares = [...nav.querySelectorAll('[data-phone-menu-marker]')];
    expect(squares.length).toBe(label ? 1 : 0);
    if (label) expect(squares[0].closest('a')).toBe(current[0]);
  });

  it.each(ROUTES)('%s: the foot links domi@dbenger.com, the resume PDF the site footer links, LinkedIn and GitHub', (path) => {
    const doc = load(path);
    const foot = doc.querySelector('#phone-menu [data-phone-menu-foot]')!;
    expect([...foot.querySelectorAll('a')].map((a) => [text(a), a.getAttribute('href')])).toEqual([
      ['domi@dbenger.com', EMAIL],
      ['Resume (PDF)', RESUME],
      ['LinkedIn', 'https://www.linkedin.com/in/dombenger'],
      ['GitHub', 'https://github.com/Ninety2UA'],
    ]);
    // the three contact links carry their marks
    expect([...foot.querySelectorAll('a')].map((a) => a.querySelectorAll('svg[aria-hidden="true"]').length)).toEqual([1, 0, 1, 1]);
    const footerResume = [...doc.querySelectorAll('footer a')].find((a) => text(a) === 'Resume (PDF)');
    expect(footerResume?.getAttribute('href')).toBe(RESUME);
    expect(existsSync(`${STATIC}${RESUME.slice(1)}`)).toBe(true);
  });

  it.each(ROUTES)('%s: nothing in the phone menu names a city', (path) => {
    const menu = load(path).querySelector('header [data-phone-menu-root]')!;
    expect(menu).not.toBeNull();
    expect(menu.outerHTML).not.toMatch(/berlin/i);
  });
});

describe('the phone menu in a browser', () => {
  // Playwright's own types are not installed in the project, so its objects stay untyped here
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  type Page = any;
  let server: Server;
  let origin = '';
  let browser: { newPage(options?: object): Promise<Page>; close(): Promise<void> };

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

  /** A page at the given width with its console errors, page errors and CSP violations collected. */
  async function visit(path: string, width = 390, options: object = {}) {
    const page = await browser.newPage({ viewport: { width, height: 844 }, ...options });
    const errors: string[] = [];
    page.on('console', (m: { type(): string; text(): string }) => m.type() === 'error' && errors.push(m.text()));
    page.on('pageerror', (e: Error) => errors.push(String(e)));
    await page.addInitScript(() =>
      document.addEventListener('securitypolicyviolation', (e) => console.error(`CSP: ${e.violatedDirective}`)),
    );
    await page.goto(`${origin}${path}`);
    await page.evaluate(() => document.fonts.ready);
    return { page, errors };
  }

  const BUTTON = 'header button[data-phone-menu-button]';
  const expanded = (page: Page) => () => page.locator(BUTTON).getAttribute('aria-expanded');
  const focused = (page: Page) => () =>
    page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return 'body';
      return el.matches('[data-phone-menu-button]') ? 'button' : (el.textContent ?? '').trim() || el.tagName;
    });
  /** Opens the menu and lets every transition land. */
  async function openSettled(page: Page) {
    await page.locator(BUTTON).click();
    await expect.poll(expanded(page)).toBe('true');
    await page.evaluate(() => document.getAnimations().forEach((a) => a.finish()));
  }

  it('the button opens the panel under the bar, moves focus to its first link, and closes it again', async () => {
    const { page, errors } = await visit('/projects');
    // the script names the closed state as soon as it runs
    await expect.poll(expanded(page)).toBe('false');
    const panel = page.locator('#phone-menu');
    expect(await page.locator(BUTTON).isVisible()).toBe(true);
    expect(await panel.isVisible()).toBe(false);
    expect(await page.locator('[data-phone-menu-veil]').isVisible()).toBe(false);

    await openSettled(page);
    expect(await panel.isVisible()).toBe(true);
    expect(await page.locator('[data-phone-menu-veil]').isVisible()).toBe(true);
    await expect.poll(focused(page)).toBe('Experience');
    // "Book a call" stays in the bar, outside the panel, and in view
    expect(await page.locator('#phone-menu a[href^="https://calendar"]').count()).toBe(0);
    expect(await page.locator('header a.site-header__book').isVisible()).toBe(true);

    // the menu icon has turned into the close: two lines crossing from (5, 1) to (17, 13) in its 22 x 14 box
    const lines = await page.evaluate(() => {
      const icon = document.querySelector('[data-phone-menu-button] svg')!.getBoundingClientRect();
      return [...document.querySelectorAll('[data-phone-menu-line]')].map((line) => {
        const r = line.getBoundingClientRect();
        return [r.left - icon.left, r.top - icon.top, r.right - icon.left, r.bottom - icon.top];
      });
    });
    expect(lines.length).toBe(2);
    for (const box of lines) [5, 1, 17, 13].forEach((v, i) => expect(box[i]).toBeCloseTo(v, 0));

    await page.locator(BUTTON).click();
    await expect.poll(expanded(page)).toBe('false');
    await page.evaluate(() => document.getAnimations().forEach((a) => a.finish()));
    expect(await panel.isVisible()).toBe(false);
    expect(await page.locator('[data-phone-menu-veil]').isVisible()).toBe(false);
    expect(errors).toEqual([]);
  });

  it('Escape closes it and hands focus back to the button, from the button or from inside the panel', async () => {
    const { page, errors } = await visit('/blog');
    await openSettled(page);
    await expect.poll(focused(page)).toBe('Experience');
    await page.keyboard.press('Tab');
    expect(await focused(page)()).toBe('Projects');
    await page.keyboard.press('Escape');
    await expect.poll(expanded(page)).toBe('false');
    await expect.poll(focused(page)).toBe('button');

    // opened from the keyboard
    await page.keyboard.press('Enter');
    await expect.poll(expanded(page)).toBe('true');
    await expect.poll(focused(page)).toBe('Experience');
    await page.keyboard.press('Escape');
    await expect.poll(expanded(page)).toBe('false');
    await expect.poll(focused(page)).toBe('button');
    expect(errors).toEqual([]);
  });

  it('a Tab pressed right after Escape keeps where it went: focus is not pulled back to the button', async () => {
    for (const reducedMotion of ['no-preference', 'reduce']) {
      const { page, errors } = await visit('/projects', 390, { reducedMotion });
      // opened as a visitor would, the panel's own transitions left to run out
      await page.locator(BUTTON).click();
      await page.waitForTimeout(350);
      await page.keyboard.press('Escape');
      await page.keyboard.press('Tab');
      const went = await focused(page)();
      await page.waitForTimeout(400);
      expect(await focused(page)(), reducedMotion).toBe(went);
      expect(went, reducedMotion).not.toBe('button');
      expect(await expanded(page)()).toBe('false');
      expect(errors).toEqual([]);
      await page.close();
    }
  });

  it('in a short window the panel opens at its top again, so the first link and its focus ring are in view', async () => {
    for (const reducedMotion of ['no-preference', 'reduce']) {
      const page = await browser.newPage({ viewport: { width: 320, height: 256 }, reducedMotion });
      await page.goto(`${origin}/contact`);
      await page.evaluate(() => document.fonts.ready);
      const inView = () =>
        page.evaluate(() => {
          const el = document.activeElement!;
          const box = el.getBoundingClientRect();
          const panel = document.querySelector('#phone-menu')!.getBoundingClientRect();
          return { link: (el.textContent ?? '').trim(), shown: box.top >= panel.top - 1 && box.bottom <= panel.bottom + 1 };
        });
      await page.locator(BUTTON).focus();
      await page.keyboard.press('Enter');
      await expect.poll(focused(page)).toBe('Experience');
      // down to the foot, which scrolls the panel, then closed and opened again from the keyboard
      for (let i = 0; i < 8; i++) await page.keyboard.press('Tab');
      expect(await focused(page)(), reducedMotion).toBe('GitHub');
      expect(await page.evaluate(() => document.querySelector('#phone-menu')!.scrollTop), reducedMotion).toBeGreaterThan(0);
      await page.keyboard.press('Escape');
      await expect.poll(focused(page)).toBe('button');
      await page.waitForTimeout(250);
      await page.keyboard.press('Enter');
      await expect.poll(focused(page)).toBe('Experience');
      await page.waitForTimeout(250);
      expect(await inView(), reducedMotion).toEqual({ link: 'Experience', shown: true });
      await page.close();
    }
  });

  it('a tap on the veil closes it, and the tap does not reach the page behind', async () => {
    const { page, errors } = await visit('/experience');
    await openSettled(page);
    const hit = await page.evaluate(() => document.elementFromPoint(195, 700)?.matches('[data-phone-menu-veil]'));
    expect(hit).toBe(true);
    await page.mouse.click(195, 700);
    await expect.poll(expanded(page)).toBe('false');
    expect(new URL(page.url()).pathname).toBe('/experience');
    await expect.poll(focused(page)).toBe('button');
    expect(errors).toEqual([]);
  });

  it('choosing a link closes it', async () => {
    const { page } = await visit('/projects');
    await openSettled(page);
    // hold the page where it is, so a closed menu is the tap's doing and not a new page's
    await page.evaluate(() => document.addEventListener('click', (e) => e.preventDefault()));
    await page.locator('#phone-menu a[href="/blog"]').click();
    await expect.poll(expanded(page)).toBe('false');
    expect(new URL(page.url()).pathname).toBe('/projects');
  });

  it('Tab walks the five pages and the footer line, and never reaches the page behind', async () => {
    const { page, errors } = await visit('/collaboration');
    await page.locator(BUTTON).focus();
    await page.keyboard.press('Enter');
    await expect.poll(focused(page)).toBe('Experience');
    const walk: string[] = [];
    const behind: string[] = [];
    for (let i = 0; i < 14; i++) {
      await page.keyboard.press('Tab');
      walk.push(await focused(page)());
      const inPage = await page.evaluate(() => {
        const el = document.activeElement;
        return el?.closest('#content, footer, .skip-link') ? el.outerHTML.slice(0, 80) : null;
      });
      if (inPage) behind.push(inPage);
    }
    expect(walk.slice(0, 8)).toEqual([
      'Projects', 'Collaboration', 'Blog', 'Contact', 'domi@dbenger.com', 'Resume (PDF)', 'LinkedIn', 'GitHub',
    ]);
    expect(behind).toEqual([]);
    // and Shift+Tab from the first link goes back to the button
    await page.keyboard.press('Escape');
    await page.keyboard.press('Enter');
    await expect.poll(focused(page)).toBe('Experience');
    await page.keyboard.press('Shift+Tab');
    expect(await focused(page)()).toBe('button');
    expect(errors).toEqual([]);
  });

  it('the page behind does not scroll while it is open, and scrolls again once it closes', async () => {
    const { page } = await visit('/experience');
    await openSettled(page);
    await page.mouse.move(195, 600);
    await page.mouse.wheel(0, 900);
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await page.keyboard.press('Escape');
    await expect.poll(expanded(page)).toBe('false');
    await page.mouse.wheel(0, 900);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  });

  it.each(FIVE)('on %s the current page is in ink with one 6 px emerald square centred under the close icon', async (path, label) => {
    const { page, errors } = await visit(path);
    await openSettled(page);
    const found = await page.evaluate(() => {
      const icon = document.querySelector('[data-phone-menu-button] svg')!.getBoundingClientRect();
      const rows = [...document.querySelectorAll('#phone-menu ol > li')].map((li) => {
        const a = li.querySelector('a')!;
        const index = li.querySelector('[data-phone-menu-index]')!;
        return { label: a.textContent!.trim(), ink: getComputedStyle(a).color, index: getComputedStyle(index).color };
      });
      const squares = [...document.querySelectorAll('#phone-menu [data-phone-menu-marker]')].map((sq) => {
        const r = sq.getBoundingClientRect();
        const row = sq.closest('a')!.getBoundingClientRect();
        return {
          label: sq.closest('a')!.textContent!.trim(),
          size: [r.width, r.height],
          colour: getComputedStyle(sq).backgroundColor,
          dx: r.left + r.width / 2 - (icon.left + icon.width / 2),
          dy: r.top + r.height / 2 - (row.top + row.height / 2),
        };
      });
      return { rows, squares };
    });
    for (const row of found.rows) {
      const want = row.label === label ? INK : MUTED;
      expect([row.label, row.ink, row.index]).toEqual([row.label, want, want]);
    }
    expect(found.squares).toEqual([{ label, size: [6, 6], colour: EMERALD, dx: 0, dy: 0 }]);
    expect(errors).toEqual([]);
  });

  it('on the home page no row is current and no square shows', async () => {
    const { page } = await visit('/');
    await openSettled(page);
    expect(await page.locator('#phone-menu [aria-current]').count()).toBe(0);
    expect(await page.locator('#phone-menu [data-phone-menu-marker]').count()).toBe(0);
  });

  it.each([390, 320])('at %i px the panel is laid out as the board draws it', async (width) => {
    const { page, errors } = await visit('/blog', width);
    await openSettled(page);
    const m = await page.evaluate(() => {
      const rect = (el: Element | null) => {
        const r = el!.getBoundingClientRect();
        return { x: r.left, y: r.top, w: r.width, h: r.height, right: r.right, bottom: r.bottom };
      };
      const style = (el: Element | null) => getComputedStyle(el!);
      const bar = document.querySelector('.site-header__inner');
      const panel = document.getElementById('phone-menu');
      const li = [...panel!.querySelectorAll('ol > li')];
      const index = li[0].querySelector('[data-phone-menu-index]');
      const label = li[0].querySelector('a [data-phone-menu-label]');
      const foot = panel!.querySelector('[data-phone-menu-foot]');
      const footLinks = [...foot!.querySelectorAll('a')];
      const edge = panel!.querySelector('[data-phone-menu-edge]');
      const veil = document.querySelector('[data-phone-menu-veil]');
      return {
        bar: rect(bar),
        panel: rect(panel),
        rows: li.map((el) => [rect(el).y, rect(el).h, rect(el.querySelector('a')).h, style(el).borderTopColor]),
        index: { x: rect(index).x, font: style(index).fontFamily, size: style(index).fontSize, lh: style(index).lineHeight },
        label: {
          x: rect(label).x,
          size: style(label).fontSize,
          lh: style(label).lineHeight,
          weight: style(label).fontWeight,
          tracking: style(label).letterSpacing,
        },
        foot: { ...rect(foot), hair: style(foot).borderTopColor },
        footLinks: footLinks.map((a) => ({ ...rect(a), size: style(a).fontSize, colour: style(a).color })),
        edge: { ...rect(edge), colour: style(edge).backgroundColor },
        veil: { ...rect(veil), colour: style(veil).backgroundColor },
        viewport: [innerWidth, innerHeight],
      };
    });
    expect(m.bar.bottom).toBe(56);
    expect([m.panel.x, m.panel.y, m.panel.w, m.panel.h]).toEqual([0, 56, width, 344]);
    expect(m.rows).toEqual([0, 1, 2, 3, 4].map((i) => [56 + 49 * i, 49, 48, HAIR]));
    expect(m.index.x).toBe(16);
    expect(m.index.font).toMatch(/^"?Geist Mono"?/);
    expect([m.index.size, m.index.lh]).toEqual(['12px', '16px']);
    expect(m.label).toEqual({ x: 52, size: '20px', lh: '24px', weight: '450', tracking: '-0.2px' });
    expect([m.foot.y, m.foot.h, m.foot.hair]).toEqual([56 + 245, 98, HAIR]);
    expect(m.footLinks[0].x).toBe(16);
    expect(m.footLinks[1].right).toBe(width - 16);
    for (const a of m.footLinks) {
      expect(a.h).toBeGreaterThanOrEqual(44);
      expect([a.size, a.colour]).toEqual(['14px', MUTED]);
    }
    expect([m.edge.y, m.edge.h, m.edge.w, m.edge.colour]).toEqual([56 + 343, 1, width, HAIR_STRONG]);
    expect([m.veil.x, m.veil.y, m.veil.w, m.veil.bottom, rgba(m.veil.colour)]).toEqual([0, 56, width, m.viewport[1], VEIL]);
    expect(errors).toEqual([]);
  });

  /** Taps the menu button and reads the menu's transitions in the same frame: what moves, for how long. */
  const tapAndRead = (page: Page) =>
    page.evaluate(() => {
      document.querySelector<HTMLButtonElement>('[data-phone-menu-button]')!.click();
      return document
        .getAnimations()
        .filter((a) => a instanceof CSSTransition && (a.effect as KeyframeEffect).target?.closest('[data-phone-menu-root]'))
        .map((a) => {
          const target = (a.effect as KeyframeEffect).target as Element;
          const part = target.getAttributeNames().find((n) => n.startsWith('data-phone-menu-')) ?? target.tagName;
          return [part, (a as CSSTransition).transitionProperty, (a.effect as KeyframeEffect).getTiming().duration];
        })
        // display, overlay and visibility only keep the panel and the veil drawn until the fade or the roll ends
        .filter(([, property]) => !['display', 'overlay', 'visibility'].includes(property as string))
        .sort();
    });

  it('at 320 px with a visitor\'s text spacing (WCAG 1.4.12) the logo keeps its size and the address stays clear of the resume', async () => {
    const { page } = await visit('/collaboration', 320, { bypassCSP: true });
    await page.addStyleTag({
      content: '* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; }',
    });
    await openSettled(page);
    const m = await page.evaluate(() => {
      const words = [...document.querySelectorAll('[data-phone-menu-foot] a')].map((a) => {
        const range = document.createRange();
        range.selectNodeContents(a);
        return range.getBoundingClientRect();
      });
      const mark = document.querySelector('.site-header__mark')!.getBoundingClientRect();
      return { mark: [mark.width, mark.height], gap: words[1].left - words[0].right, wide: document.documentElement.scrollWidth };
    });
    expect(m.mark).toEqual([20, 20]);
    expect(m.gap).toBeGreaterThanOrEqual(11.5);
    expect(m.wide).toBe(320);
    await page.close();
  });

  it('opening unrolls the panel from the bar in 240 ms while the words stay still; closing takes 170 ms', async () => {
    const { page, errors } = await visit('/blog');
    expect(await tapAndRead(page)).toEqual([
      ['data-phone-menu-frame', 'transform', 240],
      ['data-phone-menu-line', 'transform', 200],
      ['data-phone-menu-line', 'transform', 200],
      ['data-phone-menu-sheet', 'transform', 240],
      ['data-phone-menu-veil', 'opacity', 200],
    ]);
    // a third of the way in: the bottom edge has travelled part of the way down, every word is where it ends up
    const mid = await page.evaluate(() => {
      const anims = document.getAnimations();
      anims.forEach((a) => { a.pause(); a.currentTime = 80; });
      const at = () => ({
        edge: document.querySelector('[data-phone-menu-edge]')!.getBoundingClientRect().top,
        words: [...document.querySelectorAll('#phone-menu [data-phone-menu-label], #phone-menu [data-phone-menu-foot] a')]
          .map((el) => el.getBoundingClientRect().top),
      });
      const during = at();
      anims.forEach((a) => a.finish());
      return { during, after: at() };
    });
    expect(mid.during.words).toEqual(mid.after.words);
    expect(mid.during.edge).toBeGreaterThan(56);
    expect(mid.during.edge).toBeLessThan(mid.after.edge);

    expect(await tapAndRead(page)).toEqual([
      ['data-phone-menu-frame', 'transform', 170],
      ['data-phone-menu-line', 'transform', 170],
      ['data-phone-menu-line', 'transform', 170],
      ['data-phone-menu-sheet', 'transform', 170],
      ['data-phone-menu-veil', 'opacity', 160],
    ]);
    await expect.poll(expanded(page)).toBe('false');
    expect(errors).toEqual([]);
  });

  it('a second tap mid-way turns the panel back from where it is, without a jump', async () => {
    const { page } = await visit('/blog');
    const result = await page.evaluate(async () => {
      const button = document.querySelector<HTMLButtonElement>('[data-phone-menu-button]')!;
      const frame = document.querySelector('[data-phone-menu-frame]')!;
      const y = () => new DOMMatrix(getComputedStyle(frame).transform).m42;
      button.click();
      document.getAnimations().forEach((a) => { a.pause(); a.currentTime = 100; });
      const before = y();
      button.click();
      const after = y();
      const back = document.getAnimations().find((a) => (a.effect as KeyframeEffect).target === frame)!;
      const duration = Number(back.effect!.getTiming().duration);
      const height = frame.getBoundingClientRect().height;
      document.getAnimations().forEach((a) => a.finish());
      return { before, after, duration, height };
    });
    expect(result.before).toBeLessThan(0);
    expect(result.before).toBeGreaterThan(-result.height);
    expect(result.after).toBeCloseTo(result.before, 0);
    expect(result.duration).toBeGreaterThan(0);
    expect(result.duration).toBeLessThanOrEqual(170);
    await expect.poll(expanded(page)).toBe('false');
    expect(await page.locator('#phone-menu').isVisible()).toBe(false);
  });

  it('with reduced motion the panel and the veil only fade, 150 ms, and nothing travels', async () => {
    const { page, errors } = await visit('/blog', 390, { reducedMotion: 'reduce' });
    expect(await tapAndRead(page)).toEqual([
      ['data-phone-menu-panel', 'opacity', 150],
      ['data-phone-menu-veil', 'opacity', 150],
    ]);
    const still = await page.evaluate(() =>
      ['[data-phone-menu-frame]', '[data-phone-menu-sheet]'].map((s) => getComputedStyle(document.querySelector(s)!).transform),
    );
    expect(still).toEqual(['none', 'none']);
    await page.evaluate(() => document.getAnimations().forEach((a) => a.finish()));
    expect(await page.locator('#phone-menu').isVisible()).toBe(true);

    expect(await tapAndRead(page)).toEqual([
      ['data-phone-menu-panel', 'opacity', 150],
      ['data-phone-menu-veil', 'opacity', 150],
    ]);
    await expect.poll(expanded(page)).toBe('false');
    expect(errors).toEqual([]);
  });

  it.each([
    [1023, true],
    [1024, false],
    [1440, false],
  ])('at %i px the menu button is shown: %s', async (width, shown) => {
    const { page } = await visit('/projects', width);
    expect(await page.locator(BUTTON).isVisible()).toBe(shown);
  });

  it('widening the window to 1024 px while it is open closes it and frees the page', async () => {
    const { page } = await visit('/experience');
    const state = () =>
      page.evaluate(() => ({
        inert: document.querySelectorAll('[inert]').length,
        overflow: getComputedStyle(document.documentElement).overflowY,
      }));
    const before = await state();
    await openSettled(page);
    expect(await state()).not.toEqual(before);
    await page.setViewportSize({ width: 1100, height: 844 });
    await expect.poll(expanded(page)).toBe('false');
    expect(await state()).toEqual(before);
  });

  it('widening while focus is in the panel moves it to the desktop bar, where it stays in view', async () => {
    const { page, errors } = await visit('/experience');
    /** The focused link's address when it is shown in the desktop bar's navigation, else what holds focus. */
    const inBar = () =>
      page.evaluate(() => {
        const el = document.activeElement;
        if (!el || el === document.body) return 'body';
        return el.closest('.site-header__nav, .site-header__marks') && el.getClientRects().length > 0 ? el.getAttribute('href') : el.outerHTML.slice(0, 60);
      });
    // a page link in the panel: the bar's link to the same page
    await openSettled(page);
    await expect.poll(focused(page)).toBe('Experience');
    await page.keyboard.press('Tab');
    expect(await focused(page)()).toBe('Projects');
    await page.setViewportSize({ width: 1100, height: 844 });
    await expect.poll(expanded(page)).toBe('false');
    await expect.poll(inBar).toBe('/projects');

    // a contact link: the bar's mark for the same address
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator(BUTTON).focus();
    await page.keyboard.press('Enter');
    await expect.poll(focused(page)).toBe('Experience');
    for (let i = 0; i < 5; i++) await page.keyboard.press('Tab');
    expect(await focused(page)()).toBe('domi@dbenger.com');
    await page.setViewportSize({ width: 1100, height: 844 });
    await expect.poll(expanded(page)).toBe('false');
    await expect.poll(inBar).toBe(EMAIL);

    // the resume has no twin in the bar: the bar's current page
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator(BUTTON).focus();
    await page.keyboard.press('Enter');
    await expect.poll(focused(page)).toBe('Experience');
    for (let i = 0; i < 6; i++) await page.keyboard.press('Tab');
    expect(await focused(page)()).toBe('Resume (PDF)');
    await page.setViewportSize({ width: 1100, height: 844 });
    await expect.poll(expanded(page)).toBe('false');
    await expect.poll(inBar).toBe('/experience');
    expect(errors).toEqual([]);
  });
});
