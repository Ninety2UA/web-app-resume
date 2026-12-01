// The built Experience page (.vercel/output/static/experience/index.html; run the build first).
// - The protected text: every node the page marks data-protected says, word for word and in order, what the frozen
//   fixture says minus the allowed list beside it. tests/experience-text.test.ts guards src/content/experience.ts;
//   this file guards what the page renders from it. The expected text is read from the fixture with the DOM, not
//   from the extraction script or the content file.
// - Links: every fragment link names an id on the page; the protected links keep their targets.
// - The filter: each cell's count is the number of entries carrying its tag.
// - In real browsers, Chromium and WebKit (Safari's engine): deep links, the filter reset, rows without script,
//   print, the scroll spy and the phone index sheet.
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

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const STATIC = `${ROOT}/.vercel/output/static/`;
const PAGE = `${STATIC}experience/index.html`;
const parse = (html: string): Document => new JSDOM(html).window.document;
const collapse = (s: string) => s.replace(/\s+/g, ' ').trim();

const allowed = JSON.parse(readFileSync(`${ROOT}/tests/fixtures/experience-allowed-changes.json`, 'utf8')) as {
  changes: Array<{
    id: string;
    remove?: string[];
    removeLinks?: string[];
    removeSummaries?: Array<{ role: string; text: string }>;
    replaceLink?: { from: { text: string; href: string }; to: { text: string; href: string } };
    replacePlace?: { role: string; from: string; to: string };
    replaceText?: Array<{ from: string; to: string }>;
  }>;
  linkTargets: { map: Record<string, string> };
};

const BLOCK = new Set(['P', 'LI', 'UL', 'OL', 'DIV', 'SECTION', 'ARTICLE', 'HEADER', 'NAV', 'H1', 'H2', 'H3', 'H4', 'H5',
  'H6', 'FIELDSET', 'LEGEND', 'LABEL', 'BUTTON', 'DL', 'DT', 'DD']);

/** Text as a reader meets it: block elements are separated, inline runs (links, bold lead-ins) are not. */
function readable(node: Node): string {
  if (node.nodeType === 3) return node.textContent ?? '';
  if (node.nodeType !== 1) return '';
  const el = node as Element;
  if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE' || el.tagName === 'NOSCRIPT') return '';
  const inner = [...el.childNodes].map(readable).join('');
  return BLOCK.has(el.tagName) ? ` ${inner} ` : inner;
}

/** Removes the first occurrence of a whole phrase from collapsed text, failing loudly when it is not there. */
function removeOnce(text: string, phrase: string): string {
  const padded = ` ${text} `;
  const at = padded.indexOf(` ${phrase} `);
  if (at === -1) throw new Error(`allowed change names text the fixture does not have: ${phrase}`);
  return collapse(padded.slice(0, at) + ' ' + padded.slice(at + phrase.length + 2));
}

/**
 * The fixture's text and link targets with the allowed changes applied. One move that is layout, not text: the
 * board draws a role's tag ("Independent Consultant") at the top of its open panel, after the dates line, where the
 * old card printed it beside the title; the fixture's tag node is moved there before its text is read.
 */
function expectedFromFixture(): { text: string; hrefs: string[] } {
  const doc = parse(readFileSync(`${ROOT}/tests/fixtures/experience-source.html`, 'utf8'));
  const root = doc.getElementById('page-experience')!;
  for (const badge of root.querySelectorAll('article.exp-card h2 + span')) badge.parentElement!.parentElement!.append(badge);
  let text = collapse(readable(root));
  let hrefs = [...root.querySelectorAll('a')].map((a) => a.getAttribute('href') ?? '');
  for (const change of allowed.changes) {
    for (const phrase of change.remove ?? []) text = removeOnce(text, phrase);
    for (const { text: summary } of change.removeSummaries ?? []) text = removeOnce(text, summary);
    for (const href of change.removeLinks ?? []) hrefs.splice(hrefs.indexOf(href), 1);
    if (change.replaceLink) {
      const { from, to } = change.replaceLink;
      text = text.replace(from.text, to.text);
      hrefs = hrefs.map((h) => (h === from.href ? to.href : h));
    }
    for (const { from, to } of change.replaceText ?? []) {
      // the page's text is read with its line breaks and double spaces collapsed, and so is the fixture's
      if (text.split(from.trim()).length !== 2) throw new Error(`replaceText does not match once: ${from}`);
      text = text.replace(from.trim(), () => to.trim());
    }
    if (change.replacePlace) {
      // a role's place, the text after its dates' middle dot
      const { from, to } = change.replacePlace;
      if (text.split(` · ${from} `).length !== 2) throw new Error(`replacePlace does not match once: ${from}`);
      text = text.replace(` · ${from} `, ` · ${to} `);
    }
  }
  return { text, hrefs: hrefs.map((h) => allowed.linkTargets.map[h] ?? h) };
}

