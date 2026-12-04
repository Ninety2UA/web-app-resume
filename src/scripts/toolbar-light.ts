/**
 * The light on the "Ask your AI about me" toolbar (ruling 152a; the design is round3/d-small-motions in the design
 * workspace). One thing, a green square that draws a line:
 * - as Home opens it goes once round the toolbar's frame with a tail, and is gone. Only Home's toolbar does this. It
 *   gives way as soon as someone uses the toolbar, and does not play after that;
 * - with a mouse it starts where the pointer comes in, draws a frame round the icon under it, fills the frame, and that
 *   one frame follows the pointer from icon to icon (ruling 166). An icon is white exactly where the fill covers it.
 *   Beside the words it is the square alone. A key's focus and a tap get the same frame without the fill;
 * - when the prompt has been copied it goes round once more, and this time the line stays, for as long as the words
 *   "Prompt copied" do.
 *
 * It is a drawing laid over the bar, added by this script: it takes no pointer events and never touches the words, the
 * logos, the links or the toolbar's own script (ask-your-ai.ts). It reads two things, the pointer and the toolbar's
 * data-state, and marks the icon its frame stands round for a key (data-framed), so the icon's own outline is not drawn
 * as well. Only the transform and the opacity of its rects and the fill's clip change, and it asks for frames only while
 * something moves. With reduced motion nothing travels: there is no lap and no square, and the frame and the line only fade.
 */
import { REDUCED } from '../lib/media';
import { observeBelowHeader } from '../motion/below-header';
import { sharedClock, type Clock } from '../motion/clock';
import { EASE_HOUSE, EASE_PRESS, clamp01, fixed, prog, steady } from '../motion/scene';

const LIGHT = {
  outside: 1, // px: every line lies 1 px outside the toolbar's edge, the rest of it inside
  line: 2, // the frame on an icon, and the line that closes
  square: 8, // the square that draws the frame
  // springs, all critically damped, as rates per second (99% there after 6.6 / rate)
  lead: 34, // the frame's side nearer the new icon: 0.20 s
  trail: 22, // the side behind it: 0.30 s, so the frame stretches as it goes and closes up as it arrives
  draw: 17, // the frame drawing itself round the icon (and back into the square over the words)
  past: 0.03,
  coast: 50, // a frame let go mid-move slows to a stop at this rate while it fades
  show: 0.08, // s, linear opacity
  hide: 0.22,
  clear: 10, // px: the frame opens only this near the first icon, or past it, so its side never crosses the words
  tap: 0.9, // s a tap's frame stays after the finger lifts
  lap: { wait: 0.2, span: 2.05, ramp: 0.5, lag: 0.45, layers: 16, line: 3, square: 13, in: 0.2, out: 0.25 },
  close: { span: 0.7, square: 12, merge: 0.15, out: 0.25 },
};
const NS = 'http://www.w3.org/2000/svg';

interface Point {
  x: number;
  y: number;
}
interface Box {
  l: number;
  t: number;
  r: number;
  b: number;
}
/** A straight piece of a line: its left, top, width and height. */
type Piece = readonly [x: number, y: number, w: number, h: number];
interface Spring {
  x: number;
  v: number;
  to: number;
}
/** What the toolbar measures, in the bar's own pixels: the bar, its icons and, where they share a row, its words. */
interface Geometry {
  left: number;
  top: number;
  bar: Box;
  boxes: Box[];
  words: { l: number; r: number } | null;
}

/** A critically damped spring, solved exactly, so it is the same at 60 and 120 Hz and after a dropped frame. A new
    target keeps its speed. */
const spring = (x = 0): Spring => ({ x, v: 0, to: x });
function move(s: Spring, rate: number, dt: number) {
  const d = s.x - s.to;
  const k = (s.v + rate * d) * dt;
  const e = Math.exp(-rate * dt);
  s.v = (s.v - rate * k) * e;
  s.x = s.to + (d + k) * e;
}
const jump = (s: Spring, x = s.to) => {
  s.x = s.to = x;
  s.v = 0;
};

/* ---------- a box's outline, clockwise from its top left corner ----------
   A place on it is a number from 0 to 4: the side (0 top, 1 right, 2 bottom, 3 left) and how far along it. */
