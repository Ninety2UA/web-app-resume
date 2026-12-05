// The built Projects page (.vercel/output/static/projects/index.html; run the build first).
// - The list: ten rows in the four groups the board draws, the filter's five cells and their counts, each cell
//   showing exactly the rows it counts; My System has nothing to open; each Health row's panel carries the demo
//   sign-in line.
// - Links: every fragment link names an id on the page (the Blog links to /projects#creative-health); every outbound
//   link in the rows is an absolute https address from src/content/projects.ts and opens in a new tab.
// - No city: the page never names Berlin, the hero computer's clock included.
// - The hero computer's still frame carries the hooks the motion layer attaches to.
// - In real browsers, Chromium and WebKit: deep links, the filter reset, the filter itself, rows that open, the phone
//   layout of an opened row, the index bar and sheet, rows without script and print.
// @vitest-environment node
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
// @ts-expect-error jsdom ships no types and @types/jsdom is not installed; only window.document is used
import { JSDOM } from 'jsdom';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PROJECT_LINKS, projects } from '../src/content/projects';
import * as knowledge from '../src/lib/ai/knowledge';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const STATIC = `${ROOT}/.vercel/output/static/`;
const PAGE = `${STATIC}projects/index.html`;
const parse = (html: string): Document => new JSDOM(html).window.document;
const collapse = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
/** An element's words as a reader meets them: every text node, separated. */
const words = (el: Element | null | undefined): string => {
  if (!el) return '';
  const walker = el.ownerDocument.createTreeWalker(el, 4);
  const parts: string[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) parts.push(n.textContent ?? '');
  return collapse(parts.join(' '));
};

const HEALTH_LINE = 'Live demo on synthetic data. Sign in with demo@three-dots.dev.';

/** The board's list, group by group, as element ids (the row's deep link). */
const GROUPS: Array<[string, string, string[]]> = [
  ['agent-systems', 'Agent systems', ['agent-blueprint', 'agent-triforge', 'pm-operating-system']],
  ['google-ads-health', 'Google Ads health', ['creative-health', 'campaign-health', 'geo-health']],
  ['apps-and-tools', 'Apps and tools', ['concept-sandbox', 'pmax-performance-pack', 'awesome-agents-and-apps']],
  ['how-i-work', 'How I work', ['my-system']],
];
const ALL_ROWS = GROUPS.flatMap(([, , ids]) => ids);

// The repository is private, so its own address answers 404 (ruling 136); the drawn window's address bar is a picture.
describe('Awesome Agents & Apps while its repository is private', () => {
  const REPOSITORY = 'github.com/Ninety2UA/awesome-agents-and-apps';

  it.each(['index.html', 'projects/index.html', 'blog/index.html'])('%s links it to the GitHub profile', (file) => {
    const doc = parse(readFileSync(`${STATIC}${file}`, 'utf8'));
    const hrefs = [...doc.querySelectorAll('a[href]')].map((a) => a.getAttribute('href')!);
    expect(hrefs).toContain('https://github.com/Ninety2UA');
    expect(hrefs.filter((href) => href.includes(REPOSITORY))).toEqual([]);
  });

  it('Ask gives the GitHub profile too', () => {
    expect(PROJECT_LINKS['awesome-agents-and-apps']).toBe('https://github.com/Ninety2UA');
    expect(JSON.stringify(knowledge)).toContain('**Awesome Agents & Apps** (https://github.com/Ninety2UA)');
    expect(JSON.stringify(knowledge)).not.toContain(REPOSITORY);
  });
});

