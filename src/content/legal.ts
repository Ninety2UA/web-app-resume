/**
 * The legal pages: the legal notice (/legal), the privacy policy (/privacy) and the cookie policy (/cookies), from the
 * legal proposal's outlines (design workspace research/legal/PROPOSAL.md, sections 3.1 to 3.3) with the owner's
 * answers applied (rulings 112c, 112d, 115, 116 and 117): English, first person, a short version first; no postal
 * address, no VAT ID, no data protection authority named; no analytics section and no analytics rows while no
 * analytics tool runs; nothing stored on the visitor's device (the logo intro keeps no flag); functions in Vercel's
 * region in Ireland; the Gemini API on the paid tier; Resend sending from Ireland and storing in the US; the mailbox on
 * Google Workspace; contact messages kept 12 months after the last one unless work follows.
 *
 * NOT CHECKED BY A LAWYER. This text is drafted for the owner and has not been checked by a lawyer or a legal-text
 * generator. He has the final text checked before launch (his open decision). The pages carry no visible note
 * about it.
 *
 * Every data statement was checked against the code that does it: src/pages/api/contact.ts, src/pages/api/ai/*,
 * src/pages/api/mcp.ts, src/lib/rate-limit.ts, src/lib/ai/*, src/lib/ask-your-ai.ts and vercel.json. When one of
 * them changes, the matching sentence here changes with it, and so do the date and "What changed".
 */
import type { LegalRoute } from '../lib/seo';
import { EMAIL } from './contact';
import type { RichText, Segment } from './types';

/** One part of a section's text. A service is one entry under "Services that receive data": a name and its facts. */
export type LegalBlock =
  | { readonly type: 'paragraph'; readonly text: RichText }
  | { readonly type: 'list'; readonly items: readonly RichText[] }
  | { readonly type: 'service'; readonly name: string; readonly facts: readonly RichText[] };

/** A section under its own heading; the id is its address on the page (/privacy#ai-features). */
export interface LegalSection {
  readonly id: string;
  readonly heading: string;
  readonly blocks: readonly LegalBlock[];
}

export interface LegalPage {
  readonly route: LegalRoute;
  readonly title: string;
  /** The line under the title. */
  readonly dek: string;
  readonly sections: readonly LegalSection[];
  /** "What changed", newest first, each item starting with its date. */
  readonly changes: readonly RichText[];
}

/**
 * Inline text written the short way: [words](address) is a link and **words** is strong; everything else is text.
 * Only these two marks are read, so the copy stays readable here.
 */
function rich(source: string): RichText {
  const out: Segment[] = [];
  const mark = /\[([^\]]+)\]\(([^)]+)\)|\*\*([^*]+)\*\*/g;
  let at = 0;
  for (const found of source.matchAll(mark)) {
    if (found.index > at) out.push({ type: 'text', text: source.slice(at, found.index) });
    if (found[1] !== undefined) out.push({ type: 'link', text: found[1], href: found[2] });
    else out.push({ type: 'strong', text: found[3] });
    at = found.index + found[0].length;
  }
  if (at < source.length) out.push({ type: 'text', text: source.slice(at) });
  return out;
}

const p = (source: string): LegalBlock => ({ type: 'paragraph', text: rich(source) });
const list = (...items: string[]): LegalBlock => ({ type: 'list', items: items.map(rich) });
const service = (name: string, ...facts: string[]): LegalBlock => ({ type: 'service', name, facts: facts.map(rich) });

const MAIL = `[${EMAIL}](mailto:${EMAIL})`;

/** What the three pages share: the date at the top and the list at the end. */
export const LEGAL = {
  updated: { label: 'Last updated', date: '28 November 2026', iso: '2026-11-28' },
  changes: { id: 'what-changed', heading: 'What changed' },
  /** the first item of every page's "What changed" */
  firstVersion: '28 November 2026: First version.',
} as const;

