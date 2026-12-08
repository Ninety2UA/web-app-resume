// Writes the files an AI agent reads in place of the HTML, from the built pages themselves, so they say what the
// pages say. Ported from three-dots.dev's scripts/agent-files.mjs and sitemap-dates.mjs. `npm run build` runs it right
// after `astro build`, into the Vercel adapter's static output (.vercel/output/static):
//
//   index.md, experience.md, projects.md,   one Markdown copy of each page and of each Blog post (blog/<slug>.md):
//   collaboration.md, contact.md, blog.md   its words, its links and a text for each figure. Closed panels
//                                           (hidden="until-found") are content; a plain `hidden` element and
//                                           anything marked data-agent-skip (the "Ask your AI" toolbars) are not.
//   llms.txt                                public/llms.txt with its Blog section filled from the posts
//   llms-full.txt                           llms.txt, then every page and post in full
//   .well-known/agent-skills/               the skill about-dominik-benger and the skills index with its digest
//   .well-known/mcp/server-card.json        the card of the read-only MCP server at /api/mcp
//   .well-known/ai-catalog.json, ard.json   the catalogue of these resources
//   .well-known/api-catalog                 the API catalogue: the MCP server only
//   .well-known/poppy.json                  the Personal Agent Protocol file
//
// vercel.json answers a page address with its Markdown copy when the request asks for `text/markdown` (any casing)
// and does not refuse it with q=0. Each Markdown answer carries `x-markdown-tokens`, an estimate of its tokens: the
// count changes with the copy, so this script writes those header routes into .vercel/output/config.json.
//
// It also keeps src/lib/sitemap-dates.json: for each page, the day it last changed and a fingerprint of what it said
// then. The sitemap's <lastmod>, the JSON-LD's dateModified and the copies' `updated` read that file at build, so a
// date moves only when a page's words do. tests/agent-files.built.test.ts fails when a built page's fingerprint
// differs from its record, so a change to a page's words cannot ship with an old date:
//
//   npm run build
//   node scripts/agent-files.mjs --date-pages   dates every page whose fingerprint changed with today (UTC)
//   npm run build                               so the sitemap, the JSON-LD and the copies carry the new date
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const STATIC_DIR = resolve(root, '.vercel', 'output', 'static');
export const DATES_PATH = resolve(root, 'src', 'lib', 'sitemap-dates.json');

export const ORIGIN = 'https://dbenger.com';
const NAME = 'Dominik Benger';
// the contact addresses as src/content/contact.ts and src/content/shell.ts give them; tests/mcp.test.ts holds them equal
export const EMAIL = 'domi@dbenger.com';
export const BOOKING = 'https://calendar.app.google/NFqGMfy3RVgLcJHPA';
export const LINKEDIN = 'https://www.linkedin.com/in/dombenger';

/** The Markdown copy of each page: its address, its file in the static output and its name in the navigation. */
export const MARKDOWN_PAGES = [
  { route: '/', file: 'index.md', name: 'Home' },
  { route: '/experience', file: 'experience.md', name: 'Experience' },
  { route: '/projects', file: 'projects.md', name: 'Projects' },
  { route: '/collaboration', file: 'collaboration.md', name: 'Collaboration' },
  { route: '/blog', file: 'blog.md', name: 'Blog' },
  { route: '/contact', file: 'contact.md', name: 'Contact' },
  { route: '/legal', file: 'legal.md', name: 'Legal notice' },
  { route: '/privacy', file: 'privacy.md', name: 'Privacy policy' },
  { route: '/cookies', file: 'cookies.md', name: 'Cookie policy' },
];

/**
 * The 404 page's Markdown copy (round 19). It is not one of the pages: no sitemap, llms or dates entry. An address
 * with no page, asked for as Markdown, answers with it and status 404 (notFoundRoute).
 */
export const NOT_FOUND_FILE = '404.md';

/** The tools of the MCP server (src/lib/mcp-tools.ts), as the discovery files name them; tests hold the two equal. */
export const MCP_TOOL_NAMES = ['get_overview', 'get_experience', 'list_projects', 'list_services', 'get_contact', 'list_posts', 'get_post'];
const MCP_URL = `${ORIGIN}/api/mcp`;
const PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26'];

export const SKILLS_DIR = '.well-known/agent-skills';
const SKILL_NAME = 'about-dominik-benger';
/** The one SKILL.md the build ships; the build's site check allows this path and fails on any other SKILL.md. */
export const SKILL_FILE = `${SKILLS_DIR}/${SKILL_NAME}/SKILL.md`;
const SKILLS_SCHEMA = 'https://schemas.agentskills.io/discovery/0.2.0/schema.json';