/** The page's protected nodes (outermost only), their text in document order and the links inside them. */
function protectedOnPage(doc: Document): { text: string; hrefs: string[] } {
  const nodes = [...doc.querySelectorAll('[data-protected]')].filter((el) => !el.parentElement?.closest('[data-protected]'));
  return {
    text: collapse(nodes.map(readable).join(' ')),
    hrefs: nodes.flatMap((el) => [...el.querySelectorAll('a')].map((a) => a.getAttribute('href') ?? '')),
  };
}

describe('the built Experience page', () => {
  let doc: Document;
  beforeAll(() => {
    if (!existsSync(PAGE)) throw new Error(`no prerendered page at ${PAGE}: run the build first`);
    doc = parse(readFileSync(PAGE, 'utf8'));
  });

  describe('the protected text', () => {
    it('says what the frozen fixture says, minus the allowed changes, and nothing else', () => {
      const { text } = protectedOnPage(doc);
      expect(text.length).toBeGreaterThan(10000);
      expect(text).toBe(expectedFromFixture().text);
    });

    it('keeps every link target, with only the allowed and mapped changes', () => {
      expect(protectedOnPage(doc).hrefs).toEqual(expectedFromFixture().hrefs);
    });

    it('carries the allowed changes and no protected text outside the marked nodes', () => {
      const all = collapse(readable(doc.querySelector('main')!));
      expect(all).not.toContain('Background');
      expect(all).not.toContain('Interested in working together?');
      expect(all).not.toContain('ninety2ua.github.io/agent-triforge');
      expect(doc.querySelector('main a[href="#projects"]')).toBeNull();
      expect(doc.querySelector('[data-protected] a[href="/projects"]')?.textContent).toBe('dbenger.com/#projects');
    });
  });

  describe('where he lives', () => {
    // The site no longer says where Dominik lives or works from. The fixture's only Berlin is the current role's
    // place, which the allowed list replaces with how he works; no past role was in Berlin, so none may remain.
    const said = (root: Element) =>
      collapse(readable(root)) +
      ' ' +
      [...root.querySelectorAll('[alt], [aria-label], [title]')]
        .map((el) => ['alt', 'aria-label', 'title'].map((a) => el.getAttribute(a) ?? '').join(' '))
        .join(' ');

    it('the current role says how he works, not where; past roles keep their cities', () => {
      const dates = doc.querySelector('#product-analytics-ai [data-row-dates]')!;
      expect(collapse(dates.textContent ?? '')).toBe('Feb 2025 – Present · Remote, CET time zone');
      expect(collapse(doc.querySelector('#senior-analytical-lead [data-row-dates]')!.textContent ?? '')).toBe(
        'Sep 2021 – Feb 2025 · Amsterdam, Netherlands',
      );
    });

    it('the page content, the hero computer included, names no Berlin', () => {
      expect(said(doc.querySelector('main')!)).not.toMatch(/berlin/i);
    });

    it('nothing on the whole page names Berlin, the shared header, clock and footer included', () => {
      expect(said(doc.body)).not.toMatch(/berlin/i);
      expect(doc.title).not.toMatch(/berlin/i);
    });
  });

  describe('links', () => {
    it('every fragment link on the page names an id that exists', () => {
      const links = [...doc.querySelectorAll('a[href]')]
        .map((a) => a.getAttribute('href')!)
        .filter((href) => href.startsWith('#') || href.startsWith('/experience#'));
      expect(links.length).toBeGreaterThanOrEqual(18);
      const missing = links.filter((href) => !doc.getElementById(decodeURIComponent(href.split('#')[1])));
      expect(missing).toEqual([]);
    });

    it('the index links each role and the education entry by its slug, in page order', () => {
      const index = doc.querySelector('[data-rows-index]')!;
      expect([...index.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual([
        '#product-analytics-ai',
        '#senior-analytical-lead',
        '#technical-apps-lead',
        '#account-manager',
        '#analytical-consultant-intern',
        '#business-development-manager',
        '#marketing-analyst-intern',
        '#marketing-and-business-intelligence-intern',
        '#rochester-institute-of-technology',
      ]);
    });

    it('the hero computer is a picture whose folders and career lines are pointer targets for real rows', () => {
      const screen = doc.querySelector('[data-computer-screen]')!;
      expect(screen.getAttribute('aria-hidden')).toBe('true');
      const targets = [...screen.querySelectorAll('[data-rows-target]')];
      expect(targets.length).toBeGreaterThanOrEqual(10);
      for (const target of targets) {
        expect(target.getAttribute('tabindex')).toBe('-1');
        expect(doc.getElementById(target.getAttribute('data-rows-target')!)?.hasAttribute('data-rows-item')).toBe(true);
      }
    });
  });

  describe('the filter', () => {
    const cells = () =>
      [...doc.querySelectorAll('[data-rows-filter] label')].map((label) => ({
        value: label.querySelector('input')!.getAttribute('value')!,
        name: collapse(label.querySelector('[data-protected]')!.textContent ?? ''),
        count: Number(label.querySelector('[data-filter-count]')!.textContent),
      }));

    it('is a group of six radio cells, each with its count; Q Agency now counts in Leadership and Analytics', () => {
      expect(doc.querySelector('[data-rows-filter]')!.tagName).toBe('FIELDSET');
      expect(cells().map((c) => [c.name, c.count])).toEqual([
        ['All Experience', 9],
        ['Apps & Gaming', 4],
        ['Retail & FMCG', 5],
        ['Leadership', 3],
        ['Analytics', 5],
        ['AI & Innovation', 1],
      ]);
      expect(doc.querySelector('[data-rows-filter] input:checked')?.getAttribute('value')).toBe('all');
    });

    it('counts exactly the entries that carry each tag', () => {
      const items = [...doc.querySelectorAll('[data-rows-list] [data-rows-item]')];
      expect(items.length).toBe(9);
      for (const { value, count } of cells()) {
        const carrying = value === 'all' ? items : items.filter((i) => (i.getAttribute('data-rows-tags') ?? '').split(' ').includes(value));
        expect(carrying.length, value).toBe(count);
      }
    });

    it('tags Business Development Manager (Q Agency) with Leadership and Analytics', () => {
      expect(doc.getElementById('business-development-manager')!.getAttribute('data-rows-tags')).toBe('leadership analytics');
    });
  });

  describe('the rows', () => {
    it('are h2 buttons; the first role is open as drawn, every other panel waits hidden until found', () => {
      const roles = [...doc.querySelectorAll('[data-rows-item]')].filter((i) => i.querySelector('[data-rows-toggle]'));
      expect(roles.length).toBe(8);
      roles.forEach((role, i) => {
        const button = role.querySelector('[data-rows-toggle]')!;
        expect(button.tagName).toBe('BUTTON');
        expect(button.parentElement!.tagName).toBe('H2');
        const panel = doc.getElementById(button.getAttribute('aria-controls')!)!;
        expect(panel.hasAttribute('data-rows-panel')).toBe(true);
        // without the script every panel shows, so the button arrives disabled and states nothing; the engine sets both
        expect(button.hasAttribute('aria-expanded')).toBe(false);
        expect(button.hasAttribute('disabled')).toBe(true);
        expect(panel.getAttribute('hidden')).toBe(i === 0 ? null : 'until-found');
      });
      // Education has nothing to open
      expect(doc.querySelector('#rochester-institute-of-technology [data-rows-toggle]')).toBeNull();
    });

    it('reveals every panel when script is off, through a style the page policy allows', () => {
      const style = doc.querySelector('noscript style')!;
      expect(style.textContent).toContain('[data-rows-panel][hidden]');
      const policy = doc.querySelector('meta[http-equiv="content-security-policy"]')?.getAttribute('content') ?? '';
      const hash = createHash('sha256').update(style.textContent ?? '').digest('base64');
      expect(policy).toContain(`'sha256-${hash}'`);
    });

    it('ends on the shared close (its own script may follow it)', () => {
      const last = [...doc.querySelector('main')!.children].filter((el) => el.tagName !== 'SCRIPT').at(-1)!;
      expect(last.hasAttribute('data-close')).toBe(true);
    });
  });
});

describe('in a browser', { timeout: 60000 }, () => {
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
    await page.goto(`${origin}${path}`);
    await page.evaluate(() => document.fonts.ready);
    return { page, context, errors };
  }

  const expanded = (page: Any, slug: string) => page.getAttribute(`#${slug} [data-rows-toggle]`, 'aria-expanded');
  const top = (page: Any, slug: string) => page.evaluate((s: string) => Math.round(document.getElementById(s)!.getBoundingClientRect().top), slug);
  const settle = (page: Any) => page.waitForTimeout(700);

  describe.each(['chromium', 'webkit'])('%s, desktop', (engine) => {
    it('/experience#<slug> opens that row on load with its line 32 px under the nav; a later hashchange opens the next', async () => {
      const { page, context, errors } = await open(engine, '/experience#account-manager');
      await settle(page);
      expect(await expanded(page, 'account-manager')).toBe('true');
      expect(await top(page, 'account-manager')).toBe(96);
      await page.evaluate(() => (location.hash = '#technical-apps-lead'));
      await settle(page);
      expect(await expanded(page, 'technical-apps-lead')).toBe('true');
      expect(await expanded(page, 'account-manager')).toBe('true');
      expect(await top(page, 'technical-apps-lead')).toBe(96);
      expect(errors).toEqual([]);
      await context.close();
    });

    it('a deep link to a row the filter hides resets the filter to All and opens the row', async () => {
      const { page, context } = await open(engine, '/experience');
      await page.click('[data-rows-filter] label:has(input[value="leadership"])');
      await settle(page);
      expect(await page.isVisible('#account-manager')).toBe(false);
      await page.evaluate(() => (location.hash = '#account-manager'));
      await settle(page);
      expect(await page.evaluate(() => document.querySelector<HTMLInputElement>('[data-rows-filter] input:checked')!.value)).toBe('all');
      expect(await page.isVisible('#account-manager')).toBe(true);
      expect(await expanded(page, 'account-manager')).toBe('true');
      expect(await top(page, 'account-manager')).toBe(96);
      await context.close();
    });

    it('the filter hides the roles without its tag and the group heads left empty', async () => {
      const { page, context } = await open(engine, '/experience');
      await page.click('[data-rows-filter] label:has(input[value="innovation"])');
      await settle(page);
      const shown = await page.evaluate(() =>
        [...document.querySelectorAll('[data-rows-list] [data-rows-item]')].filter((e) => (e as HTMLElement).offsetParent).map((e) => e.id));
      expect(shown).toEqual(['product-analytics-ai']);
      expect(await page.evaluate(() => [...document.querySelectorAll('[data-rows-list] [data-rows-group]')].filter((g) => (g as HTMLElement).offsetParent).length)).toBe(1);
      await context.close();
    });

    it('a row button opens and closes its panel', async () => {
      const { page, context } = await open(engine, '/experience');
      const button = '#business-development-manager [data-rows-toggle]';
      await page.click(button);
      await settle(page);
      expect(await page.getAttribute(button, 'aria-expanded')).toBe('true');
      expect(await page.isVisible('#business-development-manager [data-rows-panel] li')).toBe(true);
      await page.click(button);
      await settle(page);
      expect(await page.getAttribute(button, 'aria-expanded')).toBe('false');
      // on a busy machine the closing takes longer than settle waits
      await expect.poll(() => page.isVisible('#business-development-manager [data-rows-panel] li')).toBe(false);
      await context.close();
    });

    it('an index link opens the row, lands it under the nav, focuses its button and marks itself', async () => {
      const { page, context } = await open(engine, '/experience');
      await page.click('[data-rows-index] a[href="#technical-apps-lead"]');
      await page.waitForTimeout(1500);
      expect(await expanded(page, 'technical-apps-lead')).toBe('true');
      // on a busy machine the scroll takes longer than the wait above
      await expect.poll(() => top(page, 'technical-apps-lead')).toBe(96);
      expect(await page.evaluate(() => document.activeElement?.closest('[data-rows-item]')?.id)).toBe('technical-apps-lead');
      expect(await page.evaluate(() => location.hash)).toBe('#technical-apps-lead');
      expect(await page.getAttribute('[data-rows-index] a[href="#technical-apps-lead"]', 'aria-current')).toBe('true');
      await context.close();
    });

    it('print shows every row open and no index', async () => {
      const { page, context } = await open(engine, '/experience');
      await page.emulateMedia({ media: 'print' });
      const closed = await page.evaluate(() =>
        [...document.querySelectorAll('[data-rows-panel]')].filter((p) => (p as HTMLElement).getBoundingClientRect().height === 0).length);
      expect(closed).toBe(0);
      expect(await page.isVisible('[data-rows-index]')).toBe(false);
      await context.close();
    });

    it('print shows every row, the ones a filter hides too, and the filter stays as chosen on screen', async () => {
      const { page, context } = await open(engine, '/experience');
      await page.click('[data-rows-filter] label:has(input[value="leadership"])');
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
      expect(await page.evaluate(() => document.querySelector<HTMLInputElement>('[data-rows-filter] input:checked')!.value)).toBe('leadership');
      await context.close();
    });
  });

  it('with script off, every panel is readable (chromium)', async () => {
    const { page, context } = await open('chromium', '/experience', undefined, { javaScriptEnabled: false });
    const heights = await page.evaluate(() =>
      [...document.querySelectorAll('[data-rows-panel]')].map((p) => (p as HTMLElement).getBoundingClientRect().height));
    expect(heights.length).toBe(8);
    expect(heights.every((h: number) => h > 50)).toBe(true);
    // with every panel open and nothing to toggle, no row button says "collapsed" or takes a Tab stop
    const toggles = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLButtonElement>('[data-rows-toggle]')].map((t) => ({ state: t.getAttribute('aria-expanded'), off: t.disabled })));
    expect(toggles.every((t: { state: string | null; off: boolean }) => t.state === null && t.off)).toBe(true);
    await context.close();
  });

  it('with the script file failed, closed panels stay findable: hidden until found, not removed (chromium)', async () => {
    const context = await browsers.chromium.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    await page.route('**/_astro/*.js', (route: Any) => route.abort());
    await page.goto(`${origin}/experience`);
    const states = await page.evaluate(() =>
      [...document.querySelectorAll('[data-rows-panel][hidden]')].map((p) => [p.getAttribute('hidden'), getComputedStyle(p).display, getComputedStyle(p).contentVisibility]));
    expect(states.length).toBe(7);
    for (const state of states) expect(state).toEqual(['until-found', 'block', 'hidden']);
    await context.close();
  });

  describe.each(['chromium', 'webkit'])('%s, phone', (engine) => {
    const PHONE = { width: 390, height: 844 };
    const sheetOpen = (page: Any) => page.evaluate(() => document.querySelector<HTMLDialogElement>('[data-rows-sheet]')!.open);
    const focusOnChevron = (page: Any) => page.evaluate(() => document.activeElement?.hasAttribute('data-rows-sheet-open'));

    async function atList(page: Any) {
      await page.evaluate(() => {
        const list = document.querySelector('[data-rows-list]')!;
        window.scrollTo(0, list.getBoundingClientRect().top + window.scrollY + 200);
      });
      await expect.poll(() => page.getAttribute('[data-rows-bar]', 'data-shown')).toBe('');
    }
    async function openSheet(page: Any) {
      await page.click('[data-rows-sheet-open]');
      await expect.poll(() => sheetOpen(page)).toBe(true);
      await page.waitForTimeout(400);
    }
    async function closedWithFocusBack(page: Any) {
      await expect.poll(() => sheetOpen(page)).toBe(false);
      expect(await focusOnChevron(page)).toBe(true);
      expect(await page.getAttribute('[data-rows-sheet-open]', 'aria-expanded')).toBe('false');
    }

    it('every row sets its dates 6 px under the company line, and the closed rows run 114 to 154 px as the board draws them', async () => {
      const { page, context } = await open(engine, '/experience', PHONE);
      const rows = await page.evaluate(() =>
        // the role rows (an education entry has no company line)
        [...document.querySelectorAll<HTMLElement>('.xrow')].filter((row) => row.querySelector('.xrow__company') && row.querySelector('.xrow__dates > span')).map((row) => {
          const company = row.querySelector('.xrow__company')!.getBoundingClientRect();
          const dates = row.querySelector('.xrow__dates > span')!.getBoundingClientRect();
          return { id: row.id, open: row.hasAttribute('data-open'), gap: Math.round(dates.top - company.bottom), height: Math.round(row.getBoundingClientRect().height) };
        }),
      );
      expect(rows.length).toBeGreaterThan(5);
      // the Education row draws no dates line, so it is 133 px with its rule, as on the board (not 6 px more)
      const education = await page.evaluate(() => document.querySelector('#rochester-institute-of-technology')!.getBoundingClientRect().height);
      expect(Math.round(education)).toBe(133);
      for (const row of rows) {
        expect(row.gap, row.id).toBe(6);
        if (!row.open) {
          expect(row.height, row.id).toBeGreaterThanOrEqual(114);
          expect(row.height, row.id).toBeLessThanOrEqual(155);
        }
      }
      await context.close();
    });

    it('the index bar is absent on the first screen and arrives when the list reaches the top, naming the role in view', async () => {
      const { page, context } = await open(engine, '/experience', PHONE);
      expect(await page.getAttribute('[data-rows-bar]', 'data-shown')).toBeNull();
      await atList(page);
      expect(collapse(await page.textContent('[data-rows-bar-label]'))).toBe('2025+ Product, Analytics & AI');
      await context.close();
    });

    it('the sheet closes by Escape, its close cell, a scrim tap, a bar tap and a swipe, and focus returns to the chevron', async () => {
      const { page, context, errors } = await open(engine, '/experience', PHONE);
      await atList(page);

      await openSheet(page);
      await page.keyboard.press('Escape');
      await closedWithFocusBack(page);

      await openSheet(page);
      await page.click('[data-rows-sheet-close]');
      await closedWithFocusBack(page);

      await openSheet(page);
      const sheetTop = await page.evaluate(() => document.querySelector('[data-rows-sheet]')!.getBoundingClientRect().top);
      expect(sheetTop).toBeGreaterThan(100);
      await page.mouse.click(195, Math.round(sheetTop / 2) + 40);
      await closedWithFocusBack(page);

      await openSheet(page);
      const bar = await page.evaluate(() => {
        const r = document.querySelector('[data-rows-bar]')!.getBoundingClientRect();
        return { x: r.left + 120, y: r.top + r.height / 2 };
      });
      await page.mouse.click(bar.x, bar.y);
      await closedWithFocusBack(page);

      await openSheet(page);
      const grab = await page.evaluate(() => {
        const r = document.querySelector('[data-rows-sheet-grab]')!.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      });
      await page.mouse.move(grab.x, grab.y);
      await page.mouse.down();
      for (let dy = 20; dy <= 320; dy += 20) await page.mouse.move(grab.x, grab.y + dy);
      await page.mouse.up();
      await closedWithFocusBack(page);

      expect(errors).toEqual([]);
      await context.close();
    });

    it("the sheet's 2 px ink rule sits on the 1 px rail at x 16, beside the current entry, whose text stays at x 33", async () => {
      const { page, context } = await open(engine, '/experience', PHONE);
      await atList(page);
      await openSheet(page);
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

    it('widening past 1024 px with the sheet open closes it, gives the header back and moves focus to the desktop index', async () => {
      const { page, context, errors } = await open(engine, '/experience', PHONE);
      await atList(page);
      await page.focus('[data-rows-sheet-open]');
      await page.keyboard.press('Enter');
      await expect.poll(() => sheetOpen(page)).toBe(true);
      await page.waitForTimeout(400);
      await page.setViewportSize({ width: 1100, height: 844 });
      await expect.poll(() => sheetOpen(page)).toBe(false);
      const state = await page.evaluate(() => {
        const lockup = document.querySelector('.site-header__lockup')!;
        const r = lockup.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        const a = document.activeElement;
        return {
          modal: document.querySelector('[data-rows-sheet]')!.matches(':modal'),
          expanded: document.querySelector('[data-rows-sheet-open]')!.getAttribute('aria-expanded'),
          headerHit: !!hit && lockup.contains(hit),
          // the entry that was current when the window widened, in the index the desktop shows
          focusInIndex: !!a && !a.closest('dialog') && !!a.closest('[data-rows-index]') && a.matches('a[href^="#"]'),
          focusShown: !!a && a.getClientRects().length > 0,
        };
      });
      expect(state).toEqual({ modal: false, expanded: 'false', headerHit: true, focusInIndex: true, focusShown: true });
      // the page behind is no longer inert: the header takes focus again
      await page.focus('.site-header__lockup');
      expect(await page.evaluate(() => document.activeElement?.matches('.site-header__lockup'))).toBe(true);
      expect(errors).toEqual([]);
      await context.close();
    });

    it.each([
      ['/experience', 'technical-apps-lead'],
      ['/projects', 'pmax-performance-pack'],
      ['/collaboration', 'workshops'],
    ])('widening %s with the sheet open at %s keeps focus on screen, and the next Tab goes on down from there', async (path, id) => {
      const { page, context, errors } = await open(engine, path, PHONE);
      await page.evaluate((s: string) => document.getElementById(s)!.scrollIntoView(), id);
      await expect.poll(() => page.getAttribute('[data-rows-bar]', 'data-shown')).toBe('');
      await page.waitForTimeout(250);
      await page.focus('[data-rows-sheet-open]');
      await page.keyboard.press('Enter');
      await expect.poll(() => sheetOpen(page)).toBe(true);
      await page.waitForTimeout(400);
      await page.setViewportSize({ width: 1440, height: 900 });
      await expect.poll(() => sheetOpen(page)).toBe(false);
      await page.waitForTimeout(300);
      const where = () =>
        page.evaluate(() => {
          const a = document.activeElement;
          if (!a || a === document.body) return { onScreen: false, what: 'body', y: scrollY };
          const box = a.getBoundingClientRect();
          const header = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
          return { onScreen: box.top >= header - 1 && box.bottom <= innerHeight + 1, what: a.outerHTML.slice(0, 90), y: scrollY };
        });
      const after = await where();
      expect(after.onScreen, after.what).toBe(true);
      // WebKit's Tab, as Safari's by default, skips buttons and links, so the order is read in Chromium: the next Tab
      // goes on down the page from the place kept, never back to the top
      if (engine === 'chromium') {
        await page.keyboard.press('Tab');
        const next = await where();
        expect(next.onScreen, next.what).toBe(true);
        expect(next.y, next.what).toBeGreaterThanOrEqual(after.y - 1);
      }
      expect(errors).toEqual([]);
      await context.close();
    });

    it.each(['/experience', '/projects'])('on a phone on its side (768 x 390) the index follows %s down the list, row by row', async (path) => {
      const { page, context } = await open(engine, path, { width: 768, height: 390 });
      await atList(page);
      const ids: string[] = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('[data-rows-item]')].filter((el) => !el.hidden).slice(1, 5).map((el) => el.id),
      );
      expect(ids.length).toBe(4);
      for (const id of ids) {
        // the row brought to the reading line (the header, the bar and the row's own margin), as a wheel would
        await page.evaluate((s: string) => {
          const el = document.getElementById(s)!;
          const line = (parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0) + (parseFloat(getComputedStyle(el).scrollMarginTop) || 0);
          window.scrollTo({ top: el.getBoundingClientRect().top + scrollY - line + 8, behavior: 'instant' });
        }, id);
        await expect
          .poll(() => page.evaluate(() => document.querySelector('[data-rows-sheet] a[aria-current="true"]')?.getAttribute('href')), { timeout: 2000 })
          .toBe(`#${id}`);
      }
      await context.close();
    });

    it('choosing a role in the sheet closes it and opens that row under the bar', async () => {
      const { page, context } = await open(engine, '/experience', PHONE);
      await atList(page);
      await openSheet(page);
      await page.click('[data-rows-sheet] a[href="#marketing-analyst-intern"]');
      await page.waitForTimeout(1500);
      expect(await sheetOpen(page)).toBe(false);
      expect(await expanded(page, 'marketing-analyst-intern')).toBe('true');
      const rowTop = await top(page, 'marketing-analyst-intern');
      // under the sticky header (56) and the bar (64): the bar ends at 120, the row lands 16 px below it
      expect(rowTop).toBeGreaterThanOrEqual(120);
      expect(rowTop).toBeLessThanOrEqual(136);
      await context.close();
    });
  });
});
