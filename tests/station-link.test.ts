/**
 * The Home workstation link (src/components/home/station-link.ts) in a plain document: a plain click takes the visitor
 * to Ask with the caret in the field; a click with a modifier is the browser's (a new tab or window), so this page
 * stays as it is.
 */
// @ts-expect-error jsdom ships no types and @types/jsdom is not installed
import { JSDOM } from 'jsdom';
import { describe, expect, it } from 'vitest';

import { bindStationLink } from '../src/components/home/station-link';
import { landGlide, watchGlide } from '../src/scripts/glide';

function setUp() {
  const { window } = new JSDOM(
    '<a href="#ask" data-station-link></a><section id="ask"><input id="ask-question"></section>',
  );
  const scrolled: unknown[] = [];
  window.HTMLElement.prototype.scrollIntoView = function (options?: unknown) {
    scrolled.push(options);
  };
  window.matchMedia = (query: string) => ({ matches: query.includes('reduce') });
  const doc = window.document;
  bindStationLink(doc, watchGlide, landGlide);
  return { window, doc, scrolled, link: doc.querySelector('a') as HTMLAnchorElement, field: doc.getElementById('ask-question') as HTMLInputElement };
}

describe('the Home workstation link', () => {
  it('a plain click scrolls to Ask and puts the caret in its field', () => {
    const { window, doc, scrolled, link, field } = setUp();
    const click = new window.MouseEvent('click', { bubbles: true, cancelable: true });
    link.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
    expect(scrolled).toHaveLength(1);
    expect(doc.activeElement).toBe(field);
  });

  it('leaves a click with a modifier to the browser: Ask opens in a new tab, this page stays as it is', () => {
    for (const modifier of ['metaKey', 'ctrlKey', 'shiftKey', 'altKey']) {
      const { window, doc, scrolled, link, field } = setUp();
      const click = new window.MouseEvent('click', { bubbles: true, cancelable: true, [modifier]: true });
      link.dispatchEvent(click);
      expect(click.defaultPrevented, modifier).toBe(false);
      expect(scrolled, modifier).toEqual([]);
      expect(doc.activeElement, modifier).not.toBe(field);
    }
  });
});
