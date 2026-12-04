/**
 * The screen a visitor sees ends at the sticky header's bottom edge: the header is opaque, so a drawing under it is
 * not on screen (Sol, round 26: a row drawing played its first story under the header and was spent before anyone saw
 * it). An observer made here measures what is on screen below the header, and is made again when the header changes
 * height (the phone and desktop headers differ, and a visitor's text spacing can wrap the name onto two lines). On
 * the phone's row pages the index bar slides in under the header and covers what is under it too (Astra, round 26):
 * while it is shown, the screen begins at its bottom edge.
 *
 * Two more parts cover the page while they are open (Sol and Astra, round 27): the phone menu's panel hangs from the
 * header, so the screen begins at its bottom edge (its layout box, which its opening slide leaves aside); the index
 * sheet rises from the bottom, so the screen ends at its top edge. The sheet is read where it is drawn: a finger
 * holding it part way down shows what is above it, and its closing slide still covers what is under it until it has
 * gone (Astra and Sol, round 28). The menu's closing roll covers what is under it the same way (Astra and Neon, round
 * 29). Edges are read every frame only while the sheet or the menu moves; one at rest asks for no frame (Astra and
 * Neon, round 29: an open sheet asked for one every frame, under reduced motion too).
 *
 * From 1024 px Collaboration's tab row stays under the header (ruling 210); stuck there, it covers what is under it
 * like the phone's bar (Astra and Fable, round 37). `coveredEdges` reads the same parts at one moment, for a scene that
 * judges where its own moving part is.
 *
 * One tracker per page measures these edges and tells every observer made here when the screen changes.
 */
export const HEADER = '.site-header';
export const BAR = '[data-rows-bar]';
export const MENU = '[data-phone-menu-panel]';
export const SHEET = '[data-rows-sheet]';
/** A row that stays under the header while it is stuck there (Collaboration's tabs from 1024 px, ruling 210). */
export const STUCK = '[data-stuck-row]';

/** The sheet's edge moves every frame of a swipe; observers are made again only once it has moved this far. */
const STEP = 4;

const isOpen = (el: HTMLElement) => {
  try {
    return el.matches(':popover-open');
  } catch {
    // a browser without popovers shows the panel as an ordinary part of the page, which the header's rule covers
    return false;
  }
};

/**
 * Where a row stuck under the header ends, or 0 when it covers nothing. Pinned at its sticky place, its own bottom
 * edge (Sol, round 39: rounded up to 116 px, the 113 px edge hid 3 px of the system drawing and it waited past 15% on
 * screen); pushed up and away with its section, in steps, as the sheet's edge, so observers are not made again every
 * pixel.
 */
function stuckEdge(row: HTMLElement, win: Window & typeof globalThis, top: number): number {
  const style = win.getComputedStyle(row);
  if (style.position !== 'sticky') return 0;
  const box = row.getBoundingClientRect();
  if (box.top > top + 1 || box.bottom <= top) return 0;
  const place = parseFloat(style.top);
  return Number.isFinite(place) && Math.abs(box.top - place) < 0.5 ? Math.ceil(box.bottom) : Math.ceil(box.bottom / STEP) * STEP;
}

/**
 * What covers the screen now, read where each part is drawn: the top edge under the header, the phone's bar, the phone
 * menu (open, or rolling up) and a stuck row; the bottom edge over the index sheet. For a scene that judges a part of
 * itself on screen or not at a moment (the system drawing's job, Astra, round 39: it went on behind the open menu and
 * the sheet).
 */
export function coveredEdges(doc: Document, win: Window & typeof globalThis): { top: number; bottom: number } {
  let top = 0;
  for (const el of doc.querySelectorAll<HTMLElement>(`${HEADER}, ${BAR}[data-shown]`)) top = Math.max(top, el.getBoundingClientRect().bottom);
  const menu = doc.querySelector<HTMLElement>(MENU);
  if (menu && (isOpen(menu) || menu.getClientRects().length > 0)) {
    const roll = menu.querySelector<HTMLElement>('[data-phone-menu-frame]') ?? menu;
    top = Math.max(top, Math.min(roll.getBoundingClientRect().bottom, menu.getBoundingClientRect().bottom));
  }
  for (const row of doc.querySelectorAll<HTMLElement>(STUCK)) top = Math.max(top, stuckEdge(row, win, top));
  let bottom = win.innerHeight;
  const sheet = doc.querySelector<HTMLDialogElement>(SHEET);
  if (sheet?.open) bottom = Math.min(bottom, Math.max(0, sheet.getBoundingClientRect().top));
  return { top, bottom };
}

interface Screen {
  margin: string;
  listeners: Set<() => void>;
}
const screens = new WeakMap<Document, Screen>();

