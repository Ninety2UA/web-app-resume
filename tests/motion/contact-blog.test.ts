// The Contact and Blog hero computers on real markup: each screen is rendered by Astro's container, put in a JSDOM
// page, and driven with vitest's fake timers (requestAnimationFrame on the faked setTimeout and performance clock), a
// stubbed IntersectionObserver (the test says how much of the screen is on screen) and a stubbed matchMedia (reduced
// motion, desktop or phone). JSDOM has no layout, so these tests prove when and what each scene draws, not where; the
// built browser checks (contact-blog.built.test.ts) cover positions, widths and the real frame loop.
// @vitest-environment node
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
// @ts-expect-error jsdom ships no types and @types/jsdom is not installed
import { JSDOM } from 'jsdom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import BlogDesk from '../../src/components/blog/BlogDesk.astro';
import ContactScreen from '../../src/components/contact/ContactScreen.astro';
import { mountBlogHero } from '../../src/motion/scenes/blog-hero';
import { mountContactHero } from '../../src/motion/scenes/contact-hero';

let container: AstroContainer;
beforeAll(async () => {
  container = await AstroContainer.create();
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
});
afterEach(() => {
  vi.useRealTimers();
});

type Stage = Awaited<ReturnType<typeof stage>>;

/** A page holding `markup`, with the motion-relevant browser parts stubbed. */
async function stage(markup: string, { reduce = false, desktop = true } = {}) {
  const dom = new JSDOM(`<!doctype html><html><head></head><body>${markup}</body></html>`, { url: 'https://dbenger.com/' });
  const win = dom.window;
  const doc: Document = win.document;
  const observers: { cb: (entries: object[]) => void; targets: Element[] }[] = [];
  win.IntersectionObserver = class {
    targets: Element[] = [];
    constructor(public cb: (entries: object[]) => void) {
      observers.push(this);
    }
    observe(el: Element) {
      this.targets.push(el);
    }
    unobserve() {}
    disconnect() {}
  };
  win.matchMedia = (query: string) => ({
    media: query,
    matches: query.includes('reduce') ? reduce : query.includes('min-width') ? desktop : false,
    addEventListener() {},
    removeEventListener() {},
  });
  // frames on the faked timers: a frame every 16 ms of fake time, stamped with the faked clock
  win.requestAnimationFrame = vi.fn((cb: (time: number) => void) => setTimeout(() => cb(performance.now()), 16));
  win.cancelAnimationFrame = vi.fn((id: ReturnType<typeof setTimeout>) => clearTimeout(id));
  Object.defineProperty(win, 'performance', { configurable: true, value: performance });
  let hidden = false;
  Object.defineProperty(doc, 'hidden', { configurable: true, get: () => hidden });
  return {
    win,
    doc,
    raf: win.requestAnimationFrame as ReturnType<typeof vi.fn>,
    /** Tells every observer of `el` that this fraction of it is on screen. */
    show(el: Element, ratio: number) {
      for (const o of observers.filter((o) => o.targets.includes(el)))
        o.cb([{ target: el, isIntersecting: ratio > 0, intersectionRatio: ratio }]);
    },
    tab(visible: boolean) {
      hidden = !visible;
      doc.dispatchEvent(new win.Event('visibilitychange'));
    },
  };
}
const wait = (seconds: number) => vi.advanceTimersByTimeAsync(Math.round(seconds * 1000));
const style = (el: Element | null, prop: string) => (el as HTMLElement | null)?.style.getPropertyValue(prop) ?? '';
const text = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