// ---- the HTML to Markdown converter ----

const SKIPPED = new Set(['script', 'style', 'noscript', 'template', 'canvas', 'input', 'textarea', 'select', 'option', 'iframe']);
const HEADINGS = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6']);
// Elements that start a block of their own in the Markdown. Anything else is read as running text.
const BLOCKS = new Set([
  ...HEADINGS,
  'p', 'ul', 'ol', 'li', 'dl', 'dt', 'dd', 'blockquote', 'figure', 'figcaption', 'section', 'article', 'div',
  'header', 'footer', 'aside', 'nav', 'main', 'form', 'table', 'pre', 'hr', 'button',
]);

/** A figure that describes itself to a screen reader: its description stands in for the drawing. */
function figureLabel(el) {
  const label = el.getAttribute('role') === 'img' ? el.getAttribute('aria-label') : null;
  return label && label.trim() ? label.replace(/\s+/g, ' ').trim() : null;
}

/**
 * What a visitor neither sees nor hears: decoration, drawings without a description, form controls, live status, an
 * element hidden for good. A panel closed with hidden="until-found" is content: the browser's find opens it, and
 * the page shows it on a click. And what is there for the visitor only: a part marked data-agent-skip (the
 * "Ask your AI" toolbars would point an assistant reading the copy at itself). A privacy notice (data-privacy-notice)
 * is never for the visitor only: it says where a visitor's words go, so the copy keeps it even when it is so marked.
 */
function isSkipped(el) {
  if (figureLabel(el)) return false;
  const hidden = el.getAttribute('hidden');
  return (
    (el.hasAttribute('data-agent-skip') && !el.hasAttribute('data-privacy-notice')) ||
    SKIPPED.has(el.localName) ||
    el.localName === 'svg' ||
    el.getAttribute('aria-hidden') === 'true' ||
    (hidden !== null && hidden !== 'until-found') ||
    el.hasAttribute('aria-live') ||
    el.getAttribute('role') === 'status'
  );
}