function screenOf(doc: Document, win: Window & typeof globalThis): Screen {
  const known = screens.get(doc);
  if (known) return known;
  const header = doc.querySelector<HTMLElement>(HEADER);
  const bar = doc.querySelector<HTMLElement>(BAR);
  const menu = doc.querySelector<HTMLElement>(MENU);
  const roll = menu?.querySelector<HTMLElement>('[data-phone-menu-frame]') ?? menu;
  const sheet = doc.querySelector<HTMLDialogElement>(SHEET);
  const stuck = [...doc.querySelectorAll<HTMLElement>(STUCK)];
  // a closed menu still drawn is rolling up (its display rides along with the roll)
  const rolling = () => !!menu && !isOpen(menu) && menu.getClientRects().length > 0;
  const screen: Screen = { margin: '', listeners: new Set() };
  const measure = () => {
    let top = header ? Math.max(0, Math.round(header.offsetHeight)) : 0;
    // the bar is fixed at the header's bottom edge; shown, its own bottom edge is where the screen begins
    if (bar?.hasAttribute('data-shown') && bar.offsetHeight > 0) top = Math.max(top, Math.round(bar.offsetTop + bar.offsetHeight));
    if (menu && isOpen(menu) && menu.offsetHeight > 0) top = Math.max(top, Math.round(menu.offsetTop + menu.offsetHeight));
    else if (roll && rolling()) {
      const edge = Math.min(roll.getBoundingClientRect().bottom, menu!.getBoundingClientRect().bottom);
      top = Math.max(top, Math.ceil(edge / STEP) * STEP);
    }
    /* a row stuck under the header covers what is under it down to its own bottom edge (Astra and Fable, round 37: the
       system drawing played with 11% of it showing below the row); in the flow, or scrolled away with its section,
       it covers nothing */
    for (const row of stuck) {
      const edge = stuckEdge(row, win, top);
      if (edge > top) top = edge;
    }
    const height = win.innerHeight;
    let bottom = 0;
    if (sheet?.open) {
      // where the sheet is drawn, its slide or a held swipe included
      const edge = sheet.getBoundingClientRect().top;
      if (edge < height) bottom = Math.ceil((height - Math.max(0, edge)) / STEP) * STEP;
    }
    // covered from both sides, nothing is on screen: a screen one pixel tall holds no drawing whole
    bottom = Math.max(0, Math.min(bottom, height - top - 1));
    const next = `${-top}px 0px ${-bottom}px 0px`;
    if (next === screen.margin) return;
    screen.margin = next;
    for (const listener of screen.listeners) listener();
  };
  // every frame while the sheet slides (its opening, a spring-back, its exit) or the menu rolls up; a finger's swipe
  // writes the sheet's transform, which the observer below hears
  const sliding = (el: Element | null | undefined) =>
    !!el && typeof el.getAnimations === 'function' && el.getAnimations().some((a) => a.playState === 'running');
  const moving = () => (!!sheet?.open && sliding(sheet)) || rolling();
  let frame = 0;
  const follow = () => {
    frame = 0;
    measure();
    if (moving()) frame = win.requestAnimationFrame(follow);
  };
  const changed = () => {
    measure();
    if (!frame && moving()) frame = win.requestAnimationFrame(follow);
  };
  measure();
  // the header's height, and the menu and sheet as they open (the menu's panel grows to its height as it opens)
  if (typeof win.ResizeObserver === 'function') {
    const sizes = new win.ResizeObserver(changed);
    for (const el of [header, menu, sheet]) if (el) sizes.observe(el);
  }
  if (typeof win.MutationObserver === 'function') {
    if (bar) new win.MutationObserver(changed).observe(bar, { attributes: true, attributeFilter: ['data-shown'] });
    if (sheet) new win.MutationObserver(changed).observe(sheet, { attributes: true, attributeFilter: ['open', 'data-closing', 'style'] });
  }
  menu?.addEventListener('toggle', changed);
  // the sheet's opening slide, and a spring-back a swipe hands to the browser
  sheet?.addEventListener('transitionrun', changed);
  sheet?.addEventListener('animationstart', changed);
  win.addEventListener('resize', changed);
  // a row sticks and comes loose as the page scrolls: measured once a frame while it does
  if (stuck.length) {
    let pending = 0;
    win.addEventListener(
      'scroll',
      () => {
        if (pending) return;
        pending = win.requestAnimationFrame(() => {
          pending = 0;
          measure();
        });
      },
      { passive: true },
    );
  }
  screens.set(doc, screen);
  return screen;
}

export function observeBelowHeader(
  doc: Document,
  win: Window & typeof globalThis,
  callback: IntersectionObserverCallback,
  options: { threshold: number | number[] },
): { observe(el: Element): void } {
  const screen = screenOf(doc, win);
  const targets: Element[] = [];
  let io: IntersectionObserver | null = null;
  let margin = '';
  const build = () => {
    if (screen.margin === margin) return;
    margin = screen.margin;
    io?.disconnect();
    io = new win.IntersectionObserver(callback, { ...options, rootMargin: margin });
    for (const t of targets) io.observe(t);
  };
  build();
  screen.listeners.add(build);
  return {
    observe(el) {
      targets.push(el);
      io!.observe(el);
    },
  };
}
