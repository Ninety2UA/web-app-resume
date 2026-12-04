/**
 * "Things I built": the four group head drawings of Work.astro, 208 x 88, ink #09090B, stroke 1.2 (ruling 194), from
 * the round 7 prototype (panel-round7/home: scenes-work.js). My System's desks are a scene of their own (desks.ts).
 * Times are seconds of the story's own time, after the fade (home-drawings.ts).
 */
import { prog, steady } from '../scene';
import { IO, OUT, lerp, mountDrawings, route, type DrawingsOptions, type Story } from './home-drawings';

const INK = '#09090B';

/** Agent systems: the three terminals run their commands in turn, each sends its result down the dashed line, the
 * review box opens where the lines meet, and the check is drawn. */
const agents: Story = {
  name: 'agents',
  end: 1.34,
  build(h) {
    const P = [h.part('p1'), h.part('p2'), h.part('p3')];
    const X = [0, 72, 144];
    // the prompt marks stay, as copies; the commands are drawn
    P.forEach((p, i) => h.copy(p, `M${8 + X[i]} 32L${13 + X[i]} 36L${8 + X[i]} 40`));
    const cmd = P.map((p, i) => h.copy(p, `M${17 + X[i]} 40H${28 + X[i]}`));
    const Lc = 11;
    const dash = h.part('dash');
    const box = h.part('box');
    const check = h.part('check');
    const dashC = h.copy(dash);
    const clips = h.clip(dashC, 5);
    const dashDone = 0.78 + 0.3;
    const boxC = h.copy(box);
    const checkC = h.copy(check);
    const Lk = h.length(check.getAttribute('d')!);
    const CMD = [0, 0.12, 0.22];
    const V = [[0.36, 0.24], [0.46, 0.2], [0.56, 0.24]] as const;
    return {
      hide: [...P, dash, box, check],
      pre: [...cmd, dashC, boxC, checkC],
      frame(t) {
        cmd.forEach((c, i) => h.draw(c, Lc, OUT(prog(t, CMD[i], 0.3))));
        const [v1, v2, v3] = V.map(([at, span]) => IO(prog(t, at, span)));
        h.pen([clips[0], clips[1]], [[28.6, 50.6], [28.6, 72.6], [94.6, 72.6]], 22 * v1 + 66 * IO(prog(t, 0.58, 0.3)));
        h.pen([clips[2], clips[3]], [[172.6, 50.6], [172.6, 72.6], [106.6, 72.6]], 22 * v3 + 66 * IO(prog(t, 0.78, 0.3)));
        h.pen([clips[4]], [[100.6, 50.6], [100.6, 69.6]], 19 * v2);
        h.clipped(clips, t < dashDone);
        const b = OUT(prog(t, 0.62, 0.3));
        h.around(boxC, 100.6, 74.6, lerp(0.8, 1, b));
        h.op(boxC, prog(t, 0.62, 0.12));
        h.draw(checkC, Lk, OUT(prog(t, 1.02, 0.3)));
      },
    };
  },
};

/* Google Ads health: the spend line, and when its pen passes the peak and the dip. */
const SPEND = 'M0.6 62L24 58L40 66L58 44L76 50L94 22L112 38L130 34L148 60L166 52L184 56L206.6 48';
const HEALTH = (() => {
  const pts = SPEND.slice(1)
    .split('L')
    .map((s) => s.trim().split(/\s+/).map(Number) as [number, number]);
  const r = route(pts);
  const SPAN = 1.1;
  const when = (len: number) => {
    for (let t = 0; t <= SPAN; t += 0.002) if (r.length * steady(t, SPAN, 0.26) >= len) return t;
    return SPAN;
  };
  return { length: r.length, SPAN, peak: when(r.sums[5]), dip: when(r.sums[8]) };
})();

/** Google Ads health: spend draws itself day by day against the dashed target; the filled marker lands on the peak over
 * target as the line passes it, the open one on the dip after. */
const health: Story = {
  name: 'health',
  end: Math.max(HEALTH.SPAN, HEALTH.dip + 0.34) + 0.02,
  build(h) {
    const spend = h.part('spend');
    const m1 = h.part('m1');
    const m2 = h.part('m2');
    const spendC = h.copy(spend);
    const m1C = h.copy(m1);
    const m2C = h.copy(m2);
    const marks = [[m1C, HEALTH.peak, 94, 22], [m2C, HEALTH.dip, 148, 60]] as const;
    return {
      hide: [spend, m1, m2],
      pre: [spendC, m1C, m2C],
      frame(t) {
        h.draw(spendC, HEALTH.length, steady(t, HEALTH.SPAN, 0.26));
        for (const [m, at, cx, cy] of marks) {
          h.around(m, cx, cy, lerp(0.55, 1, OUT(prog(t, at - 0.02, 0.34))));
          h.op(m, prog(t, at - 0.02, 0.12));
        }
      },
    };
  },
};

/** Apps and tools: the brief goes along the first arrow into the box, its lid closes, the box sends the work along the
 * second arrow, and the page slides out from behind the first with its lines written. */
