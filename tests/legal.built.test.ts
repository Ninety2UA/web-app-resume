// The legal pages as built (.vercel/output/static, run the build first): the legal notice (/legal), the privacy
// policy (/privacy) and the cookie policy (/cookies), each in the Blog's article layout with its own head, its date
// at the top and its "What changed" list at the end; the footer's bottom row linking all three on every page; and
// the one-line notices under the AI inputs and under Send that link the privacy policy.
//
// The pages say what the site does today: no cookies, nothing stored on the device, no analytics. No page names a
// city or a street, and the legal notice carries no postal address and no VAT ID (the owner's rulings 112c, 115a and
// 117c).
// @vitest-environment node
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
// @ts-expect-error jsdom ships no types and @types/jsdom is not installed; only window.document is used
import { JSDOM } from 'jsdom';
import { beforeAll, describe, expect, it } from 'vitest';
import { ROUTE_SEO, canonicalUrl, type RoutePath } from '../src/lib/seo';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const STATIC = `${ROOT}/.vercel/output/static/`;
const LEGAL = ['/legal', '/privacy', '/cookies'] as const satisfies readonly RoutePath[];
const OTHERS = ['/', '/experience', '/projects', '/collaboration', '/contact', '/blog'] as const satisfies readonly RoutePath[];
const FOOTER_LINKS = [
  ['Legal notice', '/legal'],
  ['Privacy policy', '/privacy'],
  ['Cookie policy', '/cookies'],
];

const fileFor = (path: string) => (path === '/' ? 'index.html' : `${path.slice(1)}/index.html`);
const read = (file: string) => readFileSync(`${STATIC}${file}`, 'utf8');
const parse = (html: string): Document => new JSDOM(html).window.document;
const text = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
const page = (path: string) => parse(read(fileFor(path)));

/** Every HTML page the build serves, as its address: the pages, any Blog post and the 404 page. */
function builtPages(): string[] {
  const found: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) {
        if (!entry.startsWith('.') && entry !== '_astro') walk(full);
      } else if (entry === 'index.html' || entry === '404.html') {
        found.push(`/${relative(STATIC, full)}`);
      }
    }
  };
  walk(STATIC);
  return found.sort();
}

/** What a visitor reads on a page: the body's text without scripts and styles. */
function visibleText(doc: Document): string {
  const body = doc.body.cloneNode(true) as HTMLElement;
  for (const el of body.querySelectorAll('script, style, noscript, template')) el.remove();
  return text(body);
}

beforeAll(() => {
  if (!existsSync(`${STATIC}index.html`)) throw new Error(`no prerendered site in ${STATIC}: run the build first`);
});

