/**
 * The Blog hero computer's loop, ported from the design workspace's film (round2/hero-motion-contact-blog,
 * src/blog.src.html with src/common.js; blog-notes.md holds the beat table). "Written up as I go": every frame is a
 * function of the loop time L, 12.5 s. The Agent opens 01 and goes back to "RSS feed", where it stays while the
 * draft is written on, a character at a time on a seeded rhythm, through the board's frame and past it, ending a
 * paragraph (on the desktop starting the next); then it closes the draft into 01 and rests on "RSS feed". The caret
 * writes, never the Agent. The phone plays the same beats on its own drawing: it leaves by minimize, and its third
 * line opens its own room before it is written, the window's foot following.
 *
 * The board's frame is L 5.40, in the pause after the second line's first words, and the page draws it; the scene
 * starts there, so its first frame is the still. Line widths are written in % of the column, as the still draws them;
 * the caret is moved by a transform from where the still lays it out. Both compositions are in the markup; the scene
 * drives the one the page shows and leaves the other as drawn.
 */
import {
  boxIn,
  createWriter,
  DESKTOP,
  EASE_TRAVEL,
  EASE_UI,
  EASE_WINDOW,
  fixed,
  glide,
  mountScene,
  pressAt,
  prog,
  seeded,
  type Box,
  type Leg,
  type MountOptions,
  type Scene,
  type SceneHandle,
} from '../scene';

const LOOP = 12.5;
const POSTER = 5.4;
const S = {
  G1: [0.6, 1.3],
  CLICK: 1.42,
  OPEN: 1.5,
  G2: [1.75, 2.45],
  G3: [10.05, 10.7],
  CX: 10.82,
  CLOSE: 10.88,
  G4: [11.0, 11.75],
} as const;
const OPEN_DUR = 0.15;
const CLOSE_DUR = 0.12;
const SEL_DUR = 0.075;
const BLINK = 0.53;
/** Each struck key's width arrives over the time to the next key, within these bounds. */
const KEY_MIN = 0.03;
const KEY_MAX = 0.09;

/** A segment of writing: paragraph, line, from and to (fractions of the column), start and end (s). */
type Segment = readonly [p: number, l: number, from: number, to: number, t0: number, t1: number];
interface Draft {
  /** The film's column (px) and character width: they set how many keys each segment takes. */
  readonly col: number;
  readonly chw: number;
  /** The line the draft opens on, part written: paragraph, line, fraction. */
  readonly open: readonly [number, number, number];
  readonly segs: readonly Segment[];
  /** A new paragraph: the caret moves there before its first word. */
  readonly enter: readonly (readonly [number, number])[];
  /** The phone's third line opens its room (its height and the gap above it) before it is written. */
  readonly grow?: { readonly at: number; readonly dur: number; readonly line: string; readonly h: number; readonly gap: number };
}
const DRAFTS: Record<'desk' | 'phone', Draft> = {
  desk: {
    col: 322,
    chw: 5.8,
    open: [2, 0, 0.38],
    segs: [
      [2, 0, 0.38, 0.91, 2.6, 3.95],
      [2, 1, 0, 0.44, 4.1, 5.15],
      [2, 1, 0.44, 0.96, 6.3, 7.55],
      [2, 2, 0, 0.3, 7.7, 8.3],
      [3, 0, 0, 0.46, 8.95, 9.75],
    ],
    enter: [[3, 8.75]],
  },
  phone: {
    col: 314,
    chw: 5.6,
    open: [1, 0, 0.3],
    segs: [
      [1, 0, 0.3, 0.92, 2.6, 3.95],
      [1, 1, 0, 0.4, 4.1, 5.15],
      [1, 1, 0.4, 0.95, 6.3, 7.55],
      [1, 2, 0, 0.34, 7.9, 8.45],
    ],
    enter: [],
    grow: { at: 7.72, dur: 0.15, line: '1-2', h: 7, gap: 7 },
  },
};

/** The keys of each segment, on the film's seeded rhythm (a longer gap after a word of four to eight characters). */
function keysOf(d: Draft) {
  return d.segs.map(([p, l, a, b, t0, t1], k) => {
    const w0 = Math.round(a * d.col);
    const w1 = Math.round(b * d.col);
    const n = Math.max(1, Math.round((w1 - w0) / d.chw));
    const rnd = seeded(11 + 7 * k);
    let word = 0;
    const gaps = Array.from({ length: n }, () => {
      word++;
      const space = word > 3 + Math.floor(rnd() * 5) ? ((word = 0), 2.2) : 1;
      return space * (0.7 + 0.6 * rnd());
    });
    const sum = gaps.reduce((x, y) => x + y, 0);
    let t = t0;
    const times = gaps.map((g) => (t += (g / sum) * (t1 - t0)));
    // each key adds a character's share of the column; the last lands the line on its drawn width
    const step = d.chw / d.col;
    return { line: `${p}-${l}`, p, from: a, to: b, n, step, last: b - a - (n - 1) * step, t0, times };
  });
}

