/**
 * Projects page copy, from the signed-off Projects board (P4, rows with drawings; rulings 60 to 82). Ten rows in four
 * groups. Only Agent Blueprint's open panel is drawn; every other panel follows its pattern and carries draft: true
 * until Dominik approves it: Agent Triforge, PM Operating System, Concept Sandbox and the three Health demos reuse
 * the live site's own project cards, and pMax Performance Pack and Awesome Agents & Apps are drafted from their
 * READMEs. My System has nothing to open.
 */
import type { ComputerLabels, Link } from './types';

export type ProjectGroupId = 'agent-systems' | 'google-ads-health' | 'apps-and-tools' | 'how-i-work';

export type ProjectSlug =
  | 'agent-blueprint'
  | 'agent-triforge'
  | 'pm-operating-system'
  | 'creative-health'
  | 'campaign-health'
  | 'geo-health'
  | 'concept-sandbox'
  | 'pmax-performance-pack'
  | 'awesome-agents-and-apps'
  | 'my-system';

/** Where each project lives; Home, the Blog and the Collaboration page link to the same addresses. */
export const PROJECT_LINKS: Record<ProjectSlug, string> = {
  'agent-blueprint': 'https://agent-blueprint.dbenger.com',
  'agent-triforge': 'https://agent-triforge.dbenger.com',
  'pm-operating-system': 'https://ninety2ua.github.io/pm-operating-system/',
  'creative-health': 'https://creative-health-demo.three-dots.dev',
  'campaign-health': 'https://campaign-health-demo.three-dots.dev',
  'geo-health': 'https://geo-health-demo.three-dots.dev',
  'concept-sandbox': 'https://concept-sandbox.com',
  'pmax-performance-pack': 'https://github.com/Ninety2UA/pmax-pack',
  // His GitHub profile while the repository is private; its own address once it is public (rulings 61, 136).
  'awesome-agents-and-apps': 'https://github.com/Ninety2UA',
  'my-system': 'https://my-system.dbenger.com',
};

/** The demo sign-in line every Health row's panel ends on (ruling 13). */
export const HEALTH_DEMO_NOTE = 'Live demo on synthetic data. Sign in with demo@three-dots.dev.';

export interface ProjectPanel {
  /** True while the panel's copy waits for Dominik's approval; only Agent Blueprint's panel is drawn. */
  readonly draft: boolean;
  readonly tag: string;
  readonly description: string;
  readonly bullets: readonly string[];
  readonly chips: readonly string[];
  /** `name` is the link's name for screen readers where its words alone repeat another panel's ("Code on GitHub"); it starts with those words, so the spoken name contains the visible one. */
  readonly cta: Link & { readonly name?: string };
  /** The line under the link (the Health demos' sign-in), or null. */
  readonly note: string | null;
  /** The window beside the text: its URL bar and the caption under it (null where the board draws none). */
  readonly window: { readonly url: string; readonly caption: string | null };
}

export interface ProjectRow {
  /** Element id and index link: /projects#<slug>. */
  readonly slug: ProjectSlug;
  readonly group: ProjectGroupId;
  readonly name: string;
  readonly tagline: string;
  /** The metric lane, one entry per line; empty when the lane is empty. */
  readonly metric: readonly string[];
  /** The row's link cell (opens in a new tab). */
  readonly href: string;
  readonly panel: ProjectPanel | null;
}

export interface ProjectsPage {
  readonly hero: { readonly title: string; readonly lead: string; readonly paragraph: string };
  /** The hero computer, Projects edition: the ten projects as icons and a browser window on one of them. */
  readonly computer: ComputerLabels & { readonly icons: readonly string[]; readonly browserUrl: string };
  readonly allLabel: string;
  readonly groups: readonly { readonly id: ProjectGroupId; readonly label: string }[];
  readonly rows: readonly ProjectRow[];
  /**
   * Screen-reader strings proposed in the design notes, awaiting Dominik's approval. {label}, {count} and {name}
   * are filled in by the page.
   */
  readonly a11y: {
    readonly filterLegend: string;
    readonly filterCell: string;
    readonly filterAllCell: string;
    readonly filterResult: string;
    readonly linkCell: string;
    /** The index sheet's close cell: a cross on screen, this name for screen readers (as on Experience). */
    readonly indexSheetClose: string;
  };
}

const LIVE_PAGE_CAPTION = 'The live page';

