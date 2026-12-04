/**
 * The ten 96 x 40 row drawings in motion (ruling 193c), ported from the approved round 7 prototype (the design
 * workspace's research/projects/panel-round7/rows/: notes.md has the gate, the stories and their timelines). Each
 * drawing plays a short version of its panel's story, ink only, 1.08 to 1.50 s, once:
 *
 * - as its row comes into view, the first time its whole drawing is on screen. Rows that arrive together play as one
 *   wave in reading order, the gaps closing from 60 ms to 30 ms;
 * - again when a mouse rests 200 ms on its row line. A sweep across the list plays nothing, and a story that is
 *   playing is never started over. Only a mouse (`pointerType` mouse) under the site's hover gate, `(any-hover: hover)
 *   and (any-pointer: fine)`, and never while `data-touch` is set (pointer.ts).
 *
 * Every story starts and ends on the drawing's markup (drawings.ts), pixel for pixel: at its end every attribute it
 * touched is put back and what it added is hidden. Reduced motion shows the markup alone and builds nothing; switched
 * on partway, every drawing is back on its still at once.
 *
 * mountScene plays a scene once, on its own share of the screen; these play on a shared time across ten drawings and
 * again on a rest of the mouse, so the wave and the rest are kept here, on the shared clock.
 */
import { observeBelowHeader } from '../below-header';
import { sharedClock, type Clock } from '../clock';
import { bezier, clamp01, createWriter, EASE_ENTER, fixed, REDUCED, steady, type Writer } from '../scene';

const OUT = EASE_ENTER;
const IO = bezier(0.77, 0, 0.175, 1);
const pr = (t: number, at: number, span: number) => clamp01((t - at) / span);
const mixN = (a: number, b: number, k: number) => a + (b - a) * k;
const mix = (p: readonly number[], q: readonly number[], k: number): [number, number] => [mixN(p[0], q[0], k), mixN(p[1], q[1], k)];
const f3 = (v: number) => fixed(v, 3);

const INK = '#09090B';
const WHITE = '#FFFFFF';
const NS = 'http://www.w3.org/2000/svg';
const SW = { stroke: INK, 'stroke-width': '1.25' };

/** A point a share k of the way along a polyline. */
function along(pts: readonly (readonly number[])[], k: number): [number, number] {
  const seg: number[] = [];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    seg.push(l);
    total += l;
  }
  let d = clamp01(k) * total;
  for (let i = 0; i < seg.length; i++) {
    if (d <= seg[i] || i === seg.length - 1) return mix(pts[i], pts[i + 1], seg[i] ? Math.min(1, d / seg[i]) : 1);
    d -= seg[i];
  }
  return [pts[pts.length - 1][0], pts[pts.length - 1][1]];
}

/** The toolkit one story draws with. Every write goes through the writer, which keeps the markup's own value and
    writes only on a change; `restore` puts every one back, so the markup is the still. */
export interface Kit {
  /** The drawing's own elements, in markup order. */
  readonly K: Element[];
  a(el: Element, name: string, value: string | number | null): void;
  vis(el: Element, on: boolean): void;
  op(el: Element, v: number): void;
  tf(el: Element, value: string | null): void;
  /** An added element, hidden at rest unless `shown`: before `before`, or last in `parent` or the drawing. */
  fx(tag: string, attrs: Record<string, string | number>, before?: Element | null, parent?: Element | null, shown?: boolean): Element;
  clip(): Element;
  clipRect(clip: Element, attrs?: Record<string, number>): Element;
}

function makeKit(svg: SVGSVGElement, w: Writer, prefix: string): Kit {
  const doc = svg.ownerDocument;
  const K = [...svg.children];
  let n = 0;
  let defs: Element | null = null;
  const make = (tag: string, attrs: Record<string, string | number>) => {
    const e = doc.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, String(attrs[k]));
    return e;
  };
  const a = (el: Element, name: string, value: string | number | null) => w.attr(el, name, value === null ? null : String(value));
  return {
    K,
    a,
    vis: (el, on) => a(el, 'display', on ? null : 'none'),
    op: (el, v) => a(el, 'opacity', v >= 0.999 ? null : f3(Math.max(0, v))),
    tf: (el, value) => a(el, 'transform', value),
    fx(tag, attrs, before = null, parent = null, shown = false) {
      const e = make(tag, attrs);
      if (!shown) e.setAttribute('display', 'none');
      if (before) before.parentNode!.insertBefore(e, before);
      else (parent ?? svg).appendChild(e);
      return e;
    },
    clip() {
      if (!defs) svg.insertBefore((defs = make('defs', {})), svg.firstChild);
      const cp = make('clipPath', { id: `${prefix}${n++}` });
      defs.appendChild(cp);
      return cp;
    },
    clipRect: (cp, attrs = { x: 0, y: 0, width: 0, height: 0 }) => cp.appendChild(make('rect', attrs)),
  };
}

export interface Story {
  /** Its length in seconds. */
  readonly dur: number;
  /** Draws time t, 0 < t < dur; writes every value it uses on every call. */
  draw(t: number): void;
}
type StoryMaker = (c: Kit) => Story;

