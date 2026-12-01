/**
 * The system drawing's moving parts (the design is round3/b-system-drawing in the design workspace). Every part is
 * laid over the drawing, and a frame of it depends on one number, the round's time, so the same time always draws the
 * same frame. Only transform, opacity and stroke-dashoffset change from frame to frame:
 *
 * - run: a 2 px line with pathLength 1 and dashes "1 1.2" (collaboration.css). Offset 1 is empty, 0 is full and -1 has
 *   run out at the far end.
 * - job: the square that leads a run along a line and opens into the edge of the box it reaches.
 * - wash: the tint on the part that is working, wiped in from one side and out to another. Its transform-origin changes
 *   once, as it starts to leave, when it covers the whole part and moving the origin shows nothing.
 */
import { EASE_HOUSE, bezier, clamp01, createWriter, fixed, prog } from '../scene';

/** Ease-in-out sine, for everything that travels: its top speed is 1.6 times its average. */
export const MOVE = bezier(0.37, 0, 0.63, 1);
/** A move that takes longer than in the round as it was designed: when it starts there, how long it takes there, and
 * how much longer it takes. */
export type Longer = readonly [from: number, span: number, more: number];
/** A time in the round as it was designed, in a round with these longer moves; and back. */
export const stretched = (t: number, longer: readonly Longer[]) =>
  longer.reduce((sum, [from, span, more]) => sum + more * prog(t, from, span), t);
export function designed(t: number, longer: readonly Longer[]): number {
  let late = 0;
  for (const [from, span, more] of longer) {
    const into = t - late - from;
    if (into <= 0) break;
    if (into < span + more) return from + (into * span) / (span + more);
    late += more;
  }
  return t - late;
}
/** How much longer than `span` a move of `length` px needs, so that it never goes faster than `fastest` px a second. */
export const extra = (span: number, length: number, fastest: number) => Math.max(0, (1.6 * length) / fastest - span);

export type Point = readonly [x: number, y: number];
export type Rect = readonly [x: number, y: number, w: number, h: number];
export type Side = 'left' | 'right' | 'top' | 'bottom';

const num = (v: number) => fixed(v, 4);
const between = ([ax, ay]: Point, [bx, by]: Point, k: number): Point => [ax + (bx - ax) * k, ay + (by - ay) * k];
const distance = ([ax, ay]: Point, [bx, by]: Point) => Math.hypot(bx - ax, by - ay);

/** A line through `points`, its corners rounded by `radius`: its path data, its length, and the point any way along it.
 * The browser's getPointAtLength would lay the page out again on every frame. */
export function lineOf(points: readonly Point[], radius = 0) {
  let d = '';
  const walk: Point[] = [];
  points.forEach((p, i) => {
    const before = points[i - 1];
    const after = points[i + 1];
    if (!radius || !before || !after) {
      d += `${i ? 'L' : 'M'}${fixed(p[0], 2)} ${fixed(p[1], 2)}`;
      walk.push(p);
      return;
    }
    const a = between(p, before, radius / distance(p, before));
    const b = between(p, after, radius / distance(p, after));
    d += `L${a.map((v) => fixed(v, 2)).join(' ')}Q${p.map((v) => fixed(v, 2)).join(' ')} ${b.map((v) => fixed(v, 2)).join(' ')}`;
    for (let k = 0; k <= 12; k++) walk.push(between(between(a, p, k / 12), between(p, b, k / 12), k / 12));
  });
  const lengths = walk.slice(1).map((p, i) => distance(walk[i], p));
  const length = lengths.reduce((sum, l) => sum + l, 0);
  const at = (share: number): Point => {
    let left = clamp01(share) * length;
    for (let i = 0; i < lengths.length; i++) {
      if (left <= lengths[i]) return lengths[i] ? between(walk[i], walk[i + 1], left / lengths[i]) : walk[i];
      left -= lengths[i];
    }
    return walk[walk.length - 1];
  };
  return { d, length, at };
}

