// What an agent in the visitor's browser gets from the built site (.vercel/output/static, run the build first), in a
// real browser (Playwright):
// - the contact form's one-topic prefill: /contact?topic=<slug> chooses that chip once the island hydrates, and an
//   unknown slug chooses none;
// - the WebMCP tools, registered on a stand-in `document.modelContext` (no browser ships the API by default): every
//   tool is there, the read tools answer from the site's own files, and open_contact_form opens the form with its
//   topic chosen and sends nothing.
// @vitest-environment node
import { execSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { PUBLISHED_POSTS } from './published-posts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const STATIC = `${ROOT}/.vercel/output/static/`;

// Playwright's own types are not installed in the project, so its objects stay untyped here
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Page = any;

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
  '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.md': 'text/markdown; charset=utf-8',
  '.xml': 'application/rss+xml; charset=utf-8', '.json': 'application/json',
};

let server: Server;
let origin = '';
let browser: { newPage(options?: object): Promise<Page>; close(): Promise<void> };

beforeAll(async () => {
  if (!existsSync(`${STATIC}contact/index.html`)) throw new Error(`no prerendered site in ${STATIC}: run the build first`);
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

/** The chips the form shows as chosen, once the island has hydrated (it hydrates when it comes into view). */
async function chosenChips(page: Page): Promise<string[]> {
  await page.locator('.contact-send').scrollIntoViewIfNeeded();
  await page.waitForFunction(() => document.querySelector('.contact-send button')?.getAttribute('type') === 'submit');
  return page.$$eval('fieldset button[aria-pressed="true"]', (buttons: Element[]) => buttons.map((b) => b.getAttribute('data-label')));
}

describe('the contact form opened with a topic', { timeout: 30000 }, () => {
  it.each([
    [1440, 900],
    [390, 844],
  ])('at %i px, /contact?topic=a-role-on-your-team shows "A role on your team" chosen', async (width, height) => {
    const page = await browser.newPage({ viewport: { width, height } });
    const errors: string[] = [];
    page.on('pageerror', (e: Error) => errors.push(String(e)));
    await page.goto(`${origin}/contact?topic=a-role-on-your-team`);
    expect(await chosenChips(page)).toEqual(['A role on your team']);
    // nothing else is filled in for the visitor
    expect(await page.inputValue('#contact-message')).toBe('');
    expect(await page.inputValue('#contact-name')).toBe('');
    expect(errors).toEqual([]);
    await page.close();
  });

  it('/contact?topic=nonsense and /contact choose no topic', async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.goto(`${origin}/contact?topic=nonsense`);
    expect(await chosenChips(page)).toEqual([]);
    await page.goto(`${origin}/contact`);
    expect(await chosenChips(page)).toEqual([]);
    await page.close();
  });

  it('a chosen topic can still be changed by the visitor', async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.goto(`${origin}/contact?topic=workshops`);
    expect(await chosenChips(page)).toEqual(['Workshops']);
    await page.click('fieldset button[data-label="Data and analytics"]');
    expect(await page.$$eval('fieldset button[aria-pressed="true"]', (b: Element[]) => b.map((x) => x.getAttribute('data-label')))).toEqual([
      'Data and analytics',
    ]);
    await page.close();
  });
});