/** Text that would read as Markdown syntax is escaped. */
const escape = (text) => text.replace(/([\\`*_[\]])/g, '\\$1');
const squash = (text) => text.replace(/\s+/g, ' ');
const line = (text) => squash(text).trim();

/** Markers go round the words, not round the spaces beside them: `**word** ` and never `**word **`. */
function wrap(marker, text) {
  const inner = text.trim();
  if (!inner) return text;
  const lead = /^\s/.test(text) ? ' ' : '';
  const trail = /\s$/.test(text) ? ' ' : '';
  return `${lead}${marker}${inner}${marker}${trail}`;
}

// The address of the page being converted: a link to a part of the page (`#tools`) stays on that page.
let pageUrl = `${ORIGIN}/`;

function absolute(href, base = pageUrl) {
  if (/^(mailto|tel):/.test(href)) return href;
  return new URL(href, base).href;
}

/**
 * The running text of a list of nodes. Two elements set side by side with nothing between them (a label and its
 * value, a title and its line) are separate items on the screen, so they are read with a space between them, as a
 * screen reader does. Text that runs into an element keeps its spacing as written.
 */
function joinParts(nodes) {
  let out = '';
  let lastWasElement = false;
  for (const node of nodes) {
    const part = inline(node);
    if (!part) continue;
    const isElement = node.nodeType === 1;
    if (isElement && lastWasElement && /\S$/.test(out) && /^\S/.test(part)) out += ' ';
    out += part;
    lastWasElement = isElement;
  }
  return out;
}

/** A piece of running text, with its links and emphasis. */
function inline(node) {
  if (node.nodeType === 3) return escape(node.data);
  if (node.nodeType !== 1 || isSkipped(node)) return '';
  const label = figureLabel(node);
  if (label) return ` (Figure: ${escape(label)}) `;
  const name = node.localName;
  if (name === 'br') return ' ';
  // a link that names itself (the Home workstation, a drawing that links to Ask) reads as its name, as a screen
  // reader says it
  const named = name === 'a' && node.getAttribute('href') ? line(node.getAttribute('aria-label') ?? '') : '';
  if (named) return `[${escape(named)}](${absolute(node.getAttribute('href'))})`;
  // a field's label and its note ("Phone", "Optional") are two words even when the markup joins them
  const inner =
    name === 'label'
      ? [...node.childNodes].map(inline).filter((part) => part.trim()).join(' ')
      : joinParts(node.childNodes);
  if (name === 'a' && node.getAttribute('href')) {
    const text = line(inner);
    return text ? `[${text}](${absolute(node.getAttribute('href'))})` : '';
  }
  if (name === 'strong' || name === 'b') return wrap('**', inner);
  if (name === 'em' || name === 'i') return wrap('*', inner);
  if (name === 'code') return inner.trim() ? `\`${inner.trim()}\`` : '';
  return inner;
}

/** The blocks of an element, in order, each one a piece of Markdown. */
function blocks(el) {
  const out = [];
  let run = '';
  let lastWasElement = false;
  const flush = () => {
    const text = line(run);
    if (text) out.push(text);
    run = '';
    lastWasElement = false;
  };
  for (const child of el.childNodes) {
    if (child.nodeType === 3) {
      run += escape(child.data);
      lastWasElement = false;
      continue;
    }
    if (child.nodeType !== 1 || isSkipped(child)) continue;
    const label = figureLabel(child);
    if (label) {
      flush();
      out.push(`*Figure: ${escape(label)}*`);
    } else if (BLOCKS.has(child.localName)) {
      flush();
      out.push(...block(child));
    } else if (child.localName.includes('-')) {
      // a custom element (an island's <astro-island>) only wraps its content, which keeps its own blocks
      flush();
      out.push(...blocks(child));
    } else {
      // two items set side by side in a box (a label and its value) are read apart; text that runs into an element
      // ("(" before a link) keeps its spacing as written
      const text = inline(child);
      if (!text) continue;
      if (lastWasElement && /\S$/.test(run) && /^\S/.test(text)) run += ' ';
      run += text;
      lastWasElement = true;
    }
  }
  flush();
  return out;
}

function listItem(li, marker) {
  const parts = blocks(li);
  if (parts.length === 0) return null;
  const pad = ' '.repeat(marker.length);
  return parts.map((part, i) => (i === 0 ? marker : pad) + part.replace(/\n/g, `\n${pad}`)).join('\n');
}

const outside = (el) => el.closest('[aria-hidden="true"]') || el.closest('[hidden]:not([hidden="until-found"])');

/**
 * A form is described by what it asks for: each field's label, "(required)" after a field the form cannot send
 * without (required or aria-required, ruling 235), and each set of choices (a fieldset of chips) by its legend and the
 * choices. Its controls, hints and live messages are left out; its privacy notices (where the
 * drafter sends the notes, how a message reaches him) follow, in the order the page shows them, and its example
 * lists stay.
 */
function form(el) {
  const fields = [];
  for (const part of el.querySelectorAll('label, fieldset')) {
    if (outside(part)) continue;
    if (part.localName === 'label') {
      if (part.closest('fieldset')) continue;
      const text = line(inline(part));
      const id = part.getAttribute('for');
      const control = id ? part.ownerDocument.getElementById(id) : part.querySelector('input, textarea, select');
      const needed = control && (control.hasAttribute('required') || control.getAttribute('aria-required') === 'true');
      if (text) fields.push(needed ? `${text} (required)` : text);
    } else {
      const legend = line(inline(part.querySelector('legend') ?? part.ownerDocument.createElement('legend')));
      const choices = [...part.querySelectorAll('button, label')].map((choice) => line(inline(choice))).filter(Boolean);
      if (legend) fields.push(choices.length ? `${legend} (one of: ${choices.join(', ')})` : legend);
    }
  }
  const out = fields.length ? [`*Form on the page, asking for: ${fields.join(', ')}.*`] : [];
  for (const notice of el.querySelectorAll('[data-privacy-notice]')) {
    if (outside(notice) || isSkipped(notice)) continue;
    const text = line(joinParts(notice.childNodes));
    if (text) out.push(text);
  }
  for (const list of el.querySelectorAll('ul, ol')) if (!outside(list)) out.push(...block(list));
  return out;
}

function block(el) {
  const name = el.localName;
  if (HEADINGS.has(name)) {
    const text = line(inline(el));
    return text ? [`${'#'.repeat(Number(name[1]))} ${text}`] : [];
  }
  if (name === 'p' || name === 'figcaption' || name === 'dt' || name === 'dd' || name === 'button') {
    const text = line(inline(el));
    return text ? [text] : [];
  }
  if (name === 'ul' || name === 'ol') {
    const items = [...el.children]
      .filter((child) => child.localName === 'li' && !isSkipped(child))
      .map((li, i) => listItem(li, name === 'ol' ? `${i + 1}. ` : '- '))
      .filter(Boolean);
    if (!items.length) return [];
    // a list named for screen readers keeps its name, which is often the only thing that says what it lists
    const label = line(el.getAttribute('aria-label') ?? '');
    return [`${label ? `${escape(label)}:\n\n` : ''}${items.join('\n')}`];
  }
  if (name === 'dl') {
    const rows = [];
    for (const child of el.querySelectorAll('dt, dd')) {
      if (outside(child)) continue;
      const text = line(inline(child));
      if (!text) continue;
      if (child.localName === 'dt') rows.push(`- **${text}**`);
      else if (rows.length) rows[rows.length - 1] += `: ${text}`;
      else rows.push(`- ${text}`);
    }
    return rows.length ? [rows.join('\n')] : [];
  }
  if (name === 'table') {
    // a table stays a table: its first row is the head
    const rows = [...el.querySelectorAll('tr')]
      .filter((tr) => !outside(tr))
      .map((tr) => [...tr.children].filter((cell) => cell.localName === 'th' || cell.localName === 'td').map((cell) => line(inline(cell)).replace(/\|/g, '\\|')))
      .filter((row) => row.length);
    if (!rows.length) return [];
    const width = Math.max(...rows.map((row) => row.length));
    const cells = (row) => `| ${[...row, ...Array(width - row.length).fill('')].join(' | ')} |`;
    const [head, ...body] = rows;
    return [[cells(head), cells(Array(width).fill('---')), ...body.map(cells)].join('\n')];
  }
  if (name === 'pre') {
    const text = el.textContent.replace(/\n+$/, '');
    return text.trim() ? [`\`\`\`\n${text}\n\`\`\``] : [];
  }
  if (name === 'blockquote') return blocks(el).map((part) => part.replace(/^/gm, '> '));
  if (name === 'form') return form(el);
  if (name === 'hr') return [];
  return blocks(el);
}

const LIST = /^(?:- |\d+\. )/;

function mainOf(document, url) {
  const main = document.querySelector('main');
  if (!main) throw new Error('agent-files: a built page has no <main>');
  pageUrl = url;
  try {
    // a list straight after another list stays a list of its own: Markdown reads two lists of the same kind with only a
    // blank line between as one (Contact's ten topics and its four channels as one list of fourteen; Fable, Contact's
    // round 43), and an empty comment is CommonMark's way to end the first
    const parts = blocks(main);
    return parts.map((part, i) => (i && LIST.test(part) && LIST.test(parts[i - 1]) ? `<!-- -->\n\n${part}` : part)).join('\n\n');
  } finally {
    pageUrl = `${ORIGIN}/`;
  }
}

/** The main content of a built page as Markdown, without the header and footer every page shares. */
export function mainMarkdown(html, route = '/') {
  return mainOf(new JSDOM(html).window.document, absolute(route, `${ORIGIN}/`));
}

const meta = (document, selector, attribute = 'content') =>
  document.querySelector(selector)?.getAttribute(attribute)?.trim() ?? '';

/** Where a page lives in the static output. */
export function pageFile(route) {
  return route === '/' ? 'index.html' : `${route.replace(/^\/+|\/+$/g, '')}/index.html`;
}

const siteList = () =>
  MARKDOWN_PAGES.map((page) => `- [${page.name}](${absolute(page.route, `${ORIGIN}/`)}), as Markdown: ${ORIGIN}/${page.file}`).join('\n');

const contactList = () =>
  [
    `- [Contact page](${ORIGIN}/contact)`,
    `- Email: ${EMAIL}`,
    `- Book a call: ${BOOKING}`,
    `- Every page in one file: ${ORIGIN}/llms-full.txt`,
  ].join('\n');

/**
 * One page as a Markdown file: what the page is, its content, then the other pages and how to reach him. A Blog
 * post's front matter also carries its dates and its author, read from the post's own head.
 */
export function pageMarkdown(html, { route, updated }) {
  const { document } = new JSDOM(html).window;
  const title = document.querySelector('title')?.textContent?.trim() ?? '';
  const url = meta(document, 'link[rel="canonical"]', 'href') || absolute(route, `${ORIGIN}/`);
  const published = meta(document, 'meta[property="article:published_time"]').slice(0, 10);
  const modified = meta(document, 'meta[property="article:modified_time"]').slice(0, 10);
  const front = [
    '---',
    `title: ${JSON.stringify(title)}`,
    `description: ${JSON.stringify(meta(document, 'meta[name="description"]'))}`,
    `url: ${url}`,
    ...(published ? [`published: ${published}`] : []),
    ...(published ? [`updated: ${modified || published}`] : updated ? [`updated: ${updated}`] : []),
    ...(published ? [`author: ${JSON.stringify(NAME)}`] : []),
    '---',
  ].join('\n');
  return `${front}\n\n${mainOf(document, url)}\n\n## The site\n\n${siteList()}\n\n## Contact\n\n${contactList()}\n`;
}

// ---- the Blog's posts, as the build wrote them ----

/** Each post page in the build (blog/<slug>/index.html), with its address, title, summary and Markdown file. */
export function builtPosts(staticDir = STATIC_DIR) {
  const dir = resolve(staticDir, 'blog');
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(resolve(dir, entry.name, 'index.html')))
    .map((entry) => {
      const html = readFileSync(resolve(dir, entry.name, 'index.html'), 'utf8');
      const { document } = new JSDOM(html).window;
      return {
        slug: entry.name,
        route: `/blog/${entry.name}`,
        file: `blog/${entry.name}.md`,
        html,
        title: document.querySelector('main h1')?.textContent?.trim() ?? entry.name,
        summary: meta(document, 'meta[name="description"]'),
        published: meta(document, 'meta[property="article:published_time"]').slice(0, 10),
      };
    })
    .sort((a, b) => b.published.localeCompare(a.published) || a.slug.localeCompare(b.slug));
}

const NO_POSTS = `No posts are published yet. New posts appear at ${ORIGIN}/blog and in the feed ${ORIGIN}/feed.xml.`;

/** llms.txt's Blog section: the launch line with no posts, one line per post after that. */
function blogSection(posts) {
  if (posts.length === 0) return NO_POSTS;
  return [
    `New posts appear in the feed ${ORIGIN}/feed.xml.`,
    '',
    ...posts.map((post) => `- [${post.title}](${ORIGIN}${post.route}): ${post.summary} Markdown: ${ORIGIN}/${post.file}`),
  ].join('\n');
}

/** public/llms.txt with its "## Blog" section filled from the posts. */
export function llmsText(source, posts) {
  const at = source.indexOf('\n## Blog\n');
  if (at === -1) throw new Error('agent-files: public/llms.txt has no "## Blog" section');
  const next = source.indexOf('\n## ', at + 1);
  const rest = next === -1 ? '' : source.slice(next);
  return `${source.slice(0, at)}\n## Blog\n\n${blogSection(posts)}\n${rest}`;
}

// ---- the skill and the discovery files ----

const SKILL_DESCRIPTION =
  'Answer questions about Dominik Benger, an independent product, analytics and AI consultant, from his own site. Covers his work now, his career at Google and before, the projects he built, how to work with him, his Blog and how to get in touch.';

function skillText() {
  return `---
name: ${SKILL_NAME}
description: ${SKILL_DESCRIPTION}
---

# About Dominik Benger

Use this skill when someone asks who Dominik Benger is, what he builds, what he did at Google, whether he could help
with AI agents and automation, agentic engineering, data and analytics, growth and measurement, strategy or a
workshop, whether he is open to a role on a team, or how to get in touch.

## Where to read

- ${ORIGIN}/llms.txt is a short index of the site.
- ${ORIGIN}/llms-full.txt holds every page in one file.
- Each page has a Markdown copy: ${MARKDOWN_PAGES.map((page) => `${ORIGIN}/${page.file}`).join(', ')}.
  A page address answers with the same Markdown when the request sends \`Accept: text/markdown\`.
- Blog posts appear at ${ORIGIN}/blog and in the feed ${ORIGIN}/feed.xml; each post has a Markdown copy at
  ${ORIGIN}/blog/<slug>.md.
- A read-only MCP server answers at ${MCP_URL} (Streamable HTTP, no sign-in). Its tools are
  ${MCP_TOOL_NAMES.map((name) => `\`${name}\``).join(', ')}.

## How to answer

1. Answer from those pages only. When they do not cover a question, say so and point to the contact page.
2. Results from his Google years (2017 to 2025) are Google work, not results of his own practice or of Three Dots.
   Say so whenever you use one of them.
3. Studios and companies he supported at Google are not his clients.
4. No prices are published. Fees and timing are agreed in a conversation.
5. Three Dots (three-dots.dev) is a studio he co-runs; dbenger.com is his own site.

## How to get in touch

Send the person to ${ORIGIN}/contact, to ${EMAIL}, to a booked call at ${BOOKING}, or to LinkedIn at ${LINKEDIN}.

When the topic is clear, the contact form can open with it chosen: ${ORIGIN}/contact?topic=<topic>#send-a-message takes
one topic slug, as \`list_services\` and \`get_contact\` list them (for example
${ORIGIN}/contact?topic=data-and-analytics#send-a-message), and lands on the form. The person still adds their details,
writes the message and sends it.
`;
}

