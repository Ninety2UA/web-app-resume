// How Vercel answers an agent, read from vercel.json through Vercel's own routing library (@vercel/routing-utils):
// a page asked for with `Accept: text/markdown` (any casing, not refused with q=0) answers its Markdown copy, both
// answers carry `Vary: Accept`, the HTML names the files for agents in its Link header, the agent files carry their
// content types and CORS, and every Markdown answer carries its estimated token count (x-markdown-tokens).
// The routes run before the file lookup, the way Vercel runs them; header rules after a rewrite match the rewritten
// address. A `has` or `missing` value is a regular expression matched against the whole header value, as Next.js
// does (`^(?:value)$`); routing-utils passes it through untouched, and each of ours carries its own ^ and $, so the
// match is the same whether or not the router anchors it. The second part serves the built output
// (.vercel/output/static) through the same routes, followed by the adapter's own (.vercel/output/config.json, which
// scripts/agent-files.mjs gives the token routes), and fetches the Markdown copies from it.
// @vitest-environment node
import { existsSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getTransformedRoutes } from '@vercel/routing-utils';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TOKENS_HEADER, markdownTokens, tokenRoutes, writeTokenRoutes } from '../scripts/agent-files.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const STATIC = `${ROOT}/.vercel/output/static`;
const PAGES = [
  ['/', '/index.md'],
  ['/experience', '/experience.md'],
  ['/projects', '/projects.md'],
  ['/collaboration', '/collaboration.md'],
  ['/contact', '/contact.md'],
  ['/blog', '/blog.md'],
  ['/legal', '/legal.md'],
  ['/privacy', '/privacy.md'],
  ['/cookies', '/cookies.md'],
  ['/blog/fixture-post', '/blog/fixture-post.md'],
] as const;
const MARKDOWN = 'text/markdown; charset=utf-8';
const AGENT = { accept: 'text/markdown, text/html;q=0.5' };
const BROWSER = { accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' };

interface Route {
  src?: string;
  dest?: string;
  status?: number;
  continue?: boolean;
  handle?: string;
  headers?: Record<string, string>;
  has?: { type: string; key: string; value?: string }[];
  missing?: { type: string; key: string; value?: string }[];
}

function vercelRoutes(): Route[] {
  const { routes, error } = getTransformedRoutes(JSON.parse(readFileSync(`${ROOT}/vercel.json`, 'utf8')));
  expect(error).toBeNull();
  return routes as Route[];
}

/**
 * The routes before the file lookup, applied to one request: each matching route adds its headers and may rewrite
 * the address; one that does not continue, or that answers with a status, ends the walk.
 */
function walk(routes: Route[], path: string, request: Record<string, string>) {
  let at = path;
  let status: number | undefined;
  const headers: Record<string, string> = {};
  for (const route of routes) {
    if (route.handle) break;
    const found = route.src ? new RegExp(route.src).exec(at) : null;
    if (!found) continue;
    const matches = (h: { type: string; key: string; value?: string }) =>
      h.type === 'header' && request[h.key] !== undefined && (!h.value || new RegExp(`^(?:${h.value})$`).test(request[h.key]));
    if (!(route.has ?? []).every(matches) || (route.missing ?? []).some(matches)) continue;
    for (const [key, value] of Object.entries(route.headers ?? {})) {
      headers[key.toLowerCase()] = value.replace(/\$(\d)/g, (_, n) => found[Number(n)] ?? '');
    }
    if (route.dest) at = route.dest.replace(/\$(\d)/g, (_, n) => found[Number(n)] ?? '');
    if (route.status) {
      status = route.status;
      break;
    }
    if (!route.continue) break;
  }
  return { path: at, headers, status };
}

const varies = (value: string | undefined) => (value ?? '').split(/\s*,\s*/);

describe('vercel.json, through Vercel\'s routing library', () => {
  const routes = vercelRoutes();

  it.each(PAGES)('Accept: text/markdown on %s answers %s with Vary: Accept and the Markdown type', (page, md) => {
    const answer = walk(routes, page, AGENT);
    expect(answer.path).toBe(md);
    expect(answer.headers['content-type']).toBe(MARKDOWN);
    expect(varies(answer.headers.vary)).toContain('Accept');
    // the Markdown answer takes the .md file's rules, not the page's
    expect(answer.headers['access-control-allow-origin']).toBe('*');
    expect(answer.headers.link).toBeUndefined();
    expect(answer.headers['content-security-policy']).toBe("frame-ancestors 'none'");
  });

  it.each(PAGES)('a browser on %s keeps the page, with Vary: Accept and a Link header naming %s', (page, md) => {
    const answer = walk(routes, page, BROWSER);
    expect(answer.path).toBe(page);
    expect(answer.headers['content-type']).toBeUndefined();
    expect(varies(answer.headers.vary)).toContain('Accept');
    const link = answer.headers.link ?? '';
    expect(link).toContain(`<${md}>; rel="alternate"; type="text/markdown"`);
    expect(link).toContain('</llms.txt>; rel="describedby"; type="text/plain"');
    expect(link).toContain('</.well-known/api-catalog>; rel="api-catalog"');
    expect(link).toContain('</.well-known/ai-catalog.json>; rel="ai-catalog"; type="application/json"');
  });

  it('a request with no Accept header gets the page', () => {
    expect(walk(routes, '/experience', {}).path).toBe('/experience');
  });

  // media types are case-insensitive (RFC 9110, 8.3.1); q=0 means "not acceptable" (12.4.2); HTML stays the default
  it.each([
    ['text/markdown', '/experience.md'],
    ['TEXT/MARKDOWN', '/experience.md'],
    ['Text/Markdown; q=0.5', '/experience.md'],
    ['text/markdown;q=1', '/experience.md'],
    ['text/markdown;q=0.01', '/experience.md'],
    ['text/markdown;charset=utf-8', '/experience.md'],
    ['text/html;q=0.9, text/markdown', '/experience.md'],
    ['text/html', '/experience'],
    ['text/markdown;q=0', '/experience'],
    ['text/markdown; q=0.0', '/experience'],
    ['text/markdown;q=0.00', '/experience'],
    ['text/markdown ; Q = 0.000', '/experience'],
    ['text/markdown;charset=utf-8;q=0', '/experience'],
    ['text/html, text/markdown;q=0', '/experience'],
    ['text/markdown;q=0, text/html', '/experience'],
    [BROWSER.accept, '/experience'],
    ['*/*', '/experience'],
    ['text/*', '/experience'],
    ['text/markdownx', '/experience'],
  ])('Accept: %s on /experience answers %s', (accept, path) => {
    const answer = walk(routes, '/experience', { accept });
    expect(answer.path).toBe(path);
    expect(answer.headers['content-type']).toBe(path.endsWith('.md') ? MARKDOWN : undefined);
    expect(walk(routes, '/', { accept }).path).toBe(path.endsWith('.md') ? '/index.md' : '/');
    expect(walk(routes, '/blog/fixture-post', { accept }).path).toBe(path.endsWith('.md') ? '/blog/fixture-post.md' : '/blog/fixture-post');
  });

  it('every negotiated page route takes the same Accept conditions', () => {
    const negotiated = routes.filter((route) => route.has);
    expect(negotiated).toHaveLength(3);
    for (const route of negotiated) {
      expect(route.has).toEqual(negotiated[0].has);
      expect(route.missing).toEqual(negotiated[0].missing);
    }
  });

  it('a Markdown copy asked for by its own address carries the Markdown type', () => {
    const answer = walk(routes, '/experience.md', {});
    expect(answer.path).toBe('/experience.md');
    expect(answer.headers['content-type']).toBe(MARKDOWN);
    expect(answer.headers['access-control-allow-origin']).toBe('*');
  });

  it('serves the agent files with their types, CORS and an hour of caching', () => {
    for (const path of ['/llms.txt', '/llms-full.txt', '/robots.txt'])
      expect(walk(routes, path, {}).headers['content-type'], path).toBe('text/plain; charset=utf-8');
    for (const path of ['/.well-known/ai-catalog.json', '/.well-known/ard.json', '/.well-known/mcp/server-card.json',
      '/.well-known/agent-skills/index.json', '/.well-known/poppy.json']) {
      const { headers } = walk(routes, path, {});
      expect(headers['content-type'], path).toBe('application/json; charset=utf-8');
      expect(headers['access-control-allow-origin'], path).toBe('*');
      expect(headers['cache-control'], path).toBe('public, max-age=3600');
    }
    const skill = walk(routes, '/.well-known/agent-skills/about-dominik-benger/SKILL.md', {});
    expect(skill.headers['content-type']).toBe(MARKDOWN);
    const catalogue = walk(routes, '/.well-known/api-catalog', {});
    expect(catalogue.headers['content-type']).toBe('application/linkset+json');
    expect(catalogue.headers.link).toBe('</.well-known/api-catalog>; rel="api-catalog"');
  });

  it('answers the MCP server card at the address the MCP extension reserves for it, with CORS', () => {
    const answer = walk(routes, '/api/mcp/server-card', {});
    expect(answer.path).toBe('/.well-known/mcp/server-card.json');
    expect(answer.headers['content-type']).toBe('application/json; charset=utf-8');
    expect(answer.headers['access-control-allow-origin']).toBe('*');
    // the MCP endpoint itself is the function's: no route rewrites it
    expect(walk(routes, '/api/mcp', AGENT).path).toBe('/api/mcp');
  });

  it('runs the functions (contact, the AI routes, the MCP server) in Dublin, the region the owner picked', () => {
    expect(JSON.parse(readFileSync(`${ROOT}/vercel.json`, 'utf8')).regions).toEqual(['dub1']);
  });

  it('keeps the existing redirect and the frame-ancestors header', () => {
    expect(walk(routes, '/blog/rss.xml', {})).toMatchObject({ status: 308, headers: { location: '/feed.xml' } });
    expect(walk(routes, '/feed.xml', {}).headers['content-type']).toBe('application/rss+xml; charset=utf-8');
    expect(walk(routes, '/anything', {}).headers['content-security-policy']).toBe("frame-ancestors 'none'");
  });

  // Search: the Markdown copies, llms.txt and llms-full.txt repeat the pages' words for agents, so search engines are told to
  // leave them out of their results. The header is set on the address asked for, before the Accept rewrites: some
  // search crawlers ask for pages as Markdown, and a page's own address must never carry it, whatever was asked
  it('keeps the Markdown copies, llms.txt and llms-full.txt out of search results, and never the pages', () => {
    for (const [page, md] of PAGES) {
      for (const request of [AGENT, BROWSER, {}]) expect(walk(routes, md, request).headers['x-robots-tag'], md).toBe('noindex');
      for (const request of [AGENT, BROWSER, {}, { accept: '*/*' }]) {
        expect(walk(routes, page, request).headers['x-robots-tag'], page).toBeUndefined();
      }
    }
    // llms.txt too: every page names it in its Link header, so Google finds it; agents read it either way
    for (const path of ['/llms.txt', '/llms-full.txt']) expect(walk(routes, path, {}).headers['x-robots-tag'], path).toBe('noindex');
    // the rules match whole names, a dot being a dot
    expect(walk(routes, '/llmsxtxt', {}).headers['x-robots-tag']).toBeUndefined();
    expect(walk(routes, '/faviconxsvg', {}).headers['cache-control']).toBeUndefined();
  });

  it('sends the old icon address to the current icon, and lets browsers keep icons and images for a day', () => {
    // to a PNG: Google's list of favicon formats has no SVG
    expect(walk(routes, '/icon.svg', {})).toMatchObject({ status: 308, headers: { location: '/favicon-192.png' } });
    for (const path of ['/favicon.svg', '/favicon.ico', '/favicon-16.png', '/favicon-32.png', '/favicon-192.png',
      '/apple-touch-icon.png', '/og-image.png', '/wallpapers/w8-fog-hills.webp', '/logos/google.png']) {
      expect(walk(routes, path, {}).headers['cache-control'], path).toBe('public, max-age=86400');
    }
    for (const path of ['/', '/experience', '/resume/Dominik_Benger_Resume.pdf']) {
      expect(walk(routes, path, BROWSER).headers['cache-control'], path).toBeUndefined();
    }
  });
});

describe('the token count on each Markdown answer', () => {
  const routes = vercelRoutes();
  const FILES = [
    { file: 'index.md', text: 'Home' },
    { file: 'experience.md', text: 'Experience, in Markdown.' },
    { file: 'blog/fixture-post.md', text: 'A post with an é and a 🙂' },
    { file: '.well-known/agent-skills/about-dominik-benger/SKILL.md', text: '# Skill' },
  ];
  const tokens = tokenRoutes(FILES) as Route[];
  const filesystem: Route = { handle: 'filesystem' };

  it('estimates a quarter of the characters, rounded up, counting code points', () => {
    expect(markdownTokens('')).toBe(0);
    expect(markdownTokens('abcd')).toBe(1);
    expect(markdownTokens('abcde')).toBe(2);
    expect(markdownTokens('é🙂🙂🙂')).toBe(1);
  });

  // Vercel puts vercel.json's routes and the adapter's together; the count is there in either order
  it.each([
    ['vercel.json first', [...routes, ...tokens, filesystem]],
    ['the adapter\'s first', [...tokens, ...routes, filesystem]],
  ])('%s: a Markdown answer carries its count, an HTML answer none', (_, order) => {
    for (const [page, md, text] of [
      ['/', '/index.md', 'Home'],
      ['/experience', '/experience.md', 'Experience, in Markdown.'],
      ['/blog/fixture-post', '/blog/fixture-post.md', 'A post with an é and a 🙂'],
    ]) {
      const count = String(markdownTokens(text));
      const negotiated = walk(order, page, AGENT);
      expect(negotiated.path, page).toBe(md);
      expect(negotiated.headers[TOKENS_HEADER], page).toBe(count);
      expect(walk(order, md, {}).headers[TOKENS_HEADER], md).toBe(count);
      expect(walk(order, page, BROWSER).headers[TOKENS_HEADER], page).toBeUndefined();
      expect(walk(order, page, { accept: 'text/html, text/markdown;q=0' }).headers[TOKENS_HEADER], page).toBeUndefined();
      expect(walk(order, page, { accept: 'TEXT/MARKDOWN' }).headers[TOKENS_HEADER], page).toBe(count);
    }
    // a file with no page (the skill) is counted at its own address only
    expect(walk(order, '/.well-known/agent-skills/about-dominik-benger/SKILL.md', {}).headers[TOKENS_HEADER]).toBe('2');
    expect(walk(order, '/experience.md.bak', {}).headers[TOKENS_HEADER]).toBeUndefined();
  });

  it('takes the page routes\' Accept conditions from vercel.json', () => {
    const negotiated = routes.find((route) => route.has)!;
    const page = tokens.find((route) => route.src === '^/experience$')!;
    expect(page.has).toEqual(negotiated.has);
    expect(page.missing).toEqual(negotiated.missing);
  });

  it('writes its routes just before the adapter\'s file lookup, in place of an earlier run\'s', () => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'token-routes-')));
    try {
      const adapter = [{ src: '^/(.*)/$', headers: { Location: '/$1' }, status: 308 }, { handle: 'filesystem' }, { src: '^/.*$', dest: '/404.html', status: 404 }];
      writeFileSync(`${dir}/config.json`, JSON.stringify({ version: 3, routes: adapter }));
      expect(writeTokenRoutes(`${dir}/static`, FILES)).toBe(true);
      writeTokenRoutes(`${dir}/static`, [{ file: 'index.md', text: 'Home, longer now' }]);
      const config = JSON.parse(readFileSync(`${dir}/config.json`, 'utf8'));
      expect(config.version).toBe(3);
      expect(config.routes).toEqual([adapter[0], ...tokenRoutes([{ file: 'index.md', text: 'Home, longer now' }]), ...adapter.slice(1)]);
      // no adapter routing next to the static output (a bare copy of the pages): nothing to write
      expect(writeTokenRoutes(`${dir}/elsewhere/static`, FILES)).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

const hasBuild = existsSync(`${STATIC}/index.html`) && existsSync(`${STATIC}/experience.md`);

describe.skipIf(!hasBuild)('the built output behind those routes', () => {
  let server: Server;
  let origin = '';
  const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.md': 'text/markdown', '.txt': 'text/plain', '.json': 'application/json' };

  beforeAll(async () => {
    const adapter: Route[] = JSON.parse(readFileSync(`${ROOT}/.vercel/output/config.json`, 'utf8')).routes;
    const filesystem = adapter.findIndex((route) => route.handle === 'filesystem');
    const before = [...vercelRoutes(), ...adapter.slice(0, filesystem)];
    const after = adapter.slice(filesystem + 1);
    const fileFor = (path: string) =>
      [path, `${path}/index.html`, `${path}.html`]
        .map((candidate) => `${STATIC}${candidate === '/' ? '/index.html' : candidate}`)
        .find((file) => existsSync(file) && statSync(file).isFile());
    server = createServer((req, res) => {
      const request = Object.fromEntries(Object.entries(req.headers).map(([k, v]) => [k, String(v)]));
      const first = walk(before, new URL(req.url ?? '/', 'http://x').pathname, request);
      if (first.status) return res.writeHead(first.status, first.headers).end();
      let file = fileFor(first.path);
      let status = 200;
      const headers = { ...first.headers };
      if (!file) {
        const last = walk(after, first.path, request);
        Object.assign(headers, last.headers);
        file = fileFor(last.path);
        status = last.status ?? 200;
      }
      if (!file) return res.writeHead(404, headers).end();
      res.writeHead(status, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', ...headers }).end(readFileSync(file));
    });
    await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(() => new Promise<void>((ok) => server.close(() => ok())));

  it.each(PAGES.filter(([page]) => !page.startsWith('/blog/')))('%s answers an agent with the bytes of %s', async (page, md) => {
    const response = await fetch(origin + page, { headers: AGENT });
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe(MARKDOWN);
    expect(varies(response.headers.get('vary') ?? '')).toContain('Accept');
    expect(await response.text()).toBe(readFileSync(`${STATIC}${md}`, 'utf8'));
  });

  it.each(PAGES.filter(([page]) => !page.startsWith('/blog/')))('%s answers a browser with its HTML', async (page) => {
    const response = await fetch(origin + page, { headers: BROWSER });
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(await response.text()).toMatch(/^<!DOCTYPE html>/i);
  });

  it('every Markdown file of the build carries its estimated token count in the adapter\'s routing', () => {
    const adapter: Route[] = JSON.parse(readFileSync(`${ROOT}/.vercel/output/config.json`, 'utf8')).routes;
    const filesystem = adapter.findIndex((route) => route.handle === 'filesystem');
    // the 404 page's copy answers after the file lookup, just before the adapter's own 404 answer (round 19)
    const notFound = adapter.findIndex((route) => route.dest === '/404.md');
    expect(adapter[notFound + 1]).toMatchObject({ dest: '/404.html', status: 404 });
    const counted = adapter.filter((route) => route.headers?.[TOKENS_HEADER] && route.dest !== '/404.md');
    // every other token route sits before the file lookup and lets the walk go on
    for (const route of counted) {
      expect(adapter.indexOf(route), route.src).toBeLessThan(filesystem);
      expect(route.continue, route.src).toBe(true);
    }
    const markdown: string[] = [];
    const collect = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = `${dir}/${entry.name}`;
        if (entry.isDirectory()) collect(path);
        else if (entry.name.endsWith('.md')) markdown.push(relative(STATIC, path));
      }
    };
    collect(STATIC);
    expect(markdown).toContain('experience.md');
    for (const file of markdown) {
      const own = walk(adapter, `/${file}`, {});
      expect(own.headers[TOKENS_HEADER], file).toBe(String(markdownTokens(readFileSync(`${STATIC}/${file}`, 'utf8'))));
    }
    expect(counted.filter((route) => !route.has)).toHaveLength(markdown.length);
  });

  it.each(PAGES.filter(([page]) => !page.startsWith('/blog/')))('%s answers an agent with the token count of %s, a browser without one', async (page, md) => {
    const count = String(markdownTokens(readFileSync(`${STATIC}${md}`, 'utf8')));
    const agent = await fetch(origin + page, { headers: AGENT });
    expect(agent.headers.get(TOKENS_HEADER)).toBe(count);
    expect((await fetch(origin + md)).headers.get(TOKENS_HEADER)).toBe(count);
    expect((await fetch(origin + page, { headers: BROWSER })).headers.get(TOKENS_HEADER)).toBeNull();
    // the adapter's routes ahead of vercel.json's: the page address carries the count before its rewrite
    const adapter: Route[] = JSON.parse(readFileSync(`${ROOT}/.vercel/output/config.json`, 'utf8')).routes;
    const reversed = [...adapter.slice(0, adapter.findIndex((route) => route.handle === 'filesystem')), ...vercelRoutes()];
    expect(walk(reversed, page, AGENT)).toMatchObject({ path: md, headers: { [TOKENS_HEADER]: count } });
  });

  it('an address with no page answers 404, its Markdown address too', async () => {
    expect((await fetch(`${origin}/nothing-here.md`)).status).toBe(404);
    expect((await fetch(`${origin}/blog/no-such-post`, { headers: AGENT })).status).toBe(404);
  });

  // round 19: asked for as Markdown, an address with no page answers with the 404 page's copy, still with 404
  it.each(['/no-such-page', '/blog/no-such-post'])("%s asked for as Markdown answers 404 with the 404 page's copy", async (path) => {
    const copy = readFileSync(`${STATIC}/404.md`, 'utf8');
    const agent = await fetch(origin + path, { headers: AGENT });
    expect(agent.status).toBe(404);
    expect(agent.headers.get('content-type')).toBe(MARKDOWN);
    expect(varies(agent.headers.get('vary') ?? undefined)).toContain('Accept');
    expect(agent.headers.get(TOKENS_HEADER)).toBe(String(markdownTokens(copy)));
    expect(await agent.text()).toBe(copy);
    const browser = await fetch(origin + path, { headers: BROWSER });
    expect(browser.status).toBe(404);
    expect(browser.headers.get('content-type')).toMatch(/^text\/html/);
    // round 20: the HTML answer varies by Accept too, so a cache keeps the two apart
    expect(varies(browser.headers.get('vary') ?? undefined)).toContain('Accept');
  });
});
