/**
 * Every visible string of the shared shell: the header, the phone menu, the footer, the "Ask your AI about me"
 * toolbar, the close at the end of each page and the hero computer's title bar. Words come from the signed-off boards
 * and the copy deck; facts (addresses, links) from FACTS.md. Strings marked "drafted" are new wording that the owner
 * approves; the rest are copied from a board.
 */
import { BLOG_FEED, SITE_NAME, type LegalRoute, type RoutePath } from '../lib/seo';
import { BOOK_A_CALL, CHANNELS, EMAIL as EMAIL_ADDRESS, EMAIL_ME } from './contact';

/** Contact addresses: the channels Contact lists (contact.ts), plus the shell's own LinkedIn spelling, the resume and
 * the feed. */
export const LINKS = {
  booking: CHANNELS.call.href,
  email: CHANNELS.email.href,
  emailAddress: EMAIL_ADDRESS,
  linkedin: 'https://www.linkedin.com/in/dombenger',
  github: CHANNELS.github.href,
  resume: '/resume/Dominik_Benger_Resume.pdf',
  feed: BLOG_FEED.path,
} as const;

export const NAME = SITE_NAME;

/** The five pages, in the header's and the footer's order. Home has no link of its own: the lockup is it. */
export const PAGES: { label: string; href: Exclude<RoutePath, '/'> }[] = [
  { label: 'Experience', href: '/experience' },
  { label: 'Projects', href: '/projects' },
  { label: 'Collaboration', href: '/collaboration' },
  { label: 'Blog', href: '/blog' },
  { label: 'Contact', href: '/contact' },
];

export const HEADER = {
  bookCall: 'Book a call',
  /** drafted: the navigation landmark's name */
  navLabel: 'Main',
  /** drafted: the phone menu button's name */
  menu: 'Menu',
  /** drafted: the skip link */
  skip: 'Skip to content',
};

/** The line under Ask's field and the agenda goal as a visitor nears their 500 characters (ruling 132b). */
export const CHARS_LEFT = { one: '1 character left', many: '{n} characters left' } as const;

/** The phone menu's foot: the address and the resume (ruling 116a), then LinkedIn and GitHub (ruling 139i), in the
 * words the footer uses. The contact links carry their marks. */
export const PHONE_MENU: { foot: { label: string; href: string; mark?: ContactMark }[] } = {
  foot: [
    { label: LINKS.emailAddress, href: LINKS.email, mark: 'gmail' },
    { label: 'Resume (PDF)', href: LINKS.resume },
    { label: 'LinkedIn', href: LINKS.linkedin, mark: 'linkedin' },
    { label: 'GitHub', href: LINKS.github, mark: 'github' },
  ],
};

/** The footer's contact column, with the mark drawn before each word. */
export const FOOTER_CONTACT = [
  { label: 'domi@dbenger.com', href: LINKS.email, mark: 'gmail' },
  { label: 'Book a call', href: LINKS.booking, mark: 'calendar' },
  { label: 'LinkedIn', href: LINKS.linkedin, mark: 'linkedin' },
  { label: 'GitHub', href: LINKS.github, mark: 'github' },
  { label: 'Resume (PDF)', href: LINKS.resume, mark: 'resume' },
] as const;

/** Elsewhere (ruling 103), in its order. */
export const FOOTER_ELSEWHERE = [
  { label: 'three-dots.dev', href: 'https://three-dots.dev' },
  { label: 'My System', href: 'https://my-system.dbenger.com' },
  { label: 'Agent Blueprint', href: 'https://agent-blueprint.dbenger.com' },
  { label: 'Agent Triforge', href: 'https://agent-triforge.dbenger.com' },
  { label: 'PM Operating System', href: 'https://ninety2ua.github.io/pm-operating-system/' },
];

export const FOOTER = {
  line: 'Product, analytics and AI.',
  pages: 'Pages',
  contact: 'Contact',
  elsewhere: 'Elsewhere',
  feed: 'RSS feed',
  copyright: '© 2026 Dominik Benger',
  /** drafted: the footer landmark's columns as a navigation */
  navLabel: 'Footer',
  /** drafted: the name of the legal links' navigation in the bottom row */
  legalLabel: 'Legal',
};

/** The footer's bottom row, after the copyright, on every page (legal proposal, section 2). */
export const FOOTER_LEGAL: { label: string; href: LegalRoute }[] = [
  { label: 'Legal notice', href: '/legal' },
  { label: 'Privacy policy', href: '/privacy' },
  { label: 'Cookie policy', href: '/cookies' },
];