describe('the three legal pages', () => {
  it.each(LEGAL)('%s carries the head seo.ts gives it', (route) => {
    const doc = page(route);
    expect(doc.title).toBe(ROUTE_SEO[route].title);
    expect(doc.querySelector('meta[name="description"]')?.getAttribute('content')).toBe(ROUTE_SEO[route].description);
    expect(doc.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(canonicalUrl(route));
  });

  it('no two pages of the site share a title or a canonical', () => {
    const heads = [...LEGAL, ...OTHERS].map((route) => {
      const doc = page(route);
      return { title: doc.title, canonical: doc.querySelector('link[rel="canonical"]')?.getAttribute('href') };
    });
    expect(new Set(heads.map((h) => h.title)).size).toBe(heads.length);
    expect(new Set(heads.map((h) => h.canonical)).size).toBe(heads.length);
    expect(heads.slice(0, 3).map((h) => h.canonical)).toEqual([
      'https://dbenger.com/legal',
      'https://dbenger.com/privacy',
      'https://dbenger.com/cookies',
    ]);
  });

  it.each([
    ['/legal', 'Legal notice'],
    ['/privacy', 'Privacy policy'],
    ['/cookies', 'Cookie policy'],
  ])('%s is an article titled "%s", dated at the top, with "What changed" at the end', (route, title) => {
    const doc = page(route);
    const main = doc.querySelector('main')!;
    expect(main.querySelectorAll('h1')).toHaveLength(1);
    expect(text(main.querySelector('h1'))).toBe(title);
    // the Blog's article layout: its head, its text column and its styles, reused
    expect(main.querySelector('article.article .article-head')).not.toBeNull();
    expect(main.querySelector('.article-column .article-body')).not.toBeNull();
    const updated = main.querySelector('.article-head [data-legal-updated]')!;
    expect(text(updated)).toBe('Last updated 28 November 2026');
    expect(updated.querySelector('time')?.getAttribute('datetime')).toBe('2026-11-28');
    const headings = [...main.querySelectorAll('.article-body h2')];
    expect(text(headings[0])).toBe('The short version');
    expect(text(headings.at(-1))).toBe('What changed');
    const changes = headings.at(-1)!.nextElementSibling!;
    expect(changes.localName).toBe('ul');
    expect(text(changes)).toContain('28 November 2026');
  });

  it.each(LEGAL)('%s ends without the close: no close word is recorded for the legal pages', (route) => {
    expect(page(route).querySelector('[data-close]')).toBeNull();
  });

  it('the privacy policy names every service that receives data: Vercel, Google (Gemini, Workspace) and Resend', () => {
    const main = text(page('/privacy').querySelector('main'));
    for (const name of ['Vercel', 'Google', 'Gemini API', 'Google Workspace', 'Resend']) expect(main).toContain(name);
    // each service has its own entry under "Services that receive data"
    const services = [...page('/privacy').querySelectorAll('[data-legal-service]')].map((el) => el.getAttribute('data-legal-service'));
    expect(services).toEqual(['Vercel', 'Gemini API', 'Resend', 'Google Workspace']);
  });

  it('the legal notice names the person responsible and how to reach him, with no address and no VAT ID', () => {
    const main = page('/legal').querySelector('main')!;
    expect(text(main)).toContain('Dominik Benger');
    expect(main.querySelector('a[href="mailto:domi@dbenger.com"]')).not.toBeNull();
    expect(text(main)).not.toMatch(/\bVAT\b|USt|address:/i);
  });
});

describe('what the pages say about the visitor\'s device', () => {
  it('the cookie policy says the site sets no cookies and stores nothing on the device', () => {
    const main = text(page('/cookies').querySelector('main'));
    expect(main).toContain('sets no cookies');
    expect(main).toContain('stores nothing on your device');
  });

  it('the privacy policy says there are no cookies and points to the cookie policy', () => {
    const main = page('/privacy').querySelector('main')!;
    expect(text(main)).toContain('no cookies');
    expect(main.querySelector('a[href^="/cookies"]')).not.toBeNull();
  });

  it('what they say is true of the build: no page script reads or writes cookies or browser storage', () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir)) {
        const full = join(dir, entry);
        if (statSync(full).isDirectory()) walk(full);
        else if (/\.(js|mjs|html)$/.test(entry)) files.push(full);
      }
    };
    walk(STATIC);
    expect(files.length).toBeGreaterThan(5);
    for (const file of files) {
      expect(readFileSync(file, 'utf8'), relative(STATIC, file)).not.toMatch(/document\.cookie|localStorage|sessionStorage|indexedDB/);
    }
  });

  it.each(builtPages())('%s claims no cookies being set and no analytics running', (file) => {
    const said = visibleText(parse(read(file.slice(1))));
    // no consent banner and no sentence that has the site using cookies or analytics
    expect(said).not.toMatch(/Accept analytics|Reject analytics|Cookie settings|accept (all )?cookies/i);
    expect(said).not.toMatch(/\b(I|we|this site|dbenger\.com) (use|uses|set|sets|store|stores|place|places|run|runs) (a )?(cookies?|analytics)\b/i);
  });

  it.each(LEGAL)('%s names no analytics tool while none runs (their rows wait until one ships)', (route) => {
    // the other pages name GA4 and the like as his work; the legal pages would name them as tools the site runs
    expect(visibleText(page(route))).not.toMatch(/PostHog|Google Analytics|\bGA4\b|Plausible|Matomo|Fathom|Hotjar|Mixpanel|Amplitude/);
  });
});

describe('places', () => {
  const CITY = /\b(Berlin|Munich|München|Hamburg|Amsterdam|Dublin|Zagreb|Frankfurt|Washington|London|Paris|Vienna|Wien)\b/;
  const STREET = /\b(street|straße|strasse|str\.|road|avenue|platz)\b|\b\d{5}\b/i;

  it.each(LEGAL)('%s names no city and no street, in its head or anywhere a visitor reads', (route) => {
    const doc = page(route);
    const said = [doc.title, doc.querySelector('meta[name="description"]')?.getAttribute('content') ?? '', visibleText(doc)].join(' ');
    expect(said).not.toMatch(CITY);
    expect(said).not.toMatch(STREET);
  });
});