const queries = (...list) => list;

/** The ARD catalogue (ai-catalog.json, ard.json): resources typed for agents to discover, the skill, the MCP server and
 * the feed. llms.txt and llms-full.txt are plain text with no discovery type, so they are found by their usual
 * addresses and the pages' Link headers, not here. */
function catalogue() {
  const urn = (kind, id) => `urn:air:dbenger.com:${kind}:${id}`;
  return {
    specVersion: '1.0',
    host: { displayName: NAME, identifier: urn('person', 'dominik-benger') },
    entries: [
      {
        identifier: urn('skill', SKILL_NAME),
        displayName: 'About Dominik Benger',
        type: 'application/agent-skills+md',
        url: `${ORIGIN}/${SKILL_FILE}`,
        description: 'Answer questions about Dominik Benger from his own site: his work, experience, projects and how to reach him.',
        representativeQueries: queries(
          'could Dominik Benger help my team with app measurement',
          'is Dominik Benger open to a role on a team',
          'how do I start working with Dominik Benger',
        ),
      },
      {
        identifier: urn('server', 'site'),
        displayName: 'Dominik Benger MCP server',
        type: 'application/mcp-server-card+json',
        url: `${ORIGIN}/.well-known/mcp/server-card.json`,
        description: 'Read-only MCP server with tools for his overview, experience, projects, services, contact routes and Blog posts.',
        representativeQueries: queries(
          'list the projects of Dominik Benger',
          'what can I hire Dominik Benger for',
          'how quickly does Dominik Benger reply',
        ),
      },
      {
        identifier: urn('feed', 'blog'),
        displayName: 'Dominik Benger, Blog feed',
        type: 'application/rss+xml',
        url: `${ORIGIN}/feed.xml`,
        description: 'The RSS feed of his Blog on product, analytics and AI.',
        representativeQueries: queries('what has Dominik Benger written', 'latest posts by Dominik Benger'),
      },
    ],
  };
}

