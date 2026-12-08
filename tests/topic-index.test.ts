/**
 * Contact's topic index (src/components/contact/topic-index.ts, ruling 226) in a plain document: a plain click chooses
 * that topic's chip in Send a Message, scrolls there and puts focus on the chip; a chip already chosen stays chosen;
 * once the form has given way to the receipt the link scrolls there and puts focus on its heading; a click with a
 * modifier is the browser's. Round 41: Enter held down does not press the chip it lands on; a window too short to
 * show the chip under the section's start lands the chip in its middle; reduced motion switched on, or a key pressed,
 * while it glides lands it at once.
 */
// @ts-expect-error jsdom ships no types and @types/jsdom is not installed
import { JSDOM } from 'jsdom';
import { describe, expect, it, vi } from 'vitest';

import { bindTopicIndex } from '../src/components/contact/topic-index';

const CHIPS = ['Data and analytics', 'Other']
  .map((label) => `<button type="button" class="contact-chip" data-label="${label}" aria-pressed="false"><span>${label}</span></button>`)
  .join('');
const RECEIPT = '<div class="receipt" role="status"><h3 class="receipt__title" tabindex="-1">Message sent.</h3></div>';

function setUp({ chips = CHIPS, reduce = false } = {}) {
  const { window } = new JSDOM(
    `<a href="/contact?topic=data-and-analytics#send-a-message" data-topic-link="Data and analytics">Data and analytics</a>` +
      `<section id="send-a-message"><form>${chips}</form></section>`,
    { pretendToBeVisual: true },
  );
  const scrolled: { to: string; options: unknown }[] = [];
  window.HTMLElement.prototype.scrollIntoView = function (this: Element, options?: unknown) {
    scrolled.push({ to: this.id || this.className, options });
  };
  // the visitor's reduced-motion setting, which a test can switch while the page glides
  const calm = { matches: reduce, listeners: [] as (() => void)[] };
  window.matchMedia = (query: string) =>
    query.includes('reduce')
      ? {
          get matches() {
            return calm.matches;
          },
          addEventListener: (_: string, f: () => void) => calm.listeners.push(f),
          removeEventListener: (_: string, f: () => void) => (calm.listeners = calm.listeners.filter((g) => g !== f)),
        }
      : { matches: false };
  const switchCalm = (on: boolean) => {
    calm.matches = on;
    for (const f of [...calm.listeners]) f();
  };
  const doc = window.document;
  // the chips' own press, as the island's (or the early script's) handler does: one chip chosen, a second press clears it
  doc.addEventListener('click', (event: Event) => {
    const chip = (event.target as Element).closest('.contact-chip');
    if (!chip) return;
    const pressed = chip.getAttribute('aria-pressed') === 'true';
    for (const other of doc.querySelectorAll('.contact-chip')) other.setAttribute('aria-pressed', 'false');
    chip.setAttribute('aria-pressed', String(!pressed));
  });
  bindTopicIndex(doc);
  const chip = (label: string) => doc.querySelector(`.contact-chip[data-label="${label}"]`) as HTMLElement;
  /** The topic link pressed: by a key (Enter goes down on it, then its click) unless `by` says a pointer (a pointer goes
   * down on it first), as a browser sends them. */
  const press = ({ by = 'key', pointerType = 'mouse', ...init }: { by?: 'key' | 'pointer'; [k: string]: unknown } = {}) => {
    const link = doc.querySelector('a[data-topic-link]')!;
    if (by === 'pointer') link.dispatchEvent(Object.assign(new window.Event('pointerdown', { bubbles: true }), { pointerType }));
    else link.dispatchEvent(new window.KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'Enter' }));
    const click = new window.MouseEvent('click', { bubbles: true, cancelable: true, detail: by === 'pointer' ? 1 : 0, ...init });
    link.dispatchEvent(click);
    return click;
  };
  const key = (target: Element, type: string, init: object = {}) => {
    const e = new window.KeyboardEvent(type, { bubbles: true, cancelable: true, key: 'Enter', ...init });
    target.dispatchEvent(e);
    return e;
  };
  return { window, doc, scrolled, chip, press, key, switchCalm };
}