/** The draft at L: each written line's width (fraction of the column), the caret's line, and whether keys are struck. */
function draftAt(d: Draft, keys: ReturnType<typeof keysOf>, L: number) {
  const widths = new Map<string, number>([[`${d.open[0]}-${d.open[1]}`, d.open[2]]]);
  let caret = `${d.open[0]}-${d.open[1]}`;
  let paragraph = d.open[0];
  let lastKey: number = S.OPEN;
  let typing = false;
  for (const s of keys) {
    if (L < s.t0) break;
    let k = 0;
    while (k < s.n && L >= s.times[k]) k++;
    let grown = 0;
    for (let i = 0; i < k; i++) {
      const dur = Math.min(KEY_MAX, Math.max(KEY_MIN, i < s.n - 1 ? s.times[i + 1] - s.times[i] : 0.06));
      grown += (i === s.n - 1 ? s.last : s.step) * prog(L, s.times[i], dur);
    }
    widths.set(s.line, s.from + grown);
    caret = s.line;
    paragraph = s.p;
    if (k > 0) lastKey = s.times[k - 1];
    typing = L < s.times[s.n - 1] + 0.05;
  }
  for (const [p, at] of d.enter)
    if (L >= at && paragraph < p) {
      caret = `${p}-0`;
      paragraph = p;
      lastKey = Math.max(lastKey, at);
    }
  return { widths, caret, lastKey, typing };
}

interface Parts {
  win: HTMLElement;
  bar: HTMLElement;
  lines: Map<string, HTMLElement>;
  column: HTMLElement;
  /** The row the caret stands in, out of the flow where the still draws it. */
  row: HTMLElement;
  caret: HTMLElement;
  pointer: HTMLElement;
  arrow: SVGElement;
  tile: HTMLElement;
  label: HTMLElement | null;
}

function partsOf(layout: Element): Parts {
  const q = <T extends Element = HTMLElement>(selector: string, from: ParentNode = layout) => from.querySelector<T>(selector)!;
  const win = q('[data-desk-window]');
  const file = q('[data-desk-icon="01"]');
  const caret = q('[data-desk-caret]');
  const pointer = q('[data-desk-pointer]');
  return {
    win,
    bar: q('.blog-desk__window-bar', win),
    lines: new Map([...win.querySelectorAll<HTMLElement>('[data-desk-line]')].map((el) => [el.dataset.deskLine!, el])),
    column: q('[data-desk-lines]', win),
    row: caret.parentElement!,
    caret,
    pointer,
    arrow: q<SVGElement>('svg', pointer),
    tile: q('.blog-desk__tile', file),
    label: file.querySelector<HTMLElement>('.blog-desk__label'),
  };
}

