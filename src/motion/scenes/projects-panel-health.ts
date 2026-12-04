/**
 * The open panels' loops for the three Health demos, ported from the approved round 6 prototypes (the design
 * workspace's research/projects/panel-round6/d2/: notes.md has each story and timeline). The prototypes count their
 * time from the empty drawing and name the still's time (STILL); here loop time 0 is that still, so a loop starts on
 * the drawing's markup, holds it, clears it, builds it again and comes back to it. Only transform and opacity move;
 * a clip's edge moves by its transform.
 */
import { prog, steady, type Writer } from '../scene';
import { about, IO, opacity, OUT, TRAVEL, when, type LoopMaker, type PanelLoop } from './projects-panel-kit';

/** A prototype's loop, `length` long with its still at `still`, played from the still. */
const fromStill = (length: number, still: number, frame: (t: number) => void): PanelLoop => ({
  length,
  frame: (t) => frame((t + still) % length),
});

/**
 * A filled marker's size (0 to 1) when it grows from its centre at `from` and shrinks back into it at `to`. It is drawn
 * solid at any size and hidden only once it is a speck, so it never passes through a pale tint.
 */
const marker = (t: number, from: number, to: number, grow = 0.2, shrink = 0.2) =>
  (t >= from ? OUT(prog(t, from, grow)) : 0) * (1 - OUT(prog(t, to, shrink)));
const SPECK = 0.12;
const markerOpacity = (w: Writer, el: Element, k: number) => opacity(w, el, k > SPECK ? 1 : 0);

const num = (el: Element, name: string) => Number(el.getAttribute(name));
const part = (svg: Element, name: string) => [...svg.querySelectorAll(`[data-part="${name}"]`)];

/**
 * Creative Health (8.4 s, still at 5.0). Each creative is scored at the crossing of the decision map and goes to the
 * quadrant its score gives it; the last one lands in Scale and takes the emerald.
 */
export const creativeHealth: LoopMaker = (svg, { w }) => {
  // the crossing; the order the scoring sends them out (one quadrant after another, near ones first); when each leaves:
  // once the one before is a square away, so the gaps shrink
  const CX = 146.5;
  const CY = 52.5;
  const ORDER = [2, 7, 4, 6, 1, 8, 3, 5, 0, 9];
  const STARTS = [0.3, 0.51, 0.7, 0.88, 1.06, 1.23, 1.38, 1.55, 1.69, 1.83];
  const EM = { go: 1.97, travel: 1.1 };
  const EXIT = 7.4;
  const inks = part(svg, 'ink');
  const [proxy] = part(svg, 'proxy');
  const [em] = part(svg, 'em');
  const items = ORDER.map((i, j) => {
    const el = inks[i];
    const c = [num(el, 'x') + num(el, 'width') / 2, num(el, 'y') + num(el, 'height') / 2];
    const dx = CX - c[0];
    const dy = CY - c[1];
    const len = Math.hypot(dx, dy) || 1;
    return { el, c, dx, dy, ux: -dx / len, uy: -dy / len, at: STARTS[j], travel: 0.8 - 0.035 * j + 0.003 * len };
  });
  const big = num(em, 'width');
  const ec = [num(em, 'x') + big / 2, num(em, 'y') + big / 2];
  const ratio = num(proxy, 'width') / big;
  const lands = EM.go + EM.travel;
  return fromStill(8.4, 5, (t) => {
    const out = OUT(prog(t, EXIT, 0.28));
    for (const it of items) {
      if (t < it.at) {
        opacity(w, it.el, 0);
        continue;
      }
      const m = TRAVEL(prog(t, it.at, it.travel));
      const s = 0.9 + 0.1 * OUT(prog(t, it.at, 0.3));
      const drift = 3 * out;
      opacity(w, it.el, OUT(prog(t, it.at, 0.16)) * (1 - out));
      w.attr(it.el, 'transform', about((1 - m) * it.dx + it.ux * drift, (1 - m) * it.dy + it.uy * drift, s, it.c[0], it.c[1]));
    }
    // the emerald creative: an ink square until it lands, then it fills from its centre out and grows on to its size,
    // full colour all the way; at the end it shrinks back into its centre, still full colour
    const edx = CX - ec[0];
    const edy = CY - ec[1];
    const gone = 1 - OUT(prog(t, EXIT + 0.2, 0.3));
    if (t < EM.go) {
      opacity(w, proxy, 0);
      opacity(w, em, 0);
      return;
    }
    const m = IO(prog(t, EM.go, EM.travel));
    const scale = 0.15 + 0.85 * OUT(prog(t, lands, 0.42));
    const covered = scale >= ratio;
    const grown = covered ? 1 + (1 / ratio - 1) * ((scale - ratio) / (1 - ratio)) : 1;
    opacity(w, proxy, OUT(prog(t, EM.go, 0.16)) * (covered ? 0 : 1) * gone);
    w.attr(proxy, 'transform', about((1 - m) * edx, (1 - m) * edy, (0.9 + 0.1 * OUT(prog(t, EM.go, 0.3))) * grown, ec[0], ec[1]));
    markerOpacity(w, em, t >= lands ? gone : 0);
    w.attr(em, 'transform', about(0, 0, Math.max(scale * gone, 0.001), ec[0], ec[1]));
  });
};

