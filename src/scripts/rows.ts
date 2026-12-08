/**
 * Rows that open, with a filter, an index that follows the reader, deep links and the phone index sheet. One engine
 * for every page that lists things this way (Experience, Projects, the Collaboration phone sheet). It knows no page:
 * it reads data attributes and writes ARIA state, the hidden attribute, a few data attributes and CSS variables; the
 * page's stylesheet draws every state.
 *
 * Markup, inside one root element `[data-rows]` (a page may hold several roots):
 *
 * - `[data-rows-item]` with an `id`: one entry. The id is its deep link (`/page#id`) and the landing target, so give
 *   it the `scroll-margin-top` the page lands rows at. Optional `data-rows-tags="a b"` for the filter.
 *   Inside, optionally, `button[data-rows-toggle][aria-controls]`, rendered `disabled` with no aria-expanded (the
 *   engine enables it and sets its state from the panel; put it in the row's h2), and the panel it controls,
 *   `[data-rows-panel]`, server-rendered with `hidden="until-found"` when closed. The panel's first child is its
 *   content (it fades; keep the panel itself free of padding and borders, so it can close to nothing).
 *   `[data-rows-cell]`: decoration for the toggle (the plus cell), hidden when script is off.
 * - `[data-rows-group]`: a group of items with its head; it is hidden while none of its items is shown.
 * - `[data-rows-list]`: the element that holds the items. Its top is "the list reaching the top" for the phone bar,
 *   and it fades when the filter swaps the list. Defaults to the root.
 * - `fieldset[data-rows-filter]` with radio inputs: value "all" shows every item, any other value the items whose
 *   tags include it. The fieldset gets `--rows-choice` (the chosen radio's position, from 0) for a sliding fill.
 *   An optional status line, `[data-rows-status="{count} of {total} shown"]` with role="status", says how many items
 *   the visitor's choice shows (its template's {count} and {total} filled in); it stays empty until a choice.
 * - `[data-rows-index]` (any number, the phone sheet's included): links `a[href="#id"]` to items, each inside an
 *   optional `[data-rows-entry]` wrapper that is hidden with its item; `[data-rows-index-group]` wraps a group head
 *   and its entries and is hidden while empty. The link of the item being read gets `aria-current="true"` (above the
 *   list, the first item shown, so one entry is always current). An
 *   optional `[data-rows-rule]` inside the index gets `--rows-rule-y` (px) and `--rows-rule-h` (unitless px) for one
 *   rule that slides to the current entry; the index gets `data-rows-has-active` while one is current.
 * - `[data-rows-bar]` (phone): gets `data-shown` while the list's top has passed the top of the viewport and the
 *   list is still under it. Its `[data-rows-bar-label]` repeats the current index entry (a copy of the link's
 *   content). A tap anywhere on it presses its `button[data-rows-sheet-open]`, which opens the sheet.
 * - `dialog[data-rows-sheet]`: opened modal; closes by Escape, a tap outside it, its `[data-rows-sheet-close]`
 *   button, and a swipe down from `[data-rows-sheet-grab]` (or from anywhere on it when its content does not
 *   scroll). Focus then returns to the open button. Choosing a link in it closes it and goes to that item. While
 *   it animates out it carries `data-closing`. The sheet is the phone's: when the window widens to the desktop
 *   breakpoint it closes at once, and focus moves to the current entry of an index the desktop shows, else the
 *   page's h1, else the body.
 * - `[data-rows-target="id"]` anywhere in the document (a hero picture, say): a click opens that item.
 *
 * Behaviour: an item named in the address opens on load (after the fonts) and on hashchange and lands at its
 * scroll margin; a filter that hides it is reset to "all" first. An index link or a target opens its item, scrolls
 * to it, writes the address with replaceState (Back leaves the page) and, for index links, moves focus to the
 * item's toggle (to its heading when it has none). Several items can be open. Closed panels always carry
 * hidden="until-found": where `beforematch` exists, find in page opens them; where it is missing (Safari), the
 * browser treats the value as plain hidden and the toggles still work. (The value also keeps Tailwind's preflight,
 * which hides every other [hidden] with !important, off the panels, so print and no-script styles can show them.)
 * Reduced motion: no slides or height changes, a short fade on panel content, instant scrolls.
 *
 * Without script, `ROWS_NOSCRIPT_CSS` (inline it in a <noscript> style and add its hash to the page policy) shows
 * every panel and hides the controls that need the script. Print is the page's to style: under `@media print`, give
 * `[data-rows-panel][hidden]` display block and content-visibility visible (both !important) and hide the index,
 * the filter and the bar. Rows and groups the filter hides carry the plain hidden attribute, which Tailwind's base
 * layer hides with !important; to print them, show `[data-rows-item][hidden]` and `[data-rows-group][hidden]` under
 * `@media print` from inside `@layer base` (experience.css, projects.css).
 */

import { DESKTOP, REDUCED } from '../lib/media';

const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';
/** A panel's height sets off at once and slows down gently: at 60 Hz no frame covers more than 15% of the way. */
const FOLD = { duration: 280, easing: 'cubic-bezier(0.25, 0.5, 0.25, 1)' };
const DEFAULT_SPY_MARGIN = '-96px 0px -70% 0px';
/** How long the scroll spy defers to an index click while the page scrolls to the chosen row. */
const PIN_MS = 1200;
/** Sent from a row the index (or a link to it) jumps to, before the page scrolls there; `detail.ms` is how long the
 * jump may take. */
export const JUMP_EVENT = 'rows:jump';

export const ROWS_NOSCRIPT_CSS =
  '[data-rows-panel][hidden]{display:block!important;content-visibility:visible!important}' +
  '[data-rows-filter],[data-rows-bar]{display:none!important}[data-rows-cell]{visibility:hidden}';

