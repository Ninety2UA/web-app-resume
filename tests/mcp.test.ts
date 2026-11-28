// @vitest-environment node
// The read-only MCP server (/api/mcp): JSON-RPC over POST through the route handler itself, with the Blog's posts
// mocked (the collection is read through src/components/blog/posts.ts). Every tool answers from the content files;
// none reaches a model, an AI route or the network. Also here: the one-topic contact prefill's slugs.
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { APIContext } from 'astro';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const posts: Array<Record<string, unknown>> = [];
vi.mock('../src/components/blog/posts', () => ({
  getPosts: async () => posts,
  topicOf: () => ({ name: 'Agentic engineering' }),
}));

import { ALL } from '../src/pages/api/mcp';
import { resetRateLimit } from '../src/lib/rate-limit';
import { DEFAULT_MAX_REQUEST_BODY_SIZE } from '@modelcontextprotocol/sdk/server/requestBody.js';
import { AGENT_LEGAL_PAGES, AGENT_PAGES, mcpTools, topicFromSlug, topicSlug } from '../src/lib/mcp-tools';
import { BOOKING, EMAIL as AGENT_FILES_EMAIL, LINKEDIN, MARKDOWN_PAGES, MCP_TOOL_NAMES } from '../scripts/agent-files.mjs';
import { collaboration } from '../src/content/collaboration';
import { CHANNELS, contact, EMAIL } from '../src/content/contact';
import { experience } from '../src/content/experience';
import { home } from '../src/content/home';
import { projects } from '../src/content/projects';
import { LINKS } from '../src/content/shell';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const HEADERS = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' };

async function send(init: RequestInit & { ip?: string } = {}) {
  const request = new Request('http://127.0.0.1:4331/api/mcp', init);
  return (await ALL({ request, clientAddress: init.ip ?? '203.0.113.9' } as unknown as APIContext)) as Response;
}

async function rpc(method: string, params: Record<string, unknown> = {}, id = 1) {
  const response = await send({ method: 'POST', headers: HEADERS, body: JSON.stringify({ jsonrpc: '2.0', id, method, params }) });
  return { status: response.status, body: (await response.json()) as Record<string, any>, headers: response.headers }; // eslint-disable-line @typescript-eslint/no-explicit-any
}

async function toolText(name: string, args: Record<string, unknown> = {}) {
  const { body } = await rpc('tools/call', { name, arguments: args });
  expect(body.result.isError, name).toBeUndefined();
  return body.result.content[0].text as string;
}

const FIXTURE_POST = {
  id: 'fixture-post',
  body: '## First section\n\nThe words of the fixture post.',
  data: {
    title: 'A fixture post',
    summary: 'One sentence for the fixture.',
    published: new Date('2026-02-05T00:00:00Z'),
    topic: 'agentic-engineering',
  },
};

beforeEach(() => {
  resetRateLimit();
  posts.length = 0;
});
afterEach(() => vi.unstubAllGlobals());

