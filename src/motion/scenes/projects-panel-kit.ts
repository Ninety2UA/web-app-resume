/**
 * What the Projects panel loops draw with (round 6, rulings 190a and 201): the curves the approved loops use and the
 * small tools they share, each writing through the scene writer, so a value reaches the page only when it changes.
 *
 * The full drawings keep 1 px lines at any width (`vector-effect: non-scaling-stroke` in projects.css). A browser then
 * measures a line's dashes on the screen, not in the drawing, so every dash a loop traces is scaled by `dash`, the
 * drawing's own scale (its width over 292), measured before the first frame and again when the width changes.
 */
import { bezier, clamp01, EASE_ENTER, EASE_TRAVEL, fixed, type Writer } from '../scene';

/** Arrivals: the strong ease-out. */
export const OUT = EASE_ENTER;
/** Travel between two stops, and lines drawn or cleared: the strong ease-in-out. */
export const IO = bezier(0.77, 0, 0.175, 1);
/** Home's Method scene's soft in-out, for a sweep (Agent Triforge's trail). */
export const MOVE = bezier(0.37, 0, 0.63, 1);
/** The heroes' pointer travel, for flights out of one point (Creative Health's creatives). */
export const TRAVEL = EASE_TRAVEL;

export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

export interface Kit {
  readonly w: Writer;
  /** Screen pixels per drawing unit, for dash lengths. */
  dash(): number;
}

/** A loop on one full drawing: `frame(t)` draws loop time t, and t = 0 and t = `length` both draw the still. */
export interface PanelLoop {
  readonly length: number;
  frame(t: number): void;
}

export type LoopMaker = (svg: SVGSVGElement, kit: Kit) => PanelLoop;

export const opacity = (w: Writer, el: Element, v: number) => w.css(el, 'opacity', fixed(clamp01(v)));

/** A body drawn as a square round (0, 0): where it stands and how big it is, as one transform. */
export const place = (w: Writer, el: Element, x: number, y: number, k = 1) =>
  w.attr(el, 'transform', `translate(${fixed(x, 2)} ${fixed(y, 2)})` + (Math.abs(k - 1) < 0.0005 ? '' : ` scale(${fixed(k, 4)})`));

/** A transform that scales about (x, y) and then moves by (dx, dy), or none when it changes nothing. */
export function about(dx: number, dy: number, s = 1, x = 0, y = 0, sy = s): string | null {
  const parts: string[] = [];
  if (Math.abs(dx) > 0.004 || Math.abs(dy) > 0.004) parts.push(`translate(${fixed(dx)} ${fixed(dy)})`);
  if (Math.abs(s - 1) > 0.0004 || Math.abs(sy - 1) > 0.0004)
    parts.push(`translate(${fixed(x)} ${fixed(y)}) scale(${fixed(s)} ${fixed(sy)}) translate(${fixed(-x)} ${fixed(-y)})`);
  return parts.length ? parts.join(' ') : null;
}

