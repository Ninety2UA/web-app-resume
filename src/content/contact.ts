/**
 * Contact page copy, from the signed-off Contact board (C3b with the drafter D3) and the approved Contact strings in
 * COPY-DECK (rulings 84 to 87 and 98). The four channels are exported on their own because Home, Collaboration and
 * the Blog link to the same addresses.
 */
import type { ComputerLabels, Item, Link, RichText } from './types';

export interface Channel {
  readonly id: 'email' | 'call' | 'linkedin' | 'github';
  /** The channel's name in the ledger. */
  readonly label: string;
  /** The line under the name. */
  readonly value: string;
  readonly href: string;
}

export const EMAIL = 'domi@dbenger.com';

export const CHANNELS = {
  email: { id: 'email', label: 'Email', value: EMAIL, href: `mailto:${EMAIL}` },
  call: {
    id: 'call',
    label: 'Book a call',
    value: 'Book a 30-minute call',
    href: 'https://calendar.app.google/NFqGMfy3RVgLcJHPA',
  },
  linkedin: { id: 'linkedin', label: 'LinkedIn', value: 'in/dombenger', href: 'https://www.linkedin.com/in/dombenger' },
  github: { id: 'github', label: 'GitHub', value: 'Ninety2UA', href: 'https://github.com/Ninety2UA' },
} as const satisfies Record<string, Channel>;

/** The two hero buttons most pages share. */
export const BOOK_A_CALL: Link = { label: 'Book a call', href: CHANNELS.call.href };
export const EMAIL_ME: Link = { label: 'Email me', href: CHANNELS.email.href };