describe('the MCP server', () => {
  it('answers initialize with its name, the requested protocol version, tools only and the attribution rule', async () => {
    const { status, body } = await rpc('initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'test', version: '0' },
    });
    expect(status).toBe(200);
    expect(body.result.protocolVersion).toBe('2025-06-18');
    expect(body.result.serverInfo).toMatchObject({ name: 'dbenger-site', title: 'Dominik Benger' });
    expect(Object.keys(body.result.capabilities)).toEqual(['tools']);
    expect(body.result.instructions).toContain('are Google work, not results of his own practice or of Three Dots');
  });

  it('lists the seven read-only tools, and get_post takes a slug', async () => {
    const { body } = await rpc('tools/list');
    const names = body.result.tools.map((tool: { name: string }) => tool.name);
    expect(names).toEqual(['get_overview', 'get_experience', 'list_projects', 'list_services', 'get_contact', 'list_posts', 'get_post']);
    for (const tool of body.result.tools) {
      expect(tool.annotations, tool.name).toMatchObject({ readOnlyHint: true, destructiveHint: false, openWorldHint: false });
    }
    const getPost = body.result.tools.find((tool: { name: string }) => tool.name === 'get_post');
    expect(getPost.inputSchema).toMatchObject({ required: ['slug'], properties: { slug: { type: 'string' } } });
  });

  it('is the tool list the discovery files name', () => {
    expect([...MCP_TOOL_NAMES]).toEqual(mcpTools().map((tool) => tool.name));
  });

  it('gives the discovery files the contact addresses the pages give', () => {
    expect(AGENT_FILES_EMAIL).toBe(CHANNELS.email.value);
    expect(BOOKING).toBe(CHANNELS.call.href);
    expect(LINKEDIN).toBe(LINKS.linkedin);
  });

  it('names every page the build writes a Markdown copy of, the legal pages included', () => {
    const agent = [...AGENT_PAGES, ...AGENT_LEGAL_PAGES].map((page) => ({ name: page.name, route: page.route, file: page.markdown.slice(1) }));
    expect(agent).toEqual(MARKDOWN_PAGES.map(({ name, route, file }: { name: string; route: string; file: string }) => ({ name, route, file })));
  });

  it('takes the notification a client sends after initialize', async () => {
    const note = await send({
      method: 'POST',
      headers: { ...HEADERS, 'Mcp-Protocol-Version': '2025-06-18' },
      body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
    });
    expect(note.status).toBe(202);
  });

  it('answers an unknown tool with a readable tool error', async () => {
    const { body } = await rpc('tools/call', { name: 'delete_everything', arguments: {} });
    expect(body.result.isError).toBe(true);
    // the SDK's own wording (McpServer, ruling 131c)
    expect(body.result.content[0].text).toMatch(/Tool delete_everything not found/);
  });

  it('lists each tool with the input the shared definitions give it (src/lib/mcp-tools.ts, which WebMCP reads too)', async () => {
    const { body } = await rpc('tools/list');
    const shape = (schema: { properties?: Record<string, unknown>; required?: string[] }) => ({
      properties: Object.keys(schema.properties ?? {}).sort(),
      required: [...(schema.required ?? [])].sort(),
    });
    const served = body.result.tools.map((tool: { name: string; inputSchema: object }) => [tool.name, shape(tool.inputSchema)]);
    expect(served).toEqual(mcpTools().map((tool) => [tool.name, shape(tool.inputSchema)]));
  });

  it("checks a tool's input before it runs: get_post without a slug is a tool error, not a crash", async () => {
    const { body } = await rpc('tools/call', { name: 'get_post', arguments: {} });
    expect(body.result.isError).toBe(true);
    expect(body.result.content[0].text).toMatch(/slug/);
  });

  it('refuses GET with 405 and lets browser clients call it', async () => {
    const get = await send({ headers: { Accept: 'text/event-stream' } });
    expect(get.status).toBe(405);
    expect(get.headers.get('allow')).toBe('POST, OPTIONS');
    const options = await send({ method: 'OPTIONS' });
    expect(options.status).toBe(204);
    expect(options.headers.get('access-control-allow-origin')).toBe('*');
    expect(options.headers.get('access-control-allow-headers')).toMatch(/Mcp-Protocol-Version/);
    const { headers } = await rpc('tools/list');
    expect(headers.get('access-control-allow-origin')).toBe('*');
  });

  it('refuses a body over the SDK transport\'s bound with 413 before parsing it, declared or not', async () => {
    const over = '{"pad":"' + 'x'.repeat(DEFAULT_MAX_REQUEST_BODY_SIZE) + '"}';
    // no Content-Length: the read stops once it passes the bound
    const read = await send({ method: 'POST', headers: HEADERS, body: over });
    expect(read.status).toBe(413);
    expect(read.headers.get('access-control-allow-origin')).toBe('*');
    expect(((await read.json()) as { error: { code: number } }).error.code).toBe(-32000);
    // a declared Content-Length over the bound is refused without reading the body
    const declared = await send({
      method: 'POST',
      headers: { ...HEADERS, 'Content-Length': String(DEFAULT_MAX_REQUEST_BODY_SIZE + 1) },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
    });
    expect(declared.status).toBe(413);
    expect(declared.headers.get('access-control-allow-origin')).toBe('*');
    // an ordinary body is still read and answered
    const { status } = await rpc('tools/list');
    expect(status).toBe(200);
  });

  it('answers when the host gives no client address (the getter throws), counted as unknown', async () => {
    const request = new Request('http://127.0.0.1:4331/api/mcp', {
      method: 'POST',
      headers: HEADERS,
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
    });
    const context = {
      request,
      get clientAddress(): string {
        throw new Error('clientAddress is not available in this environment');
      },
    };
    const response = (await ALL(context as unknown as APIContext)) as Response;
    expect(response.status).toBe(200);
  });

  it('answers a body that is not JSON with a parse error', async () => {
    const response = await send({ method: 'POST', headers: HEADERS, body: '{not json' });
    expect(response.status).toBe(400);
    expect(((await response.json()) as { error: { code: number } }).error.code).toBe(-32700);
  });

  it('slows a caller down after 60 requests a minute, and only that caller', async () => {
    for (let i = 0; i < 60; i += 1) expect((await rpc('tools/list', {}, i)).status).toBe(200);
    const { status, body, headers } = await rpc('tools/list', {}, 61);
    expect(status).toBe(429);
    expect(body.error.code).toBe(-32000);
    expect(Number(headers.get('retry-after'))).toBeGreaterThan(0);
    const other = await send({
      method: 'POST',
      headers: HEADERS,
      body: JSON.stringify({ jsonrpc: '2.0', id: 62, method: 'tools/list', params: {} }),
      ip: '198.51.100.4',
    });
    expect(other.status).toBe(200);
  });
});