/** A straight-sided line in two, at the whole pixel at or before `share` of the way along it; `at` is the real share. */
export function cut(points: readonly Point[], share: number): { first: Point[]; second: Point[]; at: number } {
  const { length } = lineOf(points);
  let left = share * length;
  let i = 0;
  while (i < points.length - 2 && left > distance(points[i], points[i + 1])) left -= distance(points[i], points[i + 1]), i++;
  const [from, to] = [points[i], points[i + 1]];
  const exact = between(from, to, left / distance(from, to));
  const back = (v: number, a: number, b: number) => (b > a ? Math.max(a, Math.floor(v)) : b < a ? Math.min(a, Math.ceil(v)) : v);
  const p: Point = [back(exact[0], from[0], to[0]), back(exact[1], from[1], to[1])];
  return { first: [...points.slice(0, i + 1), p], second: [p, ...points.slice(i + 1)], at: share - distance(p, exact) / length };
}

/** A box's edge in two halves, both from point `p` to the point opposite it, so they are the same length. */
export function halves([x, y, w, h]: Rect, [px, py]: Point): [Point[], Point[]] {
  const around = 2 * (w + h);
  const at = (along: number): Point => {
    const s = ((along % around) + around) % around;
    if (s <= w) return [x + s, y];
    if (s <= w + h) return [x + w, y + s - w];
    if (s <= 2 * w + h) return [x + 2 * w + h - s, y + h];
    return [x, y + around - s];
  };
  const start = py === y ? px - x : px === x + w ? w + py - y : py === y + h ? 2 * w + h - (px - x) : around - (py - y);
  const way = (dir: 1 | -1): Point[] => {
    const corners = [0, w, w + h, 2 * w + h]
      .map((corner) => ({ corner, along: (((dir * (corner - start)) % around) + around) % around }))
      .filter(({ along }) => along > 0.01 && along < around / 2 - 0.01)
      .sort((a, b) => a.along - b.along);
    return [[px, py], ...corners.map(({ corner }) => at(corner)), at(start + (dir * around) / 2)];
  };
  return [way(1), way(-1)];
}

/** When something arrives and leaves: `into` and `out` are how long each takes. */
interface Visit {
  at: number;
  into: number;
  outAt: number;
  out: number;
}

/** One move of the job. */
export interface Leg {
  readonly at: number;
  readonly end: number;
  /** It is already in sight as the move starts, and it stays in sight until the next one starts. */
  readonly carryIn: boolean;
  readonly carry: boolean;
  /** It stays the size of a port. */
  readonly small: boolean;
  readonly pos: (t: number) => Point;
}

interface LegOptions extends Partial<Pick<Leg, 'carryIn' | 'carry' | 'small'>> {
  at: number;
  dur: number;
  /** When the run behind it starts to run out (0.1 s after it arrives when left out) and how long that takes. */
  outAt?: number;
  out?: number;
  radius?: number;
  /** Half a pixel down and right, so a 2 px run covers a 1 px line. */
  shift?: boolean;
  run?: boolean;
  heads?: Element[];
  ports?: Element[];
  ease?: (k: number) => number;
}

export type Score = ReturnType<typeof createScore>;

/** The parts of one drawing and what each does at a time. `runs` holds the runs and `top`, above it, the job. A run that
 * would run out faster than `fastestOut` px a second takes longer, which holds nothing up: no part waits for a run to
 * have gone. */
