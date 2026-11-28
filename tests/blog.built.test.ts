// The Blog and its feed, as built. Three builds are read here:
// - the site `npm run build` wrote to .vercel/output: the launch state, with no posts (run the build first);
// - a second build with no posts, which this file runs itself in a temporary folder, so the feed can be compared
//   byte for byte across two builds;
// - a build with the one post in tests/fixtures/blog, also run here in a temporary folder: src/content.config.ts reads
//   the posts from the folder named in BLOG_POSTS_DIR when it is set, so the index and article layouts and a feed
//   with one item can be checked before the first real post exists.
// The two extra builds copy the sources and the config into a temporary root (node_modules linked) and run Astro's
// build API there, so they never touch .vercel/output. They run side by side and take about a minute.
// @vitest-environment node
import { execFile } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { getTransformedRoutes } from '@vercel/routing-utils';
// @ts-expect-error jsdom ships no types and @types/jsdom is not installed; only window.document is used
import { JSDOM } from 'jsdom';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PUBLISHED_POSTS } from './published-posts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUTPUT = `${ROOT}/.vercel/output/`;
const FIXTURE_POSTS = `${ROOT}/tests/fixtures/blog`;
const BUILD_TIMEOUT = 600_000;

const parse = (html: string): Document => new JSDOM(html).window.document;
const parseXml = (xml: string): Document => new (new JSDOM('').window.DOMParser)().parseFromString(xml, 'application/xml');
const text = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
const texts = (els: Iterable<Element>) => [...els].map((el) => text(el));
/** The last element of the page's main that is not a script: Astro writes a component's script after its markup. */
const lastPart = (main: Element) => [...main.children].filter((el) => el.localName !== 'script').at(-1);

interface Route {
  src?: string;
  dest?: string;
  status?: number;
  continue?: boolean;
  handle?: string;
  headers?: Record<string, string>;
}

/** The route a request for `path` ends on when no file answers it: header rules that continue are passed over. */
function routeWithoutFile(routes: Route[], path: string) {
  const matches = (r: Route) => r.src !== undefined && new RegExp(r.src).test(path);
  const filesystem = routes.findIndex((r) => r.handle === 'filesystem');
  const before = routes.slice(0, filesystem).filter(matches);
  const after = routes.slice(filesystem + 1).find((r) => r.handle === undefined && matches(r) && !r.continue);
  return { before, after };
}

