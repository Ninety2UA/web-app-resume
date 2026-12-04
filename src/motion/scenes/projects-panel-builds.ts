/**
 * The open panels' loops for Concept Sandbox, pMax Performance Pack and Awesome Agents & Apps, ported from the
 * approved round 6 prototypes (the design workspace's research/projects/panel-round6/d3/: notes.md has each story and
 * timeline). Loop time 0 is the still, the drawing's markup in drawings.ts. A line that changes length is a unit line
 * scaled along its own axis, so its stroke stays 1 px; a line drawn or cleared moves its dash offset alone.
 */
import { clamp01, fixed, prog } from '../scene';
import { hline, IO, lerp, opacity, OUT, tracer, vline, when, type LoopMaker } from './projects-panel-kit';

const by = (svg: Element) => (k: string) => svg.querySelector(`[data-k="${k}"]`)!;

/** When IO has come a share `y` of its way. */
const whenIO = (y: number) => when((p) => IO(p) >= y, 0, 1);

/**
 * Concept Sandbox (9.4 s). The rough notes are lifted, line by line, into a spec: the first line becomes its title, the
 * next three its requirements, each ticked as it lands, the last its footer. The spec then builds the product screen,
 * and its footer travels on to become the screen's button, which fills emerald.
 */
export const conceptSandbox: LoopMaker = (svg, kit) => {
  const { w } = kit;
  const q = by(svg);
  const tr = Object.fromEntries(
    ['a1', 'sf1', 'sf2', 'a2', 'scf1', 'scf2', 'bar', 'cardA', 'cardB', 'cl0', 'cl1'].map((k) => [k, tracer(kit, q(k))]),
  );
  const NOTES = [
    [17, 32.5, 32],
    [22, 43.5, 36],
    [17, 52.5, 25],
    [22, 63.5, 32],
    [17, 72.5, 30],
  ];
  // where each note line lands in the spec: x, y and length; the first is the title bar (its centre line)
  const SPEC = [
    [112, 23, 38],
    [126, 41.5, 36],
    [126, 55.5, 30],
    [126, 69.5, 33],
    [112, 84.5, 30],
  ];
  const moved = ['title', 'row0', 'row1', 'row2', 'foot'].map(q);
  const boxes = ['box0', 'box1', 'box2'].map(q);
  const btnEl = q('btn');
  const btn = Object.fromEntries(['t', 'b', 'l', 'r'].map((e) => [e, btnEl.querySelector(`[data-e="${e}"]`)!]));
  const fill = q('fill');
  const heads = [q('a1h'), q('a2h')];
  // the reset: the tail follows the work out, left to right, and each part clears as it passes
  const R = {
    a1: [1.2, 0.28],
    a1h: 1.38,
    spec: [1.36, 1.39, 1.42, 1.45, 1.47],
    sf: [1.42, 0.38],
    a2: [1.66, 0.26],
    a2h: 1.84,
    screen: 1.8,
    bar: [1.78, 0.24],
    scf: [1.86, 0.38],
    drain: [1.8, 0.26],
  } as const;
  // the build: the lines lift first, then the spec closes round them and the arrow records the hand-off
  const B = {
    fly: [2.55, 2.65, 2.73, 2.8, 2.86],
    flyD: 0.9,
    thick: 0.26,
    a1: [3.55, 0.4],
    a1h: 3.9,
    sf: [3.85, 0.6],
    a2: [4.5, 0.4],
    a2h: 4.86,
    scf: [4.85, 0.6],
    bar: [5.25, 0.3],
    cards: [5.4, 5.52],
    cardD: 0.45,
    cl: [5.8, 5.92],
    clD: 0.3,
    btn: 5.55,
    btnD: 1.0,
    grow: 0.28,
    fill: [6.8, 0.48],
  } as const;
  const FADE = 0.22;
  const lands = B.fly.map((s) => s + B.flyD);
  /** A line drawn by a pen and cleared by a tail: whole until r0, its tail runs out over rd, then drawn from b0. */
  const pen = (k: string, t: number, [r0, rd]: readonly number[], [b0, bd]: readonly number[]) => {
    if (t < b0) tr[k].from(tr[k].L * IO(prog(t, r0, rd)));
    else tr[k].to(tr[k].L * IO(prog(t, b0, bd)));
  };
  /** An arrow's head: it leaves with its shaft's tail and lands as the shaft arrives. */
  const head = (el: Element, t: number, gone: number, back: number) => {
    const k = t < back ? 1 - prog(t, gone, 0.12) : OUT(prog(t, back, 0.16));
    opacity(w, el, k);
    w.attr(el, 'transform', k >= 1 ? null : `translate(${fixed(-2 * (1 - k), 2)} 0)`);
  };
  /** Shown in the still, gone after its fade, back when its own move starts. */
  const kept = (t: number, fade: number, back: number) => (t < back ? 1 - prog(t, fade, FADE) : 1);
  /** A 1 px frame of four unit lines; x and y on the stroke's centre line. */
  const frame4 = (x: number, y: number, wd: number, h: number) => {
    hline(w, btn.t, x - 0.5, y, wd + 1);
    hline(w, btn.b, x - 0.5, y + h, wd + 1);
    vline(w, btn.l, x, y, h);
    vline(w, btn.r, x + wd, y, h);
  };
  return {
    length: 9.4,
    frame(t) {
      // the notes' lines lift into the spec: each slides straight off the line it copies, then finds its row; the
      // first thickens into the title as it lands
      moved.forEach((el, i) => {
        const s = B.fly[i];
        const p = t < s ? 1 : prog(t, s, B.flyD);
        const kx = IO(p);
        const ky = IO(clamp01((p - 0.45) / 0.55));
        const [x0, y0, l0] = NOTES[i];
        const [x1, y1, l1] = SPEC[i];
        const x = lerp(x0, x1, kx);
        const y = lerp(y0, y1, ky);
        const len = lerp(l0, l1, kx);
        opacity(w, el, kept(t, R.spec[i], s));
        if (i === 0) {
          const thick = t < s ? 1 : lerp(0.125, 1, OUT(prog(t, lands[0], B.thick)));
          w.attr(el, 'transform', `translate(${fixed(x, 2)} ${fixed(y, 2)}) scale(${fixed(len)} ${fixed(thick)})`);
        } else hline(w, el, x, y, len);
      });
      // a requirement's box is ticked as its line lands
      boxes.forEach((el, i) => {
        const at = lands[i + 1] - 0.06;
        const k = t < at ? (t < B.fly[0] ? 1 - prog(t, R.spec[i + 1], FADE) : 0) : OUT(prog(t, at, 0.24));
        opacity(w, el, k);
        const cy = 41.5 + 14 * i;
        w.attr(el, 'transform', k >= 1 ? null : `translate(116.5 ${cy}) scale(${fixed(0.8 + 0.2 * k)}) translate(-116.5 ${-cy})`);
      });
      pen('a1', t, R.a1, B.a1);
      head(heads[0], t, R.a1h, B.a1h);
      pen('sf1', t, R.sf, B.sf);
      pen('sf2', t, R.sf, B.sf);
      // the spec hands on to the screen: arrow, frame, bar, cards and their lines
      pen('a2', t, R.a2, B.a2);
      head(heads[1], t, R.a2h, B.a2h);
      pen('scf1', t, R.scf, B.scf);
      pen('scf2', t, R.scf, B.scf);
      pen('bar', t, R.bar, B.bar);
      (['cardA', 'cardB'] as const).forEach((k, i) => {
        opacity(w, q(k), kept(t, R.screen, B.fly[0]));
        tr[k].to(t < B.fly[0] ? tr[k].L : tr[k].L * IO(prog(t, B.cards[i], B.cardD)));
      });
      (['cl0', 'cl1'] as const).forEach((k, i) => {
        opacity(w, q(k), kept(t, R.screen, B.fly[0]));
        tr[k].to(t < B.fly[0] ? tr[k].L : tr[k].L * OUT(prog(t, B.cl[i], B.clD)));
      });
      // the spec's footer is carried on: up off the spec's foot, across under the cards, then it opens into the button
      const p = t < B.btn ? 1 : prog(t, B.btn, B.btnD);
      const ky = IO(clamp01(p / 0.4));
      const kx = IO(clamp01((p - 0.25) / 0.75));
      const g = t < B.btn ? 1 : OUT(prog(t, B.btn + B.btnD, B.grow));
      const h = 9 * g;
      opacity(w, btnEl, kept(t, R.screen, B.btn));
      frame4(lerp(112.5, 212.5, kx), lerp(84.5, 77.5, ky) - h, lerp(29, 30, kx), h);
      // the emerald goes out the way it came in, and comes in from the left
      const k = t < B.fill[0] ? 1 - IO(prog(t, R.drain[0], R.drain[1])) : OUT(prog(t, B.fill[0], B.fill[1]));
      w.css(fill, 'clip-path', k >= 1 ? 'none' : `inset(0 ${fixed(100 * (1 - k), 2)}% 0 0)`);
    },
  };
};

