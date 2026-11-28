/**
 * Blog copy, from the signed-off Blog boards (1, launch state; 2, index with posts; 3, article layout; rulings 18, 23,
 * 24, 90, 95, 98, 102). The seven topics are the launch page's contents, the index's filter values and every post's
 * "Filed under" topic.
 */
import { BLOG_FEED } from '../lib/seo';
import { CHANNELS } from './contact';
import { PROJECT_LINKS, type ProjectSlug } from './projects';
import type { ComputerLabels, Link } from './types';

export type BlogTopicSlug =
  | 'ai-agents-and-automation'
  | 'agentic-engineering'
  | 'memory-and-context'
  | 'data-and-analytics'
  | 'growth-and-measurement'
  | 'tools-and-setups'
  | 'a-practice-run-on-agents';

export interface BlogTopic {
  readonly slug: BlogTopicSlug;
  readonly number: string;
  readonly name: string;
  /** The label of the index's topic tab. */
  readonly shortLabel: string;
  readonly line: string;
  /** Where that work lives on the site today. */
  readonly place: Link;
}

export const BLOG_TOPICS: readonly BlogTopic[] = [
  {
    slug: 'ai-agents-and-automation',
    number: '01',
    name: 'AI agents and automation',
    shortLabel: 'Agents and automation',
    line: 'Chat bots, 24/7 AI workers, personal agents for research and any workflow, and automations that run a process end to end.',
    place: { label: 'Collaboration', href: '/collaboration#ai-and-automation' },
  },
  {
    slug: 'agentic-engineering',
    number: '02',
    name: 'Agentic engineering',
    shortLabel: 'Agentic engineering',
    line: 'Coding agents, harnesses, cloud agents and agent environments, run from idea to a reviewed, tested pull request.',
    place: { label: 'Agent Blueprint', href: PROJECT_LINKS['agent-blueprint'] },
  },
  {
    slug: 'memory-and-context',
    number: '03',
    name: 'Memory and context',
    shortLabel: 'Memory',
    line: 'Extracted memory, curated knowledge bases, vector search and third-party memory tools, and which one a job needs.',
    place: { label: 'Collaboration', href: '/collaboration#agentic-engineering' },
  },
  {
    slug: 'data-and-analytics',
    number: '04',
    name: 'Data and analytics',
    shortLabel: 'Data',
    line: 'One governed database under reporting and AI, with a semantic layer, a context layer and MCP on top.',
    place: { label: 'Health demos', href: '/projects#creative-health' },
  },
  {
    slug: 'growth-and-measurement',
    number: '05',
    name: 'Growth and measurement',
    shortLabel: 'Growth',
    // The hyphen in "e‑commerce" is a non-breaking hyphen, as the board sets it.
    line: 'GA4, product analytics and attribution under consent rules, and paid acquisition for apps, games and e‑commerce.',
    place: { label: 'Health demos', href: '/projects#creative-health' },
  },
  {
    slug: 'tools-and-setups',
    number: '06',
    name: 'Tools and setups',
    shortLabel: 'Tools',
    line: 'The tools I build with: coding CLIs, agent environments, frameworks and memory tools, and what each one is good for.',
    place: { label: 'Collaboration · Tools', href: '/collaboration#tools' },
  },
  {
    slug: 'a-practice-run-on-agents',
    number: '07',
    name: 'A practice run on agents',
    shortLabel: 'Practice run',
    line: 'The system behind my practice and my own products: how a job is handed out, the checks it must pass and who accepts the result.',
    place: { label: 'My System', href: PROJECT_LINKS['my-system'] },
  },
];

export interface BlogPage {
  readonly hero: { readonly title: string; readonly intro: string };
  /**
   * The hero computer, Blog edition: the feed and the seven topics as numbered files, 01 open as a draft. Its clock
   * shows the time only.
   */
  readonly computer: Omit<ComputerLabels, 'clockCity'> & { readonly feed: string; readonly openFile: BlogTopicSlug };
  readonly contents: { readonly statement: string; readonly placeLabel: string };
  readonly topics: readonly BlogTopic[];
  readonly follow: { readonly heading: string; readonly line: string; readonly actions: readonly Link[] };
  readonly meanwhile: {
    readonly heading: string;
    readonly intro: string;
    /** The Health demos' sign-in line: the words, then the address in ink (on its own line on the phone). */
    readonly signIn: { readonly text: string; readonly address: string };
    readonly items: readonly { readonly slug: ProjectSlug; readonly name: string; readonly text: string; readonly href: string }[];
    readonly all: Link;
  };
  /**
   * The index with posts: its first topic tab (the other tabs are the topics' short labels), the reading
   * time on each row ({n} is minutes) and the tab row's name for screen readers.
   */
  readonly index: { readonly allLabel: string; readonly readingTime: string; readonly tabsLabel: string };
  /** The article layout's fixed strings. {n} is the reading time in minutes. */
  readonly article: {
    readonly crumbRoot: string;
    /** The crumbs' name for screen readers. */
    readonly crumbsLabel: string;
    readonly copyMarkdown: string;
    readonly askAi: string;
    /** The accessible name of each assistant's cell in the article toolbar. */
    readonly askAiLink: (assistant: string) => string;
    /** What the visitor's assistant is asked about a post: its title and the address of its Markdown copy. */
    readonly askAiPrompt: (title: string, markdownUrl: string) => string;
    readonly contents: string;
    readonly readingTime: string;
    readonly filedUnder: string;
    readonly share: string;
    readonly author: { readonly name: string; readonly line: string };
    readonly allPosts: Link;
  };
}

