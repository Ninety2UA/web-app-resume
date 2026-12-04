/**
 * The open panels' loops for Agent Blueprint, Agent Triforge and PM Operating System, ported from the approved round 6
 * prototypes (the design workspace's research/projects/panel-round6/d1/: notes.md has each story and timeline). Loop
 * time 0 is the still, the drawing's markup in drawings.ts; each loop ends on the same picture, so the seam never
 * shows. Only transform, opacity and dash offsets move.
 */
import { fixed, prog, steady } from '../scene';
import { ink, IO, lerp, MOVE, opacity, OUT, place, route, trace, type LoopMaker } from './projects-panel-kit';

const all = (svg: Element, selector: string) => [...svg.querySelectorAll(selector)];
const one = (svg: Element, selector: string) => svg.querySelector(selector)!;

/**
 * Agent Blueprint (9.4 s). The emerald square is the job, shipped on the end. The review sends it back round the
 * dashed loop, taking the record's notes as it passes; it starts again in the first square, fills each of the five
 * stations as it leaves it and lands on the end. The stations clear from the end back, and the record writes its lines.
 */
export const agentBlueprint: LoopMaker = (svg, kit) => {
  const { w } = kit;
  const LOOP = 9.4;
  const DEPART = 0.9;
  const SHRINK = 0.35;
  const LAP0 = 1.2;
  const LAP = 1.8;
  const HOP0 = 3.3;
  const HOP = 0.44;
  const DWELL = 0.12;
  const STOPS = [18.5, 64.5, 108.5, 152.5, 196.5, 240.5, 269.5];
  const hopAt = (i: number) => HOP0 + i * (HOP + DWELL);
  const ARRIVE = hopAt(5) + HOP;
  const GROW = 0.4;
  const WAVE = ARRIVE + 0.16;
  // the stations clear from the end back to the first, the gaps closing as the wave goes
  const CLEAR = [0.235, 0.185, 0.13, 0.07, 0];
  const FADE = 0.26;
  const WRITE = [WAVE + CLEAR[0] + 0.14, WAVE + CLEAR[0] + 0.3];
  const LINES = [6, 4];
  const lap = route([[269, 30.5], [269, 84.5], [18.5, 84.5], [18.5, 30.5]]);
  const RECORD = 54 + (269 - 46.5);
  const along = (t: number) => lap.length * steady(t - LAP0, LAP, 0.45);
  const job = one(svg, '[data-job]');
  const slot = one(svg, '[data-slot]');
  const fills = all(svg, '[data-fill]');
  const marks = all(svg, '[data-mark]');
  return {
    length: LOOP,
    frame(t) {
      const size = t < ARRIVE ? 14 - 6 * OUT(prog(t, DEPART, SHRINK)) : 8 + 6 * OUT(prog(t, ARRIVE, GROW));
      let x = 269.5;
      let y = 30.5;
      if (t >= DEPART && t < LAP0) x = 269.5 - 0.5 * OUT(prog(t, DEPART, SHRINK));
      else if (t >= LAP0 && t < LAP0 + LAP) [x, y] = lap.at(along(t));
      else if (t >= LAP0 + LAP && t < HOP0) x = 18.5;
      else if (t >= HOP0 && t < ARRIVE) {
        const i = Math.min(5, Math.floor((t - HOP0) / (HOP + DWELL)));
        x = lerp(STOPS[i], STOPS[i + 1], IO(prog(t, hopAt(i), HOP)));
      }
      place(w, job, x, y, size / 8);
      // the end's empty slot shows while the job is away
      opacity(w, slot, t >= DEPART && t < ARRIVE + GROW ? 1 : 0);
      // a station fills the moment the job leaves it (under the job), and drains to its centre after the landing
      fills.forEach((el, i) => {
        const k = i + 1;
        if (t < hopAt(k)) {
          opacity(w, el, 0);
          place(w, el, STOPS[k], 30.5);
          return;
        }
        const c = prog(t, WAVE + CLEAR[i], FADE);
        opacity(w, el, 1 - prog(c, 0.55, 0.45));
        place(w, el, STOPS[k], 30.5, 1 - 0.85 * OUT(c));
      });
      // the record: taken as the job passes through it, written again after the landing
      const taken = t >= LAP0 && (t >= LAP0 + LAP || along(t) >= RECORD);
      marks.forEach((el, i) => ink(kit, el, LINES[i], t < WRITE[0] ? (taken ? 0 : 1) : OUT(prog(t, WRITE[i], 0.3))));
    },
  };
};

/**
 * Agent Triforge (9.4 s). The emerald square is the task, waiting in the start; the lanes, ticks and result are the
 * last run's. Its trail follows it out, then the task draws the line, splits into three where the lanes part, runs to
 * the checks (ticked top to bottom) twice, joins, sinks into the square over the result growing under it, and the next
 * task slides in from outside the box.
 */
