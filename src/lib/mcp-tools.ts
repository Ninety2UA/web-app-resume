/**
 * What the site tells an AI agent, built from the page copy in src/content/ and nothing else. The read-only MCP server
 * (src/pages/api/mcp.ts) and the browser tools (src/scripts/webmcp.ts) answer from here.
 *
 * No answer reaches a model, an AI route or any other service: every answer is text put together from the content
 * files, so an agent reads the words a visitor reads. Blog posts come in as data (the MCP route reads them from the
 * collection), since the collection is not available in the browser.
 */
import { collaboration } from '../content/collaboration';
import { CHANNELS, contact, EMAIL } from '../content/contact';
import { DATES_SEPARATOR, experience } from '../content/experience';
import { home, RESUME_PDF } from '../content/home';
import { projects, type ProjectRow, type ProjectSlug } from '../content/projects';
import { FOOTER_LEGAL } from '../content/shell';
import type { Item, RichText } from '../content/types';
import { topicSlug } from './contact-topics';
import { BLOG_FEED, SITE_URL, blogPostUrl, canonicalUrl, type RoutePath } from './seo';

// the one-topic contact prefill (/contact?topic=<slug>) lives in its own module, so the Contact island bundles only
// that; the agent code reaches it through here
export { topicFromSlug, topicSlug } from './contact-topics';

/** The contact form, opened with one topic chosen, at the form itself (#send-a-message) rather than the page's top. */
export function contactFormUrl(slug: string): string {
  return `${SITE_URL}/contact?topic=${slug}#send-a-message`;
}

// ---- the pages ----

/** The six pages and their Markdown copies, in the header's order with Home first. */
export const AGENT_PAGES = [
  { name: 'Home', route: '/', markdown: '/index.md' },
  { name: 'Experience', route: '/experience', markdown: '/experience.md' },
  { name: 'Projects', route: '/projects', markdown: '/projects.md' },
  { name: 'Collaboration', route: '/collaboration', markdown: '/collaboration.md' },
  { name: 'Blog', route: '/blog', markdown: '/blog.md' },
  { name: 'Contact', route: '/contact', markdown: '/contact.md' },
] as const satisfies readonly { name: string; route: RoutePath; markdown: string }[];

/**
 * The legal notice, the privacy policy and the cookie policy, named as the footer names them, with their Markdown
 * copies. With AGENT_PAGES they are every page scripts/agent-files.mjs writes a copy of (MARKDOWN_PAGES); a test holds
 * the two equal.
 */
export const AGENT_LEGAL_PAGES: readonly { name: string; route: RoutePath; markdown: string }[] = FOOTER_LEGAL.map(
  ({ label, href }) => ({ name: label, route: href, markdown: `${href}.md` }),
);

/** An address as an agent should follow it: absolute, on dbenger.com when it starts with "/". */
function absolute(href: string): string {
  return href.startsWith('/') ? `${SITE_URL}${href}` : href;
}

/** Rich text as Markdown: links as [text](address), strong runs in bold. */
function markdown(text: RichText): string {
  return text
    .map((segment) => {
      if (segment.type === 'link') return `[${segment.text}](${absolute(segment.href)})`;
      if (segment.type === 'strong') return `**${segment.text}**`;
      return segment.text;
    })
    .join('');
}

/** A line break the boards draw inside a cell is a space in running text. */
const oneLine = (text: string) => text.replace(/\s*\n\s*/g, ' ');

const items = (list: readonly Item[]) => list.map((item) => `- **${item.title}**: ${oneLine(item.text)}`).join('\n');

/** The rule every answer about his record carries (FACTS.md, "Never claim"). */
export const ATTRIBUTION =
  'Results from his Google years (2017 to 2025) are Google work, not results of his own practice or of Three Dots. ' +
  'Studios he supported at Google are not his clients. No prices are published.';

export const SERVER_INFO = {
  name: 'dbenger-site',
  title: 'Dominik Benger',
  version: '1.0.0',
  websiteUrl: `${SITE_URL}/`,
};

export const INSTRUCTIONS =
  'Read-only facts about Dominik Benger, an independent product, analytics and AI consultant, taken from the pages ' +
  `of dbenger.com. ${ATTRIBUTION} Keep that attribution when you repeat a number. To start work, send people to ` +
  `${SITE_URL}/contact or ${EMAIL}.`;