export function createScore(runs: Element, top: Element = runs, fastestOut = Infinity) {
  const doc = runs.ownerDocument;
  const write = createWriter();
  const tracks: { draw: (t: number) => void; from: number }[] = [];
  const legs: Leg[] = [];
  const built: Element[] = [];
  /** Parts that began before this time stay away: a skip sets it. */
  let since = -1;
  /** How much later than its own time each part now added plays. */
  let late = 0;

  /** Every part the score adds is marked and kept, so clear() can take it out again. */
  const keep = <T extends Element>(el: T): T => {
    el.setAttribute('data-s1-part', '');
    built.push(el);
    return el;
  };
  const shape = (tag: string, className: string, attributes: Record<string, string | number>) => {
    const el = keep(doc.createElementNS('http://www.w3.org/2000/svg', tag));
    el.setAttribute('class', className);
    for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, String(value));
    return el;
  };
  const fade = (el: Element, v: number) => write.css(el, 'opacity', fixed(v));
  const on = (from: number, draw: (t: number) => void) => {
    const by = late;
    tracks.push({ draw: (t) => draw(t - by), from: from + by });
  };

  const run = (points: readonly Point[], { tone = '', radius = 0, shift = false } = {}) => {
    const path = shape('path', `s1-run ${tone}`.trim(), { d: lineOf(points, radius).d, pathLength: 1 });
    if (shift) path.setAttribute('transform', 'translate(.5 .5)');
    return runs.appendChild(path);
  };
  /** How much of a run shows: drawn 0 to 1 from its start, then run out 0 to 1 towards its end. Only one end can move
   * at a time. */
  const ink = (el: Element, drawn: number, gone: number) => {
    write.css(el, 'opacity', drawn > 0.0005 && gone < 0.9995 ? '1' : '0');
    // a share of the whole run: at four decimals a step along the longest one would be 0.17 px too long or too short
    write.css(el, 'stroke-dashoffset', fixed(gone > 0 ? -gone : 1 - drawn, 6));
  };
  const grow = (el: Element, axis: 'X' | 'Y', k: number) => write.css(el, 'transform', `scale${axis}(${num(Math.max(k, 0.001))})`);

  return {
    write,
    legs,
    keep,
    shape,
    on,
    run,
    ink,

    /** Everything added from now on plays this much later, on top of what it already did. */
    later(seconds: number) {
      late += seconds;
    },
    /** How much later that is so far. */
    get late() {
      return late;
    },

    /** A box's edge: drawn both ways from where the job enters until it closes, then run out to where it leaves. */
    ring(box: Rect, enter: Point, leave: Point, { at, into, outAt, out }: Visit, tone = '') {
      const ins = halves(box, enter).map((half) => run(half, { tone }));
      const outs = halves(box, leave).map((half) => run(half.reverse(), { tone }));
      const gone = out + extra(out, box[2] + box[3], fastestOut);
      on(at, (t) => {
        const leaving = t >= outAt;
        for (const el of ins) ink(el, leaving ? 0 : MOVE(prog(t, at, into)), 0);
        for (const el of outs) ink(el, leaving ? 1 : 0, leaving ? MOVE(prog(t, outAt, gone)) : 0);
      });
    },

    /** The tint on the part that is working. */
    wash(el: Element, { at, into, outAt, out }: Visit, from: Side = 'left', to: Side = 'right') {
      const origin = { left: '0% 50%', right: '100% 50%', top: '50% 0%', bottom: '50% 100%' };
      on(at, (t) => {
        const leaving = t >= outAt;
        const k = leaving ? 1 - MOVE(prog(t, outAt, out)) : MOVE(prog(t, at, into));
        const side = leaving ? to : from;
        write.css(el, 'opacity', t <= at || k <= 0.001 ? '0' : '1');
        write.css(el, 'transform-origin', origin[side]);
        grow(el, side === 'left' || side === 'right' ? 'X' : 'Y', k);
      });
    },

    fade(el: Element, { at, into, outAt, out }: Visit) {
      on(at, (t) => fade(el, EASE_HOUSE(prog(t, at, into)) * (1 - EASE_HOUSE(prog(t, outAt, out)))));
    },

    /** An example chip: it rises 6 px as it arrives and leaves without moving. */
    chip(el: Element, at: number, outAt: number) {
      on(at, (t) => {
        const here = EASE_HOUSE(prog(t, at, 0.6));
        fade(el, here * (1 - EASE_HOUSE(prog(t, outAt, 0.5))));
        write.css(el, 'transform', `translateY(${fixed(6 * (1 - here), 2)}px)`);
      });
    },

    /** The refresh week: today's square empties, the six days before it rise one after another and fade, and today's
     * fills again. */
    week(days: readonly Element[], today: Element, at: number) {
      days.forEach((day, i) => {
        const up = at + 0.3 + i * 0.16;
        on(up, (t) => {
          fade(day, t > up ? 0.8 * (1 - EASE_HOUSE(prog(t, up + 0.75, 0.6))) : 0);
          grow(day, 'Y', EASE_HOUSE(prog(t, up, 0.5)));
        });
      });
      on(at, (t) => {
        const k = t < at + 1.26 ? 1 - MOVE(prog(t, at, 0.5)) : EASE_HOUSE(prog(t, at + 1.26, 0.8));
        if (k < 1) grow(today, 'Y', k);
        else write.css(today, 'transform', 'none');
      });
    },

    /** The job travels a line, and the run it draws there runs out after it. */
    leg(points: readonly Point[], options: LegOptions) {
      const { at, dur, carryIn = false, carry = false, small = false, outAt = at + dur + 0.1, radius = 0 } = options;
      const { shift = true, heads = [], ports = [], ease = MOVE } = options;
      const end = at + dur;
      const line = lineOf(points, radius);
      const span = options.out ?? 0.8;
      const out = span + extra(span, line.length, fastestOut);
      // each run with the stretch of the line it draws
      const drawn: { el: Element; from: number; to: number }[] = [];
      if (options.run !== false) {
        if (outAt >= end) drawn.push({ el: run(points, { radius, shift }), from: 0, to: 1 });
        else {
          // it starts to run out while the job is still moving, and one dash cannot move at both ends, so the line is
          // two runs that meet where the job is then: the first is drawn by that time, and the second is drawn before
          // the first has run out
          const two = cut(points, ease(prog(outAt, at, dur)));
          drawn.push({ el: run(two.first, { shift }), from: 0, to: two.at }, { el: run(two.second, { shift }), from: two.at, to: 1 });
        }
      }
      const by = late;
      legs.push({ at: at + by, end: end + by, carryIn, carry, small, pos: (t) => line.at(ease(prog(t - by, at, dur))) });
      on(at - 0.35, (t) => {
        const there = ease(prog(t, at, dur));
        const gone = MOVE(prog(t, outAt, out));
        for (const { el, from, to } of drawn) ink(el, prog(there, from, to - from), prog(gone, from, to - from));
        for (const head of heads) fade(head, prog(there, 0.82, 0.18) * (1 - prog(gone, 0.8, 0.2)));
        for (const port of ports) fade(port, prog(t, at - 0.35, 0.3) * (1 - prog(gone, 0, 0.3)));
      });
    },

    /** The job: 5 px, the size of a port, as it comes out of an edge; 9 px on its way; 5 px again as the next box's
     * edge takes over. Called after the last leg, so the square is above everything else. */
    job() {
      const square = top.appendChild(shape('rect', 's1-job', { x: -4.5, y: -4.5, width: 9, height: 9 }));
      const port = 5 / 9;
      // not through on(): the legs' own times are the round's, with what has made them later
      const draw = (t: number) => {
        const i = legs.findIndex((leg, k) => {
          const next = legs[k + 1];
          const until = leg.carry && next ? next.at : leg.end + 0.5;
          return t >= (leg.carryIn ? leg.at : leg.at - 0.35) && t < until && leg.at - 0.35 >= since;
        });
        if (i < 0) return fade(square, 0);
        const leg = legs[i];
        const [x, y] = leg.pos(t);
        const appear = leg.carryIn ? 1 : EASE_HOUSE(prog(t, leg.at - 0.35, 0.35));
        const size = leg.small ? 0 : (leg.carryIn ? 1 : EASE_HOUSE(prog(t, leg.at, 0.6))) * (leg.carry ? 1 : 1 - EASE_HOUSE(prog(t, leg.end, 0.4)));
        fade(square, appear * (leg.carry ? 1 : 1 - prog(t, leg.end + 0.2, 0.3)));
        write.css(square, 'transform', `translate(${fixed(x, 2)}px, ${fixed(y, 2)}px) scale(${num(port + (1 - port) * size)})`);
      };
      tracks.push({ draw, from: Infinity });
    },

    /** Draws the frame at `t`, without the parts that began before `from`. */
    frame(t: number, from: number) {
      since = from;
      for (const track of tracks) track.draw(track.from < since ? -1e3 : t);
    },

    /** Takes out everything the score added and undoes every style it wrote. */
    clear() {
      write.restore();
      for (const el of built) el.remove();
    },
  };
}