const notice: LegalPage = {
  route: '/legal',
  title: 'Legal notice',
  dek: 'Who runs this site, how to reach me, and what the AI answers on it are.',
  sections: [
    {
      id: 'short-version',
      heading: 'The short version',
      blocks: [
        p(`dbenger.com is my personal site. I run it on my own as an independent consultant, with no company behind it. You can reach me at ${MAIL}.`),
        p('How the site handles what you type and send is in the [privacy policy](/privacy) and the [cookie policy](/cookies).'),
      ],
    },
    {
      id: 'who-runs-this-site',
      heading: 'Who runs this site',
      blocks: [
        p('I do: Dominik Benger, working as an independent consultant in product, analytics and AI. No company is registered behind dbenger.com.'),
        p('The site shows my work and how to work with me. It sells nothing and takes no orders.'),
      ],
    },
    {
      id: 'contact',
      heading: 'Contact',
      blocks: [list(`Email: ${MAIL}`, 'The form under [Send a Message](/contact#send-a-message) on the Contact page')],
    },
    {
      id: 'responsible-for-the-content',
      heading: 'Responsible for the content',
      blocks: [
        p('I am responsible for everything published on dbenger.com, the articles on the [Blog](/blog) included. You reach me at the same address.'),
      ],
    },
    {
      id: 'about-the-ai-answers',
      heading: 'About the AI answers',
      blocks: [
        p(
          "Three features on this site write text with Google's Gemini model, from a fixed profile of my work: [Ask about my experience](/#ask) on the Home page, and the message drafter in [Send a Message](/contact#send-a-message) and [Build a Call Agenda](/contact#call-agenda) on the Contact page.",
        ),
        p(
          'What they write can be wrong or incomplete, and it is not an offer or a commitment from me. The [Experience page](/experience) and my [resume](/resume/Dominik_Benger_Resume.pdf) are the record of my work.',
        ),
        p('What happens to the text you type into them is in the [privacy policy](/privacy#ai-features).'),
      ],
    },
    {
      id: 'content-and-links',
      heading: 'Content and links',
      blocks: [
        p('Text, images and code on this site are mine unless marked otherwise. Names and logos of companies and tools belong to their owners.'),
        p('Links lead to sites other people run. I do not control what they say, and their own terms and policies apply there.'),
      ],
    },
    {
      id: 'working-together',
      heading: 'Working together',
      blocks: [
        p('Every engagement runs on a written proposal or contract agreed for that project. Nothing on this site is an offer to contract.'),
      ],
    },
  ],
  changes: [rich(LEGAL.firstVersion)],
};