/** A polyline as a function of the distance along it. */
export function route(points: readonly (readonly [number, number])[]) {
  const sums = [0];
  for (let i = 1; i < points.length; i++)
    sums.push(sums[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  const length = sums[sums.length - 1];
  const at = (d: number): [number, number] => {
    const on = Math.max(0, Math.min(length, d));
    let i = 1;
    while (i < sums.length - 1 && sums[i] < on) i++;
    const k = (on - sums[i - 1]) / (sums[i] - sums[i - 1] || 1);
    return [lerp(points[i - 1][0], points[i][0], k), lerp(points[i - 1][1], points[i][1], k)];
  };
  return { at, length };
}

const plain = (w: Writer, el: Element) => {
  w.css(el, 'stroke-dasharray', 'none');
  w.css(el, 'stroke-dashoffset', '0');
};
const none = (w: Writer, el: Element, len: number) => {
  w.css(el, 'stroke-dasharray', `0 ${fixed(len + 2, 2)}`);
  w.css(el, 'stroke-dashoffset', '0');
};

/** Shows the part of a path from `a` to `b` along it, `len` long (lengths in drawing units). */
export function trace(kit: Kit, el: Element, len: number, a: number, b: number) {
  const from = Math.max(0, a);
  const to = Math.min(len, b);
  const k = kit.dash();
  if (to - from < 0.05) return none(kit.w, el, len * k);
  if (from <= 0 && to >= len) return plain(kit.w, el);
  kit.w.css(el, 'stroke-dasharray', `${fixed((to - from) * k, 2)} ${fixed((len + 2) * k, 2)}`);
  kit.w.css(el, 'stroke-dashoffset', fixed(-from * k, 2));
}

/** A short mark drawn on from its start: 0 none, 1 all; -1 to 0 erases it from its start. */
export function ink(kit: Kit, el: Element, len: number, v: number) {
  const k = kit.dash();
  if (v >= 1) return plain(kit.w, el);
  if (v <= -1) return none(kit.w, el, len * k);
  kit.w.css(el, 'stroke-dasharray', `${fixed(len * k, 2)} ${fixed((len + 2) * k, 2)}`);
  kit.w.css(el, 'stroke-dashoffset', fixed((v >= 0 ? len * (1 - v) : len * v) * k, 2));
}

/** The length of a path drawn with M, L, H, V and Z only (every line these loops trace), in drawing units. */
export function pathLength(d: string): number {
  const tokens = d.match(/[MLHVZ]|-?\d*\.?\d+/gi) ?? [];
  let x = 0;
  let y = 0;
  let sx = 0;
  let sy = 0;
  let len = 0;
  let cmd = 'M';
  for (let i = 0; i < tokens.length; ) {
    if (/[MLHVZ]/i.test(tokens[i])) cmd = tokens[i++].toUpperCase();
    if (cmd === 'Z') {
      len += Math.hypot(sx - x, sy - y);
      [x, y] = [sx, sy];
      continue;
    }
    const n = (k: number) => Number(tokens[i + k]);
    if (cmd === 'H') [len, x, i] = [len + Math.abs(n(0) - x), n(0), i + 1];
    else if (cmd === 'V') [len, y, i] = [len + Math.abs(n(0) - y), n(0), i + 1];
    else {
      if (cmd === 'L') len += Math.hypot(n(0) - x, n(1) - y);
      [x, y, i] = [n(0), n(1), i + 2];
      if (cmd === 'M') {
        [sx, sy] = [x, y];
        cmd = 'L';
      }
    }
  }
  return len;
}

/** A path that draws on and clears by its dash offset alone (a pen, then a tail following it). */
export function tracer(kit: Kit, el: Element) {
  const L = pathLength(el.getAttribute('d') ?? '') + 0.5;
  const dash = () => {
    const k = kit.dash();
    kit.w.css(el, 'stroke-dasharray', `${fixed(L * k, 2)} ${fixed(L * k, 2)}`);
    return k;
  };
  return {
    L,
    /** Shows [0, b]. */
    to(b: number) {
      const k = dash();
      kit.w.css(el, 'stroke-dashoffset', fixed((L - clamp01(b / L) * L) * k, 2));
    },
    /** Shows [a, L]. */
    from(a: number) {
      const k = dash();
      kit.w.css(el, 'stroke-dashoffset', fixed(-clamp01(a / L) * L * k, 2));
    },
  };
}

/** A unit line ("M0 0H1" or "M0 0V1") placed by its transform: where it starts and how long it is. */
export const hline = (w: Writer, el: Element, x: number, y: number, len: number) =>
  w.attr(el, 'transform', `translate(${fixed(x, 2)} ${fixed(y, 2)}) scale(${fixed(Math.max(len, 0.001))} 1)`);
export const vline = (w: Writer, el: Element, x: number, y: number, len: number) =>
  w.attr(el, 'transform', `translate(${fixed(x, 2)} ${fixed(y, 2)}) scale(1 ${fixed(Math.max(len, 0.001))})`);

/** The first time between a and b at which `test` holds (it turns true once and stays true). */
export function when(test: (t: number) => boolean, a: number, b: number): number {
  let lo = a;
  let hi = b;
  for (let i = 0; i < 40; i++) {
    const m = (lo + hi) / 2;
    if (test(m)) hi = m;
    else lo = m;
  }
  return hi;
}