/* Agent Blueprint: the job leaves the filled end, goes back round the dashed loop past the record, and runs the line
   through the four stations into the end again. */
const agentBlueprint: StoryMaker = (c) => {
  const { K } = c;
  const empty = c.fx('rect', { x: 85.5, y: 7.5, width: 9, height: 9, fill: WHITE, ...SW }, K[9]);
  const job = c.fx('rect', { x: -5.125, y: -5.125, width: 10.25, height: 10.25, fill: INK });
  const lap = [[90, 12], [90, 32.5], [7, 32.5], [7, 12]];
  return {
    dur: 1.3,
    draw(t) {
      c.vis(K[8], false);
      c.vis(empty, true);
      c.vis(job, true);
      const s = t < 1.05 ? 1 - 0.5 * OUT(pr(t, 0, 0.2)) : 0.5 + 0.5 * OUT(pr(t, 1.05, 0.25));
      const p = t < 0.66 ? along(lap, steady(t - 0.12, 0.5, 0.15)) : mix([7, 12], [90, 12], IO(pr(t, 0.66, 0.44)));
      c.tf(job, `translate(${f3(p[0])} ${f3(p[1])}) scale(${f3(s)})`);
    },
  };
};

/* Agent Triforge: a task leaves the filled start, splits into the three lanes, passes both checks on each, joins and
   becomes the result in the merge square. */
const agentTriforge: StoryMaker = (c) => {
  const { K } = c;
  const res = K[9];
  const dots = [20, 6.5, 33.5].map((lane) => ({ lane, el: c.fx('rect', { x: -2, y: -2, width: 4, height: 4, fill: INK }) }));
  const L = 111;
  const pos = (d: number, lane: number): [number, number] => {
    if (d < 12) return [6 + d, 20];
    d -= 12;
    if (d < 13.5) return [18, 20 + (lane - 20) * (d / 13.5)];
    d -= 13.5;
    if (d < 60) return [18 + d, lane];
    d -= 60;
    if (d < 13.5) return [78, lane + (20 - lane) * (d / 13.5)];
    d -= 13.5;
    return [78 + Math.min(d, 12), 20];
  };
  return {
    dur: 1.25,
    draw(t) {
      const r = 1 - IO(pr(t, 0, 0.2));
      c.vis(res, r > 0.001);
      c.tf(res, `translate(90 20) scale(${f3(Math.max(r, 0.001))}) translate(-90 -20)`);
      const d = L * steady(t - 0.15, 1.1, 0.25);
      for (const { lane, el } of dots) {
        c.vis(el, lane !== 20 ? d > 12 && d < L - 12 : true);
        const p = pos(d, lane);
        c.tf(el, `translate(${f3(p[0])} ${f3(p[1])})`);
      }
    },
  };
};

/* PM Operating System: the board pulls one step from the right. The shipped card leaves, the card in progress moves
   into the last column and fills, the next two cards move on across the now line, and a new card is drawn in the first
   column. */
const pmOperatingSystem: StoryMaker = (c) => {
  const { K } = c;
  const ship = c.fx('rect', { x: 76.5, y: 9.5, width: 16, height: 6, fill: INK, ...SW });
  const fill = c.fx('rect', { x: 76.5, y: 9.5, width: 16, height: 6, fill: INK }, K[10]);
  const slide = (t: number, el: Element, at: number, dx: number) => {
    const k = IO(pr(t, at, 0.5));
    c.tf(el, k < 1 ? `translate(${f3(-dx * (1 - k))} 0)` : null);
  };
  return {
    dur: 1.25,
    draw(t) {
      const ks = IO(pr(t, 0, 0.42));
      c.vis(ship, ks < 1);
      c.tf(ship, `translate(${f3(24 * ks)} 0)`);
      slide(t, K[10], 0.1, 24);
      c.a(K[10], 'fill', 'none');
      const kf = OUT(pr(t, 0.6, 0.25));
      c.vis(fill, kf > 0);
      c.tf(fill, `translate(76.5 0) scale(${f3(Math.max(kf, 0.001))} 1) translate(-76.5 0)`);
      slide(t, K[7], 0.2, 25);
      slide(t, K[5], 0.3, 24);
      const kn = IO(pr(t, 0.75, 0.45));
      c.a(K[2], 'stroke-dasharray', '44 44');
      c.a(K[2], 'stroke-dashoffset', f3(44 * (1 - kn)));
    },
  };
};

/* Creative Health: the creatives clear, then leave the crossing one after another for their quadrants; the last lands
   top right in Scale and takes the fill. */
