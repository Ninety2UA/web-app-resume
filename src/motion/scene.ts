/**
 * A motion scene on the shared clock. Each piece ported from the design files is a Scene: a frame function of its
 * own time (the design file's seek(t)), with what it measures and builds before its first frame, and a still. The
 * page's markup is the designed still frame; mountScene plays the scene over it:
 *
 * - Reduced motion: nothing is built, nothing is drawn and no animation frame is requested; the markup stays the still.
 *   A visitor who switches reduced motion on mid-play gets the still back (every style the scene wrote is undone).
 * - Otherwise, once the fonts are in and a frame has passed (so the page's largest text is already painted), the scene
 *   builds, measures, draws its first frame and plays: only while at least 15% of it is on screen and the tab is
 *   shown. Off screen or in a hidden tab its time stands still and it asks for no frames.
 * - A scene with an `end` plays once: it stops there and rests on that frame.
 *
 * A new scene is one file in src/motion/scenes/ that returns a Scene, mounted by its component's script with
 * mountScene. The helpers below are the pieces the design files share: their curves, the pointer's glide, the seeded
 * typing rhythm and style writes that happen only when a value changes.
 */
import { DESKTOP, REDUCED } from '../lib/media';
import { observeBelowHeader } from './below-header';
import { sharedClock, type Clock } from './clock';

export { DESKTOP, REDUCED };

/** Whether a page shows its computer as drawn for the desktop: on a desktop, and where the styles say so for a tablet
    (`--wide` on the part, set by a container query). */
export const drawnForDesktop = (win: Window, part: Element): boolean =>
  win.matchMedia(DESKTOP).matches || win.getComputedStyle(part).getPropertyValue('--wide').trim() === '1';

export interface Scene {
  /** Names the scene in the performance timeline ("motion:<name>" at its first played frame). */
  readonly name: string;
  /** Builds what the motion needs in the markup (typed characters, streamed words); once, before the first frame. */
  prepare?(): void;
  /** Measures targets in layout pixels; again when the page switches between its phone and desktop layouts. */
  measure?(): void;
  /** The scene time of its first frame, in seconds (0 when left out). */
  start?(): number;
  /** Draws the frame at scene time t, in seconds. */
  frame(t: number): void;
  /** Puts the markup back to its still. */
  still(): void;
  /** For a scene that plays once: the time it rests on. */
  readonly end?: number;
}

export interface MountOptions {
  win?: Window;
  clock?: Clock;
  /** The element whose share on screen starts and stops the scene (the root when left out). */
  observe?: Element;
  /** The share of it that must be on screen. */
  threshold?: number;
  /** The share that must be on screen once before the scene plays at all (the close); from
   * then on `threshold` keeps it playing. */
  armAt?: number;
  /** With `armAt`: the scene also plays once `threshold` of it or more has rested on screen for this long, in seconds,
   * so a visitor who stops short of `armAt` is not left with its first frame. */
  armAfter?: number;
}

export interface SceneHandle {
  /** Ends the scene where it is: no more frames, for the rest of the page view. */
  stop(): void;
  /** The scene's own time, in seconds. */
  readonly time: number;
  /** True once the scene has started and while it may still play (it is not stopped, and motion is allowed). */
  readonly live: boolean;
}

