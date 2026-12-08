/**
 * A smooth scroll the page starts: Home's workstation link, Contact's topic index and the row pages' index jumps
 * (src/components/home/station-link.ts, src/components/contact/topic-index.ts, src/scripts/rows.ts).
 *
 * Both functions are written to stand alone. Home's and Contact's early scripts take their source text as arguments
 * (src/scripts/early-presses.ts), so they may not reach for anything outside their own bodies.
 */

type View = Window & typeof globalThis;

export interface GlideWatch {
  /** Watch a glide that began at `since` (an event's timeStamp, or performance.now()). `onEnd` runs once it is over:
   * arrived, taken over by the visitor, or after `limitMs`. Arming again restarts the watch. */
  arm(since: number, onEnd: () => void, limitMs: number): void;
  /** Stops watching without calling `onEnd`. */
  end(): void;
  /** Ends the watch and removes its listeners. */
  dispose(): void;
}

/**
 * Watches the page's own smooth scrolls from now on. A glide is over once the page has been still for 200 ms (300 ms
 * when it never moves), never on scrollend, which an earlier scroll can send after the glide has begun. It is over
 * too once the visitor takes the scroll over after it began: a wheel turned mostly up or down (not sideways, not a
 * pinch), a finger dragging mostly up or down, a press on the page's scrollbar, and a key when `keyTakesOver` says
 * so. A press on the page or its margin (with any button, the middle one too), a sideways wheel and a sideways swipe
 * leave the glide running. Only input made after the glide began counts: a wheel turned before it can be delivered
 * after it.
 */
export function watchGlide(view: View, keyTakesOver?: (e: KeyboardEvent) => boolean): GlideWatch {
  let from: { x: number; y: number } | null = null;
  let since = 0;
  let onEnd: (() => void) | null = null;
  let still: number | undefined;
  let limit: number | undefined;
  const end = () => {
    onEnd = null;
    view.clearTimeout(still);
    view.clearTimeout(limit);
  };
  const over = () => {
    const then = onEnd;
    end();
    then?.();
  };
  const touched = (e: Event) => {
    const at = (e as TouchEvent).touches?.[0];
    from = at ? { x: at.clientX, y: at.clientY } : null;
  };
  const moved = () => {
    if (!onEnd) return;
    view.clearTimeout(still);
    still = view.setTimeout(over, 200);
  };
  const takesOver = (e: Event): boolean => {
    if (e.type === 'wheel') {
      const wheel = e as WheelEvent;
      return Math.abs(wheel.deltaY) > Math.abs(wheel.deltaX) && !wheel.ctrlKey;
    }
    if (e.type === 'touchmove') {
      const at = (e as TouchEvent).touches?.[0];
      if (!at || !from) return false;
      const dy = Math.abs(at.clientY - from.y);
      return dy > 10 && dy > Math.abs(at.clientX - from.x);
    }
    if (e.type === 'pointerdown') {
      const press = e as PointerEvent;
      const root = view.document.documentElement;
      return press.pointerType !== 'touch' && (press.clientX >= root.clientWidth || press.clientY >= root.clientHeight);
    }
    return !!keyTakesOver?.(e as KeyboardEvent);
  };
  // Taking over stops the browser's own smooth scroll where it is, so the visitor's input moves the page from there.
  // Firefox takes an instant scroll to where the page already is as nothing to do and lets its smooth scroll run on,
  // adding the wheel to where that was going: a pixel's move first stops it.
  const took = (e: Event) => {
    if (!onEnd || e.timeStamp <= since || !takesOver(e)) return;
    const { scrollX: x, scrollY: y } = view;
    view.scrollTo({ left: x, top: y >= 1 ? y - 1 : y + 1, behavior: 'instant' });
    view.scrollTo({ left: x, top: y, behavior: 'instant' });
    over();
  };
  const types = keyTakesOver ? ['wheel', 'touchmove', 'keydown', 'pointerdown'] : ['wheel', 'touchmove', 'pointerdown'];
  view.addEventListener('touchstart', touched, { passive: true, capture: true });
  view.addEventListener('scroll', moved, { passive: true });
  for (const type of types) view.addEventListener(type, took, { passive: true, capture: true });
  return {
    arm(at, fn, limitMs) {
      since = at;
      onEnd = fn;
      view.clearTimeout(limit);
      limit = view.setTimeout(over, limitMs);
      view.clearTimeout(still);
      still = view.setTimeout(over, 300);
    },
    end,
    dispose() {
      end();
      view.removeEventListener('touchstart', touched, true);
      view.removeEventListener('scroll', moved);
      for (const type of types) view.removeEventListener(type, took, true);
    },
  };
}

/**
 * Lands a glide at once, and again a frame later while `stays()` holds: Chrome could still carry the page on by the
 * glide's last step after the first landing. Chrome can also move the page by that step after a key has moved focus
 * on (Tab twice), leaving the newly focused control behind the sticky header: for a moment after the landing,
 * whatever takes focus, other than `own`, is brought clear of the header two frames later.
 */
export function landGlide(view: View, go: (behavior: ScrollBehavior) => void, stays: () => boolean, own: Element): void {
  const doc = view.document;
  go('auto');
  view.requestAnimationFrame(() => {
    if (stays()) go('auto');
  });
  const clear = (el: EventTarget | null) => {
    if (!(el instanceof view.Element) || el === own || el === doc.body) return;
    const pad = parseFloat(view.getComputedStyle(doc.documentElement).scrollPaddingTop) || 0;
    const box = el.getBoundingClientRect();
    if (box.top < pad - 1 || box.bottom > view.innerHeight + 1) el.scrollIntoView({ block: 'nearest' });
  };
  const settle = (e: Event) => view.requestAnimationFrame(() => view.requestAnimationFrame(() => clear(e.target)));
  doc.addEventListener('focusin', settle);
  settle({ target: doc.activeElement } as unknown as Event);
  view.setTimeout(() => doc.removeEventListener('focusin', settle), 600);
}