// ---- RSS 2.0, as https://www.rssboard.org/rss-specification defines it ----
const CHANNEL_ELEMENTS = new Set([
  'title', 'link', 'description', 'language', 'copyright', 'managingEditor', 'webMaster', 'pubDate', 'lastBuildDate',
  'category', 'generator', 'docs', 'cloud', 'ttl', 'image', 'rating', 'textInput', 'skipHours', 'skipDays', 'item',
]);
const ITEM_ELEMENTS = new Set([
  'title', 'link', 'description', 'author', 'category', 'comments', 'enclosure', 'guid', 'pubDate', 'source',
]);
const RFC822 = /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun), \d{2} (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{4} \d{2}:\d{2}:\d{2} (GMT|[+-]\d{4})$/;
const isAbsoluteUrl = (value: string) => /^https?:\/\/[^/\s]+/.test(value);

/** Every way the document breaks RSS 2.0; an empty list is a valid feed. */
function rssProblems(doc: Document): string[] {
  const problems: string[] = [];
  if (doc.getElementsByTagName('parsererror').length > 0) return ['not well-formed XML'];
  const rss = doc.documentElement;
  if (rss.localName !== 'rss') problems.push(`root element is <${rss.localName}>`);
  if (rss.getAttribute('version') !== '2.0') problems.push(`version is ${rss.getAttribute('version')}`);
  const channels = [...rss.children].filter((el) => el.localName === 'channel');
  if (channels.length !== 1 || rss.children.length !== 1) return [...problems, 'rss holds other than one channel'];
  const [channel] = channels;
  // an element in another namespace (atom:link) is allowed when its prefix is declared
  const foreign = (el: Element) => el.namespaceURI !== null && el.namespaceURI !== '';
  for (const el of channel.children) {
    if (!foreign(el) && !CHANNEL_ELEMENTS.has(el.localName)) problems.push(`channel has <${el.localName}>`);
  }
  for (const name of ['title', 'link', 'description']) {
    const found = [...channel.children].filter((el) => !foreign(el) && el.localName === name);
    if (found.length !== 1 || text(found[0]) === '') problems.push(`channel needs one non-empty <${name}>`);
  }
  const link = [...channel.children].find((el) => el.localName === 'link' && !foreign(el));
  if (link && !isAbsoluteUrl(text(link))) problems.push('channel link is not an absolute URL');
  for (const date of [...channel.children].filter((el) => el.localName === 'pubDate' || el.localName === 'lastBuildDate')) {
    if (!RFC822.test(text(date))) problems.push(`channel <${date.localName}> is not an RFC 822 date`);
  }
  for (const item of [...channel.children].filter((el) => el.localName === 'item')) {
    const child = (name: string) => [...item.children].find((el) => !foreign(el) && el.localName === name);
    for (const el of item.children) {
      if (!foreign(el) && !ITEM_ELEMENTS.has(el.localName)) problems.push(`item has <${el.localName}>`);
    }
    if (!child('title') && !child('description')) problems.push('item has neither title nor description');
    const itemLink = child('link');
    if (itemLink && !isAbsoluteUrl(text(itemLink))) problems.push('item link is not an absolute URL');
    const guid = child('guid');
    if (guid && guid.getAttribute('isPermaLink') !== 'false' && !isAbsoluteUrl(text(guid)))
      problems.push('a permalink guid is not an absolute URL');
    const pubDate = child('pubDate');
    if (pubDate && !RFC822.test(text(pubDate))) problems.push('item pubDate is not an RFC 822 date');
  }
  return problems;
}

const channelOf = (doc: Document) => doc.documentElement.getElementsByTagName('channel')[0];
const itemsOf = (doc: Document) => [...channelOf(doc).children].filter((el) => el.localName === 'item');
const childText = (el: Element, name: string) => text([...el.children].find((c) => c.localName === name));

// ---- the two builds this file runs ----
const execFileAsync = promisify(execFile);
const roots: string[] = [];

/** Builds a copy of the site in a temporary root and returns its .vercel/output folder. */
async function buildSite(postsDir: string | null): Promise<string> {
  // the real path: on macOS the temporary folder sits behind a link (/var is /private/var), which Astro's module ids
  // do not follow
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'blog-build-')));
  roots.push(root);
  for (const entry of ['src', 'public', 'astro.config.mjs', 'tsconfig.json', 'package.json', 'vercel.json']) {
    cpSync(`${ROOT}/${entry}`, `${root}/${entry}`, { recursive: true });
  }
  symlinkSync(`${ROOT}/node_modules`, `${root}/node_modules`, 'dir');
  // the caches would otherwise sit in node_modules, which the copy shares with the project
  const options = { root, cacheDir: `${root}/cache`, vite: { cacheDir: `${root}/cache/vite` }, logLevel: 'error' };
  const script = `const { build } = await import('astro'); await build(${JSON.stringify(options)});`;
  const env: Record<string, string | undefined> = { ...process.env, BLOG_POSTS_DIR: postsDir ?? '' };
  for (const key of Object.keys(env)) if (key === 'NODE_ENV' || key.startsWith('VITEST')) delete env[key];
  await execFileAsync(process.execPath, ['--input-type=module', '-e', script], {
    cwd: root,
    env,
    maxBuffer: 64 * 1024 * 1024,
  });
  return `${root}/.vercel/output/`;
}

let secondEmpty = '';
let withPost = '';

beforeAll(async () => {
  if (!existsSync(`${OUTPUT}static/index.html`)) throw new Error(`no prerendered site in ${OUTPUT}: run the build first`);
  [secondEmpty, withPost] = await Promise.all([buildSite(null), buildSite(FIXTURE_POSTS)]);
}, BUILD_TIMEOUT);