export function mountScene(root: Element, scene: Scene, options: MountOptions = {}): SceneHandle {
  const doc = root.ownerDocument;
  const win = (options.win ?? doc.defaultView) as Window & typeof globalThis;
  const clock = options.clock ?? sharedClock(win);
  const threshold = options.threshold ?? 0.15;
  const armAt = options.armAt ?? threshold;
  let armed = false;
  let resting: ReturnType<typeof setTimeout> | undefined;
  const reduce = win.matchMedia(REDUCED);
  let t = 0;
  let prepared = false;
  let waiting = false;
  let ready = false;
  let stopped = false;
  let done = false;
  let marked = false;
  let inView = typeof win.IntersectionObserver !== 'function';

  const tick = (dt: number) => {
    t += dt;
    const end = scene.end;
    if (end !== undefined && t >= end) {
      t = end;
      done = true;
    }
    scene.frame(t);
    if (!marked) {
      marked = true;
      try {
        win.performance.mark?.(`motion:${scene.name}`);
      } catch {
        // a timeline without marks changes nothing on the page
      }
    }
    if (done) update();
  };
  function update() {
    if (ready && inView && !doc.hidden && !reduce.matches && !stopped && !done) clock.add(tick);
    else clock.remove(tick);
  }
  const begin = () => {
    waiting = false;
    if (reduce.matches || stopped) return;
    if (!prepared) {
      prepared = true;
      scene.prepare?.();
      scene.measure?.();
      t = scene.start?.() ?? 0;
    } else scene.measure?.();
    scene.frame(t);
    ready = true;
    update();
  };
  /** Starts the scene after the fonts and one frame, so the first paint has already happened. */
  const arm = () => {
    if (waiting || ready || stopped) return;
    waiting = true;
    (doc.fonts?.ready ?? Promise.resolve()).then(() => win.requestAnimationFrame(begin));
  };
  const settle = () => {
    ready = false;
    update();
    if (prepared) scene.still();
  };

  if (!reduce.matches) arm();
  reduce.addEventListener?.('change', () => (reduce.matches ? settle() : arm()));
  const remeasure = () => {
    if (!ready || stopped) return;
    scene.measure?.();
    scene.frame(t);
  };
  win.matchMedia(DESKTOP).addEventListener?.('change', remeasure);
  // a width change inside one layout (a phone turned on its side, a window widened from 390 to 768) moves what the
  // scene measured too, so it measures again where it is in its time; the next frame, so a measure never runs inside
  // the observer's own delivery
  if (typeof win.ResizeObserver === 'function') {
    let width = -1;
    new win.ResizeObserver((entries) => {
      const now = Math.round(entries[entries.length - 1].contentRect.width);
      const was = width;
      width = now;
      if (was < 0 || now === was || now === 0) return;
      win.requestAnimationFrame(remeasure);
    }).observe(root);
  }
  if (!inView) {
    // what is on screen is measured below the sticky header, which covers the top of it (Sol, round 26)
    const observer = observeBelowHeader(
      doc,
      win,
      (entries: IntersectionObserverEntry[]) => {
        for (const entry of entries) {
          const screen = entry.rootBounds?.height ?? win.innerHeight;
          // a screen the menu or the sheet covers whole is no screen: nothing on it is seen, and nothing arms (Neon,
          // round 28: on a phone turned on its side the open menu left a screen 0 px tall, which armed every scene)
          const share = entry.isIntersecting && screen >= 1 ? entry.intersectionRatio : 0;
          // a part taller than the screen can show `armAt` of (on a short phone, or a phone turned on its side) arms at
          // 90% of the share the screen can show instead, so it still starts
          const tall = entry.boundingClientRect?.height ?? 0;
          const reach = tall > 0 ? Math.min(1, screen / tall) : 1;
          if (share > 0 && share >= Math.min(armAt, reach * 0.9) - 0.001) armed = true;
          inView = armed && share >= threshold - 0.001;
          // each hundredth the visitor scrolls is heard here, so the wait below only runs out while they rest
          clearTimeout(resting);
          if (!armed && options.armAfter !== undefined && share >= threshold - 0.001)
            resting = setTimeout(() => {
              armed = true;
              inView = true;
              update();
            }, options.armAfter * 1000);
        }
        update();
      },
      // with a separate arming share, every hundredth from the playing share up to it, so the lower arming share of a
      // tall part is heard as the visitor scrolls
      {
        threshold:
          armAt === threshold
            ? threshold
            : Array.from({ length: Math.round((armAt - threshold) * 100) + 1 }, (_, i) => Math.round((threshold + i / 100) * 100) / 100),
      },
    );
    observer.observe(options.observe ?? root);
  }
  doc.addEventListener('visibilitychange', update);

  return {
    stop() {
      stopped = true;
      update();
    },
    get time() {
      return t;
    },
    get live() {
      return ready && !stopped && !reduce.matches;
    },
  };
}

/* ---------- curves and timing ---------- */

