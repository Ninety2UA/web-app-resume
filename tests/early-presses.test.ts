/**
 * Home's and Contact's early scripts (src/scripts/early-presses.ts) as the page runs them: their text alone, in a bare
 * window, with no module around them. Each function in them must stand alone, so a name reached from outside its own
 * body (an import added to glide.ts, say) fails here, without a build. The link is pressed and a key lands the glide,
 * the control focused next is brought clear of the header, and three more presses are taken over by a wheel, a finger
 * and a press on the scrollbar, so every branch of the glide's watch and landing runs.
 */
// @ts-expect-error jsdom ships no types and @types/jsdom is not installed
import { JSDOM, VirtualConsole } from 'jsdom';
import { describe, expect, it } from 'vitest';

import { EARLY_ASK_SCRIPT, EARLY_CONTACT_SCRIPT } from '../src/scripts/early-presses';

function run(html: string, script: string) {
  const errors: unknown[] = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', (error: unknown) => errors.push(error));
  const { window } = new JSDOM(html, { runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole });
  const scrolled: string[] = [];
  window.HTMLElement.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this.id || this.className);
  };
  window.scrollTo = () => scrolled.push('stop');
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  window.eval(script);
  const doc: Document = window.document;
  const frames = () => new Promise((ok) => window.requestAnimationFrame(() => window.requestAnimationFrame(() => window.requestAnimationFrame(ok))));
  /** The visitor's input after the glide began: jsdom stamps events in whole milliseconds, so it is stamped later by hand. */
  const send = (type: string, props: object = {}) => {
    const event = type === 'wheel' ? new window.WheelEvent('wheel', { deltaY: -100, bubbles: true }) : new window.Event(type, { bubbles: true });
    for (const [key, value] of Object.entries({ timeStamp: Date.now() + 1000, ...props })) Object.defineProperty(event, key, { value });
    window.dispatchEvent(event);
  };
  /** A wheel, a finger dragging up and a press on the scrollbar, each after a press of the link that starts a glide. */
  const takeOvers = (press: () => void) => {
    press();
    send('scroll');
    send('wheel');
    press();
    send('touchstart', { touches: [{ clientX: 100, clientY: 300 }] });
    send('touchmove', { touches: [{ clientX: 100, clientY: 400 }] });
    press();
    // jsdom draws nothing, so the window's width is 0 and any press is on its scrollbar
    send('pointerdown', { pointerType: 'mouse', clientX: 2, clientY: 450 });
  };
  /** The next control takes focus behind the header, just after the landing: it is brought into view. */
  const focusNext = async () => {
    const next = doc.getElementById('next')!;
    next.getBoundingClientRect = () => ({ top: -100, bottom: -60 }) as DOMRect;
    next.focus();
    await frames();
  };
  return { window, doc, errors, scrolled, frames, takeOvers, focusNext };
}

describe('the early scripts, run from their text alone', () => {
  it("Home's: the workstation link glides to Ask, a key lands it, and the visitor's wheel, finger or scrollbar takes a glide over", async () => {
    const { window, doc, errors, scrolled, frames, takeOvers, focusNext } = run(
      '<a href="#ask" data-station-link></a><section id="ask"><form><input id="ask-question"><button id="next">Ask</button></form></section>',
      EARLY_ASK_SCRIPT,
    );
    const link = doc.querySelector('a')!;
    const field = doc.getElementById('ask-question')!;
    link.click();
    expect(doc.activeElement).toBe(field);
    field.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'H', bubbles: true }));
    await frames();
    // the press glides, the key lands it at once and again a frame later
    expect(scrolled).toEqual(['ask', 'ask', 'ask']);
    await focusNext();
    expect(scrolled.slice(3)).toEqual(['next']);
    takeOvers(() => link.click());
    // each takeover stops the browser's glide with a pixel's move and back
    expect(scrolled.slice(4)).toEqual(['ask', 'stop', 'stop', 'ask', 'stop', 'stop', 'ask', 'stop', 'stop']);
    expect(errors).toEqual([]);
    window.close();
  });

  it("Contact's: a topic link chooses its chip and glides to the form, a key lands it, and the visitor takes a glide over", async () => {
    const { window, doc, errors, scrolled, frames, takeOvers, focusNext } = run(
      '<a href="/contact?topic=data#send-a-message" data-topic-link="Data">Data</a>' +
        '<section id="send-a-message"><form><button type="button" class="contact-chip" data-label="Data" aria-pressed="false">Data</button>' +
        '<input id="next"></form></section>',
      EARLY_CONTACT_SCRIPT,
    );
    const link = doc.querySelector('a')!;
    const chip = doc.querySelector('.contact-chip')!;
    const press = () => {
      link.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      link.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true, detail: 0 }));
    };
    press();
    expect(chip.getAttribute('aria-pressed')).toBe('true');
    expect(doc.activeElement).toBe(chip);
    chip.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    await frames();
    expect(scrolled).toEqual(['send-a-message', 'send-a-message', 'send-a-message']);
    await focusNext();
    expect(scrolled.slice(3)).toEqual(['next']);
    takeOvers(press);
    const glided = ['send-a-message', 'stop', 'stop'];
    expect(scrolled.slice(4)).toEqual([...glided, ...glided, ...glided]);
    expect(chip.getAttribute('aria-pressed')).toBe('true');
    expect(errors).toEqual([]);
    window.close();
  });
});