export const agentTriforge: LoopMaker = (svg, kit) => {
  const { w } = kit;
  const LOOP = 9.4;
  const TAIL0 = 1.2;
  const TAIL = 1.1;
  const LEAVE = 2.5;
  const FEED = [2.65, 0.45];
  const SPLIT = [3.1, 0.35];
  const RUNS: [number, number, number, number][] = [
    [3.45, 0.55, 52.5, 101.5],
    [4.55, 0.55, 101.5, 165.5],
    [5.65, 0.6, 165.5, 236.5],
  ];
  // top, middle, bottom: the gaps close a little as the turn goes down
  const TURN = [0, 0.11, 0.2];
  const TICKS = [4.05, 5.15];
  const DRAW = 0.26;
  const JOIN = [6.25, 0.35];
  const ONE = [6.6, 0.2];
  const OUTTO = [6.7, 0.45, 236.5, 269.5];
  const LAND = [7.15, 0.36];
  const NEXT = [7.55, 0.7];
  const LEN = { mid: 237.5, top: 252, bottom: 252 };
  const TICK = 7.83;
  const CHECKS = [112.5, 176.5];
  const UP = 34;
  const moves = (t: number, list: [number, number, number, number][]) => {
    let v = list[0][2];
    for (const [at, span, a, b] of list) {
      if (t < at) return v;
      v = t < at + span ? lerp(a, b, IO(prog(t, at, span))) : b;
    }
    return v;
  };
  const runX = (t: number) => moves(t, RUNS);
  // how far the outer parts have come along their own route
  const outer = (t: number) => {
    if (t < SPLIT[0]) return 0;
    if (t < RUNS[0][0]) return UP * IO(prog(t, SPLIT[0], SPLIT[1]));
    if (t < JOIN[0]) return UP + runX(t) - 52.5;
    return UP + 184 + UP * IO(prog(t, JOIN[0], JOIN[1]));
  };
  const jobX = (t: number) => {
    if (t >= NEXT[0]) return lerp(-8, 18.5, OUT(prog(t, NEXT[0], NEXT[1])));
    if (t < FEED[0] + FEED[1]) return lerp(18.5, 52.5, IO(prog(t, FEED[0], FEED[1])));
    if (t < OUTTO[0]) return runX(t);
    return lerp(OUTTO[2], OUTTO[3], IO(prog(t, OUTTO[0], OUTTO[1])));
  };
  const job = one(svg, '[data-job]');
  const start = one(svg, '[data-start]');
  const core = one(svg, '[data-core]');
  const parts = { top: one(svg, '[data-part="top"]'), bottom: one(svg, '[data-part="bottom"]') };
  const lines = { mid: one(svg, '[data-route="mid"]'), top: one(svg, '[data-route="top"]'), bottom: one(svg, '[data-route="bottom"]') };
  const ticks = all(svg, '[data-tick]').map((el) => {
    const [lane, check] = el.getAttribute('data-tick')!.split(' ').map(Number);
    const name = lane === 1 ? 'mid' : lane === 0 ? 'top' : 'bottom';
    return { el, lane, check, name, at: lane === 1 ? CHECKS[check] - 24.5 : UP + CHECKS[check] - 52.5 } as const;
  });
  return {
    length: LOOP,
    frame(t) {
      const built = t >= FEED[0];
      const p = MOVE(prog(t, TAIL0, TAIL));
      const x = jobX(t);
      const along = outer(t);
      for (const name of ['mid', 'top', 'bottom'] as const) {
        const len = LEN[name];
        if (t < TAIL0) trace(kit, lines[name], len, 0, len);
        else if (!built) trace(kit, lines[name], len, p * len, len);
        else trace(kit, lines[name], len, 0, name === 'mid' ? (t >= NEXT[0] ? len : x - 24.5) : along);
      }
      // the ticks go as the trail passes them, and are drawn again in turn
      for (const k of ticks) {
        if (t < TAIL0) ink(kit, k.el, TICK, 1);
        else if (t < TICKS[0]) {
          const gone = t < LEAVE ? prog(p * LEN[k.name], k.at - 5, 10) : 1;
          ink(kit, k.el, TICK, gone > 0 ? -gone : 1);
        } else ink(kit, k.el, TICK, OUT(prog(t, TICKS[k.check] + TURN[k.lane], DRAW)));
      }
      // the result: gone as the trail reaches it (shrinking to its centre before it fades, so no grey shows), taken
      // again in ink when the task arrives
      let c = 1;
      if (t >= TAIL0 && t < LAND[0]) c = 1 - prog(p * LEN.mid, 226, 11.5);
      else if (t >= LAND[0]) c = OUT(prog(t, LAND[0], LAND[1]));
      const going = t < LAND[0];
      opacity(w, core, going ? 1 - prog(1 - c, 0.55, 0.45) : 1);
      place(w, core, 269.5, 52.5, going ? 1 - 0.85 * OUT(1 - c) : 0.5 + 0.5 * c);
      // the task
      let size = 12;
      let shown = 1;
      if (t >= LEAVE && t < NEXT[0]) {
        size = 12 - 4 * OUT(prog(t, LEAVE, 0.25));
        if (t >= SPLIT[0]) size = 8 - 2 * OUT(prog(t, SPLIT[0], 0.3));
        if (t >= ONE[0]) size = 6 + 2 * OUT(prog(t, ONE[0], ONE[1]));
        if (t >= LAND[0]) {
          // it sinks into the square's centre over the result growing under it, so the two never mix
          size = 8 - 7.5 * OUT(prog(t, LAND[0], LAND[1]));
          shown = size > 1.5 ? 1 : 0;
        }
      }
      opacity(w, job, shown);
      place(w, job, x, 52.5, size / 8);
      opacity(w, start, t >= LEAVE && t < NEXT[0] + NEXT[1] ? 1 : 0);
      // the outer parts: out of the task where the lanes part, back into it where they join
      const out = t >= SPLIT[0] && t < JOIN[0] + JOIN[1];
      for (const [name, sign] of [['top', -1], ['bottom', 1]] as const) {
        const el = parts[name];
        opacity(w, el, out ? 1 : 0);
        if (!out) continue;
        let px = 52.5;
        let py = 52.5 + sign * UP;
        if (t < RUNS[0][0]) py = 52.5 + sign * UP * IO(prog(t, SPLIT[0], SPLIT[1]));
        else if (t < JOIN[0]) px = runX(t);
        else {
          px = 236.5;
          py = 52.5 + sign * UP * (1 - IO(prog(t, JOIN[0], JOIN[1])));
        }
        place(w, el, px, py, 0.75);
      }
    },
  };
};