/**
 * Campaign Health (8.6 s, still at 5.5). Spend draws itself day by day against the budget in place on each date; at
 * the cut the emerald marker carries the budget down, the ink marker flags the day spend stays over it, and spend
 * settles back under. The pen and the tail that clears it are the edges of two clips.
 */
export const campaignHealth: LoopMaker = (svg, { w }) => {
  const X0 = 8;
  const X1 = 284;
  const CUT = 184.5;
  const TOP = 30.5;
  const BOTTOM = 62.5;
  const FLAG_X = 190;
  const FLAG_Y = 47;
  const EM = 8;
  const A = { at: 0.3, span: 2.0, ramp: 0.3 };
  const DROP = { arrive: 2.3, at: 2.42, span: 0.48 };
  const B = { at: 2.9, span: 1.0, ramp: 0.25 };
  const TAIL = { at: 7.2, span: 0.9, ramp: 0.3 };
  const [lead] = part(svg, 'lead');
  const [tail] = part(svg, 'tail');
  const [drop] = part(svg, 'drop');
  const [flag] = part(svg, 'flag');
  const [em] = part(svg, 'em');
  const end = X1 + 1;
  const pen = (t: number) => {
    if (t < A.at) return X0 - 1;
    if (t < A.at + A.span) return X0 + steady(t - A.at, A.span, A.ramp) * (CUT - X0);
    // waiting at the cut, the clip's edge rests on a whole pixel: on the half pixel it left a quarter-inked speck of the
    // lower budget's first pixel on screens under 2x (Fable, round 31)
    if (t < B.at) return CUT - 0.5;
    if (t < B.at + B.span) return CUT + steady(t - B.at, B.span, B.ramp) * (end - CUT);
    return X1 + 20;
  };
  const tailAt = (t: number) =>
    t < TAIL.at ? -40 : t < TAIL.at + TAIL.span ? X0 - 1 + steady(t - TAIL.at, TAIL.span, TAIL.ramp) * (end + 1 - X0) : X1 + 40;
  const flagAt = when((t) => pen(t) >= FLAG_X, B.at, B.at + B.span);
  const emGone = when((t) => tailAt(t) >= CUT - EM / 2, TAIL.at, TAIL.at + TAIL.span);
  const flagGone = when((t) => tailAt(t) >= FLAG_X - 3, TAIL.at, TAIL.at + TAIL.span);
  const fall = BOTTOM - TOP;
  const x = (v: number) => `translate(${Number(v.toFixed(3))} 0)`;
  return fromStill(8.6, 5.5, (t) => {
    w.attr(lead, 'transform', x(pen(t)));
    w.attr(tail, 'transform', x(tailAt(t)));
    const d = IO(prog(t, DROP.at, DROP.span));
    // before the drop its clip rests on a whole pixel above the line's start, not on the half pixel the line starts at
    // (Fable, round 31: a lone speck at the corner for 2.3 s of each loop)
    const dropY = t < DROP.at ? TOP - 0.5 : t >= DROP.at + DROP.span ? BOTTOM + 1 : TOP + d * fall;
    w.attr(drop, 'transform', `translate(0 ${Number(dropY.toFixed(3))})`);
    // the cut: the emerald marker grows on the corner and carries the budget down; both markers shrink into their
    // centres as the tail reaches them
    const k = marker(t, DROP.arrive, emGone);
    markerOpacity(w, em, k);
    w.attr(em, 'transform', about(0, -(1 - d) * fall, Math.max(k, 0.001), CUT, BOTTOM));
    // the day still over the new budget
    const f = marker(t, flagAt, flagGone);
    markerOpacity(w, flag, f);
    w.attr(flag, 'transform', about(0, 0, Math.max(f, 0.001), FLAG_X, FLAG_Y));
  });
};