const creativeHealth: StoryMaker = (c) => {
  const { K } = c;
  const centre = (el: Element) => [+el.getAttribute('x')! + +el.getAttribute('width')! / 2, +el.getAttribute('y')! + +el.getAttribute('height')! / 2];
  const order = [2, 7, 3, 8, 1, 9, 4, 6, 10];
  let at = 0.22;
  const items = order.map((i, k) => {
    const it = { el: K[i], c: centre(K[i]), at };
    at += 0.07 - 0.0045 * k;
    return it;
  });
  const accAt = at;
  const acc = K[5];
  const accC = centre(acc);
  const carrier = c.fx('rect', { x: -2, y: -2, width: 4, height: 4, fill: WHITE, ...SW });
  const solid = c.fx('rect', { x: -3.625, y: -3.625, width: 7.25, height: 7.25, fill: INK });
  const X = [48, 20];
  const land = accAt + 0.42;
  const out = (el: Element, cc: number[], ex: number) => {
    const dx = cc[0] - X[0];
    const dy = cc[1] - X[1];
    const n = Math.hypot(dx, dy) || 1;
    c.op(el, 1 - ex);
    c.vis(el, ex < 1);
    c.tf(el, ex > 0 ? `translate(${f3((dx / n) * 1.5 * ex)} ${f3((dy / n) * 1.5 * ex)})` : null);
  };
  return {
    dur: land + 0.22,
    draw(t) {
      const ex = OUT(pr(t, 0, 0.16));
      for (const it of items) {
        if (t < it.at) out(it.el, it.c, ex);
        else {
          const k = OUT(pr(t, it.at, 0.45));
          c.vis(it.el, true);
          c.op(it.el, OUT(pr(t, it.at, 0.08)));
          c.tf(it.el, k < 1 ? `translate(${f3((X[0] - it.c[0]) * (1 - k))} ${f3((X[1] - it.c[1]) * (1 - k))})` : null);
        }
      }
      if (t < 0.16) out(acc, accC, ex);
      else c.vis(acc, false);
      const ka = IO(pr(t, accAt, 0.42));
      c.vis(carrier, t >= accAt && t < land);
      c.op(carrier, OUT(pr(t, accAt, 0.12)));
      c.tf(carrier, `translate(${f3(mixN(X[0], accC[0], ka))} ${f3(mixN(X[1], accC[1], ka))})`);
      const g = OUT(pr(t, land, 0.2));
      c.vis(solid, t >= land);
      c.tf(solid, `translate(${f3(accC[0])} ${f3(accC[1])}) scale(${f3(5.25 / 7.25 + (1 - 5.25 / 7.25) * g)})`);
    },
  };
};

/* Campaign Health: spend and budget clear from the left and draw again day by day; at the cut the filled marker
   carries the budget down, and spend draws on under the new budget. */
const campaignHealth: StoryMaker = (c) => {
  const { K } = c;
  const [budget, spend, raise, acc] = [K[1], K[2], K[3], K[4]];
  const cs = c.clip();
  const rs = c.clipRect(cs);
  const cb = c.clip();
  const rb1 = c.clipRect(cb);
  const rb2 = c.clipRect(cb);
  const CUT = 61.7;
  const rect = (r: Element, x0: number, x1: number, y0: number, y1: number) => {
    c.a(r, 'x', f3(x0));
    c.a(r, 'width', f3(Math.max(0, x1 - x0)));
    c.a(r, 'y', f3(y0));
    c.a(r, 'height', f3(Math.max(0, y1 - y0)));
  };
  return {
    dur: 1.4,
    draw(t) {
      c.a(budget, 'clip-path', `url(#${cb.id})`);
      c.a(spend, 'clip-path', `url(#${cs.id})`);
      if (t < 0.25) {
        const a = -1 + 98 * IO(pr(t, 0, 0.25));
        rect(rs, a, 97, -1, 41);
        rect(rb1, a, 97, -1, 41);
        rect(rb2, 0, 0, 0, 0);
        const fade = (x: number) => 1 - clamp01((a - (x - 2)) / 4);
        c.op(raise, fade(32));
        c.tf(raise, null);
        c.vis(raise, true);
        c.op(acc, fade(61));
        c.tf(acc, null);
        c.vis(acc, true);
        return;
      }
      let pen;
      if (t < 0.85) pen = CUT * steady(t - 0.3, 0.55, 0.15);
      else if (t < 1.05) pen = CUT;
      else pen = CUT + (96 - CUT) * steady(t - 1.05, 0.33, 0.1);
      const drop = IO(pr(t, 0.82, 0.25));
      const my = mixN(9.5, 22, drop);
      rect(rs, -1, pen, -1, 41);
      rect(rb1, -1, Math.min(pen, 60.3), -1, 41);
      rect(rb2, 60.3, pen, -1, drop >= 1 ? 41 : my + 1);
      const kr = OUT(clamp01((pen - 32) / 5));
      c.vis(raise, kr > 0);
      c.op(raise, kr);
      c.tf(raise, `translate(32 9.5) scale(${f3(0.6 + 0.4 * kr)}) translate(-32 -9.5)`);
      c.vis(acc, t >= 0.82);
      c.op(acc, OUT(pr(t, 0.82, 0.08)));
      c.tf(acc, `translate(0 ${f3(my - 22)})`);
    },
  };
};

/* Geo Health: the markets go back into the axis and grow out again, top to bottom; the top market grows longest,
   crosses both range lines and takes the fill. */
