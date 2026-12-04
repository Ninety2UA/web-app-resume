// The built Home page (.vercel/output/static/index.html; run the build first): every string of src/content/home.ts
// on the page, the sections in the board's order, no word of where he lives or works from (ruling 112c), and in a real
// browser (Playwright) the two paths that need one: the Ask form with JavaScript off, and the workstation link.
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
import { home } from '../src/content/home';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const STATIC = `${ROOT}/.vercel/output/static/`;
const squash = (s: string) => s.replace(/\s+/g, ' ').trim();
const text = (el: Element | null | undefined) => squash(el?.textContent ?? '');

let html = '';
let doc: Document;
beforeAll(() => {
  if (!existsSync(`${STATIC}index.html`)) throw new Error(`no prerendered site in ${STATIC}: run the build first`);
  html = readFileSync(`${STATIC}index.html`, 'utf8');
  doc = new JSDOM(html).window.document;
});

/** Every string reachable from a value, with its path. */
function strings(value: unknown, path = ''): Array<{ path: string; text: string }> {
  if (typeof value === 'string') return [{ path, text: value }];
  if (Array.isArray(value)) return value.flatMap((v, i) => strings(v, `${path}[${i}]`));
  if (value && typeof value === 'object')
    return Object.entries(value).flatMap(([k, v]) => strings(v, path ? `${path}.${k}` : k));
  return [];
}

describe('the built Home', () => {
  it('shows every string of home.ts, and links every address it names', () => {
    const main = doc.querySelector('main')!;
    const shown = text(main);
    const hrefs = new Set([...main.querySelectorAll('a[href]')].map((a) => a.getAttribute('href')));
    const all = strings(home);
    // the state lines show only when Ask is working or cannot answer; slugs are ids and segment types are tags
    const words = all.filter(({ path, text }) =>
      !path.startsWith('ask.states') && !/\.(slug|href|type)$/.test(path) && path !== 'ask.window.placeholder' && text !== '');
    const missing = words.filter(({ text }) => !shown.includes(squash(text))).map(({ path, text }) => `${path}: ${text}`);
    expect(missing).toEqual([]);
    const links = all.filter(({ path }) => /\.href$/.test(path)).map(({ text }) => text);
    expect(links.filter((href) => !hrefs.has(href))).toEqual([]);
    expect(main.querySelector('#ask-question')?.getAttribute('placeholder')).toBe(home.ask.window.placeholder);
  });

  it('has the section headings in the board order, then the close last in main', () => {
    const headings = [...doc.querySelectorAll('main h1, main h2')].map(text);
    expect(headings).toEqual([
      'Dominik Benger',
      'What I do now',
      'Ask about my experience',
      'Things I built',
      'Before this, Google',
      'What you can hire me for',
      'Audit, build, operate',
      "Tell me what you're working on.",
    ]);
    // the close's own module script may follow it; no content does
    const last = [...doc.querySelector('main')!.children].filter((el) => el.tagName !== 'SCRIPT').at(-1);
    expect(last?.matches('[data-close]')).toBe(true);
  });

  it('carries the "Ask your AI about me" toolbar in the hero, at the hero size', () => {
    const toolbar = doc.querySelector('[data-home-hero] [data-ask-ai]');
    expect(toolbar?.classList.contains('ai-toolbar--hero')).toBe(true);
  });

  it('has no "How I Built This Web App" button and no ebook link', () => {
    expect(html).not.toMatch(/How I Built This Web App/i);
    expect([...doc.querySelectorAll('a, button')].filter((el) => /how i built|ebook/i.test(text(el)))).toEqual([]);
  });

  it('never says Berlin, in its words or its attributes, the close included; the Now cell reads "Remote"', () => {
    const shown = [...doc.querySelectorAll('script, style')].reduce(
      (all, el) => all.replace(el.textContent ?? '', ''),
      doc.documentElement.textContent ?? '',
    );
    const attributes = [...doc.querySelectorAll('*:not(script):not(style)')].flatMap((el) =>
      [...el.attributes].map((a) => `${el.tagName.toLowerCase()} ${a.name}="${a.value}"`),
    );
    expect([shown, ...attributes].filter((s) => /Berlin/.test(s)).map((s) => s.slice(0, 160))).toEqual([]);
    expect([...doc.querySelectorAll('.home-now__title')].map(text)).toEqual([
      '8 years at Google', 'Remote', 'Growth and code', 'Agent systems', 'Data products', 'Automation',
    ]);
    // ruling 144a: the third block, with a drawing of its own (a chart and code, and the square where they meet)
    const third = doc.querySelectorAll('.home-now__cell')[2];
    expect(text(third.querySelector('.home-now__text')!)).toBe('I work on user acquisition and build the tools that measure it.');
    expect([...third.querySelectorAll('svg path')].map((p) => p.getAttribute('d'))).toEqual([
      'M6 21L12 14L17 17L23 8',
      'M47 22L43 26L47 30M53 22L57 26L53 30',
    ]);
  });

  it('keeps the past cities: the career internship reads Zagreb', () => {
    const rows = [...doc.querySelectorAll('[data-career-row]')].map(text);
    expect(rows.find((row) => row.includes('Analytical Consultant Intern'))).toContain('Zagreb');
  });

  it('covers the inert workstation picture with one empty link named for the Ask section', () => {
    const links = doc.querySelectorAll('a[data-station-link]');
    expect(links).toHaveLength(1);
    const link = links[0];
    expect(link.getAttribute('href')).toBe('#ask');
    expect(link.getAttribute('aria-label')).toBe('Ask about my experience');
    // no visible word inside the link can disagree with its name (axe label-content-name-mismatch, WCAG 2.5.3)
    expect(link.childNodes).toHaveLength(0);
    const root = link.parentElement!;
    expect(root.hasAttribute('data-station')).toBe(true);
    const stage = root.querySelector('.home-station__stage')!;
    expect(stage.hasAttribute('inert')).toBe(true);
    expect(stage.getAttribute('aria-hidden')).toBe('true');
    expect(stage.querySelectorAll('a, button, input, [tabindex]')).toHaveLength(0);
    expect(doc.getElementById('ask')?.tagName).toBe('SECTION');
  });

  it('lets the question field hold what the Ask route reads, 500 characters, and no more', () => {
    expect(doc.getElementById('ask-question')?.getAttribute('maxlength')).toBe('500');
  });
  it('moves the demo sign-in from the Google Ads health head to a line under each Health link (ruling 198)', () => {
    // no group head has a second line any more
    for (const name of doc.querySelectorAll('.home-work__group-name'))
      expect([...name.children].map((el) => el.tagName)).toEqual(['H3']);
    const heads = [...doc.querySelectorAll('.home-work__head-cell')];
    expect(heads.filter((head) => /sign in/i.test(text(head)))).toEqual([]);
    const lines = [...doc.querySelectorAll('.home-work__signin')];
    expect(lines.map((line) => line.closest('.home-work__cell')?.querySelector('h4')?.textContent)).toEqual([
      'Creative Health', 'Campaign Health', 'Geo Health',
    ]);
    for (const line of lines) {
      expect(line.tagName).toBe('P');
      expect(text(line)).toBe('Sign in with demo@three-dots.dev');
      expect(line.querySelector('span')?.textContent).toBe('demo@three-dots.dev');
      // under the cell's link, and outside it, so the link keeps its name "Live demo"
      expect(line.previousElementSibling?.matches('a.home-work__link')).toBe(true);
      expect(text(line.previousElementSibling)).toBe('Live demo');
    }
    expect(text(doc.querySelector('.home-work__board')).match(/demo@three-dots\.dev/g)).toHaveLength(3);
  });
});