export type ContactMark = 'gmail' | 'calendar' | 'linkedin' | 'github';

/**
 * The icon strip in the close: four cells, named as one group. Each tooltip names the channel; the calendar's is the
 * design file's "Book a 30-minute call" (the call length is approved Contact copy and recorded in FACTS.md).
 */
export const CONTACT_CELLS: { mark: ContactMark; href: string; label: string; tip: string }[] = [
  { mark: 'gmail', href: LINKS.email, label: 'Email domi@dbenger.com', tip: 'domi@dbenger.com' },
  { mark: 'calendar', href: LINKS.booking, label: 'Book a 30-minute call on Google Calendar', tip: 'Book a 30-minute call' },
  { mark: 'linkedin', href: LINKS.linkedin, label: 'LinkedIn', tip: 'LinkedIn' },
  { mark: 'github', href: LINKS.github, label: 'GitHub', tip: 'GitHub' },
];

/** The header's marks, before "Book a call", which stands for the calendar (ruling 139i). */
export const HEADER_CELLS = CONTACT_CELLS.filter((cell) => cell.mark !== 'calendar');

type CloseButton = { label: string; href: string };
const BOOK: CloseButton = BOOK_A_CALL;
const EMAIL: CloseButton = EMAIL_ME;
const RESUME: CloseButton = { label: 'Resume (PDF)', href: LINKS.resume };

/**
 * The close (design inventory 1.4): the same small lead, each page's typed words and buttons. It never names a city.
 * The legal pages have none: no close word is recorded for them (ruling 114 names six pages), so they end on their
 * text.
 */
export const CLOSE = {
  lead: "Tell me what you're",
  /** the icon strip's group name, and the header marks', for screen readers only */
  stripLabel: 'Contact me',
  /** the Agent pointer's tag */
  agent: 'Agent',
  pages: {
    '/': { words: 'working on.', buttons: [BOOK, EMAIL] },
    '/collaboration': { words: 'hiring for.', buttons: [BOOK, EMAIL] },
    '/experience': { words: 'looking for.', buttons: [BOOK, RESUME] },
    '/projects': { words: 'building.', buttons: [BOOK, EMAIL] },
    '/blog': { words: 'thinking.', buttons: [BOOK, EMAIL] },
    '/contact': { words: 'looking for.', buttons: [] },
  } satisfies Record<Exclude<RoutePath, LegalRoute>, { words: string; buttons: CloseButton[] }>,
};

/** The hero computer's title bar: the page's name, and a clock with the time alone. */
export const COMPUTER = {
  labels: {
    '/experience': 'Experience',
    '/projects': 'Projects',
    '/collaboration': 'Collaboration',
    '/contact': 'Contact',
    '/blog': 'Blog',
  } satisfies Record<Exclude<RoutePath, '/' | LegalRoute>, string>,
};

/** The "Ask your AI about me" toolbar. */
export const ASK_AI = {
  label: 'Ask your AI about me',
  /** the label in place while the copy holds (options board 7OI-0) */
  copied: 'Prompt copied',
  /** drafted: the copy cell's name and tooltip */
  copy: 'Copy a prompt for any AI',
  /** drafted: the hover tip of each assistant's cell */
  tip: (name: string) => `Ask ${name}`,
  /** drafted: the accessible name of each assistant's cell */
  link: (name: string) => `Ask ${name} about ${NAME} (opens in a new tab)`,
  /** drafted: Gemini cannot take a question in its address, so its cell copies the prompt first */
  gemini: 'Copy the prompt and ask Gemini (opens in a new tab)',
  /** drafted (three-dots.dev's wording): the browser refused the clipboard */
  blocked: 'Your browser blocked copying. The prompt is selected below: copy it from there.',
  /** drafted (three-dots.dev's wording): the field that shows the prompt when copying was blocked */
  field: 'Prompt for your AI assistant',
  /**
   * drafted: what the visitor's assistant is asked, pointing at llms.txt and the page's Markdown copy. One prompt
   * serves the links and the copy, so it asks a complete question.
   */
  prompt: (site: string, markdown: string) =>
    `I'm looking at dbenger.com, the site of ${NAME}. Read ${site}/llms.txt and this page as Markdown: ` +
    `${markdown}. Then tell me, from those pages only, who he is, what he works on now and how I could work with him.`,
};
