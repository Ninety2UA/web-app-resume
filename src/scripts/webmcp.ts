/**
 * Tools for an AI agent that uses the site in the visitor's browser (WebMCP), ported from three-dots.dev's
 * src/lib/webmcp.ts. Base.astro adds this file, built as one self-contained script, only where the browser offers the
 * API, so a visitor without it fetches none of it; the script registers the tools as soon as it runs. Every tool reads published text (the page copy through src/lib/mcp-tools.ts, a page's
 * Markdown copy, the feed) or opens a page; none sends anything, and none reaches a model or an AI route. The contact
 * form opens with one topic chosen (/contact?topic=<slug>), and the visitor writes and sends the message.
 */
import { contact } from '../content/contact';
import {
  AGENT_LEGAL_PAGES,
  AGENT_PAGES,
  NO_POSTS,
  contactText,
  findProject,
  projectText,
  serviceText,
  services,
  topicFromSlug,
  topicSlug,
} from '../lib/mcp-tools';
import { projects } from '../content/projects';
import { BLOG_FEED } from '../lib/seo';

interface ToolResult {
  content: { type: 'text'; text: string }[];
}

export interface WebMcpTool {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations?: { readOnlyHint?: boolean };
  execute: (input: Record<string, unknown>) => ToolResult | Promise<ToolResult>;
}

export interface ModelContext {
  registerTool: (tool: WebMcpTool, options?: { signal?: AbortSignal }) => unknown;
}

const NO_INPUT = { type: 'object', properties: {}, additionalProperties: false };
/** Every page with a Markdown copy: the six pages, then the legal ones. */
const PAGES = [...AGENT_PAGES, ...AGENT_LEGAL_PAGES];
const PAGE_NAMES = PAGES.map((page) => page.name.toLowerCase());
const TOPIC_SLUGS = contact.form.topics.options.map(topicSlug);

const answer = (value: unknown): ToolResult => ({
  content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }],
});

/** The browser's WebMCP entry point: `document.modelContext`, or `navigator.modelContext` in older builds. */
export function modelContext(): ModelContext | null {
  const holder =
    (document as unknown as { modelContext?: ModelContext }).modelContext ??
    (navigator as unknown as { modelContext?: ModelContext }).modelContext;
  return holder && typeof holder.registerTool === 'function' ? holder : null;
}

/**
 * Whether the visitor has started writing on the Contact page: in the contact form, or the goal of the call agenda,
 * which sits outside the form. The tools open a page by loading it, which would lose what was typed, so they open
 * nothing then.
 */
function hasDraft(): boolean {
  if (window.location.pathname.replace(/\/$/, '') !== '/contact') return false;
  const fields = document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
    'main form input:not([type="hidden"]):not([tabindex="-1"]), main form textarea, main textarea[name="goal"]',
  );
  return [...fields].some((field) => field.value.trim() !== '');
}

const DRAFT_KEPT =
  'The visitor has started writing on the contact page, and opening a page would lose it, so nothing was opened.';

function pageFor(input: Record<string, unknown>) {
  const name = String(input.page ?? '').trim().toLowerCase();
  return PAGES.find((page) => page.name.toLowerCase() === name) ?? null;
}

/** The posts, from the feed the Blog publishes (the collection itself is not in the browser). */
async function feedPosts(): Promise<{ title: string; url: string; summary: string; published: string }[]> {
  const response = await fetch(BLOG_FEED.path);
  if (!response.ok) throw new Error(`The feed could not be read (${response.status}).`);
  const xml = new DOMParser().parseFromString(await response.text(), 'application/xml');
  return [...xml.querySelectorAll('channel > item')].map((item) => {
    const text = (name: string) => item.querySelector(name)?.textContent?.trim() ?? '';
    const date = new Date(text('pubDate'));
    return {
      title: text('title'),
      url: text('link'),
      summary: text('description'),
      published: Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10),
    };
  });
}