function serverCard() {
  return {
    $schema: 'https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json',
    name: 'com.dbenger/site',
    version: '1.0.0',
    title: NAME,
    description: 'Read-only facts about Dominik Benger: work, experience, projects, services, contact, Blog.',
    websiteUrl: `${ORIGIN}/`,
    remotes: [{ type: 'streamable-http', url: MCP_URL, supportedProtocolVersions: PROTOCOL_VERSIONS }],
    serverInfo: { name: 'dbenger-site', title: NAME, version: '1.0.0' },
    transport: { type: 'streamable-http', endpoint: MCP_URL },
    capabilities: { tools: { listChanged: false } },
    tools: MCP_TOOL_NAMES.map((name) => ({ name })),
  };
}

function apiCatalogue() {
  return {
    linkset: [
      {
        anchor: MCP_URL,
        'service-desc': [{ href: `${ORIGIN}/.well-known/mcp/server-card.json`, type: 'application/mcp-server-card+json' }],
        'service-doc': [{ href: `${ORIGIN}/${SKILL_FILE}`, type: 'text/markdown' }],
      },
    ],
  };
}

const POPPY = { protocol_version: '0.1', organization: { name: NAME, domain: 'dbenger.com' }, web: {} };

const json = (value) => `${JSON.stringify(value, null, 2)}\n`;