/**
 * Geo Health (8.4 s, still at 5.3). Markets take their places against their target ranges; the top market, still
 * developing data, matures, crosses into the top range and flips to its verdict in emerald.
 */
export const geoHealth: LoopMaker = (svg, { w }) => {
  const AX = 12.5;
  const WIDTHS = [258, 220, 202, 150, 116, 84];
  const EARLY = 168;
  const FLIP_AT = 234;
  const STARTS = [0.3, 0.4, 0.49, 0.57, 0.64, 0.7];
  const GROW = 0.8;
  const FLIP = { solid: 2.2, at: 2.35, span: 0.8 };
  const EXIT = { at: 7.3, span: 0.45 };
  const bars = part(svg, 'bar').map((el) => ({ el, i: Number(el.getAttribute('data-i')) }));
  const [early] = part(svg, 'early');
  const [solid] = part(svg, 'solid');
  const [em] = part(svg, 'em');
  const [fill] = part(svg, 'fill');
  const W0 = WIDTHS[0];
  const topW = (t: number) =>
    t < FLIP.at ? OUT(prog(t, STARTS[0], GROW)) * EARLY : EARLY + IO(prog(t, FLIP.at, FLIP.span)) * (W0 - EARLY);
  const flips = when((t) => topW(t) >= FLIP_AT, FLIP.at, FLIP.at + FLIP.span);
  const size = (el: Element, s: number) => w.attr(el, 'transform', about(0, 0, Math.max(s, 0.001), AX, 0, 1));
  return fromStill(8.4, 5.3, (t) => {
    const back = 1 - IO(prog(t, EXIT.at, EXIT.span));
    // the bars draw back into the axis whole and solid, and go once they are gone
    const seen = t < EXIT.at + EXIT.span ? 1 : 0;
    for (const b of bars) {
      opacity(w, b.el, (t >= STARTS[b.i] ? 1 : 0) * seen);
      size(b.el, OUT(prog(t, STARTS[b.i], GROW)) * back);
    }
    const s = (topW(t) / W0) * back;
    const on = t >= STARTS[0] ? seen : 0;
    const firm = OUT(prog(t, FLIP.solid, 0.3));
    const verdict = t >= flips ? OUT(prog(t, flips, 0.3)) : 0;
    opacity(w, early, on * (1 - firm));
    // the ink outline stays under the emerald until the emerald is whole, so the fill never passes through a pale tint
    opacity(w, solid, on * firm * (verdict < 1 ? 1 : 0));
    // the verdict: the emerald fills the bar from the axis out
    opacity(w, em, on);
    w.attr(fill, 'transform', `translate(${Number((t < flips ? AX - 1 : AX + verdict * (s * W0 + 2)).toFixed(3))} 0)`);
    for (const el of [early, solid, em]) size(el, s);
  });
};

