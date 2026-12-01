/**
 * Home page copy, sections 2 to 9 of the signed-off Home board (A, close C2 on g2, wallpaper W8). The nav, the
 * "Ask your AI about me" toolbar, the close ("working on.") and the footer are shared and live in shell.ts.
 * Where COPY-DECK's round 1 Home section differs from the board, the board's text is used.
 */
import { BOOK_A_CALL } from './contact';
import { PROJECT_LINKS, type ProjectSlug } from './projects';
import { LINKS } from './shell';
import type { ComputerLabels, Item, Link, RichText, Stage } from './types';

export const RESUME_PDF: Link = { label: 'Resume (PDF)', href: LINKS.resume };

export interface HomeWorkItem {
  readonly slug: ProjectSlug;
  readonly name: string;
  readonly text: string;
  readonly link: Link;
}

export interface HomePage {
  readonly hero: {
    readonly title: string;
    readonly sentence: string;
    readonly primary: Link;
    readonly secondary: Link;
    /** The line under the toolbar. */
    readonly note: string;
  };
  /** The hero workstation: icon labels down the left and right edges, the PDF beside the first column. */
  readonly workstation: Omit<ComputerLabels, 'clockCity'> & {
    readonly leftIcons: readonly string[];
    readonly file: string;
    readonly rightIcons: readonly string[];
  };
  /** A \n in a cell's line, and in the Ask intro, is the desktop board's line break; the phone wraps freely. */
  readonly now: { readonly heading: string; readonly paragraph: string; readonly cells: readonly Item[] };
  readonly ask: {
    readonly heading: string;
    readonly intro: string;
    readonly suggestions: readonly string[];
    readonly window: {
      readonly title: string;
      readonly placeholder: string;
      readonly submit: string;
      /** The drawn example, shown until the visitor asks. */
      readonly example: {
        readonly tag: string;
        readonly question: string;
        readonly answer: RichText;
        readonly source: string;
      };
    };
    /**
     * The lines Ask shows while it works and when it cannot answer (drafts shown to the owner, not approved yet).
     * `busy` carries the seconds the limiter names in place of {n}; `busySoon` is for a refusal that names none.
     */
    readonly states: {
      readonly working: string;
      readonly failed: string;
      readonly timeout: string;
      readonly busy: string;
      readonly busySoon: string;
      readonly offline: string;
      readonly unavailable: string;
    };
    /**
     * The one line under the Ask window: where the question goes, with a link to the privacy policy (legal
     * proposal, section 2; drafted, for the owner's approval).
     */
    readonly notice: RichText;
  };
  readonly work: {
    readonly heading: string;
    readonly note: string;
    readonly all: Link;
    readonly groups: readonly {
      readonly title: string;
      /** A second head line (the Health demos' sign-in), or null. */
      readonly subtitle: string | null;
      readonly items: readonly HomeWorkItem[];
    }[];
    /** The my-system.dbenger.com screenshot under "How I work", with the link under it (ruling 140e). */
    readonly screenshot: { readonly url: string; readonly link: { readonly label: string; readonly href: string } };
  };
  readonly career: {
    readonly heading: string;
    readonly all: Link;
    readonly columns: { readonly role: string; readonly city: string; readonly years: string };
    readonly rows: readonly {
      readonly title: string;
      readonly team: string;
      readonly city: string;
      readonly years: string;
      /** The Experience row this line stands for, or null for "Earlier". */
      readonly slug: string | null;
    }[];
  };
  readonly services: {
    readonly heading: string;
    readonly all: Link;
    readonly groups: readonly { readonly title: string; readonly lines: readonly string[] }[];
  };
  readonly method: { readonly heading: string; readonly stages: readonly Stage[] };
}

const item = (slug: ProjectSlug, name: string, text: string, label: string): HomeWorkItem => ({
  slug,
  name,
  text,
  link: { label, href: PROJECT_LINKS[slug] },
});

