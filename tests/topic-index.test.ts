/**
 * Contact's topic index (src/components/contact/topic-index.ts, ruling 226) in a plain document: a plain click chooses
 * that topic's chip in Send a Message, scrolls there and puts focus on the chip; a chip already chosen stays chosen;
 * once the form has given way to the receipt the link still scrolls there; a click with a modifier is the browser's.
 */
// @ts-expect-error jsdom ships no types and @types/jsdom is not installed
import { JSDOM } from 'jsdom';
import { describe, expect, it } from 'vitest';

import { bindTopicIndex } from '../src/components/contact/topic-index';

const CHIPS = ['Data and analytics', 'Other']
  .map((label) => `<button type="button" class="contact-chip" data-label="${label}" aria-pressed="false"><span>${label}</span></button>`)
  .join('');

function setUp({ chips = CHIPS, reduce = false } = {}) {
  const { window } = new JSDOM(
    `<a href="/contact?topic=data-and-analytics#send-a-message" data-topic-link="Data and analytics">Data and analytics</a>` +
      `<section id="send-a-message"><form>${chips}</form></section>`,
  );
  const scrolled: unknown[] = [];
  window.HTMLElement.prototype.scrollIntoView = function (options?: unknown) {
    scrolled.push(options);
  };
  window.matchMedia = (query: string) => ({ matches: reduce && query.includes('reduce') });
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
  const press = (init: object = {}) => {
    const click = new window.MouseEvent('click', { bubbles: true, cancelable: true, ...init });
    doc.querySelector('a[data-topic-link]')!.dispatchEvent(click);
    return click;
  };
  return { doc, scrolled, chip, press };
}

describe("Contact's topic index", () => {
  it('a plain click chooses the chip, scrolls smoothly to Send a Message and puts focus on the chip', () => {
    const { doc, scrolled, chip, press } = setUp();
    expect(press().defaultPrevented).toBe(true);
    expect(chip('Data and analytics').getAttribute('aria-pressed')).toBe('true');
    expect(chip('Other').getAttribute('aria-pressed')).toBe('false');
    expect(scrolled).toEqual([{ behavior: 'smooth', block: 'start' }]);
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
    expect(scrolled).toEqual([{ behavior: 'auto', block: 'start' }]);
  });

  it('after a message is sent (no chips left) it still scrolls to the section', () => {
    const { scrolled, press } = setUp({ chips: '<h3>Message sent.</h3>' });
    expect(press().defaultPrevented).toBe(true);
    expect(scrolled).toHaveLength(1);
  });

  it('leaves a click with a modifier to the browser: the topic opens in a new tab, this page stays as it is', () => {
    for (const modifier of ['metaKey', 'ctrlKey', 'shiftKey', 'altKey']) {
      const { scrolled, chip, press } = setUp();
      expect(press({ [modifier]: true }).defaultPrevented, modifier).toBe(false);
      expect(scrolled, modifier).toEqual([]);
      expect(chip('Data and analytics').getAttribute('aria-pressed'), modifier).toBe('false');
    }
  });
});
