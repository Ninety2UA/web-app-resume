/**
 * The desks in Home's My System card (ruling 185), from my-system.dbenger.com's closing drawing (its sheet.js) on the
 * still of src/components/home/desks.ts, whose functions draw every moving body.
 *
 * One job comes in and splits into three lanes. Each desk rises as its job arrives and builds its cells; the middle one
 * ends on the emerald cell, which sends a wave through the dots. The jobs leave and become one again. The finished
 * drawing holds for 2.4 s, then the line's tail follows the job out and each desk goes down as the tail passes it.
 * The lanes are all one length, so the three jobs always meet. The card shows the drawing at one scale and cuts it at
 * its own sides, so the job starts just outside what can be seen. A drawing that is on screen as the scene starts
 * begins with that last part; otherwise it would vanish under the visitor's eyes.
 *
 * Under a mouse the dots lean towards it and grow, and a desk rises a little. A press dips the nearest desk and starts a
 * wave. The whole card is one link, so it sends no job. Only a mouse does any of this: a touch or a pen anywhere on the
 * page ends it (rulings 171a and 173d). The scene plays all the while it is on screen, so its own frames move the
 * springs.
 */
import { DESKS, GAP, HALF, HUB, LEFT, LIFT, LINE, MID, RIM, STEP, TALL, VIEW, hatch, onGrid, side, sides } from '../../components/home/desks';
import { clamp01, createWriter, fixed, mountScene, type MountOptions, type Scene, type SceneHandle } from '../scene';

/** The loop, in seconds. */
export const LOOP = 8.4;
export const T = { in0: 0.1, in1: 1.4, last: 2.45, hit: 2.65, out0: 3.1, out1: 4.4, tail0: 6.8, tail1: 8 } as const;
/** When each desk starts its cells, from its job's arrival. */
const CELLS_AT = [[0.2, 0.8], [0.3, 0.95], [0.12, 0.5]];
const ENTER = 0.42;
const WAVE = { SPEED: 11, SPAN: 0.55, LIFE: 18 / 11 + 0.55 };
const TAIL = { LENGTH: 115, PARTS: 8 };
/** How a passing job warms the dots near it: how far apart its warm points are, where the warmth starts, what it adds. */
const GLOW = { STEP: 23, FROM: 0.12, R: 2 };
/** The mouse: how far the lean reaches and pulls, in the drawing's units, and how much a dot grows. */
const MOUSE = { REACH: 108, PULL: 5.4, GROW: 1.1 };
const RISE = 0.62;
const DIP = { DEPTH: 5, RATE: 14 };
/** Critically damped springs, so nothing overshoots. */
const DOT_STIFF = 180;
const DESK_STIFF = 320;

/** The whole of a lane. */
const ROUTE = 2 * HUB + 24 * STEP;
const MIDDLE = 1;
const LAST = 2;
const TOP_CELL = 2;

const quart = (p: number) => 1 - (1 - clamp01(p)) ** 4;
// Softer at both ends than the glides: the lanes part and join half way, where a glide would be at its fastest.
// when() is the moment travel() reaches x.
const travel = (x: number) => {
  const p = clamp01(x);
  return p < 0.5 ? 2 * p * p : 1 - (2 - 2 * p) ** 2 / 2;
};
const when = (x: number) => {
  const p = clamp01(x);
  return p < 0.5 ? Math.sqrt(p / 2) : 1 - Math.sqrt(2 - 2 * p) / 2;
};
const span = (t: number, a: number, b: number) => (t - a) / (b - a);

interface Spring {
  at: number;
  v: number;
}
const spring = (): Spring => ({ at: 0, v: 0 });
/** Moves a spring towards `to`, and lands it once it is within `near` of it and slow. It never overshoots (critically
 * damped), and this is its exact way, so slow frames can't throw it off as steps would. */
function pull(s: Spring, to: number, stiff: number, near: number, dt: number): void {
  if (dt > 0) {
    const rate = Math.sqrt(stiff);
    const away = s.at - to;
    const push = s.v + rate * away;
    const left = Math.exp(-rate * dt);
    s.at = to + (away + push * dt) * left;
    s.v = (s.v - rate * push * dt) * left;
  }
  if (Math.abs(to - s.at) + Math.abs(s.v) / 60 < near) Object.assign(s, { at: to, v: 0 });
}

