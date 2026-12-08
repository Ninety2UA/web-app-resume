/**
 * Contact's topic index (ruling 226, option C of the Round 8 boards): the form's ten topics under the hero buttons,
 * shown from 1440 px. Each is a link to /contact?topic=<slug>#send-a-message. Opened without this script (a new tab, a
 * link from elsewhere) the island chooses that chip as it hydrates (its one-topic prefill, src/lib/contact-topics.ts);
 * with JavaScript off the link only lands on the form, which sends only with scripts anyway (plan, "Sending without
 * JavaScript"; round 41). Pressed by pointer or with Enter, it chooses that chip in Send a Message (a chip already
 * chosen stays chosen), scrolls there, smoothly unless the visitor asks for reduced motion, and moves focus to the
 * chosen chip, so the next key goes on from the form. Once a message is sent the chips are gone: the link scrolls to
 * the receipt and focus goes to its heading (round 41). A click with a modifier is left to the browser (a new tab or
 * window).
 *
 * The landing follows Home's workstation link (src/components/home/station-link.ts), whose rules the council's rounds 32
 * to 36 settled: the section's start under the sticky bar, or the focused chip in the middle of a window too short to
 * show both (round 41); reduced motion switched on, a key pressed or the window resized while it glides lands it at
 * once, by the window's size then; and once the visitor takes the scroll over, it is theirs. Enter held down past the
 * system's repeat delay sends its repeats to the chip that just took focus, which would clear the topic again: they are
 * ignored until the key comes up (Fable, round 41).
 *
 * The chip is chosen by pressing it, so the press goes where any press on a chip goes: the island's handler once it
 * has hydrated, or the page's early handler before then (earlyContact, src/scripts/early-presses.ts), which the island
 * adopts. It runs inline with Contact's early presses (EARLY_CONTACT_SCRIPT), so a press in the moment after the
 * first paint works too; that script is its only owner. A listener on the document, so it holds before the links are
 * parsed. Written to stand alone: its source text is the script, so it may not reach for anything outside its body.
 */
