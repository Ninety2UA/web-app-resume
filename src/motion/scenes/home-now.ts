/**
 * "What I do now": the six stories on the 64 x 40 drawings of Now.astro (ruling 194), from the round 7 prototype
 * (panel-round7/home: scenes-now.js, and scene-now-remote-globe.js for Remote, ruling 197). Line #3F3F46, stroke 1.2,
 * the one filled cell each. Every copy is a whole original or one of its subpaths, and a part at rest has no dash,
 * clip or transform left, so a finished part renders exactly as the markup does. Times are seconds of the story's
 * own time, after the fade (home-drawings.ts).
 */
import { clamp01, fixed, prog, steady } from '../scene';
import { IO, OUT, lerp, mountDrawings, route, type DrawingsOptions, type Story } from './home-drawings';

const LN = '#3F3F46';

/** 8 years at Google: a square rises out of the first city, hops the two arches to the second and the third, and runs
 * on along the line into the arrow, which is drawn as it arrives. */
const google: Story = {
  name: 'google',
  end: 1.62,
  build(h) {
    const n1 = h.part('n1');
    const head = h.part('head');
    const headC = h.copy(head);
    const Lh = h.length(head.getAttribute('d')!);
    const marker = h.copy(n1, null, head);
    const hop1 = route([[9, 30], [9, 12], [27, 12], [27, 30]]);
    const hop2 = route([[27, 30], [27, 12], [45, 12], [45, 30]]);
    return {
      hide: [head],
      pre: [headC],
      frame(t) {
        let p;
        if (t < 0.56) p = hop1.at(hop1.length * IO(prog(t, 0, 0.46)));
        else if (t < 1.1) p = hop2.at(hop2.length * IO(prog(t, 0.56, 0.46)));
        else p = { x: lerp(45, 57, IO(prog(t, 1.1, 0.38))), y: 30 };
        const out = OUT(prog(t, 1.36, 0.18));
        h.around(marker, 9, 30, 1 - 0.3 * out, 1 - 0.3 * out, p.x - 9, p.y - 30);
        // at rest on the first city it is that city: not drawn twice
        h.op(marker, t <= 0 ? 0 : 1 - out);
        h.draw(headC, Lh, OUT(prog(t, 1.3, 0.3)));
      },
    };
  },
};

/* Remote: the dot's way, from the filled team along its dashed line, round the globe over the top and out along the
   lower line to the far team. */
const REMOTE_WAY = (() => {
  const pts: [number, number][] = [[5, 11], [17.6, 11]];
  const a0 = Math.atan2(-9, -14.4);
  const a1 = Math.atan2(9, 14.4);
  for (let i = 1; i <= 48; i++) {
    const a = lerp(a0, a1, i / 48);
    pts.push([32 + 17 * Math.cos(a), 20 + 17 * Math.sin(a)]);
  }
  pts.push([59, 29]);
  const r = route(pts);
  const T0 = 0.02;
  const SPAN = 1.16;
  const at = (t: number) => r.at(r.length * steady(t - T0, SPAN, 0.26));
  // when the dot reaches the far square's edge
  let arrive = T0 + SPAN;
  for (let t = T0; t < T0 + SPAN; t += 0.002) {
    const p = at(t);
    if (p.x >= 55.4 && p.y > 25) {
      arrive = t;
      break;
    }
  }
  return { at, arrive };
})();
/** The globe's turn: it starts at 0.10 s and lasts 1.30 s. */
const TURN = { at: 0.1, span: 1.3 } as const;

