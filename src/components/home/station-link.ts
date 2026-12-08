import type { landGlide as LandGlide, watchGlide as WatchGlide } from '../../scripts/glide';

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
 * source text is the script, so it may not reach for anything outside its own body; the glide's watch and landing
 * (src/scripts/glide.ts) come in as arguments, as their own source text.
 */
export function bindStationLink(
  doc: Document,
  watchGlide: typeof WatchGlide,
  landGlide: typeof LandGlide,
): void {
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
    const calm = view?.matchMedia('(prefers-reduced-motion: reduce)');
    const reduce = calm?.matches ?? true;
    /* Where to land: the section's start, unless a short window (a phone on its side, zoom) would leave the field or
       its button below it; then the question form's foot at the window's foot, so the field that takes focus is seen.
       The section's start sits under the sticky bar (the root's scroll-padding-top). */
    const form = field.closest('form') ?? field;
    // measured at each landing, so a window resized or turned on its side during the glide lands by its new size
    const go = (behavior: ScrollBehavior) => {
      const pad = view ? parseFloat(view.getComputedStyle(doc.documentElement).scrollPaddingTop) || 0 : 0;
      const fits = form.getBoundingClientRect().bottom - section.getBoundingClientRect().top + pad <= (view?.innerHeight ?? 0);
      if (fits) section.scrollIntoView({ behavior, block: 'start' });
      else form.scrollIntoView({ behavior, block: 'end' });
    };
    go(reduce ? 'auto' : 'smooth');
    field.focus({ preventScroll: true });
    // without a window there is no reduced-motion setting to read, so `reduce` is true there too
    if (reduce || !view) return;
    // a key pressed while the smooth scroll still runs would stop it short (the browser brings the caret into view
    // where it is), leaving Ask's button below the screen: the first key lands the jump at once instead. Time ends the
    // wait, never scrollend: on a slow phone the end of an earlier scroll is reported only after the press.
    // Not landed again when the key took focus away (Shift+Tab back to the link): the browser brings the newly focused
    // link into view
    const land = () => {
      done();
      landGlide(view, go, () => doc.activeElement === field, field);
    };
    const resized = () => go(calm?.matches ? 'auto' : 'smooth');
    const calmed = () => {
      if (calm?.matches) land();
    };
    const watch = watchGlide(view);
    const done = () => {
      field.removeEventListener('keydown', land);
      field.removeEventListener('beforeinput', land);
      calm?.removeEventListener?.('change', calmed);
      view.removeEventListener('resize', resized);
      watch.dispose();
    };
    field.addEventListener('keydown', land);
    field.addEventListener('beforeinput', land);
    calm?.addEventListener?.('change', calmed);
    view.addEventListener('resize', resized);
    watch.arm(event.timeStamp, done, 1500);
  });
}
