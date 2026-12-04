/**
 * Home's small drawings in motion (ruling 194): the six cells of "What I do now" (home-now.ts) and the four group
 * heads of "Things I built" (home-work.ts), from the round 7 prototypes (panel-round7/home: engine.js).
 *
 * Each drawing plays a short story, 1.0 to 1.6 s, that starts and ends on the markup: its moving parts fade out
 * (PRE), then the story builds them back. A story plays on copies of the parts it moves; the originals are hidden
 * while it plays, and at its end the copies are taken away and the originals shown again, so the finished frame is
 * the markup itself. Every frame is a pure function of the section's time.
 *
 * - A section plays once, as one wave in reading order, when its drawings are whole on screen: on the desktop when
 *   the first and the last are (so all are); on the phone each drawing is its own unit, and those that come whole
 *   together share one wave. A unit taller than the screen starts once any of its drawings is whole.
 * - A mouse resting 200 ms on a cell replays its story, once per visit, never over a story that is playing. Only a
 *   mouse (pointerType mouse), where some pointer can hover finely, and not while <html> has data-touch.
 * - Reduced motion: nothing is built and nothing plays; switched on mid-story, every drawing goes to its still.
 * - The section's time runs only while some of it is on screen and the tab is shown, on the shared clock.
 *
 * scene.ts's mountScene plays one scene once over one observed element; a wave over several drawings and a replay
 * need a runner of their own, so it is here, on the same clock and the same curves.
 */
import { DESKTOP, REDUCED } from '../../lib/media';
import { observeBelowHeader } from '../below-header';
import { sharedClock, type Clock } from '../clock';
import { EASE_ENTER, bezier, clamp01, fixed } from '../scene';

/** Arrivals and the fade before a story: ease-out (0.23, 1, 0.32, 1). */
export const OUT = EASE_ENTER;
/** Travel between two stops and lines drawn: ease-in-out (0.77, 0, 0.175, 1). */
export const IO = bezier(0.77, 0, 0.175, 1);
/** The fade of a story's moving parts before it builds them back, in seconds. */
export const PRE = 0.24;
/** When each drawing of a wave starts after the fade: gaps of 80, 70, 60, 50 and 40 ms, closing as it goes. */
export const WAVE = [0, 0.08, 0.15, 0.21, 0.26, 0.3] as const;
/** How long the mouse rests on a cell before its story plays again, in seconds. */
export const REST = 0.2;
/** Some pointer can hover finely (ruling 170a). */
export const FINE = '(any-hover: hover) and (any-pointer: fine)';

const SVG = 'http://www.w3.org/2000/svg';
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

/* ---------- geometry ---------- */

type Pt = readonly [number, number];