const privacy: LegalPage = {
  route: '/privacy',
  title: 'Privacy policy',
  dek: 'What happens to what you type and send on this site, feature by feature.',
  sections: [
    {
      id: 'short-version',
      heading: 'The short version',
      blocks: [
        list(
          'There are no accounts, no tracking and no cookies on this site.',
          "What you type into the AI features goes to Google's Gemini API to write the answer. It is not kept on this site.",
          'Messages you send with the contact form reach me by email through Resend.',
          `You can ask what I hold about you, and have it deleted, at ${MAIL}.`,
        ),
      ],
    },
    {
      id: 'who-is-responsible',
      heading: 'Who is responsible',
      blocks: [
        p(`I am: Dominik Benger, a private individual working as an independent consultant, with no company. Write to me at ${MAIL}.`),
        p('I have not appointed a data protection officer, and none is required.'),
      ],
    },
    {
      id: 'what-this-policy-covers',
      heading: 'What this policy covers',
      blocks: [p('dbenger.com and its pages. The project sites linked under Elsewhere in the footer, and three-dots.dev, are separate sites.')],
    },
    {
      id: 'visiting-the-site',
      heading: 'Visiting the site',
      blocks: [
        p(
          '[Vercel](#services) hosts the site and handles every request: your IP address, your browser, the page you ask for, the time and the page you came from. It needs them to deliver the pages and keep the site safe. The site\'s runtime logs on Vercel are kept for up to one day.',
        ),
        p(
          "To stop abuse, the site's server also keeps your IP address in its working memory to count your requests: three contact messages an hour, a shared allowance for the AI features, and a limit on the site's interface for AI agents. It is never written to storage, nothing else is attached to it, and it is gone when that server instance stops.",
        ),
        p("The site's own error logs never contain what you typed."),
        p('Legal basis: my legitimate interest in running a site that works and stays safe (GDPR Article 6(1)(f)).'),
      ],
    },
    {
      id: 'ai-features',
      heading: 'The AI features',
      blocks: [
        p("Three features send what you type to Google's Gemini API:"),
        list(
          '**Ask about my experience** on the [Home page](/#ask): your question, up to 500 characters.',
          '**Draft my message** in the [contact form](/contact#send-a-message): your notes (up to 5,000 characters), the tone you chose, and the topic and your name if you filled them in.',
          '**Build a Call Agenda** on the [Contact page](/contact#call-agenda): your goal for the call, up to 500 characters.',
        ),
        p(
          "The site's server sends your text to Google together with a fixed profile of my work, and the answer comes straight back to your screen. Google receives the text but not your IP address, because the call comes from the server. Nothing is stored on dbenger.com.",
        ),
        p(
          "I use the Gemini API as a paid service. Under Google's terms for paid services, Google does not use your text to improve its products, and keeps prompts and answers for 55 days only to detect abuse. Please do not type sensitive personal information.",
        ),
        p('Legal basis: my legitimate interest in answering what you asked (GDPR Article 6(1)(f)).'),
      ],
    },
    {
      id: 'contact-form',
      heading: 'The contact form',
      blocks: [
        p(
          `When you press Send Message, your name, email, chosen topic and message go as one email through Resend to ${EMAIL}, with your address as the reply address so I can answer you. Only the email is required.`,
        ),
        p('Resend keeps the sent email and its delivery record for 30 days. It stores them in the US, and sends the email from Ireland.'),
        p(
          'The message then sits in my mailbox, which Google Workspace hosts. I delete it 12 months after our last message, unless we start working together; from then on, the legal retention periods for business records apply.',
        ),
        p('A hidden field catches spam bots. Nothing else is collected.'),
        p(
          'Legal basis: steps you ask for before a possible contract (GDPR Article 6(1)(b)), or my legitimate interest in replying to you (Article 6(1)(f)).',
        ),
      ],
    },
    {
      id: 'writing-to-me',
      heading: 'Writing to me directly',
      blocks: [p(`Email you send to ${EMAIL} lands in the same Google Workspace mailbox and is kept for the same 12 months.`)],
    },
    {
      id: 'booking-a-call',
      heading: 'Booking a call',
      blocks: [
        p(
          "Book a call opens Google Calendar's booking page. What you enter there, such as your name, your email and a note, goes to Google and into my calendar, and Google sends the invitation. I keep booking details for the same 12 months.",
        ),
        p("Google's own use of data on its page falls under [Google's privacy policy](https://policies.google.com/privacy)."),
        p('Legal basis: as for the contact form.'),
      ],
    },
    {
      id: 'links-to-other-sites',
      heading: 'Links to other sites',
      blocks: [
        p(
          'The buttons for ChatGPT, Claude, Gemini and Perplexity, on the Home page and in the footer, open that assistant with a prepared question about me. For ChatGPT, Claude and Perplexity the question is in the link; for Gemini it is copied to your clipboard. This site sends them nothing else.',
        ),
        p('Once you are there, their terms apply, and if you are signed in, the chat is saved to your account. The same goes for LinkedIn, GitHub and my project sites.'),
      ],
    },
    {
      id: 'cookies-and-storage',
      heading: 'Cookies and storage on your device',
      blocks: [p('This site sets no cookies and stores nothing on your device. The [cookie policy](/cookies) has the detail.')],
    },
    {
      id: 'services',
      heading: 'Services that receive data',
      blocks: [
        service(
          'Vercel',
          '**Company:** Vercel Inc., USA',
          '**What it does here:** hosts the pages and runs the contact form and the AI features',
          '**What it receives:** every request (IP address, browser, page). The form and AI text pass through its functions.',
          "**Where:** pages come from the Vercel location nearest you; the functions run in Vercel's region in Ireland",
          "**Safeguard:** the EU-US Data Privacy Framework and Vercel's data processing addendum",
          '**How long:** runtime logs for up to one day',
        ),
        service(
          'Gemini API',
          '**Company:** Google',
          '**What it does here:** writes the AI answers, drafts and agendas',
          '**What it receives:** the text you type into the AI features, and in the drafter the tone, the topic and your name',
          '**Where:** Google says prompts may be stored briefly or cached in any country where Google has facilities',
          "**Safeguard:** Google's data processing terms for paid services",
          '**How long:** 55 days, for abuse checks only',
        ),
        service(
          'Resend',
          '**Company:** Plus Five Five, Inc. (Resend), USA',
          "**What it does here:** sends the contact form's email",
          '**What it receives:** name, email, topic and message',
          '**Where:** stored in the US, sent from Ireland',
          "**Safeguard:** the EU Standard Contractual Clauses in Resend's data processing agreement, and the EU-US Data Privacy Framework",
          '**How long:** 30 days',
        ),
        service(
          'Google Workspace',
          '**Company:** Google',
          `**What it does here:** my mailbox for ${EMAIL}, my calendar and the booking page`,
          '**What it receives:** emails, contact form messages and booking details',
          "**Where:** Google's data centres",
          "**Safeguard:** Google Workspace's data processing terms",
          '**How long:** 12 months after our last message, unless we work together',
        ),
      ],
    },
    {
      id: 'transfers',
      heading: 'Transfers outside the EU',
      blocks: [
        p(
          'Vercel, Google and Resend are US companies. Transfers to them rely on the EU-US Data Privacy Framework and on the EU Standard Contractual Clauses in their data processing terms.',
        ),
      ],
    },
    {
      id: 'how-long',
      heading: 'How long data is kept',
      blocks: [
        list(
          'Runtime logs at Vercel: up to one day.',
          "Your IP address in the server's memory: until that server instance stops.",
          'AI text: not kept on this site. Google keeps it 55 days for abuse checks.',
          'Contact form emails: 30 days at Resend, then 12 months after our last message in my mailbox, unless we work together.',
          'Booking details: 12 months after our last contact, unless we work together.',
        ),
      ],
    },
    {
      id: 'your-rights',
      heading: 'Your rights',
      blocks: [
        p(
          `You can ask for access to what I hold about you, and have it corrected, deleted or restricted. You can ask for a copy to take elsewhere, and you can object to how I use it. Write to ${MAIL} and I answer within one month.`,
        ),
        p(
          'You can also complain to a data protection authority, in particular in the EU country where you live, where you work, or where you think the breach happened (GDPR Article 77).',
        ),
      ],
    },
    {
      id: 'no-selling',
      heading: 'No selling, no profiling, no automated decisions',
      blocks: [
        p('I do not sell data, build profiles or make automated decisions about you. The AI writes the text you asked for and decides nothing about you.'),
      ],
    },
    {
      id: 'security',
      heading: 'Security',
      blocks: [p('The site runs on HTTPS only, keeps no database, and holds its service keys as server secrets.')],
    },
    {
      id: 'changes',
      heading: 'Changes to this policy',
      blocks: [p('The date at the top says when this policy last changed, and the list below says what changed.')],
    },
  ],
  changes: [rich(LEGAL.firstVersion)],
};