const apps: Story = {
  name: 'apps',
  end: 1.48,
  build(h) {
    const [a1, h1, lid, a2, h2, front, lines] = ['a1', 'h1', 'lid', 'a2', 'h2', 'front', 'lines'].map(h.part);
    const a1C = h.copy(a1);
    const a2C = h.copy(a2);
    const c1 = h.clip(a1C, 1);
    const c2 = h.clip(a2C, 1);
    const t1 = h.copy(h1);
    const t2 = h.copy(h2);
    const Lt = h.length(h1.getAttribute('d')!);
    const lidC = h.copy(lid);
    const g = h.add('g', {}, front);
    g.append(h.own(front));
    const LD = [['M170 26H198', 28], ['M170 34H192', 22], ['M170 42H198', 28], ['M170 50H186', 16]] as const;
    const lc = LD.map(([d, L]) => {
      const c = h.own(lines, d);
      // a lone line out of the four: the same paint route as the original (h.copy)
      h.solid(c, L);
      g.append(c);
      return c;
    });
    const LA = [1.02, 1.09, 1.15, 1.2];
    return {
      hide: [a1, h1, lid, a2, h2, front, lines],
      pre: [a1C, t1, lidC, a2C, t2, g],
      frame(t) {
        const p1 = IO(prog(t, 0, 0.3));
        h.clipped(c1, p1 < 1);
        h.box(c1[0], 48.6, 42, 32 * p1, 6);
        h.draw(t1, Lt, OUT(prog(t, 0.22, 0.2)));
        const l = OUT(prog(t, 0.3, 0.34));
        h.around(lidC, 106.6, 24.6, 1, 1, 0, lerp(-9, 0, l));
        h.op(lidC, prog(t, 0.3, 0.14));
        const p2 = IO(prog(t, 0.56, 0.28));
        h.clipped(c2, p2 < 1);
        h.box(c2[0], 126.6, 42, 24 * p2, 6);
        h.draw(t2, Lt, OUT(prog(t, 0.78, 0.2)));
        const f = OUT(prog(t, 0.88, 0.38));
        h.around(g, 0, 0, 1, 1, lerp(-6, 0, f), lerp(6, 0, f));
        // behind the back page until it moves: the two are one outline until then
        h.op(g, f > 0 ? 1 : 0);
        lc.forEach((c, i) => h.draw(c, LD[i][1], OUT(prog(t, LA[i], 0.26))));
      },
    };
  },
};

/** How I work: the laptop's line runs down to the phone, from there up to the desk, which fills, and on to the server,
 * whose two lights come on. */
const how: Story = {
  name: 'how',
  end: 1.42,
  build(h) {
    const dash = h.part('dash');
    const desk = h.part('desk');
    const lights = [h.part('l1'), h.part('l2')];
    const A: [number, number][] = [[30.6, 44.6], [30.6, 70.6], [92.6, 70.6]];
    const B: [number, number][] = [[98.6, 56.6], [98.6, 40.6]];
    const C: [number, number][] = [[114.6, 70.6], [170.6, 70.6], [170.6, 40.6]];
    const dA = h.copy(dash, 'M30.6 44.6V70.6H92.6');
    const dB = h.copy(dash, 'M98.6 40.6V56.6');
    const dC = h.copy(dash, 'M114.6 70.6H170.6V40.6');
    const cA = h.clip(dA, 2);
    const cB = h.clip(dB, 1);
    const cC = h.clip(dC, 2);
    const [rA, rB, rC] = [A, B, C].map(route);
    // the desk's outline, under its ink: what the story's first frame shows there
    const outline = h.copy(desk);
    outline.setAttribute('fill', '#FFFFFF');
    const ink = h.copy(desk, null, outline);
    const inkClip = h.clip(ink, 1);
    const lightC = lights.map((l) => h.copy(l));
    const dots = [0, 1, 2].map(() => h.square(3, INK, INK));
    const LEG = [[rA, 0, 0.5, 0.06], [rB, 0.46, 0.22, 0.04], [rC, 0.6, 0.48, 0.06]] as const;
    const PENS = [[cA, A, rA, 0, 0.5], [cB, B, rB, 0.46, 0.22], [cC, C, rC, 0.6, 0.48]] as const;
    const LT = [1.02, 1.1];
    return {
      hide: [dash, desk, ...lights],
      pre: [dA, dB, dC, ink, ...lightC],
      under: [outline],
      frame(t) {
        LEG.forEach(([r, at, span, fade], i) => {
          const p = r.at(r.length * IO(prog(t, at, span)));
          h.place(dots[i], p.x, p.y);
          h.op(dots[i], t < at ? 0 : prog(t, at, fade) * (1 - OUT(prog(t, at + span - 0.06, 0.12))));
        });
        for (const [rects, pts, r, at, span] of PENS) {
          const k = IO(prog(t, at, span));
          h.pen(rects, pts, r.length * k);
          h.clipped(rects, k < 1);
        }
        const f = OUT(prog(t, 0.64, 0.32));
        h.clipped(inkClip, f < 1);
        h.box(inkClip[0], 77, 41.2 - 23.2 * f, 44, 23.2 * f);
        h.op(outline, f < 1 ? 1 : 0);
        lightC.forEach((l, i) => {
          const cy = i ? 25.6 : 15.6;
          h.around(l, 194, cy, lerp(0.4, 1, OUT(prog(t, LT[i], 0.28))));
          h.op(l, prog(t, LT[i], 0.1));
        });
      },
    };
  },
};

/** The four stories in reading order. */
export const WORK_STORIES: readonly Story[] = [agents, health, apps, how];

/** Plays the group heads' drawings of "Things I built" (home-drawings.ts); `board` is the section's board. */
export const mountWorkDrawings = (board: HTMLElement, options?: DrawingsOptions) =>
  mountDrawings(board, '.home-work__drawing', '.home-work__head-cell', WORK_STORIES, options);