export interface ContactPage {
  readonly hero: {
    readonly title: string;
    readonly lead: string;
    readonly actions: readonly Link[];
    /** The topic index under the buttons, from 1440 px (ruling 226): its heading and the hint beside it. The topics are
     * the form's own (form.topics.options), each a link that opens Send a Message with that topic chosen. */
    readonly topics: { readonly heading: string; readonly hint: string };
  };
  /** The hero computer, Contact edition: a still frame of the drafter at work. */
  readonly computer: ComputerLabels & {
    readonly apps: readonly string[];
    readonly window: {
      readonly title: string;
      readonly nameLabel: string;
      readonly nameValue: string;
      readonly messageLabel: string;
      readonly exampleTag: string;
      /** The drafted example, one entry per paragraph ("Best," and the name sit on two lines). */
      readonly draft: readonly string[];
      readonly tone: string;
      readonly undo: string;
      readonly hint: string;
      readonly submit: string;
    };
  };
  readonly ledger: {
    readonly channels: readonly Channel[];
    /** Screen-reader name of the copy cell on Email, and what the live region says after a copy, or after the browser
     * refused the clipboard and the address was selected to copy by hand (ruling 235; approved, ruling 236). */
    readonly copy: { readonly label: string; readonly done: string; readonly failed: string };
    readonly availability: { readonly heading: string; readonly items: readonly Item[] };
  };
  readonly form: {
    readonly heading: string;
    readonly name: { readonly label: string; readonly placeholder: string };
    /** `required` stands beside the label: Email is the one field a message needs (ruling 235; approved, ruling
     * 236). */
    readonly email: { readonly label: string; readonly placeholder: string; readonly required: string };
    /** Single choice, none chosen at start. */
    readonly topics: { readonly legend: string; readonly options: readonly string[] };
    readonly message: { readonly label: string; readonly placeholder: string };
    readonly submit: string;
    readonly errors: { readonly emailEmpty: string; readonly emailMalformed: string; readonly sendFailed: string };
    /** Under Send, only where scripts are off and the form cannot send: the line and its link to email (ruling 235;
     * approved, ruling 236). */
    readonly noScript: { readonly line: string; readonly link: string };
    /** The receipt after sending; {email} is the sender's own address. Its read-back rows use the field labels.
     * `again` brings the form back for another message (ruling 235; approved, ruling 236). */
    readonly sent: { readonly heading: string; readonly line: string; readonly again: string };
  };
  /** The drafter inside the Message field. */
  readonly drafter: {
    readonly hintRest: string;
    readonly hintDrafted: string;
    readonly action: string;
    readonly drafting: string;
    readonly tones: readonly string[];
    readonly undo: string;
    readonly failure: string;
    /** A failed redraft (a tone change on a draft): the field holds the draft again, not the notes (ruling 126). */
    readonly redraftFailure: string;
    readonly screenReader: {
      readonly toneMenu: string;
      /** The tone menu button's name; {tone} is the chosen tone. */
      readonly toneMenuCurrent: string;
      readonly drafting: string;
      readonly ready: string;
      readonly undo: string;
    };
  };
  readonly agenda: {
    readonly heading: string;
    readonly intro: string;
    readonly placeholder: string;
    /** Accessible name of the goal field, which has no visible label. Proposed in the design notes; awaits approval. */
    readonly fieldLabel: string;
    readonly submit: string;
    readonly resultLabel: string;
  };
  readonly expect: {
    readonly heading: string;
    readonly steps: readonly { readonly number: string; readonly title: string; readonly text: string }[];
  };
  /**
   * The working and failure lines of the form and the Agenda Builder (the state batch: drafted, shown to the owner,
   * not approved yet). The drafter's own lines are approved and live under `drafter`; the form's approved lines under
   * `form`.
   */
  readonly states: {
    readonly form: {
      /** Send Message while the message is on its way (drafted). */
      readonly sending: string;
    };
    readonly agenda: {
      readonly working: string;
      readonly failed: string;
      readonly timeout: string;
      /** {n} is the number of seconds the site's limiter gives. */
      readonly busy: string;
      /** When no number of seconds is known. */
      readonly busyUnknown: string;
      readonly offline: string;
      readonly unavailable: string;
    };
  };
  /** The hidden field a person never sees (the spam guard). Its label is read by no one but a bot. */
  readonly honeypot: { readonly label: string };
  /**
   * The one-line notices where visitors type (legal proposal, section 2; drafted, for the owner's approval): under the
   * Message field, where the drafter sends the notes; under Generate Agenda; and under Send Message. Each links the
   * privacy policy's section about it.
   */
  readonly notices: { readonly drafter: RichText; readonly agenda: RichText; readonly send: RichText };
}