describe('the built Projects page', () => {
  let doc: Document;
  beforeAll(() => {
    if (!existsSync(PAGE)) throw new Error(`no prerendered page at ${PAGE}: run the build first`);
    doc = parse(readFileSync(PAGE, 'utf8'));
  });

  const rows = () => [...doc.querySelectorAll<HTMLElement>('[data-rows-list] [data-rows-item]')];

  describe('the hero', () => {
    it('says "Projects", the lead and the paragraph', () => {
      expect(collapse(doc.querySelector('main h1')?.textContent)).toBe('Projects');
      const text = collapse(doc.querySelector('main section')?.textContent);
      expect(text).toContain(projects.hero.lead);
      expect(text).toContain(projects.hero.paragraph);
    });

    it('draws the computer as a picture: ten project icons and the browser window on agent-triforge.dbenger.com', () => {
      const screen = doc.querySelector('[data-computer-screen]')!;
      expect(screen.getAttribute('aria-hidden')).toBe('true');
      const scene = screen.querySelector('[data-scene="projects"]')!;
      const icons = [...scene.querySelectorAll('[data-scene-icon]')];
      expect(icons.map((i) => i.getAttribute('data-scene-icon')).sort()).toEqual([...ALL_ROWS].sort());
      for (const icon of icons) {
        expect(icon.querySelector('[data-scene-frame] svg')).not.toBeNull();
        expect(icon.querySelector('[data-scene-label]')).not.toBeNull();
        expect(icon.querySelector('[data-scene-selected]')).not.toBeNull();
      }
      // the still frame: Agent Triforge's label is the selected one, the window is open on its live page
      const selected = icons.filter((i) => !i.querySelector('[data-scene-selected]')!.hasAttribute('style'));
      expect(selected.map((i) => i.getAttribute('data-scene-icon'))).toEqual(['agent-triforge']);
      const win = scene.querySelector('[data-scene-window="browser"]')!;
      expect(collapse(win.querySelector('[data-scene-url]')?.textContent)).toBe('agent-triforge.dbenger.com');
      expect(win.querySelector('[data-scene-controls]')).not.toBeNull();
      const shot = win.querySelector('[data-scene-shot]')!.getAttribute('style')!;
      for (const name of ['phone', 'desktop']) {
        for (const size of ['1x', '2x']) expect(shot).toMatch(new RegExp(`url\\(/_astro/hero-${name}@${size}\\.[\\w-]+\\.webp\\) ${size}`));
      }
      expect(collapse(scene.querySelector('[data-scene-agent]')?.textContent)).toBe('Agent');
      expect(scene.querySelector('[data-scene-agent] [data-scene-arrow]')).not.toBeNull();
      expect(scene.querySelector('[data-scene-dock]')).not.toBeNull();
    });

    it('the title bar shows the time slot and the page name, no city', () => {
      const computer = doc.querySelector('[data-computer]')!;
      expect(computer.querySelector('[data-clock-time]')).not.toBeNull();
      expect(collapse(computer.querySelector('[data-computer-label]')?.textContent)).toBe('Projects');
    });
  });

  describe('the list', () => {
    it('ten rows in the four groups, in the board order, each group under its head', () => {
      const groups = [...doc.querySelectorAll('[data-rows-list] [data-rows-group]')];
      expect(groups.map((g) => collapse(g.querySelector('h2')?.textContent))).toEqual(GROUPS.map(([, label]) => label));
      expect(groups.map((g) => [...g.querySelectorAll('[data-rows-item]')].map((r) => r.id))).toEqual(GROUPS.map(([, , ids]) => ids));
      expect(rows().map((r) => r.id)).toEqual(ALL_ROWS);
    });

    it('each row says its name, its tagline and its metric lines from the board', () => {
      const byId = Object.fromEntries(rows().map((r) => [r.id, words(r.querySelector('[data-row-line]'))]));
      expect(byId['agent-blueprint']).toBe('Agent Blueprint A shared development workflow across coding agents 53 skills 8 coding CLIs');
      expect(byId['geo-health']).toBe('Geo Health Where to scale, hold, watch, or cut spend Google Ads + Adjust');
      expect(byId['concept-sandbox']).toBe('Concept Sandbox From rough notes to a product spec');
      expect(byId['my-system']).toBe('My System How my agentic system works');
    });

    it('the index lists the four group heads and the ten rows by their deep links', () => {
      const index = doc.querySelector('[data-rows-index]')!;
      expect([...index.querySelectorAll('[data-rows-index-group] > :first-child')].map((h) => collapse(h.textContent))).toEqual(
        GROUPS.map(([, label]) => label),
      );
      expect([...index.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual(ALL_ROWS.map((id) => `#${id}`));
    });
  });

  describe('the filter', () => {
    const cells = () =>
      [...doc.querySelectorAll('[data-rows-filter] label')].map((label) => ({
        value: label.querySelector('input')!.getAttribute('value')!,
        name: collapse(label.querySelector('[data-filter-label]')!.textContent),
        count: Number(label.querySelector('[data-filter-count]')!.textContent),
      }));

    it('is a group of five radio cells with their counts, All projects chosen', () => {
      expect(doc.querySelector('[data-rows-filter]')!.tagName).toBe('FIELDSET');
      expect(cells().map((c) => [c.name, c.count])).toEqual([
        ['All projects', 10],
        ['Agent systems', 3],
        ['Google Ads health', 3],
        ['Apps and tools', 3],
        ['How I work', 1],
      ]);
      expect(doc.querySelector('[data-rows-filter] input:checked')?.getAttribute('value')).toBe('all');
    });

    it('each cell shows exactly the rows it counts: its own group', () => {
      for (const { value, count } of cells()) {
        const shown = value === 'all' ? rows() : rows().filter((r) => (r.getAttribute('data-rows-tags') ?? '').split(' ').includes(value));
        expect(shown.length, value).toBe(count);
        const expected = value === 'all' ? ALL_ROWS : GROUPS.find(([id]) => id === value)![2];
        expect(shown.map((r) => r.id), value).toEqual(expected);
      }
    });
  });

  describe('the rows', () => {
    it('are h2 buttons that open their panels; Agent Blueprint is open as drawn, the rest wait hidden until found', () => {
      for (const row of rows().filter((r) => r.id !== 'my-system')) {
        const button = row.querySelector('[data-rows-toggle]')!;
        expect(button.tagName, row.id).toBe('BUTTON');
        expect(button.parentElement!.tagName, row.id).toBe('H2');
        const panel = doc.getElementById(button.getAttribute('aria-controls')!)!;
        expect(panel.hasAttribute('data-rows-panel'), row.id).toBe(true);
        expect(row.contains(panel), row.id).toBe(true);
        const open = row.id === 'agent-blueprint';
        // without the script every panel shows, so the button arrives disabled and states nothing; the engine sets both
        expect(button.hasAttribute('aria-expanded'), row.id).toBe(false);
        expect(button.hasAttribute('disabled'), row.id).toBe(true);
        expect(panel.getAttribute('hidden'), row.id).toBe(open ? null : 'until-found');
      }
    });

    it('My System has no toggle and no panel, and keeps its link', () => {
      const row = doc.getElementById('my-system')!;
      expect(row.querySelector('[data-rows-toggle]')).toBeNull();
      expect(row.querySelector('[data-rows-panel]')).toBeNull();
      expect(row.querySelector('[data-rows-cell]')).toBeNull();
      expect(row.querySelector('a[target="_blank"]')?.getAttribute('href')).toBe(PROJECT_LINKS['my-system']);
    });

    it('each Health row panel carries exactly the demo sign-in line', () => {
      for (const id of ['creative-health', 'campaign-health', 'geo-health']) {
        const note = doc.querySelector(`#${id} [data-rows-panel] [data-panel-note]`);
        expect(collapse(note?.textContent), id).toBe(HEALTH_LINE);
      }
      const notes = [...doc.querySelectorAll('[data-panel-note]')].map((n) => n.closest('[data-rows-item]')!.id);
      expect(notes).toEqual(['creative-health', 'campaign-health', 'geo-health']);
    });

    it('every open panel holds its tag, description, bullets, chips and link; Agent Blueprint matches the board', () => {
      const panel = doc.querySelector('#agent-blueprint [data-rows-panel]')!;
      const text = collapse(panel.textContent);
      expect(text).toContain('Coding agent toolkit');
      expect(text).toContain('Explore Agent Blueprint');
      expect(text).toContain('agent-blueprint.dbenger.com');
      // the caption names no month (ruling 207): the pictures were taken on different days
      expect(text).toContain('The live page');
      expect(text).not.toMatch(/The live page,/);
      expect(panel.querySelectorAll('li').length).toBeGreaterThanOrEqual(8);
      // the full-size drawing carries the one emerald marker
      expect(panel.querySelectorAll('[data-panel-drawing] [fill="#007A55"], [data-panel-drawing] .pj-accent').length).toBe(1);
    });

    // the media is hidden from screen readers, so the alt is for image search: each capture names its project and page
    it('each window capture names its project and the page it shows', () => {
      const shots = [...doc.querySelectorAll<HTMLImageElement>('.pj-window__page')];
      expect(shots).toHaveLength(9);
      for (const img of shots) {
        const row = projects.rows.find((r) => r.slug === img.closest('[data-rows-item]')!.id)!;
        expect(img.closest('[aria-hidden="true"]'), row.slug).not.toBeNull();
        expect(img.getAttribute('alt'), row.slug).toBe(`${row.name}: its page at ${row.panel!.window.url}`);
      }
    });

    it('reveals every panel when script is off, through a style the page policy allows', () => {
      const style = doc.querySelector('noscript style')!;
      expect(style.textContent).toContain('[data-rows-panel][hidden]');
      const policy = doc.querySelector('meta[http-equiv="content-security-policy"]')?.getAttribute('content') ?? '';
      const hash = createHash('sha256').update(style.textContent ?? '').digest('base64');
      expect(policy).toContain(`'sha256-${hash}'`);
    });

    it('ends on the shared close, with Projects\' words', () => {
      const last = [...doc.querySelector('main')!.children].filter((el) => el.tagName !== 'SCRIPT').at(-1)!;
      expect(last.hasAttribute('data-close')).toBe(true);
      expect(collapse(last.querySelector('[data-close-word]')?.textContent)).toBe('building.');
    });
  });

  describe('links', () => {
    it('every fragment link on the page names an id that exists; the Blog\'s /projects#creative-health lands on a row', () => {
      const links = [...doc.querySelectorAll('a[href]')]
        .map((a) => a.getAttribute('href')!)
        .filter((href) => href.startsWith('#') || href.startsWith('/projects#'));
      expect(links.length).toBeGreaterThanOrEqual(20);
      const missing = links.filter((href) => !doc.getElementById(decodeURIComponent(href.split('#')[1])));
      expect(missing).toEqual([]);
      expect(doc.getElementById('creative-health')?.hasAttribute('data-rows-item')).toBe(true);
    });

    it('every outbound link in the rows is an absolute https address from projects.ts, opening in a new tab', () => {
      const allowed = new Set([...Object.values(PROJECT_LINKS), ...projects.rows.flatMap((r) => [r.href, r.panel?.cta.href ?? r.href])]);
      const outbound = rows().flatMap((r) => [...r.querySelectorAll('a[href]')]).filter((a) => !a.getAttribute('href')!.startsWith('#'));
      expect(outbound.length).toBe(10 + 9);
      for (const a of outbound) {
        const href = a.getAttribute('href')!;
        expect(href, href).toMatch(/^https:\/\/[^/]+/);
        expect(allowed.has(href), href).toBe(true);
        expect(a.getAttribute('target'), href).toBe('_blank');
        expect((a.getAttribute('rel') ?? '').split(' ').sort(), href).toEqual(['noopener', 'noreferrer']);
      }
      // each row's link cell goes to that project's own address
      for (const row of projects.rows) {
        expect(doc.querySelector(`#${row.slug} [data-row-link]`)?.getAttribute('href'), row.slug).toBe(row.href);
      }
    });
  });

  describe('where he lives', () => {
    const said = (root: Element) =>
      collapse(root.textContent) +
      ' ' +
      [...root.querySelectorAll('[alt], [aria-label], [title]')]
        .map((el) => ['alt', 'aria-label', 'title'].map((a) => el.getAttribute(a) ?? '').join(' '))
        .join(' ');

    it('nothing on the page names Berlin: the content, the computer, the header, clock and footer included', () => {
      for (const s of doc.querySelectorAll('script, style')) s.remove();
      expect(said(doc.body)).not.toMatch(/berlin/i);
      expect(doc.title).not.toMatch(/berlin/i);
    });
  });
});

describe('in a browser', { timeout: 90000 }, () => {
  // Playwright's own types are not installed in the project, so its objects stay untyped here
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  type Any = any;
  let server: Server;
  let origin = '';
  const browsers: Record<string, Any> = {};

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
    if (!existsSync(PAGE)) throw new Error(`no prerendered page at ${PAGE}: run the build first`);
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
    const pw = loadPlaywright();
    browsers.chromium = await pw.chromium.launch();
    browsers.webkit = await pw.webkit.launch();
  }, 60000);

  afterAll(async () => {
    for (const b of Object.values(browsers)) await b?.close();
    await new Promise((ok) => server?.close(ok));
  });

  async function open(engine: string, path: string, viewport = { width: 1440, height: 900 }, options: object = {}) {
    const context = await browsers[engine].newContext({ viewport, ...options });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e: Error) => errors.push(String(e)));
    page.on('console', (m: Any) => m.type() === 'error' && errors.push(m.text()));
    await page.goto(`${origin}${path}`);
    await page.evaluate(() => document.fonts.ready);
    return { page, context, errors };
  }

  const expanded = (page: Any, slug: string) => page.getAttribute(`#${slug} [data-rows-toggle]`, 'aria-expanded');
  const top = (page: Any, slug: string) => page.evaluate((s: string) => Math.round(document.getElementById(s)!.getBoundingClientRect().top), slug);
  const settle = (page: Any) => page.waitForTimeout(700);
  const shownRows = (page: Any) =>
    page.evaluate(() =>
      [...document.querySelectorAll('[data-rows-list] [data-rows-item]')].filter((e) => (e as HTMLElement).offsetParent).map((e) => e.id));

  describe.each(['chromium', 'webkit'])('%s, desktop', (engine) => {
    it('/projects#<slug> opens that row on load and lands it 96 px down; a later hashchange opens the next', async () => {
      const { page, context, errors } = await open(engine, '/projects#creative-health');
      await settle(page);
      expect(await expanded(page, 'creative-health')).toBe('true');
      expect(await top(page, 'creative-health')).toBe(96);
      await page.evaluate(() => (location.hash = '#pmax-performance-pack'));
      await settle(page);
      expect(await expanded(page, 'pmax-performance-pack')).toBe('true');
      expect(await expanded(page, 'creative-health')).toBe('true');
      expect(await top(page, 'pmax-performance-pack')).toBe(96);
      expect(errors).toEqual([]);
      await context.close();
    });

    it('a deep link to a row the filter hides resets the filter to All and opens the row', async () => {
      const { page, context } = await open(engine, '/projects');
      await page.click('[data-rows-filter] label:has(input[value="how-i-work"])');
      await settle(page);
      expect(await page.isVisible('#geo-health')).toBe(false);
      await page.evaluate(() => (location.hash = '#geo-health'));
      await settle(page);
      expect(await page.evaluate(() => document.querySelector<HTMLInputElement>('[data-rows-filter] input:checked')!.value)).toBe('all');
      expect(await page.isVisible('#geo-health')).toBe(true);
      expect(await expanded(page, 'geo-health')).toBe('true');
      expect(await top(page, 'geo-health')).toBe(96);
      await context.close();
    });

    it('each filter cell shows exactly its own group, and the group heads left empty go', async () => {
      const { page, context } = await open(engine, '/projects');
      for (const [value, , ids] of GROUPS) {
        await page.click(`[data-rows-filter] label:has(input[value="${value}"])`);
        await settle(page);
        expect(await shownRows(page), value).toEqual(ids);
        const heads = await page.evaluate(() =>
          [...document.querySelectorAll('[data-rows-list] [data-rows-group]')].filter((g) => (g as HTMLElement).offsetParent).length);
        expect(heads, value).toBe(1);
      }
      await page.click('[data-rows-filter] label:has(input[value="all"])');
      await settle(page);
      expect(await shownRows(page)).toEqual(ALL_ROWS);
      await context.close();
    });

    it('a row button opens and closes its panel; the link cell is not the button', async () => {
      const { page, context } = await open(engine, '/projects');
      const button = '#concept-sandbox [data-rows-toggle]';
      await page.click(button);
      await settle(page);
      expect(await page.getAttribute(button, 'aria-expanded')).toBe('true');
      expect(await page.isVisible('#concept-sandbox [data-rows-panel] li')).toBe(true);
      await page.click(button);
      await settle(page);
      expect(await page.getAttribute(button, 'aria-expanded')).toBe('false');
      expect(await page.isVisible('#concept-sandbox [data-rows-panel] li')).toBe(false);
      // the link cell sits above the button's hit area
      const hit = await page.evaluate(() => {
        const a = document.querySelector('#concept-sandbox [data-row-link]')!;
        const r = a.getBoundingClientRect();
        return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('a') === a;
      });
      expect(hit).toBe(true);
      await context.close();
    });

    it('an opened row sets its drawing and live page beside the text', async () => {
      const { page, context } = await open(engine, '/projects');
      const boxes = await page.evaluate(() => {
        const panel = document.querySelector('#agent-blueprint [data-rows-panel]')!;
        const text = panel.querySelector('[data-panel-text]')!.getBoundingClientRect();
        const media = panel.querySelector('[data-panel-media]')!.getBoundingClientRect();
        return { text: [text.left, text.top, text.width], media: [media.left, media.top, media.width] };
      });
      expect(boxes.media[0]).toBeGreaterThan(boxes.text[0] + boxes.text[2]);
      expect(Math.abs(boxes.media[1] - boxes.text[1])).toBeLessThanOrEqual(8);
      expect(Math.round(boxes.text[2])).toBe(328);
      expect(Math.round(boxes.media[2])).toBe(292);
      await context.close();
    });

    it('print shows every row open and no index or filter', async () => {
      const { page, context } = await open(engine, '/projects');
      await page.emulateMedia({ media: 'print' });
      const closed = await page.evaluate(() =>
        [...document.querySelectorAll('[data-rows-panel]')].filter((p) => (p as HTMLElement).getBoundingClientRect().height === 0).length);
      expect(closed).toBe(0);
      expect(await page.isVisible('[data-rows-index]')).toBe(false);
      expect(await page.isVisible('[data-rows-filter]')).toBe(false);
      await context.close();
    });

    it('print shows every row, the ones a filter hides too, and the filter stays as chosen on screen', async () => {
      const { page, context } = await open(engine, '/projects');
      await page.click('[data-rows-filter] label:has(input[value="how-i-work"])');
      await settle(page);
      const drawn = () =>
        page.evaluate(() =>
          [...document.querySelectorAll('[data-rows-list] [data-rows-item]')].map((r) => (r as HTMLElement).getBoundingClientRect().height > 0));
      const onScreen = await drawn();
      expect(onScreen.filter(Boolean).length).toBeLessThan(onScreen.length);
      await page.emulateMedia({ media: 'print' });
      expect((await drawn()).every(Boolean)).toBe(true);
      const closed = await page.evaluate(() =>
        [...document.querySelectorAll('[data-rows-panel]')].filter((p) => (p as HTMLElement).getBoundingClientRect().height === 0).length);
      expect(closed).toBe(0);
      await page.emulateMedia({ media: 'screen' });
      expect(await drawn()).toEqual(onScreen);
      expect(await page.evaluate(() => document.querySelector<HTMLInputElement>('[data-rows-filter] input:checked')!.value)).toBe('how-i-work');
      await context.close();
    });
  });

  it('with script off, every panel is readable (chromium)', async () => {
    const { page, context } = await open('chromium', '/projects', undefined, { javaScriptEnabled: false });
    const heights = await page.evaluate(() =>
      [...document.querySelectorAll('[data-rows-panel]')].map((p) => (p as HTMLElement).getBoundingClientRect().height));
    expect(heights.length).toBe(9);
    expect(heights.every((h: number) => h > 100)).toBe(true);
    // with every panel open and nothing to toggle, no row button says "collapsed" or takes a Tab stop
    const toggles = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLButtonElement>('[data-rows-toggle]')].map((t) => ({ state: t.getAttribute('aria-expanded'), off: t.disabled })));
    expect(toggles.every((t: { state: string | null; off: boolean }) => t.state === null && t.off)).toBe(true);
    await context.close();
  });

  describe.each(['chromium', 'webkit'])('%s, phone', (engine) => {
    const PHONE = { width: 390, height: 844 };
    const sheetOpen = (page: Any) => page.evaluate(() => document.querySelector<HTMLDialogElement>('[data-rows-sheet]')!.open);

    it('an opened row puts the drawing and the live page above the text', async () => {
      const { page, context, errors } = await open(engine, '/projects', PHONE);
      const tops = await page.evaluate(() => {
        const panel = document.querySelector('#agent-blueprint [data-rows-panel]')!;
        const media = panel.querySelector('[data-panel-media]')!.getBoundingClientRect();
        const text = panel.querySelector('[data-panel-text]')!.getBoundingClientRect();
        return { media: media.bottom, text: text.top, width: media.width };
      });
      expect(tops.media).toBeLessThanOrEqual(tops.text);
      expect(Math.round(tops.width)).toBe(358);
      expect(errors).toEqual([]);
      await context.close();
    });

    it("the sheet's 2 px ink rule sits on the 1 px rail at x 16, beside the current entry, whose text stays at x 33", async () => {
      const { page, context } = await open(engine, '/projects', PHONE);
      await page.evaluate(() => {
        const list = document.querySelector('[data-rows-list]')!;
        window.scrollTo(0, list.getBoundingClientRect().top + window.scrollY + 200);
      });
      await expect.poll(() => page.getAttribute('[data-rows-bar]', 'data-shown')).toBe('');
      await page.click('[data-rows-sheet-open]');
      await expect.poll(() => sheetOpen(page)).toBe(true);
      await page.waitForTimeout(400);
      await page.evaluate(() => document.getAnimations().forEach((a) => a.finish()));
      const found = await page.evaluate(() => {
        const sheet = document.querySelector('[data-rows-sheet]')!;
        const rule = sheet.querySelector('[data-rows-rule]')!.getBoundingClientRect();
        const link = sheet.querySelector('a[aria-current="true"]')!;
        const box = link.getBoundingClientRect();
        return {
          rule: [rule.left, rule.right, rule.top, rule.height].map(Math.round),
          entry: [box.left, box.top, box.height].map(Math.round),
          rail: getComputedStyle(link).borderLeftWidth,
          text: Math.round(link.firstElementChild!.getBoundingClientRect().left),
        };
      });
      expect(found.entry[0]).toBe(16);
      expect(found.rail).toBe('1px');
      expect(found.rule).toEqual([16, 18, found.entry[1], found.entry[2]]);
      expect(found.text).toBe(33);
      await context.close();
    });

    it('the index bar arrives at the list and names the row in view; the sheet opens, and a choice there opens that row', async () => {
      const { page, context } = await open(engine, '/projects', PHONE);
      expect(await page.getAttribute('[data-rows-bar]', 'data-shown')).toBeNull();
      await page.evaluate(() => {
        const list = document.querySelector('[data-rows-list]')!;
        window.scrollTo(0, list.getBoundingClientRect().top + window.scrollY + 200);
      });
      await expect.poll(() => page.getAttribute('[data-rows-bar]', 'data-shown')).toBe('');
      expect(collapse(await page.textContent('[data-rows-bar-label]'))).toBe('Agent Blueprint');
      await page.click('[data-rows-sheet-open]');
      await expect.poll(() => sheetOpen(page)).toBe(true);
      await page.waitForTimeout(400);
      await page.keyboard.press('Escape');
      await expect.poll(() => sheetOpen(page)).toBe(false);
      expect(await page.evaluate(() => document.activeElement?.hasAttribute('data-rows-sheet-open'))).toBe(true);
      await page.click('[data-rows-sheet-open]');
      await expect.poll(() => sheetOpen(page)).toBe(true);
      await page.waitForTimeout(400);
      await page.click('[data-rows-sheet] a[href="#campaign-health"]');
      await page.waitForTimeout(1500);
      expect(await sheetOpen(page)).toBe(false);
      expect(await expanded(page, 'campaign-health')).toBe('true');
      const rowTop = await top(page, 'campaign-health');
      // under the sticky header (56) and the bar (64): the bar ends at 120, the row lands 16 px below it
      expect(rowTop).toBeGreaterThanOrEqual(120);
      expect(rowTop).toBeLessThanOrEqual(136);
      await context.close();
    });
  });
});
