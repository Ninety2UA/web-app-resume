// The files for AI agents, as `npm run build` writes them into .vercel/output/static (run the build first):
// - the Markdown copy of each page says what the page says, panels opened on demand included, the "Ask your AI"
//   toolbars left out; /experience.md carries the protected Experience text word for word;
// - llms.txt, llms-full.txt, robots.txt and the discovery files under /.well-known/ point only at what the build
//   serves, name the MCP tools, and never name Berlin;
// - the sitemap dates move only with a page's words: a page whose words changed without a new date fails here;
// - the JSON-LD on every page states FACTS.md facts only.
// A second build with the fixture post (tests/fixtures/blog) checks a post's Markdown copy and its BlogPosting.
// @vitest-environment node
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
// @ts-expect-error jsdom ships no types and @types/jsdom is not installed; only window.document is used
import { JSDOM } from 'jsdom';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PUBLISHED_POSTS } from './published-posts';
import {
  MARKDOWN_PAGES,
  MCP_TOOL_NAMES,
  SKILLS_DIR,
  mainMarkdown,
  pageFile,
  pageFingerprint,
  readDates,
  staleRoutes,
  statedUpdate,
  writeAgentFiles,
} from '../scripts/agent-files.mjs';
import { collaboration } from '../src/content/collaboration';
import { contact } from '../src/content/contact';
import { projects } from '../src/content/projects';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const STATIC = `${ROOT}/.vercel/output/static/`;
const ORIGIN = 'https://dbenger.com';
const built = (file: string, dir = STATIC) => readFileSync(`${dir}${file}`, 'utf8');
const parse = (html: string): Document => new JSDOM(html).window.document;
const collapse = (s: string) => s.replace(/\s+/g, ' ').trim();