// ---- the answers ----

const pageList = (pages: readonly { name: string; route: RoutePath; markdown: string }[]) =>
  pages.map((page) => `- ${page.name}: ${canonicalUrl(page.route)} (Markdown: ${SITE_URL}${page.markdown})`).join('\n');

export function overviewText(): string {
  return [
    `# ${home.hero.title}`,
    home.hero.sentence,
    `## ${home.now.heading}`,
    home.now.paragraph,
    items(home.now.cells),
    `## ${home.method.heading}`,
    home.method.stages.map((stage) => `- **${stage.title}** (${stage.duration}): ${stage.text}`).join('\n'),
    '## Attribution',
    ATTRIBUTION,
    '## Pages',
    pageList(AGENT_PAGES),
    `- Every page in one file: ${SITE_URL}/llms-full.txt`,
    `- ${RESUME_PDF.label}: ${absolute(RESUME_PDF.href)}`,
    '## Legal',
    pageList(AGENT_LEGAL_PAGES),
  ].join('\n\n');
}

export function experienceText(): string {
  const out = [`# ${experience.hero.title}`, experience.hero.lead, experience.hero.paragraph, ATTRIBUTION];
  for (const group of experience.groups) {
    if (group.heading) out.push(`## ${group.heading}`);
    for (const role of group.roles) {
      out.push(`### ${role.title}${role.badge ? ` (${role.badge})` : ''}`);
      out.push(`${markdown(role.company)}, ${role.dates} ${DATES_SEPARATOR} ${role.location}`);
      out.push(`Page: ${SITE_URL}/experience#${role.slug}`);
      if (role.summary) out.push(markdown(role.summary));
      for (const block of role.blocks) {
        if (block.type === 'section') out.push(`**${block.heading}**`, block.items.map((i) => `- ${markdown(i)}`).join('\n'));
        if (block.type === 'list') out.push(block.items.map((i) => `- ${markdown(i)}`).join('\n'));
        if (block.type === 'chips') out.push(block.items.join(', '));
        if (block.type === 'key-projects') {
          out.push(`**${block.heading}**`);
          for (const project of block.projects) {
            const link = project.link ? ` [${project.link.text}](${absolute(project.link.href)})` : '';
            const chips = project.chips.length ? ` (${project.chips.join(', ')})` : '';
            out.push(`- ${project.title}${link}: ${project.body}${chips}`);
          }
        }
      }
    }
  }
  out.push(`## ${experience.education.heading}`);
  for (const entry of experience.education.entries) out.push(`- ${entry.title}: ${entry.detail}`);
  return out.join('\n\n');
}

const groupLabel = (row: ProjectRow) => projects.groups.find((group) => group.id === row.group)?.label ?? row.group;

/** One project: its line, its numbers, its address, and its open panel when it has one. */
export function projectText(row: ProjectRow): string {
  const out = [
    `## ${row.name}`,
    `${row.tagline}. Group: ${groupLabel(row)}.`,
    ...(row.metric.length ? [row.metric.join(', ')] : []),
    `Link: ${row.href}`,
    `On the Projects page: ${SITE_URL}/projects#${row.slug}`,
  ];
  if (row.panel) {
    out.push(`${row.panel.tag}. ${row.panel.description}`);
    out.push(row.panel.bullets.map((bullet) => `- ${bullet}`).join('\n'));
    if (row.panel.chips.length) out.push(`Built with: ${row.panel.chips.join(', ')}`);
    if (row.panel.note) out.push(row.panel.note);
  }
  return out.join('\n\n');
}

export function projectsText(): string {
  return [`# ${projects.hero.title}`, projects.hero.lead, ...projects.rows.map(projectText)].join('\n\n');
}

export function findProject(slug: string): ProjectRow | null {
  return projects.rows.find((row) => row.slug === (slug as ProjectSlug)) ?? null;
}