const geoHealth: StoryMaker = (c) => {
  const { K } = c;
  const bars = [
    { el: K[2], w: 76, y: 4.5 },
    { el: K[3], w: 60, y: 13.5 },
    { el: K[4], w: 36, y: 22.5 },
    { el: K[5], w: 24, y: 31.5 },
  ].map((b) => {
    const cp = c.clip();
    return {
      ...b,
      cp,
      r: c.clipRect(cp, { x: 1, y: 0, width: 0, height: 40 }),
      cap: c.fx('path', { d: `M0 ${b.y - 0.625}V${b.y + 3.625}`, fill: 'none', ...SW }),
    };
  });
  const fill = c.fx('rect', { x: 2.5, y: 4.5, width: 76, height: 3, fill: INK }, K[3]);
  const TOP_AT = 0.3;
  const TOP_D = 0.78;
  let tc = TOP_AT;
  while (tc < TOP_AT + TOP_D && 76 * IO(pr(tc, TOP_AT, TOP_D)) < 69) tc += 0.002;
  const starts = [TOP_AT, 0.34, 0.4, 0.45];
  const len = (b: { w: number }, i: number, t: number) => {
    if (t < 0.22) return b.w * (1 - IO(pr(t, 0, 0.22)));
    return i === 0 ? b.w * IO(pr(t, TOP_AT, TOP_D)) : b.w * OUT(pr(t, starts[i], 0.55));
  };
  return {
    dur: Math.max(TOP_AT + TOP_D, tc + 0.25),
    draw(t) {
      bars.forEach((b, i) => {
        const l = len(b, i, t);
        const on = l > 0.4;
        const edge = 2.5 + l;
        c.vis(b.el, on);
        c.a(b.el, 'clip-path', `url(#${b.cp.id})`);
        c.a(b.r, 'width', f3(Math.max(0, edge - 0.625 - 1)));
        c.vis(b.cap, on);
        c.tf(b.cap, `translate(${f3(edge)} 0)`);
        if (i === 0) {
          c.a(b.el, 'fill', t < 0.22 ? null : WHITE);
          const kf = OUT(pr(t, tc, 0.25));
          const fl = t < 0.22 ? 0 : Math.min(l, 76 * kf);
          c.vis(fill, fl > 0.2);
          c.tf(fill, `translate(2.5 0) scale(${f3(Math.max(fl, 0.2) / 76)} 1) translate(-2.5 0)`);
        }
      });
    },
  };
};

/* Concept Sandbox: the spec and the screen clear; the four note lines lift into the spec (the first becomes its
   title, the next two its ticked rows, the last its footer); the screen is drawn, and a copy of the footer travels on
   and opens into the button. */
const conceptSandbox: StoryMaker = (c) => {
  const { K } = c;
  const src = [[6, 16, 13.5], [8, 19, 18.5], [6, 14, 23.5], [8, 17, 28]];
  const dst = [[39, 52, 8.5], [46, 55, 16], [46, 53, 24], [39, 49, 31]];
  const at = [0.22, 0.29, 0.35, 0.4];
  const TRIP = 0.45;
  const line = () => {
    const g = c.fx('g', {});
    const p = c.fx('path', { d: 'M0 0H20', fill: 'none', ...SW }, null, g, true);
    const cp = c.clip();
    const r = c.clipRect(cp, { x: 0, y: -1, width: 0, height: 2 });
    p.setAttribute('clip-path', `url(#${cp.id})`);
    return { g, r };
  };
  const copies = src.map(line);
  const foot = line();
  const title = c.fx('rect', { x: 39, y: 7, width: 13, height: 3, fill: INK });
  const button = c.fx('rect', { x: 72.875, y: 24.375, width: 9.25, height: 5.25, fill: INK });
  const place = (l: { g: Element; r: Element }, x: number, y: number, w: number, on: boolean) => {
    c.vis(l.g, on);
    c.tf(l.g, `translate(${f3(x)} ${f3(y)})`);
    c.a(l.r, 'width', f3(w));
  };
  const arrowClip = c.clip();
  const arrowR = c.clipRect(arrowClip, { x: 23, y: 16, width: 11, height: 8 });
  const FOOT_AT = 0.95;
  const FOOT_D = 0.38;
  const BTN = FOOT_AT + FOOT_D;
  return {
    dur: BTN + 0.17,
    draw(t) {
      const ex = OUT(pr(t, 0, 0.18));
      const ka = t < 0.3 ? 1 : OUT(pr(t, 0.62, 0.22));
      c.op(K[2], t < 0.3 ? 1 - ex : 1);
      c.vis(K[2], t < 0.3 ? ex < 1 : ka > 0);
      c.a(K[2], 'clip-path', `url(#${arrowClip.id})`);
      c.a(arrowR, 'width', f3(11 * ka));
      for (const i of [4, 7, 13]) {
        c.op(K[i], 1 - ex);
        c.vis(K[i], ex < 1);
      }
      copies.forEach((l, i) => {
        const k = IO(pr(t, at[i], TRIP));
        const [a0, a1, ay] = src[i];
        const [b0, b1, by] = dst[i];
        place(l, mixN(a0, b0, k), mixN(ay, by, k), mixN(a1 - a0, b1 - b0, k), t >= at[i] && !(i === 0 && k >= 1));
      });
      const land0 = at[0] + TRIP;
      const g = OUT(pr(t, land0, 0.18));
      c.vis(title, t >= land0);
      c.tf(title, `translate(0 8.5) scale(1 ${f3(1.25 / 3 + (1 - 1.25 / 3) * g)}) translate(0 -8.5)`);
      for (const [i, j] of [[5, 1], [6, 2]]) {
        const k = t < 0.3 ? 1 - ex : OUT(pr(t, at[j] + TRIP - 0.05, 0.15));
        c.op(K[i], k);
        c.vis(K[i], k > 0);
      }
      const draw = (el: Element, L: number, a: number, d: number) => {
        const k = t < 0.3 ? 1 - ex : IO(pr(t, a, d));
        if (t < 0.3) {
          c.op(el, k);
          c.vis(el, k > 0);
          c.a(el, 'stroke-dasharray', null);
          c.a(el, 'stroke-dashoffset', null);
        } else {
          c.op(el, 1);
          c.vis(el, k > 0);
          c.a(el, 'stroke-dasharray', `${L} ${L}`);
          c.a(el, 'stroke-dashoffset', f3(L * (1 - k)));
        }
      };
      draw(K[10], 23, 0.85, 0.2);
      draw(K[11], 28, 0.92, 0.2);
      draw(K[12], 26, 0.97, 0.2);
      const kf = IO(pr(t, FOOT_AT, FOOT_D));
      place(foot, mixN(39, 73.5, kf), mixN(31, 27, kf), mixN(10, 8, kf), t >= FOOT_AT && t < BTN);
      const gb = OUT(pr(t, BTN, 0.17));
      c.vis(button, t >= BTN);
      c.tf(button, `translate(0 27) scale(1 ${f3(1.25 / 5.25 + (1 - 1.25 / 5.25) * gb)}) translate(0 -27)`);
    },
  };
};

