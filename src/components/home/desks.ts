/**
 * The drawing in Home's My System card (ruling 185): my-system.dbenger.com's closing drawing, "Desks in parallel", as
 * its build.py draws it. One job splits into three lanes, three desks build their cells, the middle one ends on the
 * emerald cell, and the lanes join again. This is the finished drawing, the still. The scene that plays it
 * (src/motion/scenes/desks.ts) draws its moving bodies with the same functions, so its finished frame is this one.
 *
 * Everything stands on a grid of 14 x 14 steps, seen from above at an angle: at(i, j) is a point of it. Sizes named
 * "half" are half widths on that grid. The unit is the view box's.
 */
export const VIEW = { top: -40.7, width: 600, height: 327.1 } as const;
/** The grid's middle line and column, and the height of the slab's corners in the drawing. */
export const MID = 7;
export const LINE = 130;
/** The slab's left corner; a lane runs HUB from it before it meets the grid. */
export const LEFT = 20;
export const HUB = 40;
/** One grid step along a lane. */
export const STEP = Math.sqrt(464);
/** The desks' places on the grid's i. */
export const DESKS = [3, 7, 11] as const;
/** Half widths: a desk, a cell, a desk's post, the joint under a cell. */
export const HALF = { desk: 1.75, cell: 1.15, post: 1.2, joint: 0.95 } as const;
/** Heights: a cell, the joint under it, a standing desk, its rim, the slab. */
export const TALL = 34;
export const GAP = 4;
export const LIFT = 22;
export const RIM = 7;
const THICK = 17;

const n = (v: number) => String(Math.round(v * 100) / 100);
export const at = (i: number, j: number) => ({ x: 300 + (i - j) * 20, y: LINE + (i + j - 2 * MID) * 8 });
/** A point of the drawing as a place on the grid. */
export const onGrid = (x: number, y: number) => {
  const u = (x - 300) / 20;
  const v = (y - LINE) / 8 + 2 * MID;
  return { i: (v + u) / 2, j: (v - u) / 2 };
};

/** A side of a body that stands on (x, y): its left face, or its right one. */
export function side(x: number, y: number, half: number, height: number, right = false): string {
  const w = right ? 40 * half : -40 * half;
  const foot = y + 16 * half;
  return `M${n(x)} ${n(foot - height)}L${n(x + w)} ${n(y - height)}L${n(x + w)} ${n(y)}L${n(x)} ${n(foot)}z`;
}
/** Both sides of it, as one path. */
export const sides = (x: number, y: number, half: number, height: number) => side(x, y, half, height) + side(x, y, half, height, true);
/** The slanted strokes on a left face whose lower left corner is (x, y). */
export function hatch(x: number, y: number, w: number, h: number, step = 3.4): string {
  let out = '';
  for (let k = step / 2; h >= 0.5 && k < w + h; k += step) {
    const a = Math.max(0, k - h);
    const b = Math.min(w, k);
    out += `M${n(x + a)} ${n(y + 0.4 * a - Math.min(h, k))}L${n(x + b)} ${n(y + 0.4 * b - Math.max(0, k - w))}`;
  }
  return out;
}
const top = (x: number, y: number, half: number) =>
  `M${n(x)} ${n(y - 16 * half)}L${n(x + 40 * half)} ${n(y)}L${n(x)} ${n(y + 16 * half)}L${n(x - 40 * half)} ${n(y)}z`;
function stipple(x: number, y: number, half: number): string {
  const step = 0.2;
  const m = Math.trunc(half / step);
  let out = '';
  for (let u = -m; u <= m; u++)
    for (let v = -m; v <= m; v++)
      if ((u + v) % 2 === 0 && Math.max(Math.abs(u), Math.abs(v)) * step < half - 0.08)
        out += `M${n(x + (u - v) * step * 20)} ${n(y + (u + v) * step * 8)}h0`;
  return out;
}

const path = (name: string, d: string) => `<path class="desks__${name}" d="${d}"/>`;
const body = (x: number, y: number, half: number, height: number) =>
  path('left', side(x, y, half, height)) + path('hatch', hatch(x - 40 * half, y, 40 * half, height)) + path('right', side(x, y, half, height, true));