/**
 * PM Operating System (6.6 s). The board pulls one step from the right, each move into the space the one before it
 * opened: the shipped card leaves, the card in progress moves into the last column and fills, a card crosses the now
 * line onto the planned card (real from then on) and rises into the work in progress, the first column's card moves on,
 * and a new card and a new plan are drawn in.
 */
export const pmOperatingSystem: LoopMaker = (svg, kit) => {
  const { w } = kit;
  const COL = [8.5, 80.5, 158.5, 230.5];
  const ROW = [22.5, 48.5, 74.5];
  const ARCHIVE: [number, number] = [0.9, 0.6];
  const SHIP: [number, number] = [1.15, 0.9];
  const FILL = [2.05, 0.4];
  const CROSS: [number, number] = [1.6, 1.0];
  const RISE: [number, number] = [2.9, 0.6];
  const PULL: [number, number] = [2.15, 0.8];
  const DRAWN = [3.05, 0.6];
  const TEXT = [3.5, 0.3];
  const PLAN = [3.55, 0.45];
  const EDGE = 138;
  const LINE = 24;
  const card = (name: string) => {
    const g = one(svg, `[data-card="${name}"]`);
    return { g, wipe: one(g, '[data-wipe]'), edge: one(g, '[data-edge]'), text: one(g, '[data-text]') };
  };
  const [E, R, M, N] = ['E', 'R', 'M', 'N'].map(card);
  const plan = one(svg, '[data-plan]');
  const planWipe = one(plan, '[data-wipe]');
  const wipe = (el: Element, k: number) => w.attr(el, 'transform', k >= 1 ? null : `scale(${fixed(k, 4)} 1)`);
  const at = (c: { g: Element }, x: number, y: number) => w.attr(c.g, 'transform', `translate(${fixed(x, 2)} ${fixed(y, 2)})`);
  const go = (t: number, [a, span]: [number, number]) => IO(prog(t, a, span));
  return {
    length: 6.6,
    frame(t) {
      // the shipped card leaves the board to the right; later the same body is drawn in as the first column's new card
      if (t < DRAWN[0]) {
        const e = go(t, ARCHIVE);
        at(E, COL[3] + 70 * e, ROW[0]);
        opacity(w, E.g, e >= 1 ? 0 : 1);
        wipe(E.wipe, 1);
        ink(kit, E.edge, EDGE, 1);
        ink(kit, E.text, LINE, 1);
      } else {
        at(E, COL[0], ROW[1]);
        opacity(w, E.g, 1);
        wipe(E.wipe, 0);
        ink(kit, E.edge, EDGE, OUT(prog(t, DRAWN[0], DRAWN[1])));
        ink(kit, E.text, LINE, OUT(prog(t, TEXT[0], TEXT[1])));
      }
      // the card in progress moves to the last column and fills
      at(R, lerp(COL[2], COL[3], go(t, SHIP)), ROW[0]);
      wipe(R.wipe, OUT(prog(t, FILL[0], FILL[1])));
      // a card crosses the now line onto the planned card, then takes the place in progress
      const c = go(t, CROSS);
      const r = go(t, RISE);
      at(M, lerp(COL[1], COL[2], c), lerp(ROW[1], ROW[2], c) - (ROW[2] - ROW[0]) * r);
      // the plan under it is real from the landing; a new plan is drawn in once the slot is free
      const landed = t >= CROSS[0] + CROSS[1];
      opacity(w, plan, landed && t < PLAN[0] ? 0 : 1);
      wipe(planWipe, t < PLAN[0] ? 1 : OUT(prog(t, PLAN[0], PLAN[1])));
      // the first column's middle card moves on into the second
      at(N, lerp(COL[0], COL[1], go(t, PULL)), ROW[1]);
    },
  };
};