/* pMax Performance Pack: the report empties and the level drops; three runs leave the sources for BigQuery and each
   lifts the level a third; one run leaves along the arrow, and the report fills again. */
const pmaxPerformancePack: StoryMaker = (c) => {
  const { K } = c;
  const report = K[8];
  const fill = c.fx('rect', { x: 78.5, y: 8.5, width: 7, height: 4, fill: INK }, K[9]);
  const runs = [[14, 0.2], [26, 0.26], [20, 0.31]].map(([y, at]) => ({ y, at, el: c.fx('rect', { x: -1.5, y: -1.5, width: 3, height: 3, fill: INK }, K[4]) }));
  const outRun = c.fx('rect', { x: -1.5, y: -1.5, width: 3, height: 3, fill: INK }, K[4]);
  const arrive = [0.6, 0.66, 0.71];
  return {
    dur: 1.3,
    draw(t) {
      const kr = t < 0.5 ? 1 - IO(pr(t, 0, 0.22)) : OUT(pr(t, 1.02, 0.26));
      c.a(report, 'fill', WHITE);
      c.vis(fill, kr > 0.001);
      c.tf(fill, `translate(78.5 0) scale(${f3(Math.max(kr, 0.001))} 1) translate(-78.5 0)`);
      let lvl = 11.5 * IO(pr(t, 0, 0.22));
      for (const a of arrive) lvl -= (11.5 / 3) * OUT(pr(t, a, 0.25));
      c.tf(K[5], Math.abs(lvl) > 0.0005 ? `translate(0 ${f3(lvl)})` : null);
      for (const r of runs) {
        const k = IO(pr(t, r.at, 0.42));
        c.vis(r.el, t > r.at && k < 1);
        c.op(r.el, OUT(pr(t, r.at, 0.06)));
        c.tf(r.el, `translate(${f3(mixN(8, 47, k))} ${r.y})`);
      }
      const ko = IO(pr(t, 0.78, 0.26));
      c.vis(outRun, t > 0.78 && ko < 1);
      c.op(outRun, 1 - pr(t, 0.98, 0.06));
      c.tf(outRun, `translate(${f3(mixN(64, 74, ko))} 20)`);
    },
  };
};

/* Awesome Agents & Apps: the three frameworks' results clear; the entry sends its eval run out to the three framework
   tiles side by side, and each writes its results where the run lands. */
