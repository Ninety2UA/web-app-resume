/**
 * The Home workstation is covered by one link to the Ask section (href="#ask", so it lands there without scripts too),
 * an empty sibling stretched over the inert picture. Pressed by pointer or with Enter, it scrolls Ask into view,
 * smoothly unless the visitor asks for reduced motion, with the field and its button on screen even in a short window,
 * and puts the caret in the question field, which the Ask island
 * renders on the server so it is there before hydration. A click with a modifier is left to the browser, so Command
 * or Ctrl opens Ask in a new tab. A key pressed before the smooth scroll ends finishes it at
 * once, so the first letters typed cannot stop it short of the field and its button.
 *
 * It runs inline with Home's early presses (EARLY_ASK_SCRIPT, src/scripts/early-presses.ts), so a press in the moment
 * after the first paint, before the page's module scripts arrive on a slow phone, focuses the field too; that script
 * is its only owner. A listener on the document, so it holds before the link is parsed. Written to stand alone: its
 * source text is the script, so it may not reach for anything outside its own body.
 */
export function bindStationLink(doc: Document): void {
  doc.addEventListener('click', (event) => {
    const link = (event.target as Element | null)?.closest?.('a[data-station-link]');
    const section = doc.getElementById('ask');
    const field = doc.getElementById('ask-question');
    if (!link || !section || !field || field.tagName !== 'INPUT') return;
    // a click with a modifier (a new tab, a new window) or another button is the browser's: this page stays as it is
    const click = event as MouseEvent;
    if (click.metaKey || click.ctrlKey || click.shiftKey || click.altKey || click.button !== 0) return;
    event.preventDefault();
    const view = doc.defaultView;
    const reduce = view?.matchMedia('(prefers-reduced-motion: reduce)').matches ?? true;
    /* Where to land: the section's start, unless a short window (a phone on its side, zoom) would leave the field or
       its button below it; then the question form's foot at the window's foot, so the field that takes focus is seen.
       The section's start sits under the sticky bar (the root's scroll-padding-top). */
    const form = field.closest('form') ?? field;
    const pad = view ? parseFloat(view.getComputedStyle(doc.documentElement).scrollPaddingTop) || 0 : 0;
    const fits = form.getBoundingClientRect().bottom - section.getBoundingClientRect().top + pad <= (view?.innerHeight ?? 0);
    const go = (behavior: ScrollBehavior) =>
      fits ? section.scrollIntoView({ behavior, block: 'start' }) : form.scrollIntoView({ behavior, block: 'end' });
    go(reduce ? 'auto' : 'smooth');
    field.focus({ preventScroll: true });
    if (reduce) return;
    // a key pressed while the smooth scroll still runs would stop it short (the browser brings the caret into view
    // where it is), leaving Ask's button below the screen: the first key lands the jump at once instead. Time ends the
    // wait, never scrollend: on a slow phone the end of an earlier scroll is reported only after the press
    const land = () => {
      done();
      go('auto');
    };
    const done = () => {
      field.removeEventListener('keydown', land);
      field.removeEventListener('beforeinput', land);
      clearTimeout(timer);
    };
    field.addEventListener('keydown', land);
    field.addEventListener('beforeinput', land);
    const timer = setTimeout(done, 1500);
  });
}