describe('the Contact hero computer', () => {
  let markup = '';
  beforeAll(async () => {
    markup = await container.renderToString(ContactScreen, {});
  });
  const parts = (s: Stage, layout: 'desk' | 'phone') => {
    const root = s.doc.querySelector<HTMLElement>('[data-contact-screen]')!;
    const at = root.querySelector(`[data-screen-layout="${layout}"]`)!;
    return {
      root,
      at,
      other: root.querySelector(`[data-screen-layout="${layout === 'desk' ? 'phone' : 'desk'}"]`)!,
      mail: at.querySelector('[data-screen-window]')!,
      book: at.querySelector('[data-screen-book]')!,
      form: at.querySelector('[data-screen-form]')!,
      sent: at.querySelector('[data-screen-sent]')!,
      pointer: at.querySelector('[data-screen-pointer]')!,
      emailLabel: at.querySelector('[data-screen-app="email"] .contact-screen__app-label')!,
      callLabel: at.querySelector('[data-screen-app="call"] .contact-screen__app-label')!,
    };
  };

  it("holds the receipt and the Book a call window hidden behind the still, in the page's own words", async () => {
    const s = await stage(markup);
    for (const layout of ['desk', 'phone'] as const) {
      const { at, sent, book } = parts(s, layout);
      expect(text(sent.querySelector('.contact-screen__sent-heading'))).toBe('Message sent.');
      expect(text(sent.querySelector('.contact-screen__sent-line'))).toBe("I'll reply to jane@example.com within 24 hours.");
      expect(text(book.querySelector('.contact-screen__titlebar'))).toBe('Book a call');
      expect([...book.querySelectorAll('.contact-screen__step-title')].map(text)).toEqual(['Discovery call', 'Tailored proposal', 'Execution & delivery']);
      // the phone leaves the step sentences out, as the Collaboration phone leaves out its row sentences
      expect(book.querySelectorAll('.contact-screen__step-text').length).toBe(layout === 'desk' ? 3 : 0);
      expect([...book.querySelectorAll('.contact-screen__book-row > span')].map(text)).toEqual(['Book a call', 'Book a 30-minute call']);
      // the still is the Send a Message window: it comes first, and nothing in the screen takes focus
      expect(text(at.querySelector('[data-screen-window] .contact-screen__titlebar'))).toBe('Send a Message');
    }
    expect(s.doc.querySelectorAll('[data-contact-screen] :is(a, button, input, textarea, [tabindex])').length).toBe(0);
  });

  it('with reduced motion keeps its designed still and requests no animation frame', async () => {
    const s = await stage(markup, { reduce: true });
    const { root } = parts(s, 'desk');
    const still = root.outerHTML;
    mountContactHero(root, { win: s.win });
    s.show(root, 1);
    await wait(16);
    expect(root.outerHTML).toBe(still);
    expect(s.raf).not.toHaveBeenCalled();
  });

  for (const desktop of [true, false]) {
    const layout = desktop ? 'desk' : 'phone';
    it(`${layout}: starts from its still and plays the loop: sends, closes, opens Book a call, closes, opens Email again`, async () => {
      const s = await stage(markup, { desktop });
      const { root, other, mail, book, form, sent, emailLabel, callLabel } = parts(s, layout);
      const otherStill = other.outerHTML;
      mountContactHero(root, { win: s.win });
      s.show(root, 1);
      await wait(0.1);
      // the first frame is the still: Send a Message open on the draft, Email selected
      expect(style(mail, 'visibility')).toBe('visible');
      expect(style(book, 'visibility')).toBe('hidden');
      expect(style(sent, 'visibility')).toBe('hidden');
      expect(style(form, 'opacity')).toBe('1');
      expect(style(emailLabel, 'background-color')).toContain('100%');
      expect(style(callLabel, 'background-color')).toContain(' 0%');
      // sent: the form goes, the foot rises, the receipt holds
      await wait(1.4);
      expect(style(sent, 'visibility')).toBe('visible');
      expect(style(sent, 'opacity')).toBe('1');
      expect(style(form, 'visibility')).toBe('hidden');
      // closed; Book a call opened out of its icon, its label selected, Email let go
      await wait(4);
      expect(style(mail, 'visibility')).toBe('hidden');
      expect(style(book, 'visibility')).toBe('visible');
      expect(style(callLabel, 'background-color')).toContain('100%');
      expect(style(emailLabel, 'background-color')).toContain(' 0%');
      // Book a call closed, Email open again on the drafted Example, no receipt
      await wait(5.6);
      expect(style(book, 'visibility')).toBe('hidden');
      expect(style(mail, 'visibility')).toBe('visible');
      expect(style(form, 'visibility')).toBe('visible');
      expect(style(sent, 'visibility')).toBe('hidden');
      // the seam: 15 s on, the same frame as the start
      await wait(4);
      expect(style(mail, 'visibility')).toBe('visible');
      expect(style(sent, 'visibility')).toBe('hidden');
      // the other layout is never written
      expect(other.outerHTML).toBe(otherStill);
    });
  }

  it('advances no frames while under 15% on screen, and none in a hidden tab', async () => {
    const s = await stage(markup);
    const { root, pointer, sent } = parts(s, 'desk');
    mountContactHero(root, { win: s.win });
    s.show(root, 0.1);
    await wait(0.1);
    const at = style(pointer, 'transform');
    await wait(3);
    expect(style(pointer, 'transform')).toBe(at);
    expect(style(sent, 'visibility')).toBe('hidden');
    s.show(root, 1);
    s.tab(false);
    await wait(3);
    expect(style(sent, 'visibility')).toBe('hidden');
    s.tab(true);
    await wait(1.4);
    expect(style(sent, 'visibility')).toBe('visible');
  });
});

