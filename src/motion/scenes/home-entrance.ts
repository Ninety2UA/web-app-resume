/**
 * The Home hero's entrance hold (home.css draws the entrance; data-entrance-held pauses a row, data-entrance-done ends
 * it). Its own module, with no imports, so its source text can run inline.
 */
/**
 * Holds the hero's CSS entrance (the rows marked data-home-entrance) while it cannot be seen: each row is paused
 * (data-entrance-held, home.css) while none of it is on screen or the tab is hidden, and plays on from where it was
 * once it is seen, so a page opened at #ask keeps its entrance for the visitor who scrolls back up. A row is let go
 * when its rise ends, and marked done (data-entrance-done stops its animation for good). The entrance is the page's
 * arrival, once: a motion preference that changes during the visit, either way, ends it for every row still waiting,
 * so it neither starts late (off screen, or under the visitor's eyes) nor plays again. With reduced motion at load
 * nothing is marked unless the preference changes.
 *
 * It runs inline on Home, right after the six rows are parsed (HOLD_ENTRANCE_SCRIPT), not in a module script that a
 * slow phone loads after the entrance has begun: a visitor who scrolls away at once leaves the entrance paused, not
 * playing out off screen. Written to stand alone: its source text is the script, so it may not reach for anything
 * outside its own body.
 */
export function holdEntrance(doc: Document, options: { win?: Window } = {}): void {
  const win = (options.win ?? doc.defaultView) as (Window & typeof globalThis) | null;
  if (!win) return;
  const rows = new Set(doc.querySelectorAll<HTMLElement>('[data-home-entrance]'));
  if (!rows.size) return;
  const reduced = win.matchMedia('(prefers-reduced-motion: reduce)');
  let observer: IntersectionObserver | null = null;
  const seen = new Map<Element, boolean>();
  const update = () => {
    for (const row of rows) row.toggleAttribute('data-entrance-held', doc.hidden || !seen.get(row));
  };
  const release = (row: HTMLElement) => {
    rows.delete(row);
    observer?.unobserve(row);
    row.removeAttribute('data-entrance-held');
    row.setAttribute('data-entrance-done', '');
    if (rows.size) return;
    observer?.disconnect();
    doc.removeEventListener('visibilitychange', update);
    reduced.removeEventListener?.('change', end);
  };
  function end() {
    for (const row of [...rows]) release(row);
  }
  reduced.addEventListener?.('change', end);
  if (reduced.matches || typeof win.IntersectionObserver !== 'function') return;
  // the rows already off screen (a page opened at #ask) are held now, not a frame later when the observer reports
  for (const row of rows) {
    const box = row.getBoundingClientRect();
    seen.set(row, box.bottom > 0 && box.top < win.innerHeight && box.right > 0 && box.left < win.innerWidth);
  }
  observer = new win.IntersectionObserver((entries: IntersectionObserverEntry[]) => {
    for (const entry of entries) seen.set(entry.target, entry.isIntersecting);
    update();
  });
  for (const row of rows) {
    observer.observe(row);
    row.addEventListener('animationend', (event) => {
      if (event.target === row && event.animationName === 'home-rise' && rows.has(row)) release(row);
    });
  }
  doc.addEventListener('visibilitychange', update);
  update();
}

export const HOLD_ENTRANCE_SCRIPT = `(${holdEntrance.toString()})(document);`;