interface Point {
  x: number;
  y: number;
}
interface Wave {
  i: number;
  j: number;
  at: number;
}

const SVG = 'http://www.w3.org/2000/svg';

function desksScene(box: HTMLElement, svg: SVGSVGElement) {
  const doc = svg.ownerDocument;
  const win = doc.defaultView!;
  const write = createWriter();
  const all = (from: Element, name: string) => [...from.querySelectorAll(`.desks__${name}`)];
  const one = (from: Element, name: string) => from.querySelector(`.desks__${name}`)!;

  const alpha = (el: Element, v: number) => write.css(el, 'opacity', fixed(v, 4));
  /** A part in its place has no transform, as in the markup. */
  const move = (el: Element, x: number, y: number) =>
    write.attr(el, 'transform', Math.abs(x) < 0.005 && Math.abs(y) < 0.005 ? null : `translate(${x.toFixed(2)} ${y.toFixed(2)})`);
  const partsOf = (group: Element) => {
    const child = (name: string) => [...group.children].find((el) => el.classList.contains(`desks__${name}`))!;
    return { left: child('left'), lines: child('hatch'), right: child('right') };
  };
  const shape = (parts: ReturnType<typeof partsOf>, x: number, y: number, half: number, height: number) => {
    write.attr(parts.left, 'd', side(x, y, half, height));
    write.attr(parts.lines, 'd', hatch(x - 40 * half, y, 40 * half, height));
    write.attr(parts.right, 'd', side(x, y, half, height, true));
  };

  /** What the frames move, read from the markup, and the jobs' heads and tails, which only the scene draws. */
  function build() {
    const moves = one(svg, 'moves');
    const ways = all(svg, 'way');
    const add = (tag: string, name: string, attributes: Record<string, string | number>) => {
      const el = doc.createElementNS(SVG, tag);
      el.setAttribute('class', `desks__${name}`);
      for (const [key, value] of Object.entries(attributes)) el.setAttribute(key, String(value));
      moves.append(el);
      return el;
    };
    const casts = all(svg, 'cast');
    return {
      moves,
      ways,
      ripples: all(svg, 'ripple'),
      stops: all(svg, 'stop'),
      corners: ways.map((way) => way.getAttribute('d')!.match(/-?[\d.]+/g)!.map(Number)),
      runs: ways.map((way) => ({
        tail: Array.from({ length: TAIL.PARTS }, (_, i) => ({
          el: add('path', 'tail', { d: way.getAttribute('d')!, 'stroke-width': 2.8 - 0.22 * i }),
          opacity: 0.95 * (1 - i / TAIL.PARTS) ** 1.3,
        })),
        head: add('circle', 'head', { r: 5 }),
      })),
      desks: all(svg, 'desk').map((el, i) => {
        const c = DESKS[i];
        const branch = HUB + (c - 1) * STEP;
        const deck = one(el, 'deck');
        const post = one(el, 'post');
        return {
          i: c,
          j: 2 * MID - c,
          x: 300 + (2 * c - 2 * MID) * 20,
          deck,
          post,
          rim: one(el, 'rim'),
          edge: partsOf(deck),
          leg: partsOf(post),
          ghost: el.querySelector('.desks__ghost'),
          cast: casts[i],
          branch,
          centre: branch + (c - 1) * STEP,
          join: branch + 12 * STEP,
          arrive: 0,
          leave: 0,
          to: 0,
          height: NaN,
          tall: 0,
          lift: spring(),
          dippedAt: -Infinity,
          cells: all(el, 'cell').map((group) => {
            const k = Number((group as SVGElement).dataset.cell);
            return {
              el: group,
              k,
              ...partsOf(group),
              cap: one(group, 'cap'),
              joint: group.querySelector('.desks__joint'),
              y: LINE - LIFT - k * (TALL + GAP),
              grown: NaN,
            };
          }),
        };
      }),
      dots: [...one(svg, 'dots').children].map((el) => {
        const x = Number(el.getAttribute('cx'));
        const y = Number(el.getAttribute('cy'));
        return { el, x, y, ...onGrid(x, y), r: Number(el.getAttribute('r')), dx: spring(), dy: spring(), near: spring(), key: '' };
      }),
    };
  }
  type Built = ReturnType<typeof build>;
  type Desk = Built['desks'][number];

  let parts: Built | null = null;
  /** Where the job's way starts and ends, just outside what the box shows. */
  let first = 0;
  let final = ROUTE;
  let last = 0;
  /** The scene's time when its loop began; none while the still shows. */
  let began: number | null = null;
  let waves: Wave[] = [];
  /** The mouse in the window, or null; `moved` once the page has moved under it. */
  let client: Point | null = null;
  let moved = false;
  let printing = false;

  /** `grown`: how much of the cell there is; `lower`: how far it is below its place, as the cells under it grow. */
  const setCell = (x: number, cell: Desk['cells'][number], grown: number, lower: number) => {
    if (grown > 0) move(cell.el, 0, lower);
    if (cell.grown === grown) return;
    cell.grown = grown;
    const height = TALL * grown;
    const gap = GAP * grown;
    alpha(cell.el, clamp01(height));
    if (grown <= 0) return;
    if (cell.joint) write.attr(cell.joint, 'd', sides(x, cell.y + gap, HALF.joint, gap));
    shape(cell, x, cell.y, HALF.cell, height);
    move(cell.cap, 0, TALL - height);
  };
  const setDesk = (d: Desk, height: number) => {
    const z = Math.max(0, height);
    if (d.height === z) return;
    d.height = z;
    const rim = Math.min(RIM, z);
    const y = LINE - LIFT + rim;
    move(d.deck, 0, LIFT - z);
    alpha(d.deck, clamp01(z)); // flat in the slab, it is only its outline
    shape(d.edge, d.x, y, HALF.desk, rim);
    write.attr(d.rim, 'd', sides(d.x, y, HALF.desk, rim));
    alpha(d.post, z > rim ? 1 : 0);
    if (z > rim) shape(d.leg, d.x, LINE, HALF.post, z - rim);
    alpha(d.cast, clamp01(z / LIFT));
  };

  const pointOn = (way: number[], distance: number): Point => {
    let on = distance;
    for (let i = 0; i < way.length - 2; i += 2) {
      const dx = way[i + 2] - way[i];
      const dy = way[i + 3] - way[i + 1];
      const leg = Math.hypot(dx, dy);
      if (on <= leg) return { x: way[i] + (dx * on) / leg, y: way[i + 1] + (dy * on) / leg };
      on -= leg;
    }
    return { x: way[way.length - 2], y: way[way.length - 1] };
  };
  /** Shows the part of a lane between two distances. */
  const trace = (el: Element, a: number, b: number, opacity: number) => {
    const from = Math.max(0, a);
    const to = Math.min(ROUTE, b);
    if (to - from < 0.05 || opacity <= 0) return alpha(el, 0);
    alpha(el, opacity);
    write.css(el, 'stroke-dasharray', `${(to - from).toFixed(2)} ${(ROUTE + 10).toFixed(2)}`);
    write.css(el, 'stroke-dashoffset', (-from).toFixed(2));
  };
  /** Draws a job and the tail behind it, only between lo and hi. */
  const ride = ({ corners, runs }: Built, lane: number, on: number, length: number, lo: number, hi: number) => {
    const { head, tail } = runs[lane];
    const shown = length > 0 && on > lo && on < hi;
    alpha(head, shown ? clamp01(Math.min(on, ROUTE - on) / 16) : 0);
    if (shown) {
      const p = pointOn(corners[lane], on);
      move(head, p.x, p.y);
    }
    const step = length / TAIL.PARTS;
    tail.forEach(({ el, opacity }, i) => trace(el, Math.max(lo, on - step * (i + 1)), Math.min(hi, on - step * i), length > 0 ? opacity : 0));
  };

  /** How far the job has come; on their three lanes all three are this far. */
  const reached = ({ desks }: Built, t: number) => {
    if (t <= T.in0) return 0;
    if (t < T.out0) return first + travel(span(t, T.in0, T.in1)) * (desks[LAST].centre - first);
    if (t >= T.out1) return ROUTE;
    return desks[0].centre + travel(span(t, T.out0, T.out1)) * (final - desks[0].centre);
  };

  /** A point of the window in the drawing's units, or null when it is outside the box. */
  const local = (p: Point): Point | null => {
    const frame = box.getBoundingClientRect();
    if (p.x < frame.left || p.x > frame.right || p.y < frame.top || p.y > frame.bottom) return null;
    const drawn = svg.getBoundingClientRect();
    const k = VIEW.width / drawn.width;
    return { x: (p.x - drawn.left) * k, y: (p.y - drawn.top) * k + VIEW.top };
  };
  const deskAt = (desks: Desk[], p: Point) =>
    desks.findIndex((d) => {
      const away = Math.abs(p.x - d.x);
      const foot = LINE - d.height;
      const inside = 1 - away / (40 * HALF.desk);
      const onDeck = inside > 0 && p.y < LINE + 16 * HALF.desk * inside && p.y > foot - 16 * HALF.desk * inside;
      return onDeck || (away < 40 * HALF.cell && p.y <= foot && p.y > foot - d.tall - 16 * HALF.cell);
    });

  const draw = (b: Built, t: number, now: number, dt: number, mouse: Point | null) => {
    const { desks, dots } = b;
    const out = t >= T.out0;
    const front = reached(b, t);
    const from = t < T.tail0 ? 0 : t >= T.tail1 ? ROUTE : first + travel(span(t, T.tail0, T.tail1)) * (final - first);
    const riding = (t > T.in0 && t < T.in1) || (out && t < T.out1);
    const behind = riding ? reached(b, Math.max(t - 0.16, out ? T.out0 : T.in0 + 0.001)) : front;
    const length = Math.min(TAIL.LENGTH, Math.max(0, front - behind));

    // The jobs. Before the lanes part one head stands for all three (the last lane's), and after they join again one
    // does (the first lane's). Each is out of sight at its desk, and the dots it warmed cool as it gets there.
    const warm: [i: number, j: number, strength: number][] = [];
    desks.forEach((d, i) => {
      d.to = out ? Math.max(d.centre, front) : Math.min(d.centre, front);
      trace(b.ways[i], from, d.to, 1);
      const edge = d.centre - HALF.desk * STEP;
      if (out) ride(b, i, front, length, d.centre + HALF.post * STEP, i === 0 ? ROUTE : d.join);
      else ride(b, i, front, length, i === LAST ? 0 : d.branch, i === 0 ? d.branch : edge);
      if (!length || !(out || i === LAST || front > d.branch)) return;
      const seen = out ? clamp01((front - d.centre) / (2 * STEP)) : 1 - clamp01((front - edge) / (2 * STEP));
      for (let k = 0; k < 4; k++) {
        const on = front - k * GLOW.STEP;
        const strength = Math.min(1, length / 40) * seen * (1 - k * 0.22) * clamp01(Math.min(on, ROUTE - on) / (2 * STEP));
        if (strength < GLOW.FROM) continue;
        const p = pointOn(b.corners[i], on);
        const g = onGrid(p.x, p.y);
        warm.push([g.i, g.j, strength]);
      }
    });
    // the bends where a lane parts or joins are rings until a job has passed; a lane that runs on past one lights it too
    b.stops.forEach((el, i) => {
      const lane = i >> 1;
      const joins = i % 2 === 1;
      const on = joins ? desks[lane].join : desks[lane].branch;
      const lit = from < on && desks.some((d, k) => (joins ? k <= lane : k >= lane) && d.to > on);
      write.css(el, 'fill', lit ? '' : 'var(--desks-white)');
    });

    const over = mouse ? deskAt(desks, mouse) : -1;
    desks.forEach((d, i) => {
      const starts = CELLS_AT[i].map((after) => d.arrive + after);
      if (i === MIDDLE) starts.push(T.last);
      const done = starts[starts.length - 1] + ENTER;
      let lower = 0;
      d.tall = 0;
      for (const cell of d.cells) {
        const goes = d.leave + (TOP_CELL - cell.k) * 0.04; // the top cell goes first, and all go faster than they came
        const grown = quart(span(t, starts[cell.k], starts[cell.k] + ENTER)) * (1 - travel(span(t, goes, goes + 0.24)));
        if (cell.k) lower += GAP * (1 - grown);
        setCell(d.x, cell, grown, lower);
        if (grown > 0) d.tall = cell.k * (TALL + GAP) - lower + TALL * grown;
        lower += TALL * (1 - grown);
      }
      if (d.ghost) alpha(d.ghost, quart(span(t, done - 0.2, done + 0.04)) * (1 - quart(span(t, d.leave, d.leave + 0.16))));
      pull(d.lift, over === i ? 1 : 0, DESK_STIFF, 0.002, dt);
      const up = quart(span(t, d.arrive, d.arrive + ENTER)) * (1 - travel(span(t, d.leave + 0.08, d.leave + 0.38)));
      const ago = (now - d.dippedAt) * DIP.RATE;
      const dip = ago > 0 && ago < 12 ? DIP.DEPTH * ago * Math.exp(1 - ago) : 0;
      setDesk(d, LIFT * (up + (1 - 0.6 * up) * RISE * d.lift.at) - dip);
      // the rim is emerald while the job is in hand; the middle desk keeps it with its emerald cell
      const ends = i === MIDDLE ? d.leave : done;
      alpha(d.rim, quart(span(t, d.arrive, d.arrive + 0.16)) * (1 - quart(span(t, ends, ends + 0.24))));
    });

    // the emerald cell lands: one wave in the dots, two rings
    const rolls = waves.map((w) => ({ ...w, age: now - w.at, rise: 0.5 }));
    if (t >= T.hit && t < T.hit + WAVE.LIFE) rolls.push({ i: MID, j: MID, at: 0, age: t - T.hit, rise: 1 });
    b.ripples.forEach((el, i) => {
      const p = span(t, T.hit + i * 0.2, T.hit + i * 0.2 + 1.1);
      const on = p > 0 && p < 1;
      alpha(el, on ? 0.75 * (1 - p) : 0);
      if (!on) return;
      const rx = 76 + 120 * quart(p);
      write.attr(el, 'rx', rx.toFixed(2));
      write.attr(el, 'ry', (0.4 * rx).toFixed(2));
    });

    for (const d of dots) {
      let [tx, ty, near, up, hot] = [0, 0, 0, 0, 0];
      if (mouse) {
        const dx = mouse.x - d.x;
        const dy = mouse.y - d.y;
        const far = Math.hypot(dx, dy);
        if (far < MOUSE.REACH) {
          near = (1 - far / MOUSE.REACH) ** 2;
          const share = far > 0 ? Math.min(1, (MOUSE.PULL * near) / far) : 0; // never past the mouse itself
          tx = dx * share;
          ty = dy * share;
        }
      }
      pull(d.dx, tx, DOT_STIFF, 0.005, dt);
      pull(d.dy, ty, DOT_STIFF, 0.005, dt);
      pull(d.near, near, DOT_STIFF, 0.005, dt);
      for (const r of rolls) {
        const away = Math.hypot(d.i - r.i, d.j - r.j);
        const w = (r.age - away / WAVE.SPEED) / WAVE.SPAN;
        if (w > 0 && w < 1) up = Math.max(up, Math.sin(Math.PI * w ** r.rise) * Math.max(0.35, 1 - away / 18));
      }
      for (const [i, j, strength] of warm) hot = Math.max(hot, strength * Math.exp(-((d.i - i) ** 2 + (d.j - j) ** 2) / 3.2));
      hot = clamp01((hot - GLOW.FROM) / (1 - GLOW.FROM)); // from nothing, so no dot changes at once
      const r = d.r * (1 + Math.max(0.9 * up, MOUSE.GROW * d.near.at + 0.6 * up)) + GLOW.R * hot;
      const green = Math.round(100 * clamp01(3 * hot));
      const key = `${[d.dx.at, d.dy.at - 5 * up, r].map((v) => v.toFixed(2)).join(' ')} ${green}`;
      if (key === d.key) continue;
      d.key = key;
      move(d.el, d.dx.at, d.dy.at - 5 * up);
      write.attr(d.el, 'r', r.toFixed(2));
      write.css(d.el, 'fill', green ? `color-mix(in oklab, var(--desks-emerald) ${green}%, var(--desks-dot))` : '');
    }
  };

  const scene: Scene = {
    name: 'desks',
    measure() {
      if (printing) return;
      const b = (parts ??= build());
      // the box's left side in the drawing's units, and from it how far along a lane the box begins
      const left = svg.clientWidth ? (VIEW.width / 2) * (1 - box.clientWidth / svg.clientWidth) : 0;
      const along = left <= LEFT ? 0 : left <= LEFT + HUB ? left - LEFT : HUB + ((left - LEFT - HUB) / 20) * STEP;
      first = Math.max(0, along - 12);
      final = Math.min(ROUTE, ROUTE - first + 40);
      for (const d of b.desks) {
        d.arrive = T.in0 + (T.in1 - T.in0) * when((d.centre - HALF.desk * STEP - first) / (b.desks[LAST].centre - first));
        d.leave = T.tail0 + (T.tail1 - T.tail0) * when((d.centre - first) / (final - first));
      }
    },
    frame(time) {
      if (printing) return;
      const b = (parts ??= build());
      if (began === null) {
        const { top, bottom } = box.getBoundingClientRect();
        began = time - (bottom > 0 && top < win.innerHeight ? T.tail0 : 0);
      }
      const dt = Math.min(0.05, Math.max(0, time - last));
      last = time;
      if (client && moved) {
        const under = doc.elementFromPoint(client.x, client.y);
        if (!under || !box.parentElement?.contains(under)) forget();
      }
      moved = false;
      waves = waves.filter((w) => time - w.at < WAVE.LIFE);
      draw(b, (time - began) % LOOP, time, dt, client && local(client));
    },
    still() {
      forget();
      write.restore();
      parts?.moves.replaceChildren();
      parts = null;
      began = null;
      waves = [];
    },
  };

  /** A touch or a pen anywhere, a window left or a hidden tab ends what the mouse had started. */
  const onOther = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse') forget();
  };
  const onShift = () => {
    moved = true;
  };
  const onTab = () => {
    if (doc.hidden) forget();
  };
  const listen = (on: boolean) => {
    const change = on ? 'addEventListener' : 'removeEventListener';
    const passive = { passive: true };
    win[change]('pointermove', onOther as EventListener, passive);
    win[change]('pointerdown', onOther as EventListener, passive);
    win[change]('scroll', onShift, passive);
    win[change]('resize', onShift, passive);
    win[change]('blur', forget);
    doc[change]('visibilitychange', onTab);
  };
  function forget() {
    if (!client) return;
    client = null;
    listen(false);
  }

  return {
    scene,
    forget,
    /** Paper gets the still: the slab can be empty before the card has been on screen. */
    print(on: boolean) {
      if (on) scene.still();
      printing = on;
    },
    point(x: number, y: number) {
      if (!client) listen(true);
      client = { x, y };
    },
    press(x: number, y: number) {
      const p = local({ x, y });
      if (!p || !parts) return;
      const { desks } = parts;
      const on = deskAt(desks, p);
      const nearest = on >= 0 ? on : desks.reduce((best, d, i) => (Math.abs(p.x - d.x) < Math.abs(p.x - desks[best].x) ? i : best), 0);
      desks[nearest].dippedAt = last;
      // the wave starts on the pressed desk, or where the press lands on the slab; beside it there are no dots to carry one
      const { i, j } = on >= 0 ? desks[on] : onGrid(p.x, p.y);
      if (Math.max(Math.abs(i - MID), Math.abs(j - MID)) <= MID) waves = [...waves.slice(-3), { i, j, at: last }];
    },
  };
}

/** Plays the desks in the card's box while they are on screen, from when 40% of the box has been or the visitor has
 * stopped there. The card takes the mouse, since its link lies over all of it. */
export function mountDesks(card: HTMLElement, options: MountOptions = {}): SceneHandle | undefined {
  const box = card.querySelector<HTMLElement>('.desks');
  const svg = box?.querySelector('svg');
  if (!box || !svg) return;
  const { scene, point, press, forget, print } = desksScene(box, svg);
  const handle = mountScene(box, scene, { armAt: 0.4, armAfter: 0.4, ...options });
  card.addEventListener('pointermove', (e) => e.pointerType === 'mouse' && handle.live && point(e.clientX, e.clientY), { passive: true });
  card.addEventListener('pointerdown', (e) => e.pointerType === 'mouse' && e.button === 0 && handle.live && press(e.clientX, e.clientY), { passive: true });
  card.addEventListener('pointerleave', forget);
  const win = box.ownerDocument.defaultView!;
  win.addEventListener('beforeprint', () => print(true));
  win.addEventListener('afterprint', () => {
    print(false);
    if (!handle.live) return;
    scene.measure?.();
    scene.frame(handle.time);
  });
  return handle;
}