describe('in a browser', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  type Page = any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let browser: any;
  let server: Server;
  let origin = '';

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

  const focusedId = (page: Page) => page.evaluate(() => document.activeElement?.id ?? '');
  const askInView = (page: Page) =>
    page.evaluate(() => {
      const box = document.getElementById('ask')!.getBoundingClientRect();
      return box.top < innerHeight && box.bottom > 0;
    });

  it('with JavaScript off, a typed question submits to /experience with an empty query string', async () => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto(`${origin}/`);
    await page.fill('#ask-question', 'What did you do at Google?');
    await Promise.all([page.waitForURL(/\/experience/), page.press('#ask-question', 'Enter')]);
    const url = new URL(page.url());
    expect(url.pathname).toBe('/experience');
    expect(url.search).toBe('');
    await context.close();
  }, 30000);

  it.each([
    ['a click', (page: Page) => page.click('a[data-station-link]')],
    ['Enter', async (page: Page) => {
      await page.focus('a[data-station-link]');
      await page.keyboard.press('Enter');
    }],
  ])('the workstation link reaches the Ask field by %s', async (_how, activate) => {
    for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      const page = await browser.newPage({ viewport: size, reducedMotion: 'reduce' });
      await page.goto(`${origin}/`);
      expect(await askInView(page)).toBe(false);
      await activate(page);
      await expect.poll(() => focusedId(page)).toBe('ask-question');
      expect(await askInView(page)).toBe(true);
      await page.close();
    }
  }, 30000);

  it('as the question nears its 500 characters a line under the field says how many are left (ruling 132b)', async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.goto(`${origin}/`);
    await page.locator('#ask').scrollIntoViewIfNeeded();
    await page.waitForSelector('#ask astro-island:not([ssr])');
    const line = () =>
      page.evaluate(() => ({
        text: document.getElementById('ask-left')?.textContent ?? null,
        describedBy: document.getElementById('ask-question')!.getAttribute('aria-describedby'),
      }));
    await page.fill('#ask-question', 'a'.repeat(449));
    expect(await line()).toEqual({ text: null, describedBy: null });
    await page.fill('#ask-question', 'a'.repeat(450));
    expect(await line()).toEqual({ text: '50 characters left', describedBy: 'ask-left' });
    await page.fill('#ask-question', 'a'.repeat(499));
    expect((await line()).text).toBe('1 character left');
    // the field stops at 500, and the line says so
    await page.fill('#ask-question', 'a'.repeat(520));
    expect(await page.inputValue('#ask-question')).toHaveLength(500);
    expect((await line()).text).toBe('0 characters left');
    await page.fill('#ask-question', 'short');
    expect(await line()).toEqual({ text: null, describedBy: null });
    await page.close();
  }, 30000);

  it('Enter in the field sends the question and streams the answer in place', async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const sent: string[] = [];
    await page.route('**/api/ai/experience-qa', async (route: { request(): { postData(): string }; fulfill(o: object): Promise<void> }) => {
      sent.push(JSON.parse(route.request().postData()).question);
      await route.fulfill({
        status: 200,
        contentType: 'text/plain; charset=utf-8',
        body: 'He built Agent Blueprint, at agent-blueprint.dbenger.com.\u001E{"ok":true}',
      });
    });
    await page.goto(`${origin}/`);
    await page.locator('#ask').scrollIntoViewIfNeeded();
    await page.waitForSelector('#ask astro-island:not([ssr])');
    await page.fill('#ask-question', 'Which AI agents have you shipped?');
    await page.press('#ask-question', 'Enter');
    await expect.poll(() => page.locator('[data-ask-answer]').textContent()).toContain('He built Agent Blueprint');
    expect(sent).toEqual(['Which AI agents have you shipped?']);
    expect(new URL(page.url()).pathname).toBe('/');
    expect(await page.locator('[data-ask-answer] a').getAttribute('href')).toBe('https://agent-blueprint.dbenger.com');
    await page.close();
  }, 30000);

  it('a suggestion tapped on the phone before Ask has hydrated fills the field and is sent once it has', async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const sent: string[] = [];
    await page.route('**/api/ai/experience-qa', async (route: { request(): { postData(): string }; fulfill(o: object): Promise<void> }) => {
      sent.push(JSON.parse(route.request().postData()).question);
      await route.fulfill({ status: 200, contentType: 'text/plain; charset=utf-8', body: 'He built Agent Blueprint.\u001E{"ok":true}' });
    });
    await page.goto(`${origin}/`);
    // Ask is far below the phone's first screen, so its island has not hydrated; the tap reaches the server's button
    expect(await page.locator('#ask astro-island[ssr]').count()).toBe(1);
    const question = await page.evaluate(() => {
      const chip = document.querySelector<HTMLButtonElement>('.home-ask__chip')!;
      chip.click();
      return chip.textContent!.trim();
    });
    expect(await page.inputValue('#ask-question')).toBe(question);
    await page.locator('#ask').scrollIntoViewIfNeeded();
    await page.waitForSelector('#ask astro-island:not([ssr])');
    await expect.poll(() => page.locator('[data-ask-answer]').textContent(), { timeout: 5000 }).toContain('He built Agent Blueprint');
    expect(sent).toEqual([question]);
    await page.close();
  }, 30000);

  it("a suggestion tapped before any of the page's module scripts arrive is kept and shown at once, and sent once they do", async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const sent: string[] = [];
    await page.route('**/api/ai/experience-qa', async (route: { request(): { postData(): string }; fulfill(o: object): Promise<void> }) => {
      sent.push(JSON.parse(route.request().postData()).question);
      await route.fulfill({ status: 200, contentType: 'text/plain; charset=utf-8', body: 'He built Agent Blueprint.\u001E{"ok":true}' });
    });
    // a slow phone: the page is painted, its module scripts (the island's, the page's own) still on the way
    let release!: () => void;
    const gate = new Promise<void>((done) => (release = done));
    await page.route('**/_astro/**/*.js', async (route: { continue(): Promise<void> }) => {
      await gate;
      await route.continue();
    });
    await page.goto(`${origin}/#ask`, { waitUntil: 'commit' });
    await page.waitForSelector('.home-ask__chip');
    const chip = page.locator('.home-ask__chip').first();
    const question = ((await chip.textContent()) ?? '').trim();
    await chip.click();
    expect(await page.inputValue('#ask-question')).toBe(question);
    expect(await page.getAttribute('.home-ask__go', 'data-state')).toBe('working');
    expect(await page.textContent('[data-ask-early]')).toBe('Checking my resume…');
    release();
    await page.locator('#ask').scrollIntoViewIfNeeded();
    await expect.poll(() => page.locator('[data-ask-answer]').textContent(), { timeout: 8000 }).toContain('He built Agent Blueprint');
    expect(sent).toEqual([question]);
    await page.close();
  }, 30000);

  /** Home on the phone, painted with every module script held back until `release`; Ask's route answers at once. */
  async function homeBeforeScripts(path = '/#ask') {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const sent: string[] = [];
    await page.route('**/api/ai/experience-qa', async (route: { request(): { postData(): string }; fulfill(o: object): Promise<void> }) => {
      sent.push(JSON.parse(route.request().postData()).question);
      await route.fulfill({ status: 200, contentType: 'text/plain; charset=utf-8', body: 'He built Agent Blueprint.\u001E{"ok":true}' });
    });
    let release!: () => void;
    const gate = new Promise<void>((done) => (release = done));
    await page.route('**/_astro/**/*.js', async (route: { continue(): Promise<void> }) => {
      await gate;
      await route.continue();
    });
    await page.goto(`${origin}${path}`, { waitUntil: 'commit' });
    await page.waitForSelector('#ask-question');
    return { page, sent, release };
  }

  it("Enter before any of the page's module scripts arrive keeps the question on Home and sends it once they do", async () => {
    const { page, sent, release } = await homeBeforeScripts();
    await page.fill('#ask-question', 'Which AI agents have you shipped?');
    await page.press('#ask-question', 'Enter');
    await page.waitForTimeout(300);
    expect(new URL(page.url()).pathname).toBe('/');
    expect(await page.inputValue('#ask-question')).toBe('Which AI agents have you shipped?');
    expect(await page.getAttribute('.home-ask__go', 'data-state')).toBe('working');
    release();
    await page.locator('#ask').scrollIntoViewIfNeeded();
    await expect.poll(() => page.locator('[data-ask-answer]').textContent(), { timeout: 8000 }).toContain('He built Agent Blueprint');
    expect(sent).toEqual(['Which AI agents have you shipped?']);
    await page.close();
  }, 30000);

  it("Gemini's toolbar cell pressed before the toolbar's script arrives copies the prompt as Gemini opens (ruling 33)", async () => {
    const { page, release } = await homeBeforeScripts('/');
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin });
    // Gemini's page is stood in for: the tab it opens is all the test needs of it
    await page.context().route('https://gemini.google.com/**', (route: { fulfill(o: object): Promise<void> }) =>
      route.fulfill({ status: 200, contentType: 'text/html', body: '<title>Gemini</title>' }),
    );
    const cell = page.locator('.ai-toolbar--hero a[data-assistant="gemini"]');
    const prompt = await page.getAttribute('.ai-toolbar--hero', 'data-prompt');
    const [tab] = await Promise.all([page.context().waitForEvent('page'), cell.click()]);
    expect(new URL(tab.url()).hostname).toBe('gemini.google.com');
    await expect.poll(() => page.getAttribute('.ai-toolbar--hero', 'data-state')).toBe('done');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(prompt);
    expect(await page.textContent('.ai-toolbar--hero [data-ask-status]')).toBe('Prompt copied');
    release();
    await expect.poll(() => page.getAttribute('.ai-toolbar--hero', 'data-bound'), { timeout: 8000 }).toBe('');
    await page.close();
  }, 30000);

  it("the workstation pressed before the page's module scripts arrive takes the visitor to Ask with the caret in the field", async () => {
    const { page, release } = await homeBeforeScripts('/');
    await page.click('a[data-station-link]');
    await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe('ask-question');
    await page.keyboard.type('Hello');
    expect(await page.inputValue('#ask-question')).toBe('Hello');
    release();
    await page.close();
  }, 30000);

  it.each([
    [390, 844],
    [320, 640],
  ])('typing at once after pressing the workstation lands with Ask\'s field and its button in view (%i px)', async (width, height) => {
    const page = await browser.newPage({ viewport: { width, height } });
    await page.goto(`${origin}/`);
    await page.evaluate(() => document.fonts.ready);
    await page.click('a[data-station-link]');
    await page.keyboard.type('Hello');
    await page.waitForTimeout(1200);
    const seen = await page.evaluate(() => {
      const inView = (r: DOMRect) => r.top >= 0 && r.bottom <= innerHeight + 1;
      return {
        field: inView(document.getElementById('ask-question')!.getBoundingClientRect()),
        button: inView(document.querySelector('.home-ask__go')!.getBoundingClientRect()),
      };
    });
    expect(seen).toEqual({ field: true, button: true });
    expect(await page.inputValue('#ask-question')).toBe('Hello');
    await page.close();
  }, 30000);

  // Fable, round 34: in Chrome a key typed partway through the glide landed the page up to 200 px past Ask, the focused
  // field off a short window and Ask's heading under the header; the first key now lands it twice, a frame apart, where
  // the glide was going
  it.each([
    [320, 256],
    [390, 844],
  ])('typing partway through the glide begun by Enter on the workstation lands where the glide was going (%i by %i px)', async (width, height) => {
    const page = await browser.newPage({ viewport: { width, height } });
    const jump = async (type: number | null) => {
      await page.goto(`${origin}/`);
      await page.evaluate(() => document.fonts.ready);
      await page.focus('a[data-station-link]');
      await page.keyboard.press('Enter');
      if (type !== null) {
        await page.waitForTimeout(type);
        await page.keyboard.type('Hello');
      }
      await page.waitForTimeout(1500);
      return page.evaluate(() => scrollY);
    };
    const resting = await jump(null);
    const landed: number[] = [];
    for (const type of [150, 180, 210, 240, 270]) landed.push(await jump(type));
    expect(landed.map((y) => Math.round(y - resting))).toEqual([0, 0, 0, 0, 0]);
    const seen = await page.evaluate(() => {
      const inView = (r: DOMRect) => r.top >= 0 && r.bottom <= innerHeight + 1;
      return {
        field: inView(document.getElementById('ask-question')!.getBoundingClientRect()),
        button: inView(document.querySelector('.home-ask__go')!.getBoundingClientRect()),
      };
    });
    expect(seen).toEqual({ field: true, button: true });
    await page.close();
  }, 60000);

  // Sol, round 36: Tab pressed twice during the glide reached the link in Ask's example answer, and Chrome's last glide
  // step left it wholly behind the sticky header (5 of 8 tries)
  it.each([
    [390, 256],
    [422, 195],
  ])('Tab twice during the glide begun by Enter on the workstation leaves the focused control clear of the header (%i by %i px)', async (width, height) => {
    const page = await browser.newPage({ viewport: { width, height } });
    const covered: string[] = [];
    for (let round = 0; round < 6; round++) {
      await page.goto(`${origin}/`);
      await page.evaluate(() => document.fonts.ready);
      await page.focus('a[data-station-link]');
      await page.keyboard.press('Enter');
      await page.waitForTimeout(180 + 10 * round);
      await page.keyboard.press('Tab');
      await page.keyboard.press('Tab');
      await page.waitForTimeout(1200);
      const seen = await page.evaluate(() => {
        const box = document.activeElement!.getBoundingClientRect();
        const header = document.querySelector('header')!.getBoundingClientRect().bottom;
        return { clear: box.top >= header - 1 && box.bottom <= innerHeight + 1, top: Math.round(box.top) };
      });
      if (!seen.clear) covered.push(`try ${round + 1}: top ${seen.top}`);
    }
    expect(covered).toEqual([]);
    await page.close();
  }, 60000);

  // a slow phone can report the end of the scroll that brought the workstation on screen only after it is pressed
  it('the end of an earlier scroll, reported after the press, still lets the first key land the jump', async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.goto(`${origin}/`);
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(() => {
      document.querySelector<HTMLElement>('a[data-station-link]')!.click();
      document.dispatchEvent(new Event('scrollend'));
    });
    await page.keyboard.type('Hello');
    await page.waitForTimeout(1200);
    const inView = await page.evaluate(() => {
      const r = document.querySelector('.home-ask__go')!.getBoundingClientRect();
      return r.top >= 0 && r.bottom <= innerHeight + 1;
    });
    expect(inView).toBe(true);
    expect(await page.inputValue('#ask-question')).toBe('Hello');
    await page.close();
  }, 30000);

  it.each([
    [320, 256, 'no-preference'],
    [320, 256, 'reduce'],
    [390, 320, 'no-preference'],
    [390, 844, 'reduce'],
  ])('Enter on the workstation in a %i by %i px window (%s motion) lands with the focused field and its button in view', async (width, height, reducedMotion) => {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion });
    await page.goto(`${origin}/`);
    await page.evaluate(() => document.fonts.ready);
    await page.focus('a[data-station-link]');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(1500);
    const seen = await page.evaluate(() => {
      const inView = (r: DOMRect) => r.top >= 0 && r.bottom <= innerHeight + 1;
      return {
        focused: document.activeElement?.id,
        field: inView(document.getElementById('ask-question')!.getBoundingClientRect()),
        button: inView(document.querySelector('.home-ask__go')!.getBoundingClientRect()),
      };
    });
    expect(seen).toEqual({ focused: 'ask-question', field: true, button: true });
    await page.close();
  }, 30000);

  it.each([
    [390, 844],
    [1440, 900],
  ])("a visitor who scrolls away at once, before the page's module scripts arrive, leaves the hero entrance waiting (%i px)", async (width, height) => {
    const page = await browser.newPage({ viewport: { width, height } });
    let release!: () => void;
    const gate = new Promise<void>((done) => (release = done));
    await page.route('**/_astro/**/*.js', async (route: { continue(): Promise<void> }) => {
      await gate;
      await route.continue();
    });
    await page.goto(`${origin}/`, { waitUntil: 'commit' });
    await page.waitForSelector('.home-station');
    await page.evaluate(() => window.scrollTo(0, 1600));
    await page.waitForTimeout(1200);
    const rises = () =>
      page.evaluate(() =>
        document
          .getAnimations()
          .filter((a) => (a as CSSAnimation).animationName === 'home-rise')
          .map((a) => a.playState),
      );
    // the rows the visitor left are paused where they were, none has run out off screen
    const held = await rises();
    expect(held.length).toBeGreaterThanOrEqual(3);
    expect(held.every((state: string) => state === 'paused')).toBe(true);
    // back at the hero, the entrance plays on and ends
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForFunction(() => document.getAnimations().every((a) => (a as CSSAnimation).animationName !== 'home-rise'), null, { timeout: 4000 });
    release();
    await page.close();
  }, 30000);

  it("a refused copy from Gemini's cell before the toolbar's script keeps its blocked line once the script arrives", async () => {
    const { page, release } = await homeBeforeScripts('/');
    await page.evaluate(() => {
      navigator.clipboard.writeText = () => Promise.reject(new DOMException('denied', 'NotAllowedError'));
    });
    await page.context().route('https://gemini.google.com/**', (route: { fulfill(o: object): Promise<void> }) =>
      route.fulfill({ status: 200, contentType: 'text/html', body: '<title>Gemini</title>' }),
    );
    const [tab] = await Promise.all([page.context().waitForEvent('page'), page.locator('.ai-toolbar--hero a[data-assistant="gemini"]').click()]);
    await tab.close();
    await expect.poll(() => page.getAttribute('.ai-toolbar--hero', 'data-state')).toBe('blocked');
    release();
    await expect.poll(() => page.getAttribute('.ai-toolbar--hero', 'data-bound'), { timeout: 8000 }).toBe('');
    await page.waitForTimeout(300);
    expect(await page.getAttribute('.ai-toolbar--hero', 'data-state')).toBe('blocked');
    expect(await page.isVisible('.ai-toolbar--hero .ai-toolbar__note')).toBe(true);
    expect(await page.isVisible('.ai-toolbar--hero [data-ask-field]')).toBe(true);
    await page.close();
  }, 30000);

  it('an old address followed from Home itself lands too: /#projects goes to /projects, /#ebook leaves the address', async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.goto(`${origin}/`);
    await page.evaluate(() => (location.hash = 'ebook'));
    await expect.poll(() => page.evaluate(() => location.href)).toBe(`${origin}/`);
    await page.evaluate(() => (location.hash = 'projects'));
    await page.waitForURL(`${origin}/projects`, { timeout: 5000 });
    await page.close();
  }, 30000);

  it('a second question while offline is said again: the live region changes even when the line is the same', async () => {
    const context = await (browser as unknown as { newContext(o: object): Promise<Page> }).newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    await page.goto(`${origin}/`);
    await page.locator('#ask').scrollIntoViewIfNeeded();
    await page.waitForSelector('#ask astro-island:not([ssr])');
    await page.evaluate(() => {
      const region = document.querySelector('#ask astro-island [role="status"]')!;
      const said: string[] = ((window as unknown as { said: string[] }).said = []);
      new MutationObserver(() => region.textContent && said.push(region.textContent)).observe(region, { childList: true, subtree: true, characterData: true });
    });
    await context.setOffline(true);
    await page.fill('#ask-question', 'Which AI agents have you shipped?');
    await page.press('#ask-question', 'Enter');
    await page.waitForTimeout(200);
    await page.press('#ask-question', 'Enter');
    await page.waitForTimeout(200);
    // each press changes the region once, to the offline line (the second with a no-break space, so it differs)
    const said: string[] = await page.evaluate(() => (window as unknown as { said: string[] }).said);
    expect(said.map((s: string) => s.trim())).toEqual(["You're offline. Reconnect and try again.", "You're offline. Reconnect and try again."]);
    await context.close();
  }, 30000);

  /** Home at 390 px with Ask's island held back until `release`, and its questions answered and counted. */
  const held = async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const sent: string[] = [];
    await page.route('**/api/ai/experience-qa', async (route: { request(): { postData(): string }; fulfill(o: object): Promise<void> }) => {
      sent.push(JSON.parse(route.request().postData()).question);
      await route.fulfill({ status: 200, contentType: 'text/plain; charset=utf-8', body: 'He built Agent Blueprint.\u001E{"ok":true}' });
    });
    let release!: () => void;
    const gate = new Promise<void>((done) => (release = done));
    await page.route('**/_astro/Ask.*.js', async (route: { continue(): Promise<void> }) => {
      await gate;
      await route.continue();
    });
    await page.goto(`${origin}/`);
    await page.locator('#ask').scrollIntoViewIfNeeded();
    expect(await page.locator('#ask astro-island[ssr]').count()).toBe(1);
    return { page, sent, release };
  };
  /** What the visitor sees and hears while the question waits for the island. */
  const waiting = (page: Page) =>
    page.evaluate(() => ({
      state: document.querySelector('.home-ask__go')!.getAttribute('data-state'),
      said: [...document.querySelectorAll('#ask [role="status"]')].map((el) => el.textContent).join('|'),
    }));

  it('Enter before Ask has hydrated keeps the typed question on Home, shows and says the work, and sends it once ready', async () => {
    const { page, sent, release } = await held();
    await page.fill('#ask-question', 'Which AI agents have you shipped?');
    await page.press('#ask-question', 'Enter');
    await page.waitForTimeout(200);
    expect(new URL(page.url()).pathname).toBe('/');
    expect(await page.inputValue('#ask-question')).toBe('Which AI agents have you shipped?');
    expect(await waiting(page)).toEqual({ state: 'working', said: '|Checking my resume…' });
    // the answer's place is busy from the press, as the Agenda Builder's result is
    expect(await page.getAttribute('[data-ask-answer]', 'aria-busy')).toBe('true');
    release();
    await page.waitForSelector('#ask astro-island:not([ssr])');
    await expect.poll(() => page.locator('[data-ask-answer]').textContent(), { timeout: 5000 }).toContain('He built Agent Blueprint');
    expect(sent).toEqual(['Which AI agents have you shipped?']);
    expect(await page.getAttribute('[data-ask-answer]', 'aria-busy')).toBeNull();
    expect(new URL(page.url()).pathname).toBe('/');
    await page.close();
  }, 30000);

  it('while Ask works its staircase climbs, and holds still while the button is off screen (ruling 111b)', async () => {
    const { page } = await held();
    await page.fill('#ask-question', 'Which AI agents have you shipped?');
    await page.press('#ask-question', 'Enter');
    await page.waitForTimeout(150);
    const cells = () =>
      page.evaluate(() =>
        [...document.querySelectorAll('.home-ask__go .home-ask__mark-cell')].map((c) => {
          const style = getComputedStyle(c);
          return `${style.animationName} ${style.animationDuration} ${style.animationPlayState}`;
        }),
      );
    expect(await cells()).toEqual([1, 2, 3, 4, 5].map((n) => `home-climb-${n} 0.9s running`));
    // while it works the button keeps its name (axe button-name)
    expect(await page.getByRole('button', { name: 'Ask', exact: true }).count()).toBe(1);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(300);
    expect(await cells()).toEqual([1, 2, 3, 4, 5].map((n) => `home-climb-${n} 0.9s paused`));
    await page.close();
  }, 30000);

  it('a question asked before an island that never arrives stays on Home, lets go after ten seconds and says it failed', async () => {
    const { page, sent } = await held();
    // typed with spaces around it: the failure keeps the field exactly as typed (plan R19)
    await page.fill('#ask-question', '  Which AI agents have you shipped?  ');
    await page.press('#ask-question', 'Enter');
    expect(await page.inputValue('#ask-question')).toBe('  Which AI agents have you shipped?  ');
    await page.waitForTimeout(10500);
    const after = () =>
      page.evaluate(() => {
        const failed = document.querySelector<HTMLElement>('[data-ask-early-failed]')!;
        return {
          path: location.pathname,
          question: document.querySelector<HTMLInputElement>('#ask-question')!.value,
          state: document.querySelector('.home-ask__go')!.getAttribute('data-state'),
          line: failed.checkVisibility() ? failed.textContent!.trim() : '',
          said: document.querySelector('[data-ask-early]')!.textContent,
        };
      });
    expect(await after()).toEqual({
      path: '/',
      question: '  Which AI agents have you shipped?  ',
      state: 'idle',
      line: "Couldn't answer that just now. Your question is still here.",
      said: "Couldn't answer that just now. Your question is still here.",
    });
    expect(sent).toEqual([]);
    // a retry takes the line away and works again
    await page.press('#ask-question', 'Enter');
    expect(await after()).toEqual({ path: '/', question: '  Which AI agents have you shipped?  ', state: 'working', line: '', said: 'Checking my resume…' });
    await page.close();
  }, 30000);

  it('before Ask has hydrated, the first suggestion tapped is the one sent; a second tap is ignored, as after', async () => {
    const { page, sent, release } = await held();
    const [first] = await page.evaluate(() => {
      const chips = [...document.querySelectorAll<HTMLButtonElement>('.home-ask__chip')];
      chips[0].click();
      chips[1].click();
      return chips.map((c) => c.textContent!.trim());
    });
    expect(await page.inputValue('#ask-question')).toBe(first);
    expect((await waiting(page)).state).toBe('working');
    release();
    await expect.poll(() => page.locator('[data-ask-answer]').textContent(), { timeout: 5000 }).toContain('He built Agent Blueprint');
    expect(sent).toEqual([first]);
    await page.close();
  }, 30000);

  // the phone board stands each row's years on the team's first line, under the city, also where the team wraps
  it('My System is one card with one link, in the order it is read (ruling 185)', async () => {
    const page = await browser.newPage();
    await page.goto(`${origin}/`);
    const card = page.locator('.home-work__group', { hasText: 'How I work' }).locator('.home-work__system');
    expect(await card.locator('a').evaluateAll((all: HTMLAnchorElement[]) => all.map((a) => [a.textContent?.trim(), a.href]))).toEqual([
      ['See My System', 'https://my-system.dbenger.com/'],
    ]);
    expect(await card.evaluate((el: Element) => [...el.children].map((child) => [child.tagName, child.getAttribute('aria-hidden')]))).toEqual([
      ['H4', null], ['P', null], ['DIV', 'true'], ['A', null],
    ]);
    expect(await page.locator('.home-work__group').last().locator('a').count()).toBe(1);
    await page.close();
  });

  // [width, the box's space on both sides, the drawing's width]
  it.each([[390, 20, 645.7], [820, 20, 645.7], [1024, 24, 600], [1440, 24, 600]])('at %i px the desks are in a box %i px inside the card (ruling 185)', async (width, space, drawing) => {
    const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
    await page.goto(`${origin}/`);
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const at = await page.evaluate(() => {
      const box = (el: Element) => el.getBoundingClientRect();
      const card = document.querySelector('.home-work__system')!;
      const [name, desks, svg, link] = ['h4', '.desks', '.desks svg', 'a'].map((s) => box(card.querySelector(s)!));
      const beside = [...document.querySelectorAll('.home-work__group')].at(-2)!;
      return {
        left: desks.left - box(card).left,
        right: box(card).right - 1 - desks.right,
        // the words start where the box does
        words: [name.left - desks.left, link.left - desks.left],
        middle: [svg.left + svg.width / 2 - desks.left - desks.width / 2, svg.top + svg.height / 2 - desks.top - desks.height / 2],
        drawing: svg.width,
        first: name.top - box(beside.querySelector('h4')!).top,
        last: link.bottom - box([...beside.querySelectorAll('a')].at(-1)!).bottom,
        over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
    expect([at.left, at.right, at.drawing].map((v) => Math.round(v * 10) / 10)).toEqual([space, space, drawing]);
    for (const off of [...at.words, ...at.middle]) expect(Math.abs(off)).toBeLessThanOrEqual(0.6);
    expect(at.over).toBe(0);
    // from 1024 px the name is on the line of the first projects' names, and the link on that of the last ones'
    if (width >= 1024) for (const off of [at.first, at.last]) expect(Math.abs(off)).toBeLessThanOrEqual(1.5);
    await page.close();
  });

  it.each([390, 1440])('at %i px the computer and its dock stand in the middle, with even gaps above and under (ruling 140b)', async (width) => {
    const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
    await page.goto(`${origin}/`);
    const at = await page.evaluate(() => {
      const box = (sel: string) => document.querySelector(sel)!.getBoundingClientRect();
      const [station, screen, window, dock] = ['.home-station', '.home-station__screen', '.home-station__window--ask', '.home-station__dock'].map(box);
      return {
        station: (station.left + station.right) / 2 - document.documentElement.clientWidth / 2,
        dock: (dock.left + dock.right) / 2 - (station.left + station.right) / 2,
        gaps: [window.top - screen.top, dock.top - window.bottom, screen.bottom - dock.bottom].map(Math.round),
      };
    });
    expect(Math.abs(at.station)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(at.dock)).toBeLessThanOrEqual(0.5);
    // the desktop's three gaps are even; the phone keeps its own layout
    if (width === 1440) expect(Math.max(...at.gaps) - Math.min(...at.gaps)).toBeLessThanOrEqual(2);
    await page.close();
  });

  it.each([390, 1024, 1440])('at %i px with WCAG text spacing My System keeps its words, its desks and its link apart', async (width) => {
    // the override is a user stylesheet, which the page's content security policy would refuse from a page script
    const page = await browser.newPage({ viewport: { width, height: 768 }, bypassCSP: true });
    await page.goto(`${origin}/`);
    // the 1.4.12 overrides: line height 1.5, letter spacing 0.12em, word spacing 0.16em, paragraph spacing 2em
    await page.addStyleTag({
      content: '* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; } p { margin-bottom: 2em !important; }',
    });
    const gaps = await page.evaluate(() => {
      const card = document.querySelector('.home-work__system')!;
      const [name, line, desks, link] = ['h4', 'p', '.desks', 'a'].map((s) => card.querySelector(s)!.getBoundingClientRect());
      return [line.top - name.bottom, desks.top - line.bottom, link.top - desks.bottom, card.getBoundingClientRect().bottom - link.bottom, desks.height - 336];
    });
    for (const gap of gaps) expect(gap).toBeGreaterThanOrEqual(-0.5);
    await page.close();
  });

  it.each([1024, 1280, 1440])('at %i px the four group heads line up and every project cell is as tall as the others (ruling 198)', async (width) => {
    const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
    await page.goto(`${origin}/`);
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const at = await page.evaluate(() => {
      const box = (el: Element) => el.getBoundingClientRect();
      const heads = [...document.querySelectorAll('.home-work__head-cell')].map(box);
      const cells = [...document.querySelectorAll('.home-work__cell')].map(box);
      const system = box(document.querySelector('.home-work__system')!);
      const rows = [0, 1, 2].map((r) => [0, 1, 2].map((g) => cells[g * 3 + r]));
      return {
        tops: heads.map((h) => h.top),
        bottoms: heads.map((h) => h.bottom),
        heights: cells.map((c) => c.height),
        rows: rows.map((row) => row.map((c) => c.top)),
        system: [system.top - cells[0].top, system.bottom - cells[2].bottom],
        // the drawings sit on one line too
        drawings: [...document.querySelectorAll('.home-work__drawing')].map((el) => box(el).top),
        // every cell inside its group's column, none over the next group
        overlap: Math.max(
          ...[...document.querySelectorAll('.home-work__group > *')].map((el) => {
            const [c, g] = [box(el), box(el.parentElement!)];
            return Math.max(g.left - c.left, c.right - g.right);
          }),
        ),
        over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
    expect(at.overlap).toBeLessThanOrEqual(0.5);
    const spread = (v: number[]) => Math.max(...v) - Math.min(...v);
    expect(spread(at.tops)).toBeLessThanOrEqual(0.5);
    expect(spread(at.bottoms)).toBeLessThanOrEqual(0.5);
    expect(spread(at.drawings)).toBeLessThanOrEqual(0.5);
    expect(spread(at.heights)).toBeLessThanOrEqual(0.5);
    for (const row of at.rows) expect(spread(row)).toBeLessThanOrEqual(0.5);
    for (const off of at.system) expect(Math.abs(off)).toBeLessThanOrEqual(0.5);
    expect(at.over).toBe(0);
    await page.close();
  });

  it.each([320, 390, 1024, 1440])('at %i px the sign-in line is above the cell link, as wide as its words, and its address can be selected', async (width) => {
    const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
    await page.goto(`${origin}/`);
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const lines = page.locator('.home-work__signin');
    expect(await lines.count()).toBe(3);
    for (let i = 0; i < 3; i++) {
      const line = lines.nth(i);
      await line.scrollIntoViewIfNeeded();
      const at = await line.evaluate((el: HTMLElement) => {
        const cell = el.closest('.home-work__cell')!;
        const link = cell.querySelector('a')!;
        const span = el.querySelector('span')!;
        const [b, s, c, l] = [el, span, cell, link].map((x) => x.getBoundingClientRect());
        const css = getComputedStyle(el);
        // what a press finds: on the address, the address; beside the line, in the cell's padding, the link (its ::after)
        const onAddress = document.elementFromPoint(s.left + s.width / 2, s.top + s.height / 2);
        const onCell = document.elementFromPoint(c.right - 8, b.top + b.height / 2);
        const range = document.createRange();
        range.selectNodeContents(el);
        const words = range.getBoundingClientRect();
        return {
          position: css.position,
          z: css.zIndex,
          select: getComputedStyle(span).userSelect,
          onAddress: onAddress === span,
          onCell: onCell?.closest('a') === link,
          inside: b.left >= c.left && b.right <= c.right + 0.5 && b.bottom <= c.bottom,
          // on one line it ends with its words; where the address wraps to a line of its own (1024 px), the box is the
          // column's width, inside the cell's padding
          snug: b.height < 20 ? Math.abs(b.right - words.right) <= 1 : b.right <= c.right - parseFloat(getComputedStyle(cell).paddingRight) + 0.5,
          under: b.top - l.bottom,
        };
      });
      expect(at).toEqual({ position: 'relative', z: '1', select: 'all', onAddress: true, onCell: true, inside: true, snug: true, under: expect.any(Number) });
      expect(at.under).toBeGreaterThanOrEqual(0);
      expect(at.under).toBeLessThanOrEqual(6);
    }
    // a click on the address selects all of it, to copy
    const span = lines.first().locator('span');
    await span.click();
    expect(await page.evaluate(() => String(getSelection()))).toBe('demo@three-dots.dev');
    expect(page.url()).toBe(`${origin}/`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    await page.close();
  });

  it('a key on a Health link draws the ring round the whole cell, the sign-in line inside it and uncovered', async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    await page.goto(`${origin}/`);
    const link = page.locator('.home-work__signin').first().locator('xpath=preceding-sibling::a');
    await link.focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    const at = await link.evaluate((a: HTMLAnchorElement) => {
      const ring = getComputedStyle(a, '::after');
      const cell = a.closest('.home-work__cell')!.getBoundingClientRect();
      const line = a.nextElementSibling!.getBoundingClientRect();
      const span = a.nextElementSibling!.querySelector('span')!;
      const s = span.getBoundingClientRect();
      return {
        focused: a.matches(':focus-visible'),
        ring: ring.outlineStyle,
        inside: line.top > cell.top && line.bottom < cell.bottom,
        uncovered: document.elementFromPoint(s.left + 2, s.top + s.height / 2) === span,
      };
    });
    expect(at).toEqual({ focused: true, ring: 'solid', inside: true, uncovered: true });
    await page.close();
  });

  it('at 390 px the career years stand on the first line of the team in every row', async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
    await page.goto(`${origin}/`);
    const rows: { lines: number; gap: number }[] = await page.evaluate(() =>
      [...document.querySelectorAll('.home-career__table tbody tr')].map((row) => {
        const team = row.querySelector('.home-career__team')!.getBoundingClientRect();
        const years = row.querySelector('.home-career__years')!.getBoundingClientRect();
        return { lines: Math.round(team.height / 22), gap: Math.round(years.top - team.top) };
      }));
    expect(rows.some((row) => row.lines > 1), 'a row whose team wraps').toBe(true);
    expect(rows.map((row) => row.gap)).toEqual(rows.map(() => 0));
    await page.close();
  });
});
