// Contact as built: the prerendered page in .vercel/output/static (run the build first), then the island in a real
// browser (Playwright) on that output. The browser tests answer /api/* themselves (page.route): no test calls Gemini
// or Resend, and the static output has no routes of its own.
// @vitest-environment node
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
// @ts-expect-error jsdom ships no types and @types/jsdom is not installed; only window.document is used
import { JSDOM } from 'jsdom';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const STATIC = `${ROOT}/.vercel/output/static/`;
const PAGE = `${STATIC}contact/index.html`;
const text = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

const BOOKING = 'https://calendar.app.google/NFqGMfy3RVgLcJHPA';
const EMAIL = 'mailto:domi@dbenger.com';
const NOTES = 'audit of our iOS SKAdNetwork setup,  free next month?';
const DRAFT = "Hi Dominik,\n\nWe'd like an audit of our iOS SKAdNetwork setup. Would you have time next month?\n\nBest regards,\nJane Doe";
const END = '\u001E';

describe('the built Contact page', () => {
  let doc: Document;
  beforeAll(() => {
    if (!existsSync(PAGE)) throw new Error(`no prerendered Contact page at ${PAGE}: run the build first`);
    doc = new JSDOM(readFileSync(PAGE, 'utf8')).window.document;
  });

  it('opens on the hero: the title, the lead, Book a call and Email me', () => {
    const hero = doc.querySelector('main .contact-hero')!;
    expect(text(hero.querySelector('h1'))).toBe('Contact');
    expect(text(hero.querySelector('.contact-hero__lead'))).toBe("Tell me what you're working on.");
    expect([...hero.querySelectorAll('.contact-hero__actions a')].map((a) => [text(a), a.getAttribute('href')])).toEqual([
      ['Book a call', BOOKING],
      ['Email me', EMAIL],
    ]);
  });

  it("puts the board's still frame in the hero computer, hidden from assistive technology, with nothing to focus", () => {
    const screen = doc.querySelector('[data-computer-screen]')!;
    expect(screen.getAttribute('aria-hidden')).toBe('true');
    const still = screen.querySelector('[data-contact-screen]')!;
    expect([...still.querySelectorAll('[data-screen-layout]')].map((l) => l.getAttribute('data-screen-layout'))).toEqual(['desk', 'phone']);
    const desk = still.querySelector('[data-screen-layout="desk"]')!;
    expect(text(desk.querySelector('[data-screen-window] .contact-screen__titlebar'))).toBe('Send a Message');
    expect(text(desk.querySelector('[data-screen-name]'))).toBe('Jane Doe');
    expect([...desk.querySelectorAll('[data-screen-draft] p')].map((p) => p.textContent)).toEqual([
      'Hi Dominik,',
      "We'd like an audit of our iOS SKAdNetwork setup. Would you have time next month?",
      'Best,\nJane Doe',
    ]);
    expect([...desk.querySelectorAll('[data-screen-bar] .contact-screen__unit > span')].map(text)).toEqual(['Professional', 'Undo']);
    expect(text(desk.querySelector('[data-screen-hint]'))).toBe('Drafted by AI from your notes. Edit anything before you send.');
    expect(text(desk.querySelector('[data-screen-send]'))).toBe('Send Message');
    expect(text(desk.querySelector('[data-screen-pointer]'))).toBe('Agent');
    expect(desk.querySelector('[data-screen-app="email"]')?.hasAttribute('data-open')).toBe(true);
    expect(desk.querySelector('[data-screen-dock]')).not.toBeNull();
    expect(still.querySelectorAll('a, button, input, textarea, [tabindex]').length).toBe(0);
  });

  it('lists the four channels in the ledger, with the copy cell on Email, and the Availability facts', () => {
    const ledger = doc.querySelector('[data-ledger]')!;
    const channels = [...ledger.querySelectorAll('[data-ledger-channel]')].map((li) => [
      li.getAttribute('data-ledger-channel'),
      text(li.querySelector('.ledger__name')),
      text(li.querySelector('.ledger__value')),
      li.querySelector('a')?.getAttribute('href'),
    ]);
    expect(channels).toEqual([
      ['email', 'Email', 'domi@dbenger.com', EMAIL],
      ['call', 'Book a call', 'Book a 30-minute call', BOOKING],
      ['linkedin', 'LinkedIn', 'in/dombenger', 'https://www.linkedin.com/in/dombenger'],
      ['github', 'GitHub', 'Ninety2UA', 'https://github.com/Ninety2UA'],
    ]);
    expect(ledger.querySelector('[data-ledger-channel="email"]')?.hasAttribute('data-active')).toBe(true);
    expect(ledger.querySelector('button.ledger__copy')?.getAttribute('aria-label')).toBe('Copy email address');
    expect(text(ledger.querySelector('.ledger__group'))).toBe('Availability');
    const facts = [...ledger.querySelectorAll('.ledger__fact')].map((li) => [
      text(li.querySelector('.ledger__fact-title')),
      text(li.querySelector('.ledger__fact-text')),
    ]);
    expect(facts).toEqual([
      ['Time zone', 'Central European Time (CET)'],
      ['Europe & Remote', 'Open to global collaboration'],
      ['Response within 24h', 'Usually much faster'],
    ]);
  });

  it('never says where he lives: no "Berlin" in the text, the labels or the head', () => {
    const said = [
      doc.body.textContent ?? '',
      doc.title,
      ...[...doc.querySelectorAll('[aria-label], [title], [alt], [placeholder], meta[content]')].flatMap((el) =>
        ['aria-label', 'title', 'alt', 'placeholder', 'content'].map((name) => el.getAttribute(name) ?? ''),
      ),
    ].join('\n');
    expect(said).not.toMatch(/Berlin/i);
  });

  it('ships the form, the drafter and the agenda as one island hydrated when it scrolls into view, so React stays out of the first paint', () => {
    const islands = [...doc.querySelectorAll('astro-island')];
    const island = islands.find((el) => el.querySelector('#send-a-message'))!;
    expect(island.getAttribute('client')).toBe('visible');
    expect(island.querySelector('#call-agenda')).not.toBeNull();
  });

  it('renders the form before hydration with Send inactive, no submit button, and the hidden field out of reach', () => {
    const form = doc.querySelector('#send-a-message form')!;
    expect([...form.querySelectorAll('label')].map(text).slice(0, 2)).toEqual(['Name', 'Email']);
    expect(form.querySelector('#contact-email')?.getAttribute('aria-required')).toBe('true');
    const chips = [...form.querySelectorAll('.contact-topics button')];
    expect(chips).toHaveLength(10);
    expect(chips.every((chip) => chip.getAttribute('aria-pressed') === 'false')).toBe(true);
    expect(text(form.querySelector('.contact-topics legend'))).toBe('What can I help with?');
    const send = form.querySelector('.contact-send button')!;
    expect(text(send)).toBe('Send Message');
    expect(send.getAttribute('aria-disabled')).toBe('true');
    expect(form.querySelector('button[type="submit"]')).toBeNull();
    const honeypot = form.querySelector('input[name="website"]')!;
    expect(honeypot.getAttribute('tabindex')).toBe('-1');
    expect(honeypot.closest('[aria-hidden="true"]')).not.toBeNull();
    const message = form.querySelector('#contact-message')!;
    expect(message.getAttribute('aria-describedby')).toBe('contact-message-hint');
    expect(text(doc.getElementById('contact-message-hint'))).toBe('Notes are fine. My AI can write them up for you.');
  });

  it('says beside Email that a message needs it, for the eye only; the field says so to assistive technology (ruling 235)', () => {
    const need = doc.querySelector('#send-a-message .contact-field__need')!;
    expect(text(need)).toBe('Required');
    expect(need.getAttribute('aria-hidden')).toBe('true');
    expect(need.parentElement?.querySelector('label')?.getAttribute('for')).toBe('contact-email');
    expect(doc.querySelectorAll('#send-a-message .contact-field__need')).toHaveLength(1);
  });

  it('carries a line beside the inactive Send that points to email, shown only by a <noscript> style the page policy allows (ruling 235)', () => {
    const line = doc.querySelector('#send-a-message .contact-send .contact-send__fallback')!;
    expect(text(line)).toBe('Sending needs JavaScript. Email me instead');
    expect(line.querySelector('a')?.getAttribute('href')).toBe(EMAIL);
    const style = [...doc.querySelectorAll('noscript style')].find((s) => s.textContent?.includes('.contact-send__fallback'))!;
    expect(style.textContent).toBe('.contact-send__fallback{display:block}');
    const policy = doc.querySelector('meta[http-equiv="content-security-policy"]')?.getAttribute('content') ?? '';
    expect(policy).toContain(`'sha256-${createHash('sha256').update(style.textContent!).digest('base64')}'`);
  });

  it('closes with What to Expect, then the close with its icon cells only', () => {
    const steps = [...doc.querySelectorAll('#what-to-expect .expect__step')].map((li) => [
      text(li.querySelector('.expect__title')),
      text(li.querySelector('.expect__text')),
    ]);
    expect(steps.map(([title]) => title)).toEqual(['Discovery call', 'Tailored proposal', 'Execution & delivery']);
    const main = doc.querySelector('main')!;
    const close = [...main.children].filter((el) => el.tagName !== 'SCRIPT').at(-1)!;
    expect(close.matches('[data-close]')).toBe(true);
    expect(close.querySelectorAll('[data-close-actions]').length).toBe(0);
    expect(close.querySelectorAll('.close__strip a').length).toBe(4);
  });

  it("puts the form's ten topics under the hero buttons, each a link that opens Send a Message with it chosen (ruling 226)", () => {
    const index = doc.querySelector('main .contact-hero .contact-topic-index')!;
    expect(text(index.querySelector('h2'))).toBe('Start with a topic');
    expect(text(index.querySelector('.contact-topic-index__hint'))).toBe('Pick one, then write');
    const links = [...index.querySelectorAll('a[data-topic-link]')];
    const chips = [...doc.querySelectorAll('#send-a-message .contact-chip')].map((chip) => chip.getAttribute('data-label'));
    expect(links.map((a) => text(a))).toEqual(chips);
    expect(links.map((a) => a.getAttribute('data-topic-link'))).toEqual(chips);
    expect(links[0]!.getAttribute('href')).toBe('/contact?topic=ai-agents-and-automation#send-a-message');
    expect(links.at(-1)!.getAttribute('href')).toBe('/contact?topic=other#send-a-message');
  });
});

