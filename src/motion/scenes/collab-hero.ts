/**
 * The Collaboration hero loop (round2/collab-hero-motion, 9.6 s): the Agent goes from "Book a call" to the switch's
 * "Join your team" and presses it; the ink segment slides, the Projects rows fade, the window's foot rises carrying the
 * action row, "Book a call" glides right and turns from ink to outline, "Resume (PDF)" arrives in its place and the
 * team line rises in. The pointer stays on the control while the line is read, presses "Projects", the switch runs
 * back (each row arriving once the action row has passed it), and the Agent returns to rest on "Book a call".
 *
 * The page lays each side out itself (the window's data-side, collaboration.css). The loop measures both layouts once,
 * then plays on the Projects side's layout (data-film holds it whichever side the film shows) and moves every part by
 * transform from there to where the film has it, so no part changes its place in the layout while the film runs: a
 * move no visitor caused counts as layout shift. data-side still names the side the film shows. The first frame is
 * the poster (the board's still).
 *
 * The visitor's first press on the switch (hero-switch.ts) fires "collaboration:took-over" before the side changes:
 * the loop stops there, synchronously, and puts the window back as the page draws it (no inline style, the side the
 * markup had), so the press switches the visitor's own window. The Agent keeps the place it had while the page fades
 * it out (collaboration.css, [data-visitor-took-over]).
 */
import { TOOK_OVER_EVENT } from '../../components/collaboration/hero-switch';
import {
  bezier,
  boxIn,
  clamp01,
  createWriter,
  drawnForDesktop,
  EASE_PRESS,
  EASE_TRAVEL,
  EASE_UI,
  fixed,
  mountScene,
  pressAt,
  prog,
  type MountOptions,
  type Scene,
  type SceneHandle,
} from '../scene';

type Side = 'projects' | 'team';

const S = {
  G1: [1.0, 1.8],
  C1: 1.86,
  SW1: 1.9,
  G2: [5.6, 6.05],
  C2: 6.11,
  SW2: 6.15,
  G3: [6.85, 7.65],
} as const;
export const LOOP = 9.6;
/** The board's still on the film's clock (the pointer at rest on "Book a call", the Projects side). */
export const POSTER = 0.5;
/** Inside a switch, from its start: [start, duration] of each part (to Join your team, then B_ for the way back). */
const T = {
  THUMB: [0, 0.24],
  OUT: [0, 0.12],
  H: [0.12, 0.32],
  X: [0.06, 0.26],
  COL: [0.1, 0.12],
  RES: [0.24, 0.16],
  LINE: [0.14, 0.16],
  B_OUT: [0, 0.1],
  B_X: [0.04, 0.26],
  B_COL: [0.1, 0.12],
  B_H: [0.1, 0.32],
  ROW_IN: 0.16,
} as const;

/** emil: moving on screen (the segment, the action row's items). */
const EASE_MOVE = bezier(0.77, 0, 0.175, 1);
/** Exits: a linear fade never drops from full to half in one frame. */
const LIN = (k: number) => k;
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

/** Where the window's parts sit in one side's layout (window pixels; the items in the action row's). */
interface Layout {
  height: number;
  acts: number;
  book: number;
  cells: number;
}

export interface CollabScene extends Scene {
  /** The visitor took over: the window goes back to the page's drawing, the Agent stays where it is. */
  handOver(): void;
}

