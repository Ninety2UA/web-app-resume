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
 * It runs inline on Home, right after the rows are parsed (HOLD_ENTRANCE_SCRIPT), not in a module script that a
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
  // the screen begins at the sticky header's bottom edge: a row under the opaque header is not seen (Astra, round 28: a
  // page opened at #ask finished its title's rise under the header). The open phone menu hangs from the header and
  // covers what is under it too, through its closing roll (Sol, Astra and Neon, round 29); both are read again on a
  // resize and as the menu opens, grows and rolls up
  const header = doc.querySelector<HTMLElement>('.site-header');
  const menu = doc.querySelector<HTMLElement>('[data-phone-menu-panel]');
  const roll = menu?.querySelector<HTMLElement>('[data-phone-menu-frame]') ?? menu;
  const open = () => {
    try {
      return !!menu && menu.matches(':popover-open');
    } catch {
      return false;
    }
  };
  const rolling = () => !!menu && !open() && menu.getClientRects().length > 0;
  const measure = () => {
    let top = header ? header.offsetHeight : 0;
    if (menu && open() && menu.offsetHeight > 0) top = Math.max(top, menu.offsetTop + menu.offsetHeight);
    else if (menu && roll && rolling()) top = Math.max(top, Math.min(roll.getBoundingClientRect().bottom, menu.getBoundingClientRect().bottom));
    // covered whole, a screen one pixel tall that no row counts as seen on
    return Math.max(0, Math.min(Math.ceil(top), win.innerHeight - 1));
  };
  let inset = measure();
  // the rows already off screen (a page opened at #ask) are held now, not a frame later when the observer reports
  for (const row of rows) {
    const box = row.getBoundingClientRect();
    seen.set(row, box.bottom > inset && box.top < win.innerHeight && box.right > 0 && box.left < win.innerWidth);
  }
  const watch = () => {
    observer?.disconnect();
    observer = new win.IntersectionObserver(
      (entries: IntersectionObserverEntry[]) => {
        for (const entry of entries) {
          const screen = entry.rootBounds ? entry.rootBounds.height : win.innerHeight;
          seen.set(entry.target, screen > 1 && entry.isIntersecting && entry.intersectionRatio > 0);
        }
        update();
      },
      // a row whose edge only touches the screen's reports a share of 0, and with no threshold above 0 Firefox reports
      // nothing more as it comes on (Sol, round 30: the title stayed held once it was whole on screen)
      { rootMargin: `${-inset}px 0px 0px 0px`, threshold: [0, 0.001] },
    );
    for (const row of rows) observer.observe(row);
  };
  watch();
  let frame = 0;
  const again = () => {
    frame = 0;
    if (!rows.size) return;
    const now = measure();
    if (now !== inset) {
      inset = now;
      watch();
    }
    if (rolling()) frame = win.requestAnimationFrame(again);
  };
  const changed = () => {
    if (!frame) again();
  };
  win.addEventListener('resize', changed);
  if (menu) {
    menu.addEventListener('toggle', changed);
    if (typeof win.ResizeObserver === 'function') new win.ResizeObserver(changed).observe(menu);
  }
  for (const row of rows) {
    row.addEventListener('animationend', (event) => {
      if (event.target === row && event.animationName === 'home-rise' && rows.has(row)) release(row);
    });
  }
  doc.addEventListener('visibilitychange', update);
  update();
}

export const HOLD_ENTRANCE_SCRIPT = `(${holdEntrance.toString()})(document);`;