const sides = (b: Box) => [b.r - b.l, b.b - b.t, b.r - b.l, b.b - b.t];
const round = (b: Box) => 2 * (b.r - b.l + b.b - b.t);
function distance(b: Box, place: number): number {
  const p = ((place % 4) + 4) % 4;
  const side = Math.floor(p);
  const len = sides(b);
  let d = 0;
  for (let i = 0; i < side; i++) d += len[i];
  return d + (p - side) * len[side];
}
function pointAt(b: Box, d: number): [number, number] {
  const P = round(b);
  let left = ((d % P) + P) % P;
  const len = sides(b);
  if (left <= len[0]) return [b.l + left, b.t];
  left -= len[0];
  if (left <= len[1]) return [b.r, b.t + left];
  left -= len[1];
  if (left <= len[2]) return [b.r - left, b.b];
  return [b.l, b.b - (left - len[2])];
}
/** The place on the outline nearest to a point. */
function nearest(b: Box, x: number, y: number): number {
  const cx = Math.min(b.r, Math.max(b.l, x));
  const cy = Math.min(b.b, Math.max(b.t, y));
  const w = b.r - b.l;
  const h = b.b - b.t;
  const places: [away: number, place: number][] = [
    [Math.hypot(x - cx, y - b.t), (cx - b.l) / w],
    [Math.hypot(x - cx, y - b.b), 2 + (b.r - cx) / w],
    [Math.hypot(x - b.r, y - cy), 1 + (cy - b.t) / h],
    [Math.hypot(x - b.l, y - cy), 3 + (b.b - cy) / h],
  ];
  return places.reduce((best, next) => (next[0] < best[0] - 0.01 ? next : best))[1];
}
/** The straight pieces of the outline from distance a to distance b, each [x, y, width, height]. */
function pieces(box: Box, a: number, b: number, line: number): Piece[] {
  const out: Piece[] = [];
  const P = round(box);
  const len = sides(box);
  const half = line / 2;
  const span = Math.min(b - a, P);
  if (span <= 0) return out;
  // closed, it is four whole sides: no join where it started
  const from = span >= P - 0.001 ? 0 : ((a % P) + P) % P;
  const end = from + span;
  let base = 0;
  for (let i = 0; i < 8 && base < end; i++) {
    const n = len[i % 4];
    const u = Math.max(from, base) - base;
    const w = Math.min(end, base + n) - base;
    if (w > u) {
      // a piece that reaches a corner covers the corner
      const p = u <= 0 ? -half : u;
      const q = w >= n ? n + half : w;
      const side = i % 4;
      if (side === 0) out.push([box.l + p, box.t - half, q - p, line]);
      else if (side === 1) out.push([box.r - half, box.t + p, line, q - p]);
      else if (side === 2) out.push([box.r - q, box.b - half, q - p, line]);
      else out.push([box.l - half, box.b - q, line, q - p]);
    }
    base += n;
  }
  return out;
}