describe("Contact's topic index", () => {
  it('a plain click chooses the chip, scrolls smoothly to Send a Message and puts focus on the chip', () => {
    const { doc, scrolled, chip, press } = setUp();
    expect(press().defaultPrevented).toBe(true);
    expect(chip('Data and analytics').getAttribute('aria-pressed')).toBe('true');
    expect(chip('Other').getAttribute('aria-pressed')).toBe('false');
    expect(scrolled).toEqual([{ to: 'send-a-message', options: { behavior: 'smooth', block: 'start' } }]);
    expect(doc.activeElement).toBe(chip('Data and analytics'));
  });

  it('a chip already chosen stays chosen: pressing the topic again does not clear it', () => {
    const { chip, press } = setUp();
    press();
    press();
    expect(chip('Data and analytics').getAttribute('aria-pressed')).toBe('true');
  });

  it('lands at once under reduced motion', () => {
    const { scrolled, press } = setUp({ reduce: true });
    press();
    expect(scrolled).toEqual([{ to: 'send-a-message', options: { behavior: 'auto', block: 'start' } }]);
  });

  // Astra, Sol and Fable, round 41: focus stayed on the link, above the window, and the next Tab went back up to it
  it('after a message is sent (no chips left) it scrolls to the receipt and puts focus on its heading', () => {
    const { doc, scrolled, press } = setUp({ chips: RECEIPT });
    expect(press().defaultPrevented).toBe(true);
    expect(scrolled).toHaveLength(1);
    expect(doc.activeElement).toBe(doc.querySelector('.receipt__title'));
  });

  it('leaves a click with a modifier to the browser: the topic opens in a new tab, this page stays as it is', () => {
    for (const modifier of ['metaKey', 'ctrlKey', 'shiftKey', 'altKey']) {
      const { scrolled, chip, press } = setUp();
      expect(press({ [modifier]: true }).defaultPrevented, modifier).toBe(false);
      expect(scrolled, modifier).toEqual([]);
      expect(chip('Data and analytics').getAttribute('aria-pressed'), modifier).toBe('false');
    }
  });

  // Fable, round 41: the repeats of an Enter held past the system's delay reached the chip and pressed it, clearing the
  // topic, choosing it again, clearing it, by how long the key was held
  it.each([false, true])('Enter held down: its repeats on the chip it lands on are ignored until it comes up (reduced motion %s)', (reduce) => {
    const { chip, press, key, doc } = setUp({ reduce });
    press();
    const focused = chip('Data and analytics');
    expect(doc.activeElement).toBe(focused);
    expect(key(focused, 'keydown', { repeat: true }).defaultPrevented).toBe(true);
    expect(key(focused, 'keydown', { repeat: true }).defaultPrevented).toBe(true);
    key(focused, 'keyup');
    // a new press of the key after it came up is the chip's again
    expect(key(focused, 'keydown').defaultPrevented).toBe(false);
  });

  // Astra, Sol and Fable, round 42: after a mouse press the guard stayed, so a held arrow or Tab stopped dead on the
  // chip, and each press left two more listeners behind
  it('a pointer press arms no key guard: the repeats of a key held afterwards are the page\'s', () => {
    const { chip, press, key } = setUp();
    press({ by: 'pointer' });
    const focused = chip('Data and analytics');
    expect(key(focused, 'keydown', { repeat: true }).defaultPrevented).toBe(false);
    expect(key(focused, 'keydown', { key: 'ArrowDown', repeat: true }).defaultPrevented).toBe(false);
    expect(key(focused, 'keydown', { key: 'Tab', repeat: true }).defaultPrevented).toBe(false);
  });

  it("after a key's press only Enter's repeats are ignored, and the guard lets go when focus moves on", () => {
    const { chip, press, key } = setUp();
    press();
    const focused = chip('Data and analytics');
    expect(key(focused, 'keydown', { key: 'ArrowDown', repeat: true }).defaultPrevented).toBe(false);
    // the arrow let it go: a later Enter repeat is the chip's
    expect(key(focused, 'keydown', { repeat: true }).defaultPrevented).toBe(false);
    const again = setUp();
    again.press();
    again.chip('Other').focus();
    expect(again.key(again.chip('Data and analytics'), 'keydown', { repeat: true }).defaultPrevented).toBe(false);
  });

  // Fable, round 42: the second tap of a double tap landed on whatever the glide had brought under the pointer: another
  // topic, a chip, a channel's link
  it("a pointer's second click within half a second is swallowed wherever it lands; a key's press swallows nothing", () => {
    vi.useFakeTimers();
    try {
      const { window, chip, press } = setUp();
      press({ by: 'pointer' });
      const second = new window.MouseEvent('click', { bubbles: true, cancelable: true, detail: 2 });
      chip('Other').dispatchEvent(second);
      expect(second.defaultPrevented).toBe(true);
      expect(chip('Other').getAttribute('aria-pressed')).toBe('false');
      expect(chip('Data and analytics').getAttribute('aria-pressed')).toBe('true');
      vi.advanceTimersByTime(501);
      const later = new window.MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 });
      chip('Other').dispatchEvent(later);
      expect(later.defaultPrevented).toBe(false);
      expect(chip('Other').getAttribute('aria-pressed')).toBe('true');

      // Firefox gives a key's click on a link a detail of 1: still a key's press, which swallows nothing
      const keyed = setUp();
      keyed.press({ detail: 1 });
      const click = new keyed.window.MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 });
      keyed.chip('Other').dispatchEvent(click);
      expect(keyed.chip('Other').getAttribute('aria-pressed')).toBe('true');
    } finally {
      vi.useRealTimers();
    }
  });

  // Astra, round 43: a click on another chip 220 ms after the jump was lost, and the second press of a double click
  // moved focus to the hero link the glide had brought under the pointer, above the window once it landed
  it("only a press within a double tap's reach of the first is swallowed, and that press moves no focus", () => {
    vi.useFakeTimers();
    try {
      const { window, chip, press } = setUp();
      press({ by: 'pointer', clientX: 600, clientY: 560 });
      const at = (type: string, x: number, y: number) => {
        const e = new window.MouseEvent(type, { bubbles: true, cancelable: true, detail: 2, clientX: x, clientY: y });
        chip('Other').dispatchEvent(e);
        return e;
      };
      // the second press of a double click, a few pixels off: its press takes no focus, its click presses nothing
      expect(at('mousedown', 610, 568).defaultPrevented).toBe(true);
      expect(at('click', 610, 568).defaultPrevented).toBe(true);
      expect(chip('Other').getAttribute('aria-pressed')).toBe('false');
      // the visitor's next choice elsewhere on the page goes through, within the half second
      expect(at('mousedown', 705, 373).defaultPrevented).toBe(false);
      expect(at('click', 705, 373).defaultPrevented).toBe(false);
      expect(chip('Other').getAttribute('aria-pressed')).toBe('true');
      // a finger's two taps land further apart than a mouse's two presses
      for (const [pointerType, swallowed] of [['touch', true], ['mouse', false]] as const) {
        const tapped = setUp();
        tapped.press({ by: 'pointer', pointerType, clientX: 600, clientY: 560 });
        const second = new tapped.window.MouseEvent('mousedown', { bubbles: true, cancelable: true, clientX: 630, clientY: 590 });
        tapped.chip('Other').dispatchEvent(second);
        expect(second.defaultPrevented, pointerType).toBe(swallowed);
      }
      // and after the half second nothing is swallowed, near or not
      vi.advanceTimersByTime(501);
      expect(at('mousedown', 600, 560).defaultPrevented).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  // Astra, round 44: a second press caught in the half second but let go after it chose the chip under it, and after a
  // choice elsewhere a third press back at the first spot was still swallowed
  it('holds a caught press until its click however late it comes, and a press elsewhere ends the guard', () => {
    vi.useFakeTimers();
    try {
      const { window, chip, press } = setUp();
      press({ by: 'pointer', clientX: 610, clientY: 312 });
      const at = (type: string, x: number, y: number, label = 'Other') => {
        const e = new window.MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y });
        chip(label).dispatchEvent(e);
        return e;
      };
      vi.advanceTimersByTime(350);
      expect(at('mousedown', 610, 312).defaultPrevented).toBe(true);
      vi.advanceTimersByTime(225);
      // the button comes up past the half second: its click still presses nothing
      expect(at('click', 610, 312).defaultPrevented).toBe(true);
      expect(chip('Other').getAttribute('aria-pressed')).toBe('false');
      // and that was the guard's last: the next press is the visitor's
      expect(at('mousedown', 610, 312).defaultPrevented).toBe(false);
      at('click', 610, 312);
      expect(chip('Other').getAttribute('aria-pressed')).toBe('true');

      // a choice elsewhere, then a third press back at the first spot, all inside the half second
      const third = setUp({
        chips: `${CHIPS}<button type="button" class="contact-chip" data-label="Workshops" aria-pressed="false"><span>Workshops</span></button>`,
      });
      third.press({ by: 'pointer', clientX: 610, clientY: 312 });
      const on = (type: string, label: string, x: number, y: number) => {
        const e = new third.window.MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y });
        third.chip(label).dispatchEvent(e);
        return e;
      };
      vi.advanceTimersByTime(140);
      expect(on('mousedown', 'Workshops', 700, 360).defaultPrevented).toBe(false);
      on('click', 'Workshops', 700, 360);
      expect(third.chip('Workshops').getAttribute('aria-pressed')).toBe('true');
      vi.advanceTimersByTime(130);
      expect(on('mousedown', 'Other', 610, 312).defaultPrevented).toBe(false);
      expect(on('click', 'Other', 610, 312).defaultPrevented).toBe(false);
      expect(third.chip('Other').getAttribute('aria-pressed')).toBe('true');
    } finally {
      vi.useRealTimers();
    }
  });

  // Sol, round 44: a Shift-click on the same spot right after a click was swallowed, so no new window opened
  it.each(['shiftKey', 'metaKey', 'ctrlKey', 'altKey'])("a press with %s right after a pointer's press is the browser's, and ends the guard", (modifier) => {
    vi.useFakeTimers();
    try {
      const { window, doc, press } = setUp();
      press({ by: 'pointer', clientX: 610, clientY: 312 });
      const link = doc.querySelector('a[data-topic-link]')!;
      const down = new window.MouseEvent('mousedown', { bubbles: true, cancelable: true, clientX: 610, clientY: 312, [modifier]: true });
      link.dispatchEvent(down);
      const click = new window.MouseEvent('click', { bubbles: true, cancelable: true, clientX: 610, clientY: 312, [modifier]: true });
      link.dispatchEvent(click);
      expect(down.defaultPrevented).toBe(false);
      expect(click.defaultPrevented).toBe(false);
      // the guard is over: a plain press at the spot right after goes through too
      vi.advanceTimersByTime(100);
      const plain = new window.MouseEvent('mousedown', { bubbles: true, cancelable: true, clientX: 610, clientY: 312 });
      link.dispatchEvent(plain);
      expect(plain.defaultPrevented).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  // Astra and Sol, round 41: at 1440 x 320 and 1440 x 220 the section's start left the focused chip wholly below the
  // window
  it.each([false, true])("a window too short to show the chip under the section's start lands the chip in its middle (reduced motion %s)", (reduce) => {
    const { window, doc, scrolled, chip, press } = setUp({ reduce });
    Object.defineProperty(window, 'innerHeight', { value: 320, configurable: true });
    doc.getElementById('send-a-message')!.getBoundingClientRect = () => ({ top: 64, bottom: 900 }) as DOMRect;
    chip('Data and analytics').getBoundingClientRect = () => ({ top: 355, bottom: 391 }) as DOMRect;
    press();
    expect(scrolled).toEqual([{ to: 'contact-chip', options: { behavior: reduce ? 'auto' : 'smooth', block: 'center' } }]);
    expect(doc.activeElement).toBe(chip('Data and analytics'));
  });

  it("a window that shows the chip under the section's start keeps that landing", () => {
    const { window, doc, scrolled, chip, press } = setUp();
    Object.defineProperty(window, 'innerHeight', { value: 900, configurable: true });
    doc.getElementById('send-a-message')!.getBoundingClientRect = () => ({ top: 64, bottom: 900 }) as DOMRect;
    chip('Data and analytics').getBoundingClientRect = () => ({ top: 355, bottom: 391 }) as DOMRect;
    press();
    expect(scrolled).toEqual([{ to: 'send-a-message', options: { behavior: 'smooth', block: 'start' } }]);
  });

  // Sol, round 41: reduced motion switched on during the glide let it run 606 px on
  it('reduced motion switched on while it glides lands it at once', () => {
    const { scrolled, press, switchCalm } = setUp();
    press();
    switchCalm(true);
    expect(scrolled.at(-1)).toEqual({ to: 'send-a-message', options: { behavior: 'auto', block: 'start' } });
  });

  // Fable, round 41: Tab within 0.1 s of Enter stopped Chromium's glide short of the section
  it('a key pressed on the chip while it glides lands it at once', () => {
    const { scrolled, chip, press, key } = setUp();
    press();
    key(chip('Data and analytics'), 'keydown', { key: 'Tab' });
    expect(scrolled.at(-1)).toEqual({ to: 'send-a-message', options: { behavior: 'auto', block: 'start' } });
  });
});