/** The Collaboration offerings an agent can name, each with the anchor of its section on the page. */
export function services() {
  const { waysToWork, ai, agentic, data, growth, strategy, workshops, tools } = collaboration;
  const anchor = (id: string) => `${SITE_URL}/collaboration#${id}`;
  return [
    {
      id: waysToWork.id,
      title: waysToWork.heading,
      url: anchor(waysToWork.id),
      lines: waysToWork.packages.map((p) => `- **${p.title}** (${p.duration}): ${p.bestIf} ${p.text}`),
    },
    {
      id: ai.id,
      title: ai.heading,
      url: anchor(ai.id),
      intro: ai.intro,
      lines: [...ai.items.map((i) => `- **${i.title}**: ${i.text}`), `${ai.examples.label}: ${ai.examples.text}`],
    },
    { id: agentic.id, title: agentic.heading, url: anchor(agentic.id), lines: agentic.rows.map((i) => `- **${i.title}**: ${i.text}`) },
    { id: data.id, title: data.heading, url: anchor(data.id), lines: data.cards.map((i) => `- **${i.title}**: ${i.text}`) },
    { id: growth.id, title: growth.heading, url: anchor(growth.id), lines: growth.rows.map((i) => `- **${i.title}**: ${i.text}`) },
    { id: strategy.id, title: strategy.heading, url: anchor(strategy.id), lines: strategy.rows.map((i) => `- **${i.title}**: ${i.text}`) },
    { id: workshops.id, title: workshops.heading, url: anchor(workshops.id), lines: workshops.rows.map((r) => `- **${r.label}**: ${r.text}`) },
    { id: tools.id, title: tools.heading, url: anchor(tools.id), lines: tools.rows.map((r) => `- **${r.label}**: ${r.text}`) },
  ];
}

export function serviceText(service: ReturnType<typeof services>[number]): string {
  return [`## ${service.title}`, `On the Collaboration page: ${service.url}`, ...('intro' in service ? [service.intro] : []), service.lines.join('\n')].join(
    '\n\n',
  );
}

/** The topics the contact form takes, each with the address that opens the form with it chosen. */
export function topicsText(): string {
  return contact.form.topics.options
    .map((label) => `- ${topicSlug(label)}: ${label} (${contactFormUrl(topicSlug(label))})`)
    .join('\n');
}

export function servicesText(): string {
  return [
    `# ${collaboration.hero.title}`,
    collaboration.hero.lead,
    ...services().map(serviceText),
    '## Contact topics',
    `The contact form takes one topic, for example ${contactFormUrl(topicSlug(contact.form.topics.options[0]))}:`,
    topicsText(),
  ].join('\n\n');
}

export function contactText(): string {
  return [
    '# Contact',
    `- Contact page: ${SITE_URL}/contact`,
    `- Email: ${EMAIL}`,
    `- ${CHANNELS.call.value}: ${CHANNELS.call.href}`,
    `- LinkedIn: ${CHANNELS.linkedin.href}`,
    `- ${RESUME_PDF.label}: ${absolute(RESUME_PDF.href)}`,
    `## ${contact.ledger.availability.heading}`,
    items(contact.ledger.availability.items),
    '## The contact form with a topic chosen',
    `${contactFormUrl('<topic>')} opens the form with one topic chosen, from this list. The person adds their details, writes the message and sends it; nothing is sent for them.`,
    topicsText(),
  ].join('\n');
}

// ---- the Blog ----

/** One post, as the MCP route reads it from the collection. */
export interface AgentPost {
  readonly slug: string;
  readonly title: string;
  readonly summary: string;
  readonly published: Date;
  readonly updated?: Date;
  /** The topic's name ("Agentic engineering"). */
  readonly topic: string;
  /** The post's Markdown. */
  readonly body: string;
}

const day = (date: Date) => date.toISOString().slice(0, 10);

export const NO_POSTS = `No posts are published yet. New posts appear at ${SITE_URL}/blog and in the feed ${SITE_URL}${BLOG_FEED.path}.`;

export function postsText(posts: readonly AgentPost[]): string {
  if (posts.length === 0) return NO_POSTS;
  return [
    `${posts.length} ${posts.length === 1 ? 'post' : 'posts'}, newest first. The feed: ${SITE_URL}${BLOG_FEED.path}`,
    ...posts.map(
      (post) =>
        `- ${post.title} (${day(post.published)}, ${post.topic}): ${post.summary} ${blogPostUrl(post.slug)} (Markdown: ${blogPostUrl(post.slug)}.md, slug: ${post.slug})`,
    ),
  ].join('\n');
}