/** Cell k of a desk, 0 the lowest; its first part is the dark joint it stands on. */
function cell(x: number, y: number, k: number, bare: boolean): string {
  const base = y - k * (TALL + GAP);
  return (
    `<g class="desks__cell${k === 2 ? ' desks__cell--key' : ''}" data-cell="${k}">` +
    (k ? path('joint', sides(x, base + GAP, HALF.joint, GAP)) : '') +
    body(x, base, HALF.cell, TALL) +
    `<g class="desks__cap">${path('top', top(x, base - TALL, HALF.cell))}${bare ? '' : path('stipple', stipple(x, base - TALL, HALF.cell))}</g></g>`
  );
}
/** The outline of the cell still to come. */
function ghost(x: number, y: number): string {
  const base = y - 2 * (TALL + GAP);
  const w = 40 * HALF.cell;
  const d = 16 * HALF.cell;
  return path(
    'ghost',
    `${top(x, base - TALL, HALF.cell)}M${n(x - w)} ${n(base - TALL)}V${n(base)}L${n(x)} ${n(base + d)}L${n(x + w)} ${n(base)}V${n(base - TALL)}M${n(x)} ${n(base + d - TALL)}V${n(base + d)}`,
  );
}

/** What the svg holds, under its view box. */
export function desksDrawing(): string {
  const plane = `M300 18 580 ${LINE} 300 242 ${LEFT} ${LINE}z`;
  let dots = '';
  for (let i = 1; i < 14; i++)
    for (let j = 1; j < 14; j++) {
      const lane = DESKS.some((c) => c === i) || (j === 13 && i < 11) || (j === 1 && i > 3);
      if (lane || DESKS.some((c) => Math.max(Math.abs(i - c), Math.abs(j - 14 + c)) <= HALF.desk)) continue;
      const { x, y } = at(i, j);
      dots += `<circle cx="${x}" cy="${y}" r="${(0.7 + (i + j) / 34).toFixed(2)}"/>`;
    }
  const bends = DESKS.map((c) => [at(c, 13), at(c, 1)]);
  const ways = bends.map(([a, b]) => `M${LEFT} ${LINE}L60 ${LINE}L${a.x} ${a.y}L${b.x} ${b.y}L540 ${LINE}L580 ${LINE}`);
  const places = DESKS.map((c) => ({ key: c === MID, ...at(c, 14 - c) }));
  const rows = [4.2, 8.5, 12.8]
    .map((z, r) => {
      let out = '';
      for (let s = 3 + 2 * (r % 2); s < 279; s += 4) out += `M${300 + s} ${n(242 - 0.4 * s + z)}h0`;
      return out;
    })
    .join('');
  const ripple = `<ellipse class="desks__ripple" cx="300" cy="${LINE}" rx="76" ry="30.4"/>`;
  return [
    // Safari draws no CSS filter inside an SVG, so the blur is the drawing's own
    '<defs><radialGradient id="desks-soft"><stop class="desks__soft-in" offset="0.45"/><stop class="desks__soft-out" offset="1"/></radialGradient>',
    '<filter id="desks-blur" x="-10%" y="-25%" width="120%" height="150%"><feGaussianBlur stdDeviation="12"/></filter>',
    `<clipPath id="desks-face"><path d="${plane}"/></clipPath></defs>`,
    '<path class="desks__shade" filter="url(#desks-blur)" d="M300 60 556 162 300 264 44 162z"/>',
    path('left', `M${LEFT} ${LINE} 300 242v${THICK}L${LEFT} ${LINE + THICK}z`),
    path('hatch', hatch(LEFT, LINE + THICK, 280, THICK, 4)),
    path('right', `M300 242 580 ${LINE}v${THICK}L300 ${242 + THICK}z`),
    `<path class="desks__stipple desks__stipple--side" d="${rows}"/>`,
    path('plane', plane),
    ...places.map(({ x, y }) => path('plan', top(x, y, HALF.desk)) + `<path class="desks__plan desks__plan--cell" d="${top(x, y, HALF.cell)}"/>`),
    `<g class="desks__dots">${dots}</g>`,
    ...ways.map((d) => path('wire', d)),
    '<g clip-path="url(#desks-face)">',
    ...places.map(({ x, y }) => `<ellipse class="desks__cast" cx="${x - 4}" cy="${y + 9}" rx="92" ry="37" fill="url(#desks-soft)"/>`),
    `</g>${ripple}${ripple}`,
    ...ways.map((d) => path('way', d)),
    ...bends.flat().map(({ x, y }) => `<circle class="desks__stop" cx="${x}" cy="${y}" r="2.8"/>`),
    '<g class="desks__moves"></g>',
    ...places.map(({ x, y, key }) => {
      const foot = y - LIFT;
      return (
        `<g class="desks__desk"><g class="desks__post">${body(x, y, HALF.post, LIFT - RIM)}</g><g class="desks__deck">${body(x, foot + RIM, HALF.desk, RIM)}` +
        `<path class="desks__rim${key ? ' desks__rim--lit' : ''}" d="${sides(x, foot + RIM, HALF.desk, RIM)}"/>${path('top', top(x, foot, HALF.desk))}` +
        `${cell(x, foot, 0, false)}${cell(x, foot, 1, !key)}${key ? cell(x, foot, 2, false) : ghost(x, foot)}</g></g>`
      );
    }),
  ].join('');
}