const slugOf = (url: string) => new URL(url).pathname.replace(/^\/blog\//, '');

export function buildTools(go: (url: string) => void = (url) => window.location.assign(url)): WebMcpTool[] {
  const pageInput = {
    type: 'object',
    properties: { page: { type: 'string', enum: PAGE_NAMES, description: 'The page, by name.' } },
    required: ['page'],
    additionalProperties: false,
  };
  const serviceIds = services().map((service) => service.id);
  return [
    {
      name: 'read_page',
      title: 'Read a page',
      description: 'Return a page of dbenger.com as Markdown: its words, its links and a text for each figure.',
      inputSchema: pageInput,
      annotations: { readOnlyHint: true },
      execute: async (input) => {
        const page = pageFor(input);
        if (!page) return answer(`No such page. Pages: ${PAGE_NAMES.join(', ')}.`);
        const response = await fetch(page.markdown, { headers: { Accept: 'text/markdown' } });
        return answer(response.ok ? await response.text() : `The page could not be read (${response.status}).`);
      },
    },
    {
      name: 'open_page',
      title: 'Open a page',
      description: 'Open a page of the site in this tab.',
      inputSchema: pageInput,
      execute: (input) => {
        const page = pageFor(input);
        if (!page) return answer(`No such page. Pages: ${PAGE_NAMES.join(', ')}.`);
        if (hasDraft()) return answer(`${DRAFT_KEPT} Ask the visitor to send or clear what they wrote first.`);
        go(page.route);
        return answer(`Opening ${page.route}.`);
      },
    },
    {
      name: 'list_projects',
      title: 'List the projects',
      description: 'List the projects Dominik Benger built and runs: each one\'s slug, name, line, numbers and link. Use a slug with get_project.',
      inputSchema: NO_INPUT,
      annotations: { readOnlyHint: true },
      execute: () =>
        answer(projects.rows.map(({ slug, name, tagline, metric, href }) => ({ slug, name, tagline, metric, link: href }))),
    },
    {
      name: 'get_project',
      title: 'Read one project',
      description: 'Return one project in full: what it is, what it does, what it is built with and its link.',
      inputSchema: {
        type: 'object',
        properties: { slug: { type: 'string', enum: projects.rows.map((row) => row.slug), description: 'The slug from list_projects.' } },
        required: ['slug'],
        additionalProperties: false,
      },
      annotations: { readOnlyHint: true },
      execute: (input) => {
        const row = findProject(String(input.slug ?? '').trim());
        return answer(row ? projectText(row) : 'No project with that slug. Call list_projects for the slugs.');
      },
    },
    {
      name: 'list_services',
      title: 'List the services',
      description:
        'List what Dominik Benger can be hired for: the ways to work and each area of work, with its id, and the contact topics. Use an id with get_service and a topic with open_contact_form.',
      inputSchema: NO_INPUT,
      annotations: { readOnlyHint: true },
      execute: () =>
        answer({
          services: services().map(({ id, title, url }) => ({ id, title, url })),
          contactTopics: contact.form.topics.options.map((label) => ({ topic: topicSlug(label), label })),
        }),
    },
    {
      name: 'get_service',
      title: 'Read one service',
      description: 'Return one area of work in full, as the Collaboration page states it.',
      inputSchema: {
        type: 'object',
        properties: { id: { type: 'string', enum: serviceIds, description: 'The id from list_services.' } },
        required: ['id'],
        additionalProperties: false,
      },
      annotations: { readOnlyHint: true },
      execute: (input) => {
        const found = services().find((service) => service.id === String(input.id ?? '').trim());
        return answer(found ? serviceText(found) : 'No service with that id. Call list_services for the ids.');
      },
    },
    {
      name: 'open_contact_form',
      title: 'Open the contact form',
      description:
        'Open the contact form with one topic chosen. Nothing is sent: the visitor adds their details, writes the message and sends it. To open the form with no topic, use open_page with the page contact.',
      inputSchema: {
        type: 'object',
        properties: { topic: { type: 'string', enum: TOPIC_SLUGS, description: 'A contact topic from list_services.' } },
        required: ['topic'],
        additionalProperties: false,
      },
      execute: (input) => {
        const slug = String(input.topic ?? '').trim();
        const label = topicFromSlug(slug);
        if (!label) return answer(`Name one topic: ${TOPIC_SLUGS.join(', ')}.`);
        if (hasDraft()) return answer(`${DRAFT_KEPT} Ask the visitor to choose "${label}" under "${contact.form.topics.legend}".`);
        const url = `/contact?topic=${slug}#send-a-message`;
        go(url);
        return answer(`Opening the contact form at ${url} with "${label}" chosen. The visitor adds their details, writes the message and sends it.`);
      },
    },
    {
      name: 'get_contact',
      title: 'How to get in touch',
      description: 'Return the ways to reach Dominik Benger, his availability and the contact topics.',
      inputSchema: NO_INPUT,
      annotations: { readOnlyHint: true },
      execute: () => answer(contactText()),
    },
    {
      name: 'list_posts',
      title: 'List the Blog posts',
      description: 'List the posts on the Blog, newest first, each with its slug. Use a slug with read_post.',
      inputSchema: NO_INPUT,
      annotations: { readOnlyHint: true },
      execute: async () => {
        const posts = await feedPosts();
        return answer(posts.length === 0 ? NO_POSTS : posts.map((post) => ({ slug: slugOf(post.url), ...post })));
      },
    },
    {
      name: 'read_post',
      title: 'Read a Blog post',
      description: 'Return one Blog post as Markdown, by the slug list_posts gives.',
      inputSchema: {
        type: 'object',
        properties: { slug: { type: 'string', description: 'The post slug from list_posts.' } },
        required: ['slug'],
        additionalProperties: false,
      },
      annotations: { readOnlyHint: true },
      execute: async (input) => {
        const slug = String(input.slug ?? '').trim();
        const posts = await feedPosts();
        if (!posts.some((post) => slugOf(post.url) === slug)) {
          return answer(posts.length === 0 ? NO_POSTS : `No post with the slug "${slug}". Call list_posts for the slugs.`);
        }
        const response = await fetch(`/blog/${slug}.md`, { headers: { Accept: 'text/markdown' } });
        return answer(response.ok ? await response.text() : `The post could not be read (${response.status}).`);
      },
    },
  ];
}

/** Registers the tools for as long as the page is open. Returns how many were offered to the browser. */
export function registerTools(context: ModelContext | null = modelContext()): number {
  if (!context) return 0;
  const signal = new AbortController().signal;
  let registered = 0;
  for (const tool of buildTools()) {
    try {
      const done = context.registerTool(tool, { signal });
      // the current API returns a promise; a refusal leaves the page working without that tool
      if (done && typeof (done as Promise<unknown>).catch === 'function') {
        (done as Promise<unknown>).catch((error: unknown) => console.warn(`WebMCP refused the tool ${tool.name}; the page works without it.`, error));
      }
      registered += 1;
    } catch (error) {
      console.warn(`WebMCP refused the tool ${tool.name}; the page works without it.`, error);
    }
  }
  return registered;
}

registerTools();
