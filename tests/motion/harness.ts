// The scene tests' page: markup in a JSDOM window with the motion-relevant browser parts stubbed. Frames run on
// vitest's fake timers (requestAnimationFrame on the faked setTimeout, stamped with the faked performance clock); the
// test says how much of an element is on screen (a stubbed IntersectionObserver) and what the media queries answer
// (reduced motion, desktop or phone). JSDOM has no layout, so these pages prove when and what a scene draws, not where.
// @ts-expect-error jsdom ships no types and @types/jsdom is not installed
import { JSDOM } from 'jsdom';
import { vi } from 'vitest';

export type Stage = Awaited<ReturnType<typeof stage>>;

/** A page holding `markup`, with the motion-relevant browser parts stubbed. */
export async function stage(markup: string, { reduce = false, desktop = true } = {}) {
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
    /** Tells every observer of `el` a whole entry: how much is on screen, how tall the screen is and how tall `el` is. */
    report(el: Element, ratio: number, screen: number, tall: number) {
      for (const o of observers.filter((o) => o.targets.includes(el)))
        o.cb([{ target: el, isIntersecting: ratio > 0, intersectionRatio: ratio, rootBounds: { height: screen }, boundingClientRect: { height: tall } }]);
    },
    /** Hides or shows the tab. */
    tab(visible: boolean) {
      hidden = !visible;
      doc.dispatchEvent(new win.Event('visibilitychange'));
    },
    observed: () => observers.flatMap((o) => o.targets),
  };
}
export const wait = (seconds: number) => vi.advanceTimersByTimeAsync(Math.round(seconds * 1000));
export const style = (el: Element | null, prop: string) => (el as HTMLElement | null)?.style.getPropertyValue(prop) ?? '';

