/**
 * Collaboration page copy, from the signed-off Collaboration board (Collaboration B, drawing S1e2, the hero with
 * the hiring switch; rulings 5, 11, 40, 94, 96, 102), which matches COPY-DECK's "Collaboration B" sections and their second and third passes.
 * The S1e2 system drawing's labels are the drawing's own (d1/diagram s1o2g-nocursor.html for the desktop, the phone
 * drawing in the Paper file); its text alternative is the title and description that drawing file carries.
 */
import { BOOK_A_CALL, EMAIL_ME } from './contact';
import { RESUME_PDF, STAGES } from './home';
import { PROJECT_LINKS } from './projects';
import type { ComputerLabels, Item, Link, Segment, Stage } from './types';

/** A run of the proof line: rich text, plus "ink" for a run drawn in ink without weight (the demo sign-in address). */
export type ProofSegment = Segment | { readonly type: 'ink'; readonly text: string };

/** A box of the system drawing: its name and the line under it, as the desktop drawing breaks it. */
export interface DrawingBox {
  readonly name: string;
  readonly sub: readonly string[];
}

/** Section anchors the page tabs point at: /collaboration#<id>. */
export type CollaborationSectionId =
  | 'ways-to-work'
  | 'ai-and-automation'
  | 'agentic-engineering'
  | 'data'
  | 'growth'
  | 'strategy'
  | 'workshops'
  | 'tools';

export interface CollaborationPage {
  readonly hero: { readonly title: string; readonly lead: string; readonly actions: readonly Link[] };
  /** The hero computer, Collaboration edition, with the window's two-part switch. */
  readonly computer: ComputerLabels & {
    readonly apps: readonly string[];
    /** The same five apps on the phone's row of icons, by the page tabs' short names. */
    readonly appsPhone: readonly string[];
    readonly switch: { readonly projects: string; readonly team: string };
    readonly projectsSide: { readonly stages: readonly Stage[]; readonly action: Link };
    readonly teamSide: { readonly text: string; readonly actions: readonly Link[] };
  };
  readonly tabs: readonly { readonly id: CollaborationSectionId; readonly label: string }[];
  readonly waysToWork: {
    readonly id: CollaborationSectionId;
    readonly heading: string;
    readonly packages: readonly {
      readonly duration: string;
      readonly title: string;
      readonly bestIf: string;
      readonly text: string;
    }[];
  };
  readonly ai: {
    readonly id: CollaborationSectionId;
    readonly heading: string;
    readonly intro: string;
    /** The caption under the system drawing. */
    readonly caption: string;
    /** The proof line under the caption; the three demo names link to the demos. */
    readonly proof: readonly ProofSegment[];
    /** Twelve items, shown in pairs. */
    readonly items: readonly Item[];
    readonly examples: { readonly label: string; readonly text: string };
    /** The S1e2 system drawing: its text alternative and every label it draws. */
    readonly drawing: {
      readonly title: string;
      readonly description: string;
      readonly group: string;
      readonly requests: DrawingBox;
      readonly voice: DrawingBox;
      readonly chatbot: DrawingBox;
      readonly workers: DrawingBox;
      readonly team: DrawingBox;
      readonly workflows: DrawingBox & { readonly rows: readonly string[] };
      readonly tools: DrawingBox & { readonly rows: readonly string[] };
      readonly aiLayer: DrawingBox & { readonly rows: readonly string[] };
      readonly database: DrawingBox & {
        readonly sourcesLabel: string;
        readonly sources: readonly string[];
        readonly status: string;
        readonly refresh: string;
        readonly parts: readonly Item[];
      };
      readonly lines: { readonly handsOver: string; readonly feeds: string; readonly answersFrom: string };
      /** The pulse's four example chips, seen only while a round plays; the first opens with a muted note. */
      readonly pulseChips: readonly { readonly note?: string; readonly text: string }[];
    };
  };
  readonly agentic: {
    readonly id: CollaborationSectionId;
    readonly heading: string;
    readonly links: readonly Link[];
    readonly rows: readonly Item[];
  };
  readonly data: { readonly id: CollaborationSectionId; readonly heading: string; readonly cards: readonly Item[] };
  readonly growth: { readonly id: CollaborationSectionId; readonly heading: string; readonly rows: readonly Item[] };
  readonly strategy: { readonly id: CollaborationSectionId; readonly heading: string; readonly rows: readonly Item[] };
  readonly workshops: {
    readonly id: CollaborationSectionId;
    readonly heading: string;
    readonly rows: readonly { readonly label: string; readonly text: string }[];
  };
  readonly workingStyle: { readonly heading: string; readonly blocks: readonly Item[] };
  readonly tools: {
    readonly id: CollaborationSectionId;
    readonly heading: string;
    readonly rows: readonly { readonly label: string; readonly text: string }[];
  };
  /** Words for assistive technology only. */
  readonly a11y: {
    /** The phone index sheet's close cell: a cross on screen, this name for screen readers (as on Experience). */
    readonly sheetClose: string;
  };
}

