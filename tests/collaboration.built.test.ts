// The built Collaboration page (.vercel/output/static/collaboration/index.html; run the build first).
// - Every offering the signed-off board draws is on the page, in its section and in the board's order. The expected
//   names are written out here from the board (SELECTION · Collaboration), not read from the content file.
// - No "monetization" anywhere, and no Berlin: the page never says where Dominik lives or works from.
// - The eight page tabs each link a section that exists and is the section the tab names; the Blog's three deep links
//   land on ids that exist.
// - The hero computer is a picture: hidden from assistive technology, its controls out of the tab order, its window
//   on the Projects side as drawn.
// - In real browsers, Chromium and WebKit: on arrival "AI and automation" is the current tab, as both boards draw it,
//   until the reader reaches the sections; each tab lands on its section and marks itself; the phone index bar names
//   the section in view, opens the anchors in a sheet, and an anchor chosen there closes the sheet on its section;
//   pressing "Join your team" shows the team side with "Resume (PDF)", the window's height follows, and the computer
//   records that the visitor took over (the attribute and one event, for the hero loop to stop on).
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
const PAGE = `${STATIC}collaboration/index.html`;
const parse = (html: string): Document => new JSDOM(html).window.document;
const collapse = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
const text = (el: Element | null | undefined) => collapse(el?.textContent);

const BOOKING = 'https://calendar.app.google/NFqGMfy3RVgLcJHPA';
const EMAIL = 'mailto:domi@dbenger.com';
const RESUME = '/resume/Dominik_Benger_Resume.pdf';

/** The page tabs as the board draws them, each with the heading of the section it lands on. */
const TABS = [
  ['Ways to work', 'Ways to work'],
  ['AI and automation', 'AI agents and automation'],
  ['Agentic engineering', 'Agentic setups for teams'],
  ['Data', 'Data and analytics'],
  ['Growth', 'Growth and measurement'],
  ['Strategy', 'Strategy and advisory'],
  ['Workshops', 'Workshops'],
  ['Tools', 'Tools I build with'],
] as const;

/** The offerings, section by section, in the board's order. */
const BOARD = {
  'Ways to work': ['Audit', 'Build', 'Operate'],
  'AI agents and automation': [
    'Voice agents',
    'Chatbots',
    '24/7 AI workers',
    'Cloud agents',
    'Agents where your team works',
    'SOP and workflow automation',
    'A company operating system',
    'One database as the single source of truth',
    'An AI layer on top',
    'Custom builds',
    'Websites and online presence',
    'AI and operations audit',
  ],
  'Agentic setups for teams': [
    'Coding agents and agent environments',
    'Personal and autonomous agents',
    'Cloud agent setups',
    'Agent memory and knowledge',
    'Skills and MCP servers',
    'AI enablement and guardrails',
  ],
  'Data and analytics': ['Performance analytics daily engine', 'Cloud data platform and BI', 'AI-narrated reporting'],
  'Growth and measurement': [
    'Measurement and attribution',
    'Privacy-safe measurement',
    'Paid acquisition and growth architecture',
    'Performance audit and turnaround',
    'Spend optimization and change-history forensics',
    'Experimentation and incrementality',
    'Launch and market expansion',
    'Creative strategy and production',
    'Campaign health monitoring',
  ],
  'Strategy and advisory': [
    'Platform partnership strategy',
    'Apps and gaming vertical development',
    'C-level and investment advisory',
  ],
  'Working style': ['Outcome first', 'Written down', 'Yours to run'],
} as const;

const TOOLS = [
  'Data and BI',
  'Measurement',
  'Paid media',
  'Coding agents',
  'Agent environments',
  'Agent frameworks and SDKs',
  'Personal and cloud agents',
  'Memory and retrieval',
  'Automation',
  'Generative media',
  'Cloud and infrastructure',
];

/** The section whose h2 says this. */
function section(doc: Document, heading: string): Element {
  const h2 = [...doc.querySelectorAll('main section h2')].find((h) => text(h) === heading);
  if (!h2) throw new Error(`no section headed "${heading}"`);
  return h2.closest('section')!;
}