export const projects: ProjectsPage = {
  hero: {
    title: 'Projects',
    lead: "Some of the projects I've built for product work, coding agents, and performance marketing.",
    paragraph:
      'I take these projects from the initial problem and product requirements through development and launch. Below are the tools, how they work, and links to try them or read the code.',
  },
  computer: {
    title: 'Projects',
    pointer: 'Agent',
    icons: [
      'Agent Blueprint',
      'Agent Triforge',
      'PM Operating System',
      'Concept Sandbox',
      'pMax Performance Pack',
      'My System',
      'Creative Health',
      'Campaign Health',
      'Geo Health',
      'Awesome Agents & Apps',
    ],
    browserUrl: 'agent-triforge.dbenger.com',
  },
  allLabel: 'All projects',
  groups: [
    { id: 'agent-systems', label: 'Agent systems' },
    { id: 'google-ads-health', label: 'Google Ads health' },
    { id: 'apps-and-tools', label: 'Apps and tools' },
    { id: 'how-i-work', label: 'How I work' },
  ],
  rows: [
    {
      slug: 'agent-blueprint',
      group: 'agent-systems',
      name: 'Agent Blueprint',
      tagline: 'A shared development workflow across coding agents',
      metric: ['53 skills', '8 coding CLIs'],
      href: PROJECT_LINKS['agent-blueprint'],
      panel: {
        draft: false,
        tag: 'Coding agent toolkit',
        description:
          'I built Agent Blueprint to give coding agents a repeatable process from the first idea to a reviewed pull request. Plans, decisions, and solved problems stay in the repository so the next session can pick up the work.',
        bullets: [
          '53 skills and 15 hooks working as one workflow: design, planning, implementation, review, shipping, and session continuity',
          'Works with Claude Code, Codex, Antigravity, Grok Build, Pi, Cursor CLI, Hermes, and Amp',
          '30 helper prompts for focused work such as security reviews, plan checks, and implementation',
          'Supervised builds, unattended shipping, and a shorter workflow for small fixes',
        ],
        chips: ['Claude Code', 'Codex', 'Agent skills', 'Git'],
        cta: { label: 'Explore Agent Blueprint', href: PROJECT_LINKS['agent-blueprint'] },
        note: null,
        window: { url: 'agent-blueprint.dbenger.com', caption: LIVE_PAGE_CAPTION },
      },
    },
    {
      slug: 'agent-triforge',
      group: 'agent-systems',
      name: 'Agent Triforge',
      tagline: 'Coding agents that build and review each other’s work',
      metric: ['27 skills', '19 specialist personas'],
      href: PROJECT_LINKS['agent-triforge'],
      panel: {
        draft: true,
        tag: 'Agent orchestration',
        description:
          'Agent Triforge coordinates Claude Code, Antigravity, and Codex through a development sprint. Claude Code or Codex leads the work; each task gets its own Git worktree and a reviewer who did not write the code.',
        bullets: [
          '17 lead workflows and 10 portable skills for planning, building, reviewing, and testing',
          'An editable roster assigns roles and fallbacks, with optional OpenCode, Kimi Code, Cursor, Grok Build, and Devin support',
          'Parallel reviews combine code, security, and performance findings before the next fix round',
          'Session records and solved-problem notes carry context into the next sprint',
        ],
        chips: ['Claude Code', 'Antigravity', 'Codex', 'Python', 'Git worktrees'],
        cta: { label: 'Explore Agent Triforge', href: PROJECT_LINKS['agent-triforge'] },
        note: null,
        window: { url: 'agent-triforge.dbenger.com', caption: LIVE_PAGE_CAPTION },
      },
    },
    {
      slug: 'pm-operating-system',
      group: 'agent-systems',
      name: 'PM Operating System',
      tagline: 'Product work inside Claude Code',
      metric: ['32 skills', '11 MCP tools'],
      href: PROJECT_LINKS['pm-operating-system'],
      panel: {
        draft: true,
        tag: 'Claude Code plugin',
        description:
          'A Claude Code configuration for managing goals, tasks, and projects through Markdown workflows. It covers discovery, requirements, go-to-market planning, and sprint work, with records that carry across sessions.',
        bullets: [
          '32 skills covering discovery, PRDs, market validation, competitive analysis, GTM, and sprint planning',
          '7 commands, 3 autonomous agents, and an 11-tool MCP server with programmatic access and fuzzy deduplication',
          'A six-stage project pipeline with explicit go/no-go decisions',
          'Daily journals, weekly patterns, and quarterly OKR scoring',
        ],
        chips: ['Claude Code', 'Python', 'MCP server', 'Markdown/YAML'],
        cta: { label: 'Explore PM Operating System', href: PROJECT_LINKS['pm-operating-system'] },
        note: null,
        window: { url: 'ninety2ua.github.io/pm-operating-system', caption: LIVE_PAGE_CAPTION },
      },
    },
    {
      slug: 'creative-health',
      group: 'google-ads-health',
      name: 'Creative Health',
      tagline: 'A decision for every ad creative',
      metric: ['Google Ads'],
      href: PROJECT_LINKS['creative-health'],
      panel: {
        draft: true,
        tag: 'Analytics demo',
        description:
          'I built Creative Health to review an ad portfolio one asset at a time. A SQL scoring engine assigns each creative a health score and a Scale, Sustain, Fix, or Retire verdict. The AI explains those results and answers follow-up questions.',
        bullets: [
          'A ranked table and decision map connect creative performance, spend, and fatigue',
          'Drill-downs show score factors, performance history, cohort maturity, and creative lifespan',
          'Diagnosis, action plans, and chat read computed metrics through validated tools; the model never writes SQL',
          'A Next.js frontend calls a private FastAPI backend on Cloud Run, with BigQuery and an embedded Google ADK agent',
        ],
        chips: ['Next.js', 'FastAPI', 'BigQuery', 'Google ADK', 'Vertex AI', 'Cloud Run'],
        cta: { label: 'Open Creative Health demo', href: PROJECT_LINKS['creative-health'] },
        note: HEALTH_DEMO_NOTE,
        window: { url: 'creative-health-demo.three-dots.dev', caption: LIVE_PAGE_CAPTION },
      },
    },
    {
      slug: 'campaign-health',
      group: 'google-ads-health',
      name: 'Campaign Health',
      tagline: 'Campaign bids and budgets in context',
      metric: ['Google Ads + Adjust'],
      href: PROJECT_LINKS['campaign-health'],
      panel: {
        draft: true,
        tag: 'Analytics demo',
        description:
          'Campaign Health brings campaign spend, budget use, bid targets, and performance history into one dashboard. I built separate views for Google Ads metrics and for analysis that combines Google Ads with Adjust measurement data.',
        bullets: [
          'Compare daily spend with the budget that was in place on that date',
          'Track budget and bidding changes alongside campaign performance',
          'Inspect matured cohort revenue and ROAS in the combined Google Ads and Adjust view',
          'BigQuery computes campaign metrics; governed AI diagnosis and chat explain the selected data',
        ],
        chips: ['Next.js', 'FastAPI', 'BigQuery', 'Google ADK', 'Google Ads', 'Adjust'],
        cta: { label: 'Open Campaign Health demo', href: PROJECT_LINKS['campaign-health'] },
        note: HEALTH_DEMO_NOTE,
        window: { url: 'campaign-health-demo.three-dots.dev', caption: LIVE_PAGE_CAPTION },
      },
    },
    {
      slug: 'geo-health',
      group: 'google-ads-health',
      name: 'Geo Health',
      tagline: 'Where to scale, hold, watch, or cut spend',
      metric: ['Google Ads + Adjust'],
      href: PROJECT_LINKS['geo-health'],
      panel: {
        draft: true,
        tag: 'Analytics demo',
        description:
          'Geo Health compares acquisition performance by country and operating system. It brings Google Ads spend and targets together with Adjust revenue and retention data, so you can judge each market against its targets on the evidence available.',
        bullets: [
          'A verdict table and map show market performance against target ranges',
          'LTV, payback, and retention views distinguish matured results from data that is still developing',
          'A decision map, trends, and leakage views show where spend underperforms',
          'AI diagnosis, action plans, and chat use a fixed set of market tools over BigQuery metrics',
        ],
        chips: ['Next.js', 'FastAPI', 'BigQuery', 'Google ADK', 'Google Ads', 'Adjust'],
        cta: { label: 'Open Geo Health demo', href: PROJECT_LINKS['geo-health'] },
        note: HEALTH_DEMO_NOTE,
        window: { url: 'geo-health-demo.three-dots.dev', caption: LIVE_PAGE_CAPTION },
      },
    },
    {
      slug: 'concept-sandbox',
      group: 'apps-and-tools',
      name: 'Concept Sandbox',
      tagline: 'From rough notes to a product spec',
      // The live card's user count is not in FACTS.md, so the lane stays empty.
      metric: [],
      href: PROJECT_LINKS['concept-sandbox'],
      panel: {
        draft: true,
        tag: 'SaaS product',
        description:
          'A workbench for solo creators to turn unstructured ideas into product requirements and interactive prototypes. The workbench keeps notes, specifications, and progress together for each concept.',
        bullets: [
          'AI Brain Dump extracts titles, summaries, and tags from notes',
          'Supports Claude, GPT, Gemini, and 13+ other models',
          'Generates a PRD with user stories, requirements, and acceptance criteria in one click',
          'A pipeline dashboard tracks each concept until it ships',
        ],
        chips: ['Claude', 'GPT', 'Gemini', 'Vercel', 'Netlify'],
        cta: { label: 'Visit Concept Sandbox', href: PROJECT_LINKS['concept-sandbox'] },
        note: null,
        window: { url: 'concept-sandbox.com', caption: LIVE_PAGE_CAPTION },
      },
    },
    {
      slug: 'pmax-performance-pack',
      group: 'apps-and-tools',
      name: 'pMax Performance Pack',
      tagline: 'Full Performance Max reporting, with cohort CPA and ROAS',
      metric: ['8 reporting tables', 'Cohorts down to the asset'],
      href: PROJECT_LINKS['pmax-performance-pack'],
      panel: {
        draft: true,
        tag: 'Reporting pipeline',
        description:
          'pMax Performance Pack is an operator-owned Google Ads pipeline for BigQuery. One Cloud Run Job extracts Performance Max data every night, validates it and publishes eight reporting tables for Data Studio.',
        bullets: [
          'Eight tables for Data Studio, fully restated each night over the reporting window',
          'Campaign cost, clicks, impressions and conversions kept apart from asset attribution',
          'Cohort CPA and ROAS on lag ladders down to the asset, with maturity and missing-data states',
          'A run report after every run that records what the data could prove',
        ],
        chips: ['Google Ads API', 'BigQuery', 'Cloud Run', 'Data Studio', 'Python'],
        cta: { label: 'Code on GitHub', name: 'Code on GitHub for pMax Performance Pack', href: PROJECT_LINKS['pmax-performance-pack'] },
        note: null,
        window: { url: 'github.com/Ninety2UA/pmax-pack', caption: null },
      },
    },
    {
      slug: 'awesome-agents-and-apps',
      group: 'apps-and-tools',
      name: 'Awesome Agents & Apps',
      tagline: 'AI agents and apps for business problems, in every major framework',
      metric: ['Open source', 'Apache-2.0'],
      href: PROJECT_LINKS['awesome-agents-and-apps'],
      panel: {
        draft: true,
        tag: 'Agent catalog',
        description:
          'A catalog of working AI agents and apps, grouped by the business problem each one solves and built in every major framework. Every entry runs from its own folder.',
        bullets: [
          'Each entry holds the problem, sample data, evals and one folder per framework',
          'An entry built in several frameworks runs the same sample data and evals in each, with the results side by side',
          'Results come only from recorded runs, with the date and the model',
          'Built in Claude Agent SDK, Claude Managed Agents, Eve, Google ADK, LangChain, LangGraph and OpenAI Agents SDK',
        ],
        chips: ['Claude Agent SDK', 'Google ADK', 'LangGraph', 'OpenAI Agents SDK'],
        cta: { label: 'Code on GitHub', name: 'Code on GitHub for Awesome Agents & Apps', href: PROJECT_LINKS['awesome-agents-and-apps'] },
        note: null,
        window: { url: 'github.com/Ninety2UA/awesome-agents-and-apps', caption: null },
      },
    },
    {
      slug: 'my-system',
      group: 'how-i-work',
      name: 'My System',
      tagline: 'How my agentic system works',
      metric: [],
      href: PROJECT_LINKS['my-system'],
      panel: null,
    },
  ],
  a11y: {
    filterLegend: 'Filter projects',
    filterCell: '{label}, {count}',
    filterAllCell: 'All projects, {count}',
    filterResult: '{count} of {total} shown',
    linkCell: '{name} (opens in a new tab)',
    indexSheetClose: 'Close',
  },
};