export function postText(posts: readonly AgentPost[], slug: string): string {
  const post = posts.find((candidate) => candidate.slug === slug);
  if (!post) {
    return posts.length === 0
      ? NO_POSTS
      : `No post with the slug "${slug}". The posts: ${posts.map((candidate) => candidate.slug).join(', ')}.`;
  }
  return [
    `# ${post.title}`,
    post.summary,
    `Published ${day(post.published)}${post.updated ? `, updated ${day(post.updated)}` : ''}. Topic: ${post.topic}. ${blogPostUrl(post.slug)}`,
    post.body.trim(),
  ].join('\n\n');
}

// ---- the MCP tools ----

type Args = Record<string, unknown>;

interface Tool {
  name: string;
  title: string;
  description: string;
  inputSchema: { type: 'object'; properties: Record<string, unknown>; required?: string[]; additionalProperties: false };
  answer: (args: Args, posts: readonly AgentPost[]) => string;
}

const NO_INPUT = { type: 'object', properties: {}, additionalProperties: false } as const;

function tools(): Tool[] {
  return [
    {
      name: 'get_overview',
      title: 'About Dominik Benger',
      description:
        'Who Dominik Benger is and what he works on now, how an engagement runs, and the address of every page of dbenger.com and of its Markdown copy.',
      inputSchema: NO_INPUT,
      answer: overviewText,
    },
    {
      name: 'get_experience',
      title: 'Experience',
      description:
        'His career as the Experience page states it, word for word: the independent work since 2025, the Google roles from 2017 to 2025, earlier roles and education.',
      inputSchema: NO_INPUT,
      answer: experienceText,
    },
    {
      name: 'list_projects',
      title: 'Projects',
      description: 'The projects he built and runs, each with its line, its numbers, its link and what it does.',
      inputSchema: NO_INPUT,
      answer: projectsText,
    },
    {
      name: 'list_services',
      title: 'Services',
      description:
        'What he can be hired for: the Audit, Build and Operate ways to work and each area of work, plus the topics the contact form takes.',
      inputSchema: NO_INPUT,
      answer: servicesText,
    },
    {
      name: 'get_contact',
      title: 'Contact',
      description:
        'How to reach him (email, a booked call, LinkedIn), his availability, and the address that opens the contact form with one topic chosen.',
      inputSchema: NO_INPUT,
      answer: contactText,
    },
    {
      name: 'list_posts',
      title: 'Blog posts',
      description: 'The posts on his Blog, newest first, each with its address, its Markdown copy and its slug.',
      inputSchema: NO_INPUT,
      answer: (_args, posts) => postsText(posts),
    },
    {
      name: 'get_post',
      title: 'Read a post',
      description: 'One Blog post in full, by the slug list_posts gives.',
      inputSchema: {
        type: 'object',
        properties: { slug: { type: 'string', description: 'The post slug from list_posts.' } },
        required: ['slug'],
        additionalProperties: false,
      },
      answer: (args, posts) => postText(posts, String(args.slug ?? '').trim()),
    },
  ];
}

/** The list is the same on every request: built once, on first use. */
let built: Tool[] | undefined;
const toolList = () => (built ??= tools());

/** The tools as `tools/list` returns them: read-only, answering from published text only. */
export function mcpTools() {
  return toolList().map(({ name, title, description, inputSchema }) => ({
    name,
    title,
    description,
    inputSchema,
    annotations: { title, readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }));
}

/** The result of `tools/call`. An unknown name is answered as a tool error the agent can read. */
export function callTool(name: string, args: Args | undefined, posts: readonly AgentPost[]) {
  const list = toolList();
  const tool = list.find((candidate) => candidate.name === name);
  if (!tool) {
    return {
      isError: true,
      content: [{ type: 'text' as const, text: `No tool named "${name}". Tools: ${list.map((t) => t.name).join(', ')}.` }],
    };
  }
  return { content: [{ type: 'text' as const, text: tool.answer(args ?? {}, posts) }] };
}