export function blogHero(root: HTMLElement): Scene {
  const win = root.ownerDocument.defaultView as Window;
  const desk = partsOf(root.querySelector('.blog-desk__desktop')!);
  const phoneParts = partsOf(root.querySelector('.blog-desk__phone')!);
  const w = createWriter();
  const keys = { desk: keysOf(DRAFTS.desk), phone: keysOf(DRAFTS.phone) };

  let P = desk;
  let phone = false;
  let D = DRAFTS.desk;
  let K = keys.desk;
  let rest: readonly [number, number] = [0, 0];
  let base = { x: 0, y: 0 };
  let legs: Leg[] = [];
  let clicks: number[] = [];
  /** Measured in the window's layout pixels: the column, each written line, the caret's row and the caret. */
  let col = 0;
  let boxes = new Map<string, Box>();
  let row: Box = { x: 0, y: 0, w: 0, h: 0 };
  let caretBox: Box = { x: 0, y: 0, w: 0, h: 0 };

  const loopAt = (L: number) => {
    const at = glide(rest, legs, L, EASE_TRAVEL, 36);
    let press = 0;
    for (const c of clicks) press = Math.max(press, pressAt(L, c));
    w.css(P.pointer, 'transform', `translate3d(${(at.x - 1.5 - base.x).toFixed(2)}px, ${(at.y - 1.5 - base.y).toFixed(2)}px, 0)`);
    w.css(P.arrow, 'transform', press ? `scale(${(1 - 0.1 * press).toFixed(4)})` : 'none');

    // 01: the frame gives at the press; its label (the phone: its frame) takes the emerald for as long as the draft
    // is open, and lets go over the window's 120 ms close
    const selected = EASE_UI(prog(L, S.CLICK, SEL_DUR)) * (1 - prog(L, S.CX, CLOSE_DUR));
    const pct = `${fixed(selected * 100, 2)}%`;
    const hit = pressAt(L, S.CLICK);
    w.css(P.tile, 'transform', hit ? `scale(${(1 - 0.04 * hit).toFixed(4)})` : 'none');
    if (P.label) {
      w.css(P.label, 'background-color', `color-mix(in srgb, var(--d1-tag) ${pct}, var(--d1-ground))`);
      w.css(P.label, 'color', `color-mix(in srgb, var(--d1-tag-ink) ${pct}, var(--d1-ink))`);
    } else w.css(P.tile, 'background-color', `color-mix(in srgb, var(--d1-tag) ${pct}, var(--d1-ground))`);

    // the draft opens out of 01 (150 ms from 0.98) and closes back into it (120 ms, linear)
    const visible = L >= S.OPEN && L < S.CLOSE + CLOSE_DUR;
    let scale = 1;
    let opacity = 0;
    if (visible && L >= S.CLOSE) {
      const q = prog(L, S.CLOSE, CLOSE_DUR);
      scale = 1 - 0.02 * EASE_WINDOW(q);
      opacity = 1 - q;
    } else if (visible) {
      const e = EASE_WINDOW(prog(L, S.OPEN, OPEN_DUR));
      scale = 0.98 + 0.02 * e;
      opacity = e;
    }
    w.css(P.win, 'visibility', visible ? 'visible' : 'hidden');
    w.css(P.win, 'opacity', visible ? fixed(opacity) : '0');
    w.css(P.win, 'transform', visible && scale < 1 ? `scale(${scale.toFixed(4)})` : 'none');

    // the phone's third line opens its room: its height and the gap above it, together
    let grown = 1;
    if (D.grow) {
      grown = EASE_UI(prog(L, D.grow.at, D.grow.dur));
      const line = P.lines.get(D.grow.line)!;
      w.css(line, 'height', `${fixed(D.grow.h * grown, 2)}px`);
      w.css(line, 'margin-top', `${fixed(-D.grow.gap * (1 - grown), 2)}px`);
    }

    // the lines grow a character at a time; the caret rides 3 px after the line it writes (at its start when empty),
    // solid while keys are struck and blinking at rest
    const d = draftAt(D, K, L);
    for (const [id, line] of P.lines) w.css(line, 'inline-size', `${fixed((d.widths.get(id) ?? 0) * 100, 3)}%`);
    const width = (id: string) => (d.widths.get(id) ?? 0) * col;
    const chw = (D.chw * col) / D.col;
    const on = d.typing || Math.floor(Math.max(0, L - d.lastKey) / BLINK) % 2 === 0;
    const target = boxes.get(d.caret)!;
    const tw = width(d.caret);
    const top = D.grow && d.caret === D.grow.line ? row.y + row.h + D.grow.gap * grown : target.y;
    const h = D.grow && d.caret === D.grow.line ? D.grow.h : target.h;
    const x = target.x + tw + 3 * Math.min(1, tw / chw);
    const y = top + h / 2 - caretBox.h / 2;
    // the caret's layout box stays where the still draws it (blog.css), whatever its row's line is doing now
    const dx = x - caretBox.x;
    const dy = y - caretBox.y;
    w.css(P.caret, 'transform', Math.abs(dx) < 0.005 && Math.abs(dy) < 0.005 ? 'none' : `translate(${dx.toFixed(2)}px, ${dy.toFixed(2)}px)`);
    w.css(P.caret, 'opacity', visible && on ? '1' : '0');
  };

  return {
    name: 'blog',
    measure() {
      phone = !win.matchMedia(DESKTOP).matches;
      P = phone ? phoneParts : desk;
      D = phone ? DRAFTS.phone : DRAFTS.desk;
      K = phone ? keys.phone : keys.desk;
      const box = (el: Element) => boxIn(el, root);
      // the rest is where the still draws the Agent; its arrow's tip is 1.5 px in
      const b = box(P.pointer);
      base = { x: b.x, y: b.y };
      rest = [b.x + 1.5, b.y + 1.5];
      // the press aims at 01's upper part (the phone: its left part, so the tag clears 02 beside it); the draft leaves
      // by its close cross (the phone: minimize, so the tag stays on the screen)
      const f = box(P.tile);
      const open: [number, number] = [f.x + f.w * (phone ? 0.28 : 0.6), f.y + f.h * 0.3];
      const bar = box(P.bar);
      const pad = parseFloat(win.getComputedStyle(P.bar).paddingRight) || (phone ? 10 : 12);
      const cx = bar.x + bar.w - pad - 60;
      const cy = bar.y + (P.bar.clientHeight - 12) / 2;
      const control: [number, number] = phone ? [cx + 5.5, cy + 4.5] : [cx + 52, cy + 3];
      legs = [
        [...S.G1, ...open],
        [...S.G2, ...rest],
        [...S.G3, ...control],
        [...S.G4, ...rest],
      ];
      clicks = [S.CLICK, S.CX];
      const r = box(P.win);
      w.css(P.win, 'transform-origin', `${fixed(f.x + f.w / 2 - r.x, 1)}px ${fixed(f.y + f.h / 2 - r.y, 1)}px`);
      // the draft's geometry, in the window's layout pixels (transforms ignored)
      col = P.column.clientWidth;
      boxes = new Map([...P.lines].map(([id, el]) => [id, boxIn(el, P.win)]));
      row = boxIn(P.row, P.win);
      caretBox = boxIn(P.caret, P.win);
    },
    start: () => 0,
    frame(t) {
      loopAt((POSTER + t) % LOOP);
    },
    still() {
      w.restore();
    },
  };
}

/** Plays the Blog computer's loop. */
export function mountBlogHero(root: HTMLElement, options: MountOptions = {}): SceneHandle {
  return mountScene(root, blogHero(root), options);
}