/** Markdown reduced to its words: escapes, emphasis markers and link targets removed, spacing collapsed. */
function words(markdown: string): string {
  return collapse(
    markdown
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/(?<!\\)\*\*|(?<!\\)\*/g, '')
      .replace(/\\([\\`*_[\]])/g, '$1'),
  );
}

/**
 * What a reader skips: what the visitor neither sees nor hears, and what is there for the visitor only. A privacy
 * notice is never for the visitor only, so it is read even where it is marked data-agent-skip.
 */
const UNREAD =
  '[data-agent-skip]:not([data-privacy-notice]), [aria-hidden="true"], [hidden]:not([hidden="until-found"]), [aria-live], [role="status"], script, style, canvas, svg, noscript, template, textarea, select';

/** The text a visitor gets from a page's main content, closed panels (hidden="until-found") included. */
function visibleTexts(html: string): string[] {
  const document = parse(html);
  const main = document.querySelector('main')!;
  const out: string[] = [];
  const walker = document.createTreeWalker(main, 4 /* text */);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const el = node.parentElement!;
    // a figure and a link that name themselves are read as their names, checked below
    if (el.closest('[role="img"][aria-label], a[href][aria-label]') || el.closest(UNREAD)) continue;
    // a form is read as what it asks for: its labels, its legends and the choices a legend offers, and its privacy
    // notices (where the visitor's words go)
    if (el.closest('form') && !el.closest('label, legend, fieldset button, ul, ol, [data-privacy-notice]')) continue;
    const text = collapse(node.textContent ?? '');
    if (text.length > 1) out.push(text);
  }
  for (const named of main.querySelectorAll('[role="img"][aria-label], a[href][aria-label]')) {
    if (!named.closest(UNREAD)) out.push(collapse(named.getAttribute('aria-label')!));
  }
  return out;
}

const hasBuild = existsSync(`${STATIC}index.html`);
const PAGES = MARKDOWN_PAGES.map((page: { route: string; file: string }) => [page.route, page.file] as const);
/** A page another helper is still building: its main holds only its heading. */
const placeholder = (route: string) =>
  hasBuild && parse(built(pageFile(route))).querySelectorAll('main > *:not(h1)').length === 0;

// ---- the Experience fixture, read as tests/experience.built.test.ts reads it ----
const allowed = JSON.parse(readFileSync(`${ROOT}/tests/fixtures/experience-allowed-changes.json`, 'utf8')) as {
  changes: Array<{
    remove?: string[];
    removeSummaries?: Array<{ role: string; text: string }>;
    replaceLink?: { from: { text: string; href: string }; to: { text: string; href: string } };
    replacePlace?: { role: string; from: string; to: string };
    replaceText?: Array<{ from: string; to: string }>;
  }>;
};
const BLOCK = new Set(['P', 'LI', 'UL', 'OL', 'DIV', 'SECTION', 'ARTICLE', 'HEADER', 'NAV', 'H1', 'H2', 'H3', 'H4', 'H5',
  'H6', 'FIELDSET', 'LEGEND', 'LABEL', 'BUTTON', 'DL', 'DT', 'DD']);
function readable(node: Node): string {
  if (node.nodeType === 3) return node.textContent ?? '';
  if (node.nodeType !== 1) return '';
  const el = node as Element;
  if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE' || el.tagName === 'NOSCRIPT') return '';
  const inner = [...el.childNodes].map(readable).join('');
  return BLOCK.has(el.tagName) ? ` ${inner} ` : inner;
}
function removeOnce(text: string, phrase: string): string {
  const padded = ` ${text} `;
  const at = padded.indexOf(` ${phrase} `);
  if (at === -1) throw new Error(`allowed change names text the fixture does not have: ${phrase}`);
  return collapse(padded.slice(0, at) + ' ' + padded.slice(at + phrase.length + 2));
}
/** The fixture's text with the allowed changes applied, the role tag moved below the dates as the page draws it. */
function protectedText(): string {
  const doc = parse(readFileSync(`${ROOT}/tests/fixtures/experience-source.html`, 'utf8'));
  const root = doc.getElementById('page-experience')!;
  for (const badge of root.querySelectorAll('article.exp-card h2 + span')) badge.parentElement!.parentElement!.append(badge);
  let text = collapse(readable(root));
  for (const change of allowed.changes) {
    for (const phrase of change.remove ?? []) text = removeOnce(text, phrase);
    for (const { text: summary } of change.removeSummaries ?? []) text = removeOnce(text, summary);
    if (change.replaceLink) text = text.replace(change.replaceLink.from.text, change.replaceLink.to.text);
    for (const { from, to } of change.replaceText ?? []) {
      if (text.split(from.trim()).length !== 2) throw new Error(`replaceText does not match once: ${from}`);
      text = text.replace(from.trim(), () => to.trim());
    }
    if (change.replacePlace) text = text.replace(` · ${change.replacePlace.from} `, ` · ${change.replacePlace.to} `);
  }
  return text;
}

/** The first word of `wanted` that `text` does not carry in order, or null when every word is there in order. */
function firstMissingInOrder(wanted: string, text: string): string | null {
  const have = text.split(' ');
  let at = 0;
  for (const [i, word] of wanted.split(' ').entries()) {
    while (at < have.length && have[at] !== word) at += 1;
    if (at === have.length) return `word ${i} "${word}" after: ${wanted.split(' ').slice(Math.max(0, i - 8), i).join(' ')}`;
    at += 1;
  }
  return null;
}

const jsonLd = (html: string): Record<string, any>[] => // eslint-disable-line @typescript-eslint/no-explicit-any
  [...parse(html).querySelectorAll('script[type="application/ld+json"]')].flatMap((s) => JSON.parse(s.textContent ?? '')['@graph']);
const ofType = (html: string, type: string) => jsonLd(html).filter((node) => node['@type'] === type);

describe('the HTML to Markdown converter', () => {
  it('reads closed panels (hidden="until-found") as content and skips a plain hidden element and the agent-skip parts', () => {
    const md = mainMarkdown(
      '<main><h1>Title</h1><p>Seen</p><div hidden>Gone</div><div hidden="until-found"><p>Found on demand</p></div>' +
        '<div data-agent-skip><span>Ask your AI about me</span></div><p aria-hidden="true">Drawing</p></main>',
    );
    expect(md).toBe('# Title\n\nSeen\n\nFound on demand');
  });

  it('writes every link as [text](absolute address), a fragment against the page itself', () => {
    const md = mainMarkdown('<main><p><a href="/projects">Projects</a> and <a href="#tools">Tools</a></p></main>', '/collaboration');
    expect(md).toBe('[Projects](https://dbenger.com/projects) and [Tools](https://dbenger.com/collaboration#tools)');
  });

  it('keeps a list that follows another list a list of its own (Fable, Contact\'s round 43)', () => {
    const md = mainMarkdown(
      '<main><h2>Start</h2><ul><li>Topic one</li><li>Topic two</li></ul><div><ul><li>Email</li></ul></div>' +
        '<ol><li>First</li></ol><ul aria-label="Named"><li>Item</li></ul></main>',
    );
    expect(md).toBe('## Start\n\n- Topic one\n- Topic two\n\n<!-- -->\n\n- Email\n\n<!-- -->\n\n1. First\n\nNamed:\n\n- Item');
  });

  it('describes a form by what it asks for, a choice of chips included, and leaves its controls out', () => {
    const md = mainMarkdown(
      '<main><form><label for="n">Name</label><input id="n"><fieldset><legend>What can I help with?</legend>' +
        '<button type="button">Data</button><button type="button">Other</button></fieldset>' +
        '<label for="m">Message</label><textarea id="m">draft</textarea><button type="button">Send Message</button></form></main>',
    );
    expect(md).toBe('*Form on the page, asking for: Name, What can I help with? (one of: Data, Other), Message.*');
  });

  it('marks a field the form cannot send without, by required or aria-required (ruling 235)', () => {
    const md = mainMarkdown(
      '<main><form><label for="n">Name</label><input id="n">' +
        '<div><label for="e">Email</label><span aria-hidden="true">Required</span></div><input id="e" aria-required="true">' +
        '<label>Phone <input required></label><label for="m">Message</label><textarea id="m" aria-required="false"></textarea></form></main>',
    );
    expect(md).toBe('*Form on the page, asking for: Name, Email (required), Phone (required), Message.*');
  });

  it('keeps a form\'s privacy notices after what it asks for, in page order, even where one is marked data-agent-skip', () => {
    const md = mainMarkdown(
      '<main><form><label for="m">Message</label><textarea id="m"></textarea><p class="hint">Notes are fine.</p>' +
        '<p data-privacy-notice="drafter" data-agent-skip>Drafting sends your notes to Gemini. <a href="/privacy#ai-features">Privacy policy</a></p>' +
        '<button type="button">Send Message</button>' +
        '<p data-privacy-notice="send">Sent by email. <a href="/privacy#contact-form">Privacy policy</a></p>' +
        '<p data-privacy-notice="gone" hidden>Never shown.</p></form>' +
        '<p data-privacy-notice="agenda" data-agent-skip>Your goal goes to Gemini.</p></main>',
      '/contact',
    );
    expect(md).toBe(
      '*Form on the page, asking for: Message.*\n\n' +
        'Drafting sends your notes to Gemini. [Privacy policy](https://dbenger.com/privacy#ai-features)\n\n' +
        'Sent by email. [Privacy policy](https://dbenger.com/privacy#contact-form)\n\n' +
        'Your goal goes to Gemini.',
    );
  });
});

describe.skipIf(!hasBuild)('the Markdown copies of the built pages', () => {
  it.each(PAGES)('%s keeps every word a visitor gets, closed panels included', (route, file) => {
    const md = words(built(file));
    for (const text of visibleTexts(built(pageFile(route)))) expect(md, `missing from ${file}`).toContain(text);
  });

  it.each(PAGES)('%s leaves out the "Ask your AI" toolbar and every other part marked for visitors only', (route, file) => {
    const md = built(file);
    const html = built(pageFile(route));
    const page = parse(html);
    for (const phrase of ['Ask your AI about me', 'Copy a prompt for any AI', 'Prompt copied', "I'm looking at dbenger.com"])
      expect(md, file).not.toContain(phrase);
    // a part marked data-agent-skip may repeat words the page says elsewhere (an index of its sections); what it
    // alone says stays out of the copy
    const elsewhere = visibleTexts(html).join('\n');
    for (const skip of page.querySelectorAll('main [data-agent-skip]:not([data-privacy-notice])')) {
      for (const part of skip.querySelectorAll('span, a, button, p, h2, h3, li')) {
        const text = collapse(part.textContent ?? '');
        if (text.length > 1 && !elsewhere.includes(text)) expect(md, `${file} carries "${text}"`).not.toContain(text);
      }
    }
  });

  it.each(PAGES)('%s keeps every link of the page', (route, file) => {
    const md = built(file);
    const document = parse(built(pageFile(route)));
    const wanted = new Map<string, number>();
    for (const a of document.querySelectorAll('main a[href]')) {
      if (a.closest(UNREAD) || !collapse(a.textContent ?? '')) continue;
      const href = a.getAttribute('href')!;
      const target = `](${/^(mailto|tel):/.test(href) ? href : new URL(href, `${ORIGIN}${route}`).href})`;
      wanted.set(target, (wanted.get(target) ?? 0) + 1);
    }
    for (const [target, count] of wanted) expect(md.split(target).length - 1, `${target} in ${file}`).toBeGreaterThanOrEqual(count);
  });

  it.each(PAGES)('%s names its page, address and date in its front matter', (route, file) => {
    const md = built(file);
    const document = parse(built(pageFile(route)));
    const canonical = document.querySelector('link[rel="canonical"]')!.getAttribute('href');
    expect(md.startsWith('---\n')).toBe(true);
    expect(md).toContain(`title: ${JSON.stringify(document.title)}\n`);
    expect(md).toContain(`description: ${JSON.stringify(document.querySelector('meta[name="description"]')!.getAttribute('content'))}\n`);
    expect(md).toContain(`url: ${canonical}\n`);
    expect(md).toContain(`updated: ${readDates()[route].changed}\n`);
  });

  it('/experience.md carries every role\'s protected text, word for word and in order, minus the allowed changes', () => {
    const wanted = protectedText();
    expect(wanted.length).toBeGreaterThan(10000);
    expect(firstMissingInOrder(wanted, words(built('experience.md')))).toBeNull();
  });

  it('/experience.md carries the text of a role whose panel is closed on the page', () => {
    const page = parse(built('experience/index.html'));
    const panels = [...page.querySelectorAll('[data-rows-panel][hidden="until-found"]')];
    expect(panels.length).toBeGreaterThan(5);
    const md = words(built('experience.md'));
    for (const panel of panels) {
      const first = collapse(panel.querySelector('p, li')?.textContent ?? '');
      expect(md).toContain(first);
    }
  });

  it.skipIf(placeholder('/projects'))('/projects.md carries every row\'s open-panel text', () => {
    const md = words(built('projects.md'));
    for (const row of projects.rows) {
      expect(md).toContain(row.name);
      if (!row.panel) continue;
      expect(md, row.slug).toContain(row.panel.description);
      for (const bullet of row.panel.bullets) expect(md, row.slug).toContain(bullet);
    }
  });

  it.each(PAGES)('%s carries every privacy notice the page shows, in its copy and in llms-full.txt', (route, file) => {
    const md = built(file);
    const full = built('llms-full.txt');
    for (const notice of parse(built(pageFile(route))).querySelectorAll('main [data-privacy-notice]')) {
      if (notice.closest('[aria-hidden="true"], [hidden]:not([hidden="until-found"])')) continue;
      const text = collapse(notice.textContent ?? '');
      expect(words(md), `${file}: ${text}`).toContain(text);
      for (const a of notice.querySelectorAll('a[href]'))
        expect(md, `${file}: ${text}`).toContain(`[${collapse(a.textContent ?? '')}](${new URL(a.getAttribute('href')!, `${ORIGIN}${route}`).href})`);
    }
    expect(full).toContain(md);
  });

  it('/contact.md carries the drafter\'s, the Send control\'s and the agenda\'s notices, from the strings the page renders', () => {
    const md = built('contact.md');
    const full = built('llms-full.txt');
    const notices = [contact.notices.drafter, contact.notices.send, contact.notices.agenda];
    const at = notices.map((notice) => {
      const text = notice
        .map((segment) => (segment.type === 'link' ? `[${segment.text}](${new URL(segment.href, `${ORIGIN}/contact`).href})` : segment.text))
        .join('')
        .trim();
      expect(md).toContain(text);
      expect(full).toContain(text);
      return md.indexOf(text);
    });
    // where the page shows them: under the Message field, under Send Message, under Generate Agenda
    expect(at).toEqual([...at].sort((a, b) => a - b));
  });

  it('/blog.md says, as the page does, that nothing is published yet', () => {
    expect(built('blog.md')).toContain('Nothing is published yet.');
  });

  it('puts every page in llms-full.txt, after the index', () => {
    const full = built('llms-full.txt');
    expect(full.startsWith(built('llms.txt').trim())).toBe(true);
    for (const page of MARKDOWN_PAGES) expect(full).toContain(built(page.file));
  });
});

describe.skipIf(!hasBuild)('the sitemap dates', () => {
  let copy = '';
  beforeAll(() => {
    copy = `${realpathSync(mkdtempSync(join(tmpdir(), 'dates-')))}/`;
    for (const page of MARKDOWN_PAGES) {
      const file = pageFile(page.route);
      cpSync(`${STATIC}${file}`, `${copy}${file}`);
    }
  });
  afterAll(() => rmSync(copy, { recursive: true, force: true }));

  it('every page matches its record: no page\'s words changed without a new date', () => {
    // when this fails: run `node scripts/agent-files.mjs --date-pages`, then build again
    expect(staleRoutes(STATIC, readDates())).toEqual([]);
  });

  // --date-pages dates a changed page with today, except a page that states its own "Last updated" day: the legal
  // pages keep that day, so the sitemap never says they changed when they say they did not (2026-12-05: a head-only
  // change dated them today while each still said 28 November)
  it('reads the day a legal page states, and none on any other page', () => {
    for (const route of ['/legal', '/privacy', '/cookies']) expect(statedUpdate(built(pageFile(route))), route).toBe(readDates()[route].changed);
    for (const route of ['/', '/experience', '/projects', '/collaboration', '/contact', '/blog']) {
      expect(statedUpdate(built(pageFile(route))), route).toBeUndefined();
    }
  });

  it('a page whose words change without a new date is reported', () => {
    const file = `${copy}experience/index.html`;
    writeFileSync(file, readFileSync(file, 'utf8').replace('Large Customer Sales (LCS) teams', 'Large Customer Sales (LCS) groups'));
    expect(staleRoutes(copy, readDates())).toEqual(['/experience']);
  });

  it('a rebuild of the same words keeps the fingerprint: asset names, hashes and the JSON-LD date do not count', () => {
    const html = built('index.html');
    const rebuilt = html
      .replace(/_astro\/([\w.-]+?)\.[\w-]{8}\.js/g, '_astro/$1.zzzzzzzz.js')
      .replace(/'sha256-[^']+'/g, "'sha256-other'")
      .replace(/"dateModified":"[^"]+"/g, '"dateModified":"1999-01-01"');
    expect(rebuilt).not.toBe(html);
    expect(pageFingerprint(rebuilt)).toBe(pageFingerprint(html));
    // the first build after a page is dated gains the date: that is not a change of words either
    expect(pageFingerprint(html.replace(/,"dateModified":"[^"]+"/, ''))).toBe(pageFingerprint(html));
    expect(pageFingerprint(html.replace('I design and build agent systems', 'I design and run agent systems'))).not.toBe(pageFingerprint(html));
  });

  it('a change to the header or the footer every page shares is not a change to a page\'s words', () => {
    const html = built('experience/index.html');
    const footer = html.lastIndexOf('</main>');
    const changed = html.slice(0, footer) + html.slice(footer).replace('© 2026 Dominik Benger', '© 2031 Dominik Benger and a new line');
    const header = changed.indexOf('<main');
    const menu = changed.slice(0, header).replace('Collaboration</a>', 'Work with me</a>') + changed.slice(header);
    expect(menu).not.toBe(html);
    expect(pageFingerprint(menu)).toBe(pageFingerprint(html));
  });

  it('the sitemap, the JSON-LD and the Markdown copy carry the recorded date', () => {
    const dates = readDates();
    const sitemap = parse(built('sitemap-0.xml'));
    const lastmod = new Map(
      [...sitemap.querySelectorAll('url')].map((url) => [url.querySelector('loc')!.textContent, url.querySelector('lastmod')?.textContent]),
    );
    for (const page of MARKDOWN_PAGES) {
      const changed = dates[page.route].changed;
      const url = page.route === '/' ? `${ORIGIN}/` : `${ORIGIN}${page.route}`;
      expect(lastmod.get(url)?.slice(0, 10), url).toBe(changed);
      expect(ofType(built(pageFile(page.route)), page.route === '/' ? 'ProfilePage' : 'WebPage')[0].dateModified, url).toBe(`${changed}T00:00:00Z`);
    }
  });
});

describe.skipIf(!hasBuild)('the files for agents', () => {
  it('llms.txt names every page with its Markdown copy, the attribution, the Blog, the files for agents and the contact routes', () => {
    const llms = built('llms.txt');
    expect(llms.startsWith('# Dominik Benger\n')).toBe(true);
    for (const page of MARKDOWN_PAGES) expect(llms).toContain(`${ORIGIN}/${page.file}`);
    expect(llms).toContain('not results of his own practice or of Three Dots');
    if (PUBLISHED_POSTS === 0)
      expect(llms).toContain('## Blog\n\nNo posts are published yet. New posts appear at https://dbenger.com/blog and in the feed https://dbenger.com/feed.xml.');
    else expect(llms).toContain('## Blog\n');
    for (const name of MCP_TOOL_NAMES) expect(llms).toContain(name);
    for (const address of ['/llms-full.txt', '/.well-known/agent-skills/about-dominik-benger/SKILL.md', '/api/mcp',
      '/.well-known/mcp/server-card.json', '/.well-known/ai-catalog.json', '/resume/Dominik_Benger_Resume.pdf'])
      expect(llms).toContain(`${ORIGIN}${address}`);
    expect(llms).toContain('domi@dbenger.com');
    expect(llms).toContain('https://dbenger.com/contact?topic=');
  });

  it('llms.txt, its full copy and the skill call Three Dots a studio he co-runs, never an agency (rulings 147d and 148b)', () => {
    const line = 'co-runs the studio Three Dots (https://three-dots.dev).';
    expect(built('llms.txt')).toContain(line);
    expect(built('.well-known/agent-skills/about-dominik-benger/SKILL.md'))
      .toContain('Three Dots (three-dots.dev) is a studio he co-runs; dbenger.com is his own site.');
    for (const file of ['llms.txt', 'llms-full.txt', '.well-known/agent-skills/about-dominik-benger/SKILL.md'])
      expect(built(file), file).not.toMatch(/agency Three Dots|is the agency|former Google colleague/);
  });

  it('robots.txt lets search and answer agents in, keeps the training-only crawlers out and names the catalogue and the sitemap', () => {
    const robots = built('robots.txt');
    expect(robots).toMatch(/User-agent: \*\nContent-Signal: search=yes, ai-input=yes, ai-train=no\nAllow: \//);
    const groups = robots.split(/\n\n+/);
    const groupOf = (agent: string) => groups.find((g) => g.split('\n').includes(`User-agent: ${agent}`)) ?? '';
    for (const agent of ['OAI-SearchBot', 'ChatGPT-User', 'Claude-SearchBot', 'Claude-User', 'PerplexityBot', 'Perplexity-User',
      'DuckAssistBot', 'MistralAI-User', 'Google-Extended', 'Amazonbot', 'meta-externalagent'])
      expect(groupOf(agent), agent).toMatch(/\nAllow: \/$/);
    for (const agent of ['GPTBot', 'ClaudeBot', 'Applebot-Extended', 'CCBot', 'Bytespider'])
      expect(groupOf(agent), agent).toMatch(/\nDisallow: \/$/);
    // every line a crawler reads is a directive Lighthouse's robots.txt check knows; the catalogue is a comment
    for (const line of robots.split('\n').filter((l) => l.trim() && !l.startsWith('#')))
      expect(line, line).toMatch(/^(User-agent|Allow|Disallow|Sitemap|Content-Signal): /);
    expect(robots).toContain('https://dbenger.com/.well-known/ai-catalog.json');
    const sitemap = robots.match(/^Sitemap: (.+)$/m)?.[1] ?? '';
    expect(existsSync(`${STATIC}${new URL(sitemap).pathname.slice(1)}`), sitemap).toBe(true);
  });

  it('gives the skill the digest of the file as served, and the skill names every MCP tool', () => {
    const index = JSON.parse(built(`${SKILLS_DIR}/index.json`));
    expect(index.$schema).toBe('https://schemas.agentskills.io/discovery/0.2.0/schema.json');
    expect(index.skills.map((skill: { name: string }) => skill.name)).toEqual(['about-dominik-benger']);
    for (const skill of index.skills) {
      const text = built(skill.url.replace(/^\//, ''));
      expect(skill.digest).toBe(`sha256:${createHash('sha256').update(text).digest('hex')}`);
      expect(skill.type).toBe('skill-md');
      for (const name of MCP_TOOL_NAMES) expect(text, skill.name).toContain(name);
      expect(text).toContain('https://dbenger.com/contact?topic=');
    }
  });

  it('the MCP server card carries both shapes and the tool list', () => {
    const card = JSON.parse(built('.well-known/mcp/server-card.json'));
    expect(card.serverInfo).toEqual({ name: 'dbenger-site', title: 'Dominik Benger', version: '1.0.0' });
    expect(card.transport).toEqual({ type: 'streamable-http', endpoint: `${ORIGIN}/api/mcp` });
    expect(card.capabilities).toEqual({ tools: { listChanged: false } });
    expect(card.name).toBe('com.dbenger/site');
    expect(card.description.length).toBeLessThanOrEqual(100);
    expect(card.remotes).toEqual([
      { type: 'streamable-http', url: `${ORIGIN}/api/mcp`, supportedProtocolVersions: ['2025-11-25', '2025-06-18', '2025-03-26'] },
    ]);
    expect(card.tools.map((tool: { name: string }) => tool.name)).toEqual([...MCP_TOOL_NAMES]);
  });

  it('the AI catalogue, its copy and the API catalogue point only at addresses the build serves', () => {
    const catalogue = JSON.parse(built('.well-known/ai-catalog.json'));
    expect(JSON.parse(built('.well-known/ard.json'))).toEqual(catalogue);
    expect(Object.keys(catalogue.host).sort()).toEqual(['displayName', 'identifier']);
    expect(catalogue.host.identifier).toBe('urn:air:dbenger.com:person:dominik-benger');
    const apiCatalogue = JSON.parse(built('.well-known/api-catalog'));
    expect(apiCatalogue.linkset).toHaveLength(1);
    expect(apiCatalogue.linkset[0].anchor).toBe(`${ORIGIN}/api/mcp`);
    const urls = [
      ...catalogue.entries.map((entry: { url: string }) => entry.url),
      ...apiCatalogue.linkset.flatMap((link: Record<string, unknown>) =>
        Object.values(link).flatMap((value) => (Array.isArray(value) ? value.map((v: { href: string }) => v.href) : [])),
      ),
    ];
    expect(urls).toContain(`${ORIGIN}/feed.xml`);
    for (const url of urls) expect(existsSync(`${STATIC}${new URL(url).pathname.slice(1)}`), url).toBe(true);
    // only resources typed for discovery (Lighthouse's ARD check warns on a plain-text entry)
    expect(catalogue.entries.map((entry: { type: string }) => entry.type)).toEqual([
      'application/agent-skills+md',
      'application/mcp-server-card+json',
      'application/rss+xml',
    ]);
    for (const entry of catalogue.entries) {
      expect(entry.identifier).toMatch(/^urn:air:dbenger\.com:/);
      expect(entry.representativeQueries.length).toBeGreaterThanOrEqual(2);
      expect(entry.representativeQueries.length).toBeLessThanOrEqual(5);
    }
  });

  it('the Personal Agent Protocol file names the site', () => {
    expect(JSON.parse(built('.well-known/poppy.json'))).toEqual({
      protocol_version: '0.1',
      organization: { name: 'Dominik Benger', domain: 'dbenger.com' },
      web: {},
    });
  });

  it('no file for agents and no JSON-LD block names Berlin (ruling 112c)', () => {
    const files = [
      'llms.txt', 'llms-full.txt', 'robots.txt', ...MARKDOWN_PAGES.map((page: { file: string }) => page.file),
      `${SKILLS_DIR}/index.json`, `${SKILLS_DIR}/about-dominik-benger/SKILL.md`, '.well-known/ai-catalog.json',
      '.well-known/ard.json', '.well-known/api-catalog', '.well-known/mcp/server-card.json', '.well-known/poppy.json',
    ];
    for (const file of files) expect(built(file), file).not.toMatch(/Berlin/i);
    for (const page of MARKDOWN_PAGES) expect(JSON.stringify(jsonLd(built(pageFile(page.route)))), page.route).not.toMatch(/Berlin/i);
  });
});

describe.skipIf(!hasBuild)('the structured data', () => {
  it.each(PAGES)('%s carries the Person, the WebSite and its WebPage, from FACTS.md only', (route) => {
    const html = built(pageFile(route));
    const blocks = parse(html).querySelectorAll('script[type="application/ld+json"]');
    expect(blocks).toHaveLength(1);
    const [person] = ofType(html, 'Person');
    expect(person).toEqual({
      '@type': 'Person',
      '@id': 'https://dbenger.com/#person',
      name: 'Dominik Benger',
      url: 'https://dbenger.com/',
      email: 'mailto:domi@dbenger.com',
      jobTitle: 'Product, Analytics and AI | UA & Performance Marketing',
      description: 'Independent product, analytics and AI consultant building data products, developer tools and automation systems.',
      sameAs: ['https://www.linkedin.com/in/dombenger', 'https://github.com/Ninety2UA', 'https://three-dots.dev/', 'https://my-system.dbenger.com/'],
      alumniOf: { '@type': 'CollegeOrUniversity', name: 'Rochester Institute of Technology' },
      worksFor: { '@type': 'Organization', '@id': 'https://three-dots.dev/#organization', name: 'Three Dots', url: 'https://three-dots.dev/' },
    });
    expect(ofType(html, 'WebSite')[0]).toMatchObject({ '@id': 'https://dbenger.com/#website', name: 'Dominik Benger', alternateName: 'dbenger.com', url: 'https://dbenger.com/', publisher: { '@id': 'https://dbenger.com/#person' } });
    const canonical = parse(html).querySelector('link[rel="canonical"]')!.getAttribute('href');
    // Home is his profile page, with him as its main entity; every other page is a plain WebPage
    const type = route === '/' ? 'ProfilePage' : 'WebPage';
    expect(ofType(html, type)[0]).toMatchObject({ url: canonical, isPartOf: { '@id': 'https://dbenger.com/#website' } });
    expect(ofType(html, route === '/' ? 'WebPage' : 'ProfilePage'), route).toEqual([]);
    if (route === '/') expect(ofType(html, 'ProfilePage')[0].mainEntity).toEqual({ '@id': 'https://dbenger.com/#person' });
  });

  it('/collaboration carries its offerings as an OfferCatalog, Audit, Build and Operate first', () => {
    const [catalogue] = ofType(built('collaboration/index.html'), 'OfferCatalog');
    const sections = catalogue.itemListElement.map((section: { name: string }) => section.name);
    expect(sections).toEqual([collaboration.waysToWork.heading, collaboration.ai.heading, collaboration.agentic.heading,
      collaboration.data.heading, collaboration.growth.heading, collaboration.strategy.heading, collaboration.workshops.heading]);
    const first = catalogue.itemListElement[0].itemListElement.map((offer: { itemOffered: { name: string } }) => offer.itemOffered.name);
    expect(first).toEqual(['Audit', 'Build', 'Operate']);
    const ai = catalogue.itemListElement[1].itemListElement.map((offer: { itemOffered: { name: string; provider: unknown } }) => offer.itemOffered);
    expect(ai.map((service: { name: string }) => service.name)).toEqual(collaboration.ai.items.map((item) => item.title));
    expect(ai[0].provider).toEqual({ '@id': 'https://dbenger.com/#person' });
  });

  it('/projects carries every project, in order, as an ItemList', () => {
    const [list] = ofType(built('projects/index.html'), 'ItemList');
    expect(list.itemListElement.map((entry: { position: number; item: { name: string; url: string } }) => [entry.position, entry.item.name, entry.item.url]))
      .toEqual(projects.rows.map((row, i) => [i + 1, row.name, row.href]));
  });

  it('/blog carries the Blog, which lists no post at launch', () => {
    const [blog] = ofType(built('blog/index.html'), 'Blog');
    expect(blog).toMatchObject({ '@id': 'https://dbenger.com/blog#blog', url: 'https://dbenger.com/blog', author: { '@id': 'https://dbenger.com/#person' }, publisher: { '@id': 'https://dbenger.com/#person' } });
    expect(blog.blogPost).toEqual([]);
  });

  it('every page links its Markdown copy and the AI catalogue in its head; the 404 page links its copy and has no JSON-LD', () => {
    for (const page of MARKDOWN_PAGES) {
      const head = parse(built(pageFile(page.route))).head;
      expect(head.querySelector('link[rel="alternate"][type="text/markdown"]')?.getAttribute('href'), page.route).toBe(`/${page.file}`);
      expect(head.querySelector('link[rel="ai-catalog"]')?.getAttribute('href')).toBe('/.well-known/ai-catalog.json');
    }
    // round 19: the 404 page has a copy too, outside the page list (no sitemap, llms or dates entry)
    const notFound = parse(built('404.html'));
    expect(notFound.querySelector('link[rel="alternate"][type="text/markdown"]')?.getAttribute('href')).toBe('/404.md');
    expect(notFound.querySelector('script[type="application/ld+json"]')).toBeNull();
    const words = mainMarkdown(built('404.html'), '/404');
    expect(built('404.md')).toMatch(/^---\ntitle: /);
    expect(built('404.md')).toContain(words);
    expect(built('llms-full.txt')).not.toContain(words);
  });
});

describe.skipIf(!hasBuild)('the Blog with one post (tests/fixtures/blog)', () => {
  let out = '';
  let root = '';
  beforeAll(async () => {
    root = realpathSync(mkdtempSync(join(tmpdir(), 'agent-build-')));
    for (const entry of ['src', 'public', 'astro.config.mjs', 'tsconfig.json', 'package.json', 'vercel.json']) {
      cpSync(`${ROOT}/${entry}`, `${root}/${entry}`, { recursive: true });
    }
    symlinkSync(`${ROOT}/node_modules`, `${root}/node_modules`, 'dir');
    const options = { root, cacheDir: `${root}/cache`, vite: { cacheDir: `${root}/cache/vite` }, logLevel: 'error' };
    const script = `const { build } = await import('astro'); await build(${JSON.stringify(options)});`;
    const env: Record<string, string | undefined> = { ...process.env, BLOG_POSTS_DIR: `${ROOT}/tests/fixtures/blog` };
    for (const key of Object.keys(env)) if (key === 'NODE_ENV' || key.startsWith('VITEST')) delete env[key];
    await promisify(execFile)(process.execPath, ['--input-type=module', '-e', script], { cwd: root, env, maxBuffer: 64 * 1024 * 1024 });
    out = `${root}/.vercel/output/static/`;
    writeAgentFiles(out);
  }, 600_000);
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  it('writes the post\'s Markdown copy with its front matter and its words', () => {
    const md = built('blog/fixture-post.md', out);
    expect(md).toContain('title: "A fixture post for the Blog tests | Dominik Benger"\n');
    expect(md).toContain('url: https://dbenger.com/blog/fixture-post\n');
    expect(md).toContain('published: 2026-02-05\n');
    expect(md).toContain('updated: 2026-02-05\n');
    expect(md).toContain('author: "Dominik Benger"\n');
    for (const text of visibleTexts(built('blog/fixture-post/index.html', out))) expect(words(md)).toContain(text);
    expect(md).not.toContain('Ask your AI about this post');
  });

  it('lists the post in llms.txt and puts it in llms-full.txt', () => {
    const llms = built('llms.txt', out);
    expect(llms).toContain('- [A fixture post for the Blog tests](https://dbenger.com/blog/fixture-post): One sentence that stands in for a post summary while the tests build the Blog with a single post. Markdown: https://dbenger.com/blog/fixture-post.md');
    expect(llms).not.toContain('No posts are published yet.');
    expect(built('llms-full.txt', out)).toContain(built('blog/fixture-post.md', out));
  });

  it('carries a BlogPosting on the post, and the Blog lists it', () => {
    const [post] = ofType(built('blog/fixture-post/index.html', out), 'BlogPosting');
    expect(post).toMatchObject({
      headline: 'A fixture post for the Blog tests',
      description: 'One sentence that stands in for a post summary while the tests build the Blog with a single post.',
      datePublished: '2026-02-05',
      dateModified: '2026-02-05',
      author: { '@id': 'https://dbenger.com/#person' },
      publisher: { '@id': 'https://dbenger.com/#person' },
      mainEntityOfPage: 'https://dbenger.com/blog/fixture-post',
      url: 'https://dbenger.com/blog/fixture-post',
      image: 'https://dbenger.com/og-image.png',
      inLanguage: 'en',
      isPartOf: { '@id': 'https://dbenger.com/blog#blog' },
    });
    const [blog] = ofType(built('blog/index.html', out), 'Blog');
    expect(blog.blogPost).toEqual([{ '@id': 'https://dbenger.com/blog/fixture-post#post' }]);
    const head = parse(built('blog/fixture-post/index.html', out)).head;
    expect(head.querySelector('link[rel="alternate"][type="text/markdown"]')?.getAttribute('href')).toBe('/blog/fixture-post.md');
  });

  it('lists the post in the sitemap with its own date', () => {
    const sitemap = parse(readdirSync(out).includes('sitemap-0.xml') ? built('sitemap-0.xml', out) : '');
    const url = [...sitemap.querySelectorAll('url')].find((u) => u.querySelector('loc')?.textContent === 'https://dbenger.com/blog/fixture-post');
    expect(url?.querySelector('lastmod')?.textContent?.slice(0, 10)).toBe('2026-02-05');
  });
});