/** Everything a reader or an assistant meets: the text, and the alt, aria-label and title attributes. */
const said = (root: Element) =>
  collapse(root.textContent) +
  ' ' +
  [...root.querySelectorAll('[alt], [aria-label], [title]')]
    .map((el) => ['alt', 'aria-label', 'title'].map((a) => el.getAttribute(a) ?? '').join(' '))
    .join(' ');

describe('the built Collaboration page', () => {
  let doc: Document;
  let html = '';
  beforeAll(() => {
    if (!existsSync(PAGE)) throw new Error(`no prerendered page at ${PAGE}: run the build first`);
    html = readFileSync(PAGE, 'utf8');
    doc = parse(html);
  });

  describe('the hero', () => {
    it('says "Work with me", the lead, and offers Book a call and Email me', () => {
      expect(text(doc.querySelector('main h1'))).toBe('Work with me');
      expect(said(doc.querySelector('main')!)).toContain(
        "Hire me for an audit, a build or a monthly retainer. I work alone or with Three Dots, depending on the size of the job. If you're hiring for a role on your team, I'm open to that too.",
      );
      const hero = doc.querySelector('main h1')!.closest('section')!;
      const actions = [...hero.querySelectorAll('a')].filter((a) => !a.closest('[data-computer]'));
      expect(actions.map((a) => [text(a), a.getAttribute('href')])).toEqual([
        ['Book a call', BOOKING],
        ['Email me', EMAIL],
      ]);
    });

    it('carries the computer as a picture: hidden from assistive technology, every control out of the tab order', () => {
      const screen = doc.querySelector('[data-computer-screen]')!;
      expect(screen.getAttribute('aria-hidden')).toBe('true');
      const controls = [...screen.querySelectorAll('a, button, [tabindex]')];
      expect(controls.length).toBeGreaterThanOrEqual(2);
      for (const control of controls) expect(control.getAttribute('tabindex'), control.outerHTML.slice(0, 80)).toBe('-1');
    });

    it('shows the five offer areas as apps and the window on Projects, its switch reading "Projects" and "Join your team"', () => {
      const screen = doc.querySelector('[data-computer-screen]')!;
      expect(text(doc.querySelector('[data-computer-label]'))).toBe('Collaboration');
      expect([...screen.querySelectorAll('[data-collab-app]')].map((a) => a.getAttribute('data-collab-app'))).toEqual([
        'AI agents and automation',
        'Data and analytics',
        'Growth and measurement',
        'Strategy and advisory',
        'Workshops',
      ]);
      const options = [...screen.querySelectorAll('[data-collab-switch-option]')];
      expect(options.map((o) => [o.getAttribute('data-collab-switch-option'), text(o)])).toEqual([
        ['projects', 'Projects'],
        ['team', 'Join your team'],
      ]);
      expect(screen.querySelector('[data-collab-window]')!.getAttribute('data-side')).toBe('projects');
      const projects = screen.querySelector('[data-collab-side="projects"]')!;
      expect(text(projects)).toContain('1 to 2 weeks');
      expect(text(projects)).toContain('Operate');
      const team = screen.querySelector('[data-collab-side="team"]')!;
      expect(text(team)).toBe(
        "Eight years at Google, independent since February 2025. If you're hiring for a role on your team, I'm open to it.",
      );
      expect(text(screen.querySelector('[data-collab-action="resume"]'))).toBe('Resume (PDF)');
      expect(screen.querySelector('[data-collab-action="resume"]')!.getAttribute('href')).toBe(RESUME);
      expect(screen.querySelector('[data-collab-agent]')).not.toBeNull();
    });
  });

  describe('the offerings', () => {
    it.each(Object.entries(BOARD))('%s lists its items in the board order, each with its line', (heading, items) => {
      const titles = [...section(doc, heading).querySelectorAll('h3')];
      expect(titles.map(text)).toEqual(items);
      for (const title of titles) expect(text(title.parentElement).length, text(title)).toBeGreaterThan(text(title).length + 20);
    });

    it('the AI section ends on "Examples of work it covers" and carries the system drawing as a figure with a text alternative', () => {
      const ai = section(doc, 'AI agents and automation');
      const label = [...ai.querySelectorAll('*')].find((el) => el.children.length === 0 && text(el) === 'Examples of work it covers')!;
      expect(text(label.nextElementSibling)).toBe(
        'Bookings and appointment reminders, intake forms, invoicing and payment follow-ups, lead replies, research and competitor monitoring, reporting, internal Q&A.',
      );
      expect(label.closest('section')).toBe(ai);
      const figure = ai.querySelector('figure')!;
      const name = text(doc.getElementById(figure.getAttribute('aria-labelledby') ?? '')!);
      expect(name).toBe('AI agents and automation: how one job moves');
      expect(text(figure)).toContain('one database');
      // the drawing's still frame, every part hooked for the motion that comes later
      const svg = figure.querySelector('svg[data-s1="desk"]')!;
      expect([...svg.querySelectorAll('g[data-s1-line]')].map((l) => l.getAttribute('data-s1-line'))).toEqual(
        ['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8'],
      );
      expect(svg.querySelectorAll('[data-s1-node]').length).toBe(9);
      expect(figure.querySelectorAll('[data-s1="phone"] [data-s1-node]').length).toBe(9);
    });

    it('the proof line under the drawing links the three demos and gives the demo sign-in', () => {
      const ai = section(doc, 'AI agents and automation');
      const proof = [...ai.querySelectorAll('p')].find((p) => text(p).startsWith('Recent client work:'))!;
      expect([...proof.querySelectorAll('a')].map((a) => [text(a), a.getAttribute('href')])).toEqual([
        ['Creative Health', 'https://creative-health-demo.three-dots.dev'],
        ['Campaign Health', 'https://campaign-health-demo.three-dots.dev'],
        ['Geo Health', 'https://geo-health-demo.three-dots.dev'],
      ]);
      expect(text(proof)).toMatch(/Sign in with demo@three-dots\.dev\.$/);
    });

    it('Agentic setups for teams links Agent Triforge', () => {
      const link = [...section(doc, 'Agentic setups for teams').querySelectorAll('a')].find((a) => text(a) === 'See Agent Triforge');
      expect(link?.getAttribute('href')).toBe('https://agent-triforge.dbenger.com');
    });

    it('Workshops gives the formats and the topics', () => {
      const rows = [...section(doc, 'Workshops').querySelectorAll('dt')].map((dt) => [text(dt), text(dt.nextElementSibling)]);
      expect(rows.map(([label]) => label)).toEqual(['Formats', 'Topics']);
      expect(rows[0][1]).toBe('90 minutes, half a day, one or two days');
      expect(rows[1][1]).toMatch(/^Measurement and attribution, paid growth across channels, .* AI strategy for leadership teams\.$/);
    });

    it('Tools I build with lists the eleven rows, each with its tools', () => {
      const rows = [...section(doc, 'Tools I build with').querySelectorAll('dt')];
      expect(rows.map(text)).toEqual(TOOLS);
      for (const dt of rows) expect(text(dt.nextElementSibling).split(', ').length, text(dt)).toBeGreaterThanOrEqual(4);
    });

    it('Ways to work gives each package its duration and its "Best if" line', () => {
      const ways = text(section(doc, 'Ways to work'));
      for (const phrase of ['1 to 2 weeks', '3 to 8 weeks', 'Monthly', "Best if you don't know where the leaks are."]) {
        expect(ways).toContain(phrase);
      }
    });
  });

  describe('what the page never says', () => {
    it('has no "monetization" anywhere in the page', () => {
      expect(html).not.toMatch(/monetization/i);
    });

    it('names no Berlin: not in the content, the computer, the clock, the attributes or the title', () => {
      expect(said(doc.body)).not.toMatch(/berlin/i);
      expect(doc.title).not.toMatch(/berlin/i);
    });
  });

  describe('the page tabs', () => {
    /** The page's own tabs; the phone sheet (a dialog) carries a copy. */
    const pageTabs = () => [...doc.querySelectorAll('main nav[data-rows-index]')].filter((nav) => !nav.closest('dialog'));

    it('are eight anchor links, in the board order, each landing on the section it names', () => {
      expect(pageTabs()).toHaveLength(1);
      const index = pageTabs()[0];
      const links = [...index.querySelectorAll('a')];
      expect(links.map((a) => text(a.querySelector('[data-tab-label]')))).toEqual(TABS.map(([tab]) => tab));
      links.forEach((a, i) => {
        const href = a.getAttribute('href')!;
        expect(href.startsWith('#')).toBe(true);
        const target = doc.getElementById(href.slice(1));
        expect(target, href).not.toBeNull();
        expect(target!.hasAttribute('data-rows-item')).toBe(true);
        expect(text(target!.querySelector('h2'))).toBe(TABS[i][1]);
      });
    });

    it('the sheet carries the same eight anchors', () => {
      const tabs = [...pageTabs()[0].querySelectorAll('a')].map((a) => a.getAttribute('href'));
      const sheet = [...doc.querySelectorAll('dialog[data-rows-sheet] [data-rows-index] a')].map((a) => a.getAttribute('href'));
      expect(sheet).toHaveLength(8);
      expect(sheet).toEqual(tabs);
    });

    it('keeps the ids the Blog links to', () => {
      for (const id of ['ai-and-automation', 'agentic-engineering', 'tools']) expect(doc.getElementById(id), id).not.toBeNull();
    });

    it('every fragment link on the page names an id that exists', () => {
      const links = [...doc.querySelectorAll('a[href^="#"]')].map((a) => a.getAttribute('href')!);
      expect(links.length).toBeGreaterThanOrEqual(16);
      expect(links.filter((href) => href.length > 1 && !doc.getElementById(href.slice(1)))).toEqual([]);
    });
  });

  it('ends its main on the shared close (its own script may follow it)', () => {
    const last = [...doc.querySelector('main')!.children].filter((el) => el.tagName !== 'SCRIPT').at(-1)!;
    expect(last.hasAttribute('data-close')).toBe(true);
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

  async function open(engine: string, viewport = { width: 1440, height: 900 }) {
    const context = await browsers[engine].newContext({ viewport });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e: Error) => errors.push(String(e)));
    page.on('console', (m: Any) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    await page.goto(`${origin}/collaboration`);
    await page.evaluate(() => document.fonts.ready);
    return { page, context, errors };
  }

  const top = (page: Any, id: string) =>
    page.evaluate((s: string) => Math.round(document.getElementById(s)!.getBoundingClientRect().top), id);
  /** Where a section's heading sits: 32 px under the sticky 64 px header when a tab lands on it. */
  const headingTop = (page: Any, id: string) =>
    page.evaluate((s: string) => {
      const section = document.getElementById(s)!;
      return Math.round(document.getElementById(section.getAttribute('aria-labelledby')!)!.getBoundingClientRect().top);
    }, id);
  const PHONE = { width: 390, height: 844 };
  const IDS = ['ways-to-work', 'ai-and-automation', 'agentic-engineering', 'data', 'growth', 'strategy', 'workshops', 'tools'];

  describe.each(['chromium', 'webkit'])('%s', (engine) => {
    it('desktop: the two side headings break where the board breaks them', async () => {
      const { page, context } = await open(engine, { width: 1440, height: 900 });
      // the words of a heading grouped by the line they sit on
      const lines = (sel: string) =>
        page.evaluate((s: string) => {
          const text = document.querySelector(s)!.firstChild as Text;
          const out: string[] = [];
          let last = NaN;
          for (const m of text.data.matchAll(/\S+/g)) {
            const range = document.createRange();
            range.setStart(text, m.index!);
            range.setEnd(text, m.index! + m[0].length);
            const top = Math.round(range.getBoundingClientRect().top);
            if (top === last) out[out.length - 1] += ` ${m[0]}`;
            else out.push(m[0]);
            last = top;
          }
          return out;
        }, sel);
      expect(await lines('#co-agentic-title')).toEqual(['Agentic setups', 'for teams']);
      expect(await lines('#co-strategy-title')).toEqual(['Strategy and', 'advisory']);
      await context.close();
    });

    it('desktop: each tab lands on its section, marks itself, writes the address and moves focus into the section', async () => {
      const { page, context, errors } = await open(engine);
      for (const id of IDS) {
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.waitForTimeout(100);
        await page.click(`main nav[data-rows-index] a[href="#${id}"]`);
        await page.waitForTimeout(1400);
        expect(await headingTop(page, id), id).toBe(96);
        expect(await page.evaluate(() => location.hash)).toBe(`#${id}`);
        expect(await page.getAttribute(`main nav[data-rows-index] a[href="#${id}"]`, 'aria-current'), id).toBe('true');
        expect(await page.evaluate(() => document.activeElement?.closest('[data-rows-item]')?.id), id).toBe(id);
      }
      expect(errors).toEqual([]);
      await context.close();
    });

    it.each([
      ['desktop', { width: 1440, height: 900 }],
      ['phone', PHONE],
    ])('%s: on arrival "AI and automation" is the current tab, as both boards draw it; in the sections the tabs follow the reader', async (_, viewport) => {
      const { page, context, errors } = await open(engine, viewport);
      // the page tabs and the sheet's copy of them
      const current = () =>
        page.evaluate(() => [...document.querySelectorAll('[data-rows-index] a[aria-current="true"]')].map((a) => a.getAttribute('href')));
      await expect.poll(current).toEqual(['#ai-and-automation', '#ai-and-automation']);
      expect(collapse(await page.textContent('[data-rows-bar-label]'))).toBe('AI and automation');
      await page.evaluate(() => window.scrollTo(0, document.getElementById('ways-to-work')!.getBoundingClientRect().top + scrollY + 40));
      await expect.poll(current).toEqual(['#ways-to-work', '#ways-to-work']);
      await page.evaluate(() => window.scrollTo(0, 0));
      await expect.poll(current).toEqual(['#ai-and-automation', '#ai-and-automation']);
      expect(errors).toEqual([]);
      await context.close();
    });

    it('phone: the bar is absent on the first screen and names the section in view once the sections reach the top', async () => {
      const { page, context, errors } = await open(engine, PHONE);
      expect(await page.getAttribute('[data-rows-bar]', 'data-shown')).toBeNull();
      await page.evaluate(() => window.scrollTo(0, document.getElementById('growth')!.getBoundingClientRect().top + scrollY + 200));
      await expect.poll(() => page.getAttribute('[data-rows-bar]', 'data-shown')).toBe('');
      await expect.poll(async () => collapse(await page.textContent('[data-rows-bar-label]'))).toBe('Growth');
      await page.evaluate(() => window.scrollTo(0, document.getElementById('ai-and-automation')!.getBoundingClientRect().top + scrollY + 300));
      await expect.poll(async () => collapse(await page.textContent('[data-rows-bar-label]'))).toBe('AI and automation');
      expect(errors).toEqual([]);
      await context.close();
    });

    it('phone: a tap on the bar opens the anchors in the sheet; choosing one closes it on that section', async () => {
      const { page, context, errors } = await open(engine, PHONE);
      await page.evaluate(() => window.scrollTo(0, document.getElementById('data')!.getBoundingClientRect().top + scrollY + 100));
      await expect.poll(() => page.getAttribute('[data-rows-bar]', 'data-shown')).toBe('');
      // the bar slides in under the sticky 56 px header; tap it where it rests
      await expect.poll(() => page.evaluate(() => Math.round(document.querySelector('[data-rows-bar]')!.getBoundingClientRect().top))).toBe(56);
      const bar = await page.evaluate(() => {
        const r = document.querySelector('[data-rows-bar]')!.getBoundingClientRect();
        return { x: r.left + 120, y: r.top + r.height / 2 };
      });
      await page.mouse.click(bar.x, bar.y);
      await expect.poll(() => page.evaluate(() => document.querySelector<HTMLDialogElement>('dialog[data-rows-sheet]')!.open)).toBe(true);
      await page.waitForTimeout(400);
      expect(await page.locator('dialog[data-rows-sheet] a').count()).toBe(8);
      await page.click('dialog[data-rows-sheet] a[href="#tools"]');
      await page.waitForTimeout(1500);
      expect(await page.evaluate(() => document.querySelector<HTMLDialogElement>('dialog[data-rows-sheet]')!.open)).toBe(false);
      // the section's top under the sticky header; its own padding keeps the heading clear of the bar
      expect(await top(page, 'tools')).toBe(56);
      await expect.poll(async () => collapse(await page.textContent('[data-rows-bar-label]'))).toBe('Tools');
      expect(errors).toEqual([]);
      await context.close();
    });

    it.each([
      ['desktop', { width: 1440, height: 900 }, 380, 163],
      ['phone', PHONE, 189, 141],
    ])('%s: pressing "Join your team" shows the team side with Resume (PDF) and records that the visitor took over', async (_, viewport, projectsHeight, teamHeight) => {
      const { page, context, errors } = await open(engine, viewport);
      await page.evaluate(() => {
        (window as Any).tookOver = 0;
        document.addEventListener('collaboration:took-over', () => (window as Any).tookOver++);
      });
      const height = () => page.evaluate(() => document.querySelector<HTMLElement>('[data-collab-window]')!.offsetHeight);
      expect(await height()).toBe(projectsHeight);
      expect(await page.isVisible('[data-collab-action="resume"]')).toBe(false);

      await page.click('[data-collab-switch-option="team"]');
      await page.waitForTimeout(600);
      expect(await page.getAttribute('[data-collab-window]', 'data-side')).toBe('team');
      expect(await page.isVisible('[data-collab-action="resume"]')).toBe(true);
      expect(collapse(await page.textContent('[data-collab-action="resume"]'))).toBe('Resume (PDF)');
      expect(await page.isVisible('[data-collab-side="team"]')).toBe(true);
      expect(await page.isVisible('[data-collab-side="projects"]')).toBe(false);
      expect(await height()).toBe(teamHeight);
      expect(await page.getAttribute('[data-computer]', 'data-visitor-took-over')).toBe('');
      expect(await page.evaluate(() => (window as Any).tookOver)).toBe(1);

      await page.click('[data-collab-switch-option="projects"]');
      await page.waitForTimeout(600);
      expect(await page.getAttribute('[data-collab-window]', 'data-side')).toBe('projects');
      expect(await height()).toBe(projectsHeight);
      expect(await page.evaluate(() => (window as Any).tookOver)).toBe(1);
      expect(errors).toEqual([]);
      await context.close();
    });

    it.each([
      ['desktop', { width: 1440, height: 900 }],
      ['phone', PHONE],
    ])("%s: the first press on \"Join your team\" counts even before the page's module scripts arrive", async (_, viewport) => {
      const context = await browsers[engine].newContext({ viewport, hasTouch: viewport.width < 1024 });
      const page = await context.newPage();
      const errors: string[] = [];
      page.on('pageerror', (e: Error) => errors.push(String(e)));
      let release!: () => void;
      const gate = new Promise<void>((done) => (release = done));
      await page.route('**/_astro/**/*.js', async (route: Any) => {
        await gate;
        await route.continue();
      });
      await page.goto(`${origin}/collaboration`, { waitUntil: 'commit' });
      const team = page.locator('[data-collab-switch-option="team"]');
      await team.waitFor({ state: 'visible' });
      if (viewport.width < 1024) await team.tap();
      else await team.click();
      const state = () =>
        page.evaluate(() => ({
          ready: document.querySelector('[data-collab-window]')!.hasAttribute('data-collab-ready'),
          side: document.querySelector<HTMLElement>('[data-collab-window]')!.dataset.side,
          tookOver: document.querySelector('[data-computer]')!.hasAttribute('data-visitor-took-over'),
        }));
      // the press shows at once, the hero's script still held back
      expect(await state()).toEqual({ ready: false, side: 'team', tookOver: true });
      expect(await page.isVisible('[data-collab-action="resume"]')).toBe(true);
      // the script arrives: the loop finds the visitor in charge and leaves the side where the press put it
      release();
      await page.waitForSelector('[data-collab-window][data-collab-ready]', { state: 'attached' });
      await page.waitForTimeout(1500);
      expect(await state()).toEqual({ ready: true, side: 'team', tookOver: true });
      // and the switch goes on working from the bound script
      await page.click('[data-collab-switch-option="projects"]');
      await page.waitForTimeout(600);
      expect((await state()).side).toBe('projects');
      expect(errors).toEqual([]);
      await context.close();
    });
  });
});