const awesomeAgentsAndApps: StoryMaker = (c) => {
  const { K } = c;
  const tiles = [
    { sq: K[3], lines: K[4], slot: [55.5, 8], rows: [[63, 86, 9.5], [63, 79, 13.5]], at: 0.3 },
    { sq: K[6], lines: K[7], slot: [6.5, 26], rows: [[14, 37, 27.5], [14, 30, 31.5]], at: 0.35 },
    { sq: K[9], lines: K[10], slot: [55.5, 26], rows: [[63, 86, 27.5], [63, 79, 31.5]], at: 0.39 },
  ].map((tl) => ({
    ...tl,
    copy: c.fx('rect', { x: 0, y: 0, width: 3.5, height: 3.5, fill: INK }),
    rowEls: tl.rows.map(([x0, x1, y]) => {
      const p = c.fx('path', { d: `M${x0} ${y}H${x1}`, fill: 'none', ...SW }, tl.lines);
      const cp = c.clip();
      const r = c.clipRect(cp, { x: x0, y: y - 1, width: 0, height: 2 });
      p.setAttribute('clip-path', `url(#${cp.id})`);
      return { p, r, len: x1 - x0 };
    }),
  }));
  const HOME = [38.5, 9.75];
  const TRIP = 0.45;
  return {
    dur: 0.39 + TRIP + 0.04 + 0.25,
    draw(t) {
      const ex = IO(pr(t, 0, 0.22));
      const fade = OUT(pr(t, 0, 0.15));
      for (const tl of tiles) {
        c.vis(tl.sq, false);
        c.vis(tl.lines, false);
        const land = tl.at + TRIP;
        tl.rowEls.forEach((row, j) => {
          const k = t < land - 0.1 ? 1 - ex : OUT(pr(t, land - 0.02 + 0.06 * j, 0.25));
          c.vis(row.p, row.len * k > 0.3);
          c.a(row.r, 'width', f3(row.len * k));
        });
        if (t < tl.at) {
          c.vis(tl.copy, fade < 1);
          c.op(tl.copy, 1 - fade);
          c.tf(tl.copy, `translate(${tl.slot[0]} ${tl.slot[1]})`);
        } else {
          const k = IO(pr(t, tl.at, TRIP));
          c.vis(tl.copy, true);
          c.op(tl.copy, 1);
          c.tf(tl.copy, `translate(${f3(mixN(HOME[0], tl.slot[0], k))} ${f3(mixN(HOME[1], tl.slot[1], k))})`);
        }
      }
    },
  };
};

/* My System: the routes and the card's lines clear; a message leaves the phone along the dashed link into the agent,
   and the agent sends the work out along both routes; the card writes its lines. */
const mySystem: StoryMaker = (c) => {
  const { K } = c;
  const routes = [
    { el: c.fx('path', { d: 'M56.5 18H64.5V10H74.5', fill: 'none', ...SW }, K[3]), L: 26, at: 0.5 },
    { el: c.fx('path', { d: 'M56.5 22H67V30.5H75.5', fill: 'none', ...SW }, K[3]), L: 27.5, at: 0.54 },
  ];
  const rows = [[77.5, 86, 8.5], [77.5, 83, 11.5]].map(([x0, x1, y], j) => {
    const p = c.fx('path', { d: `M${x0} ${y}H${x1}`, fill: 'none', ...SW }, K[8]);
    const cp = c.clip();
    const r = c.clipRect(cp, { x: x0, y: y - 1, width: 0, height: 2 });
    p.setAttribute('clip-path', `url(#${cp.id})`);
    return { p, r, len: x1 - x0, at: 0.9 + 0.05 * j };
  });
  const msg = c.fx('rect', { x: -1.5, y: -1.5, width: 3, height: 3, fill: INK });
  return {
    dur: 1.2,
    draw(t) {
      c.vis(K[2], false);
      c.vis(K[7], false);
      const er = IO(pr(t, 0, 0.22));
      for (const r of routes) {
        c.vis(r.el, true);
        c.a(r.el, 'stroke-dasharray', `${r.L} ${r.L}`);
        c.a(r.el, 'stroke-dashoffset', t < r.at ? f3(-r.L * er) : f3(r.L * (1 - IO(pr(t, r.at, 0.4)))));
      }
      const ec = 1 - OUT(pr(t, 0, 0.18));
      for (const row of rows) {
        const k = t < row.at ? ec : OUT(pr(t, row.at, 0.22));
        c.vis(row.p, row.len * k > 0.3);
        c.a(row.r, 'width', f3(row.len * k));
      }
      const km = IO(pr(t, 0.12, 0.36));
      c.vis(msg, t > 0.12 && t < 0.48);
      c.op(msg, OUT(pr(t, 0.12, 0.05)));
      c.tf(msg, `translate(${f3(mixN(13, 38, km))} 20)`);
    },
  };
};

export const ROW_STORIES: Record<string, StoryMaker> = {
  'agent-blueprint': agentBlueprint,
  'agent-triforge': agentTriforge,
  'pm-operating-system': pmOperatingSystem,
  'creative-health': creativeHealth,
  'campaign-health': campaignHealth,
  'geo-health': geoHealth,
  'concept-sandbox': conceptSandbox,
  'pmax-performance-pack': pmaxPerformancePack,
  'awesome-agents-and-apps': awesomeAgentsAndApps,
  'my-system': mySystem,
};