/** Puts the light on one toolbar. `lap` gives it the opening lap (Home's). */
export function toolbarLight(root: HTMLElement, options: { lap?: boolean; win?: Window; clock?: Clock } = {}): void {
  const doc = root.ownerDocument;
  const win = (options.win ?? doc.defaultView) as Window & typeof globalThis;
  const clock = options.clock ?? sharedClock(win);
  const bar = root.querySelector<HTMLElement>('.ai-toolbar__bar')!;
  const label = root.querySelector('.ai-toolbar__label')!;
  const cells = [...root.querySelectorAll<HTMLElement>('.ai-toolbar__cell')];
  const reduce = win.matchMedia(REDUCED);
  // read here and then only when it changes: Chrome does not tell a query it has changed when its .matches is read on
  // every frame, and the lap then played on
  let calm = reduce.matches;

  /* ---------- the drawing ---------- */
  const el = <K extends keyof SVGElementTagNameMap>(name: K, parent: Element, attrs: Record<string, string | number> = {}) => {
    const node = doc.createElementNS(NS, name);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
    parent.append(node);
    return node;
  };
  // the fill lies over the icons and under the frame: emerald, with a white copy of each icon, clipped to the frame
  const fill = doc.createElement('div');
  fill.className = 'ai-toolbar__fill';
  fill.setAttribute('aria-hidden', 'true');
  const copies = cells.map((c) => {
    const copy = doc.createElement('span');
    copy.append(...[...c.querySelectorAll('svg')].map((icon) => icon.cloneNode(true)));
    fill.append(copy);
    return copy;
  });
  bar.append(fill);
  const svg = el('svg', bar, { class: 'ai-toolbar__light', 'aria-hidden': 'true', focusable: 'false' });
  /** A group of unit rects that draws a line as straight pieces. */
  const strokes = (parent: Element, count: number) => {
    const g = el('g', parent);
    const rects = Array.from({ length: count }, () => el('rect', g, { width: 1, height: 1, opacity: 0 }));
    return {
      draw(list: readonly Piece[], opacity = 1) {
        rects.forEach((r, i) => {
          const p = list[i];
          if (p) {
            const [x, y, w, h] = p.map((v) => v.toFixed(3));
            r.style.transform = `translate(${x}px, ${y}px) scale(${w}, ${h})`;
          }
          r.style.opacity = p ? fixed(opacity) : '0';
        });
      },
    };
  };
  const dot = (parent: Element, size: number) => {
    const r = el('rect', parent, { x: -size / 2, y: -size / 2, width: size, height: size, opacity: 0 });
    return (at: readonly [number, number], opacity: number, scale = 1) => {
      r.style.transform = `translate(${at[0].toFixed(3)}px, ${at[1].toFixed(3)}px) scale(${fixed(scale)})`;
      r.style.opacity = fixed(opacity);
    };
  };
  const layer = (name: string) => el('g', svg, { 'data-light': name });
  const gLap = layer('lap');
  const gClose = layer('close');
  const gFrame = layer('frame');
  const tail = Array.from({ length: LIGHT.lap.layers }, () => strokes(gLap, 4));
  const lapDot = dot(gLap, LIGHT.lap.square);
  const closeLine = strokes(gClose, 6);
  const closeDot = dot(gClose, LIGHT.close.square);
  const frameLine = strokes(gFrame, 6);
  const frameDot = dot(gFrame, LIGHT.square);
  // the tail's layers lie on top of each other, so together they fade evenly from the square to nothing
  const depth = (k: number) => k / LIGHT.lap.layers;
  const tailOpacity = tail.map((_, k) => 1 - (1 - depth(k + 1)) / (1 - depth(k)));

  /* ---------- measures, in the bar's own pixels, each line on a whole screen pixel ---------- */
  let geo: Geometry | null = null;
  let line = LIGHT.line;
  let lapLine = LIGHT.lap.line;
  let outside = LIGHT.outside;
  /** The middle of a line of this width round a box, so that both its edges fall on whole screen pixels. */
  const middle = (b: Box, w: number): Box => {
    const k = w / 2 - outside;
    return { l: b.l + k, t: b.t + k, r: b.r - k, b: b.b - k };
  };
  function measure(): Geometry | null {
    const dpr = win.devicePixelRatio || 1;
    const px = (v: number) => Math.round(v * dpr) / dpr;
    const b = bar.getBoundingClientRect();
    if (!b.width) return (geo = null);
    const ox = px(b.left);
    const oy = px(b.top);
    const X = (v: number) => px(v) - ox;
    const Y = (v: number) => px(v) - oy;
    const whole = (v: number) => Math.max(1, Math.round(v * dpr)) / dpr;
    line = whole(LIGHT.line);
    lapLine = whole(LIGHT.lap.line);
    outside = whole(LIGHT.outside);
    const boxes = cells.map((cell) => {
      const c = cell.getBoundingClientRect();
      // a pressed cell is drawn at 97%: its own size, about its centre
      const grow = cell.offsetWidth ? Math.max(0, Math.round(cell.offsetWidth - c.width)) / 2 : 0;
      const growY = cell.offsetHeight ? Math.max(0, Math.round(cell.offsetHeight - c.height)) / 2 : 0;
      // from the line on the icon's left to the line on its right, and the two lines above and below it
      const l = X(c.left - grow - (cell.clientLeft ? 0 : 1));
      return { l, r: X(c.right + grow + 1), t: Y(c.top - growY - 1), b: Y(c.bottom + growY + 1) };
    });
    const l = label.getBoundingClientRect();
    geo = {
      left: b.left,
      top: b.top,
      bar: { l: 0, t: 0, r: X(b.right), b: Y(b.bottom) },
      boxes,
      // one row (desktop): the words take part. Two rows: only the icons do
      words: l.bottom > boxes[0].t + oy + 2 ? { l: 0, r: boxes[0].l } : null,
    };
    // from the bar's outer edge. A browser draws an svg from a whole screen pixel itself, so the bar's own part of a
    // pixel (it is centred) must not be added here: the lines would land between two pixels
    svg.style.transform = `translate(${-bar.clientLeft}px, ${-bar.clientTop}px)`;
    cells.forEach((c, i) => {
      // the icon's own box, inside the line on its left, at its full size while it is pressed
      const now = c.getBoundingClientRect();
      const copy = copies[i].style;
      copy.left = `${(now.left + now.right - c.offsetWidth) / 2 - b.left + c.clientLeft}px`;
      copy.top = `${(now.top + now.bottom - c.offsetHeight) / 2 - b.top}px`;
      copy.width = `${c.clientWidth}px`;
      copy.height = `${c.clientHeight}px`;
      c.querySelectorAll('svg').forEach((icon, k) => {
        const { width, height } = win.getComputedStyle(icon);
        Object.assign((copies[i].children[k] as SVGElement).style, { width, height });
      });
    });
    return geo;
  }
  const inBar = (p: Point): Point => ({ x: p.x - Math.round(geo!.left), y: p.y - Math.round(geo!.top) });

  /* ---------- the frame that follows ---------- */
  const f = { l: spring(), r: spring(), t: spring(), b: spring(), place: spring(), open: spring() };
  let going = 0; // which way it is going: 1 right, -1 left
  let alpha = 0;
  let shown = false;
  let held = true; // false: it was let go, and coasts to a stop as it fades
  let cell: HTMLElement | null = null; // the icon it is for; null over the words
  let mode: 'mouse' | 'touch' | 'key' | null = null; // what it answers now
  let tapLeft = 0;
  let wordsX = 0; // over the words: where the pointer is
  let filled = false; // the mouse's frame is filled
  const box = (): Box => ({ l: f.l.x, r: f.r.x, t: f.t.x, b: f.b.x });
  const boxOf = (c: HTMLElement) => geo!.boxes[cells.indexOf(c)];
  const toBox = (b: Box) => {
    const was = f.l.x + f.r.x;
    for (const k of ['l', 'r', 't', 'b'] as const) f[k].to = b[k];
    const now = b.l + b.r;
    if (Math.abs(now - was) > 0.5) going = Math.sign(now - was);
  };
  const settle = () => {
    for (const s of Object.values(f)) jump(s);
  };
  /** Over the words the light is the square alone, on the edge it came in by, level with the pointer. */
  const overWords = (x: number): Box => {
    const { boxes, words } = geo!;
    const first = boxes[0];
    const l = Math.min(words!.r, Math.max(words!.l, x));
    return { l, r: l + first.r - first.l, t: first.t, b: first.b };
  };

  const clear = () => !geo!.words || f.l.x > geo!.words.r - LIGHT.clear;
  /** The frame folds into the square beside the first icon; only then does the square follow over the words. */
  const followWords = () => toBox(f.open.x > 0.05 ? geo!.boxes[0] : overWords(wordsX));

  /** Sends the frame to an icon (or to the words), from wherever it is; from nothing, it starts at `from`. */
  function aim(next: HTMLElement | null, how: 'mouse' | 'touch' | 'key', at?: Point, from = at) {
    if (!geo && !measure()) return;
    if (next === null && !geo!.words) return giveBack();
    const fresh = alpha === 0;
    if (fresh && !measure()) return;
    const still = how === 'key' || calm;
    if (still || !at) {
      if (next === null) return giveBack(); // without motion there is nothing to follow over the words
      toBox(boxOf(next));
      f.open.to = 1;
      f.place.to = 0;
      settle();
    } else if (fresh) {
      const s = inBar(from ?? at);
      const { bar: bar0, boxes, words } = geo!;
      const at0 = boxes.find((b) => s.x >= b.l && s.x < b.r && s.y >= b.t - 1);
      const start = words && s.x < words.r ? null : next && (at0 ?? boxOf(next));
      if (start) {
        toBox(start);
        f.place.to = nearest(start, s.x, s.y);
      } else {
        const edge = nearest(bar0, s.x, s.y);
        toBox(overWords(edge >= 3 ? 0 : s.x));
        // in by the left side it starts there, and goes on to the corner nearer the pointer
        f.place.to = edge >= 3 ? edge : edge < 2 ? 0 : 3;
      }
      f.open.to = 0;
      settle();
      if (f.place.x > 3) f.place.to = f.place.x > 3.5 ? 4 : 3;
    }
    if (!still && at) {
      const p = inBar(at);
      if (next) {
        toBox(boxOf(next));
        // coming from the words, the square goes along the edge first, and opens at the icon (stepFrame)
        f.open.to = f.open.x > 0.05 || clear() ? 1 : 0;
      } else {
        if (f.open.x >= 1) jump(f.place, p.y < (geo!.bar.t + geo!.bar.b) / 2 ? 0 : 3);
        else if (cell) f.place.to = f.place.x < 1.5 ? 0 : f.place.x > 3.5 ? 4 : 3;
        wordsX = p.x;
        f.open.to = 0;
        followWords();
      }
    }
    cell = next;
    mode = how;
    // once the frame is fully there nothing moves, so no frame would draw it on its new icon, or the fill that comes or
    // goes with the mouse
    if (still || !at || filled !== (how === 'mouse')) {
      filled = how === 'mouse';
      drawFrame();
    }
    shown = held = true;
    tapLeft = 0;
    frames(how === 'key' ? next : null);
    endLap(); // it starts the clock
  }
  /** The icon that has the frame in place of its own outline. */
  function frames(c: HTMLElement | null) {
    for (const one of cells) one.toggleAttribute('data-framed', one === c);
  }
  function letGo() {
    if (!shown) return;
    shown = held = false;
    mode = null;
    tapLeft = 0;
    frames(null);
    run();
  }
  const ringed = () => cells.find((c) => c.matches(':focus-visible')) ?? null;
  /** The mouse or the finger has nothing to light any more: an icon with a key's focus gets the frame (ruling 172a). */
  function giveBack() {
    const c = ringed();
    if (!c) letGo();
    else if (mode !== 'key' || cell !== c) aim(c, 'key');
  }
  function drop() {
    frames(null);
    shown = false;
    held = true;
    mode = null;
    cell = null;
    alpha = tapLeft = 0;
    f.open.to = 0;
    settle();
    drawFrame();
  }
  function stepFrame(dt: number) {
    if (tapLeft > 0 && (tapLeft -= dt) <= 0) giveBack();
    if (shown && geo && !calm) {
      if (!cell && geo.words) followWords();
      else if (cell && f.open.to === 0 && clear()) f.open.to = 1;
    }
    alpha = shown ? Math.min(1, alpha + dt / LIGHT.show) : Math.max(0, alpha - dt / LIGHT.hide);
    if (!held) {
      // let go: each side keeps what speed it had and slows to a stop where it is
      const k = Math.exp(-LIGHT.coast * dt);
      for (const s of Object.values(f)) {
        s.x += (s.v * (1 - k)) / LIGHT.coast;
        s.v *= k;
        s.to = s.x;
      }
      f.open.x = f.open.to = clamp01(f.open.x);
    } else if (calm) settle();
    else {
      move(f.l, going < 0 ? LIGHT.lead : LIGHT.trail, dt);
      move(f.r, going > 0 ? LIGHT.lead : LIGHT.trail, dt);
      for (const s of [f.t, f.b, f.place]) move(s, LIGHT.lead, dt);
      // aimed a little past its end and stopped on it, so the last pixels close as fast as the rest
      const goal = f.open.to;
      if (f.open.x !== goal) {
        f.open.to = goal ? 1 + LIGHT.past : -LIGHT.past;
        move(f.open, LIGHT.draw, dt);
        f.open.to = goal;
        if (goal ? f.open.x >= 1 : f.open.x <= 0) jump(f.open, goal);
      }
      for (const s of [f.l, f.r, f.t, f.b]) if (Math.abs(s.x - s.to) < 0.02 && Math.abs(s.v) < 1) jump(s);
      if (Math.abs(f.place.x - f.place.to) < 0.004 && Math.abs(f.place.v) < 0.1) jump(f.place);
    }
    if (alpha === 0 && !shown) drop();
    else drawFrame();
  }
  const frameMoves = () =>
    (shown ? alpha < 1 : alpha > 0) || tapLeft > 0 || (alpha > 0 && Object.values(f).some((s) => s.x !== s.to));
  function drawFrame() {
    const open = clamp01(f.open.x);
    gFrame.style.opacity = fixed(alpha);
    // the fill comes in as the frame closes, so the square draws it on the toolbar as it is
    fill.style.opacity = filled ? fixed(alpha * prog(open, 0.5, 0.5)) : '0';
    if (alpha === 0) return;
    // its edges lie under the middle of the frame's lines
    const { l, t, r, b: bottom } = box();
    fill.style.clipPath = `polygon(${[[l, t], [r, t], [r, bottom], [l, bottom]].map((at) => at.map((v) => `${v.toFixed(3)}px`).join(' ')).join(', ')})`;
    const b = middle(box(), line);
    const from = distance(b, f.place.x);
    const P = round(b);
    frameLine.draw(pieces(b, from, from + open * P, line));
    frameDot(pointAt(b, from + open * P), 1 - prog(open, 0.9, 0.1));
  }

  /* ---------- the opening lap ---------- */
  const L = LIGHT.lap;
  const LAP_END = L.wait + L.span + L.lag;
  let lapT = -1; // -1: not playing
  let lapOver = false; // someone used the toolbar: a lap that has not started never does
  let lapAlpha = 1;
  let inView = typeof win.IntersectionObserver !== 'function';
  let watching = false;
  // seen when 60% of it shows below the sticky header and the phone index bar, and outside the open phone menu and
  // index sheet (Astra, round 28: the lap played under the open menu); the shared helper follows their sizes itself
  function watch() {
    if (watching || typeof win.IntersectionObserver !== 'function') return;
    watching = true;
    observeBelowHeader(
      doc,
      win,
      (entries) => {
        const last = entries[entries.length - 1];
        inView = last.isIntersecting && last.intersectionRatio >= 0.6;
        run();
      },
      { threshold: 0.6 },
    ).observe(bar);
  }
  function drawLap() {
    if (lapT < 0 || !geo) {
      gLap.style.opacity = '0';
      return;
    }
    gLap.style.opacity = fixed(lapAlpha);
    const t = lapT - L.wait;
    const path = middle(geo.bar, lapLine);
    const P = round(path);
    const head = (s: number) => P * steady(s, L.span, L.ramp);
    const to = head(t);
    tail.forEach((one, k) => one.draw(pieces(path, head(t - L.lag * (1 - k / L.layers)), to, lapLine), tailOpacity[k]));
    const gone = EASE_HOUSE(prog(t, L.span, L.out));
    const here = EASE_HOUSE(prog(t, -L.in, L.in));
    lapDot(pointAt(path, Math.min(to, P)), here * (1 - gone), 0.6 + 0.4 * here);
  }
  function play() {
    if (lapOver || calm || !measure()) return;
    lapT = 0;
    drawLap();
    run();
  }
  /** The lap gives way to the frame: it fades out as the frame fades in. */
  function endLap() {
    lapOver = true;
    if (lapT >= 0 && lapT <= L.wait - L.in) lapT = -1;
    run(); // a lap that waits off screen has stopped the clock
  }
  const lapMoves = () => lapT >= 0 && (inView || lapOver);

  /* ---------- the line that closes on a copy ---------- */
  const C = LIGHT.close;
  let closeT = 0;
  let closeAlpha = 0;
  let copied = false;
  // the icon that was pressed. A press before this script arrived was Gemini's: Copy is off until then (earlyGemini)
  let source: HTMLElement | null = cells.find((c) => c.dataset.assistant === 'gemini') ?? null;
  function drawClose() {
    gClose.style.opacity = fixed(closeAlpha);
    if (closeAlpha === 0 || !geo) return;
    const b = boxOf(source && cells.includes(source) ? source : cells[cells.length - 1]);
    // from under the pressed icon, clockwise, all the way round to where it started
    const path = middle(geo.bar, line);
    const from = distance(path, nearest(path, (b.l + b.r) / 2, path.b));
    const P = round(path);
    const k = EASE_PRESS(prog(closeT, 0, C.span));
    closeLine.draw(pieces(path, from, from + k * P, line));
    closeDot(pointAt(path, from + k * P), calm ? 0 : 1 - prog(closeT, C.span, C.merge));
  }
  function state() {
    const now = root.dataset.state === 'done';
    if (now && !copied) {
      measure();
      if (closeAlpha === 0) closeT = calm ? C.span + C.merge : 0;
      lapT = -1; // the line takes the lap's own path
      lapOver = true;
      // one square at a time: the frame is whole, and the square leaves from there
      if (shown && cell && f.open.x < 1) jump(f.open, 1);
      drawLap();
    }
    copied = now;
    // refused: nothing of a copy may show
    if (root.dataset.state === 'blocked') closeAlpha = 0;
    drawFrame();
    drawClose();
    run();
  }
  const closeMoves = () => (copied ? closeAlpha < 1 || closeT < C.span + C.merge : closeAlpha > 0);

  /* ---------- frames ---------- */
  const tick = (dt: number) => {
    stepFrame(dt);
    if (lapMoves()) {
      lapT += dt;
      if (lapOver) lapAlpha = Math.max(0, lapAlpha - dt / LIGHT.show);
      if (lapT >= LAP_END || lapAlpha === 0) lapT = -1;
      drawLap();
    }
    if (closeMoves()) {
      closeT = Math.min(C.span + C.merge, closeT + dt);
      closeAlpha = copied ? Math.min(1, closeAlpha + dt / LIGHT.show) : Math.max(0, closeAlpha - dt / C.out);
      drawClose();
    }
    run();
  };
  function run() {
    if (!doc.hidden && (frameMoves() || lapMoves() || closeMoves())) clock.add(tick);
    else clock.remove(tick);
  }

  /* ---------- what it answers ---------- */
  // where the pointer was before it came in: the light starts where its path crosses the bar's edge
  let last: Point | null = null;
  win.addEventListener('pointermove', (e) => void (last = { x: e.clientX, y: e.clientY }), { passive: true });
  const crossing = (p: Point): Point => {
    const b = bar.getBoundingClientRect();
    const inside = (q: Point) => q.x >= b.left && q.x <= b.right && q.y >= b.top && q.y <= b.bottom;
    const before = last;
    if (!before || inside(before)) return p;
    let lo = 0;
    let hi = 1;
    const at = (k: number) => ({ x: before.x + (p.x - before.x) * k, y: before.y + (p.y - before.y) * k });
    for (let i = 0; i < 16; i++) {
      const mid = (lo + hi) / 2;
      if (inside(at(mid))) hi = mid;
      else lo = mid;
    }
    return at(hi);
  };
  const cellOf = (target: EventTarget | null) =>
    (target as Element | null)?.closest?.<HTMLElement>('.ai-toolbar__cell:not(:disabled)') ?? null;

  const over = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    /* Chromium follows a pen's hover with a mouse pointerover while pointer.ts still marks the pen (data-touch): not the
       mouse (round 19). A real mouse move clears the mark first (pointer.ts listens in the capture phase), so it aims. */
    if (e.type === 'pointerover' && doc.documentElement.hasAttribute('data-touch')) return;
    endLap(); // also over words that have a row of their own, where there is nothing to aim at
    const at = { x: e.clientX, y: e.clientY };
    const next = cellOf(e.target);
    // with the label on its own row, the space beside the icons is not an icon
    if (next === cell && mode === 'mouse' && next) return;
    const from = alpha === 0 ? crossing(at) : at;
    aim(next, 'mouse', at, from);
  };
  bar.addEventListener('pointerover', over);
  bar.addEventListener('pointermove', over);
  bar.addEventListener('pointerleave', (e) => {
    if (e.pointerType === 'mouse') giveBack();
  });
  // a touch or a pen takes over, anywhere on the page (pointer.ts): the mouse did not leave, so nothing else says so
  new win.MutationObserver(() => {
    if (mode === 'mouse' && doc.documentElement.hasAttribute('data-touch')) giveBack();
  }).observe(doc.documentElement, { attributes: true, attributeFilter: ['data-touch'] });
  bar.addEventListener('pointerdown', (e) => {
    endLap();
    const c = cellOf(e.target);
    if (e.pointerType !== 'mouse' && c) aim(c, 'touch', { x: e.clientX, y: e.clientY });
  });
  const lift = (e: PointerEvent) => {
    if (mode !== 'touch' || e.pointerType === 'mouse') return;
    if (e.type === 'pointercancel') return giveBack(); // it became a scroll
    tapLeft = LIGHT.tap;
    run();
  };
  win.addEventListener('pointerup', lift);
  win.addEventListener('pointercancel', lift);
  bar.addEventListener('focusin', (e) => {
    if (mode === 'mouse') return; // the light stays with the mouse, as when the mouse comes second (ruling 172a)
    const c = cellOf(e.target);
    if (c?.matches(':focus-visible')) aim(c, 'key');
  });
  bar.addEventListener('focusout', (e) => {
    if (mode === 'key' && !bar.contains(e.relatedTarget as Node | null)) letGo();
  });
  // a key can also show the focus of an icon that had it from a press, with no event of its own (ruling 173a)
  const keyed = () => {
    if (mode === null || mode === 'key') giveBack();
  };
  bar.addEventListener('keydown', keyed);
  bar.addEventListener('keyup', keyed);
  bar.addEventListener('click', (e) => void (source = cellOf(e.target) ?? source), true);
  new win.MutationObserver(state).observe(root, { attributes: true, attributeFilter: ['data-state'] });

  // a new size: the same icon if the pointer is still on it, at once, with no travel
  const refit = () => {
    watch();
    if (!measure()) return drop();
    if (shown && mode === 'mouse' && last) {
      const under = doc.elementFromPoint(last.x, last.y);
      const c = cellOf(under);
      if (!bar.contains(under) || (!c && !geo!.words)) giveBack();
      else cell = c;
    }
    if (shown) {
      if (cell) {
        toBox(boxOf(cell));
        f.open.to = 1;
      } else if (last) {
        wordsX = inBar(last).x;
        f.open.to = f.open.x = 0;
        followWords();
      }
      settle();
      drawFrame();
    } else if (alpha > 0) drop(); // it was fading at a place that no longer exists
    drawLap();
    drawClose();
    run();
  };
  if (typeof win.ResizeObserver === 'function') {
    let was = '';
    new win.ResizeObserver(() => {
      const now = `${bar.offsetWidth}x${bar.offsetHeight}`;
      if (was && now !== was) win.requestAnimationFrame(refit);
      was = now;
    }).observe(bar);
  }
  win.addEventListener('resize', () => win.requestAnimationFrame(refit));
  doc.addEventListener('visibilitychange', () => {
    if (doc.hidden) {
      // back from another tab, nothing is left hanging: the pointer is somewhere else by then
      drop();
      if (copied) {
        // the whole line at once: nothing would draw it when the tab is back
        closeT = C.span + C.merge;
        closeAlpha = 1;
        drawClose();
      }
    }
    run();
  });
  reduce.addEventListener?.('change', () => {
    calm = reduce.matches;
    lapT = -1;
    if (shown && !cell) {
      drop();
      giveBack();
    } else if (shown && cell) {
      // whole and round its icon at once, also when it was on its way there from the words
      toBox(boxOf(cell));
      f.open.to = 1;
      settle();
    }
    if (copied) closeT = C.span + C.merge;
    drawLap();
    drawFrame();
    drawClose();
    run();
  });

  /* ---------- what was there before this script ---------- */
  // Home's early script keeps that the toolbar was used (earlyToolbar). After a tap, :hover is the tap's (pointer.ts).
  const mouse = win.matchMedia('(any-hover: hover) and (any-pointer: fine)').matches && !doc.documentElement.hasAttribute('data-touch');
  lapOver = root.hasAttribute('data-used') || (mouse && bar.matches(':hover'));
  const under = mouse ? cells.find((c) => c.matches(':hover:not(:disabled)')) : undefined;
  const focused = ringed();
  if (under) aim(under, 'mouse');
  else if (focused) aim(focused, 'key');

  /* ---------- the opening ---------- */
  watch();
  if (options.lap) {
    // after the toolbar has risen into place: its entrance may be waiting off screen or in a hidden tab (holdEntrance)
    const row = root.closest('[data-home-entrance]');
    Promise.all((row?.getAnimations?.() ?? []).map((a) => a.finished.catch(() => {}))).then(play);
  }
  measure();
  state();
}