describe('the footer on every page', () => {
  it.each(builtPages())('%s links the legal notice, the privacy policy and the cookie policy after the copyright', (file) => {
    const doc = parse(read(file.slice(1)));
    const bottom = doc.querySelector('footer .site-footer__bottom')!;
    expect(text(bottom.firstElementChild)).toBe('© 2026 Dominik Benger');
    const links = [...bottom.querySelectorAll('a')].map((a) => [text(a), a.getAttribute('href')]);
    expect(links).toEqual(FOOTER_LINKS);
    expect(bottom.querySelector('nav')?.getAttribute('aria-label')).toBeTruthy();
  });

  it.each([
    ['/legal', 'Legal notice'],
    ['/privacy', 'Privacy policy'],
    ['/cookies', 'Cookie policy'],
  ])('on %s the footer marks "%s" as the current page', (route, label) => {
    const current = [...page(route).querySelectorAll('footer .site-footer__bottom [aria-current="page"]')];
    expect(current.map((a) => text(a))).toEqual([label]);
  });
});

describe('the notices where visitors type', () => {
  const notice = (doc: Document, name: string) => doc.querySelector(`[data-privacy-notice="${name}"]`);

  it('Home: under Ask, what is typed goes to Google\'s Gemini API, with a link to the privacy policy', () => {
    const ask = notice(page('/'), 'ask')!;
    expect(ask.closest('#ask')).not.toBeNull();
    expect(text(ask)).toContain("Google's Gemini API");
    expect(ask.querySelector('a')?.getAttribute('href')).toMatch(/^\/privacy(#|$)/);
    expect(text(ask.querySelector('a'))).toBe('Privacy policy');
  });

  it.each([
    ['drafter', '#send-a-message', "Google's Gemini API"],
    ['agenda', '#call-agenda', "Google's Gemini API"],
    ['send', '#send-a-message', 'Resend'],
  ])('Contact: the %s notice sits in %s, names %s and links the privacy policy', (name, row, service) => {
    const el = notice(page('/contact'), name)!;
    expect(el.closest(row)).not.toBeNull();
    expect(text(el)).toContain(service);
    expect(el.querySelector('a')?.getAttribute('href')).toMatch(/^\/privacy(#|$)/);
    expect(text(el.querySelector('a'))).toBe('Privacy policy');
  });

  it('Contact: the send notice comes after Send, the drafter notice after the Message field', () => {
    const doc = page('/contact');
    const send = doc.querySelector('.contact-send button')!;
    const follows = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & 4 /* following */);
    expect(follows(send, notice(doc, 'send')!)).toBe(true);
    expect(follows(doc.querySelector('#contact-message')!, notice(doc, 'drafter')!)).toBe(true);
    expect(follows(notice(doc, 'drafter')!, send)).toBe(true);
  });
});

describe('links', () => {
  it('every fragment link on the legal pages, and every link into them, lands on an element that exists', () => {
    const docs = new Map(builtPages().map((file) => [file, parse(read(file.slice(1)))]));
    const docFor = (path: string) => docs.get(path === '/' ? '/index.html' : `${path}/index.html`);
    let checked = 0;
    for (const [file, doc] of docs) {
      const here = file === '/index.html' ? '/' : file.replace(/\/index\.html$/, '');
      const onLegal = (LEGAL as readonly string[]).includes(here);
      for (const a of doc.querySelectorAll('a[href]')) {
        const url = new URL(a.getAttribute('href')!, `https://dbenger.com${here}`);
        if (url.origin !== 'https://dbenger.com' || !url.hash) continue;
        const intoLegal = (LEGAL as readonly string[]).includes(url.pathname);
        if (!onLegal && !intoLegal) continue;
        const target = docFor(url.pathname);
        expect(target, `${here}: ${url.pathname} is built`).toBeDefined();
        expect(target!.getElementById(decodeURIComponent(url.hash.slice(1))), `${here}: ${url.pathname}${url.hash}`).not.toBeNull();
        checked += 1;
      }
    }
    // the contents beside each page's text, the cross links and the notices
    expect(checked).toBeGreaterThan(20);
  });
});

// The legal pages say when they were last updated; the sitemap says when their words last changed. The two dates move
// together: when the owner's approved text lands, `node scripts/agent-files.mjs --date-pages` dates the pages and
// LEGAL.updated is set to the same day.
describe('the legal pages\' date', () => {
  it('"Last updated" on /legal, /privacy and /cookies is the day the sitemap records for each', async () => {
    const { LEGAL } = await import('../src/content/legal');
    const dates = JSON.parse(readFileSync(resolve(ROOT, 'src/lib/sitemap-dates.json'), 'utf8')) as Record<string, { changed: string }>;
    for (const path of ['/legal', '/privacy', '/cookies']) expect([path, dates[path].changed]).toEqual([path, LEGAL.updated.iso]);
  });
});