export function bindTopicIndex(doc: Document): void {
  /* What pressed a link last: a pointer (a mouse, a finger, a pen) or a key. A click's detail cannot tell them apart:
     Firefox gives Enter on a link a detail of 1, as a mouse's click (round 42). Two listeners for the page's life; the
     pointer's kind sets how far apart a double tap's two presses may land. */
  let byPointer = false;
  let pressedBy = '';
  doc.addEventListener(
    'pointerdown',
    (e) => {
      byPointer = true;
      pressedBy = (e as PointerEvent).pointerType;
    },
    true,
  );
  doc.addEventListener('keydown', () => (byPointer = false), true);
  doc.addEventListener('click', (event) => {
    const link = (event.target as Element | null)?.closest?.('a[data-topic-link]');
    const section = doc.getElementById('send-a-message');
    if (!link || !section) return;
    // a click with a modifier (a new tab, a new window) or another button is the browser's: this page stays as it is
    const click = event as MouseEvent;
    if (click.metaKey || click.ctrlKey || click.shiftKey || click.altKey || click.button !== 0) return;
    event.preventDefault();
    const label = link.getAttribute('data-topic-link');
    let chip: HTMLElement | null = null;
    for (const each of section.querySelectorAll<HTMLElement>('.contact-chip')) {
      if (each.getAttribute('data-label') === label) chip = each;
    }
    if (chip && chip.getAttribute('aria-pressed') !== 'true' && chip.getAttribute('aria-disabled') !== 'true') chip.click();
    // a pointer's press: the second press of a double click or a double tap would land on whatever the glide (or, with
    // reduced motion, the jump) has brought under the pointer, another topic, a chip or a channel's link, and take focus
    // there (Fable, round 42: 16 of 42 double taps in Chromium; Astra, round 43: focus left on a hero link above the
    // window). For half a second a pointer's press within a double tap's reach of this click (16 px for a mouse or pen,
    // 48 for a finger) is swallowed: its press moves no focus and selects no text, its click presses nothing. A press
    // caught in that half second is held until its click comes, however late the button comes up (Astra, round 44: a
    // press at 350 ms released at 575 chose the chip under it), or it is cancelled, or 2 s pass. A press anywhere else
    // is the visitor's next choice: it goes through and ends the guard, so a later press back at the first spot does
    // too (Astra, rounds 43 and 44: a click on another chip right after the jump was lost, then a third choice), and so
    // does a press with a modifier key or another button, which is the browser's. A key's click passes, and so does
    // the chip.click() above
    const pointer = byPointer;
    if (pointer) {
      const at = { x: click.clientX, y: click.clientY, reach: pressedBy === 'touch' ? 48 : 16 };
      const near = (e: MouseEvent) => byPointer && Math.hypot(e.clientX - at.x, e.clientY - at.y) <= at.reach;
      let waiting = true;
      let held = false;
      const twice = (e: Event) => {
        if (e.type === 'pointercancel') {
          if (held) end();
          return;
        }
        // a press with a modifier key or another button is the browser's (a new tab or window) and the visitor's own
        // next step: it goes through and ends the guard (Sol, round 44: a Shift-click right after a click was lost)
        const again = e as MouseEvent;
        if (again.metaKey || again.ctrlKey || again.shiftKey || again.altKey || again.button !== 0) return end();
        if (e.type === 'mousedown') {
          if (waiting && near(again)) {
            e.preventDefault();
            held = true;
          } else end();
          return;
        }
        // a click: the one of a press held, or one with no press of its own here (a script's), near the first
        if (held || (waiting && near(again))) {
          e.preventDefault();
          e.stopPropagation();
        }
        held = false;
        if (!waiting) end();
      };
      const types = ['mousedown', 'click', 'pointercancel'];
      const end = () => {
        for (const type of types) doc.removeEventListener(type, twice, true);
        clearTimeout(late);
      };
      for (const type of types) doc.addEventListener(type, twice, true);
      setTimeout(() => {
        waiting = false;
        if (!held) end();
      }, 500);
      const late = setTimeout(end, 2000);
    }
    // what takes focus: the chip, or once a message is sent, the receipt's heading (it takes focus from a script)
    const target = chip ?? section.querySelector<HTMLElement>('.receipt__title');
    const view = doc.defaultView;
    const calm = view?.matchMedia('(prefers-reduced-motion: reduce)');
    const reduce = calm?.matches ?? true;
    /* Where to land: the section's start, unless a short window would leave what takes focus (and its 4 px ring) below
       it; then that in the window's middle. The section's start sits under the sticky bar (the root's
       scroll-padding-top), and so does the middle. Measured at each landing, so a window resized during the glide lands
       by its new size. */
    const go = (behavior: ScrollBehavior) => {
      const pad = view ? parseFloat(view.getComputedStyle(doc.documentElement).scrollPaddingTop) || 0 : 0;
      const fits =
        !target || target.getBoundingClientRect().bottom + 6 - section.getBoundingClientRect().top + pad <= (view?.innerHeight ?? 0);
      if (fits) section.scrollIntoView({ behavior, block: 'start' });
      else target.scrollIntoView({ behavior, block: 'center' });
    };
    go(reduce ? 'auto' : 'smooth');
    if (!target) return;
    target.focus({ preventScroll: true });
    // Enter, which pressed the link, may still be down: its repeats reach what just took focus, and pressing the chip
    // again would clear the topic (Fable, round 41). After a key's press only, Enter's repeats alone are ignored, until a
    // key comes up, another goes down, focus moves on or the window loses it (Astra, Sol and Fable, round 42: after a
    // mouse press the guard stayed, and a held arrow or Tab stopped dead on the chip)
    if (!pointer) {
      const hold = (e: KeyboardEvent) => {
        if (e.key === 'Enter' && e.repeat) e.preventDefault();
        else release();
      };
      const release = () => {
        target.removeEventListener('keydown', hold);
        target.removeEventListener('focusout', release);
        doc.removeEventListener('keyup', release, true);
        view?.removeEventListener('blur', release);
      };
      target.addEventListener('keydown', hold);
      target.addEventListener('focusout', release);
      doc.addEventListener('keyup', release, true);
      view?.addEventListener('blur', release);
    }
    if (reduce) return;
    // a key pressed while the smooth scroll still runs (Tab on to the next chip) would stop it short: the first key lands
    // it at once, and again a frame later while focus stays in the section, since Chrome can still carry the page on by
    // the glide's last step (Home's workstation link, rounds 34 and 35; here 57 px past the section's start after a Tab
    // to the next chip). Not when the key took focus out of it (Shift+Tab back to the link): the browser brings that
    // into view
    const land = () => {
      done();
      go('auto');
      view?.requestAnimationFrame(() => {
        if (section.contains(doc.activeElement)) go('auto');
      });
      // for a moment after the landing, whatever takes focus is brought clear of the sticky header two frames later
      const settle = (e: Event) =>
        view?.requestAnimationFrame(() => view.requestAnimationFrame(() => clear(e.target)));
      doc.addEventListener('focusin', settle);
      settle({ target: doc.activeElement } as unknown as Event);
      setTimeout(() => doc.removeEventListener('focusin', settle), 600);
    };
    const clear = (el: EventTarget | null) => {
      if (!view || !(el instanceof view.Element) || el === target || el === doc.body) return;
      const pad = parseFloat(view.getComputedStyle(doc.documentElement).scrollPaddingTop) || 0;
      const box = el.getBoundingClientRect();
      if (box.top < pad - 1 || box.bottom > view.innerHeight + 1) el.scrollIntoView({ block: 'nearest' });
    };
    // a window resized during the glide lands by its new size
    const resized = () => go(calm?.matches ? 'auto' : 'smooth');
    // reduced motion switched on while it glides lands it at once (Sol, round 41)
    const calmed = () => {
      if (calm?.matches) land();
    };
    // over once it has arrived (the page still for 200 ms) or once the visitor takes the scroll over after it began (a
    // wheel turned mostly up or down, a finger dragging mostly up or down, a press on the page's scrollbar): then the
    // page is theirs, and reduced motion switched on later pulls nothing back. A press on the page or its margin and a
    // wheel turned mostly sideways leave the glide running, so it still lands (Sol, round 42: 250 px sideways and 2 down
    // counted as taking over). Taking over stops the browser's own smooth scroll where it is, so the visitor's input
    // moves the page from there (Astra and Sol, round 42: Chromium and WebKit carried the page on to the form after a
    // wheel turned up, and Chromium after a finger's drag). The same rule as station-link.ts and rows.ts, written out
    // here to stand alone.
    const began = event.timeStamp;
    // Firefox takes an instant scroll to where the page already is as nothing to do and lets its smooth scroll run on,
    // then adds the wheel to where that was going (Astra, round 43: a wheel 200 px up at 275 ended at 522, the form's
    // start less 200): a pixel's move first stops it, and the page goes back to where it was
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
          : press.pointerType !== 'touch' && (press.clientX >= root.clientWidth || press.clientY >= root.clientHeight);
      if (over) {
        stop();
        done();
      }
    };
    const done = () => {
      target.removeEventListener('keydown', land);
      calm?.removeEventListener?.('change', calmed);
      view?.removeEventListener('resize', resized);
      view?.removeEventListener('touchstart', touched, true);
      view?.removeEventListener('scroll', moved);
      for (const type of ['wheel', 'touchmove', 'pointerdown']) view?.removeEventListener(type, took, true);
      clearTimeout(timer);
      clearTimeout(still);
    };
    target.addEventListener('keydown', land);
    calm?.addEventListener?.('change', calmed);
    view?.addEventListener('resize', resized);
    view?.addEventListener('touchstart', touched, { passive: true, capture: true });
    view?.addEventListener('scroll', moved, { passive: true });
    for (const type of ['wheel', 'touchmove', 'pointerdown']) view?.addEventListener(type, took, { passive: true, capture: true });
    const timer = setTimeout(done, 1500);
  });
}
