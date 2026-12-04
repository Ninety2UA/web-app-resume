// The logo intro's decision, which runs inline at the top of the page's body before the mark is painted: it plays on
// every page load (ruling 117b), keeps no flag and touches no storage on the device; reduced motion starts nothing.
// It holds while its tab is hidden (ruling 111). jsdom counts a page as hidden unless it pretends to be visual, so the
// pages that stand for a tab in front pass pretendToBeVisual.
// @vitest-environment node
// @ts-expect-error jsdom ships no types and @types/jsdom is not installed
import { JSDOM } from 'jsdom';
import { describe, expect, it, vi } from 'vitest';
import { LOGO_INTRO_SCRIPT, logoIntro } from '../../src/motion/scenes/logo-intro';

const STORAGE = ['sessionStorage', 'localStorage', 'indexedDB', 'caches', 'cookieStore'];

/** A fresh page: a new document, the system's motion setting, and a window that records any reach for storage. */
function openPage(reduce = false) {
  const { window } = new JSDOM('<!doctype html><html><head></head><body></body></html>', {
    url: 'https://dbenger.com/',
    pretendToBeVisual: true,
  });
  const touched: string[] = [];
  const doc = new Proxy(window.document, {
    get(target, key) {
      if (key === 'cookie') touched.push('cookie');
      const value = Reflect.get(target, key, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  const win = new Proxy(
    { document: doc, matchMedia: (q: string) => ({ matches: q.includes('reduce') ? reduce : false }) },
    {
      get(target, key) {
        if (typeof key === 'string' && STORAGE.includes(key)) touched.push(key);
        return Reflect.get(target, key);
      },
    },
  );
  logoIntro(win as unknown as Window);
  return { root: window.document.documentElement as Element, touched };
}

describe('the logo intro', () => {
  it('plays on the first page load and again on the second', () => {
    expect(openPage().root.hasAttribute('data-logo-intro')).toBe(true);
    expect(openPage().root.hasAttribute('data-logo-intro')).toBe(true);
  });

  it('touches no storage API and no cookie', () => {
    expect(openPage().touched).toEqual([]);
    expect(openPage(true).touched).toEqual([]);
  });

  it('starts nothing for a visitor who asks for reduced motion: the mark rests', () => {
    expect(openPage(true).root.hasAttribute('data-logo-intro')).toBe(false);
  });

  it('carries no storage key or storage call in the inline script', () => {
    expect(LOGO_INTRO_SCRIPT).not.toMatch(/storage|dbenger:intro|cookie|indexedDB/i);
  });

  it('works as the inline script the head carries, on every load', () => {
    for (let load = 0; load < 2; load++) {
      const { window } = new JSDOM(`<!doctype html><html><head></head><body><script>${LOGO_INTRO_SCRIPT}</script></body></html>`, {
        url: 'https://dbenger.com/',
        pretendToBeVisual: true,
        runScripts: 'dangerously',
        beforeParse(w: { matchMedia: unknown }) {
          w.matchMedia = () => ({ matches: false });
        },
      });
      expect(window.document.documentElement.hasAttribute('data-logo-intro')).toBe(true);
      expect(window.sessionStorage.length).toBe(0);
      expect(window.localStorage.length).toBe(0);
    }
  });

  it('waits for a page opened in a hidden tab to be shown, then climbs', () => {
    const { window } = new JSDOM('<!doctype html><html><head></head><body></body></html>', { url: 'https://dbenger.com/' });
    const doc = window.document;
    expect(doc.hidden).toBe(true);
    logoIntro({ document: doc, matchMedia: () => ({ matches: false }) } as unknown as Window);
    expect(doc.documentElement.hasAttribute('data-logo-intro')).toBe(false);
    Object.defineProperty(doc, 'hidden', { configurable: true, get: () => false });
    doc.dispatchEvent(new window.Event('visibilitychange'));
    expect(doc.documentElement.hasAttribute('data-logo-intro')).toBe(true);
  });

  // Sol, round 23 (carried from round 22): the mark kept data-logo-intro after its climb, so switching reduced motion
  // on and off replayed the climb without a page load.
  it('takes its mark off the document once the climb is over, so a later motion switch cannot replay it', () => {
    const { window } = new JSDOM('<!doctype html><html><body><svg class="mark"></svg></body></html>', {
      url: 'https://dbenger.com/',
      pretendToBeVisual: true,
    });
    const doc = window.document;
    const cell = { playState: 'running', pause: vi.fn(), play: vi.fn() };
    Object.assign(doc.querySelector('.mark')!, { getAnimations: () => (cell.playState === 'finished' ? [] : [cell]) });
    logoIntro({ document: doc, matchMedia: () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }) } as unknown as Window);
    const root = doc.documentElement;
    expect(root.hasAttribute('data-logo-intro')).toBe(true);
    doc.dispatchEvent(new window.Event('animationend'));
    expect(root.hasAttribute('data-logo-intro')).toBe(true);
    cell.playState = 'finished';
    doc.dispatchEvent(new window.Event('animationend'));
    expect(root.hasAttribute('data-logo-intro')).toBe(false);
  });

  // Astra, round 25: a page loaded in a background tab with reduced motion switched on before it was shown climbed
  // later, when reduced motion was switched off again
  it('a page opened in the background never climbs if reduced motion is on when it is first shown', () => {
    const { window } = new JSDOM('<!doctype html><html><body><svg class="mark"></svg></body></html>', { url: 'https://dbenger.com/' });
    const doc = window.document;
    let hidden = true;
    Object.defineProperty(doc, 'hidden', { configurable: true, get: () => hidden });
    const media = new window.EventTarget() as EventTarget & { matches: boolean };
    media.matches = false;
    logoIntro({ document: doc, matchMedia: () => media } as unknown as Window);
    media.matches = true;
    hidden = false;
    doc.dispatchEvent(new window.Event('visibilitychange'));
    expect(doc.documentElement.hasAttribute('data-logo-intro')).toBe(false);
    media.matches = false;
    media.dispatchEvent(new window.Event('change'));
    doc.dispatchEvent(new window.Event('visibilitychange'));
    expect(doc.documentElement.hasAttribute('data-logo-intro')).toBe(false);
  });

  it('takes its mark off the document when reduced motion is switched on during the climb', () => {
    const { window } = new JSDOM('<!doctype html><html><body><svg class="mark"></svg></body></html>', {
      url: 'https://dbenger.com/',
      pretendToBeVisual: true,
    });
    const doc = window.document;
    const media = new window.EventTarget() as EventTarget & { matches: boolean };
    media.matches = false;
    logoIntro({ document: doc, matchMedia: () => media } as unknown as Window);
    expect(doc.documentElement.hasAttribute('data-logo-intro')).toBe(true);
    media.matches = true;
    media.dispatchEvent(new window.Event('change'));
    expect(doc.documentElement.hasAttribute('data-logo-intro')).toBe(false);
  });

  it('holds the climb while its tab is hidden, lets it go on when shown, and stops listening once it is over', () => {
    const { window } = new JSDOM('<!doctype html><html><body><svg class="mark"></svg></body></html>', {
      url: 'https://dbenger.com/',
      pretendToBeVisual: true,
    });
    const doc = window.document;
    let hidden = false;
    Object.defineProperty(doc, 'hidden', { configurable: true, get: () => hidden });
    const cell = { playState: 'running', pause: vi.fn(() => (cell.playState = 'paused')), play: vi.fn(() => (cell.playState = 'running')) };
    const done = { playState: 'finished', pause: vi.fn(), play: vi.fn() };
    const getAnimations = vi.fn(() => [cell, done]);
    Object.assign(doc.querySelector('.mark')!, { getAnimations });
    logoIntro({ document: doc, matchMedia: () => ({ matches: false }) } as unknown as Window);
    const turn = (to: boolean) => {
      hidden = to;
      doc.dispatchEvent(new window.Event('visibilitychange'));
    };
    turn(true);
    expect(cell.playState).toBe('paused');
    turn(false);
    expect(cell.playState).toBe('running');
    expect(getAnimations).toHaveBeenCalledWith({ subtree: true });
    expect(done.pause).not.toHaveBeenCalled();
    expect(done.play).not.toHaveBeenCalled();
    cell.playState = 'finished';
    turn(true);
    cell.playState = 'running';
    turn(true);
    expect(cell.pause).toHaveBeenCalledTimes(1);
  });
});