describe('the Blog hero computer', () => {
  let markup = '';
  beforeAll(async () => {
    markup = await container.renderToString(BlogDesk, {});
  });
  const parts = (s: Stage, layout: 'desk' | 'phone') => {
    const root = s.doc.querySelector<HTMLElement>('[data-blog-desk]')!;
    const at = root.querySelector(layout === 'desk' ? '.blog-desk__desktop' : '.blog-desk__phone')!;
    return {
      root,
      at,
      other: root.querySelector(layout === 'desk' ? '.blog-desk__phone' : '.blog-desk__desktop')!,
      window: at.querySelector('[data-desk-window]')!,
      caret: at.querySelector('[data-desk-caret]')!,
      pointer: at.querySelector('[data-desk-pointer]')!,
      lines: [...at.querySelectorAll<HTMLElement>('[data-desk-line]')],
    };
  };

  it('lays out the lines the caret writes from the start, the unwritten ones empty, and keeps the drawn lines', async () => {
    const s = await stage(markup);
    const desk = parts(s, 'desk');
    const phone = parts(s, 'phone');
    // desktop: the third paragraph's two lines (91 and 44, the caret's), its third line and a fourth paragraph
    expect(desk.lines.map((l) => l.getAttribute('data-desk-line'))).toEqual(['2-0', '2-1', '2-2', '3-0']);
    expect(desk.lines.map((l) => l.style.getPropertyValue('inline-size'))).toEqual(['91%', '44%', '0%', '0%']);
    // phone: the second paragraph's two lines (92 and 40) and the third, which opens its own room when it is written
    expect(phone.lines.map((l) => l.getAttribute('data-desk-line'))).toEqual(['1-0', '1-1', '1-2']);
    expect(phone.lines.map((l) => l.style.getPropertyValue('inline-size'))).toEqual(['92%', '40%', '0%']);
    expect(phone.lines[2].classList.contains('blog-desk__line--next')).toBe(true);
    // the drawn paragraphs above stay as drawn: 4 and 3 lines on the desktop, 2 on the phone
    const counts = (at: Element) => [...at.querySelectorAll('.blog-desk__paragraph')].map((p) => p.querySelectorAll('.blog-desk__line').length);
    expect(counts(desk.at)).toEqual([4, 3, 3, 1]);
    expect(counts(phone.at)).toEqual([2, 3]);
  });

  it('with reduced motion keeps its designed still and requests no animation frame', async () => {
    const s = await stage(markup, { reduce: true });
    const { root } = parts(s, 'desk');
    const still = root.outerHTML;
    mountBlogHero(root, { win: s.win });
    s.show(root, 1);
    await wait(14);
    expect(root.outerHTML).toBe(still);
    expect(s.raf).not.toHaveBeenCalled();
  });

  for (const desktop of [true, false]) {
    const layout = desktop ? 'desk' : 'phone';
    it(`${layout}: starts from its still, writes on, closes the draft into 01 and opens it again`, async () => {
      const s = await stage(markup, { desktop });
      const { root, other, window, caret, lines } = parts(s, layout);
      const otherStill = other.outerHTML;
      mountBlogHero(root, { win: s.win });
      s.show(root, 1);
      await wait(0.1);
      // the first frame is the board's: the draft open, the caret shown
      expect(style(window, 'visibility')).toBe('visible');
      expect(style(window, 'opacity')).toBe('1');
      expect(style(caret, 'opacity')).toBe('1');
      // the phone's third line opens its room (7.72 s, 150 ms) before it is written
      const next = lines.at(-1)!;
      if (!desktop) expect(style(next, 'height')).toBe('0px');
      await wait(2.6);
      if (!desktop) {
        expect(style(next, 'height')).toBe('7px');
        expect(style(next, 'margin-top')).toBe('0px');
      }
      // closed into 01 (10.88 s, 120 ms): hidden, the caret with it
      await wait(3);
      expect(style(window, 'visibility')).toBe('hidden');
      expect(style(caret, 'opacity')).toBe('0');
      // the next loop opens it again (1.50 s), its new line closed again on the phone
      await wait(3);
      expect(style(window, 'visibility')).toBe('visible');
      if (!desktop) expect(style(next, 'height')).toBe('0px');
      expect(other.outerHTML).toBe(otherStill);
    });
  }

  it('advances no frames while under 15% on screen', async () => {
    const s = await stage(markup);
    const { root, pointer, window } = parts(s, 'desk');
    mountBlogHero(root, { win: s.win });
    s.show(root, 0.1);
    await wait(0.1);
    const at = style(pointer, 'transform');
    await wait(7);
    expect(style(pointer, 'transform')).toBe(at);
    expect(style(window, 'visibility')).toBe('visible');
  });
});