/** Remote: a dot leaves the filled team along its dashed line, runs round the globe over the top and out along the
 * lower line, drawing it, to the far team, whose square opens round it; and the globe turns half a revolution under it,
 * back to the same picture (ruling 197).
 *
 * The globe is two great circles through the poles, each drawn as a left and a right half (an ellipse clipped to its
 * side of the axis). A circle at longitude L (0 faces the viewer) shows as an ellipse of rx = 17 |sin L|, its front
 * half on the right while sin 2L > 0. Circle A starts where the meridian is (rx 7) and turns 180 degrees, which gives
 * the same picture back; circle B starts 90 degrees on, lying on the outline (hidden there), and peels off it. Front
 * halves keep full ink, back halves thin to 0.22 in the middle of the turn, and a meridian near the outline fades so it
 * never doubles it into a thick ring. The turn writes each half's rx: a scale would thicken the stroke at the sides, and
 * the stroke stays 1.2. */
const remote: Story = {
  name: 'remote',
  end: Math.max(REMOTE_WAY.arrive + 0.36, TURN.at + TURN.span + 0.04),
  build(h) {
    const dashes = h.part('dashes');
    const far = h.part('far');
    const mer = h.part('meridian');
    h.copy(dashes, 'M8 11H17.6');
    const lower = h.copy(dashes, 'M46.4 29H56');
    const lowerClip = h.clip(lower, 1);
    const farC = h.copy(far);
    const dot = h.square(2.4, LN, LN);
    const { at, arrive } = REMOTE_WAY;
    // the meridian at rest, a whole copy of the markup's ellipse
    const rest = h.copy(mer);
    const half = (side: number) => {
      const e = h.copy(mer);
      const c = h.clip(e, 1);
      h.box(c[0], side < 0 ? 13 : 32, 1, 19, 38);
      h.clipped(c, true);
      return e;
    };
    const L0 = Math.asin(7 / 17);
    const A = { l: half(-1), r: half(1), at: L0 };
    const B = { l: half(-1), r: half(1), at: Math.PI / 2 };
    const limb = (rx: number) => clamp01((17 - rx) / 3.5);
    const circle = (c: typeof A, lambda: number, back: number, on: number) => {
      const rx = 17 * Math.abs(Math.sin(lambda));
      const show = on * limb(rx);
      const frontRight = Math.sin(2 * lambda) >= 0;
      h.attr(c.l, 'rx', fixed(rx));
      h.attr(c.r, 'rx', fixed(rx));
      h.op(c.l, show * (frontRight ? back : 1));
      h.op(c.r, show * (frontRight ? 1 : back));
    };
    return {
      hide: [dashes, far, mer],
      pre: [lower, farC],
      frame(t) {
        const p = at(t);
        h.place(dot, p.x, p.y);
        h.op(dot, 1 - OUT(prog(t, arrive, 0.14)));
        h.clipped(lowerClip, t < arrive);
        h.box(lowerClip[0], 46.4, 26, p.y > 25 ? Math.max(0, p.x - 1.8 - 46.4) : 0, 6);
        const o = OUT(prog(t, arrive - 0.06, 0.34));
        h.around(farC, 59, 29, lerp(0.55, 1, o));
        h.op(farC, prog(t, arrive - 0.06, 0.12));
        // the turn: at rest the meridian is the whole ellipse again, so the first and last frames are the markup
        const turning = t > TURN.at && t < TURN.at + TURN.span;
        h.op(rest, turning ? 0 : 1);
        const k = IO(prog(t, TURN.at, TURN.span));
        const back = 1 - 0.78 * Math.sin(Math.PI * k);
        circle(A, A.at + Math.PI * k, back, turning ? 1 : 0);
        circle(B, B.at + Math.PI * k, back, turning ? 1 : 0);
      },
    };
  },
};

/** Growth and code: the chart line draws, the code panel slides in from the drawing's right edge over the chart's
 * corner and writes its brackets, and the cell where growth and code meet fills from its middle. */