/** cubic-bezier(x1, y1, x2, y2) as a function of progress 0 to 1, as the design files compute it. */
export function bezier(x1: number, y1: number, x2: number, y2: number): (x: number) => number {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const sx = (u: number) => ((ax * u + bx) * u + cx) * u;
  const sy = (u: number) => ((ay * u + by) * u + cy) * u;
  const dx = (u: number) => (3 * ax * u + 2 * bx) * u + cx;
  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let u = x;
    for (let i = 0; i < 8; i++) {
      const e = sx(u) - x;
      if (Math.abs(e) < 1e-6) return sy(u);
      const d = dx(u);
      if (Math.abs(d) < 1e-6) break;
      u -= e / d;
    }
    let lo = 0;
    let hi = 1;
    u = x;
    for (let i = 0; i < 40; i++) {
      const v = sx(u);
      if (Math.abs(v - x) < 1e-6) break;
      if (v < x) lo = u;
      else hi = u;
      u = (lo + hi) / 2;
    }
    return sy(u);
  };
}

/** The house curve: small fades, the mark's climb, the field's cells. */
export const EASE_HOUSE = bezier(0.25, 1, 0.5, 1);
/** orgo's buttons and selections, 75 ms. */
export const EASE_UI = bezier(0.2, 0, 0, 1);
/** orgo's OS demo: a window opens in 150 ms from scale 0.98. */
export const EASE_WINDOW = bezier(0.2, 0.7, 0.2, 1);
/** emil: a press, a colour change and a label's selection are `ease`. */
export const EASE_PRESS = bezier(0.25, 0.1, 0.25, 1);
/** stageshow: the heroes' pointer travel. */
export const EASE_TRAVEL = bezier(0.45, 0, 0.1, 1);
/** The close's and the Experience hero's pointer travel, softer at both ends. */
export const EASE_TRAVEL_SOFT = bezier(0.55, 0, 0.25, 1);
/** emil's entrance: the Experience hero's lines and the Contact hero's receipt. */
export const EASE_ENTER = bezier(0.23, 1, 0.32, 1);

export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
/** Progress of time t through the span that starts at `at` and lasts `span` seconds. */
export const prog = (t: number, at: number, span: number) => clamp01((t - at) / span);
/** A press at `at`: down in 60 ms and back in 120 (or as given), 0 at rest and 1 fully pressed. */
export const pressAt = (t: number, at: number, down = 0.06, up = 0.12) =>
  t < at ? 0 : t < at + down ? EASE_PRESS((t - at) / down) : 1 - EASE_PRESS(prog(t, at + down, up));

/** A number for a style value: three decimals at most, and 0 and 1 written plainly. */
export const fixed = (v: number, digits = 3) => String(Number(v.toFixed(digits)));

/** The design files' seeded random numbers (Park and Miller): the same on every run. */
export function seeded(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** When each character of `text` appears, typed between `from` and `to` on the design files' rhythm (seed 7, a space
 * taking one and a half times a letter). */
export function typingTimes(text: string, from: number, to: number): number[] {
  const rnd = seeded(7);
  const gaps = [...text].map((ch) => (ch === ' ' ? 1.5 : 1) * (0.7 + 0.6 * rnd()));
  const sum = gaps.reduce((a, b) => a + b, 0);
  let at = from;
  return gaps.map((g) => (at += (g / sum) * (to - from)));
}

/** The share of the way behind something that goes at one steady speed, with a soft start and stop of `ramp` seconds
 * each. The ramps' speed follows a half cosine, so neither of their ends is felt. */
export function steady(t: number, span: number, ramp: number): number {
  const speed = 1 / (span - ramp);
  const soft = (x: number) => speed * (x / 2 - (ramp / (2 * Math.PI)) * Math.sin((Math.PI * x) / ramp));
  if (t <= 0) return 0;
  if (t >= span) return 1;
  if (t < ramp) return soft(t);
  if (t > span - ramp) return 1 - soft(span - t);
  return soft(ramp) + speed * (t - ramp);
}

/** How many of the times have passed at t. */
export const countUpTo = (times: readonly number[], t: number) => {
  let n = 0;
  while (n < times.length && t >= times[n]) n++;
  return n;
};

/* ---------- the pointer ---------- */

/** One move of the pointer: from `from` to `to` seconds it travels to (x, y); a route adds two control points. */
export type Leg = readonly [from: number, to: number, x: number, y: number, ...route: number[]];

/** Where the pointer is at time t: at rest, then travelling each leg on a slight arc, as a wrist moves a mouse. The arc
 * bows up; a leg whose middle is above `bowDownAbove` (near the screen's top) bows down, never under the bar. */