describe('Contact in a browser', { timeout: 20000 }, () => {
  // Playwright's own types are not installed in the project, so its objects stay untyped here
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  type Page = any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  type Route = any;
  let server: Server;
  let origin = '';
  let browser: { newPage(options?: object): Promise<Page>; close(): Promise<void> };

  function loadPlaywright() {
    const local = createRequire(`${ROOT}/package.json`);
    try {
      return local('playwright');
    } catch {
      const globalRoot = execSync('npm root -g', { encoding: 'utf8' }).trim();
      return createRequire(`${globalRoot}/`)('playwright');
    }
  }

  const TYPES: Record<string, string> = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
    '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2',
  };

  beforeAll(async () => {
    if (!existsSync(PAGE)) throw new Error(`no prerendered Contact page at ${PAGE}: run the build first`);
    server = createServer((req, res) => {
      const path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
      const candidates = [path, `${path}/index.html`, `${path}.html`].map((p) => `${STATIC}${p.replace(/^\//, '')}`);
      const file = candidates.find((f) => existsSync(f) && statSync(f).isFile());
      if (!file) return res.writeHead(404).end();
      res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
    });
    await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
    const address = server.address();
    origin = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
    browser = await loadPlaywright().chromium.launch();
  }, 30000);

  afterAll(async () => {
    await browser?.close();
    await new Promise((ok) => server?.close(ok));
  });

  /** The page, hydrated, with every call to /api/* answered by `answers` and recorded. */
  async function open(answers: Record<string, (route: Route, body: Record<string, unknown>) => Promise<void> | void>, options: object = {}) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, ...options });
    const calls: { url: string; body: Record<string, unknown> }[] = [];
    const errors: string[] = [];
    page.on('pageerror', (e: Error) => errors.push(String(e)));
    await page.route('**/api/**', async (route: Route) => {
      const url = new URL(route.request().url()).pathname;
      const body = JSON.parse(route.request().postData() ?? '{}');
      calls.push({ url, body });
      const answer = answers[url];
      if (answer) await answer(route, body);
      else await route.fulfill({ status: 503, contentType: 'application/json', body: '{"ok":false,"kind":"unavailable"}' });
    });
    await page.goto(`${origin}/contact`);
    // the island hydrates when it scrolls into view, which a phone's first screen does not reach
    await page.evaluate(() => document.querySelector('#contact-message')?.scrollIntoView({ block: 'center' }));
    await page.waitForFunction(() => document.querySelector('.contact-send button')?.getAttribute('type') === 'submit');
    return { page, calls, errors };
  }

  const stream = (body: string, delay = 0) => async (route: Route) => {
    if (delay) await new Promise((ok) => setTimeout(ok, delay));
    await route.fulfill({ status: 200, contentType: 'text/plain; charset=utf-8', body });
  };
  const json = (status: number, body: unknown, delay = 0) => async (route: Route) => {
    if (delay) await new Promise((ok) => setTimeout(ok, delay));
    await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  };
  /** Everything the drafter's live region says, in order. */
  const recordLive = (page: Page) =>
    page.evaluate(() => {
      const region = document.querySelector('.drafter [aria-live]')!;
      const said: string[] = ((window as unknown as { said: string[] }).said = []);
      new MutationObserver(() => region.textContent && said.push(region.textContent)).observe(region, { childList: true, subtree: true, characterData: true });
    });
  const said = (page: Page) => page.evaluate(() => (window as unknown as { said: string[] }).said);
  const typeNotes = async (page: Page, notes = NOTES) => {
    await page.click('#contact-message');
    await page.keyboard.type(notes);
  };

  it('keeps Send inactive until the island hydrates: no submit button, and Enter in a field sends nothing', async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    let release: () => void = () => {};
    const held = new Promise<void>((ok) => (release = ok));
    const posts: string[] = [];
    await page.route('**/api/**', (route: Route) => {
      posts.push(route.request().url());
      return route.fulfill({ status: 200, body: '{"ok":true}' });
    });
    // hold every script, so the island cannot hydrate yet
    await page.route('**/_astro/**/*.js', async (route: Route) => {
      await held;
      await route.continue();
    });
    await page.goto(`${origin}/contact`, { waitUntil: 'commit' });
    await page.waitForSelector('.contact-send button');
    const send = page.locator('.contact-send button');
    expect(await send.getAttribute('aria-disabled')).toBe('true');
    expect(await send.getAttribute('type')).toBe('button');
    await page.fill('#contact-name', 'Jane Doe');
    await page.fill('#contact-email', 'jane@example.com');
    await page.fill('#contact-message', NOTES);
    await page.fill('.agenda__goal', 'Migrating our App Campaign reporting to BigQuery.');
    await page.press('#contact-email', 'Enter');
    // a press on an aria-disabled button: Playwright would otherwise wait for it to become active
    await send.click({ force: true });
    expect(page.url()).toBe(`${origin}/contact`);
    expect(posts).toEqual([]);
    release();
    await page.waitForFunction(() => document.querySelector('.contact-send button')?.getAttribute('type') === 'submit');
    expect(await send.getAttribute('aria-disabled')).toBeNull();
    // hydration keeps what was typed before it, and the island works from it: the notes show the drafter's control
    expect(await page.inputValue('#contact-name')).toBe('Jane Doe');
    expect(await page.inputValue('#contact-email')).toBe('jane@example.com');
    expect(await page.inputValue('#contact-message')).toBe(NOTES);
    expect(await page.inputValue('.agenda__goal')).toBe('Migrating our App Campaign reporting to BigQuery.');
    expect(await page.getAttribute('.drafter', 'data-phase')).toBe('ready');
    await page.close();
  });

  it('drafts from the notes with the chosen chip and the name, announces "Drafting your message" then "Draft ready", and holds Send meanwhile', async () => {
    const { page, calls, errors } = await open({ '/api/ai/outreach-drafter': stream(`${DRAFT}${END}{"ok":true}`, 600) });
    await recordLive(page);
    await page.fill('#contact-name', 'Jane Doe');
    await page.click('.contact-chip[data-label="Measurement and attribution"]');
    await typeNotes(page);
    await page.click('.drafter__action');
    expect(await page.getAttribute('.contact-send button', 'aria-disabled')).toBe('true');
    expect(await page.getAttribute('#contact-message', 'aria-busy')).toBe('true');
    expect(await page.getAttribute('.drafter__action', 'aria-disabled')).toBe('true');
    // Send while drafting does nothing
    await page.fill('#contact-email', 'jane@example.com');
    await page.click('.contact-send button', { force: true });
    await page.waitForSelector('.drafter[data-phase="drafted"]');
    expect(await page.inputValue('#contact-message')).toBe(DRAFT);
    expect(await said(page)).toEqual(['Drafting your message', 'Draft ready']);
    expect(calls).toEqual([
      { url: '/api/ai/outreach-drafter', body: { notes: NOTES, tone: 'professional', topic: 'Measurement and attribution', name: 'Jane Doe' } },
    ]);
    // the visitor moved on to Send while it drafted, so the draft does not take focus back
    expect(await page.evaluate(() => document.activeElement?.closest('.contact-send') !== null)).toBe(true);
    expect(await page.getAttribute('.contact-send button', 'aria-disabled')).toBeNull();
    expect((await page.textContent('#contact-message-hint'))?.trim()).toBe('Drafted by AI from your notes. Edit anything before you send.');
    expect(errors).toEqual([]);
    await page.close();
  });

  it('keeps every line at 4.5:1 or more while it drafts and as Draft gives way to Undo and back (WCAG 1.4.3)', async () => {
    const { page } = await open({ '/api/ai/outreach-drafter': stream(`${DRAFT}${END}{"ok":true}`, 800) });
    // the contrast of an element's text on the nearest background drawn under it, read from the computed colours
    const contrast = (selector: string) =>
      page.evaluate((sel: string) => {
        const rgb = (c: string) => (c.match(/[\d.]+/g) ?? []).map(Number);
        const lum = ([r, g, b]: number[]) =>
          [r, g, b].map((v) => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
        const el = document.querySelector(sel)!;
        const [r, g, b, a = 1] = rgb(getComputedStyle(el).color);
        let under: Element | null = el;
        let bg = [255, 255, 255];
        while (under) {
          const c = rgb(getComputedStyle(under).backgroundColor);
          if ((c[3] ?? 1) > 0) {
            bg = c.slice(0, 3);
            break;
          }
          under = under.parentElement;
        }
        const fg = [r, g, b].map((v, i) => v * a + bg[i] * (1 - a));
        const [hi, lo] = [lum(fg), lum(bg)].sort((x, y) => y - x);
        return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
      }, selector);
    await typeNotes(page);
    await page.click('.drafter__action');
    // the notes dim at the press and stay readable while the draft is written
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => document.querySelector('#contact-message')!.classList.contains('is-drafting'))).toBe(true);
    expect(await contrast('#contact-message')).toBeGreaterThanOrEqual(4.5);
    // the moment the draft lands, Draft gives way to Undo in the same place: read at once, no fade between them
    await page.waitForSelector('.drafter__action--undo');
    expect(await contrast('.drafter__action--undo .drafter__action-in')).toBeGreaterThanOrEqual(4.5);
    await page.click('.drafter__action--undo');
    await page.waitForSelector('.drafter__action:not(.drafter__action--undo)');
    expect(await contrast('.drafter__action .drafter__action-in')).toBeGreaterThanOrEqual(4.5);
    await page.close();
  });

  it.each(['no-preference', 'reduce'])('the hint stays as it is when the third word brings the controls in, and a new hint still arrives (%s)', async (reducedMotion) => {
    const { page } = await open({ '/api/ai/outreach-drafter': stream(`${DRAFT}${END}{"ok":true}`) }, { reducedMotion });
    await page.click('#contact-message');
    await page.keyboard.type('Two words');
    await page.waitForTimeout(300);
    await page.keyboard.type(' three');
    // every frame for the next 200 ms: no hint animates and none drops below full opacity
    const frames = await page.evaluate(async () => {
      const seen: string[] = [];
      for (let i = 0; i < 12; i++) {
        for (const el of document.querySelectorAll<HTMLElement>('.drafter__hint-text')) {
          if (!el.getClientRects().length) continue;
          if (el.getAnimations().length || getComputedStyle(el).opacity !== '1') seen.push(`${el.className} ${getComputedStyle(el).opacity}`);
        }
        await new Promise((ok) => requestAnimationFrame(ok));
      }
      return seen;
    });
    expect(frames).toEqual([]);
    expect(await page.getAttribute('.drafter', 'data-phase')).toBe('ready');
    // a different hint replacing it still arrives as drawn
    await page.click('.drafter__action');
    await page.waitForSelector('.drafter[data-phase="drafted"]');
    expect(await page.locator('.drafter__hint-text--drafted[data-swapped]').count()).toBeGreaterThan(0);
    await page.close();
  });

  it.each([
    ['a click', { width: 390, height: 844 }],
    ['a click', { width: 1440, height: 900 }],
    ['a tap', { width: 390, height: 844 }],
  ])('a second press on the tone button (%s) closes its menu and it stays closed; a third opens it (%o)', async (how, viewport) => {
    const tap = how === 'a tap';
    const { page } = await open({}, { viewport, hasTouch: tap });
    await typeNotes(page);
    const press = () => (tap ? page.tap('.drafter__tone') : page.click('.drafter__tone'));
    const menuOpen = () => page.evaluate(() => document.getElementById('contact-tone-menu')!.matches(':popover-open'));
    await press();
    await expect.poll(menuOpen).toBe(true);
    await press();
    await page.waitForTimeout(300);
    expect(await menuOpen()).toBe(false);
    expect(await page.getAttribute('.drafter__tone', 'aria-expanded')).toBe('false');
    await press();
    await expect.poll(menuOpen).toBe(true);
    await page.close();
  });

  it.each([
    { width: 390, height: 844 },
    { width: 1440, height: 900 },
  ])('the tone button closes its menu however long the press is held; a press dragged off it changes nothing and swallows no click (%o)', async (viewport) => {
    const { page } = await open({}, { viewport });
    await typeNotes(page);
    const menuOpen = () => page.evaluate(() => document.getElementById('contact-tone-menu')!.matches(':popover-open'));
    const tone = page.locator('.drafter__tone');
    // the controls slide in at the third word: pressed once they are in place
    await page.waitForTimeout(400);
    await tone.click();
    await expect.poll(menuOpen).toBe(true);
    // held for 1.4 s on the open menu's button: released, the menu is closed
    await tone.click({ delay: 1400 });
    await page.waitForTimeout(300);
    expect(await menuOpen()).toBe(false);
    // opened again, then a press dragged off the button and released beside it: a press that began on the menu's own
    // button is no press outside the menu, so nothing changes
    await tone.click();
    await expect.poll(menuOpen).toBe(true);
    const box = (await tone.boundingBox())!;
    const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await page.mouse.move(middle.x, middle.y);
    await page.mouse.down();
    await page.mouse.move(middle.x, middle.y - 120, { steps: 5 });
    await page.mouse.up();
    await page.waitForTimeout(300);
    expect(await menuOpen()).toBe(true);
    // and the next ordinary click is not swallowed: it closes the menu, the one after opens it
    await tone.click();
    await page.waitForTimeout(300);
    expect(await menuOpen()).toBe(false);
    await tone.click();
    await expect.poll(menuOpen).toBe(true);
    await page.close();
  });

  it('with no chip chosen and no name, the drafter is asked without either; the draft lands with focus in the field', async () => {
    const { page, calls } = await open({ '/api/ai/outreach-drafter': stream(`Hi Dominik,\n\nBest regards,${END}{"ok":true}`) });
    await typeNotes(page);
    await page.click('.drafter__action');
    await page.waitForSelector('.drafter[data-phase="drafted"]');
    expect(calls[0].body).toEqual({ notes: NOTES, tone: 'professional' });
    expect(await page.evaluate(() => document.activeElement?.id)).toBe('contact-message');
    await page.close();
  });

  it.each([
    ['cut at the token limit after part of the draft arrived', stream(`Hi Dominik,\n\nWe'd like an audit${END}{"ok":false,"kind":"failed"}`)],
    ['timed out', stream(`Hi Dominik,${END}{"ok":false,"kind":"timeout"}`)],
    ['closed without its end event', stream("Hi Dominik,\n\nWe'd like")],
    ['refused before it started', json(503, { ok: false, kind: 'unavailable' })],
  ])('a draft %s puts the notes back exactly as typed, with the failure hint, and keeps focus on Draft', async (_case, answer) => {
    const { page } = await open({ '/api/ai/outreach-drafter': answer });
    await recordLive(page);
    await typeNotes(page);
    await page.click('.drafter__action');
    await page.waitForSelector('.drafter[data-phase="failed"]');
    expect(await page.inputValue('#contact-message')).toBe(NOTES);
    const failure = "Couldn't draft that just now. Your notes are still here.";
    expect((await page.textContent('#contact-message-hint'))?.trim()).toBe(failure);
    expect(await said(page)).toEqual(['Drafting your message', failure]);
    expect(await page.evaluate(() => document.activeElement?.classList.contains('drafter__action'))).toBe(true);
    await page.close();
  });

  it('a redraft that fails puts the draft back and says the draft is still here (ruling 126)', async () => {
    let n = 0;
    const { page } = await open({
      '/api/ai/outreach-drafter': (route) => (n++ === 0 ? stream(`${DRAFT}${END}{"ok":true}`)(route) : json(502, { ok: false, kind: 'failed' })(route)),
    });
    await recordLive(page);
    await typeNotes(page);
    await page.click('.drafter__action');
    await page.waitForSelector('.drafter[data-phase="drafted"]');
    await page.click('.drafter__tone');
    await page.click('[role="menuitemradio"]:has-text("Direct & Punchy")');
    const line = "Couldn't redraft that just now. Your draft is still here.";
    await page.waitForFunction((l: string) => document.querySelector('#contact-message-hint')?.textContent?.trim() === l, line);
    expect(await page.inputValue('#contact-message')).toBe(DRAFT);
    expect((await said(page)).at(-1)).toBe(line);
    await page.close();
  });

  it('a new tone on an edited draft drafts again from the notes; Undo returns the edited draft, then the notes', async () => {
    const CASUAL = "Hey Dominik,\n\nCould you look at our SKAdNetwork setup next month?\n\nCheers,\nJane";
    const { page, calls } = await open({
      '/api/ai/outreach-drafter': (route, body) => stream(`${body.tone === 'casual' ? CASUAL : DRAFT}${END}{"ok":true}`)(route),
    });
    await typeNotes(page);
    await page.click('.drafter__action');
    await page.waitForSelector('.drafter[data-phase="drafted"]');
    await page.keyboard.type('\nP.S. We launch in March.');
    const edited = await page.inputValue('#contact-message');
    await page.click('.drafter__tone');
    await page.click('[role="menuitemradio"]:has-text("Friendly & Casual")');
    await page.waitForFunction((casual: string) => (document.querySelector('#contact-message') as HTMLTextAreaElement).value === casual, CASUAL);
    expect(calls.at(-1)?.body).toEqual({ notes: NOTES, tone: 'casual' });
    expect(await page.getAttribute('.drafter__tone', 'aria-label')).toBe('Tone: Friendly & Casual');
    await page.click('.drafter__action--undo');
    expect(await page.inputValue('#contact-message')).toBe(edited);
    await page.click('.drafter__action--undo');
    expect(await page.inputValue('#contact-message')).toBe(NOTES);
    expect(await page.evaluate(() => document.activeElement?.id)).toBe('contact-message');
    await page.close();
  });

  it('under reduced motion the draft lands whole, without the streamed overlay or the climbing mark', async () => {
    const { page } = await open({ '/api/ai/outreach-drafter': stream(`${DRAFT}${END}{"ok":true}`, 500) }, { reducedMotion: 'reduce' });
    await typeNotes(page);
    await page.click('.drafter__action');
    expect(await page.textContent('.drafter__labels > span:not(.is-off)')).toBe('Drafting…');
    expect(await page.$eval('.stair-mark__cell--1', (el: Element) => getComputedStyle(el).animationName)).toBe('none');
    await page.waitForSelector('.drafter[data-phase="drafted"]');
    expect(await page.locator('.drafter__stream').count()).toBe(0);
    expect(await page.inputValue('#contact-message')).toBe(DRAFT);
    await page.close();
  });

  it.each([
    ['', 'Enter your email so I can reply.'],
    ['jane@example', 'That email looks incomplete. Check it and try again.'],
  ])('an email of "%s" shows "%s", moves focus to the field and sends nothing', async (email, line) => {
    const { page, calls } = await open({});
    await page.fill('#contact-name', 'Jane Doe');
    await page.fill('#contact-email', email);
    await page.click('.contact-send button');
    expect(await page.textContent('#contact-email-error')).toBe(line);
    expect(await page.getAttribute('#contact-email', 'aria-invalid')).toBe('true');
    expect(await page.getAttribute('#contact-email', 'aria-describedby')).toBe('contact-email-error');
    expect(await page.evaluate(() => document.activeElement?.id)).toBe('contact-email');
    expect(calls).toEqual([]);
    await page.close();
  });

  it('a field in error shows a focus ring when focused, beyond the 2 px edge it already has', async () => {
    const { page } = await open({});
    await page.fill('#contact-email', 'jane@example');
    await page.click('.contact-send button');
    const ring = () =>
      page.evaluate(() => {
        const style = getComputedStyle(document.querySelector('#contact-email')!);
        return { outline: style.outlineStyle === 'none' ? 'none' : `${style.outlineStyle} ${style.outlineWidth}`, border: style.borderTopWidth };
      });
    await page.keyboard.press('Shift+Tab');
    const away = await ring();
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.activeElement?.id)).toBe('contact-email');
    expect(await page.evaluate(() => document.querySelector('#contact-email')!.matches(':focus-visible'))).toBe(true);
    expect(away).toEqual({ outline: 'none', border: '2px' });
    expect(await ring()).toEqual({ outline: 'solid 2px', border: '2px' });
    await page.close();
  });

  it.each([
    ['refuses it', json(502, { ok: false, kind: 'failed' })],
    ['does not answer in time', json(504, { ok: false, kind: 'timeout' })],
  ])('when the send %s, the failure line shows and every field keeps its value', async (_case, answer) => {
    const { page } = await open({ '/api/contact': answer });
    await page.fill('#contact-name', 'Jane Doe');
    await page.fill('#contact-email', 'jane@example.com');
    await page.click('.contact-chip[data-label="Workshops"]');
    await page.fill('#contact-message', 'A two-day workshop for our UA team.');
    await page.click('.contact-send button');
    await page.waitForSelector('.contact-send__status .contact-marked');
    expect((await page.textContent('.contact-send__status'))?.trim()).toBe("That didn't go through. Try again, or email domi@dbenger.com.");
    expect(await page.inputValue('#contact-name')).toBe('Jane Doe');
    expect(await page.inputValue('#contact-email')).toBe('jane@example.com');
    expect(await page.inputValue('#contact-message')).toBe('A two-day workshop for our UA team.');
    expect(await page.getAttribute('.contact-chip[data-label="Workshops"]', 'aria-pressed')).toBe('true');
    await page.close();
  });

  it('a topic tapped on the phone before the form has hydrated is kept, shown at once and sent', async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const calls: Record<string, unknown>[] = [];
    await page.route('**/api/**', async (route: Route) => {
      calls.push(JSON.parse(route.request().postData() ?? '{}'));
      await route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' });
    });
    await page.goto(`${origin}/contact`);
    // the form is below the phone's first screen, so its island has not hydrated; the tap reaches the server's button
    expect(await page.getAttribute('.contact-send button', 'type')).toBe('button');
    await page.evaluate(() => document.querySelector<HTMLButtonElement>('.contact-chip[data-label="Workshops"]')!.click());
    expect(await page.getAttribute('.contact-chip[data-label="Workshops"]', 'aria-pressed')).toBe('true');
    expect(await page.getAttribute('.contact-send button', 'type')).toBe('button');
    await page.evaluate(() => document.querySelector('#contact-message')?.scrollIntoView({ block: 'center' }));
    await page.waitForFunction(() => document.querySelector('.contact-send button')?.getAttribute('type') === 'submit');
    expect(await page.$$eval('.contact-chip[aria-pressed="true"]', (els: Element[]) => els.map((el) => el.getAttribute('data-label')))).toEqual(['Workshops']);
    await page.fill('#contact-name', 'Jane Doe');
    await page.fill('#contact-email', 'jane@example.com');
    await page.fill('#contact-message', 'A two-day workshop for our UA team.');
    await page.click('.contact-send button');
    await page.waitForSelector('.receipt');
    expect(calls).toEqual([{ name: 'Jane Doe', email: 'jane@example.com', topic: 'Workshops', message: 'A two-day workshop for our UA team.', website: '' }]);
    await page.close();
  });

  it.each([
    ['a chosen chip', ['Workshops'], ['Workshops']],
    ['a cleared chip', ['Workshops', 'Workshops'], []],
  ])('with ?topic= in the address, %s before hydration wins over the address default: one chip at most', async (_case, taps, pressed) => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.goto(`${origin}/contact?topic=data-and-analytics`);
    expect(await page.getAttribute('.contact-send button', 'type')).toBe('button');
    for (const label of taps)
      await page.evaluate((l: string) => document.querySelector<HTMLButtonElement>(`.contact-chip[data-label="${l}"]`)!.click(), label);
    await page.evaluate(() => document.querySelector('#contact-message')?.scrollIntoView({ block: 'center' }));
    await page.waitForFunction(() => document.querySelector('.contact-send button')?.getAttribute('type') === 'submit');
    await page.waitForTimeout(200);
    expect(await page.$$eval('.contact-chip[aria-pressed="true"]', (els: Element[]) => els.map((el) => el.getAttribute('data-label')))).toEqual(pressed);
    await page.close();
  });

  /** /contact on the phone, painted with every module script (the island's, the page's own) held back until `release`;
   * every call to /api/* is recorded and answered with ok. */
  async function beforeScripts() {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const calls: { url: string; body: Record<string, unknown> }[] = [];
    await page.route('**/api/**', async (route: Route) => {
      const url = new URL(route.request().url()).pathname;
      calls.push({ url, body: JSON.parse(route.request().postData() ?? '{}') });
      await route.fulfill({ status: 200, contentType: 'application/json', body: url.includes('agenda') ? JSON.stringify({ items: [{ label: '0-5 min', text: 'Introductions' }] }) : '{"ok":true}' });
    });
    let release!: () => void;
    const gate = new Promise<void>((done) => (release = done));
    await page.route('**/_astro/**/*.js', async (route: Route) => {
      await gate;
      await route.continue();
    });
    await page.goto(`${origin}/contact`, { waitUntil: 'commit' });
    await page.waitForSelector('.agenda__button');
    return { page, calls, release };
  }
  const hydrate = async (page: Page) => {
    await page.evaluate(() => document.querySelector('#contact-message')?.scrollIntoView({ block: 'center' }));
    await page.waitForFunction(() => document.querySelector('.contact-send button')?.getAttribute('type') === 'submit', null, { timeout: 8000 });
  };

  it("a topic tapped before any of the page's module scripts arrive shows pressed at once and is kept by the island", async () => {
    const { page, release } = await beforeScripts();
    await page.click('.contact-chip[data-label="Data and analytics"]');
    expect(await page.getAttribute('.contact-chip[data-label="Data and analytics"]', 'aria-pressed')).toBe('true');
    release();
    await hydrate(page);
    await page.waitForTimeout(200);
    expect(await page.$$eval('.contact-chip[aria-pressed="true"]', (els: Element[]) => els.map((el) => el.getAttribute('data-label')))).toEqual(['Data and analytics']);
    await page.close();
  });

  it("from 1440 px the topic index's last line meets the computer's bottom edge; narrower it is not there and the hero is as before", async () => {
    for (const [width, shown] of [[1920, true], [1440, true], [1366, false], [1024, false], [390, false]] as const) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      await page.goto(`${origin}/contact`);
      const box = await page.evaluate(() => {
        const bottom = (s: string) => {
          const el = document.querySelector(s);
          return el ? Math.round(el.getBoundingClientRect().bottom + scrollY) : null;
        };
        const labels = [...document.querySelectorAll('.contact-topic-index__label')].map((l) => Math.round(l.getBoundingClientRect().height));
        return {
          shown: getComputedStyle(document.querySelector('.contact-topic-index')!).display !== 'none',
          index: bottom('.contact-topic-index'),
          computer: bottom('.computer--desk'),
          hero: bottom('.contact-hero'),
          lines: [...new Set(labels)],
        };
      });
      expect(box.shown, `${width}`).toBe(shown);
      if (shown) {
        expect(box.index, `${width}`).toBe(box.computer);
        // the index adds nothing to the hero's height, and every topic stays on one line
        expect(box.hero, `${width}`).toBe(box.computer);
        expect(box.lines, `${width}`).toEqual([20]);
      }
      await page.close();
    }
  });

  it("a topic pressed in the index before any of the page's module scripts arrive chooses its chip, lands on Send a Message, and the island keeps it", async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    let release!: () => void;
    const gate = new Promise<void>((done) => (release = done));
    await page.route('**/_astro/**/*.js', async (route: Route) => {
      await gate;
      await route.continue();
    });
    await page.goto(`${origin}/contact`, { waitUntil: 'commit' });
    await page.waitForSelector('#send-a-message .contact-chip');
    await page.click('a[data-topic-link="Measurement and attribution"]');
    await page.waitForFunction(() => Math.abs(document.getElementById('send-a-message')!.getBoundingClientRect().top - 64) < 2);
    expect(page.url()).toBe(`${origin}/contact`);
    expect(await page.$$eval('.contact-chip[aria-pressed="true"]', (els: Element[]) => els.map((el) => el.getAttribute('data-label')))).toEqual(['Measurement and attribution']);
    expect(await page.evaluate(() => document.activeElement?.getAttribute('data-label'))).toBe('Measurement and attribution');
    release();
    await page.waitForFunction(() => document.querySelector('.contact-send button')?.getAttribute('type') === 'submit', null, { timeout: 8000 });
    await page.waitForTimeout(200);
    expect(await page.$$eval('.contact-chip[aria-pressed="true"]', (els: Element[]) => els.map((el) => el.getAttribute('data-label')))).toEqual(['Measurement and attribution']);
    // after hydration a press on another topic moves the choice, and pressing it again keeps it
    await page.evaluate(() => scrollTo(0, 0));
    await page.click('a[data-topic-link="Workshops"]');
    await page.evaluate(() => scrollTo(0, 0));
    await page.click('a[data-topic-link="Workshops"]');
    await page.waitForTimeout(200);
    expect(await page.$$eval('.contact-chip[aria-pressed="true"]', (els: Element[]) => els.map((el) => el.getAttribute('data-label')))).toEqual(['Workshops']);
    await page.close();
  });

  /* Round 41 (Astra, Sol and Fable): the index's jump by key, in a short window, after a send, and under reduced motion
     switched on partway */
  const pressedTopics = (page: Page) =>
    page.$$eval('.contact-chip[aria-pressed="true"]', (els: Element[]) => els.map((el) => el.getAttribute('data-label')));
  /** Where what has focus is: its label or class, and whether all of it and its 4 px ring is in the window below the
   * sticky header. */
  const focusSeen = (page: Page) =>
    page.evaluate(() => {
      const el = document.activeElement as HTMLElement;
      const r = el.getBoundingClientRect();
      const pad = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
      return { what: el.getAttribute('data-label') ?? el.className, inView: r.top - 4 >= pad - 1 && r.bottom + 4 <= innerHeight + 1 };
    });

  it('Enter held on a topic keeps that topic chosen, however long it is held (Fable, round 41)', async () => {
    for (const repeats of [1, 2, 3]) {
      const { page, errors } = await open({});
      await page.evaluate(() => scrollTo(0, 0));
      await page.focus('a[data-topic-link="Workshops"]');
      await page.keyboard.down('Enter');
      // a key held down past the system's delay: Playwright sends each further press of a held key as a repeat
      for (let i = 0; i < repeats; i++) await page.keyboard.down('Enter');
      await page.keyboard.up('Enter');
      await page.waitForTimeout(100);
      expect(await pressedTopics(page), `${repeats} repeats`).toEqual(['Workshops']);
      expect((await focusSeen(page)).what).toBe('Workshops');
      // a new press of Enter on the chip is the chip's again
      await page.keyboard.press('Enter');
      expect(await pressedTopics(page), `${repeats} repeats, then Enter`).toEqual([]);
      expect(errors).toEqual([]);
      await page.close();
    }
  });

  it('after a message is sent, a topic pressed with Enter lands on the receipt with focus on its heading (Astra, Sol and Fable, round 41)', async () => {
    const { page, errors } = await open({ '/api/contact': json(200, { ok: true }) });
    await page.fill('#contact-name', 'Jane Doe');
    await page.fill('#contact-email', 'jane@example.com');
    await page.fill('#contact-message', 'An audit of our SKAdNetwork setup.');
    await page.click('.contact-send button');
    await page.waitForSelector('.receipt');
    await page.evaluate(() => scrollTo(0, 0));
    await page.focus('a[data-topic-link="Workshops"]');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => Math.abs(document.getElementById('send-a-message')!.getBoundingClientRect().top - 64) < 2);
    await page.waitForTimeout(300);
    expect(await focusSeen(page)).toEqual({ what: 'receipt__title', inView: true });
    // the next Tab goes on from the receipt, not back up to the hero
    const before: number = await page.evaluate(() => scrollY);
    await page.keyboard.press('Tab');
    await page.waitForTimeout(100);
    expect(await page.evaluate(() => document.activeElement?.closest('.contact-topic-index') === null)).toBe(true);
    expect(await page.evaluate(() => scrollY)).toBeGreaterThanOrEqual(before);
    expect(errors).toEqual([]);
    await page.close();
  });

  it.each([
    [320, 'reduce'],
    [320, 'no-preference'],
    [220, 'reduce'],
    [220, 'no-preference'],
  ] as const)("in a 1440 x %i window a topic pressed with Enter puts its focused chip in view (%s; Astra and Sol, round 41)", async (height, reducedMotion) => {
    const { page, errors } = await open({}, { viewport: { width: 1440, height }, reducedMotion });
    for (const label of ['Other', 'Workshops', 'AI agents and automation']) {
      await page.evaluate(() => scrollTo(0, 0));
      await page.waitForTimeout(50);
      await page.focus(`a[data-topic-link="${label}"]`);
      await page.keyboard.press('Enter');
      await page.waitForTimeout(reducedMotion === 'reduce' ? 100 : 1200);
      expect(await focusSeen(page), label).toEqual({ what: label, inView: true });
    }
    expect(errors).toEqual([]);
    await page.close();
  });

  // Fable, round 41: a Tab within 0.1 s of Enter stopped Chromium's glide short (the section's start at 230 px); landed
  // at once on the key, Chrome then carried the page 57 px past it, the heading under the header
  it('Tab pressed just after Enter lands Send a Message at its start, the next chip focused and in view (round 41)', async () => {
    const { page, errors } = await open({});
    await page.evaluate(() => scrollTo(0, 0));
    await page.waitForTimeout(100);
    await page.focus('a[data-topic-link="Workshops"]');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(80);
    await page.keyboard.press('Tab');
    await page.waitForTimeout(1300);
    expect(await focusSeen(page)).toEqual({ what: 'A role on your team', inView: true });
    expect(await page.evaluate(() => Math.round(document.getElementById('send-a-message')!.getBoundingClientRect().top))).toBe(64);
    expect(errors).toEqual([]);
    await page.close();
  });

  it('Shift+Tab during the glide leaves the chip it focuses in view, clear of the header (round 41)', async () => {
    const { page, errors } = await open({});
    await page.evaluate(() => scrollTo(0, 0));
    await page.waitForTimeout(100);
    await page.focus('a[data-topic-link="Workshops"]');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(80);
    await page.keyboard.press('Shift+Tab');
    await page.waitForTimeout(1300);
    // the chip before Workshops in the form's order
    expect(await focusSeen(page)).toEqual({ what: 'Strategy and advisory', inView: true });
    expect(errors).toEqual([]);
    await page.close();
  });

  /* Round 42 (Astra, Sol and Fable): the visitor's own input during and after the jump */
  const stillAt = async (page: Page) => {
    const a: number = await page.evaluate(() => scrollY);
    await page.waitForTimeout(300);
    return { a, b: await page.evaluate(() => scrollY) };
  };

  it('a wheel turned up during the topic jump stops it there, and the page is the visitor\'s (Astra and Sol, round 42)', async () => {
    const { page, errors } = await open({});
    await page.evaluate(() => scrollTo(0, 0));
    await page.waitForTimeout(100);
    await page.evaluate(() => {
      const stops: number[] = ((window as unknown as { stops: number[] }).stops = []);
      const native = window.scrollTo.bind(window);
      window.scrollTo = ((options: ScrollToOptions) => {
        if (options?.behavior === 'instant') stops.push(scrollY);
        return native(options);
      }) as typeof window.scrollTo;
    });
    await page.click('a[data-topic-link="Other"]');
    await page.waitForTimeout(120);
    await page.mouse.move(700, 450);
    await page.mouse.wheel(0, -400);
    await page.waitForTimeout(900);
    // the form did not come up under the header: the page stayed where the wheel took it, no lower than where the
    // takeover stopped it (its first instant scroll). How far short of the form depends on how far the glide had got,
    // which a slow first run moves (a fixed 300 px failed once in 8 runs on 48eb2801c, once in 5 on round 43's fixes)
    const { stops, end, top } = await page.evaluate(() => ({
      stops: (window as unknown as { stops: number[] }).stops,
      end: scrollY,
      top: Math.round(document.getElementById('send-a-message')!.getBoundingClientRect().top),
    }));
    expect(stops.length).toBeGreaterThan(0);
    expect(end).toBeLessThanOrEqual(stops[0]!);
    expect(top).toBeGreaterThan(80);
    const { a, b } = await stillAt(page);
    expect(b).toBe(a);
    expect(errors).toEqual([]);
    await page.close();
  });

  it('a wheel turned mostly sideways during the jump leaves it running, so reduced motion lands it at once (Sol, round 42)', async () => {
    const { page, errors } = await open({});
    await page.evaluate(() => scrollTo(0, 0));
    await page.waitForTimeout(100);
    await page.click('a[data-topic-link="Workshops"]');
    await page.waitForTimeout(60);
    await page.mouse.move(700, 450);
    await page.mouse.wheel(250, 2);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.waitForFunction(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
    await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))));
    expect(await page.evaluate(() => Math.round(document.getElementById('send-a-message')!.getBoundingClientRect().top))).toBe(64);
    const { a, b } = await stillAt(page);
    expect(b).toBe(a);
    expect(errors).toEqual([]);
    await page.close();
  });

  it('a key held down while a topic is pressed by mouse goes on repeating for the page (Astra, Sol and Fable, round 42)', async () => {
    const { page, errors } = await open({});
    await page.evaluate(() => scrollTo(0, 0));
    await page.waitForTimeout(100);
    // Arrow Down held from before the press: its repeats reach the chip that takes focus
    await page.keyboard.down('ArrowDown');
    await page.click('a[data-topic-link="Workshops"]');
    await page.waitForTimeout(1300);
    expect((await focusSeen(page)).what).toBe('Workshops');
    const before: number = await page.evaluate(() => scrollY);
    for (let i = 0; i < 6; i++) await page.keyboard.down('ArrowDown');
    await page.keyboard.up('ArrowDown');
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan(before);
    expect(await pressedTopics(page)).toEqual(['Workshops']);
    expect(errors).toEqual([]);
    await page.close();
  });

  it('a topic tapped twice chooses that topic and stays on the page, whatever the glide brings under the pointer (Fable, round 42)', async () => {
    const { page, errors } = await open({});
    // nothing leaves this machine: a ledger link the second tap might reach answers nothing
    await page.route((url: URL) => url.origin !== origin, (route: Route) => route.abort());
    const pages = page.context().pages().length;
    for (const label of ['AI agents and automation', 'Workshops', 'A role on your team', 'Data and analytics']) {
      for (const gap of [90, 120, 180, 260]) {
        await page.evaluate(() => scrollTo(0, 0));
        await page.waitForTimeout(600);
        const box = await page.locator(`a[data-topic-link="${label}"]`).boundingBox();
        const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
        await page.mouse.click(x, y);
        await page.waitForTimeout(gap);
        await page.mouse.click(x, y);
        await page.waitForTimeout(900);
        expect(page.url(), `${label} ${gap}`).toBe(`${origin}/contact`);
        expect(await pressedTopics(page), `${label} ${gap}`).toEqual([label]);
      }
    }
    expect(page.context().pages().length).toBe(pages);
    expect(errors).toEqual([]);
    await page.close();
  }, 60000);

  it('a topic double-clicked as the next topic glides under the pointer leaves focus on the chosen chip, and Tab goes on from the form (Astra, round 43)', async () => {
    const { page, errors } = await open({});
    await page.evaluate(() => scrollTo(0, 0));
    await page.waitForTimeout(600);
    const box = await page.locator('a[data-topic-link="AI agents and automation"]').boundingBox();
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await page.mouse.click(x, y);
    // the second press as the glide brings the next topic under the pointer
    await page.waitForFunction(
      ([x, y]: number[]) => {
        const link = document.elementFromPoint(x!, y!)?.closest('[data-topic-link]');
        return !!link && link.getAttribute('data-topic-link') !== 'AI agents and automation';
      },
      [x, y],
      { timeout: 1000 },
    );
    await page.mouse.click(x, y);
    await page.waitForTimeout(900);
    expect(await pressedTopics(page)).toEqual(['AI agents and automation']);
    expect(await focusSeen(page)).toEqual({ what: 'AI agents and automation', inView: true });
    await page.keyboard.press('Tab');
    await page.waitForTimeout(200);
    expect(await focusSeen(page)).toEqual({ what: 'Agentic engineering', inView: true });
    expect(errors).toEqual([]);
    await page.close();
  });

  it('a Shift-click on a topic right after a click on it opens the topic in a new window (Sol, round 44)', async () => {
    const { page, errors } = await open({});
    await page.evaluate(() => scrollTo(0, 0));
    await page.waitForTimeout(600);
    const box = await page.locator('a[data-topic-link="AI agents and automation"]').boundingBox();
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    // pressed as Sol did, through the DevTools protocol with Shift on the press itself: a Shift key going down first
    // would reach the focused chip and land the jump, and the press would find the form
    const cdp = await page.context().newCDPSession(page);
    const press = async (modifiers: number) => {
      for (const type of ['mousePressed', 'mouseReleased'])
        await cdp.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1, modifiers });
    };
    const opened = page.context().waitForEvent('page', { timeout: 5000 });
    await press(0);
    await press(8);
    const other = await opened;
    await other.waitForLoadState('domcontentloaded');
    expect(other.url()).toBe(`${origin}/contact?topic=ai-agents-and-automation#send-a-message`);
    await other.close();
    expect(await pressedTopics(page)).toEqual(['AI agents and automation']);
    expect(errors).toEqual([]);
    await page.close();
  });

  it('reduced motion switched on while a topic glides lands it at once (Sol, round 41)', async () => {
    const { page, errors } = await open({});
    await page.evaluate(() => scrollTo(0, 0));
    await page.waitForTimeout(100);
    await page.click('a[data-topic-link="Workshops"]');
    await page.waitForTimeout(75);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.waitForFunction(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
    await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))));
    const landed: number = await page.evaluate(() => scrollY);
    await page.waitForTimeout(500);
    expect(landed).toBeGreaterThan(0);
    expect(await page.evaluate(() => scrollY)).toBe(landed);
    expect(await page.evaluate(() => Math.round(document.getElementById('send-a-message')!.getBoundingClientRect().top))).toBe(64);
    expect(errors).toEqual([]);
    await page.close();
  });

  it("Generate Agenda pressed before any of the page's module scripts arrive works from the press and generates once they do", async () => {
    const { page, calls, release } = await beforeScripts();
    await page.fill('.agenda__goal', 'Plan our measurement audit');
    await page.click('.agenda__button');
    expect(await page.getAttribute('.agenda__button', 'data-state')).toBe('working');
    expect(await page.getAttribute('#agenda-result', 'aria-busy')).toBe('true');
    expect(await page.textContent('[data-agenda-early]')).toBe('Building your agenda…');
    release();
    await hydrate(page);
    await page.waitForSelector('.agenda__items', { state: 'attached', timeout: 8000 });
    expect(calls).toEqual([{ url: '/api/ai/agenda-builder', body: { goal: 'Plan our measurement audit' } }]);
    await page.close();
  });

  it('as the agenda goal nears its 500 characters a line under the field says how many are left (ruling 132b)', async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.goto(`${origin}/contact`);
    await page.evaluate(() => document.querySelector('.agenda__goal')?.scrollIntoView({ block: 'center' }));
    await page.waitForSelector('.agenda__button[data-ready]');
    const line = () =>
      page.evaluate(() => ({
        text: document.getElementById('agenda-left')?.textContent ?? null,
        describedBy: document.querySelector('.agenda__goal')!.getAttribute('aria-describedby'),
      }));
    await page.fill('.agenda__goal', 'g'.repeat(449));
    expect(await line()).toEqual({ text: null, describedBy: null });
    await page.fill('.agenda__goal', 'g'.repeat(455));
    expect(await line()).toEqual({ text: '45 characters left', describedBy: 'agenda-left' });
    await page.fill('.agenda__goal', 'g'.repeat(499));
    expect((await line()).text).toBe('1 character left');
    await page.close();
  });

  it("Generate Agenda pressed with no goal before the page's module scripts arrive takes the visitor to the goal field", async () => {
    const { page, calls, release } = await beforeScripts();
    await page.click('.agenda__button');
    expect(await page.evaluate(() => document.activeElement?.classList.contains('agenda__goal'))).toBe(true);
    expect(await page.getAttribute('.agenda__button', 'data-state')).toBeNull();
    release();
    await hydrate(page);
    await page.waitForTimeout(300);
    expect(calls).toEqual([]);
    await page.close();
  });

  it("the ledger's copy cell waits, disabled, for its script, and copies once it has arrived", async () => {
    const { page, release } = await beforeScripts();
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    expect(await page.isDisabled('.ledger__copy')).toBe(true);
    release();
    await expect.poll(() => page.isDisabled('.ledger__copy'), { timeout: 8000 }).toBe(false);
    await page.click('.ledger__copy');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('domi@dbenger.com');
    expect(await page.textContent('[data-copy-status]')).toBe('Email address copied');
    await page.close();
  });

  it('Generate Agenda pressed on the phone before the form has hydrated generates once it has, with the goal typed', async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const calls: Record<string, unknown>[] = [];
    await page.route('**/api/**', async (route: Route) => {
      calls.push(JSON.parse(route.request().postData() ?? '{}'));
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [{ label: '0-5 min', text: 'Introductions' }] }) });
    });
    await page.goto(`${origin}/contact`);
    expect(await page.getAttribute('.contact-send button', 'type')).toBe('button');
    await page.evaluate(() => {
      document.querySelector<HTMLTextAreaElement>('.agenda__goal')!.value = 'Plan our measurement audit';
      document.querySelector<HTMLButtonElement>('.agenda__button')!.click();
    });
    // from the press the button shows its staircase and the working line is said, once
    const said = () =>
      page.evaluate(() => [...document.querySelectorAll('.contact-rows [role="status"]')].map((el) => el.textContent).filter(Boolean));
    expect(
      await page.evaluate(() => {
        const button = document.querySelector('.agenda__button')!;
        const mark = button.querySelector('.stair-mark');
        return { state: button.getAttribute('data-state'), mark: !!mark && getComputedStyle(mark).display !== 'none' };
      }),
    ).toEqual({ state: 'working', mark: true });
    expect(await said()).toEqual(['Building your agenda…']);
    await page.evaluate(() => document.querySelector('#call-agenda')?.scrollIntoView({ block: 'center' }));
    await page.waitForFunction(() => document.querySelector('.contact-send button')?.getAttribute('type') === 'submit');
    await page.waitForSelector('.agenda__items', { timeout: 5000 }).catch(() => null);
    expect(calls).toEqual([{ goal: 'Plan our measurement audit' }]);
    expect(await said()).toEqual([]);
    expect(await page.$$eval('.agenda__item', (els: Element[]) => els.length)).toBe(1);
    await page.close();
  });

  /** Contact at 390 px with its island held back until `release`; the agenda answered after `delay` ms and counted; every
   * text the status regions of the rows take, in order. */
  const heldContact = async (delay = 0) => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const calls: Record<string, unknown>[] = [];
    await page.route('**/api/**', async (route: Route) => {
      calls.push(JSON.parse(route.request().postData() ?? '{}'));
      if (delay) await new Promise((ok) => setTimeout(ok, delay));
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [{ label: '0-5 min', text: 'Introductions' }] }) });
    });
    let release!: () => void;
    const gate = new Promise<void>((done) => (release = done));
    await page.route('**/_astro/ContactIsland.*.js', async (route: Route) => {
      await gate;
      await route.continue();
    });
    await page.goto(`${origin}/contact`);
    await page.evaluate(() => {
      const said: string[] = ((window as unknown as { said: string[] }).said = []);
      for (const region of document.querySelectorAll('.contact-rows [role="status"]'))
        new MutationObserver(() => region.textContent && said.push(region.textContent)).observe(region, { childList: true, subtree: true, characterData: true });
    });
    const hydrate = async () => {
      await page.evaluate(() => document.querySelector('#call-agenda')?.scrollIntoView({ block: 'center' }));
      release();
      await page.waitForFunction(() => document.querySelector('.contact-send button')?.getAttribute('type') === 'submit');
    };
    return { page, calls, hydrate };
  };

  it('Generate Agenda pressed before hydration: from the press the mark, a busy result and one working line; the goal sent is the one pressed', async () => {
    const { page, calls, hydrate } = await heldContact(800);
    await page.evaluate(() => {
      document.querySelector<HTMLTextAreaElement>('.agenda__goal')!.value = 'First goal';
      document.querySelector<HTMLButtonElement>('.agenda__button')!.click();
    });
    expect(
      await page.evaluate(() => ({
        state: document.querySelector('.agenda__button')!.getAttribute('data-state'),
        busy: document.getElementById('agenda-result')!.getAttribute('aria-busy'),
      })),
    ).toEqual({ state: 'working', busy: 'true' });
    // edited after the press: the field keeps the edit, the request keeps the goal as it was pressed
    await page.evaluate(() => (document.querySelector<HTMLTextAreaElement>('.agenda__goal')!.value = 'First goal, edited'));
    await hydrate();
    await page.waitForSelector('.agenda__items', { timeout: 5000 });
    expect(calls).toEqual([{ goal: 'First goal' }]);
    expect(await page.inputValue('.agenda__goal')).toBe('First goal, edited');
    const said = await page.evaluate(() => (window as unknown as { said: string[] }).said);
    expect(said.filter((s: string) => s === 'Building your agenda…')).toHaveLength(1);
    expect(await page.getAttribute('#agenda-result', 'aria-busy')).toBe('false');
    await page.close();
  });

  it('after a message is sent, Generate Agenda is the island\'s alone: one working line, the page script silent', async () => {
    const { page, calls } = await open({
      '/api/contact': json(200, { ok: true }),
      '/api/ai/agenda-builder': json(200, { items: [{ label: '0-5 min', text: 'Introductions' }] }, 600),
    });
    await page.fill('#contact-name', 'Jane Doe');
    await page.fill('#contact-email', 'jane@example.com');
    await page.fill('#contact-message', 'A two-day workshop for our UA team.');
    await page.click('.contact-send button');
    await page.waitForSelector('.receipt');
    expect(await page.locator('.contact-form').count()).toBe(0);
    await page.evaluate(() => {
      const said: string[] = ((window as unknown as { said: string[] }).said = []);
      for (const region of document.querySelectorAll('.contact-rows [role="status"]'))
        new MutationObserver(() => region.textContent && said.push(region.textContent)).observe(region, { childList: true, subtree: true, characterData: true });
    });
    await page.fill('.agenda__goal', 'Plan our measurement audit');
    await page.click('.agenda__button');
    await page.waitForSelector('.agenda__items', { timeout: 5000 });
    const said: string[] = await page.evaluate(() => (window as unknown as { said: string[] }).said);
    expect(said.filter((s: string) => s === 'Building your agenda…')).toHaveLength(1);
    expect(await page.textContent('[data-agenda-early]')).toBe('');
    expect(calls.filter((c) => c.url === '/api/ai/agenda-builder')).toHaveLength(1);
    await page.close();
  });

  it('Generate Agenda pressed before an island that never arrives lets go after ten seconds and says it failed', async () => {
    const { page, calls } = await heldContact();
    await page.evaluate(() => {
      document.querySelector<HTMLTextAreaElement>('.agenda__goal')!.value = 'Plan our measurement audit';
      document.querySelector<HTMLButtonElement>('.agenda__button')!.click();
    });
    expect(await page.getAttribute('.agenda__button', 'data-state')).toBe('working');
    await page.waitForTimeout(10500);
    expect(
      await page.evaluate(() => {
        const button = document.querySelector('.agenda__button')!;
        const failed = document.querySelector<HTMLElement>('[data-agenda-early-failed]')!;
        return {
          state: button.getAttribute('data-state'),
          disabled: button.getAttribute('aria-disabled'),
          busy: document.getElementById('agenda-result')!.getAttribute('aria-busy'),
          line: failed.checkVisibility() ? failed.textContent!.trim() : '',
          said: document.querySelector('[data-agenda-early]')!.textContent,
          goal: document.querySelector<HTMLTextAreaElement>('.agenda__goal')!.value,
        };
      }),
    ).toEqual({
      state: null,
      disabled: null,
      busy: 'false',
      line: "Couldn't build that agenda just now. Your goal is still here.",
      said: "Couldn't build that agenda just now. Your goal is still here.",
      goal: 'Plan our measurement audit',
    });
    expect(calls).toEqual([]);
    // a retry: the failure line goes as the new attempt starts, and the button shows it working
    await page.evaluate(() => document.querySelector<HTMLButtonElement>('.agenda__button')!.click());
    expect(
      await page.evaluate(() => ({
        line: document.querySelector<HTMLElement>('[data-agenda-early-failed]')!.checkVisibility(),
        state: document.querySelector('.agenda__button')!.getAttribute('data-state'),
        said: document.querySelector('[data-agenda-early]')!.textContent,
      })),
    ).toEqual({ line: false, state: 'working', said: 'Building your agenda…' });
    await page.close();
  }, 30000);

  it('Generate Agenda pressed before hydration with no goal takes the visitor to the goal field and queues nothing', async () => {
    const { page, calls, hydrate } = await heldContact();
    await page.evaluate(() => document.querySelector<HTMLButtonElement>('.agenda__button')!.click());
    expect(await page.evaluate(() => document.activeElement?.classList.contains('agenda__goal'))).toBe(true);
    await page.evaluate(() => (document.querySelector<HTMLTextAreaElement>('.agenda__goal')!.value = 'Edited after the click'));
    await hydrate();
    await page.waitForTimeout(800);
    expect(calls).toEqual([]);
    expect(await page.getAttribute('.agenda__button', 'data-state')).toBeNull();
    await page.close();
  });

  it('the Agenda mark holds still while its button is off screen and climbs again in view (ruling 111b)', async () => {
    const { page } = await open({ '/api/ai/agenda-builder': json(200, { items: [{ label: '0-5 min', text: 'Introductions' }] }, 4000) }, { viewport: { width: 390, height: 844 } });
    await page.fill('.agenda__goal', 'Plan our measurement audit');
    await page.click('.agenda__button');
    const play = () => page.evaluate(() => getComputedStyle(document.querySelector('.agenda__button .stair-mark__cell--1')!).animationPlayState);
    await page.waitForTimeout(150);
    expect(await play()).toBe('running');
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(300);
    expect(await play()).toBe('paused');
    await page.evaluate(() => document.querySelector('#call-agenda')?.scrollIntoView({ block: 'center' }));
    await page.waitForTimeout(300);
    expect(await play()).toBe('running');
    await page.close();
  });

  it('an agenda that arrives off screen waits there, paused at its start, and rises once it is seen (ruling 111b)', async () => {
    let release!: () => void;
    const gate = new Promise<void>((done) => (release = done));
    const { page, errors } = await open(
      {
        '/api/ai/agenda-builder': async (route: Route) => {
          await gate;
          await json(200, { items: [{ label: '0-5 min', text: 'Introductions' }] })(route);
        },
      },
      { viewport: { width: 390, height: 844 } },
    );
    await page.fill('.agenda__goal', 'Plan our measurement audit');
    await page.click('.agenda__button');
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForFunction(() => scrollY === 0);
    release();
    await page.waitForSelector('.agenda__items', { state: 'attached' });
    await page.waitForTimeout(400);
    const rise = () =>
      page.evaluate(() =>
        document
          .querySelector('.agenda__items')!
          .getAnimations()
          .map((a) => ({ name: (a as CSSAnimation).animationName, state: a.playState, at: Math.round(Number(a.currentTime)) })),
      );
    expect(await rise()).toEqual([{ name: 'contact-rise', state: 'paused', at: 0 }]);
    await page.evaluate(() => document.querySelector('.agenda__items')!.scrollIntoView({ block: 'center' }));
    await expect.poll(rise, { timeout: 2000 }).toEqual([]);
    expect(errors).toEqual([]);
    await page.close();
  });

  it('ignores a second press on Send while sending, then closes the fields into the receipt and moves focus to its heading', async () => {
    const { page, calls } = await open({ '/api/contact': json(200, { ok: true }, 500) });
    await page.fill('#contact-name', 'Jane Doe');
    await page.fill('#contact-email', 'jane@example.com');
    await page.click('.contact-chip[data-label="Measurement and attribution"]');
    await page.fill('#contact-message', 'An audit of our SKAdNetwork setup.');
    await page.click('.contact-send button');
    expect(await page.textContent('.contact-send button')).toBe('Sending…');
    expect(await page.getAttribute('.contact-send button', 'aria-disabled')).toBe('true');
    await page.click('.contact-send button', { force: true });
    await page.waitForSelector('.receipt');
    expect(calls).toEqual([
      {
        url: '/api/contact',
        body: { name: 'Jane Doe', email: 'jane@example.com', topic: 'Measurement and attribution', message: 'An audit of our SKAdNetwork setup.', website: '' },
      },
    ]);
    expect(await page.getAttribute('.receipt', 'role')).toBe('status');
    expect(await page.evaluate(() => document.activeElement?.textContent)).toBe('Message sent.');
    expect(await page.textContent('.receipt__line')).toBe("I'll reply to jane@example.com within 24 hours.");
    const rows = await page.$$eval('.receipt__row', (els: Element[]) => els.map((el) => [el.querySelector('dt')!.textContent, el.querySelector('dd')!.textContent]));
    expect(rows).toEqual([
      ['Name', 'Jane Doe'],
      ['Email', 'jane@example.com'],
      ['What can I help with?', 'Measurement and attribution'],
      ['Message', 'An audit of our SKAdNetwork setup.'],
    ]);
    expect(await page.locator('#contact-email').count()).toBe(0);
    await page.close();
  });

  it('builds the agenda as text under "Suggested 30-Min Structure:", ignoring a second press while it works', async () => {
    const items = [
      { label: 'Minutes 0 to 10', text: 'Where the reporting lives <b>today</b>.' },
      { label: 'Minutes 10 to 20', text: 'What BigQuery changes.' },
    ];
    const { page, calls } = await open({ '/api/ai/agenda-builder': json(200, { items }, 500) });
    await page.fill('.agenda__goal', 'Migrating our App Campaign reporting to BigQuery.');
    await page.click('.agenda__button');
    expect(await page.getAttribute('#agenda-result', 'aria-busy')).toBe('true');
    expect(await page.textContent('#agenda-result')).toBe('Building your agenda…');
    // the working line is said by its own status region; the visible one in the busy region is hidden from AT
    expect(await page.textContent('#call-agenda [role="status"]')).toBe('Building your agenda…');
    expect(await page.getAttribute('#agenda-result .agenda__status', 'aria-hidden')).toBe('true');
    expect(await page.locator('.agenda__button .stair-mark.is-climbing').count()).toBe(1);
    await page.click('.agenda__button', { force: true });
    await page.waitForSelector('.agenda__items');
    expect(calls).toEqual([{ url: '/api/ai/agenda-builder', body: { goal: 'Migrating our App Campaign reporting to BigQuery.' } }]);
    expect(await page.textContent('.agenda__label')).toBe('Suggested 30-Min Structure:');
    expect(await page.$$eval('.agenda__item', (els: Element[]) => els.map((el) => [el.children[0].textContent, el.children[1].textContent]))).toEqual(
      items.map((i) => [i.label, i.text]),
    );
    expect(await page.locator('.agenda__item b').count()).toBe(0);
    expect(await page.getAttribute('#agenda-result', 'aria-busy')).toBe('false');
    expect(await page.textContent('#call-agenda [role="status"]')).toBe('');
    await page.close();
  });

  it.each([
    [json(503, { ok: false, kind: 'unavailable' }), "My AI isn't available right now. Try again later, or email domi@dbenger.com."],
    [json(429, { ok: false, kind: 'busy', retryAfter: 12 }), 'Too many requests right now. Try again in 12 seconds.'],
    [json(504, { ok: false, kind: 'timeout' }), 'That took too long. Your goal is still here, so try again.'],
    [json(502, { ok: false, kind: 'failed' }), "Couldn't build that agenda just now. Your goal is still here."],
  ])('an agenda failure shows its line and keeps the goal (%#)', async (answer, line) => {
    const { page } = await open({ '/api/ai/agenda-builder': answer });
    await page.fill('.agenda__goal', 'Migrating our App Campaign reporting to BigQuery.');
    await page.click('.agenda__button');
    await page.waitForSelector('.agenda__status.contact-marked');
    expect((await page.textContent('#agenda-result'))?.trim()).toBe(line);
    expect(await page.inputValue('.agenda__goal')).toBe('Migrating our App Campaign reporting to BigQuery.');
    await page.close();
  });

  it('copies the address from the ledger and says so in a polite live region', async () => {
    const { page } = await open({});
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.click('.ledger__copy');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('domi@dbenger.com');
    expect(await page.textContent('[data-copy-status]')).toBe('Email address copied');
    expect(await page.getAttribute('.ledger__copy', 'aria-label')).toBe('Copy email address');
    // a second copy inside the 1.6 s window changes the region's text, so a screen reader says it again
    await page.click('.ledger__copy');
    await expect.poll(() => page.textContent('[data-copy-status]')).toBe('Email address copied\u00a0');
    await page.close();
  });

  it('when the clipboard refuses, selects the address so it can be copied by hand, and says so (ruling 235)', async () => {
    const { page } = await open({});
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    // a copy that worked first shows its check; the refused one after it takes the check away
    await page.click('.ledger__copy');
    await expect.poll(() => page.getAttribute('.ledger__copy', 'data-copied')).toBe('');
    await page.evaluate(() => {
      navigator.clipboard.writeText = () => Promise.reject(new DOMException('denied', 'NotAllowedError'));
    });
    await page.click('.ledger__copy');
    await expect.poll(() => page.evaluate(() => window.getSelection()?.toString())).toBe('domi@dbenger.com');
    expect(await page.textContent('[data-copy-status]')).toBe("Couldn't copy. The address is selected, ready to copy.");
    expect(await page.getAttribute('.ledger__copy', 'data-copied')).toBeNull();
    // a second refusal is said again, and the region falls quiet after 1.6 s as it does after a copy
    await page.click('.ledger__copy');
    await expect.poll(() => page.textContent('[data-copy-status]')).toBe("Couldn't copy. The address is selected, ready to copy.\u00a0");
    await expect.poll(() => page.textContent('[data-copy-status]'), { timeout: 4000 }).toBe('');
    await page.close();
  });

  it('without scripts the line under the inactive Send shows and points to email; with scripts it never shows (ruling 235)', async () => {
    const off = await browser.newPage({ viewport: { width: 1440, height: 900 }, javaScriptEnabled: false });
    await off.goto(`${origin}/contact`);
    const shown = await off.evaluate(() => {
      const line = document.querySelector<HTMLElement>('.contact-send__fallback')!;
      const send = document.querySelector('.contact-send button')!.getBoundingClientRect();
      const box = line.getBoundingClientRect();
      return { display: getComputedStyle(line).display, below: box.top >= send.bottom, left: Math.round(box.left - send.left), height: box.height };
    });
    expect(shown).toEqual({ display: 'block', below: true, left: 0, height: 20 });
    expect(await off.getAttribute('.contact-send__fallback a', 'href')).toBe(EMAIL);
    await off.close();
    const { page } = await open({});
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('.contact-send__fallback')!).display)).toBe('none');
    await page.close();
  });

  it('sets "Required" on the line of the Email label, to its right, and Email\'s box stays level with Name\'s (ruling 235)', async () => {
    const { page } = await open({});
    const boxes = await page.evaluate(() => {
      const box = (sel: string) => document.querySelector(sel)!.getBoundingClientRect();
      const label = box('label[for="contact-email"]');
      const need = box('.contact-field__need');
      return {
        // the word's 13 px box sits inside the label's 20 px line (they share its baseline)
        sameLine: need.top >= label.top && need.bottom <= label.bottom,
        gap: Math.round(need.left - label.right),
        row: box('.contact-field__label').height,
        level: box('#contact-email').top - box('#contact-name').top,
      };
    });
    expect(boxes).toEqual({ sameLine: true, gap: 8, row: 20, level: 0 });
    await page.close();
  });

  it('"Write another message" on the receipt brings the fields back with the name and email kept and focus on Message (ruling 235)', async () => {
    const { page, calls } = await open({ '/api/contact': json(200, { ok: true }) });
    await page.fill('#contact-name', 'Jane Doe');
    await page.fill('#contact-email', 'jane@example.com');
    await page.click('.contact-chip[data-label="Measurement and attribution"]');
    await page.fill('#contact-message', 'An audit of our SKAdNetwork setup.');
    await page.click('.contact-send button');
    await page.waitForSelector('.receipt');
    // the button sits after the read-back, outside the receipt's status region, one Tab from its heading
    expect(await page.evaluate(() => document.querySelector('.receipt__again button')!.closest('[role="status"]'))).toBeNull();
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.activeElement?.textContent)).toBe('Write another message');
    await page.keyboard.press('Enter');
    await page.waitForSelector('#contact-message');
    const state = await page.evaluate(() => {
      const value = (sel: string) => document.querySelector<HTMLInputElement>(sel)!.value;
      const field = document.querySelector('#contact-message')!.getBoundingClientRect();
      return {
        values: [value('#contact-name'), value('#contact-email'), value('#contact-message')],
        pressed: [...document.querySelectorAll('.contact-chip[aria-pressed="true"]')].length,
        focused: document.activeElement?.id,
        inView: field.top >= 0 && field.top < innerHeight,
      };
    });
    expect(state).toEqual({ values: ['Jane Doe', 'jane@example.com', ''], pressed: 0, focused: 'contact-message', inView: true });
    await page.keyboard.type('A second note.');
    await page.click('.contact-send button');
    await page.waitForSelector('.receipt');
    expect(calls.map((call) => call.body.message)).toEqual(['An audit of our SKAdNetwork setup.', 'A second note.']);
    expect(calls[1].body).toMatchObject({ name: 'Jane Doe', email: 'jane@example.com' });
    expect(calls[1].body.topic).toBeUndefined();
    await page.close();
  });

  it('draws the edge of every field and topic chip at 3:1 or more against the page (WCAG 1.4.11, ruling 124)', async () => {
    const { page } = await open({});
    const ratios = await page.evaluate(() => {
      const lum = (rgb: string) => {
        const [r, g, b] = (rgb.match(/\d+(\.\d+)?/g) ?? []).slice(0, 3).map((v) => {
          const c = Number(v) / 255;
          return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const ground = lum(getComputedStyle(document.body).backgroundColor);
      return [...document.querySelectorAll<HTMLElement>('.contact-input, .contact-chip[aria-pressed="false"], .drafter__box, .agenda__goal')].map((el) => {
        const edge = lum(getComputedStyle(el).borderTopColor);
        const [hi, lo] = edge > ground ? [edge, ground] : [ground, edge];
        return { el: el.className.split(' ')[0], ratio: Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100 };
      });
    });
    expect(ratios.length).toBeGreaterThan(5);
    for (const { el, ratio } of ratios) expect(ratio, el).toBeGreaterThanOrEqual(3);
    await page.close();
  });

  it('gives the topic chips 44 px of height on the phone and 36 on the desktop', async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.goto(`${origin}/contact`);
    const phone = await page.$$eval('.contact-chip', (els: Element[]) => els.map((el) => el.getBoundingClientRect().height));
    await page.setViewportSize({ width: 1440, height: 900 });
    const desk = await page.$$eval('.contact-chip', (els: Element[]) => els.map((el) => el.getBoundingClientRect().height));
    expect(new Set(phone)).toEqual(new Set([44]));
    expect(new Set(desk)).toEqual(new Set([36]));
    await page.close();
  });

  const TONE_NAMES = ['Professional', 'Friendly & Casual', 'Direct & Punchy'];
  /** Chooses a tone from the menu by keyboard: Home, then down to the tone's place, then Enter. The menu takes focus
   * on its toggle event, a task after it opens, so the keys wait for it. */
  const chooseTone = async (page: Page, index: number) => {
    await page.click('.drafter__tone');
    await page.waitForFunction(() => document.activeElement?.getAttribute('role') === 'menuitemradio');
    await page.keyboard.press('Home');
    for (let i = 0; i < index; i++) await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await page.waitForFunction(
      (name: string) => document.querySelector('.drafter__tone')?.getAttribute('aria-label') === `Tone: ${name}`,
      TONE_NAMES[index],
    );
  };
  it.each([
    ['Tab', 'drafter__action'],
    ['Shift+Tab', 'contact-message'],
  ])('%s in the open tone menu closes it and moves on from its button', async (key, next) => {
    const { page } = await open({});
    await typeNotes(page);
    await page.waitForSelector('.drafter__unit[data-shown]');
    await page.click('.drafter__tone');
    await page.waitForFunction(() => document.activeElement?.getAttribute('role') === 'menuitemradio');
    await page.keyboard.press(key);
    await page.waitForTimeout(100);
    const at = await page.evaluate(() => ({ id: document.activeElement?.id, cls: document.activeElement?.className }));
    expect(next === 'contact-message' ? at.id : String(at.cls).split(' ')[0]).toBe(next);
    expect(await page.evaluate(() => document.querySelector('.drafter__menu')!.matches(':popover-open'))).toBe(false);
    expect(await page.getAttribute('.drafter__tone', 'aria-expanded')).toBe('false');
    await page.close();
  });

  it.each([390, 1440])('at %i px, the open tone menu stays in sight once its button scrolls away, so Arrow Down reaches a visible option', async (width) => {
    const { page } = await open({}, { viewport: { width, height: 844 } });
    await typeNotes(page);
    await page.waitForSelector('.drafter__unit[data-shown]');
    await page.click('.drafter__tone');
    await page.waitForFunction(() => document.activeElement?.getAttribute('role') === 'menuitemradio');
    await page.evaluate(() => window.scrollBy(0, document.querySelector('.drafter__tone')!.getBoundingClientRect().bottom + 200));
    await page.waitForTimeout(150);
    await page.keyboard.press('ArrowDown');
    const box = await page.evaluate(() => {
      const r = document.activeElement!.getBoundingClientRect();
      return { option: document.activeElement!.getAttribute('role'), inSight: r.top >= 0 && r.bottom <= window.innerHeight };
    });
    expect(box).toEqual({ option: 'menuitemradio', inSight: true });
    await page.close();
  });

  it('a draft asked for and scrolled away from waits off screen, then lands without scrolling the visitor back', async () => {
    const { page } = await open({ '/api/ai/outreach-drafter': stream(`${DRAFT}${END}{"ok":true}`, 300) }, { viewport: { width: 390, height: 844 } });
    await typeNotes(page);
    await page.waitForSelector('.drafter__unit[data-shown]');
    await page.click('.drafter__action');
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(2500);
    // off screen the reveal waits, and the page stays where the visitor took it
    expect(await page.evaluate(() => Math.round(window.scrollY))).toBe(0);
    expect(await page.getAttribute('.drafter', 'data-phase')).toBe('drafting');
    await page.evaluate(() => document.querySelector('#contact-message')?.scrollIntoView({ block: 'center' }));
    const at = await page.evaluate(() => Math.round(window.scrollY));
    await page.waitForSelector('.drafter[data-phase="drafted"]', { timeout: 10000 });
    expect(await page.inputValue('#contact-message')).toBe(DRAFT);
    expect(await page.evaluate(() => Math.round(window.scrollY))).toBe(at);
    await page.close();
  });

  const unitFit = (page: Page) =>
    page.evaluate(() => {
      const bar = document.querySelector('.drafter__bar')!.getBoundingClientRect();
      const unit = document.querySelector('.drafter__unit')!;
      const halves = [...unit.querySelectorAll<HTMLElement>('.drafter__tone, .drafter__action')];
      return {
        stacked: getComputedStyle(unit).flexDirection === 'column',
        inside: unit.getBoundingClientRect().right <= bar.right - 8 + 0.5,
        clipped: halves.filter((half) => half.scrollWidth > half.clientWidth + 0.5).map((half) => half.className),
      };
    });

  it.each([320, 360, 375, 390])('at %i px every tone fits the drafter bar: no half clipped, stacked below 390', async (width) => {
    const { page } = await open({}, { viewport: { width, height: 800 } });
    await typeNotes(page);
    await page.waitForSelector('.drafter__unit[data-shown]');
    for (const index of [0, 1, 2]) {
      await chooseTone(page, index);
      expect(await unitFit(page), `tone ${index}`).toEqual({ stacked: width < 390, inside: true, clipped: [] });
    }
    await page.close();
  });

  it.each([320, 390])('at %i px both drafter halves take 44 px of pointer', async (width) => {
    const { page } = await open({}, { viewport: { width, height: 800 } });
    await typeNotes(page);
    await page.waitForSelector('.drafter__unit[data-shown]');
    await page.waitForTimeout(300);
    const reach = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('.drafter__tone, .drafter__action')].map((half) => {
        const box = half.getBoundingClientRect();
        const x = box.left + box.width / 2;
        let hits = 0;
        for (let y = Math.floor(box.top) - 12; y <= Math.ceil(box.bottom) + 12; y++) {
          const hit = document.elementFromPoint(x, y);
          if (hit && half.contains(hit)) hits++;
        }
        return hits;
      }));
    expect(reach.every((hits: number) => hits >= 44), String(reach)).toBe(true);
    await page.close();
  });

  it('the tone menu opens over its button when the screen has no room below, and every tone is reachable', async () => {
    const { page } = await open({}, { viewport: { width: 390, height: 844 } });
    await typeNotes(page);
    await page.waitForSelector('.drafter__unit[data-shown]');
    await page.waitForTimeout(300);
    // the bar at the foot of the screen, as a visitor scrolling down to it meets it
    await page.evaluate(() => {
      const bottom = document.querySelector('.drafter__tone')!.getBoundingClientRect().bottom;
      window.scrollBy(0, bottom - window.innerHeight + 12);
    });
    await page.click('.drafter__tone');
    const place = await page.evaluate(() => {
      const menu = document.querySelector('.drafter__menu')!.getBoundingClientRect();
      const tone = document.querySelector('.drafter__tone')!.getBoundingClientRect();
      return { top: menu.top, bottom: menu.bottom, toneTop: tone.top, height: window.innerHeight };
    });
    expect(place.top).toBeGreaterThanOrEqual(0);
    expect(place.bottom).toBeLessThanOrEqual(place.toneTop);
    await page.click('[role="menuitemradio"]:has-text("Direct & Punchy")');
    expect(await page.getAttribute('.drafter__tone', 'aria-label')).toBe('Tone: Direct & Punchy');
    await page.close();
  });

  it('draws the three section marks at 16 px, as the board does', async () => {
    const { page } = await open({});
    const sizes = await page.$$eval('.contact-row__mark svg', (marks: Element[]) =>
      marks.map((mark) => {
        const box = mark.getBoundingClientRect();
        return `${box.width}x${box.height}`;
      }));
    expect(sizes).toEqual(['16x16', '16x16', '16x16']);
    await page.close();
  });

  /* Round 43 (Astra): in each engine, the visitor's wheel moves the page from where the glide was when it turned, and a
     press elsewhere right after the jump is the visitor's next choice */
  describe.each((['chromium', 'webkit', 'firefox'] as const).filter((e) => existsSync(loadPlaywright()[e].executablePath())))(
    'the topic jump in %s (Astra, rounds 43 and 44)',
    (engine) => {
      let own: { newPage(options?: object): Promise<Page>; close(): Promise<void> };
      beforeAll(async () => {
        own = await loadPlaywright()[engine].launch();
      }, 60000);
      afterAll(async () => {
        await own?.close();
      });
      const ready = async (options: object = {}) => {
        const page = await own.newPage({ viewport: { width: 1440, height: 900 }, ...options });
        const errors: string[] = [];
        page.on('pageerror', (e: Error) => errors.push(String(e)));
        await page.route('**/api/**', (route: Route) => route.fulfill({ status: 503, contentType: 'application/json', body: '{"ok":false,"kind":"unavailable"}' }));
        await page.goto(`${origin}/contact`);
        await page.evaluate(() => document.querySelector('#contact-message')?.scrollIntoView({ block: 'center' }));
        await page.waitForFunction(() => document.querySelector('.contact-send button')?.getAttribute('type') === 'submit');
        await page.evaluate(() => scrollTo(0, 0));
        await page.waitForTimeout(300);
        return { page, errors };
      };

      // Firefox let its smooth scroll run on and added the wheel to where it was going: 200 px up at 275 ended at 522,
      // 40 px up at 509 at 682 (Fable: a turn of 400 ends above where it began and looks like a stop, a small one does not).
      // Measured from where the takeover stopped the page (its first instant scroll): Chromium and WebKit have moved the
      // page by the wheel before the page hears it, and Chromium folds a wheel turned during a smooth scroll into it, so
      // stopping that leaves the page where it was
      it.each([-400, -40, 200])('a wheel turned %i px during the glide moves the page from where the glide was, not from where it was going', async (delta) => {
        const { page, errors } = await ready();
        await page.evaluate(() => {
          const stops: number[] = ((window as unknown as { stops: number[] }).stops = []);
          const native = window.scrollTo.bind(window);
          window.scrollTo = ((options: ScrollToOptions) => {
            if (options?.behavior === 'instant') stops.push(scrollY);
            return native(options);
          }) as typeof window.scrollTo;
        });
        await page.mouse.move(700, 450);
        await page.evaluate(() => document.querySelector<HTMLElement>('a[data-topic-link="Other"]')!.click());
        await page.waitForTimeout(80);
        await page.mouse.wheel(0, delta);
        await page.waitForTimeout(900);
        const { stops, end, dest } = await page.evaluate(() => ({
          stops: (window as unknown as { stops: number[] }).stops,
          end: scrollY,
          dest: Math.round(document.getElementById('send-a-message')!.getBoundingClientRect().top + scrollY) - 64,
        }));
        expect(stops.length).toBeGreaterThan(0);
        const from = stops[0]!;
        if (delta < 0) expect(end, `stopped at ${from}, landing ${dest}`).toBeLessThanOrEqual(from);
        else expect(end, `stopped at ${from}, landing ${dest}`).toBeLessThanOrEqual(from + delta + 40);
        await page.waitForTimeout(300);
        expect(await page.evaluate(() => scrollY)).toBe(end);
        expect(errors).toEqual([]);
        await page.close();
      }, 30000);

      // a click on Other 220 ms after a jump under reduced motion was swallowed, and Workshops stayed chosen
      it("a different chip pressed right after the jump lands is the visitor's next choice", async () => {
        const { page, errors } = await ready({ viewport: { width: 1500, height: 900 }, reducedMotion: 'reduce' });
        await page.click('a[data-topic-link="Workshops"]');
        await page.waitForTimeout(220);
        await page.click('.contact-chip[data-label="Other"]');
        expect(await pressedTopics(page)).toEqual(['Other']);
        expect(errors).toEqual([]);
        await page.close();
      }, 30000);

      /* Astra, round 44: at 1440 x 600 under reduced motion, with Measurement and attribution at (610, 312), the jump
         brings a chip under the pointer. A second press caught in the half second but let go after it chose that chip,
         and after a choice elsewhere a third press back at that spot was swallowed */
      const pressAtTopic = async (page: Page) => {
        const first = await page.evaluate(() => {
          const link = document.querySelector('[data-topic-link="Measurement and attribution"]')!;
          scrollTo(0, scrollY + link.getBoundingClientRect().top - 302);
          return document.elementFromPoint(610, 312)?.closest('a')?.getAttribute('data-topic-link');
        });
        expect(first).toBe('Measurement and attribution');
        await page.mouse.click(610, 312);
      };
      const chipAt = (page: Page) =>
        page.evaluate(() => document.elementFromPoint(610, 312)?.closest('.contact-chip')?.getAttribute('data-label') ?? null);

      it('a second press caught in the half second and let go after it presses nothing', async () => {
        const { page, errors } = await ready({ viewport: { width: 1440, height: 600 }, reducedMotion: 'reduce' });
        await pressAtTopic(page);
        expect(await chipAt(page)).not.toBeNull();
        await page.waitForTimeout(350);
        await page.mouse.down();
        await page.waitForTimeout(225);
        await page.mouse.up();
        expect(await pressedTopics(page)).toEqual(['Measurement and attribution']);
        expect(await page.evaluate(() => document.activeElement?.getAttribute('data-label'))).toBe('Measurement and attribution');
        expect(errors).toEqual([]);
        await page.close();
      }, 30000);

      it('after a choice elsewhere, a press back where the topic was is a choice of its own', async () => {
        const { page, errors } = await ready({ viewport: { width: 1440, height: 600 }, reducedMotion: 'reduce' });
        await pressAtTopic(page);
        await page.waitForTimeout(140);
        await page.click('.contact-chip[data-label="Data and analytics"]');
        expect(await pressedTopics(page)).toEqual(['Data and analytics']);
        await page.waitForTimeout(130);
        const under = await chipAt(page);
        expect(under).not.toBeNull();
        expect(under).not.toBe('Data and analytics');
        await page.mouse.click(610, 312);
        expect(await pressedTopics(page)).toEqual([under]);
        expect(errors).toEqual([]);
        await page.close();
      }, 30000);
    },
  );
});
