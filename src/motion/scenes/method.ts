/**
 * "Audit, build, operate" on Home, in motion (rulings 139a and 150b; the design is round3/d-small-motions in the design
 * workspace, its 18 s version). One green square, the job, moves the way each stage works: in Audit it stops at three
 * points and a frame closes around it, in Build it divides in two, the parts go along both branches and become one
 * again, and in Operate it goes round at an even speed. The stage it is in has its time ("1 to 2 weeks") in ink.
 *
 * - The drawing itself is never changed or hidden. The job and its frame are on an empty copy of it, laid over it, and
 *   each stage's time gets an ink copy over it. Nothing is added until the scene first plays, so on screen, and none of
 *   it shows at 0 or through the rest at the end of a round, so those frames are the drawing as it is without script.
 * - Reduced motion takes everything out again, also mid-round, and a round then starts from its beginning.
 * - Only transform, opacity and stroke-dashoffset change from frame to frame.
 * - The desktop drawing and the phone's play the same table of times; only the distances differ. They are drawn in
 *   their own units, so a scaled drawing needs no measuring.
 */
import { EASE_HOUSE, bezier, createWriter, fixed, mountScene, prog, steady, type MountOptions, type SceneHandle } from '../scene';

/** Ease-in-out sine, for everything that travels: its top speed is 1.6 times its average. */
const MOVE = bezier(0.37, 0, 0.63, 1);

type Point = readonly [x: number, y: number];
type Span = readonly [from: number, to: number];

/** A round, in seconds. */
export const LOOP = 18;
/** The job appears at the start of the line and sets off, and it fades in over the second. */
const IN = 0.4;
const FADE_IN = 0.25;
/** Audit: to the first point, the second, the third, and into the first block. */
const AUDIT: readonly Span[] = [[0.4, 1.15], [1.75, 2.5], [3.1, 3.85], [4.45, 5.2]];
/** A check starts as the job reaches a point: the frame fades in, closes, and fades out as the job leaves. */
const CHECK = { fade: 0.15, close: 0.42, stay: 0.6, out: 0.2 };
/** Build: the job divides, the first part leaves at once and the second after the lag. A part's own times, from its
 * start: to its first point, its second, its third, and the second block. */
const SPLIT = 5.5;
const LAG = 0.3;
const BUILD: readonly Span[] = [[0, 1.3], [1.5, 2.3], [2.5, 3.3], [3.5, 4.75]];
const JOINED = SPLIT + LAG + BUILD[3][1];
/** How long the change of size takes as it divides, and as it becomes one. */
const RESIZE = 0.28;
/** Operate: to the circle, one and a half rounds (with the time to speed up and to slow down), out along the arrow. */
const TO_CIRCLE: Span = [10.9, 11.65];
const ROUNDS: Span = [11.8, 15.6];
const RAMP = 0.6;
const ARROW: Span = [15.75, 16.5];
const FADE_OUT = 0.3;
/** When each stage's time is in ink, and how long its change takes. */
const STAGES: readonly Span[] = [[IN, SPLIT], [SPLIT, TO_CIRCLE[0]], [TO_CIRCLE[0], ARROW[1] - FADE_OUT]];
const STAGE_FADE = 0.3;

/* ---------- the ways through each drawing, in its own units ---------- */

/** A curve as the points of a fine line, its first point left out: the line before it ends there. */
const curve = (a: Point, b: Point, c: Point, d: Point): Point[] =>
  Array.from({ length: 64 }, (_, i) => {
    const t = (i + 1) / 64;
    const u = 1 - t;
    const mix = (k: 0 | 1) => u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k];
    return [mix(0), mix(1)];
  });