/**
 * pMax Performance Pack (7.2 s). One night's run: the report square empties, three runs of Google Ads data leave their
 * sources and go into BigQuery, and its level rises to the validated band. One run leaves for the eight tables, each
 * table is restated in turn, and the report square fills emerald again.
 */
export const pmaxPerformancePack: LoopMaker = (svg, kit) => {
  const { w } = kit;
  const q = by(svg);
  const PIPES = [34.5, 52.5, 70.5];
  const COLS = [222.5, 256.5];
  const ROWS = [20.5, 37.5, 54.5, 71.5];
  const DATA = [0, 16, 12, 18, 14, 19, 11, 15];
  const tails = [0, 1, 2, 3].map((i) => q(`tail${i}`));
  const heads = [0, 1, 2, 3].map((i) => q(`head${i}`));
  const level = q('level');
  const report = q('report');
  const data = DATA.map((l, i) => (l ? tracer(kit, q(`d${i}`)) : null));
  const TAIL = 16;
  // the run: the report empties, the three runs leave (top, bottom, middle), each takes the pipe in IN seconds
  const DRAIN = [1.28, 0.32];
  const DEP = [1.6, 1.78, 1.68];
  const IN = 1.5;
  const FROM = 12.5;
  const TO = 150;
  // a run is in BigQuery once its head is half under the wall
  const ARRIVE = DEP.map((d) => d + IN * whenIO((131 - FROM) / (TO - FROM)));
  const STEP = 0.6;
  const OUTD = 0.7;
  const EXIT = Math.max(...ARRIVE) + 0.5;
  const AT_TABLES = EXIT + OUTD - 0.05;
  // the tables are restated nearest the arrow first
  const dist = (i: number) => Math.hypot(COLS[i >> 2] + 14 - 216, ROWS[i & 3] + 6.5 - 52.5);
  const order = DATA.map((_, i) => i)
    .filter((i) => DATA[i])
    .sort((a, b) => dist(a) - dist(b));
  const GAPS = [0, 0.09, 0.17, 0.24, 0.3, 0.35, 0.39];
  const RESTATE: number[] = [];
  order.forEach((i, k) => (RESTATE[i] = AT_TABLES + GAPS[k]));
  const FILL = [AT_TABLES + GAPS[GAPS.length - 1] + 0.34, 0.5];
  const run = (k: number, t: number, at: number, d: number, from: number, to: number, y: number) => {
    const on = t > at && t < at + d;
    // the last run sinks into the tables' arrow: its head shrinks into its centre and its tail is drawn in after it,
    // solid all the way, so the emerald never passes through a pale tint
    const f = k === 3 ? 1 - OUT(prog(t, at + d - 0.12, 0.12)) : 1;
    opacity(w, heads[k], on && f > 0.12 ? 1 : 0);
    opacity(w, tails[k], on && f > 0.12 ? 1 : 0);
    if (!on) return;
    const x = lerp(from, to, IO(prog(t, at, d)));
    const s = kit.dash();
    const r = 2.5 * f;
    w.attr(heads[k], 'transform', f < 1 ? `translate(${fixed(x - r, 2)} ${fixed(y - r, 2)}) scale(${fixed(f, 3)})` : `translate(${fixed(x - 2.5, 2)} ${fixed(y - 2.5, 2)})`);
    // the tail runs behind the head, on the pipe
    const len = (TAIL - 2.5) * f;
    w.css(tails[k], 'stroke-dasharray', `${fixed(len * s, 2)} ${fixed(400 * s, 2)}`);
    w.css(tails[k], 'stroke-dashoffset', fixed(-(x - r - len - from) * s, 2));
  };
  return {
    length: 7.2,
    frame(t) {
      PIPES.forEach((y, i) => run(i, t, DEP[i], IN, FROM, TO, y));
      run(3, t, EXIT, OUTD, 182, 216, 52.5);
      // the level: at the band in the still; from the run's start at the bottom, rising a third as each run arrives
      const dy = t >= DEP[0] ? 30 - 10 * ARRIVE.reduce((sum, a) => sum + OUT(prog(t, a, STEP)), 0) : 0;
      w.attr(level, 'transform', Math.abs(dy) < 0.005 ? null : `translate(0 ${fixed(dy, 2)})`);
      // each table is cleared and written again as the run reaches it
      data.forEach((line, i) => {
        if (!line) return;
        const r = RESTATE[i];
        if (t < r) line.to(line.L);
        else if (t < r + 0.2) line.to(line.L * (1 - IO(prog(t, r, 0.2))));
        else line.to(line.L * OUT(prog(t, r + 0.2, 0.34)));
      });
      // the report: it empties back to the left as the run starts and fills from the left at its end
      const k = t < FILL[0] ? 1 - IO(prog(t, DRAIN[0], DRAIN[1])) : OUT(prog(t, FILL[0], FILL[1]));
      w.css(report, 'clip-path', k >= 1 ? 'none' : `inset(0 ${fixed(100 * (1 - k), 2)}% 0 0)`);
    },
  };
};