const meanwhileItem = (slug: ProjectSlug, name: string, text: string) => ({
  slug,
  name,
  text,
  href: PROJECT_LINKS[slug],
});

export const blog: BlogPage = {
  hero: {
    title: 'Blog',
    // "written up as I go." keeps to one line: non-breaking spaces join its words, as the board's build note asks.
    intro:
      'What I learn building AI agents, data products and automation, for clients and for my own practice, written up as I go.',
  },
  computer: {
    title: 'Blog',
    pointer: 'Agent',
    feed: 'RSS feed',
    openFile: 'ai-agents-and-automation',
  },
  contents: {
    statement: 'Nothing is published yet. The first posts will cover these seven subjects.',
    placeLabel: 'Where the work lives today',
  },
  topics: BLOG_TOPICS,
  follow: {
    heading: 'Get new posts',
    line: 'New posts go to the RSS feed and to LinkedIn.',
    actions: [
      { label: 'RSS feed', href: BLOG_FEED.path },
      { label: 'LinkedIn', href: CHANNELS.linkedin.href },
    ],
  },
  meanwhile: {
    heading: 'Meanwhile',
    intro: 'Things I built. Each one links to the live site or its code.',
    signIn: { text: 'The Health demos: sign in with', address: 'demo@three-dots.dev' },
    items: [
      meanwhileItem('agent-blueprint', 'Agent Blueprint', 'Runs coding agents from idea to a reviewed, tested pull request.'),
      meanwhileItem(
        'agent-triforge',
        'Agent Triforge',
        'Eight coding CLIs working as one team, with cross-review before merge.',
      ),
      meanwhileItem('pm-operating-system', 'PM Operating System', '32 skills and an MCP server for product work.'),
      meanwhileItem(
        'creative-health',
        'Creative Health',
        'Every ad creative scored, given a verdict and its next move by AI.',
      ),
      meanwhileItem(
        'campaign-health',
        'Campaign Health',
        "Each campaign's true performance against target, and its next move by AI.",
      ),
      meanwhileItem('geo-health', 'Geo Health', 'Which markets to scale, hold or cut, judged by AI on matured cohorts.'),
      meanwhileItem(
        'pmax-performance-pack',
        'pMax Performance Pack',
        'All of Performance Max reporting, plus cohort CPA and ROAS.',
      ),
      meanwhileItem(
        'awesome-agents-and-apps',
        'Awesome Agents & Apps',
        'AI agents and apps for business problems, in every major framework.',
      ),
      meanwhileItem('my-system', 'My System', 'How my agentic system works.'),
    ],
    all: { label: 'All projects', href: '/projects' },
  },
  index: {
    allLabel: 'All',
    readingTime: '{n} min',
    /** drafted */
    tabsLabel: 'Topics',
  },
  article: {
    crumbRoot: 'Blog',
    /** drafted */
    crumbsLabel: 'Breadcrumb',
    copyMarkdown: 'Copy as Markdown',
    askAi: 'Ask your AI about this post',
    /** drafted */
    askAiLink: (assistant) => `Ask ${assistant} about this post (opens in a new tab)`,
    /** drafted, in the manner of the footer toolbar's prompt */
    askAiPrompt: (title, markdownUrl) =>
      `I'm reading "${title}", a post by Dominik Benger on dbenger.com. Read it as Markdown: ${markdownUrl}. ` +
      'Then tell me, from that post only, what it says and how it could apply to my work.',
    contents: 'On this page',
    readingTime: '{n} min read',
    filedUnder: 'Filed under',
    share: 'Share',
    author: {
      name: 'Dominik Benger',
      line: "Product, analytics and AI. I build agents, data products and automation, from the growth team to the back office. If this post is close to what you're working on, let's talk.",
    },
    allPosts: { label: 'All posts', href: '/blog' },
  },
};