/** A polyline as a function of the distance along it. */
export function route(points: readonly Pt[]) {
  const sums = [0];
  for (let i = 1; i < points.length; i++)
    sums.push(sums[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  const length = sums[sums.length - 1];
  const at = (d: number) => {
    const on = Math.max(0, Math.min(length, d));
    let i = 1;
    while (i < sums.length - 1 && sums[i] < on) i++;
    const seg = sums[i] - sums[i - 1] || 1;
    const k = (on - sums[i - 1]) / seg;
    return { x: lerp(points[i - 1][0], points[i][0], k), y: lerp(points[i - 1][1], points[i][1], k) };
  };
  return { length, at, sums };
}

/** The length of a path made of straight lines (M, L, H, V and Z, absolute), as getTotalLength gives it. Every path a
 * story measures is one, and this needs no layout. */
export function pathLength(d: string): number {
  const tokens = d.match(/[A-Za-z]|-?\d*\.?\d+/g) ?? [];
  let [x, y, sx, sy, total] = [0, 0, 0, 0, 0];
  let cmd = '';
  for (let i = 0; i < tokens.length; ) {
    if (/^[A-Za-z]$/.test(tokens[i])) cmd = tokens[i++];
    if (cmd !== cmd.toUpperCase()) throw new Error(`pathLength: relative commands are not read (${d})`);
    const n = () => Number(tokens[i++]);
    if (cmd === 'M') {
      [x, y] = [n(), n()];
      [sx, sy] = [x, y];
      cmd = 'L';
    } else if (cmd === 'L') {
      const [nx, ny] = [n(), n()];
      total += Math.hypot(nx - x, ny - y);
      [x, y] = [nx, ny];
    } else if (cmd === 'H') {
      const nx = n();
      total += Math.abs(nx - x);
      x = nx;
    } else if (cmd === 'V') {
      const ny = n();
      total += Math.abs(ny - y);
      y = ny;
    } else if (cmd === 'Z') {
      total += Math.hypot(sx - x, sy - y);
      [x, y] = [sx, sy];
    } else throw new Error(`pathLength: ${cmd} is not a straight line (${d})`);
  }
  return total;
}

/* ---------- one drawing's tools ---------- */

let uid = 0;

/** What a story builds its frames with, on one drawing. Writes happen only when a value changes. */
export function kit(svg: SVGSVGElement) {
  const doc = svg.ownerDocument;
  const memo = new WeakMap<Element, Map<string, string | null>>();
  const split = new WeakMap<Element, number>();
  const extras: Element[] = [];
  let defs: Element | null = null;
  const changed = (el: Element, key: string, v: string | null) => {
    let m = memo.get(el);
    if (!m) memo.set(el, (m = new Map()));
    if (m.get(key) === v) return false;
    m.set(key, v);
    return true;
  };
  const css = (el: Element, name: string, v: string) => {
    if (changed(el, `c${name}`, v)) (el as SVGElement).style.setProperty(name, v);
  };
  const attr = (el: Element, name: string, v: string | null) => {
    if (!changed(el, `a${name}`, v)) return;
    if (v === null) el.removeAttribute(name);
    else el.setAttribute(name, v);
  };
  const ensureDefs = () => (defs ??= svg.insertBefore(doc.createElementNS(SVG, 'defs'), svg.firstChild));
  const h = {
    part: (name: string) => svg.querySelector<SVGElement>(`[data-part="${name}"]`)!,
    css,
    attr,
    op: (el: Element, v: number) => css(el, 'opacity', fixed(clamp01(v))),
    length: pathLength,
    /** A copy of an original (with another path when given), drawn just after it, there only while the story plays. */
    copy(el: Element, d?: string | null, after: Element = el) {
      const c = el.cloneNode(false) as SVGElement;
      c.removeAttribute('data-part');
      if (d) c.setAttribute('d', d);
      // a solid subpath taken out of a path of several: Chrome paints a lone straight line by a faster route than the
      // same line inside a longer path, a few levels apart at its edges. A dash as long as the line sends it the same
      // route as the original, so at rest the copy is the original pixel for pixel
      if (d && d !== el.getAttribute('d') && !el.hasAttribute('stroke-dasharray')) h.solid(c, pathLength(d));
      after.after(c);
      extras.push(c);
      return c;
    },
    /** Marks a lone solid line of length L as h.copy does. */
    solid(c: Element, L: number) {
      split.set(c, L);
      css(c, 'stroke-dasharray', `${fixed(L)} ${fixed(L + 2)}`);
    },
    /** A copy of an element that stays out of the drawing's flow (inside a group the story moves). */
    own(el: Element, d?: string) {
      const c = el.cloneNode(false) as SVGElement;
      c.removeAttribute('data-part');
      if (d) c.setAttribute('d', d);
      return c;
    },
    add(tag: string, attrs: Record<string, string | number>, after?: Element) {
      const c = doc.createElementNS(SVG, tag);
      for (const [a, v] of Object.entries(attrs)) c.setAttribute(a, String(v));
      if (after) after.after(c);
      else svg.append(c);
      extras.push(c);
      return c;
    },
    /** A filled square of side s around (0, 0), as the drawings' filled cells are drawn. */
    square(s: number, fill: string, stroke: string, after?: Element) {
      return h.add('rect', { x: -s / 2, y: -s / 2, width: s, height: s, fill, stroke, 'stroke-width': '1.2' }, after);
    },
    place(el: Element, x: number, y: number) {
      attr(el, 'transform', `translate(${fixed(x)} ${fixed(y)})`);
    },
    /** A transform about the point (cx, cy); none at all at rest, so a part at rest is its original. */
    around(el: Element, cx: number, cy: number, kx: number, ky = kx, tx = 0, ty = 0) {
      const rest = Math.abs(kx - 1) < 1e-4 && Math.abs(ky - 1) < 1e-4 && Math.abs(tx) < 1e-4 && Math.abs(ty) < 1e-4;
      attr(
        el,
        'transform',
        rest ? null : `translate(${fixed(cx + tx)} ${fixed(cy + ty)}) scale(${fixed(kx, 4)} ${fixed(ky, 4)}) translate(${fixed(-cx)} ${fixed(-cy)})`,
      );
    },
    /** A solid line drawn from its start, p of its length. Whole, it has no dash at all, so it is its original. */
    draw(el: Element, L: number, p: number) {
      const whole = p >= 1;
      const lone = split.get(el);
      const len = lone ?? L;
      css(el, 'stroke-dasharray', whole && lone === undefined ? '' : `${fixed(len)} ${fixed(len + 2)}`);
      css(el, 'stroke-dashoffset', whole ? '' : fixed(len * (1 - clamp01(p))));
    },
    /** A clip of n rectangles (user space) for el; returns the rectangles. */
    clip(el: Element, n: number) {
      const id = `home-clip-${++uid}`;
      const cp = doc.createElementNS(SVG, 'clipPath');
      cp.setAttribute('id', id);
      const rects = Array.from({ length: n }, () => {
        const r = doc.createElementNS(SVG, 'rect');
        r.setAttribute('width', '0');
        r.setAttribute('height', '0');
        cp.append(r);
        return r;
      });
      ensureDefs().append(cp);
      return Object.assign(rects, { url: `url(#${id})`, el });
    },
    /** The clip on while a reveal runs, off once it is whole. */
    clipped(rects: Clip, on: boolean) {
      attr(rects.el, 'clip-path', on ? rects.url : null);
    },
    box(r: Element, x: number, y: number, w: number, hh: number) {
      attr(r, 'x', fixed(x));
      attr(r, 'y', fixed(y));
      attr(r, 'width', fixed(Math.max(0, w)));
      attr(r, 'height', fixed(Math.max(0, hh)));
    },
    /** A dashed line revealed by a pen along its straight legs, d units of the way, one clip rectangle a leg; so the
     * dashes stand still as it is drawn. */
    pen(rects: readonly Element[], pts: readonly Pt[], d: number, pad = 2) {
      let cum = 0;
      for (let i = 0; i < pts.length - 1; i++) {
        const [ax, ay] = pts[i];
        const [bx, by] = pts[i + 1];
        const leg = Math.hypot(bx - ax, by - ay);
        const got = Math.min(leg, d - cum);
        const r = rects[i];
        if (got <= 0) h.box(r, 0, 0, 0, 0);
        else {
          const ux = (bx - ax) / leg;
          const uy = (by - ay) / leg;
          const back = i === 0 ? 0 : pad;
          const on = got >= leg - 1e-6 ? pad : 0;
          const [x1, y1, x2, y2] = [ax - ux * back, ay - uy * back, ax + ux * (got + on), ay + uy * (got + on)];
          const px = Math.abs(uy) * pad;
          const py = Math.abs(ux) * pad;
          h.box(r, Math.min(x1, x2) - px, Math.min(y1, y2) - py, Math.abs(x2 - x1) + 2 * px, Math.abs(y2 - y1) + 2 * py);
        }
        cum += leg;
      }
    },
    /** Takes away everything the story added. */
    clear() {
      for (const el of extras) el.remove();
      defs?.remove();
    },
  };
  return h;
}

export type Kit = ReturnType<typeof kit>;
export type Clip = Element[] & { url: string; el: Element };

/** What a story builds on its drawing. */
export interface Built {
  /** The originals the story plays in place of; hidden while it plays. */
  hide: Element[];
  /** The copies that fade out before the story (PRE) and are whole while it plays. */
  pre: Element[];
  /** What the story's first frame shows under a part that fades: it comes in as that part goes. */
  under?: Element[];
  /** The frame at story time t (from 0). */
  frame(t: number): void;
}

/** A story: how long it is, and what it builds on its drawing's markup. */
export interface Story {
  readonly name: string;
  readonly end: number;
  build(h: Kit): Built;
}

/* ---------- a drawing: its story over its markup ---------- */

function drawing(svg: SVGSVGElement, story: Story) {
  let on: { h: Kit; b: Built } | null = null;
  const start = () => {
    if (on) return on;
    const h = kit(svg);
    const b = story.build(h);
    for (const el of b.hide) (el as SVGElement).style.visibility = 'hidden';
    return (on = { h, b });
  };
  return {
    story,
    /** The story at time t; from its end on, the markup itself. */
    at(t: number) {
      if (t >= story.end) return this.still();
      const { h, b } = start();
      for (const c of b.pre) h.op(c, 1);
      b.frame(Math.max(0, t));
    },
    /** The fade before a story: the finished drawing on its copies, its moving parts fading out (k from 0 to 1). */
    pre(k: number) {
      const { h, b } = start();
      b.frame(1e6);
      const e = OUT(clamp01(k));
      for (const c of b.pre) h.op(c, 1 - e);
      for (const u of b.under ?? []) h.op(u, e);
    },
    /** The markup, exactly: the copies taken away, the originals shown. */
    still() {
      if (!on) return;
      on.h.clear();
      for (const el of on.b.hide) {
        (el as SVGElement).style.removeProperty('visibility');
        if (el.getAttribute('style') === '') el.removeAttribute('style');
      }
      on = null;
    },
    get playing() {
      return on !== null;
    },
  };
}

/* ---------- a section: its drawings on one clock ---------- */

export interface DrawingsOptions {
  win?: Window;
  clock?: Clock;
}

export interface DrawingsHandle {
  /** The section's own time, in seconds. */
  readonly time: number;
  /** Which drawings are playing now. */
  playing(): boolean[];
  /** When each drawing's story starts (after its fade), in the section's time, or null for one at rest. */
  starts(): (number | null)[];
}

interface Slot {
  run: boolean;
  played: boolean;
  /** When the fade before the story starts, or null for none. */
  preStart: number | null;
  playStart: number;
  /** It started with its whole drawing on screen, so it stops once the screen's edge cuts it. */
  whole: boolean;
}

/**
 * Plays a section's drawings: `root` holds them (`drawingSelector`) and their cells (`cellSelector`, in the same
 * order), and `stories` gives each drawing's story in reading order.
 */
export function mountDrawings(
  root: HTMLElement,
  drawingSelector: string,
  cellSelector: string,
  stories: readonly Story[],
  options: DrawingsOptions = {},
): DrawingsHandle | undefined {
  const doc = root.ownerDocument;
  const win = (options.win ?? doc.defaultView) as Window & typeof globalThis;
  const svgs = [...root.querySelectorAll<SVGSVGElement>(drawingSelector)];
  const cells = [...root.querySelectorAll<HTMLElement>(cellSelector)];
  if (!svgs.length || svgs.length !== stories.length) return;
  const clock = options.clock ?? sharedClock(win);
  const reduce = win.matchMedia(REDUCED);
  const desktop = win.matchMedia(DESKTOP);
  const fine = win.matchMedia(FINE);
  const ds = svgs.map((svg, i) => drawing(svg, stories[i]));
  const slots: Slot[] = ds.map(() => ({ run: false, played: false, preStart: null, playStart: 0, whole: false }));
  let vt = 0;
  let visible = typeof win.IntersectionObserver !== 'function';

  const render = (i: number) => {
    const d = ds[i];
    const s = slots[i];
    if (!s.run) return d.still();
    if (s.preStart !== null && vt < s.preStart + PRE) return d.pre((vt - s.preStart) / PRE);
    const t = vt - s.playStart;
    if (t >= d.story.end) {
      s.run = false;
      return d.still();
    }
    d.at(t);
  };
  const renderAll = () => ds.forEach((_, i) => render(i));
  const busy = () => slots.some((s) => s.run);

  const tick = (dt: number) => {
    vt += dt;
    renderAll();
    if (!busy()) update();
  };
  function update() {
    if (busy() && visible && !doc.hidden && !reduce.matches) clock.add(tick);
    else clock.remove(tick);
  }
  /** Every drawing back to its still, at once. */
  const settle = () => {
    for (const s of slots) s.run = false;
    renderAll();
    update();
  };

  /** A wave over the drawings given, in reading order, each fading its moving parts first. */
  const wave = (list: number[]) => {
    list.sort((a, b) => a - b).forEach((i, q) => {
      Object.assign(slots[i], {
        run: true,
        played: true,
        preStart: vt,
        playStart: vt + PRE + WAVE[Math.min(q, WAVE.length - 1)],
        whole: (share.get(svgs[i]) ?? 1) >= 0.999,
      });
    });
    renderAll();
    update();
  };

  const observed = typeof win.IntersectionObserver === 'function';
  const share = new Map<Element, number>();
  let screen: number | undefined;
  if (observed) {
    const whole = (el: Element) => (share.get(el) ?? 0) >= 0.999;
    // what is on screen is measured below the sticky header, which covers the top of it (Sol, round 26)
    const io = observeBelowHeader(
      doc,
      win,
      (entries: IntersectionObserverEntry[]) => {
        for (const e of entries) share.set(e.target, e.isIntersecting ? e.intersectionRatio : 0);
        // the screen's height below the header: what a unit must fit in to be seen whole (Astra, round 27)
        const bounds = entries[entries.length - 1].rootBounds;
        if (bounds) screen = bounds.height;
        // a story stops off screen: a drawing that leaves the screen mid-story goes back to its still, even while the
        // rest of its section is still seen
        let left = false;
        svgs.forEach((el, i) => {
          // gone, or cut by the screen's edge when it began whole (one of a tall grid may begin partly seen)
          const seen = share.get(el) ?? 0;
          if (slots[i].run && (seen === 0 || (slots[i].whole && seen < 0.999))) {
            // cut before its middle, it was not seen: it plays again when it comes back (Fable, round 24)
            if (vt - slots[i].playStart < ds[i].story.end / 2) slots[i].played = false;
            slots[i].run = false;
            render(i);
            left = true;
          }
        });
        if (left) update();
        begin();
      },
      // 0.999 as well as 1: the line a story stops at has to be one the observer reports crossing (Fable and Astra,
      // round 32: a first report of 0.9997 and nothing more as the header covered most of the drawing)
      { threshold: [0, 0.999, 1] },
    );
    for (const svg of svgs) io.observe(svg);
    /** Starts the wave over what is seen whole and has not played. A hidden tab starts nothing: its drawings wait for
     * it to be shown (Neon, round 26), as the Projects rows do. */
    function begin() {
      if (reduce.matches || doc.hidden) return;
      // the desktop's grid is one unit, seen whole once its first and last drawings are; on the phone each drawing is
      const units = desktop.matches
        ? [{ els: [svgs[0], svgs[svgs.length - 1]], drawings: svgs.map((_, i) => i) }]
        : svgs.map((el, i) => ({ els: [el], drawings: [i] }));
      const start: number[] = [];
      for (const u of units) {
        if (u.drawings.every((i) => slots[i].played)) continue;
        const boxes = u.els.map((el) => el.getBoundingClientRect());
        const tall = Math.max(...boxes.map((b) => b.bottom)) - Math.min(...boxes.map((b) => b.top)) > (screen ?? win.innerHeight) * 0.95;
        if (tall ? u.els.some(whole) : u.els.every(whole))
          // a unit taller than the screen starts only the drawings whole on it: no story runs cut by its edge
          for (const i of u.drawings)
            if (!slots[i].played && !slots[i].run && (tall ? whole(svgs[i]) : (share.get(svgs[i]) ?? 0) > 0)) start.push(i);
      }
      if (start.length) wave(start);
    }
    // shown again, what waited plays (a story under way when the tab was hidden only paused: update() below)
    doc.addEventListener('visibilitychange', () => doc.hidden || begin());
    // reduced motion switched off: what is whole on screen and has not played plays now (Neon, Sol, Astra, round 27)
    reduce.addEventListener?.('change', () => reduce.matches || begin());
    // the section's time runs only while some of it is on screen
    observeBelowHeader(
      doc,
      win,
      (entries: IntersectionObserverEntry[]) => {
        visible = entries[entries.length - 1].isIntersecting;
        update();
      },
      { threshold: 0 },
    ).observe(root);
  }

  // a mouse resting on a cell plays its story again, once per visit, never over a story that is playing
  const mouse = (e: PointerEvent) =>
    e.pointerType === 'mouse' && fine.matches && !reduce.matches && !doc.documentElement.hasAttribute('data-touch');
  cells.forEach((cell, i) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    cell.addEventListener('pointerenter', (e) => {
      clearTimeout(timer);
      if (!mouse(e)) return;
      timer = setTimeout(() => {
        const s = slots[i];
        if (s.run || reduce.matches || doc.documentElement.hasAttribute('data-touch')) return;
        // never unseen: not in a hidden tab, not for a drawing off the screen (the cell can reach past it)
        // nor cut by the screen's edge: the whole drawing on screen, as a story plays on scroll-in (Astra, round 25)
        if (doc.hidden || (observed && (share.get(svgs[i]) ?? 0) < 0.999)) return;
        Object.assign(s, { run: true, played: true, preStart: vt, playStart: vt + PRE, whole: true });
        render(i);
        update();
      }, REST * 1000);
    });
    cell.addEventListener('pointerleave', () => clearTimeout(timer));
  });

  reduce.addEventListener?.('change', () => reduce.matches && settle());
  doc.addEventListener('visibilitychange', update);
  // paper gets the stills
  win.addEventListener('beforeprint', settle);

  return {
    get time() {
      return vt;
    },
    playing: () => ds.map((d) => d.playing),
    starts: () => slots.map((s) => (s.run ? s.playStart : null)),
  };
}