describe('the WebMCP tools', { timeout: 30000 }, () => {
  const refused: string[] = [];
  afterEach(() => {
    expect(refused, 'the content security policy refused something').toEqual([]);
    refused.length = 0;
  });

  /** A page whose browser offers a stand-in WebMCP API that records every tool registered. */
  async function withModelContext(path: string): Promise<Page> {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    // the loader is an inline script: a hash missing from the page's policy would block it with a console error
    page.on('console', (message: { text(): string }) => {
      if (/Content Security Policy/i.test(message.text())) refused.push(message.text());
    });
    await page.addInitScript(() => {
      const tools: { name: string }[] = [];
      (window as unknown as { __tools: unknown[] }).__tools = tools;
      Object.defineProperty(document, 'modelContext', {
        value: { registerTool: (tool: { name: string }) => (tools.push(tool), Promise.resolve()) },
      });
    });
    await page.goto(`${origin}${path}`);
    await page.waitForFunction(() => (window as unknown as { __tools: unknown[] }).__tools.length >= 10);
    return page;
  }

  const call = (page: Page, name: string, input: Record<string, unknown> = {}) =>
    page.evaluate(
      async ([n, i]: [string, Record<string, unknown>]) => {
        const tool = (window as unknown as { __tools: { name: string; execute: (x: unknown) => Promise<{ content: { text: string }[] }> }[] }).__tools.find((t) => t.name === n)!;
        return (await tool.execute(i)).content[0].text;
      },
      [name, input],
    );

  it('registers the ten tools, the read tools marked read-only', async () => {
    const page = await withModelContext('/experience');
    const tools = await page.evaluate(() =>
      (window as unknown as { __tools: { name: string; annotations?: { readOnlyHint?: boolean } }[] }).__tools.map((t) => [t.name, t.annotations?.readOnlyHint ?? false]),
    );
    expect(tools).toEqual([
      ['read_page', true], ['open_page', false], ['list_projects', true], ['get_project', true], ['list_services', true],
      ['get_service', true], ['open_contact_form', false], ['get_contact', true], ['list_posts', true], ['read_post', true],
    ]);
    await page.close();
  });

  it('a browser without the API fetches nothing for WebMCP', async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const requests: string[] = [];
    page.on('request', (r: { url(): string }) => requests.push(r.url()));
    await page.goto(`${origin}/experience`, { waitUntil: 'networkidle' });
    expect(requests.filter((url) => /webmcp/i.test(url))).toEqual([]);
    await page.close();
  });

  it('read_page answers a page\'s Markdown copy, list_posts the empty Blog, get_project a project', async () => {
    const page = await withModelContext('/');
    expect(await call(page, 'read_page', { page: 'experience' })).toBe(readFileSync(`${STATIC}experience.md`, 'utf8'));
    if (PUBLISHED_POSTS === 0) {
      expect(await call(page, 'list_posts')).toBe(
        'No posts are published yet. New posts appear at https://dbenger.com/blog and in the feed https://dbenger.com/feed.xml.',
      );
      expect(await call(page, 'read_post', { slug: 'anything' })).toContain('No posts are published yet.');
    } else {
      expect(await call(page, 'list_posts')).not.toContain('No posts are published yet.');
    }
    expect(await call(page, 'get_project', { slug: 'agent-blueprint' })).toContain('## Agent Blueprint');
    expect(await call(page, 'get_service', { id: 'workshops' })).toContain('## Workshops');
    await page.close();
  });

  it('open_contact_form opens the form with its one topic chosen, and sends nothing', async () => {
    const page = await withModelContext('/projects');
    const posts: string[] = [];
    page.on('request', (r: { method(): string; url(): string }) => r.method() === 'POST' && posts.push(r.url()));
    const said = await call(page, 'open_contact_form', { topic: 'data-and-analytics' });
    expect(said).toContain('with "Data and analytics" chosen');
    // it lands on the form itself
    await page.waitForURL(`${origin}/contact?topic=data-and-analytics#send-a-message`);
    expect(await chosenChips(page)).toEqual(['Data and analytics']);
    expect(posts).toEqual([]);
    await page.close();
  });

  it('open_contact_form keeps a message the visitor has started', async () => {
    const page = await withModelContext('/contact');
    await chosenChips(page);
    await page.fill('#contact-message', 'We need help with our attribution.');
    const said = await call(page, 'open_contact_form', { topic: 'workshops' });
    expect(said).toContain('nothing was opened');
    expect(new URL(page.url()).search).toBe('');
    expect(await page.inputValue('#contact-message')).toBe('We need help with our attribution.');
    await page.close();
  });
});