export const contact: ContactPage = {
  hero: {
    title: 'Contact',
    lead: "Tell me what you're working on.",
    actions: [BOOK_A_CALL, EMAIL_ME],
    topics: { heading: 'Start with a topic', hint: 'Pick one, then write' },
  },
  computer: {
    title: 'Contact',
    pointer: 'Agent',
    apps: ['Email', 'Book a call', 'LinkedIn', 'GitHub'],
    window: {
      title: 'Send a Message',
      nameLabel: 'Name',
      nameValue: 'Jane Doe',
      messageLabel: 'Message',
      exampleTag: 'Example',
      draft: [
        'Hi Dominik,',
        "We'd like an audit of our iOS SKAdNetwork setup. Would you have time next month?",
        'Best,\nJane Doe',
      ],
      tone: 'Professional',
      undo: 'Undo',
      hint: 'Drafted by AI from your notes. Edit anything before you send.',
      submit: 'Send Message',
    },
  },
  ledger: {
    channels: [CHANNELS.email, CHANNELS.call, CHANNELS.linkedin, CHANNELS.github],
    copy: { label: 'Copy email address', done: 'Email address copied', failed: "Couldn't copy. The address is selected, ready to copy." },
    availability: {
      heading: 'Availability',
      items: [
        { title: 'Time zone', text: 'Central European Time (CET)' },
        { title: 'Europe & Remote', text: 'Open to global collaboration' },
        { title: 'Response within 24h', text: 'Usually much faster' },
      ],
    },
  },
  form: {
    heading: 'Send a Message',
    name: { label: 'Name', placeholder: 'Jane Doe' },
    email: { label: 'Email', placeholder: 'jane@example.com', required: 'Required' },
    topics: {
      legend: 'What can I help with?',
      options: [
        'AI agents and automation',
        'Agentic engineering',
        'Data and analytics',
        'Performance marketing',
        'User acquisition',
        'Measurement and attribution',
        'Strategy and advisory',
        'Workshops',
        'A role on your team',
        'Other',
      ],
    },
    message: { label: 'Message', placeholder: 'Tell me about your challenge or project...' },
    submit: 'Send Message',
    errors: {
      emailEmpty: 'Enter your email so I can reply.',
      emailMalformed: 'That email looks incomplete. Check it and try again.',
      sendFailed: `That didn't go through. Try again, or email ${EMAIL}.`,
    },
    noScript: { line: 'Sending needs JavaScript.', link: 'Email me instead' },
    sent: { heading: 'Message sent.', line: "I'll reply to {email} within 24 hours.", again: 'Write another message' },
  },
  drafter: {
    hintRest: 'Notes are fine. My AI can write them up for you.',
    hintDrafted: 'Drafted by AI from your notes. Edit anything before you send.',
    action: 'Draft my message',
    drafting: 'Drafting…',
    tones: ['Professional', 'Friendly & Casual', 'Direct & Punchy'],
    undo: 'Undo',
    failure: "Couldn't draft that just now. Your notes are still here.",
    redraftFailure: "Couldn't redraft that just now. Your draft is still here.",
    screenReader: {
      toneMenu: 'Tone',
      toneMenuCurrent: 'Tone: {tone}',
      drafting: 'Drafting your message',
      ready: 'Draft ready',
      undo: 'Undo, put my notes back',
    },
  },
  agenda: {
    heading: 'Build a Call Agenda',
    intro:
      'Want to jump on a quick call? Drop your main goal below, and my AI will structure a focused 30-minute discovery agenda.',
    placeholder: 'e.g., I want to discuss migrating our App Campaign reporting to BigQuery.',
    fieldLabel: 'Your main goal',
    submit: 'Generate Agenda',
    resultLabel: 'Suggested 30-Min Structure:',
  },
  expect: {
    heading: 'What to Expect',
    steps: [
      { number: '1', title: 'Discovery call', text: '30-min conversation to understand your challenges and goals' },
      { number: '2', title: 'Tailored proposal', text: 'Scope, timeline, and approach customized to your needs' },
      { number: '3', title: 'Execution & delivery', text: 'Hands-on work with clear milestones and regular check-ins' },
    ],
  },
  states: {
    form: { sending: 'Sending…' },
    agenda: {
      working: 'Building your agenda…',
      failed: "Couldn't build that agenda just now. Your goal is still here.",
      timeout: 'That took too long. Your goal is still here, so try again.',
      busy: 'Too many requests right now. Try again in {n} seconds.',
      busyUnknown: 'Too many requests right now. Try again in a minute.',
      offline: "You're offline. Reconnect and try again.",
      unavailable: `My AI isn't available right now. Try again later, or email ${EMAIL}.`,
    },
  },
  honeypot: { label: 'Website' },
  notices: {
    drafter: [
      { type: 'text', text: "Drafting sends your notes, name and topic to Google's Gemini API. Nothing is saved on this site. " },
      { type: 'link', text: 'Privacy policy', href: '/privacy#ai-features' },
    ],
    agenda: [
      { type: 'text', text: "Your goal goes to Google's Gemini API to write the agenda. Nothing is saved on this site. " },
      { type: 'link', text: 'Privacy policy', href: '/privacy#ai-features' },
    ],
    send: [
      { type: 'text', text: 'Sent to me by email through Resend. ' },
      { type: 'link', text: 'Privacy policy', href: '/privacy#contact-form' },
    ],
  },
};