afterAll(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

const SEVEN = [
  '01 AI agents and automation',
  '02 Agentic engineering',
  '03 Memory and context',
  '04 Data and analytics',
  '05 Growth and measurement',
  '06 Tools and setups',
  '07 A practice run on agents',
];

describe.runIf(PUBLISHED_POSTS === 0)('the Blog at launch, with no posts', () => {
  const page = () => parse(readFileSync(`${OUTPUT}static/blog/index.html`, 'utf8'));

  it('/blog shows the seven topics, each with its line and the place its work lives today', () => {
    const doc = page();
    const main = doc.querySelector('main')!;
    expect(text(main.querySelector('h1'))).toBe('Blog');
    expect(text(main.querySelector('[data-blog-statement]'))).toBe(
      'Nothing is published yet. The first posts will cover these seven subjects.',
    );
    const topics = [...main.querySelectorAll('[data-blog-topic]')];
    expect(topics.map((t) => `${text(t.querySelector('[data-topic-number]'))} ${text(t.querySelector('h3'))}`)).toEqual(SEVEN);
    for (const topic of topics) expect(text(topic.querySelector('[data-topic-line]')).length).toBeGreaterThan(20);
    // topic 07's line, as ruling 125 set it (away from the "run my consultancy with agents" wording of ruling 119)
    expect(text(topics[6].querySelector('[data-topic-line]'))).toBe(
      'The system behind my practice and my own products: how a job is handed out, the checks it must pass and who accepts the result.',
    );
    expect(topics.map((t) => text(t.querySelector('a[href]')))).toEqual([
      'Collaboration',
      'Agent Blueprint',
      'Collaboration',
      'Health demos',
      'Health demos',
      'Collaboration · Tools',
      'My System',
    ]);
  });

  it('/blog offers the feed and LinkedIn, lists the projects meanwhile, and shows no post and no topic filter', () => {
    const main = page().querySelector('main')!;
    expect(main.querySelector('a[href="/feed.xml"]')).not.toBeNull();
    expect(main.querySelector('a[href="https://www.linkedin.com/in/dombenger"]')).not.toBeNull();
    expect(main.querySelectorAll('[data-meanwhile-project]')).toHaveLength(9);
    expect(main.querySelector('[data-blog-post]')).toBeNull();
    expect(main.querySelector('[data-blog-tabs]')).toBeNull();
  });

  it('/blog carries the Blog hero computer and ends its main with the close, "thinking."', () => {
    const main = page().querySelector('main')!;
    expect(text(main.querySelector('[data-computer] [data-computer-label]'))).toBe('Blog');
    expect(main.querySelector('[data-computer-screen] [data-blog-desk]')).not.toBeNull();
    expect(lastPart(main)?.matches('[data-close]')).toBe(true);
    expect(text(main.querySelector('[data-close-word]'))).toBe('thinking.');
  });

  it('/blog/anything answers with the 404 page: no post page is built', () => {
    expect(readdirSync(`${OUTPUT}static/blog`)).toEqual(['index.html']);
    const routes: Route[] = JSON.parse(readFileSync(`${OUTPUT}config.json`, 'utf8')).routes;
    const { before, after } = routeWithoutFile(routes, '/blog/anything');
    for (const r of before) expect(r.continue && r.dest === undefined && r.status === undefined, JSON.stringify(r)).toBe(true);
    expect(after).toMatchObject({ dest: '/404.html', status: 404 });
  });

  it('/blog/rss.xml forwards to /feed.xml with a 308', () => {
    const vercel = JSON.parse(readFileSync(`${ROOT}/vercel.json`, 'utf8'));
    const { routes, error } = getTransformedRoutes({ redirects: vercel.redirects, headers: vercel.headers });
    expect(error).toBeNull();
    const rule = (routes as Route[]).find((r) => r.src !== undefined && r.status !== undefined && new RegExp(r.src).test('/blog/rss.xml'));
    expect(rule).toMatchObject({ status: 308, headers: { Location: '/feed.xml' } });
  });

  it('/feed.xml is served as RSS, and every page points feed readers at it', () => {
    const vercel = JSON.parse(readFileSync(`${ROOT}/vercel.json`, 'utf8'));
    const { routes, error } = getTransformedRoutes({ redirects: vercel.redirects, headers: vercel.headers });
    expect(error).toBeNull();
    const rule = (routes as Route[]).find((r) => r.src !== undefined && r.headers?.['Content-Type'] && new RegExp(r.src).test('/feed.xml'));
    expect(rule?.headers?.['Content-Type']).toBe('application/rss+xml; charset=utf-8');
    for (const page of ['index.html', 'blog/index.html', 'experience/index.html', '404.html']) {
      const link = parse(readFileSync(`${OUTPUT}static/${page}`, 'utf8')).querySelector('head link[rel="alternate"][type="application/rss+xml"]');
      expect(link?.getAttribute('href'), page).toBe('/feed.xml');
    }
  });
});

describe('where he lives or works from (ruling 112c)', () => {
  it('no Blog page and no feed names Berlin, at launch or with a post', () => {
    const files = [
      `${OUTPUT}static/blog/index.html`,
      `${OUTPUT}static/feed.xml`,
      `${withPost}static/blog/index.html`,
      `${withPost}static/blog/fixture-post/index.html`,
      `${withPost}static/feed.xml`,
    ];
    for (const file of files) expect(readFileSync(file, 'utf8'), file).not.toMatch(/Berlin/i);
  });
});

describe('the feed at launch', () => {
  const feed = () => readFileSync(`${OUTPUT}static/feed.xml`, 'utf8');

  it('/feed.xml is valid RSS 2.0: a channel for the Blog with one item per published post and no build date', () => {
    const doc = parseXml(feed());
    expect(rssProblems(doc)).toEqual([]);
    const channel = channelOf(doc);
    expect(childText(channel, 'link')).toBe('https://dbenger.com/blog');
    expect(itemsOf(doc)).toHaveLength(PUBLISHED_POSTS);
    expect(channel.getElementsByTagName('lastBuildDate')).toHaveLength(0);
    if (PUBLISHED_POSTS === 0) expect(channel.getElementsByTagName('pubDate')).toHaveLength(0);
  });

  it('comes out byte for byte the same from a second build', () => {
    expect(readFileSync(`${secondEmpty}static/feed.xml`).equals(readFileSync(`${OUTPUT}static/feed.xml`))).toBe(true);
  });
});

describe('with one post (tests/fixtures/blog)', () => {
  const read = (file: string) => parse(readFileSync(`${withPost}static/${file}`, 'utf8'));

  it('/blog switches to the index layout: the post with its date, topic and reading time, in place of the topics', () => {
    const main = read('blog/index.html').querySelector('main')!;
    expect(main.querySelector('[data-blog-statement]')).toBeNull();
    expect(main.querySelector('[data-blog-topic]')).toBeNull();
    const rows = [...main.querySelectorAll('[data-blog-post]')];
    expect(rows).toHaveLength(1);
    const [row] = rows;
    expect(text(row.querySelector('h2'))).toBe('A fixture post for the Blog tests');
    expect(row.querySelector('h2 a')?.getAttribute('href')).toBe('/blog/fixture-post');
    expect(text(row.querySelector('[data-post-summary]'))).toBe(
      'One sentence that stands in for a post summary while the tests build the Blog with a single post.',
    );
    expect(row.querySelector('time')?.getAttribute('datetime')).toBe('2026-02-05');
    expect(text(row.querySelector('time'))).toBe('February 2026');
    expect(text(row.querySelector('[data-post-topic]'))).toBe('Agentic engineering');
    expect(text(row.querySelector('[data-post-reading]'))).toBe('2 min');
    expect(lastPart(main)?.matches('[data-close]')).toBe(true);
  });

  it('/blog/fixture-post renders the article layout from the post', () => {
    const main = read('blog/fixture-post/index.html').querySelector('main')!;
    expect(texts(main.querySelectorAll('[data-article-crumbs] a'))).toEqual(['Blog', 'Agentic engineering']);
    expect(text(main.querySelector('h1'))).toBe('A fixture post for the Blog tests');
    expect(text(main.querySelector('[data-article-dek]'))).toBe(
      'One sentence that stands in for a post summary while the tests build the Blog with a single post.',
    );
    const meta = main.querySelector('[data-article-meta]')!;
    expect(text(meta.querySelector('[data-article-author]'))).toBe('Dominik Benger');
    expect(meta.querySelector('time')?.getAttribute('datetime')).toBe('2026-02-05');
    expect(text(meta.querySelector('time'))).toBe('February 2026');
    expect(text(meta.querySelector('[data-article-reading]'))).toBe('2 min read');
    expect(texts(main.querySelectorAll('[data-article-contents] a'))).toEqual(['First section', 'Second section', 'Third section']);
    expect(texts(main.querySelectorAll('[data-article-body] h2'))).toEqual(['First section', 'Second section', 'Third section']);
    expect(text(main.querySelector('[data-article-body] pre'))).toContain('"name": "fixture"');
    expect(text(main.querySelector('[data-article-filed]'))).toBe('Filed under Agentic engineering');
    expect(lastPart(main)?.matches('[data-close]')).toBe(true);
  });

  it('the article carries "Copy as Markdown" and the toolbar "Ask your AI about this post" with four assistants and no copy cell', () => {
    const actions = read('blog/fixture-post/index.html').querySelector('[data-article-actions]')!;
    expect(text(actions.querySelector('[data-copy-markdown]'))).toBe('Copy as Markdown');
    const toolbar = actions.querySelector('[data-ask-ai]')!;
    expect(toolbar.hasAttribute('data-agent-skip')).toBe(true);
    expect(text(toolbar.querySelector('.ai-toolbar__idle'))).toBe('Ask your AI about this post');
    const cells = [...toolbar.querySelectorAll('a[data-assistant]')];
    expect(cells.map((a) => a.getAttribute('data-assistant'))).toEqual(['chatgpt', 'claude', 'gemini', 'perplexity']);
    expect(toolbar.querySelector('button')).toBeNull();
    // the prompt points at the post's own Markdown copy
    expect(decodeURIComponent(cells[0].getAttribute('href')!)).toContain('https://dbenger.com/blog/fixture-post.md');
  });

  it('the article has its own title, description and canonical address', () => {
    const doc = read('blog/fixture-post/index.html');
    const title = text(doc.querySelector('main h1'));
    expect(doc.title).toBe(`${title} | Dominik Benger`);
    expect(doc.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe('https://dbenger.com/blog/fixture-post');
    expect(doc.querySelector('meta[name="description"]')?.getAttribute('content')).not.toBe('Writing by Dominik Benger on product, analytics and AI.');
  });

  it('the author card offers "All posts" and no "Book a call"', () => {
    const card = read('blog/fixture-post/index.html').querySelector('[data-article-author-card]')!;
    expect(text(card.querySelector('[data-author-name]'))).toBe('Dominik Benger');
    expect(texts(card.querySelectorAll('a'))).toEqual(['All posts']);
    expect(card.querySelector('a')?.getAttribute('href')).toBe('/blog');
  });

  it('the feed carries the post as its one item, dated from the post', () => {
    const doc = parseXml(readFileSync(`${withPost}static/feed.xml`, 'utf8'));
    expect(rssProblems(doc)).toEqual([]);
    const items = itemsOf(doc);
    expect(items).toHaveLength(1);
    const [item] = items;
    expect(childText(item, 'title')).toBe('A fixture post for the Blog tests');
    expect(childText(item, 'link')).toBe('https://dbenger.com/blog/fixture-post');
    expect(childText(item, 'guid')).toBe('https://dbenger.com/blog/fixture-post');
    expect(childText(item, 'pubDate')).toBe('Thu, 05 Feb 2026 00:00:00 GMT');
    expect(childText(item, 'description')).toBe(
      'One sentence that stands in for a post summary while the tests build the Blog with a single post.',
    );
    expect(channelOf(doc).getElementsByTagName('lastBuildDate')).toHaveLength(0);
  });
});
