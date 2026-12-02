/**
 * The g2 "Staircase field" behind the close, as its resting still.
 *
 * Desktop: the 1408 x 576 band holds 22 x 9 slots of 48 px cells with 16 px gaps (the mark's 6 : 2). Each slot is an
 * outline cell in #D4D4D8, inset half a pixel like the mark's outline cells, whose opacity is a smoothstep from 0.70
 * to 1.15 of a superellipse distance (n = 3) from the band's centre, so the field gathers in the corners and thins
 * along the edges' midpoints; no cell sits behind the type (the type's box, padded 16 px). Ten ink cells climb in two
 * staircases on the rising diagonal and one emerald cell sits on top, top right, where the mark puts it. This is the
 * design file's generator (d1/motion/close/src/close.src.html, buildG2) with the keep-out box measured on the Home
 * close, whose word is the widest; every page uses that one field, as every board does. It had ten rows until ruling
 * 143b (round3/c-shorter-close in the design workspace), then eight until ruling 181b.
 *
 * Phone: the 358 x 486 band with 24 px cells and 8 px gaps, as drawn in Paper (the phone close, layer "g2 Staircase
 * field, phone").
 */

export interface FieldCell {
  x: number;
  y: number;
  opacity?: number;
}
export interface Field {
  width: number;
  height: number;
  cell: number;
  outlines: FieldCell[];
  ink: FieldCell[];
  emerald: FieldCell;
}

const W = 1408;
const H = 576;
/** The type's box in the band on the Home close (lead, words, buttons and icon strip), measured on the built page. */
const KEEP_OUT = { x0: 322.1, y0: 116, x1: 1085.9, y1: 459, pad: 16 };
const STAIRS: [number, number][] = [[0, 8], [1, 8], [1, 7], [2, 7], [2, 6], [3, 6], [19, 2], [20, 2], [20, 1], [21, 1]];
const EMERALD: [number, number] = [21, 0];

const smooth = (a: number, b: number, x: number) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
const superellipse = (x: number, y: number, n: number) =>
  (Math.abs((x - W / 2) / (W / 2)) ** n + Math.abs((y - H / 2) / (H / 2)) ** n) ** (1 / n);

/** Whether the desktop slot at (x, y) reaches into the type's box. */
const behindType = (x: number, y: number) => {
  const k = KEEP_OUT;
  return !(x + 48 < k.x0 - k.pad || x > k.x1 + k.pad || y + 48 < k.y0 - k.pad || y > k.y1 + k.pad);
};

export function desktopField(): Field {
  const outlines: FieldCell[] = [];
  for (let i = 0; i < 22; i++) {
    for (let j = 0; j < 9; j++) {
      const x = i * 64 + 8;
      const y = j * 64 + 8;
      if (behindType(x, y)) continue;
      const a = smooth(0.7, 1.15, superellipse(x + 24, y + 24, 3));
      if (a < 0.02) continue;
      outlines.push({ x, y, opacity: a < 0.995 ? Math.round(a * 100) / 100 : undefined });
    }
  }
  const at = ([i, j]: [number, number]) => ({ x: i * 64 + 8, y: j * 64 + 8 });
  return { width: W, height: H, cell: 48, outlines, ink: STAIRS.map(at), emerald: at(EMERALD) };
}

/**
 * Every slot outside the type's box, drawn or not, for the wave and the mouse (src/motion/scenes/close-lights.ts). The
 * still leaves the slots nearest the words empty; with all of them, the light has one even edge round the words.
 * Desktop: 100 of the 198 slots. Phone: the three rows above the words and the three below, 66 slots.
 */
export function lightSlots(desktop: boolean): { cell: number; cells: [number, number][] } {
  const cells: [number, number][] = [];
  if (!desktop) {
    for (const y of [7, 39, 71, 391, 423, 455]) for (let i = 0; i < 11; i++) cells.push([i * 32 + 7, y]);
    return { cell: 24, cells };
  }
  for (let i = 0; i < 22; i++) {
    for (let j = 0; j < 9; j++) {
      const x = i * 64 + 8;
      const y = j * 64 + 8;
      if (!behindType(x, y)) cells.push([x, y]);
    }
  }
  return { cell: 48, cells };
}

/** The phone band as drawn: [x, y, opacity] of each outline cell's top left (opacity 1 when left out). */
const PHONE_OUTLINES: [number, number, number?][] = [
  [7, 7], [39, 7, 0.87], [71, 7, 0.68], [103, 7, 0.55], [135, 7, 0.5], [167, 7, 0.49], [199, 7, 0.5], [231, 7, 0.55],
  [263, 7, 0.68], [295, 7, 0.87],
  [7, 39, 0.91], [39, 39, 0.58], [71, 39, 0.31], [103, 39, 0.16], [135, 39, 0.11], [167, 39, 0.1], [199, 39, 0.11],
  [231, 39, 0.16], [263, 39, 0.31],
  [7, 71, 0.74], [39, 71, 0.31], [327, 71, 0.74],
  [7, 391, 0.74], [39, 391, 0.31], [295, 391, 0.31], [327, 391, 0.74],
  [7, 423, 0.91], [103, 423, 0.16], [135, 423, 0.11], [167, 423, 0.1], [199, 423, 0.11], [231, 423, 0.16],
  [263, 423, 0.31], [295, 423, 0.58], [327, 423, 0.91],
  [71, 455, 0.68], [103, 455, 0.55], [135, 455, 0.5], [167, 455, 0.49], [199, 455, 0.5], [231, 455, 0.55],
  [263, 455, 0.68], [295, 455, 0.87], [327, 455],
];
const PHONE_INK: [number, number][] = [
  [7, 455], [39, 455], [39, 423], [71, 423], [71, 391], [103, 391], [263, 71], [295, 71], [295, 39], [327, 39],
];

export function phoneField(): Field {
  return {
    width: 358,
    height: 486,
    cell: 24,
    outlines: PHONE_OUTLINES.map(([x, y, opacity]) => ({ x, y, opacity })),
    ink: PHONE_INK.map(([x, y]) => ({ x, y })),
    emerald: { x: 327, y: 7 },
  };
}