export const collaboration: CollaborationPage = {
  hero: {
    title: 'Work with me',
    lead: "Hire me for an audit, a build or a monthly retainer. I work alone or with Three Dots, depending on the size of the job. If you're hiring for a role on your team, I'm open to that too.",
    actions: [BOOK_A_CALL, EMAIL_ME],
  },
  computer: {
    title: 'Collaboration',
    pointer: 'Agent',
    apps: [
      'AI agents and automation',
      'Data and analytics',
      'Growth and measurement',
      'Strategy and advisory',
      'Workshops',
    ],
    appsPhone: ['AI and automation', 'Data', 'Growth', 'Strategy', 'Workshops'],
    switch: { projects: 'Projects', team: 'Join your team' },
    projectsSide: { stages: STAGES, action: BOOK_A_CALL },
    teamSide: {
      text: "Eight years at Google, independent since February 2025. If you're hiring for a role on your team, I'm open to it.",
      actions: [RESUME_PDF, BOOK_A_CALL],
    },
  },
  tabs: [
    { id: 'ways-to-work', label: 'Ways to work' },
    { id: 'ai-and-automation', label: 'AI and automation' },
    { id: 'agentic-engineering', label: 'Agentic engineering' },
    { id: 'data', label: 'Data' },
    { id: 'growth', label: 'Growth' },
    { id: 'strategy', label: 'Strategy' },
    { id: 'workshops', label: 'Workshops' },
    { id: 'tools', label: 'Tools' },
  ],
  waysToWork: {
    id: 'ways-to-work',
    heading: 'Ways to work',
    packages: [
      {
        duration: '1 to 2 weeks',
        title: 'Audit',
        bestIf: "Best if you don't know where the leaks are.",
        text: 'You get an audit of your measurement, data, reporting and manual work, a list of quick wins and a prioritized roadmap your team can run.',
      },
      {
        duration: '3 to 8 weeks',
        title: 'Build',
        bestIf: 'Best if you need a working system.',
        text: 'I build the tracking, pipelines, dashboards, agents or automations, document them and train your team.',
      },
      {
        duration: 'Monthly',
        title: 'Operate',
        bestIf: 'Best if you want someone watching performance and improving the system every month.',
        text: 'Monitoring, experiments, data quality, new automations.',
      },
    ],
  },
  ai: {
    id: 'ai-and-automation',
    heading: 'AI agents and automation',
    intro:
      'I set up agents and automations for the work your team repeats every day, and I connect your tools so data and work move between them.',
    caption:
      'Requests come in by phone, chat or your website. Agents and workflows do the work in your tools. Everything reads from and writes to one database, and the AI layer answers from your knowledge base and memory.',
    proof: [
      { type: 'strong', text: 'Recent client work:' },
      { type: 'text', text: ' ' },
      { type: 'link', text: 'Creative Health', href: PROJECT_LINKS['creative-health'] },
      { type: 'text', text: ', ' },
      { type: 'link', text: 'Campaign Health', href: PROJECT_LINKS['campaign-health'] },
      { type: 'text', text: ' and ' },
      { type: 'link', text: 'Geo Health', href: PROJECT_LINKS['geo-health'] },
      {
        type: 'text',
        text: ' for Google Ads, built on one database with an AI layer on top. The demos run on synthetic data. Sign in with ',
      },
      { type: 'ink', text: 'demo@three-dots.dev' },
      { type: 'text', text: '.' },
    ],
    items: [
      { title: 'Voice agents', text: 'Phone assistants that answer calls, book appointments and send follow-ups.' },
      {
        title: 'Chatbots',
        text: 'They talk with your customers on your site and in messaging apps, at any hour. They answer from your own knowledge and hand over to your team when a person should step in.',
      },
      {
        title: '24/7 AI workers',
        text: 'They do the work behind the conversation, around the clock and unprompted: sort intake, update the CRM, chase invoices, write the morning report and log every step for your team.',
      },
      {
        title: 'Cloud agents',
        text: 'Agents with their own computer in the cloud. They open your apps, browse the web and finish long tasks on a schedule or on request, with no laptop left running.',
      },
      {
        title: 'Agents where your team works',
        text: 'Ask and assign from Slack, Telegram, email or Linear, and get the answer or the finished work back in the same thread.',
      },
      {
        title: 'SOP and workflow automation',
        text: "Your standard procedures written down once and run by software on every case: no-code flows where they're enough, custom code built with coding agents where they're not.",
      },
      {
        title: 'A company operating system',
        text: 'Every tool you use connected, so work moves between them without copy and paste.',
      },
      {
        title: 'One database as the single source of truth',
        text: 'Customer, operational and financial data in one place, with one definition per metric.',
      },
      {
        title: 'An AI layer on top',
        text: 'A knowledge base and memory your agents and team can ask: curated documents, memory drawn from past work and conversations, and search across all your data.',
      },
      {
        title: 'Custom builds',
        text: 'Internal tools, portals and apps when nothing off the shelf fits. I build them fast with coding agents and hand them over with the code and the docs, so your team owns them.',
      },
      {
        title: 'Websites and online presence',
        text: 'A site redesign or a new site, plus the profiles and listings people check before they contact you.',
      },
      {
        title: 'AI and operations audit',
        text: 'Where AI would save time, where it would not, and what to build first.',
      },
    ],
    examples: {
      label: 'Examples of work it covers',
      text: 'Bookings and appointment reminders, intake forms, invoicing and payment follow-ups, lead replies, research and competitor monitoring, reporting, internal Q&A.',
    },
    drawing: {
      title: 'AI agents and automation: how one job moves',
      description:
        'Requests by phone, chat or your website reach a voice agent, a chatbot and AI workers. Workflows run your SOPs in your connected tools. Everything reads from and writes to one database. Its sources are your CRM, calendar, invoicing, ads, analytics and website. It is governed, tested and refreshed daily, and it has a semantic layer, a context layer and MCP. The database feeds the AI layer, the AI layer answers the agents, and the agents hand over to your team.',
      group: 'Agents',
      requests: { name: 'Requests', sub: ['Phone, chat and', 'your website'] },
      voice: { name: 'Voice agent', sub: ['Calls, bookings,', 'follow-ups'] },
      chatbot: { name: 'Chatbot', sub: ['Customers,', 'at any hour'] },
      workers: { name: 'AI workers', sub: ['Back-office jobs,', 'around the clock'] },
      team: { name: 'Your team', sub: ['Takes over what needs a person,', 'approves what goes out'] },
      workflows: {
        name: 'Workflows',
        sub: ['Your SOPs,', 'run by software'],
        rows: ['Intake and routing', 'Reminders and follow-ups', 'Reports and alerts'],
      },
      tools: {
        name: 'Your tools',
        sub: ['Connected, so data moves', 'without copy and paste'],
        rows: ['CRM and email', 'Calendar and bookings', 'Invoicing and payments'],
      },
      aiLayer: {
        name: 'AI layer',
        sub: ['RAG, vector search or a', 'managed memory service'],
        rows: ['Curated knowledge', 'Extracted memory', 'Search across your data'],
      },
      database: {
        name: 'One database',
        sub: ['Customer, operational', 'and financial data'],
        sourcesLabel: 'Sources',
        sources: ['CRM', 'Calendar', 'Invoicing', 'Ads', 'Analytics', 'Website'],
        status: 'Governed, tested, refreshed daily',
        refresh: 'Daily refresh',
        parts: [
          { title: 'Semantic layer', text: 'Metrics defined once' },
          { title: 'Context layer', text: 'Your business, encoded' },
          { title: 'MCP', text: 'The open door for AI tools' },
        ],
      },
      lines: { handsOver: 'hands over', feeds: 'feeds', answersFrom: 'answers from' },
      pulseChips: [
        { note: 'Example:', text: 'a booking call' },
        { text: 'Booking added' },
        { text: "Caller's last visit found" },
        { text: 'Follow-up ready to approve' },
      ],
    },
  },
  agentic: {
    id: 'agentic-engineering',
    heading: 'Agentic setups for teams',
    links: [
      { label: 'See Agent Triforge', href: PROJECT_LINKS['agent-triforge'] },
      { label: 'See Agent Blueprint', href: PROJECT_LINKS['agent-blueprint'] },
    ],
    rows: [
      {
        title: 'Coding agents and agent environments',
        text: 'Claude Code, Codex, Cursor, OpenCode, Pi, Devin, Hermes and the other coding agents, plus the environments that run several side by side, set up on your codebase with the rules, skills and reviews your team needs and whichever tools fit it best (Agent Blueprint, Agent Triforge and my PM Operating System are examples).',
      },
      {
        title: 'Personal and autonomous agents',
        text: 'An agent of your own, on your machine or a private server. It works across your notes, calendar, files and chats and takes on the legwork: research, competitor tracking, briefings, follow-ups, any workflow you hand it.',
      },
      {
        title: 'Cloud agent setups',
        text: 'Agents that keep working with your laptop closed: on cloud computers and sandboxes, started on a schedule or from Slack, Linear or Telegram, with the result waiting as a pull request or a message.',
      },
      {
        title: 'Agent memory and knowledge',
        text: 'Memory that keeps agents grounded in your context: curated knowledge bases, memory extracted from conversations, decision logs, knowledge graphs and hybrid search, built on Honcho, Mem0, Supermemory, Cognee, pgvector and similar.',
      },
      {
        title: 'Skills and MCP servers',
        text: 'Your systems and know-how packaged as skills and MCP servers, so every agent your team uses can read and act on them, with the right permissions.',
      },
      {
        title: 'AI enablement and guardrails',
        text: 'Which tools your team uses and how, the rules they follow, and the evals and reviews that check the output before it ships.',
      },
    ],
  },
  data: {
    id: 'data',
    heading: 'Data and analytics',
    cards: [
      {
        title: 'Performance analytics daily engine',
        text: 'Automated pipelines, KPI scorecards, alerts, funnel and cohort dashboards. It refreshes every morning, so the whole team starts the day from the same numbers, with nothing pulled by hand.',
      },
      {
        title: 'Cloud data platform and BI',
        text: 'Marketing and product data in one warehouse on the cloud you already run: BigQuery on Google Cloud, Athena on AWS, or Snowflake. Every report and dashboard reads from it.',
      },
      {
        title: 'AI-narrated reporting',
        text: 'Weekly briefs written from your data, with anomaly alerts. Your team can also ask the data questions in plain language and get the answer with the numbers and the query behind it.',
      },
    ],
  },
  growth: {
    id: 'growth',
    heading: 'Growth and measurement',
    rows: [
      {
        title: 'Measurement and attribution',
        text: 'GA4, product analytics and MMPs set up so every conversion is counted once and credited to the right channel.',
      },
      {
        title: 'Privacy-safe measurement',
        text: 'SKAN and AdAttributionKit on iOS, Consent Mode and DMA consent in the EU, server-side tagging and conversion APIs, so conversions are still measured when cookies and device IDs are missing.',
      },
      {
        title: 'Paid acquisition and growth architecture',
        text: 'Google, Meta, TikTok and Apple Ads for apps, games and e-commerce: value-based bidding, pLTV, budget across channels.',
      },
      { title: 'Performance audit and turnaround', text: 'A 30/60/90-day recovery plan for spend that underperforms.' },
      {
        title: 'Spend optimization and change-history forensics',
        text: 'Where the budget leaks, and which account changes moved the numbers.',
      },
      { title: 'Experimentation and incrementality', text: 'Lift and geo tests that show what each channel adds.' },
      {
        title: 'Launch and market expansion',
        text: 'Soft-launch KPIs, launch campaigns and localization for new apps, products and markets.',
      },
      {
        title: 'Creative strategy and production',
        text: 'Concepts from campaign data, testing, fatigue dashboards and AI-assisted production.',
      },
      {
        title: 'Campaign health monitoring',
        text: 'Daily health checks on creatives, campaigns and geos, with an AI layer that says what changed and what to fix.',
      },
    ],
  },
  strategy: {
    id: 'strategy',
    heading: 'Strategy and advisory',
    rows: [
      {
        title: 'Platform partnership strategy',
        text: 'Preparing for planning, incentives and negotiations with Google and Meta.',
      },
      {
        title: 'Apps and gaming vertical development',
        text: 'Building a gaming or apps vertical inside a sales org, ad network or platform.',
      },
      {
        title: 'C-level and investment advisory',
        text: 'Unit economics, margin scenarios, moving from ROAS to profit bidding.',
      },
    ],
  },
  workshops: {
    id: 'workshops',
    heading: 'Workshops',
    rows: [
      { label: 'Formats', text: '90 minutes, half a day, one or two days' },
      {
        label: 'Topics',
        text: 'Measurement and attribution, paid growth across channels, experimentation and incrementality, warehouses and dashboards that lead to decisions, AI for analytics, coding agents for engineering teams, agents and automation for operations, AI strategy for leadership teams.',
      },
    ],
  },
  workingStyle: {
    heading: 'Working style',
    blocks: [
      { title: 'Outcome first', text: 'Every deliverable ties to a decision or a measurable change.' },
      { title: 'Written down', text: 'Definitions and assumptions are documented.' },
      { title: 'Yours to run', text: 'Frameworks and templates your team can use without me.' },
    ],
  },
  tools: {
    id: 'tools',
    heading: 'Tools I build with',
    rows: [
      { label: 'Data and BI', text: 'SQL, Python, BigQuery, Snowflake, AWS Athena, Postgres, Looker, Data Studio' },
      {
        label: 'Measurement',
        text: 'GA4, Firebase, Adjust, AppsFlyer, SKAN and AdAttributionKit, Amplitude, PostHog',
      },
      { label: 'Paid media', text: 'Google Ads, Meta Ads, TikTok Ads, Apple Ads' },
      {
        label: 'Coding agents',
        text: 'Claude Code, Codex, Cursor, Antigravity, OpenCode, Amp, Factory Droid, Pi, Kimi Code CLI, Grok Build',
      },
      { label: 'Agent environments', text: 'T3 Code, Orca, Herdr, Paseo, Emdash, Paradev, OpenHands, Warp' },
      {
        label: 'Agent frameworks and SDKs',
        text: 'Gemini Enterprise Agent Platform, Gemini Managed Agents API, Google ADK, Claude Agent SDK, Claude Managed Agents, OpenAI Agents SDK, OpenAI Agents API, Vercel AI SDK, Vercel eve, LangChain, LangGraph, CrewAI',
      },
      {
        label: 'Personal and cloud agents',
        text: 'Hermes Agent, OpenClaw, Grok Bot, Manus, Devin, Claude Code cloud sessions, Cursor cloud agents, custom agents and bots for Slack, Telegram and the web',
      },
      {
        label: 'Memory and retrieval',
        text: 'Honcho, Mem0, Supermemory, Cognee, GBrain, pgvector, Pinecone, Qdrant, Weaviate, BigQuery vector search',
      },
      { label: 'Automation', text: 'n8n, Make, Zapier, Gumloop' },
      {
        label: 'Generative media',
        text: 'Higgsfield, Runway, Kling, Seedance, Veo, Nano Banana, GPT Image, Mage, Kie.ai, fal.ai, ElevenLabs, Fish Audio, HeyGen, Artlist, HyperFrames, Remotion',
      },
      {
        label: 'Cloud and infrastructure',
        text: 'Google Cloud, AWS, Vercel, Railway, Supabase, Convex, Orgo.ai, Daytona, Tailscale',
      },
    ],
  },
  a11y: { sheetClose: 'Close' },
};