/** One row drawing: its story, built the first time it plays, and the still it rests on. */
export class RowDrawing {
  startAt: number | null = null;
  played = false;
  private story: Story | null = null;
  private w = createWriter();
  private rest = true;
  constructor(
    readonly svg: SVGSVGElement,
    readonly slug: string,
  ) {}
  /** Builds the story (what it adds to the drawing stays hidden at rest). */
  build(): Story {
    this.story ??= ROW_STORIES[this.slug](makeKit(this.svg, this.w, `pj-row-${this.slug}-c`));
    return this.story;
  }
  /** Its length, rounded up to the hundredth, so a time written with two decimals reaches the end. */
  get dur(): number {
    return Math.ceil(this.build().dur * 100 - 1e-6) / 100;
  }
  /** Draws story time t; at or before 0 and at or after its end, the markup. */
  frame(t: number) {
    if (t <= 0 || t >= this.dur) {
      if (!this.rest) this.w.restore();
      this.rest = true;
      return;
    }
    this.build().draw(t);
    this.rest = false;
  }
  render(T: number) {
    this.frame(this.startAt === null ? 0 : T - this.startAt);
  }
  busy(T: number): boolean {
    return this.startAt !== null && !!this.story && T - this.startAt < this.dur;
  }
  /** Starts the story at time T. */
  start(T: number) {
    this.build();
    this.startAt = T;
    this.played = true;
  }
}

/** The mouse that may replay a row: one that hovers, as the site's hover gate says (ruling 170a). */
export const MOUSE = '(any-hover: hover) and (any-pointer: fine)';
/** How long the mouse rests on a row before its drawing plays again. */
export const REST = 0.2;
/** The wave's gaps: 60 ms, then 52, 44, 36 and 30 from there on. */
export const waveGap = (k: number) => Math.max(0.03, 0.06 - 0.008 * k);

export interface RowsOptions {
  win?: Window;
  clock?: Clock;
}

export interface RowsHandle {
  readonly drawings: RowDrawing[];
  /** The rows' shared time, in seconds; it moves only while a story plays. */
  readonly time: number;
}