const growth: Story = {
  name: 'growth',
  end: 1.16,
  build(h) {
    const code = h.part('code');
    const cell = h.part('cell');
    const line = h.part('line');
    const br = h.part('brackets');
    const lineC = h.copy(line);
    const Ll = h.length(line.getAttribute('d')!);
    const g = h.add('g', {}, code);
    const b1 = h.own(br, 'M47 22L43 26L47 30');
    const b2 = h.own(br, 'M53 22L57 26L53 30');
    const Lb = h.length('M47 22L43 26L47 30');
    g.append(h.own(code), b1, b2);
    const cellG = h.add('g', {}, g);
    cellG.append(h.own(cell));
    return {
      hide: [code, cell, line, br],
      pre: [lineC, g, cellG],
      frame(t) {
        h.draw(lineC, Ll, IO(prog(t, 0, 0.62)));
        // in from past the drawing's right edge (the view box clips it), over the chart's corner
        h.around(g, 0, 0, 1, 1, lerp(40, 0, OUT(prog(t, 0.24, 0.56))), 0);
        const b = OUT(prog(t, 0.62, 0.32));
        h.draw(b1, Lb, b);
        h.draw(b2, Lb, b);
        const c = OUT(prog(t, 0.8, 0.32));
        h.around(cellG, 32, 20, lerp(0.5, 1, c));
        h.op(cellG, prog(t, 0.8, 0.13));
      },
    };
  },
};

/** Agent systems: the filled agent sends a pulse down its line; at the fork it splits into three, one to each box; then
 * one leaves the middle box along the dashed line, and the arrow is drawn as it arrives. */
const agents: Story = {
  name: 'agents',
  end: 1.12,
  build(h) {
    const conn = h.part('conn');
    const dash = h.part('dash');
    const head = h.part('head');
    const connC = h.copy(conn);
    const cc = h.clip(connC, 6);
    const dashC = h.copy(dash);
    const dClip = h.clip(dashC, 1);
    const headC = h.copy(head);
    const Lh = h.length(head.getAttribute('d')!);
    const names = ['stem', 'up', 'mid', 'down'] as const;
    const R = {
      stem: route([[14, 20], [26, 20]]),
      up: route([[26, 20], [26, 6], [32.2, 6]]),
      mid: route([[26, 20], [32.2, 20]]),
      down: route([[26, 20], [26, 34], [32.2, 34]]),
    };
    // the lines each pulse draws behind it, as legs of the pen on one copy of the whole line
    const legs = (pts: [number, number][], rects: Element[]) => ({ pts, rects, len: route(pts).length });
    const LEGS = {
      stem: legs([[16, 20], [26, 20]], [cc[0]]),
      up: legs([[26, 20], [26, 6], [34, 6]], [cc[1], cc[2]]),
      mid: legs([[26, 20], [34, 20]], [cc[3]]),
      down: legs([[26, 20], [26, 34], [34, 34]], [cc[4], cc[5]]),
    };
    const pulse = { stem: h.square(2.4, LN, LN), up: h.square(2.4, LN, LN), mid: h.square(2.4, LN, LN), down: h.square(2.4, LN, LN) };
    const outP = h.square(2.4, LN, LN);
    const SPAN = { stem: [0, 0.22], mid: [0.22, 0.2], up: [0.22, 0.4], down: [0.22, 0.4] } as const;
    return {
      hide: [conn, dash, head],
      pre: [connC, dashC, headC],
      frame(t) {
        for (const n of names) {
          const [at, span] = SPAN[n];
          const k = n === 'stem' ? IO(prog(t, at, span)) : OUT(prog(t, at, span));
          const p = R[n].at(R[n].length * k);
          h.place(pulse[n], p.x, p.y);
          const gone = n === 'stem' ? (t >= at + span ? 1 : 0) : prog(t, at + span - 0.04, 0.1);
          h.op(pulse[n], t < at ? 0 : 1 - gone);
          const { pts, rects, len } = LEGS[n];
          h.pen(rects, pts, n === 'stem' ? R.stem.length * k - 2 : len * k, 1.6);
        }
        h.clipped(cc, t < 0.62);
        const o = IO(prog(t, 0.66, 0.28));
        const x = lerp(47.6, 55, o);
        h.place(outP, x, 20);
        h.op(outP, t < 0.66 ? 0 : prog(t, 0.66, 0.06) * (1 - OUT(prog(t, 0.9, 0.12))));
        h.clipped(dClip, o < 1);
        h.box(dClip[0], 46, 17, t < 0.66 ? 0 : x - 1.8 - 46, 6);
        h.draw(headC, Lh, OUT(prog(t, 0.84, 0.26)));
      },
    };
  },
};