/** The point any share of the way along a line. */
function way(...points: Point[]): (share: number) => Point {
  const sums = [0];
  for (let i = 1; i < points.length; i++) sums.push(sums[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  return (share) => {
    const along = share * sums[sums.length - 1];
    let i = 1;
    while (i < sums.length - 1 && sums[i] < along) i++;
    const k = (along - sums[i - 1]) / (sums[i] - sums[i - 1]);
    const [from, to] = [points[i - 1], points[i]];
    return [from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k];
  };
}
type Way = ReturnType<typeof way>;

interface Ways {
  /** The job's size, and its parts' in Build: the two parts together have about the area of the whole. */
  readonly size: number;
  readonly part: number;
  readonly audit: readonly Way[];
  readonly branches: readonly (readonly Way[])[];
  readonly toCircle: Way;
  /** The circle, and the angle the job comes in at. It goes clockwise. */
  readonly circle: { readonly x: number; readonly y: number; readonly r: number; readonly from: number };
  readonly arrow: Way;
  /** The check's frame, from where the line comes in, and its length. */
  readonly frame: string;
  readonly around: number;
}

const ACROSS: Ways = {
  size: 14,
  part: 10,
  audit: [[8, 44], [44, 108], [108, 172], [172, 236]].map(([from, to]) => way([from, 84], [to, 84])),
  branches: [34, 134].map((y) => [
    way([236, 84], [246, 84], ...curve([246, 84], [290, 84], [300, y], [344, y]), [394, y]),
    way([394, y], [484, y]),
    way([484, y], [574, y]),
    way([574, y], [620, y], ...curve([620, y], [664, y], [674, 84], [718, 84])),
  ]),
  toCircle: way([718, 84], [800, 84]),
  circle: { x: 872, y: 84, r: 72, from: Math.PI },
  arrow: way([944, 84], [1012, 84]),
  frame: 'M-12 0V-12H12V12H-12Z',
  around: 96,
};

const DOWN: Ways = {
  size: 12,
  part: 9,
  audit: [[6, 20], [20, 54], [54, 88], [88, 128]].map(([from, to]) => way([20, from], [20, to])),
  branches: [6, 34].map((x) => [
    way([20, 128], [20, 138], ...curve([20, 138], [20, 160], [x, 160], [x, 182]), [x, 192]),
    way([x, 192], [x, 216]),
    way([x, 216], [x, 240]),
    way([x, 240], [x, 248], ...curve([x, 248], [x, 270], [20, 270], [20, 290]), [20, 300]),
  ]),
  toCircle: way([20, 300], [20, 330]),
  circle: { x: 20, y: 346, r: 16, from: -Math.PI / 2 },
  arrow: way([20, 362], [20, 412]),
  frame: 'M0 -10H10V10H-10V-10Z',
  around: 80,
};

/* ---------- the times ---------- */

const move = (along: Way, [from, to]: Span, t: number) => along(MOVE(prog(t, from, to - from)));

/** Where one part is in Build, `t` seconds after it left the first block. */
function inBuild(branch: readonly Way[], t: number): Point {
  let i = 0;
  while (i < BUILD.length - 1 && t >= BUILD[i + 1][0]) i++;
  return move(branch[i], BUILD[i], t);
}

/** Where the job is, and in Build its first part. */
function whereAt(ways: Ways, t: number): Point {
  if (t < SPLIT) {
    let i = 0;
    while (i < AUDIT.length - 1 && t >= AUDIT[i + 1][0]) i++;
    return move(ways.audit[i], AUDIT[i], t);
  }
  if (t < TO_CIRCLE[0]) return inBuild(ways.branches[0], t - SPLIT);
  if (t < ROUNDS[0]) return move(ways.toCircle, TO_CIRCLE, t);
  if (t < ARROW[0]) {
    const { x, y, r, from } = ways.circle;
    const angle = from + 3 * Math.PI * steady(t - ROUNDS[0], ROUNDS[1] - ROUNDS[0], RAMP);
    return [x + r * Math.cos(angle), y + r * Math.sin(angle)];
  }
  return move(ways.arrow, ARROW, t);
}

/* ---------- the scene ---------- */

export function mountMethod(body: Element, options: MountOptions = {}): SceneHandle {
  const doc = body.ownerDocument;
  const write = createWriter();
  const built: Element[] = [];
  let drawings: { ways: Ways; frame: Element; part: Element; job: Element }[] = [];
  let inks: Element[] = [];
  /** The scene time this round began at: a round starts again after reduced motion is switched off. */
  let began: number | null = null;

  const add = <T extends Element>(parent: Element, el: T): T => {
    el.setAttribute('data-method-added', '');
    parent.append(el);
    built.push(el);
    return el;
  };
  const shape = (parent: Element, tag: string, className: string, attributes: Record<string, string | number>) => {
    const el = doc.createElementNS('http://www.w3.org/2000/svg', tag);
    el.setAttribute('class', className);
    for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, String(value));
    parent.append(el);
    return el;
  };
  const place = (el: Element, [x, y]: Point, scale: number, opacity: number) => {
    write.css(el, 'transform', `translate(${fixed(x, 2)}px, ${fixed(y, 2)}px) scale(${fixed(scale, 4)})`);
    write.css(el, 'opacity', fixed(opacity));
  };

  const build = () => {
    drawings = ([['across', ACROSS], ['down', DOWN]] as const).map(([name, ways]) => {
      const over = body.querySelector(`.home-method__drawing--${name}`)!.cloneNode(false) as Element;
      over.classList.add('home-method__over');
      add(body, over);
      const square = (size: number) => ({ x: -size / 2, y: -size / 2, width: size, height: size });
      return {
        ways,
        frame: shape(over, 'path', 'home-method__frame', { d: ways.frame, 'stroke-dasharray': ways.around }),
        part: shape(over, 'rect', 'home-method__job', square(ways.size)),
        job: shape(over, 'rect', 'home-method__job', square(ways.size)),
      };
    });
    inks = [...body.querySelectorAll('.home-method__duration')].map((duration) => {
      const text = duration.textContent;
      const ink = add(duration, doc.createElement('span'));
      ink.className = 'home-method__ink';
      ink.setAttribute('aria-hidden', 'true');
      ink.textContent = text;
      return ink;
    });
  };

  const draw = ({ ways, frame, part, job }: (typeof drawings)[number], t: number) => {
    const divided = EASE_HOUSE(prog(t, SPLIT, RESIZE)) - EASE_HOUSE(prog(t, JOINED, RESIZE));
    const size = 1 - (1 - ways.part / ways.size) * divided;
    const shown = Math.min(prog(t, IN, FADE_IN), 1 - prog(t, ARROW[1] - FADE_OUT, FADE_OUT));
    place(job, whereAt(ways, t), size, shown);
    // the second part is under the first until it leaves, and it goes once the two are one again
    const second = t >= SPLIT && t < JOINED + RESIZE;
    place(part, inBuild(ways.branches[1], t - SPLIT - LAG), size, second ? 1 : 0);

    const check = AUDIT.slice(0, 3).findIndex(([, at]) => t >= at && t < at + CHECK.stay + CHECK.out);
    const at = check < 0 ? Infinity : AUDIT[check][1];
    place(frame, ways.audit[Math.max(check, 0)](1), 1, Math.min(prog(t, at, CHECK.fade), 1 - prog(t, at + CHECK.stay, CHECK.out)));
    write.css(frame, 'stroke-dashoffset', fixed(ways.around * (1 - MOVE(prog(t, at, CHECK.close))), 2));
  };

  return mountScene(
    body,
    {
      name: 'method',
      frame(time) {
        // the first frame, drawn before the scene plays, is the drawing as it is
        began ??= time;
        if (!built.length) {
          if (time === began) return;
          build();
        }
        const t = (time - began) % LOOP;
        for (const drawing of drawings) draw(drawing, t);
        inks.forEach((ink, i) => {
          const [from, to] = STAGES[i];
          write.css(ink, 'opacity', fixed(EASE_HOUSE(prog(t, from, STAGE_FADE)) * (1 - EASE_HOUSE(prog(t, to, STAGE_FADE)))));
        });
      },
      still() {
        write.restore();
        for (const el of built) el.remove();
        built.length = 0;
        drawings = [];
        inks = [];
        began = null;
      },
    },
    options,
  );
}