const cookies: LegalPage = {
  route: '/cookies',
  title: 'Cookie policy',
  dek: 'This site sets no cookies and stores nothing on your device.',
  sections: [
    {
      id: 'short-version',
      heading: 'The short version',
      blocks: [
        p(
          'dbenger.com sets no cookies, runs no analytics and stores nothing on your device. If that ever changes, nothing new will run until you agree, and this page will say so first.',
        ),
      ],
    },
    {
      id: 'what-they-are',
      heading: 'What cookies and browser storage are',
      blocks: [
        p(
          'Cookies are small values a site keeps in your browser. Local storage and session storage keep values in your browser too, and the same rules cover them, so this page counts all three.',
        ),
      ],
    },
    {
      id: 'what-this-site-stores',
      heading: 'What this site stores',
      blocks: [
        p('Nothing: no cookies, no local storage and no session storage.'),
        p('The logo animation at the top of each page remembers nothing: it plays on every page load, unless your system asks for reduced motion. The AI features and the contact form keep nothing in your browser either.'),
      ],
    },
    {
      id: 'your-choices',
      heading: 'Your choices',
      blocks: [
        p(
          "There is nothing to accept or reject, so the site shows no cookie banner. Your browser's settings let you block or clear cookies and stored values for any site; doing so changes nothing about how this site works.",
        ),
      ],
    },
    {
      id: 'other-sites',
      heading: "Other sites' cookies",
      blocks: [
        p(
          "Sites you reach through a link keep their own cookies under their own policies: Google's booking page behind Book a call, the AI assistants behind the buttons on the Home page and in the footer (ChatGPT, Claude, Gemini and Perplexity), LinkedIn, GitHub and my project sites.",
        ),
      ],
    },
    {
      id: 'changes-and-contact',
      heading: 'Changes and contact',
      blocks: [
        p('The date at the top says when this page last changed, and the list below says what changed.'),
        p(`Questions go to ${MAIL}. What happens to what you type and send is in the [privacy policy](/privacy).`),
      ],
    },
  ],
  changes: [rich(LEGAL.firstVersion)],
};

export const LEGAL_PAGES = { '/legal': notice, '/privacy': privacy, '/cookies': cookies } as const satisfies Record<
  LegalRoute,
  LegalPage
>;