describe('every tool answers from the content files', () => {
  beforeEach(() => {
    // no tool may reach the network: any fetch fails the call
    vi.stubGlobal('fetch', () => {
      throw new Error('a tool tried to fetch');
    });
  });

  it('get_overview: the Home words, the attribution and every page with its Markdown copy', async () => {
    const text = await toolText('get_overview');
    expect(text).toContain(home.hero.sentence);
    expect(text).toContain(home.now.paragraph);
    for (const md of ['index.md', 'experience.md', 'projects.md', 'collaboration.md', 'blog.md', 'contact.md'])
      expect(text).toContain(`https://dbenger.com/${md}`);
    expect(text).toContain(
      '## Legal\n\n- Legal notice: https://dbenger.com/legal (Markdown: https://dbenger.com/legal.md)\n' +
        '- Privacy policy: https://dbenger.com/privacy (Markdown: https://dbenger.com/privacy.md)\n' +
        '- Cookie policy: https://dbenger.com/cookies (Markdown: https://dbenger.com/cookies.md)',
    );
    expect(text).toContain('https://dbenger.com/llms-full.txt');
    expect(text).toContain('Studios he supported at Google are not his clients.');
  });

  it('get_experience: every role with its title, dates, place and the text of its blocks', async () => {
    const text = await toolText('get_experience');
    for (const role of experience.groups.flatMap((group) => group.roles)) {
      expect(text).toContain(`### ${role.title}`);
      expect(text).toContain(`${role.dates} · ${role.location}`);
      for (const block of role.blocks) {
        if (block.type === 'section' || block.type === 'list')
          for (const item of block.items) for (const segment of item) expect(text, role.slug).toContain(segment.text);
        if (block.type === 'key-projects') for (const project of block.projects) expect(text, role.slug).toContain(project.body);
      }
    }
    expect(text).toContain(experience.education.entries[0].detail);
    // the page's own link to /projects reaches an agent as an address it can follow
    expect(text).toContain('](https://dbenger.com/projects)');
    expect(text).not.toMatch(/Berlin/);
  });

  it('list_projects: every project with its line, its link and its open panel', async () => {
    const text = await toolText('list_projects');
    for (const row of projects.rows) {
      expect(text).toContain(`## ${row.name}`);
      expect(text).toContain(row.tagline);
      expect(text).toContain(row.href);
      if (row.panel) for (const bullet of row.panel.bullets) expect(text, row.slug).toContain(bullet);
    }
  });

  it('list_services: every Collaboration area and the ten contact topics with their prefill addresses', async () => {
    const text = await toolText('list_services');
    for (const heading of [collaboration.waysToWork.heading, collaboration.ai.heading, collaboration.agentic.heading,
      collaboration.data.heading, collaboration.growth.heading, collaboration.strategy.heading,
      collaboration.workshops.heading, collaboration.tools.heading])
      expect(text).toContain(`## ${heading}`);
    for (const item of collaboration.ai.items) expect(text).toContain(item.text);
    for (const label of contact.form.topics.options) expect(text).toContain(`${label} (https://dbenger.com/contact?topic=${topicSlug(label)}#send-a-message)`);
  });

  it('get_contact: the email, the call, LinkedIn, the availability and the prefill address', async () => {
    const text = await toolText('get_contact');
    expect(text).toContain(`Email: ${EMAIL}`);
    expect(text).toContain(CHANNELS.call.href);
    expect(text).toContain(CHANNELS.linkedin.href);
    for (const item of contact.ledger.availability.items) expect(text).toContain(item.text);
    expect(text).toContain('https://dbenger.com/contact?topic=<topic>#send-a-message');
    expect(text).toContain('a-role-on-your-team: A role on your team');
  });

  it('list_posts and get_post answer the empty Blog with a plain note, never an error', async () => {
    expect(await toolText('list_posts')).toBe(
      'No posts are published yet. New posts appear at https://dbenger.com/blog and in the feed https://dbenger.com/feed.xml.',
    );
    expect(await toolText('get_post', { slug: 'anything' })).toContain('No posts are published yet.');
  });

  it('list_posts and get_post read a post from the collection', async () => {
    posts.push(FIXTURE_POST);
    const list = await toolText('list_posts');
    expect(list).toContain('1 post, newest first.');
    expect(list).toContain('- A fixture post (2026-02-05, Agentic engineering): One sentence for the fixture. https://dbenger.com/blog/fixture-post');
    expect(list).toContain('https://dbenger.com/blog/fixture-post.md');
    const post = await toolText('get_post', { slug: 'fixture-post' });
    expect(post).toContain('# A fixture post');
    expect(post).toContain('The words of the fixture post.');
    expect(await toolText('get_post', { slug: 'other' })).toBe('No post with the slug "other". The posts: fixture-post.');
  });
});