export function mountProjectRows(doc: Document = document, options: RowsOptions = {}): RowsHandle | null {
  const svgs = [...doc.querySelectorAll<SVGSVGElement>('svg[data-row-drawing]')].filter((svg) => ROW_STORIES[svg.getAttribute('data-row-drawing') ?? '']);
  if (!svgs.length) return null;
  const win = (options.win ?? doc.defaultView) as Window & typeof globalThis;
  const clock = options.clock ?? sharedClock(win);
  const root = doc.documentElement;
  const reduce = win.matchMedia(REDUCED);
  const mouse = win.matchMedia(MOUSE);
  const drawings = svgs.map((svg) => new RowDrawing(svg, svg.getAttribute('data-row-drawing')!));
  let T = 0;
  let running = false;

  const renderAll = () => {
    for (const d of drawings) d.render(T);
  };
  const tick = (dt: number) => {
    T += dt;
    renderAll();
    if (!drawings.some((d) => d.busy(T))) {
      running = false;
      clock.remove(tick);
    }
  };
  const kick = () => {
    if (running || reduce.matches) return;
    running = true;
    clock.add(tick);
  };

  // the wave: rows that start together play in reading order, the gaps closing
  let lastStart = -Infinity;
  let burst = 0;
  const startWave = (items: RowDrawing[]) => {
    items.sort((a, b) => (a.svg.compareDocumentPosition(b.svg) & win.Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    for (const d of items) {
      if (T - lastStart > 0.3) {
        burst = 0;
        lastStart = T;
      } else lastStart = Math.max(T, lastStart + waveGap(burst++));
      d.start(lastStart);
    }
  };

  // a jump through the index: from the row's event until the scroll ends (or the jump's time runs out)
  const ratio = new Map<RowDrawing, number>();
  const passing = new Set<RowDrawing>();
  let jump: { to: RowDrawing | undefined; y: number } | null = null;
  let jumpTimer: ReturnType<typeof setTimeout> | undefined;
  const endJump = () => {
    if (!jump) return;
    jump = null;
    clearTimeout(jumpTimer);
    passing.clear();
    for (const d of drawings) if (!d.played && (ratio.get(d) ?? 0) >= 0.99) waiting.add(d);
    later();
  };
  doc.addEventListener('rows:jump', (event) => {
    const item = event.target as Element;
    const ms = (event as CustomEvent<{ ms?: number }>).detail?.ms ?? 1200;
    jump = { to: drawings.find((d) => item.contains(d.svg)), y: win.scrollY };
    passing.clear();
    clearTimeout(jumpTimer);
    jumpTimer = setTimeout(endJump, ms);
  });
  // the scroll's end, a frame later, so the observer has reported where the page came to rest
  // (a scrollend left from a scroll before the jump, with the page not yet moved, ends nothing: Fable, round 24)
  // only a scrollend during a jump, once the page has moved, ends it; and only that jump, if it is still the one going
  // (Astra, round 25: a wheel's scrollend just before the jump queued an end that cut the next jump short)
  win.addEventListener('scrollend', () => {
    const j = jump;
    if (!j || win.scrollY === j.y) return;
    win.requestAnimationFrame(() => win.requestAnimationFrame(() => jump === j && endJump()));
  });

  // scroll-in: a row plays once, the first time its whole drawing is on screen
  let armed = false;
  const waiting = new Set<RowDrawing>();
  let queued = false;
  // rows that arrive in the same moment are one wave, whatever order their entries come in
  const later = () => {
    if (queued) return;
    queued = true;
    queueMicrotask(() => {
      queued = false;
      flush();
    });
  };
  const flush = () => {
    // a hidden tab starts nothing; the rows wait for it to be shown (Neon, round 25)
    if (!armed || reduce.matches || doc.hidden) return;
    const items = [...waiting].filter((d) => !d.played);
    waiting.clear();
    if (!items.length) return;
    startWave(items);
    kick();
  };
  if (typeof win.IntersectionObserver === 'function') {
    // what is on screen is measured below the sticky header, which covers the top of it (Sol, round 26)
    const io = observeBelowHeader(
      doc,
      win,
      (entries: IntersectionObserverEntry[]) => {
        for (const e of entries) {
          const d = drawings.find((x) => x.svg === e.target);
          if (!d) continue;
          ratio.set(d, e.isIntersecting ? e.intersectionRatio : 0);
          // during a jump through the index a row waits; one the page passes (seen, then gone again) is skipped and
          // stays still; one still on screen when the jump ends plays as usual
          if (jump && d !== jump.to && !d.played) {
            if (e.isIntersecting) passing.add(d);
            else if (passing.has(d)) d.played = true;
            waiting.delete(d);
            continue;
          }
          if (!d.played && e.isIntersecting && e.intersectionRatio >= 0.99) waiting.add(d);
          else waiting.delete(d);
          // a story stops off screen: a drawing that leaves the screen mid-story goes back to its still
          // (cut by the screen's edge counts as gone: a row plays whole or not at all; Sol, round 25: at the very edge
          // a browser reports a drawing with nothing on screen as intersecting)
          if ((!e.isIntersecting || e.intersectionRatio < 0.99) && d.busy(T)) {
            // cut before its middle, it was not seen: it plays again when it comes back (Fable, round 24)
            if (T - d.startAt! < d.dur / 2) d.played = false;
            d.startAt = null;
            d.render(T);
          }
        }
        later();
      },
      // 0.99 as well as 1: the line a row plays and stops at has to be one the observer reports crossing (Astra, round 31:
      // a report of 0.992 counted as whole, and nothing more came as the drawing went on out to a third)
      { threshold: [0, 0.99, 1] },
    );
    for (const d of drawings) io.observe(d.svg);
  }
  // armed after the fonts and a frame, as mountScene starts a scene, so the first paint has already happened
  let arming = false;
  const arm = () => {
    if (armed || arming || reduce.matches) return;
    arming = true;
    (doc.fonts?.ready ?? Promise.resolve()).then(() =>
      win.requestAnimationFrame(() => {
        arming = false;
        armed = true;
        flush();
      }),
    );
  };
  arm();

  // the mouse resting on a row replays its drawing, never one that is playing
  for (const d of drawings) {
    const line = d.svg.closest('[data-row-line]');
    if (!line) continue;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const drop = () => clearTimeout(timer);
    line.addEventListener('pointerenter', (event) => {
      if ((event as PointerEvent).pointerType !== 'mouse' || !mouse.matches || root.hasAttribute('data-touch') || reduce.matches) return;
      drop();
      timer = setTimeout(() => {
        if (root.hasAttribute('data-touch') || reduce.matches || !armed || d.busy(T)) return;
        // never unseen or cut: not in a hidden tab, and only with the whole drawing on screen, as the wave plays it
        if (doc.hidden || (typeof win.IntersectionObserver === 'function' && (ratio.get(d) ?? 0) < 0.99)) return;
        d.start(T);
        renderAll();
        kick();
      }, REST * 1000);
    });
    line.addEventListener('pointerleave', drop);
    line.addEventListener('pointerdown', (event) => (event as PointerEvent).pointerType !== 'mouse' && drop());
  }

  // reduced motion switched on partway, or the page printed mid-story: every drawing back on its still at once
  const still = () => {
    for (const d of drawings) d.startAt = null;
    renderAll();
    running = false;
    clock.remove(tick);
  };
  // switched off again: the rows that came on screen meanwhile, whole and unplayed, play now (Fable, round 26)
  reduce.addEventListener?.('change', () => {
    if (reduce.matches) return still();
    if (!armed) return arm();
    for (const d of drawings) if (!d.played && (ratio.get(d) ?? 0) >= 0.99) waiting.add(d);
    later();
  });
  win.addEventListener('beforeprint', still);
  // a story stops in a hidden tab: a tab hidden mid-story shows the stills when it comes back, and asks for no frame
  doc.addEventListener('visibilitychange', () => {
    if (doc.hidden) {
      // a story cut before its middle by the tab going away plays again when it is seen (Fable, round 25)
      for (const d of drawings) if (d.busy(T) && T - d.startAt! < d.dur / 2) d.played = false;
      return still();
    }
    // shown again: the rows whole on screen that have not played yet play now
    for (const d of drawings) if (!d.played && (ratio.get(d) ?? 0) >= 0.99) waiting.add(d);
    later();
  });

  return {
    drawings,
    get time() {
      return T;
    },
  };
}