/** The three stages as Home, the Collaboration hero window and the Collaboration close name them. */
export const STAGES: readonly Stage[] = [
  {
    duration: '1 to 2 weeks',
    title: 'Audit',
    text: 'I find where time, money or data leaks, and you get a prioritized list of fixes.',
  },
  {
    duration: '3 to 8 weeks',
    title: 'Build',
    text: 'I build the system: agents, pipelines, dashboards, automations, documented and handed over.',
  },
  { duration: 'Monthly', title: 'Operate', text: 'I run and improve it with your team every month.' },
];

export const home: HomePage = {
  hero: {
    title: 'Dominik Benger',
    sentence:
      'Product, analytics and AI. I build agents, data products and automation, from the growth team to the back office.',
    primary: BOOK_A_CALL,
    secondary: RESUME_PDF,
    note: 'Or ask my resume a question below.',
  },
  workstation: {
    title: 'Projects',
    pointer: 'Agent',
    leftIcons: ['Agent Blueprint', 'Agent Triforge', 'PM Operating System', 'Ask'],
    file: 'Resume.pdf',
    rightIcons: ['My System', 'Creative Health', 'Campaign Health', 'Geo Health'],
  },
  now: {
    heading: 'What I do now',
    paragraph:
      "Since February 2025 I've worked independently on product, analytics, AI, growth and marketing. I design and build agent systems, data products and automation. I also work on user acquisition for apps, games and e-commerce, set up marketing measurement, run experiments and advise on growth strategy.",
    cells: [
      { title: '8 years at Google', text: 'Dublin, Hamburg and Amsterdam,\n2017 to 2025.' },
      { title: 'Remote', text: 'Working with teams across Europe.' },
      { title: 'Growth and code', text: 'I work on user acquisition and build\nthe tools that measure it.' },
      { title: 'Agent systems', text: 'Agents that run a whole process\nend to end, on your data.' },
      { title: 'Data products', text: 'Pipelines, warehouses and dashboards\nyour team can run.' },
      { title: 'Automation', text: 'AI that handles the work\nyour team repeats every day.' },
    ],
  },
  ask: {
    heading: 'Ask about my experience',
    intro: 'Type a question or pick one.\nAnswers come from my resume\nand project notes.',
    suggestions: [
      'Which AI agents have you shipped?',
      'What did you do at Google?',
      'Can you help with app measurement?',
    ],
    window: {
      title: 'Ask',
      placeholder: 'What did you build at Google?',
      submit: 'Ask',
      example: {
        tag: 'Example',
        question: 'What did you build at Google?',
        answer: [
          {
            type: 'text',
            text: 'A BI platform with 3,000+ daily or weekly internal users, and app-reporting-pack, which Google published at ',
          },
          {
            type: 'link',
            text: 'github.com/google/app-reporting-pack',
            href: 'https://github.com/google/app-reporting-pack',
          },
          { type: 'text', text: '. Both are from my Google years, 2017 to 2025.' },
        ],
        source: 'From my resume and the Experience page',
      },
    },
    states: {
      working: 'Checking my resume…',
      failed: "Couldn't answer that just now. Your question is still here.",
      timeout: 'That took too long. Your question is still here, so try again.',
      busy: 'Too many questions right now. Try again in {n} seconds.',
      busySoon: 'Too many questions right now. Try again in a minute.',
      offline: "You're offline. Reconnect and try again.",
      unavailable: "The AI isn't available right now. Try again later, or email domi@dbenger.com.",
    },
    notice: [
      { type: 'text', text: "What you type goes to Google's Gemini API to write the answer. Nothing is saved on this site. " },
      { type: 'link', text: 'Privacy policy', href: '/privacy#ai-features' },
    ],
  },
  work: {
    heading: 'Things I built',
    note: 'Every project links to the live site or its code.',
    all: { label: 'See all projects', href: '/projects' },
    groups: [
      {
        title: 'Agent systems',
        subtitle: null,
        items: [
          item(
            'agent-blueprint',
            'Agent Blueprint',
            'Runs coding agents from idea to a reviewed, tested pull request.',
            'Live site',
          ),
          item(
            'agent-triforge',
            'Agent Triforge',
            'Eight coding CLIs working as one team, with cross-review before merge.',
            'Live site',
          ),
          item('pm-operating-system', 'PM Operating System', '32 skills and an MCP server for product work.', 'Docs'),
        ],
      },
      {
        title: 'Google Ads health',
        subtitle: 'Sign in with demo@three-dots.dev',
        items: [
          item(
            'creative-health',
            'Creative Health',
            'Every ad creative scored, given a verdict and its next move by AI.',
            'Live demo',
          ),
          item(
            'campaign-health',
            'Campaign Health',
            "Each campaign's true performance against target, and its next move by AI.",
            'Live demo',
          ),
          item(
            'geo-health',
            'Geo Health',
            'Which markets to scale, hold or cut, judged by AI on matured cohorts.',
            'Live demo',
          ),
        ],
      },
      {
        title: 'Apps and tools',
        subtitle: null,
        items: [
          item(
            'concept-sandbox',
            'Concept Sandbox',
            'Turns rough notes into a product spec and a prototype.',
            'Live site',
          ),
          item(
            'pmax-performance-pack',
            'pMax Performance Pack',
            'All of Performance Max reporting, plus cohort CPA and ROAS.',
            'Code on GitHub',
          ),
          item(
            'awesome-agents-and-apps',
            'Awesome Agents & Apps',
            'AI agents and apps for business problems, in every major framework.',
            'Code on GitHub',
          ),
        ],
      },
      {
        title: 'How I work',
        subtitle: null,
        items: [item('my-system', 'My System', 'How my agentic system works.', 'Live site')],
      },
    ],
    screenshot: {
      url: 'my-system.dbenger.com',
      link: { label: 'See My System', href: PROJECT_LINKS['my-system'] },
    },
  },
  career: {
    heading: 'Before this, Google',
    all: { label: 'Full experience', href: '/experience' },
    columns: { role: 'Role', city: 'City', years: 'Years' },
    rows: [
      {
        title: 'Senior Analytical Lead',
        team: 'Large Customer Sales, Northern Europe',
        city: 'Amsterdam',
        years: '2021 to 2025',
        slug: 'senior-analytical-lead',
      },
      {
        title: 'Technical Apps Lead',
        team: 'EMEA International Growth Team',
        city: 'Hamburg',
        years: '2018 to 2021',
        slug: 'technical-apps-lead',
      },
      {
        title: 'Account Manager',
        team: 'Google Marketing Solutions, SMB Ad Sales',
        city: 'Dublin',
        years: '2017 to 2018',
        slug: 'account-manager',
      },
      {
        title: 'Analytical Consultant Intern',
        team: 'Google',
        city: 'Zagreb',
        years: '2017',
        slug: 'analytical-consultant-intern',
      },
      { title: 'Earlier', team: 'Q Agency, L’Oréal, Henkel', city: 'Zagreb', years: '2014 to 2016', slug: null },
    ],
  },
  services: {
    heading: 'What you can hire me for',
    all: { label: 'How we can work together', href: '/collaboration' },
    groups: [
      {
        title: 'AI agents and automation',
        lines: ['Cloud agents', 'Voice and chat agents', 'Workflow automation', 'One database'],
      },
      { title: 'Data and analytics', lines: ['Performance engine', 'BigQuery and BI', 'AI-narrated reports'] },
      {
        title: 'Growth and measurement',
        lines: ['App measurement', 'Paid acquisition', 'Incrementality', 'UA creative'],
      },
      { title: 'Strategy and advisory', lines: ['Platform partnerships', 'Unit economics'] },
      { title: 'Workshops', lines: ['90 minutes to two days', 'AI strategy', 'Coding agents', 'AI for analytics'] },
    ],
  },
  method: { heading: 'Audit, build, operate', stages: STAGES },
};