/**
 * Awesome Agents & Apps (8.4 s). The filled tile is an entry (its problem, sample data and evals); the other three are
 * that entry built in three frameworks. The emerald square, the entry's eval run, goes home, then runs in each framework
 * in turn: where it docks, that tile's results are written, and it leaves a recorded run behind. It rests in the second.
 */
export const awesomeAgentsAndApps: LoopMaker = (svg, kit) => {
  const { w } = kit;
  const q = by(svg);
  const TILES = [
    [8.5, 10.5],
    [151.5, 10.5],
    [8.5, 55.5],
    [151.5, 55.5],
  ];
  const S = TILES.map(([x, y]) => [x + 11.5, y + 9.5]);
  const run = q('run');
  const ink = [null, q('ink1'), q('ink2'), q('ink3')];
  const res = [null, 1, 2, 3].map((i) => (i ? [tracer(kit, q(`r${i}1`)), tracer(kit, q(`r${i}2`))] : null));
  // home (tile 1 to the entry), then the frameworks: bottom left, bottom right, top right
  const HOME = [1.3, 0.8, 1, 0];
  const LEGS = [HOME, [2.55, 0.6, 0, 2], [3.7, 0.85, 2, 3], [5.1, 0.6, 3, 1]];
  const DOCK = LEGS.map(([a, d]) => a + d);
  // the old results are cleared once it is home, the tile it left first
  const CLEAR = [0, DOCK[0], DOCK[0] + 0.05, DOCK[0] + 0.1];
  // each framework's run starts when the square docks there; it leaves its ink square behind when it goes
  const RUN = [0, DOCK[3], DOCK[1], DOCK[2]];
  const LEAVE = [0, Infinity, LEGS[2][0], LEGS[3][0]];
  const LIFT = 0.12;
  return {
    length: 8.4,
    frame(t) {
      // where the square is: at rest in a slot, or on a leg, lifted a little as it travels
      let [x, y] = S[1];
      let s = 1;
      for (const [a, d, from, to] of LEGS) {
        if (t <= a) break;
        const p = prog(t, a, d);
        const k = IO(p);
        x = lerp(S[from][0], S[to][0], k);
        y = lerp(S[from][1], S[to][1], k);
        s = 1 + LIFT * Math.sin(Math.PI * p);
      }
      const rest = Math.abs(s - 1) < 0.0005;
      w.attr(run, 'transform', `translate(${fixed(x, 2)} ${fixed(y, 2)})` + (rest ? '' : ` translate(5 5) scale(${fixed(s, 4)}) translate(-5 -5)`));
      for (const i of [1, 2, 3]) {
        // the recorded run: there in the still, cleared with the results, back as the square leaves (the second
        // tile's, under the square, as it docks there again)
        const shown = i === 1 ? (t >= HOME[0] && t < DOCK[3] ? 0 : 1) : t < CLEAR[i] ? 1 : t < LEAVE[i] ? 1 - prog(t, CLEAR[i], 0.2) : 1;
        opacity(w, ink[i]!, shown);
        // the results: cleared from the right, written from the left as the run docks
        res[i]!.forEach((line, k) => {
          const c = CLEAR[i] + 0.03 * k;
          const r = RUN[i] + 0.1 * k;
          if (t < c) line.to(line.L);
          else if (t < r) line.to(line.L * (1 - IO(prog(t, c, 0.28))));
          else line.to(line.L * OUT(prog(t, r, 0.35)));
        });
      }
    },
  };
};