export interface RevealOptions {
  /** Move focus to the item's toggle, or its heading when it has none (index links do). */
  focus?: boolean;
  /** Scroll smoothly and animate the panel (clicks do; loads and address changes jump). */
  smooth?: boolean;
  /** Write the item into the address with replaceState. */
  writeHash?: boolean;
}

export interface Rows {
  /** The chosen filter value ("all" when the page has no filter). */
  readonly filter: string;
  /** The id of the item being read, as the index marks it, or null above the list. */
  readonly active: string | null;
  isOpen(id: string): boolean;
  open(id: string): void;
  close(id: string): void;
  toggle(id: string): void;
  /** Opens an item and brings it into view, resetting a filter that hides it. */
  reveal(id: string, options?: RevealOptions): void;
  setFilter(value: string): void;
  openSheet(): void;
  closeSheet(): void;
  destroy(): void;
}

export function initRows(root: HTMLElement): Rows {
  const doc = root.ownerDocument;
  const win = doc.defaultView as Window & typeof globalThis;
  const cleanups: Array<() => void> = [];
  const on = (target: EventTarget, type: string, fn: (e: Event) => void, options?: AddEventListenerOptions | boolean) => {
    target.addEventListener(type, fn, options);
    cleanups.push(() => target.removeEventListener(type, fn, options));
  };
  const reduced = () => win.matchMedia?.(REDUCED).matches ?? false;

  const items = [...root.querySelectorAll<HTMLElement>('[data-rows-item][id]')];
  const byId = new Map(items.map((item) => [item.id, item]));
  const groups = [...root.querySelectorAll<HTMLElement>('[data-rows-group]')];
  const list = root.querySelector<HTMLElement>('[data-rows-list]') ?? root;
  const filterSet = root.querySelector<HTMLElement>('[data-rows-filter]');
  const radios = filterSet ? [...filterSet.querySelectorAll<HTMLInputElement>('input[type="radio"]')] : [];
  const indexes = [...root.querySelectorAll<HTMLElement>('[data-rows-index]')];
  const idOf = (link: HTMLAnchorElement) => decodeURIComponent(link.getAttribute('href')!.slice(1));
  const links = indexes.flatMap((ix) => [...ix.querySelectorAll<HTMLAnchorElement>('a[href^="#"]')]).filter((a) => byId.has(idOf(a)));
  const bar = root.querySelector<HTMLElement>('[data-rows-bar]');
  const barLabel = bar?.querySelector<HTMLElement>('[data-rows-bar-label]') ?? null;
  const sheet = root.querySelector<HTMLDialogElement>('dialog[data-rows-sheet]');
  const sheetButton = root.querySelector<HTMLElement>('[data-rows-sheet-open]');
  const grab = sheet?.querySelector<HTMLElement>('[data-rows-sheet-grab]') ?? null;

  const toggleOf = (item: HTMLElement) =>
    [...item.querySelectorAll<HTMLButtonElement>('[data-rows-toggle]')].find((t) => t.closest('[data-rows-item]') === item) ?? null;
  const panelOf = (item: HTMLElement) => {
    const id = toggleOf(item)?.getAttribute('aria-controls');
    return (id ? doc.getElementById(id) : null) ?? item.querySelector<HTMLElement>('[data-rows-panel]');
  };
  const itemIsOpen = (item: HTMLElement) => toggleOf(item)?.getAttribute('aria-expanded') === 'true';

  /* The toggles arrive disabled and with no expanded state: without the script every panel shows, and a button that
     says "collapsed" over an open panel and does nothing would mislead (WCAG 4.1.2). Here they take their state from
     their panels and become buttons. */
  for (const item of items) {
    const toggle = toggleOf(item);
    if (!toggle) continue;
    const panel = panelOf(item);
    toggle.setAttribute('aria-expanded', String(!!panel && !panel.hasAttribute('hidden')));
    toggle.disabled = false;
  }

  // ---------- panels ----------
  const running = new WeakMap<Element, Animation[]>();
  const stop = (el: Element) => {
    for (const a of running.get(el) ?? []) a.cancel();
    running.delete(el);
  };
  const play = (el: HTMLElement, frames: Keyframe[], options: KeyframeAnimationOptions): Animation | null => {
    if (typeof el.animate !== 'function') return null;
    const a = el.animate(frames, options);
    running.set(el, [...(running.get(el) ?? []), a]);
    return a;
  };
  /** While its height moves, a panel clips its content. The height runs in px: grid rows at 0fr keep the content's own
      padding, so a row closing on them stopped at that height and then jumped shut. */
  const moving = (panel: HTMLElement, on: boolean) => {
    panel.style.overflow = on ? 'hidden' : '';
  };
  /** How much of a panel moves: what is on the screen, or one screen of it when the page is on its way to the row. The
      rest of a tall panel would move below the screen, unseen, and take most of the time and the distance. */
  const reach = (panel: HTMLElement, travelling: boolean) => {
    const { top, height } = panel.getBoundingClientRect();
    return Math.min(height, travelling ? win.innerHeight : Math.max(0, win.innerHeight - top));
  };

  function setOpen(item: HTMLElement, open: boolean, animate: boolean, travelling = false) {
    const toggle = toggleOf(item);
    const panel = panelOf(item);
    if (!toggle || !panel || itemIsOpen(item) === open) return;
    toggle.setAttribute('aria-expanded', String(open));
    item.toggleAttribute('data-open', open);
    // a closing panel leaves Tab's reach as its toggle says closed, not when its fold ends; focus inside it goes back to
    // the toggle. Inert comes off once hidden="until-found" holds it, so find in page still reaches its text.
    panel.inert = !open;
    if (!open && panel.contains(doc.activeElement)) toggle.focus({ preventScroll: true });
    const content = panel.firstElementChild as HTMLElement | null;
    // a row turned round partway goes on from the height and the fade it has
    const partway =
      content && running.has(panel) ? { height: panel.getBoundingClientRect().height, opacity: win.getComputedStyle(content).opacity } : null;
    stop(panel);
    if (content) stop(content);
    moving(panel, false);
    if (open) {
      panel.removeAttribute('hidden');
      if (!animate || !content) return;
      if (reduced()) {
        play(content, [{ opacity: 0 }, { opacity: 1 }], { duration: 120, easing: 'ease' });
        return;
      }
      const to = reach(panel, travelling);
      const height = play(panel, [{ height: `${Math.min(partway?.height ?? 0, to)}px` }, { height: `${to}px` }], FOLD);
      if (!height) return;
      moving(panel, true);
      play(
        content,
        partway
          ? [{ opacity: partway.opacity }, { opacity: 1 }]
          : [{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'none' }],
        { duration: 200, delay: partway ? 0 : 40, easing: EASE_OUT, fill: 'backwards' },
      );
      height.finished.then(() => {
        stop(panel);
        moving(panel, false);
      }, () => {});
      return;
    }
    const done = () => {
      moving(panel, false);
      stop(panel);
      if (content) stop(content);
      if (toggle.getAttribute('aria-expanded') === 'false') {
        panel.setAttribute('hidden', 'until-found');
        panel.inert = false;
      }
    };
    if (!animate || !content) return done();
    if (reduced()) {
      const fade = play(content, [{ opacity: 1 }, { opacity: 0 }], { duration: 120, easing: 'ease', fill: 'forwards' });
      return fade ? void fade.finished.then(done, () => {}) : done();
    }
    const from = Math.min(partway?.height ?? Infinity, reach(panel, false));
    const height = play(panel, [{ height: `${from}px` }, { height: '0px' }], { ...FOLD, fill: 'forwards' });
    if (!height) return done();
    moving(panel, true);
    // the text is gone before the row is closed, but not long before: it must not leave an empty gap that closes
    play(content, [{ opacity: partway?.opacity ?? 1 }, { opacity: 0 }], { duration: 200, easing: 'ease', fill: 'forwards' });
    height.finished.then(done, () => {});
  }

  /* A smooth scroll the page starts (an index jump, the filter's way back to the list) lands at once when reduced motion
     is switched on while it glides (Sol, Astra and Neon, rounds 31 and 32). It is forgotten once it has arrived (the
     page has not scrolled for 200 ms), once the visitor takes the scroll over (see takesOver), or after 3 s; never on
     scrollend, which an earlier scroll can send after the glide has begun (Sol, round 32). A visitor who scrolls away
     once it has arrived is not pulled back (Fable, round 33). */
  const SCROLL_KEYS = ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ', 'Spacebar'];
  /* Input that takes the scroll over from a glide: a wheel turned up or down (not sideways, not a pinch), a finger
     dragging, a press on the page's scrollbar, and a key that scrolls the page where focus stands. A press on the page
     or its margin (the middle button's too, which leaves the glide running: Astra, round 35), a sideways wheel, Shift,
     and Space on a button leave the browser's glide running, so the glide still lands under reduced motion (Sol and
     Astra, rounds 33 to 35). */
  let touchFrom: { x: number; y: number } | null = null;
  on(win, 'touchstart', (e) => {
    const at = (e as TouchEvent).touches?.[0];
    touchFrom = at ? { x: at.clientX, y: at.clientY } : null;
  }, { passive: true, capture: true });
  const takesOver = (e: Event): boolean => {
    // a wheel turned mostly up or down; one turned mostly sideways leaves the glide running (Sol, Contact's round 42: 250 px
    // sideways and 2 down counted as taking over)
    if (e.type === 'wheel') {
      const wheel = e as WheelEvent;
      return Math.abs(wheel.deltaY) > Math.abs(wheel.deltaX) && !wheel.ctrlKey;
    }
    // a finger counts once it has moved mostly up or down: a sideways swipe leaves the glide running (Astra, round 36)
    if (e.type === 'touchmove') {
      const at = (e as TouchEvent).touches?.[0];
      if (!at || !touchFrom) return false;
      const dy = Math.abs(at.clientY - touchFrom.y);
      return dy > 10 && dy > Math.abs(at.clientX - touchFrom.x);
    }
    if (e.type === 'pointerdown') {
      const press = e as PointerEvent;
      const root = doc.documentElement;
      return press.pointerType !== 'touch' && (press.clientX >= root.clientWidth || press.clientY >= root.clientHeight);
    }
    const key = (e as KeyboardEvent).key;
    if (!SCROLL_KEYS.includes(key)) return false;
    const at = e.target instanceof Element ? e.target : null;
    if (at?.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return false;
    return !((key === ' ' || key === 'Spacebar') && at?.closest('button, a[href], summary, [role="button"], [role="checkbox"], [role="radio"], [role="switch"], [role="tab"]'));
  };
  let gliding: ((behavior: ScrollBehavior) => void) | null = null;
  let glideFrom = 0;
  let glideTimer = 0;
  let glideStill = 0;
  const forget = () => {
    gliding = null;
    win.clearTimeout(glideTimer);
    win.clearTimeout(glideStill);
  };
  const glide = (go: (behavior: ScrollBehavior) => void) => {
    if (reduced()) return go('auto');
    go('smooth');
    gliding = go;
    glideFrom = win.performance.now();
    win.clearTimeout(glideTimer);
    glideTimer = win.setTimeout(forget, 3000);
    // a glide that never moves (already where it goes) is over too
    win.clearTimeout(glideStill);
    glideStill = win.setTimeout(forget, 300);
  };
  on(win, 'scroll', () => {
    if (!gliding) return;
    win.clearTimeout(glideStill);
    glideStill = win.setTimeout(forget, 200);
  }, { passive: true });
  // input made after the glide began; a wheel turned before it can be delivered after it, and is not counted. Taking
  // over stops the browser's own smooth scroll where it is, so the visitor's input moves the page from there (Astra and
  // Sol, Contact's round 42: Chromium and WebKit carried the page on to the row after a wheel turned up). Firefox takes
  // an instant scroll to where the page already is as nothing to do and lets its smooth scroll run on, adding the wheel
  // to where that was going (Astra, Contact's round 43): a pixel's move first stops it
  for (const type of ['wheel', 'touchmove', 'keydown', 'pointerdown'])
    on(win, type, (e) => {
      if (!gliding || e.timeStamp <= glideFrom || !takesOver(e)) return;
      const { scrollX: x, scrollY: y } = win;
      win.scrollTo({ left: x, top: y >= 1 ? y - 1 : y + 1, behavior: 'instant' });
      win.scrollTo({ left: x, top: y, behavior: 'instant' });
      forget();
    }, { passive: true, capture: true });
  // reduced motion switched on partway: every fold is done at once (ruling 171e)
  const calm = win.matchMedia?.(REDUCED);
  if (calm)
    on(calm, 'change', () => {
      if (!calm.matches) return;
      for (const item of items) {
        const panel = panelOf(item);
        for (const el of [panel?.firstElementChild, panel]) for (const a of (el && running.get(el)) ?? []) a.finish();
      }
      // the sheet's exit or spring-back ends where it was going, and its own ending runs (Astra, round 30: it kept
      // sliding)
      if (sheet) for (const a of [...(running.get(sheet) ?? [])]) a.finish();
      // a filter's fade stops and the list shows the choice now checked, with no fade in (Astra, round 30)
      settleFilter();
      // a scroll still gliding lands at once (Sol and Astra, round 31: the page went on scrolling)
      const land = gliding;
      forget();
      land?.('auto');
    });

  for (const item of items) {
    const panel = panelOf(item);
    item.toggleAttribute('data-open', itemIsOpen(item));
    if (!panel) continue;
    // find in page reached a closed panel: the browser shows it; the row follows
    on(panel, 'beforematch', () => {
      toggleOf(item)?.setAttribute('aria-expanded', 'true');
      item.setAttribute('data-open', '');
      setActive(item.id);
    });
  }

  // ---------- the index and the scroll spy ----------
  let active: string | null = null;
  let pinnedUntil = 0;
  let pinTimer = 0;
  const intersecting = new Set<Element>();
  const gaps = [...root.querySelectorAll<HTMLElement>('[data-rows-gap]')];
  /* The reading line is where an opened row lands: the page's scroll padding (the sticky header) plus the row's own
     scroll margin, read from the CSS, unless the root sets its own margin. It moves at the breakpoint, where the
     observer is built again. */
  /* A row that stays under the header (Collaboration's tabs from 1024 px, ruling 210): the root names its height in
     --rows-under-header, and the page's scroll padding takes it with the header's. */
  const underHeader = () => parseFloat(win.getComputedStyle?.(root).getPropertyValue('--rows-under-header') ?? '') || 0;
  const spyMarginNow = () => {
    if (root.dataset.rowsSpyMargin) return root.dataset.rowsSpyMargin;
    const pad = parseFloat(win.getComputedStyle?.(doc.documentElement).scrollPaddingTop ?? '') || 0;
    // under such a row the line is where a heading lands, 32 px under it: the section being read is the one there
    // (Sol and Astra, round 37: at the row's top edge, behind the header, the line read the section above)
    if (underHeader() > 0) return keepBand(Math.round(pad + 32));
    const margin = items[0] ? parseFloat(win.getComputedStyle?.(items[0]).scrollMarginTop ?? '') : NaN;
    const line = pad + margin;
    return Number.isFinite(line) && line > 0 ? keepBand(Math.round(line)) : keepBand(96);
  };
  /* The band the observer watches runs from the reading line to 70% up from the foot. On a short screen (a phone on
     its side, 390 px tall) the line and the 70% can meet and leave no band at all, so no row is ever seen crossing:
     the foot inset then stops a pixel under the line. */
  function keepBand(top: number): string {
    const height = win.innerHeight;
    if (!height || top + height * 0.7 < height - 1) return top === 96 ? DEFAULT_SPY_MARGIN : `-${top}px 0px -70% 0px`;
    return `-${top}px 0px -${Math.max(0, height - top - 1)}px 0px`;
  }
  let spyMargin = spyMarginNow();
  let readingLine = -parseFloat(spyMargin) || 0;

  function setActive(id: string | null) {
    if (id === active) return;
    active = id;
    for (const link of links) {
      if (idOf(link) === id) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    }
    placeRules();
    labelBar();
  }

  function placeRules() {
    for (const ix of indexes) {
      const rule = ix.querySelector<HTMLElement>('[data-rows-rule]');
      if (!rule) continue;
      const link = active ? links.find((l) => ix.contains(l) && idOf(l) === active) : undefined;
      const entry = link ? link.closest<HTMLElement>('[data-rows-entry]') ?? link : null;
      const frame = rule.offsetParent ?? ix;
      if (!entry || entry.hidden || !frame) {
        ix.removeAttribute('data-rows-has-active');
        continue;
      }
      const box = entry.getBoundingClientRect();
      rule.style.setProperty('--rows-rule-y', `${box.top - frame.getBoundingClientRect().top}px`);
      rule.style.setProperty('--rows-rule-h', String(box.height));
      if (!ix.hasAttribute('data-rows-has-active')) {
        void rule.offsetHeight; // the first rule appears in place; later ones slide
        ix.setAttribute('data-rows-has-active', '');
      }
    }
  }

  function spy() {
    if (win.performance.now() < pinnedUntil) return;
    // the observer counts a row whose bottom only touches the line as crossing it; the row under the line wins
    const crossing = items.filter((item) => intersecting.has(item) && !item.hidden);
    const reading = crossing.find((item) => item.getBoundingClientRect().bottom > readingLine + 1) ?? crossing[0];
    const shown = items.filter((item) => !item.hidden);
    const next = shown.findIndex((item) => item.getBoundingClientRect().top > readingLine);
    /* While the line crosses a part with no entry (Collaboration's "Working style", marked data-rows-gap), the row above
       it stays current, whichever way the reader came and after a reload there too (Astra and Fable, round 37), until
       the line reaches the next row: that row entering the band early does not take it (Astra, Sol and Fable, round
       38: Tools was marked with Working style's cards still at the line) */
    const gap = gaps.find((part) => {
      const box = part.getBoundingClientRect();
      return box.top <= readingLine && box.bottom > readingLine;
    });
    if (gap && next > 0) return setActive(shown[next - 1].id);
    if (reading) return setActive(reading.id);
    // between two rows, the row above the line stays current
    if (next > 0) return setActive(shown[next - 1].id);
    // above the list, the first entry shown is current
    const first = firstShown();
    if (first && first.getBoundingClientRect().top > readingLine) setActive(first.id);
  }

  function firstShown() {
    return items.find((item) => !item.hidden);
  }

  let observer: IntersectionObserver | undefined;
  function observeSpy() {
    if (typeof win.IntersectionObserver !== 'function') return;
    observer?.disconnect();
    intersecting.clear();
    observer = new win.IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) intersecting.add(e.target);
          else intersecting.delete(e.target);
        }
        spy();
      },
      { rootMargin: spyMargin },
    );
    for (const item of items) observer.observe(item);
    for (const gap of gaps) observer.observe(gap);
  }
  observeSpy();
  // the line moves at the breakpoint, and the band with the window's height
  const respy = () => {
    const next = spyMarginNow();
    if (next === spyMargin) return;
    spyMargin = next;
    readingLine = -parseFloat(spyMargin) || 0;
    observeSpy();
  };
  const desktop = win.matchMedia?.(DESKTOP);
  if (desktop) on(desktop, 'change', respy);
  on(win, 'resize', respy);
  on(win, 'scrollend', () => {
    pinnedUntil = 0;
    spy();
  });

  // ---------- the filter ----------
  const chosen = () => radios.find((r) => r.checked)?.value ?? 'all';
  let filter = chosen();
  const status = root.querySelector<HTMLElement>('[data-rows-status]');
  // the status line answers the visitor's choice only, so a page load announces nothing
  function announceFilter() {
    if (!status) return;
    const shown = items.filter((item) => !item.hidden).length;
    status.textContent = (status.dataset.rowsStatus ?? '').replace('{count}', String(shown)).replace('{total}', String(items.length));
  }

  const shows = (item: HTMLElement, value: string) => value === 'all' || (item.dataset.rowsTags ?? '').split(/\s+/).includes(value);

  function applyFilter(value: string) {
    filter = value;
    for (const item of items) item.hidden = !shows(item, value);
    for (const group of groups) group.hidden = !group.querySelector('[data-rows-item]:not([hidden])');
    for (const link of links) (link.closest<HTMLElement>('[data-rows-entry]') ?? link).hidden = byId.get(idOf(link))!.hidden;
    for (const ix of indexes) {
      for (const group of ix.querySelectorAll<HTMLElement>('[data-rows-index-group]')) {
        group.hidden = ![...group.querySelectorAll<HTMLElement>('a[href^="#"]')].some((a) => byId.has(idOf(a as HTMLAnchorElement)) && !byId.get(idOf(a as HTMLAnchorElement))!.hidden);
      }
    }
    // a filter that hides the row being read moves the index to the first row shown now (the filter notes: it "marks
    // the first visible role"), without waiting for the observer, which a page held still need not call again
    if (!active || byId.get(active)?.hidden) setActive(items.find((item) => !item.hidden)?.id ?? null);
    placeRules();
    labelBar();
  }

  function markChoice(value: string) {
    const index = radios.findIndex((r) => r.value === value);
    filterSet?.style.setProperty('--rows-choice', String(Math.max(0, index)));
  }

  /* A filter change waiting for its fade out to end: what the change still has to do (show the choice, say it, bring
     the list back on screen). */
  let filterPending: (() => void) | null = null;

  /** Ends a filter's fade at once (reduced motion switched on mid-fade). Inside the fade out the change is finished
   * now, the list landing where it was going (Astra, round 34: it was left 455 px above the screen); inside the fade in
   * the choice is already shown. */
  function settleFilter() {
    const finish = filterPending;
    filterPending = null;
    list?.getAnimations?.().forEach((a) => a.cancel());
    finish?.();
  }

  function setFilter(value: string) {
    // A fade still running from an earlier change would apply its own value when it ends and undo this one (a row
    // revealed under a filter that hid it would be hidden again); cancelling it drops that value, as a second change does.
    list.getAnimations?.().forEach((a) => a.cancel());
    filterPending = null;
    for (const r of radios) r.checked = r.value === value;
    markChoice(value);
    applyFilter(value);
  }

  if (filterSet) {
    markChoice(filter);
    if (filter !== 'all') applyFilter(filter);
    on(filterSet, 'change', () => {
      const value = chosen();
      markChoice(value);
      // a fade from an earlier choice ends here, whichever way this one goes: left running, its end would show its own
      // choice under this one (Astra, round 30: reduced motion switched on between two choices)
      list.getAnimations?.().forEach((a) => a.cancel());
      const swap = !reduced() && typeof list.animate === 'function';
      const after = () => {
        filterPending = null;
        applyFilter(chosen());
        announceFilter();
        const top = list.getBoundingClientRect().top;
        if (top < 0) {
          const to = win.scrollY + top - 24;
          glide((behavior) => win.scrollTo({ top: to, behavior }));
        }
        if (!reduced() && typeof list.animate === 'function') list.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: EASE_OUT });
      };
      if (!swap) return after();
      filterPending = after;
      list.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 100, easing: EASE_OUT, fill: 'forwards' }).finished.then(
        (a) => {
          if (filterPending !== after) return;
          after();
          a.cancel();
        },
        () => {},
      );
    });
  }

  // ---------- going to an item ----------
  function reveal(id: string, { focus = false, smooth = false, writeHash = false }: RevealOptions = {}) {
    const item = byId.get(id);
    if (!item) return;
    // the visitor's choice counts as well as what the list shows: during the filter's fade the list still shows the
    // last choice, and a row the new one hides would vanish as the fade ends
    if (item.hidden || !shows(item, chosen())) setFilter('all');
    setOpen(item, true, smooth, true);
    pinnedUntil = win.performance.now() + PIN_MS;
    // browsers without scrollend (Safari) look again once the pin has run out
    win.clearTimeout(pinTimer);
    pinTimer = win.setTimeout(spy, PIN_MS + 50);
    setActive(id);
    if (writeHash) win.history.replaceState(win.history.state, '', `#${id}`);
    // the rows the page passes on its way are skipped, not seen: Projects' row drawings leave them still
    item.dispatchEvent(new CustomEvent(JUMP_EVENT, { bubbles: true, detail: { ms: PIN_MS } }));
    if (smooth) glide((behavior) => item.scrollIntoView?.({ block: 'start', behavior }));
    else item.scrollIntoView?.({ block: 'start', behavior: 'auto' });
    if (focus) (toggleOf(item) ?? headingOf(item))?.focus({ preventScroll: true });
  }

  /** A row without a toggle (an Experience education entry, Projects' My System) takes focus on its heading, so the
   * next Tab goes on from the chosen row, not back to the first one after the index. tabindex -1 keeps the heading
   * out of the Tab order. */
  function headingOf(item: HTMLElement) {
    const heading = item.querySelector<HTMLElement>('h2, h3');
    if (heading && !heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
    return heading;
  }

  const hashId = () => {
    try {
      return decodeURIComponent(win.location.hash.slice(1));
    } catch {
      return '';
    }
  };

  const fontsReady: Promise<unknown> = doc.fonts?.ready ?? Promise.resolve();
  const landing = hashId();
  if (byId.has(landing)) {
    const item = byId.get(landing)!;
    if (item.hidden) setFilter('all');
    setOpen(item, true, false);
    setActive(landing);
    fontsReady.then(() => {
      if (hashId() === landing) reveal(landing);
    });
  }
  on(win, 'hashchange', () => {
    const id = hashId();
    if (byId.has(id)) reveal(id);
  });

  // ---------- clicks ----------
  on(root, 'click', (e) => {
    const target = e.target as Element;
    const toggle = target.closest<HTMLElement>('[data-rows-toggle]');
    if (toggle && root.contains(toggle)) {
      const item = toggle.closest<HTMLElement>('[data-rows-item]');
      if (item) setOpen(item, !itemIsOpen(item), true);
      return;
    }
    const link = target.closest<HTMLAnchorElement>('a[href^="#"]');
    if (link && links.includes(link)) {
      // a click with a modifier (a new tab, a new window) or another button is the browser's: the page stays as it is
      const m = e as MouseEvent;
      if (m.metaKey || m.ctrlKey || m.shiftKey || m.altKey || m.button !== 0) return;
      e.preventDefault();
      const fromSheet = !!sheet?.contains(link);
      if (fromSheet) closeSheet({ returnFocus: false, animate: false });
      reveal(idOf(link), { focus: true, smooth: true, writeHash: true });
      return;
    }
    if (sheet && target.closest('[data-rows-sheet-close]') && sheet.contains(target)) return closeSheet();
    if (sheetButton && target.closest('[data-rows-sheet-open]') === sheetButton) {
      return sheetIsOpen() ? closeSheet() : openSheet();
    }
    if (bar && sheetButton && bar.contains(target)) sheetButton.click();
  });

  on(doc, 'click', (e) => {
    const target = (e.target as Element).closest?.('[data-rows-target]');
    const id = target?.getAttribute('data-rows-target');
    if (!id || !byId.has(id)) return;
    e.preventDefault();
    reveal(id, { smooth: true, writeHash: true });
  });

  // ---------- the phone bar ----------
  function labelBar() {
    if (!barLabel) return;
    const id = active ?? firstShown()?.id;
    const link = links.find((l) => idOf(l) === id);
    if (!id || !link || barLabel.dataset.rowsFor === id) return;
    barLabel.dataset.rowsFor = id;
    barLabel.replaceChildren(...[...link.childNodes].map((n) => n.cloneNode(true)));
  }

  let barFrame = 0;
  // the bar sits under the sticky header; its place and height change only with the layout, so they are read on
  // resize, and each scrolled frame reads only the list's box
  let barTop = 0;
  let barHeight = 0;
  function measureBar() {
    if (!bar) return;
    barTop = parseFloat(win.getComputedStyle?.(bar).top ?? '') || 0;
    barHeight = bar.offsetHeight;
  }
  function placeBar() {
    barFrame = 0;
    if (!bar) return;
    // it shows while the list's top has passed the bar's place
    const box = list.getBoundingClientRect();
    bar.toggleAttribute('data-shown', box.top <= barTop && box.bottom > barTop + barHeight);
  }
  const queueBar = () => {
    if (!barFrame) barFrame = win.requestAnimationFrame?.(placeBar) ?? 0;
  };
  if (bar) {
    labelBar();
    measureBar();
    placeBar();
    on(win, 'scroll', queueBar, { passive: true });
    on(win, 'resize', () => {
      measureBar();
      queueBar();
    });
  }
  on(win, 'resize', () => fitSheet());
  // a burst of resize events places the rules once a frame
  let rulesFrame = 0;
  on(win, 'resize', () => {
    if (rulesFrame) return;
    if (!win.requestAnimationFrame) return placeRules();
    rulesFrame = win.requestAnimationFrame(() => {
      rulesFrame = 0;
      placeRules();
    });
  });
  fontsReady.then(() => placeRules());

  // ---------- the sheet ----------
  let focusBack = true;
  const sheetIsOpen = () => !!sheet?.hasAttribute('open');

  function openSheet() {
    if (!sheet || sheetIsOpen()) return;
    focusBack = true;
    sheet.removeAttribute('data-closing');
    sheet.style.transform = '';
    sheet.inert = false;
    if (typeof sheet.showModal === 'function') sheet.showModal();
    else sheet.setAttribute('open', '');
    sheetButton?.setAttribute('aria-expanded', 'true');
    fitSheet();
    placeRules();
  }

  /** A sheet whose content does not scroll can be swiped from anywhere on it; one that scrolls, by its grabber only.
   *  Checked on open and again whenever the screen changes size while it is open (a phone turned on its side). */
  function fitSheet() {
    if (!sheet || !sheetIsOpen()) return;
    sheet.toggleAttribute('data-rows-swipe-all', sheet.scrollHeight <= sheet.clientHeight);
  }

  function finishClose() {
    if (!sheet) return;
    stop(sheet);
    sheet.style.transform = '';
    sheet.style.transition = '';
    sheet.removeAttribute('data-closing');
    sheet.inert = false;
    if (typeof sheet.close === 'function') sheet.close();
    else if (sheet.hasAttribute('open')) {
      sheet.removeAttribute('open');
      sheet.dispatchEvent(new Event('close'));
    }
  }

  function closeSheet({ returnFocus = true, animate = true }: { returnFocus?: boolean; animate?: boolean } = {}) {
    if (!sheet || !sheetIsOpen() || sheet.hasAttribute('data-closing')) return;
    focusBack = returnFocus;
    if (!animate || reduced() || typeof sheet.animate !== 'function') return finishClose();
    sheet.setAttribute('data-closing', '');
    // from the start of the exit the sheet takes no key and no tap: Tab cannot reach a link sliding off the screen and
    // Enter cannot follow one; focus goes back to the chevron as the dialog closes
    sheet.inert = true;
    // from where the sheet is drawn now (a spring-back may be under way), and the exit alone finishes the close
    const computed = win.getComputedStyle(sheet).transform;
    const from = computed && computed !== 'none' ? computed : sheet.style.transform || 'translateY(0px)';
    stop(sheet);
    const out = play(sheet, [{ transform: from }, { transform: 'translateY(100%)' }], { duration: 200, easing: EASE_OUT, fill: 'forwards' });
    if (!out) return finishClose();
    out.finished.then(finishClose, () => {
      if (sheet.hasAttribute('data-closing')) finishClose();
    });
  }

  if (sheet) {
    on(sheet, 'close', () => {
      sheetButton?.setAttribute('aria-expanded', 'false');
      if (focusBack) {
        // the chevron, or where the reader is when the bar has gone (the page scrolled out of the list)
        const seen = !sheetButton || typeof sheetButton.checkVisibility !== 'function' || sheetButton.checkVisibility({ visibilityProperty: true });
        if (sheetButton && seen) {
          sheetButton.focus();
        } else {
          const item = active ? byId.get(active) : undefined;
          if (item) (toggleOf(item) ?? headingOf(item))?.focus({ preventScroll: true });
          else focusDesktop();
        }
      }
      focusBack = true;
    });
    on(sheet, 'cancel', (e) => {
      e.preventDefault();
      closeSheet();
    });

    /* From the breakpoint the stylesheet hides the sheet, but a modal dialog stays modal while hidden: the page
       behind would stay inert, out of reach of the pointer and of Tab, until Escape. So widening closes it at once
       (a closing slide still running included), through the same close as every other way out, and puts focus where
       the reader can see it: the open button is hidden on the desktop too. */
    if (desktop) on(desktop, 'change', () => {
      if (!desktop.matches || !sheetIsOpen()) return;
      const hadFocus = !doc.activeElement || doc.activeElement === doc.body || sheet.contains(doc.activeElement);
      focusBack = false;
      finishClose();
      if (hadFocus) focusDesktop();
    });

    // a swipe down closes it; a short or slow one springs back
    let startY = 0;
    let startT = 0;
    let dragY = 0;
    let pointer: number | null = null;
    let dragging = false;
    let swallowClick = false;
    on(sheet, 'pointerdown', (e) => {
      const p = e as PointerEvent;
      // a touch drag ends with no click to swallow, so a flag left from it would eat the next tap (the close cell's)
      swallowClick = false;
      if (p.button !== 0 || sheet.hasAttribute('data-closing')) return;
      if (!(grab?.contains(p.target as Node) || sheet.hasAttribute('data-rows-swipe-all'))) return;
      pointer = p.pointerId;
      startY = p.clientY;
      startT = p.timeStamp;
      dragY = 0;
      dragging = false;
    });
    on(sheet, 'pointermove', (e) => {
      const p = e as PointerEvent;
      if (p.pointerId !== pointer) return;
      const dy = p.clientY - startY;
      if (!dragging && Math.abs(dy) > 6) {
        dragging = true;
        stop(sheet);
        sheet.style.transition = 'none';
        sheet.setPointerCapture?.(p.pointerId);
      }
      if (!dragging) return;
      dragY = dy > 0 ? dy : 0;
      sheet.style.transform = `translateY(${dragY}px)`;
    });
    const release = (e: Event, cancelled: boolean) => {
      const p = e as PointerEvent;
      if (p.pointerId !== pointer) return;
      pointer = null;
      if (!dragging) return;
      dragging = false;
      // the click a mouse drag ends with comes before any timer; a touch drag sends none, and a flag left standing
      // would eat the next tap or key press (Fable, round 29: Enter on an entry after a swipe did nothing)
      swallowClick = true;
      win.setTimeout(() => (swallowClick = false), 0);
      const speed = dragY / Math.max(1, p.timeStamp - startT);
      if (!cancelled && (dragY > sheet.offsetHeight * 0.25 || speed > 0.5)) return closeSheet();
      // reduced motion: the sheet is simply back in place
      const back = reduced()
        ? null
        : play(sheet, [{ transform: `translateY(${dragY}px)` }, { transform: 'translateY(0px)' }], { duration: 200, easing: EASE_OUT });
      sheet.style.transform = '';
      // settles its own spring-back only: a close started meanwhile owns the sheet's animations
      const settled = () => {
        if (back) running.set(sheet, (running.get(sheet) ?? []).filter((a) => a !== back));
        if (!sheet.hasAttribute('data-closing')) sheet.style.transition = '';
      };
      if (back) back.finished.then(settled, () => {});
      else settled();
    };
    on(sheet, 'pointerup', (e) => release(e, false));
    on(sheet, 'pointercancel', (e) => release(e, true));
    // the click that ends a drag is not a tap
    on(
      sheet,
      'click',
      (e) => {
        if (swallowClick) {
          swallowClick = false;
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        // a tap on the dimmed page outside the sheet (its backdrop) closes it
        if (e.target !== sheet) return;
        const box = sheet.getBoundingClientRect();
        const { clientX: x, clientY: y } = e as MouseEvent;
        if (y < box.top || y > box.bottom || x < box.left || x > box.right) closeSheet();
      },
      true,
    );
  }

  /** Where focus goes when widening closes the sheet, always somewhere the reader can see: the current entry in an
   * index the desktop shows, when it is on screen; else the row being read, brought back under the header first when
   * the wider layout has moved it out of sight (the page's height changes at the breakpoint); else the page's h1 when
   * it is on screen; else nowhere. Focus that lands off screen would leave the next Tab to jump the page. */
  function focusDesktop() {
    const pad = parseFloat(win.getComputedStyle?.(doc.documentElement).scrollPaddingTop ?? '') || 0;
    // the padding takes a row that stays under the header: what lies under it is out of sight, but the row's own
    // entries are in it
    let header = pad;
    const onScreen = (el: Element) => {
      if (!el.getClientRects().length) return false;
      const box = el.getBoundingClientRect();
      return box.top >= header - 1 && box.bottom <= win.innerHeight + 1;
    };
    const entry = links.find((link) => idOf(link) === active && !sheet?.contains(link));
    header = pad - underHeader();
    if (entry && onScreen(entry)) return entry.focus({ preventScroll: true });
    header = pad;
    const item = active ? byId.get(active) : undefined;
    const target = item && !item.hidden ? (toggleOf(item) ?? headingOf(item)) : null;
    if (item && target && target.getClientRects().length) {
      if (!onScreen(target)) {
        // held where it is put while the scroll settles, as when a row is chosen
        pinnedUntil = win.performance.now() + PIN_MS;
        win.clearTimeout(pinTimer);
        pinTimer = win.setTimeout(spy, PIN_MS + 50);
        item.scrollIntoView?.({ block: 'start' });
      }
      return target.focus({ preventScroll: true });
    }
    const heading = doc.querySelector<HTMLElement>('main h1') ?? doc.querySelector<HTMLElement>('h1');
    if (heading && onScreen(heading)) {
      // a heading takes focus only with a tabindex; -1 keeps it out of the Tab order
      if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
      return heading.focus({ preventScroll: true });
    }
    (doc.activeElement as HTMLElement | null)?.blur?.();
  }

  root.setAttribute('data-rows-ready', '');

  return {
    get filter() {
      return filter;
    },
    get active() {
      return active;
    },
    isOpen: (id) => {
      const item = byId.get(id);
      return !!item && itemIsOpen(item);
    },
    open: (id) => byId.has(id) && setOpen(byId.get(id)!, true, true),
    close: (id) => byId.has(id) && setOpen(byId.get(id)!, false, true),
    toggle: (id) => byId.has(id) && setOpen(byId.get(id)!, !itemIsOpen(byId.get(id)!), true),
    reveal,
    setFilter,
    openSheet,
    closeSheet: () => closeSheet(),
    destroy() {
      observer?.disconnect();
      win.clearTimeout(pinTimer);
      if (barFrame) win.cancelAnimationFrame?.(barFrame);
      for (const off of cleanups.splice(0)) off();
      root.removeAttribute('data-rows-ready');
    },
  };
}

/** Starts every `[data-rows]` root in the document. */
export function initAllRows(doc: Document = document): Rows[] {
  return [...doc.querySelectorAll<HTMLElement>('[data-rows]')].map((root) => initRows(root));
}