/** Data products: a packet leaves the warehouse along the pipeline, drawing it, into the dashboard, and the four bars
 * rise one after another. */
const data: Story = {
  name: 'data',
  end: 1.02,
  build(h) {
    const pipe = h.part('pipe');
    const bars = h.part('bars');
    const pipeC = h.copy(pipe);
    const pClip = h.clip(pipeC, 1);
    const B = [[41, 22], [47, 16], [53, 19], [58, 12]] as const;
    const bc = B.map(([x, y]) => h.copy(bars, `M${x} 28V${y}`));
    const packet = h.square(2.4, LN, LN);
    const AT = [0.34, 0.43, 0.51, 0.58];
    return {
      hide: [pipe, bars],
      pre: [pipeC, ...bc],
      frame(t) {
        const k = IO(prog(t, 0, 0.36));
        const x = lerp(27.6, 34.4, k);
        h.place(packet, x, 20);
        h.op(packet, prog(t, 0, 0.06) * (1 - OUT(prog(t, 0.3, 0.1))));
        h.clipped(pClip, k < 1);
        h.box(pClip[0], 25, 17, x - 1.8 - 25, 6);
        bc.forEach((b, i) => h.around(b, B[i][0], 28, 1, OUT(prog(t, AT[i], 0.42))));
      },
    };
  },
};

/** Automation: the filled step moves on to the last box, goes round the dashed loop as a dot back to the first, grows
 * into it, and steps on to the middle again, where it started. */
const automation: Story = {
  name: 'automation',
  end: 1.56,
  build(h) {
    const b1 = h.part('b1');
    const b2 = h.part('b2');
    const lh = h.part('loophead');
    const empty = h.copy(b1, null, b2);
    empty.setAttribute('x', '26');
    // at rest the step is a copy in the middle box's own place (under the lines); on the move, a copy on top
    const rest = h.copy(b2);
    const token = h.copy(b2, null, lh);
    const loop = route([[56, 20], [56, 6], [8, 6], [8, 20]]);
    return {
      hide: [b2],
      pre: [],
      frame(t) {
        let x: number;
        let y = 20;
        let k = 1;
        if (t < 0.42) x = lerp(32, 56, IO(prog(t, 0, 0.34)));
        else if (t < 1.2) {
          const d = loop.length * steady(t - 0.42, 0.7, 0.18);
          ({ x, y } = loop.at(d));
          k = d < 6 ? lerp(1, 0.3, OUT(d / 6)) : d > loop.length - 6 ? lerp(0.3, 1, OUT((d - loop.length + 6) / 6)) : 0.3;
        } else x = lerp(8, 32, IO(prog(t, 1.2, 0.32)));
        h.around(token, 32, 20, k, k, x - 32, y - 20);
        // the empty middle box shows only while the step is away from it
        const home = Math.abs(x - 32) < 1e-3 && y === 20;
        h.op(empty, home ? 0 : 1);
        h.op(rest, home ? 1 : 0);
        h.op(token, home ? 0 : 1);
      },
    };
  },
};

/** The six stories in reading order. */
export const NOW_STORIES: readonly Story[] = [google, remote, growth, agents, data, automation];

/** Plays "What I do now"'s drawings (home-drawings.ts); `cells` is the section's list of cells. */
export const mountNowDrawings = (cells: HTMLElement, options?: DrawingsOptions) =>
  mountDrawings(cells, '.home-now__drawing', '.home-now__cell', NOW_STORIES, options);
