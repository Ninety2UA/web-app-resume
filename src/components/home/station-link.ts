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
    const calm = view?.matchMedia('(prefers-reduced-motion: reduce)');
    const reduce = calm?.matches ?? true;
    /* Where to land: the section's start, unless a short window (a phone on its side, zoom) would leave the field or
       its button below it; then the question form's foot at the window's foot, so the field that takes focus is seen.
       The section's start sits under the sticky bar (the root's scroll-padding-top). */
    const form = field.closest('form') ?? field;
    // measured at each landing, so a window resized or turned on its side during the glide lands by its new size
    // (Astra, round 35: the field 134 px below a window shrunk from 640 to 256 px)
    const go = (behavior: ScrollBehavior) => {
      const pad = view ? parseFloat(view.getComputedStyle(doc.documentElement).scrollPaddingTop) || 0 : 0;
      const fits = form.getBoundingClientRect().bottom - section.getBoundingClientRect().top + pad <= (view?.innerHeight ?? 0);
      if (fits) section.scrollIntoView({ behavior, block: 'start' });
      else form.scrollIntoView({ behavior, block: 'end' });
    };
    go(reduce ? 'auto' : 'smooth');
    field.focus({ preventScroll: true });
    if (reduce) return;
    // a key pressed while the smooth scroll still runs would stop it short (the browser brings the caret into view
    // where it is), leaving Ask's button below the screen: the first key lands the jump at once instead. Time ends the
    // wait, never scrollend: on a slow phone the end of an earlier scroll is reported only after the press
    // reduced motion switched on while it glides lands it at once too (Neon, round 32: it glided 1,665 px on)
    // landed again a frame later: Chrome could still carry the page up to 200 px past Ask after the first landing, with
    // the field off a short screen (Fable, round 34). Not when the key took focus away (Shift+Tab back to the link):
    // the browser brings the newly focused link into view, and landing at Ask again left it 1,277 px above the screen
    // (Sol and Fable, round 35)
    const land = () => {
      done();
      go('auto');
      view?.requestAnimationFrame(() => {
        if (doc.activeElement === field) go('auto');
      });
      /* Chrome can still move the page by the glide's last step after a key has moved focus on (Tab twice), leaving
         the newly focused control behind the sticky header (Sol, round 36): for a moment after the landing, whatever
         takes focus is brought clear of the header two frames later */
      const settle = (e: Event) =>
        view?.requestAnimationFrame(() => view.requestAnimationFrame(() => clear(e.target)));
      doc.addEventListener('focusin', settle);
      settle({ target: doc.activeElement } as unknown as Event);
      setTimeout(() => doc.removeEventListener('focusin', settle), 600);
    };
    const clear = (el: EventTarget | null) => {
      if (!view || !(el instanceof view.Element) || el === field || el === doc.body) return;
      const pad = parseFloat(view.getComputedStyle(doc.documentElement).scrollPaddingTop) || 0;
      const box = el.getBoundingClientRect();
      if (box.top < pad - 1 || box.bottom > view.innerHeight + 1) el.scrollIntoView({ block: 'nearest' });
    };
    // a window resized during the glide lands by its new size
    const resized = () => go(calm?.matches ? 'auto' : 'smooth');
    const calmed = () => {
      if (calm?.matches) land();
    };
    // over once it has arrived (the page still for 200 ms) or once the visitor takes the scroll over after it began (a
    // wheel turned up or down, a finger dragging, the middle button or a press on the page's scrollbar): then the page is
    // theirs, and reduced motion switched on later pulls nothing back to Ask (Sol, Astra and Fable, round 33: 550 px). A
    // press on the page or its margin (the middle button's too) and a sideways wheel leave the glide running, so it
    // still lands (Astra and Sol, rounds 34 and 35), and so does a wheel turned mostly sideways (Sol, Contact's round 42:
    // 250 px sideways and 2 down counted as taking over). Taking over stops the browser's own smooth scroll where it is,
    // so the visitor's input moves the page from there (Astra and Sol, Contact's round 42: Chromium and WebKit carried
    // the page on to Ask after a wheel turned up). The same rule as the row pages' takesOver (src/scripts/rows.ts) and
    // Contact's topic index, written out here to stand alone.
    const began = event.timeStamp;
    // Firefox takes an instant scroll to where the page already is as nothing to do and lets its smooth scroll run on,
    // adding the wheel to where that was going (Astra, Contact's round 43): a pixel's move first stops it
    const stop = () => {
      if (!view) return;
      const { scrollX: x, scrollY: y } = view;
      view.scrollTo({ left: x, top: y >= 1 ? y - 1 : y + 1, behavior: 'instant' });
      view.scrollTo({ left: x, top: y, behavior: 'instant' });
    };
    let still = setTimeout(() => done(), 300);
    const moved = () => {
      clearTimeout(still);
      still = setTimeout(() => done(), 200);
    };
    // where a finger came down: it takes the scroll over once it has moved mostly up or down, not sideways (Astra,
    // round 36)
    let from: { x: number; y: number } | null = null;
    const touched = (e: Event) => {
      const at = (e as TouchEvent).touches?.[0];
      from = at ? { x: at.clientX, y: at.clientY } : null;
    };
    const took = (e: Event) => {
      if (e.timeStamp <= began) return;
      if (e.type === 'touchmove') {
        const at = (e as TouchEvent).touches?.[0];
        const dy = at && from ? Math.abs(at.clientY - from.y) : 0;
        if (at && from && dy > 10 && dy > Math.abs(at.clientX - from.x)) {
          stop();
          done();
        }
        return;
      }
      const root = doc.documentElement;
      const press = e as PointerEvent;
      const wheel = e as WheelEvent;
      const over =
        e.type === 'wheel'
          ? Math.abs(wheel.deltaY) > Math.abs(wheel.deltaX) && !wheel.ctrlKey
          : (press.pointerType !== 'touch' && (press.clientX >= root.clientWidth || press.clientY >= root.clientHeight));
      if (over) {
        stop();
        done();
      }
    };
    const done = () => {
      field.removeEventListener('keydown', land);
      field.removeEventListener('beforeinput', land);
      calm?.removeEventListener?.('change', calmed);
      view?.removeEventListener('resize', resized);
      view?.removeEventListener('touchstart', touched, true);
      view?.removeEventListener('scroll', moved);
      for (const type of ['wheel', 'touchmove', 'pointerdown']) view?.removeEventListener(type, took, true);
      clearTimeout(timer);
      clearTimeout(still);
    };
    field.addEventListener('keydown', land);
    field.addEventListener('beforeinput', land);
    calm?.addEventListener?.('change', calmed);
    view?.addEventListener('resize', resized);
    view?.addEventListener('touchstart', touched, { passive: true, capture: true });
    view?.addEventListener('scroll', moved, { passive: true });
    for (const type of ['wheel', 'touchmove', 'pointerdown']) view?.addEventListener(type, took, { passive: true, capture: true });
    const timer = setTimeout(done, 1500);
  });
}