export function glide(
  rest: readonly [number, number],
  legs: readonly Leg[],
  t: number,
  ease: (k: number) => number,
  arcMax: number,
  bowDownAbove = -Infinity,
): { x: number; y: number } {
  let x = rest[0];
  let y = rest[1];
  for (const [a, b, nx, ny, c1x, c1y, c2x, c2y] of legs) {
    if (t <= a) break;
    if (t >= b) {
      x = nx;
      y = ny;
      continue;
    }
    const k = ease((t - a) / (b - a));
    if (c1x !== undefined && c1y !== undefined && c2x !== undefined && c2y !== undefined) {
      const u = 1 - k;
      return {
        x: u * u * u * x + 3 * u * u * k * c1x + 3 * u * k * k * c2x + k * k * k * nx,
        y: u * u * u * y + 3 * u * u * k * c1y + 3 * u * k * k * c2y + k * k * k * ny,
      };
    }
    const dx = nx - x;
    const dy = ny - y;
    const len = Math.hypot(dx, dy) || 1;
    let px = -dy / len;
    let py = dx / len;
    if (py > 0) {
      px = -px;
      py = -py;
    }
    if ((y + ny) / 2 < bowDownAbove) {
      px = -px;
      py = -py;
    }
    const arc = Math.sin(Math.PI * k) * Math.min(arcMax, len * 0.07);
    return { x: x + dx * k + px * arc, y: y + dy * k + py * arc };
  }
  return { x, y };
}

/* ---------- layout ---------- */

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** An element's box in an ancestor's layout pixels, before any transform or scale (offsets ignore them). */
export function boxIn(el: Element, ancestor: Element): Box {
  const target = el as HTMLElement;
  let x = 0;
  let y = 0;
  let node: HTMLElement | null = target;
  while (node && node !== ancestor) {
    x += node.offsetLeft;
    y += node.offsetTop;
    node = node.offsetParent as HTMLElement | null;
  }
  return { x, y, w: target.offsetWidth, h: target.offsetHeight };
}

/* ---------- writes ---------- */

export interface Writer {
  /** Sets a style property (kebab-case), only when its value changes. */
  css(el: Element, property: string, value: string): void;
  /** Sets an attribute, or takes it away with null, only when it changes. */
  attr(el: Element, name: string, value: string | null): void;
  /** Sets a node's text, only when it changes. */
  text(node: Node, value: string): void;
  /** Puts back every style, attribute and text the writer changed: the markup's still. */
  restore(): void;
}

export function createWriter(): Writer {
  const current = new Map<Element, Map<string, string>>();
  const original = new Map<Element, Map<string, string>>();
  const attributes = new Map<Element, Map<string, { now: string | null; original: string | null }>>();
  const texts = new Map<Node, { now: string; original: string }>();
  const setAttribute = (el: Element, name: string, value: string | null) =>
    value === null ? el.removeAttribute(name) : el.setAttribute(name, value);
  return {
    css(el, property, value) {
      let now = current.get(el);
      if (!now) {
        now = new Map();
        current.set(el, now);
        original.set(el, new Map());
      }
      if (now.get(property) === value) return;
      const style = (el as HTMLElement).style;
      const first = original.get(el)!;
      if (!first.has(property)) first.set(property, style.getPropertyValue(property));
      now.set(property, value);
      style.setProperty(property, value);
    },
    attr(el, name, value) {
      let known = attributes.get(el);
      if (!known) attributes.set(el, (known = new Map()));
      let entry = known.get(name);
      if (!entry) {
        const was = el.getAttribute(name);
        known.set(name, (entry = { now: was, original: was }));
      }
      if (entry.now === value) return;
      entry.now = value;
      setAttribute(el, name, value);
    },
    text(node, value) {
      let entry = texts.get(node);
      if (!entry) {
        const was = node.textContent ?? '';
        entry = { now: was, original: was };
        texts.set(node, entry);
      }
      if (entry.now === value) return;
      entry.now = value;
      node.textContent = value;
    },
    restore() {
      for (const [el, props] of original) for (const [property, value] of props) (el as HTMLElement).style.setProperty(property, value);
      for (const [el, known] of attributes) for (const [name, entry] of known) setAttribute(el, name, entry.original);
      for (const [node, entry] of texts) node.textContent = entry.original;
      attributes.clear();
      current.clear();
      original.clear();
      texts.clear();
    },
  };
}