export function collabHero(root: HTMLElement): CollabScene {
  const doc = root.ownerDocument;
  const view = doc.defaultView!;
  const desk = root.querySelector<HTMLElement>('.cs__desk') ?? root;
  const q = (sel: string) => root.querySelector<HTMLElement>(sel)!;
  const win = q('[data-collab-window]');
  const thumb = q('[data-collab-switch-thumb]');
  const labels = q('[data-collab-switch] .cs-seg__labels:not([data-collab-switch-thumb])');
  const options = [...labels.children] as HTMLElement[];
  const rows = [...root.querySelectorAll<HTMLElement>('[data-collab-row]')];
  const line = q('[data-collab-side="team"]');
  const acts = q('[data-collab-actions]');
  const resume = q('[data-collab-action="resume"]');
  const book = q('[data-collab-action="book"]');
  const cells = q('[data-collab-action="cells"]');
  const agent = q('[data-collab-agent]');
  const arrow = q('[data-collab-agent-arrow]');
  /** The window's parts, and the Agent: kept apart so a hand-over can put back the one and not the other. */
  const write = createWriter();
  const pointer = createWriter();
  const drawn = (win.dataset.side as Side | undefined) ?? 'projects';
  let side: Side = drawn;
  let handedOver = false;

  let P: Layout = { height: 0, acts: 0, book: 0, cells: 0 };
  let J: Layout = { height: 0, acts: 0, book: 0, cells: 0 };
  let segs: [number, number][] = [
    [0, 0],
    [0, 0],
  ];
  let segW = 0;
  let rowIn: number[] = rows.map(() => T.B_H[0] + T.B_H[1]);
  let rest: [number, number] = [0, 0];
  let path: [number, number, number, number][] = [];
  let base = { x: 0, y: 0 };

  const setSide = (next: Side) => {
    if (side === next) return;
    side = next;
    win.dataset.side = next;
  };
  const layoutOf = (s: Side): Layout => {
    setSide(s);
    return { height: win.offsetHeight, acts: acts.offsetTop, book: book.offsetLeft, cells: cells.offsetLeft };
  };

  /** Every moving part's value at L, 0 for the Projects side and 1 for the team side, as the film has them. */
  function sideAt(L: number) {
    const toTeam = L >= S.SW1 && L < S.SW2;
    const back = L >= S.SW2;
    const t = toTeam ? L - S.SW1 : back ? L - S.SW2 : -1;
    const at = ([a, d]: readonly [number, number], ease: (k: number) => number) => ease(prog(t, a, d));
    if (t < 0) return { thumb: 0, rows: rows.map(() => 1), line: 0, h: 0, x: 0, col: 0, res: 0, back: false, layout: 'projects' as Side };
    if (toTeam)
      return {
        thumb: at(T.THUMB, EASE_MOVE),
        rows: rows.map(() => 1 - at(T.OUT, LIN)),
        line: at(T.LINE, EASE_UI),
        h: at(T.H, EASE_UI),
        x: at(T.X, EASE_MOVE),
        col: at(T.COL, EASE_PRESS),
        res: at(T.RES, EASE_UI),
        back: false,
        // the page draws the team side once the rows have gone
        layout: (t >= T.OUT[1] ? 'team' : 'projects') as Side,
      };
    return {
      thumb: 1 - at(T.THUMB, EASE_MOVE),
      rows: rowIn.map((t0) => EASE_UI(prog(t, t0, T.ROW_IN))),
      line: 1 - at(T.B_OUT, LIN),
      h: 1 - at(T.B_H, EASE_UI),
      x: 1 - at(T.B_X, EASE_MOVE),
      col: 1 - at(T.B_COL, EASE_PRESS),
      res: 1 - at(T.B_OUT, LIN),
      back: true,
      // and the Projects side again once the line and Resume (PDF) have left
      layout: (t >= T.B_OUT[1] ? 'projects' : 'team') as Side,
    };
  }

  function apply(L: number) {
    const s = sideAt(L);
    setSide(s.layout);
    // the switch: the ink segment slides by its clip; the labels never move
    const x = lerp(segs[0][0], segs[1][0], s.thumb);
    const w = lerp(segs[0][1], segs[1][1], s.thumb);
    write.css(thumb, 'clip-path', `inset(0 ${fixed(segW - x - w, 2)}px 0 ${fixed(x, 2)}px)`);
    // the window's foot is the only edge that moves
    write.css(win, 'height', `${fixed(lerp(P.height, J.height, s.h), 2)}px`);
    rows.forEach((row, i) => {
      const o = s.rows[i];
      write.css(row, 'opacity', fixed(o));
      write.css(row, 'transform', s.back && o > 0 && o < 1 ? `translate3d(0, ${fixed((1 - o) * 4, 2)}px, 0)` : 'none');
    });
    write.css(line, 'opacity', fixed(s.line));
    write.css(line, 'transform', !s.back && s.line > 0 && s.line < 1 ? `translate3d(0, ${fixed((1 - s.line) * 4, 2)}px, 0)` : 'none');
    write.css(line, 'visibility', s.line <= 0 ? 'hidden' : 'visible');
    // the action row rides with the foot; its items glide to their places on the new side (all from the Projects
    // side's layout, which the film keeps whichever side it shows)
    const dy = lerp(P.acts, J.acts, s.h) - P.acts;
    write.css(acts, 'transform', Math.abs(dy) > 0.005 ? `translate3d(0, ${fixed(dy, 2)}px, 0)` : 'none');
    const dBook = lerp(P.book, J.book, s.x) - P.book;
    const dCells = lerp(P.cells, J.cells, s.x) - P.cells;
    write.css(book, 'transform', Math.abs(dBook) > 0.005 ? `translate3d(${fixed(dBook, 2)}px, 0, 0)` : 'none');
    write.css(cells, 'transform', Math.abs(dCells) > 0.005 ? `translate3d(${fixed(dCells, 2)}px, 0, 0)` : 'none');
    // "Book a call" from ink to outline
    const ground = fixed(s.col * 100, 2);
    write.css(book, 'background', `color-mix(in srgb, var(--d1-button), var(--d1-ground) ${ground}%)`);
    write.css(book, 'color', `color-mix(in srgb, var(--d1-terminal-ink), var(--d1-ink) ${ground}%)`);
    write.css(resume, 'opacity', fixed(s.res));
    write.css(resume, 'transform', s.res > 0 && s.res < 1 ? `scale(${fixed(0.97 + 0.03 * s.res, 4)})` : 'none');
    write.css(resume, 'visibility', s.res <= 0 ? 'hidden' : 'visible');
  }

  function pointerAt(L: number): [number, number] {
    let [x, y] = rest;
    let [px, py] = rest;
    for (const [a, b, tx, ty] of path) {
      if (L <= a) break;
      const k = EASE_TRAVEL(prog(L, a, b - a));
      x = lerp(px, tx, k);
      y = lerp(py, ty, k);
      px = tx;
      py = ty;
      if (L < b) break;
    }
    return [x, y];
  }

  return {
    name: 'collaboration',
    measure() {
      write.restore();
      delete win.dataset.film;
      // the two sides as the page lays them out
      P = layoutOf('projects');
      const rowBottoms = rows.map((r) => r.offsetTop + r.offsetHeight);
      J = layoutOf('team');
      setSide(drawn);
      win.dataset.film = '';
      // on the way back each row arrives once the action row, riding down with the foot, has passed it
      rowIn = rowBottoms.map((bottom) => {
        for (let k = 0; k <= T.B_H[1] + 0.001; k += 0.002)
          if (lerp(J.acts, P.acts, EASE_UI(clamp01(k / T.B_H[1]))) >= bottom - 10) return Number((T.B_H[0] + k).toFixed(3));
        return T.B_H[0] + T.B_H[1];
      });
      segs = options.map((o) => [o.offsetLeft, o.offsetWidth] as [number, number]);
      segW = thumb.offsetWidth;
      // the tip in the segment's upper part, so the Agent tag hangs over the title bar, never over the words below
      const seg = boxIn(labels, desk);
      const tipY = seg.y + (drawnForDesktop(view, desk) ? 8 : 3);
      const join: [number, number] = [seg.x + segs[1][0] + segs[1][1] - 12, tipY];
      const projects: [number, number] = [seg.x + segs[0][0] + segs[0][1] - 12, tipY];
      /* the Agent rests where the page draws it, on "Book a call" (the board's place; the film computes its rest from
         the button, 7 px right and 2 px lower on the desktop, 4 px lower on the phone) */
      const a = boxIn(agent, desk);
      base = { x: a.x, y: a.y };
      rest = [a.x + 1.5, a.y + 1.5];
      path = [
        [S.G1[0], S.G1[1], ...join],
        [S.G2[0], S.G2[1], ...projects],
        [S.G3[0], S.G3[1], ...rest],
      ];
    },
    start: () => 0,
    frame(t) {
      const L = t % LOOP;
      apply(L);
      const [x, y] = pointerAt(L);
      pointer.css(agent, 'transform', `translate3d(${fixed(x - 1.5 - base.x, 2)}px, ${fixed(y - 1.5 - base.y, 2)}px, 0)`);
      const press = Math.max(pressAt(L, S.C1), pressAt(L, S.C2));
      pointer.css(arrow, 'transform', press ? `scale(${fixed(1 - 0.1 * press, 4)})` : 'none');
    },
    still() {
      write.restore();
      pointer.restore();
      delete win.dataset.film;
      if (!handedOver) setSide(drawn);
    },
    handOver() {
      handedOver = true;
      write.restore();
      delete win.dataset.film;
      setSide(drawn);
    },
  };
}

export function mountCollabHero(root: HTMLElement, options: MountOptions = {}): SceneHandle {
  const scene = collabHero(root);
  const computer = root.closest('[data-computer]');
  const handle = mountScene(root, scene, options);
  const takeOver = () => {
    handle.stop();
    scene.handOver();
  };
  if (computer?.hasAttribute('data-visitor-took-over')) takeOver();
  else (computer ?? root.ownerDocument).addEventListener(TOOK_OVER_EVENT, takeOver, { once: true });
  return handle;
}