// ---- the sitemap dates ----

/**
 * What a page says, reduced to a short hash: the title, the description, the structured data and the text of its
 * main content. Markup, the build's file names and hashes, scripts, styles and the JSON-LD's own dateModified (which
 * this record feeds) are left out, so two builds of the same words give the same fingerprint. The header and the
 * footer every page shares are left out too: a new menu is not a change to any page's words.
 */
export function pageFingerprint(html) {
  const title = (html.match(/<title>([\s\S]*?)<\/title>/) ?? ['', ''])[1];
  const description = (html.match(/<meta[^>]+name="description"[^>]*>/) ?? [''])[0];
  const data = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
    .map((found) => found[1].replace(/,?"dateModified":"[^"]*"/g, ''))
    .join('\n');
  const body = (html.match(/<main[\s>][\s\S]*<\/main>/) ?? [''])[0]
    .replace(/<script[\s\S]*?<\/script>/g, ' ')
    .replace(/<style[\s\S]*?<\/style>/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return createHash('sha256').update([title, description, data, body].join('\n')).digest('hex').slice(0, 16);
}

export function readDates() {
  return JSON.parse(readFileSync(DATES_PATH, 'utf8'));
}

/** The pages whose built words differ from their record. */
export function staleRoutes(staticDir = STATIC_DIR, dates = readDates()) {
  return MARKDOWN_PAGES.map((page) => page.route).filter(
    (route) => dates[route]?.fingerprint !== pageFingerprint(readFileSync(resolve(staticDir, pageFile(route)), 'utf8')),
  );
}

// ---- the token count of each Markdown answer ----

export const TOKENS_HEADER = 'x-markdown-tokens';
const VERCEL_JSON = resolve(root, 'vercel.json');

/**
 * The tokens an agent spends on a Markdown file. An estimate, not a tokenizer's count: one token for every four
 * characters of the file's text (characters as code points, rounded up), the rule of thumb for English prose.
 */
export function markdownTokens(text) {
  return Math.ceil([...text].length / 4);
}

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The routes that put the token count on each Markdown answer: one for the file's own address and, for a page or a
 * post, one for the page address asked for as Markdown, under the same `has` and `missing` Accept conditions as the
 * vercel.json route that answers it with this file. Whichever comes first on Vercel, these or vercel.json's, the
 * count is there: before the rewrite the page address matches, after it the file's address does.
 */
export function tokenRoutes(files, negotiation = JSON.parse(readFileSync(VERCEL_JSON, 'utf8')).routes ?? []) {
  const routes = [];
  for (const { file, text } of files) {
    const headers = { [TOKENS_HEADER]: String(markdownTokens(text)) };
    routes.push({ src: `^/${escapeRegExp(file)}$`, headers, continue: true });
    const page = file === 'index.md' ? '/' : `/${file.replace(/\.md$/, '')}`;
    const rewrite = negotiation.find((route) => {
      const found = route.has && route.dest && route.src ? new RegExp(route.src).exec(page) : null;
      return found && route.dest.replace(/\$(\d)/g, (_, n) => found[Number(n)] ?? '') === `/${file}`;
    });
    if (rewrite) {
      routes.push({
        src: `^${escapeRegExp(page)}$`,
        has: rewrite.has,
        ...(rewrite.missing ? { missing: rewrite.missing } : {}),
        headers,
        continue: true,
      });
    }
  }
  return routes;
}

/**
 * The adapter answers an address with no page with the 404 page and status 404, after its file lookup. Asked for as
 * Markdown, under the same Accept conditions as vercel.json's page routes, it answers with the 404 page's copy instead,
 * with the same status, type, Vary and token count as any Markdown answer.
 */
export function notFoundRoute(text, negotiation = JSON.parse(readFileSync(VERCEL_JSON, 'utf8')).routes ?? []) {
  const page = negotiation.find((route) => route.has && route.dest === '/$1.md');
  if (!page) throw new Error('agent-files: vercel.json has no Markdown route for the pages');
  return {
    src: '^/.*$',
    has: page.has,
    ...(page.missing ? { missing: page.missing } : {}),
    dest: `/${NOT_FOUND_FILE}`,
    headers: { ...page.headers, [TOKENS_HEADER]: String(markdownTokens(text)) },
    status: 404,
  };
}

/**
 * Writes the token routes into the adapter's routing (.vercel/output/config.json, next to the static output), just
 * before its file lookup, in place of the ones an earlier run wrote. A count changes with every change of copy, so
 * the build makes it; vercel.json holds none.
 */
export function writeTokenRoutes(staticDir, files) {
  const configPath = resolve(staticDir, '..', 'config.json');
  if (!existsSync(configPath)) return false;
  const config = JSON.parse(readFileSync(configPath, 'utf8'));
  const kept = (config.routes ?? []).filter((route) => !(route.headers && TOKENS_HEADER in route.headers));
  const filesystem = kept.findIndex((route) => route.handle === 'filesystem');
  const at = filesystem === -1 ? kept.length : filesystem;
  const notFound = files.find((f) => f.file === NOT_FOUND_FILE);
  config.routes = [...kept.slice(0, at), ...tokenRoutes(files), ...kept.slice(at)];
  // the 404 page's copy just before the adapter's own 404 answer (notFoundRoute)
  const fallback = config.routes.findIndex((route) => route.dest === '/404.html' && route.status === 404);
  if (notFound && fallback !== -1) {
    // the same address answers HTML or Markdown by Accept, so the HTML answer says so to caches too (round 20)
    const page = config.routes[fallback];
    page.headers = { ...page.headers, Vary: 'Accept' };
    config.routes.splice(fallback, 0, notFoundRoute(notFound.text));
  }
  writeFileSync(configPath, `${JSON.stringify(config, null, '\t')}\n`, 'utf8');
  return true;
}

// ---- writing it all ----

/** The skills index: one entry per skill folder, its digest taken from the file as it is served. */
function skillsIndex(staticDir) {
  const dir = resolve(staticDir, SKILLS_DIR);
  const skills = readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(resolve(dir, entry.name, 'SKILL.md')))
    .map((entry) => {
      const bytes = readFileSync(resolve(dir, entry.name, 'SKILL.md'));
      return {
        name: entry.name,
        type: 'skill-md',
        description: SKILL_DESCRIPTION,
        url: `/${SKILLS_DIR}/${entry.name}/SKILL.md`,
        digest: `sha256:${createHash('sha256').update(bytes).digest('hex')}`,
      };
    });
  return { $schema: SKILLS_SCHEMA, skills };
}

/**
 * Writes every file this script owns into the static output, and the token count of each Markdown file into the
 * adapter's routing beside it; returns their paths, relative to the static output.
 */
export function writeAgentFiles(staticDir = STATIC_DIR) {
  const dates = readDates();
  const written = [];
  const markdownFiles = [];
  const put = (file, text) => {
    mkdirSync(dirname(resolve(staticDir, file)), { recursive: true });
    writeFileSync(resolve(staticDir, file), text, 'utf8');
    written.push(file);
    if (file.endsWith('.md')) markdownFiles.push({ file, text });
  };
  const full = [];
  for (const page of MARKDOWN_PAGES) {
    const html = readFileSync(resolve(staticDir, pageFile(page.route)), 'utf8');
    const markdown = pageMarkdown(html, { route: page.route, updated: dates[page.route]?.changed });
    put(page.file, markdown);
    full.push(markdown);
  }
  put(NOT_FOUND_FILE, pageMarkdown(readFileSync(resolve(staticDir, '404.html'), 'utf8'), { route: '/404' }));
  const posts = builtPosts(staticDir);
  for (const post of posts) {
    const markdown = pageMarkdown(post.html, { route: post.route });
    put(post.file, markdown);
    full.push(markdown);
  }
  const llms = llmsText(readFileSync(resolve(staticDir, 'llms.txt'), 'utf8'), posts).trim();
  put('llms.txt', `${llms}\n`);
  put('llms-full.txt', `${llms}\n\n# Every page in full\n\n${full.join('\n')}`);
  put(SKILL_FILE, skillText());
  put(`${SKILLS_DIR}/index.json`, json(skillsIndex(staticDir)));
  put('.well-known/mcp/server-card.json', json(serverCard()));
  put('.well-known/ai-catalog.json', json(catalogue()));
  put('.well-known/ard.json', json(catalogue()));
  put('.well-known/api-catalog', json(apiCatalogue()));
  put('.well-known/poppy.json', json(POPPY));
  if (writeTokenRoutes(staticDir, markdownFiles)) written.push('../config.json');
  return written;
}

/** A page's own "Last updated" day, as the legal pages print it (LegalArticle.astro), or undefined. */
export function statedUpdate(html) {
  return /<span data-legal-updated>[^<]*<time datetime="(\d{4}-\d{2}-\d{2})"/.exec(html)?.[1];
}

/**
 * Dates every page whose fingerprint changed, and returns the routes it dated. The day is today (UTC), except on a
 * page that states its own "Last updated" day (the legal pages): that page keeps the day it states, so the sitemap
 * never claims a change the page itself does not (tests/legal.built.test.ts).
 */
export function datePages(staticDir = STATIC_DIR) {
  const recorded = existsSync(DATES_PATH) ? readDates() : {};
  const today = new Date().toISOString().slice(0, 10);
  const next = {};
  const changed = [];
  for (const { route } of MARKDOWN_PAGES) {
    const html = readFileSync(resolve(staticDir, pageFile(route)), 'utf8');
    const fingerprint = pageFingerprint(html);
    if (recorded[route]?.fingerprint === fingerprint) next[route] = recorded[route];
    else {
      next[route] = { changed: statedUpdate(html) ?? today, fingerprint };
      changed.push(route);
    }
  }
  if (changed.length) writeFileSync(DATES_PATH, json(next));
  return changed;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isMain) {
  if (!existsSync(resolve(STATIC_DIR, 'index.html'))) {
    console.error('agent-files: .vercel/output/static/index.html is missing. Run the build first.');
    process.exit(2);
  }
  if (process.argv.includes('--date-pages')) {
    const changed = datePages();
    console.log(
      changed.length
        ? `agent-files: ${changed.join(', ')} dated today. Run the build again so the sitemap, the JSON-LD and the copies carry it.`
        : 'agent-files: every page matches its record; nothing to date.',
    );
  } else {
    const stale = staleRoutes();
    if (stale.length) console.warn(`agent-files: ${stale.join(', ')} changed since the record. Run node scripts/agent-files.mjs --date-pages, then build again.`);
    console.log('Agent files:');
    for (const file of writeAgentFiles()) console.log(`  ${file}`);
  }
}