describe('no agent path reaches a model', () => {
  /** A module's own source and the local modules it imports, followed through the whole tree. */
  function localTree(entry: string, seen = new Set<string>()): Set<string> {
    if (seen.has(entry)) return seen;
    seen.add(entry);
    const source = readFileSync(entry, 'utf8');
    for (const [, spec] of source.matchAll(/(?:import|export)\s[^'"]*?from\s+'(\.[^']+)'/g)) {
      const base = resolve(dirname(entry), spec);
      const file = [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`].find((candidate) => {
        try {
          return readFileSync(candidate) && true;
        } catch {
          return false;
        }
      });
      if (file) localTree(file, seen);
    }
    return seen;
  }

  it.each(['src/pages/api/mcp.ts', 'src/lib/mcp-tools.ts', 'src/scripts/webmcp.ts'])(
    '%s imports nothing from the AI routes or their library, and fetches no AI route',
    (entry) => {
      const tree = [...localTree(resolve(ROOT, entry))];
      expect(tree.length).toBeGreaterThan(1);
      for (const file of tree) {
        const rel = file.slice(ROOT.length + 1);
        expect(rel, `${entry} reaches ${rel}`).not.toMatch(/^src\/(lib\/ai|pages\/api\/ai)\//);
        expect(readFileSync(file, 'utf8'), rel).not.toMatch(/\/api\/ai\//);
      }
    },
  );
});

describe('the one-topic contact prefill', () => {
  it('gives each of the ten chips its own slug, and reads each slug back as its chip', () => {
    const labels = contact.form.topics.options;
    expect(labels).toHaveLength(10);
    const slugs = labels.map(topicSlug);
    expect(new Set(slugs).size).toBe(10);
    for (const slug of slugs) expect(slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    for (const label of labels) expect(topicFromSlug(topicSlug(label))).toBe(label);
    expect(topicSlug('A role on your team')).toBe('a-role-on-your-team');
    expect(topicSlug('AI agents and automation')).toBe('ai-agents-and-automation');
  });

  it('names no chip for a missing or unknown slug', () => {
    expect(topicFromSlug(null)).toBeNull();
    expect(topicFromSlug('')).toBeNull();
    expect(topicFromSlug('nonsense')).toBeNull();
    expect(topicFromSlug('A role on your team')).toBeNull();
  });
});
