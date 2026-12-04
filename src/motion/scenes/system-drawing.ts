/**
 * The system drawing on the Collaboration page, in motion (rulings 139c, 143a, 148a and 154c; its moving parts are in
 * system-drawing-score.ts). One booking call goes through the whole drawing: a square with a 2 px run behind it opens
 * into the edge of each box it reaches, and the part that is working takes a tint under its words. Then the drawing
 * rests and the round starts again (42.9 s on the desktop, 52.9 s on the phone). On a tablet the phone's drawing is
 * wider, and the three moves across it take longer, so the square stays about as fast as on a 390 px phone.
 *
 * - The drawing itself is never hidden or faded, except today's refresh square, which empties and fills again over a
 *   pale one. So it is complete without script, before the scene starts, at rest and with reduced motion. Everything
 *   that moves is added over it when the scene starts. Reduced motion takes it all out again, also mid-round, and a
 *   round then starts from the rest.
 * - It plays by itself under the scene engine's rules: at least 15% on screen and the tab shown. Otherwise its time
 *   stands still, and it carries on from there. There is no control (ruling 111b).
 * - A phone shows only part of the drawing. Once what the call is doing has been out of sight for more than 0.6 s (it
 *   looks every 0.2 s), it skips to the next thing in sight. A drawing that fits the screen never skips.
 * - Both drawings measure again, where they are in the round, when their width changes (the engine) and when their
 *   height does, such as with a visitor's own text spacing (checked at each look).
 */
import { mountScene, prog, type MountOptions, type Scene, type SceneHandle } from '../scene';
import { coveredEdges } from '../below-header';
import { MOVE, createScore, designed, extra, lineOf, stretched, type Longer, type Point, type Rect, type Score } from './system-drawing-score';

/** A round: its length, when its last part has gone, and where the job works, from the top of the drawing. */
interface Round {
  readonly score: Score;
  readonly loop: number;
  readonly end: number;
  readonly height: number;
  readonly stations: readonly { at: number; y: number; h: number }[];
  /** The moves this width makes longer, in order. */
  readonly longer: readonly Longer[];
}

/** On a tablet, from the page width its layouts start at, in px a second: the fastest the square goes, as on the way
 * back from the AI layer on a 390 px phone, and the fastest a run runs out. A phone keeps its times (ruling 169d). */
const TABLET = 600;
const FASTEST = 360;
const FASTEST_OUT = 1000;

/** How often it looks at what is on screen, and how long the job may be out of sight before it skips. */
const LOOK = 0.2;
const UNSEEN = 0.6;

/* ---------- the desktop drawing, in the SVG's own 1024 x 780 ---------- */

function deskRound(svg: Element): Round {
  const q = (selector: string) => svg.querySelector(selector)!;
  const doc = svg.ownerDocument;
  const layer = (className: string) => {
    const g = doc.createElementNS('http://www.w3.org/2000/svg', 'g');
    g.setAttribute('class', className);
    return g;
  };
  const runs = layer('s1-runs');
  const top = layer('s1-jobs');
  const s = createScore(runs, top);
  // the runs go over the boxes and under the ports; the job and its ports go over everything but the chips
  svg.insertBefore(s.keep(runs), q('.s1-ports'));
  svg.insertBefore(s.keep(top), q('.s1-chips'));

  const head = (line: string) => {
    const d = q(`g[data-s1-line="${line}"] [data-s1-head]`).getAttribute('d')!;
    return runs.appendChild(s.shape('path', 's1-job-head', { d }));
  };
  const port = (line: string) => {
    const p = q(`rect[data-s1-line="${line}"]`);
    return top.appendChild(s.shape('rect', 's1-job-port', { x: p.getAttribute('x')!, y: p.getAttribute('y')!, width: 5, height: 5 }));
  };
  const on = (line: string) => ({ heads: [head(line)], ports: [port(line)] });
  /** A tint right above `under`, so it is below that box's words and lines. */
  const tint = (under: Element, [x, y, width, height]: Rect, tone = '') => {
    const el = s.shape('rect', `s1-wash ${tone}`.trim(), { x, y, width, height });
    under.after(el);
    return el;
  };
  const card = (box: string) => q(`[data-s1-node="${box}"] > rect`);
  const chip = (n: number) => q(`[data-s1-chip="${n}"]`);
  const mark = (x: number, y: number, tone = '') =>
    runs.appendChild(s.shape('rect', `s1-mark ${tone}`.trim(), { x, y, width: 3, height: 39 }));

  // Requests (0.8): the call comes in
  s.ring([1, 97, 158, 94], [1, 144], [159, 144], { at: 0.8, into: 1.3, outAt: 2.3, out: 1.1 });
  s.wash(tint(card('requests'), [1, 97, 158, 94]), { at: 1, into: 1.1, outAt: 2.3, out: 1 });
  s.chip(chip(1), 1.2, 3.8);
  s.leg([[160, 144.5], [224.5, 144.5]], { at: 2.7, dur: 1.2, ...on('c1') });

  // Voice agent (3.9)
  s.ring([225, 97, 142, 94], [225, 144], [320.5, 191], { at: 3.9, into: 1.3, outAt: 5.35, out: 1 });
  s.wash(tint(card('voice'), [225, 97, 142, 94]), { at: 4.1, into: 1.1, outAt: 5.35, out: 0.9 }, 'left', 'bottom');
  s.leg([[320.5, 191.5], [320.5, 272.5]], { at: 5.75, dur: 1.4, ...on('c2') });

  // Workflows (7.15): intake and routing
  s.ring([209, 273, 222, 222], [320.5, 273], [431, 304.5], { at: 7.15, into: 1.8, outAt: 9.6, out: 1.3 });
  s.wash(mark(210, 377), { at: 8.05, into: 0.5, outAt: 9.6, out: 0.5 }, 'top', 'bottom');
  s.wash(tint(card('workflows'), [210, 377, 220, 39]), { at: 8.2, into: 1.1, outAt: 9.6, out: 0.9 });
  s.leg([[431, 304.5], [480.5, 304.5]], { at: 10.2, dur: 1.1, ...on('c3') });

  // Your tools (11.3): calendar and bookings, "Booking added"
  s.ring([481, 273, 222, 222], [481, 304.5], [592.5, 495], { at: 11.3, into: 1.8, outAt: 13.5, out: 1.3 });
  s.wash(mark(482, 417), { at: 11.9, into: 0.5, outAt: 13.5, out: 0.5 }, 'top', 'bottom');
  s.wash(tint(card('tools'), [482, 417, 220, 39]), { at: 12.05, into: 1.1, outAt: 13.5, out: 0.9 });
  s.chip(chip(2), 12.5, 15.1);
  s.leg([[592.5, 495], [592.5, 600.5]], { at: 14.1, dur: 1.7, ...on('c5') });

  // One database (15.8): the Calendar tag, then down to the rule above the three layers
  const focal = q('.s1-focal');
  s.ring([553, 601, 70, 22], [592.5, 601], [620, 623], { at: 15.8, into: 0.9, outAt: 16.9, out: 0.7 });
  s.wash(tint(svg.querySelectorAll('.s1-db-tag')[1], [553, 601, 70, 22], 's1-wash--db'), { at: 15.9, into: 0.8, outAt: 16.9, out: 0.6 }, 'top', 'bottom');
  s.leg([[620, 623], [620, 672.5]], { at: 17.2, dur: 0.8, small: true, shift: false, out: 0.6 });
  // the rule is drawn both ways from where the job lands; then its left end steps on past each layer: [at, for, to x]
  const left = s.run([[620.5, 673], [209, 673]]);
  const right = s.run([[620, 673], [1023, 673]]);
  const steps = [[20.35, 0.9, 480.5], [21.85, 0.9, 784.5], [23.45, 1, 1023]] as const;
  s.on(18, (t) => {
    if (t < steps[0][0]) {
      const drawn = MOVE(prog(t, 18, 1.4));
      s.ink(left, drawn, 0);
      s.ink(right, drawn, 0);
      return;
    }
    const x = steps.reduce((from, [at, span, to]) => from + (to - from) * MOVE(prog(t, at, span)), 209);
    s.ink(left, prog(620.5 - x, 0, 411.5), 0);
    s.ink(right, 1, prog(x, 620, 403));
  });
  const part = (x: number, w: number, at: number, outAt: number) =>
    s.wash(tint(focal, [x, 674, w, 57], 's1-wash--db'), { at, into: 1.1, outAt, out: 0.9 });
  part(209, 271, 19, 20.35);
  part(481, 303, 20.55, 21.85);
  part(785, 238, 22.05, 23.45);
  // round the corner to the feed line, and the week fills up to today on the way
  s.leg([[1023, 673], [1023, 561], [960.5, 561]], { at: 23.55, dur: 1.7, shift: false, carry: true, outAt: 25.45, out: 1 });
  s.wash(tint(focal, [785, 561, 238, 111], 's1-wash--db'), { at: 23.75, into: 1.2, outAt: 25.45, out: 0.9 }, 'right', 'top');
  const today = q('[data-s1-today]');
  const days = [...svg.querySelectorAll('.s1-day')].slice(0, 6).map((day) => {
    const el = s.shape('rect', 's1-fill', { x: day.getAttribute('x')!, y: 636, width: 16, height: 16 });
    today.before(el);
    return el;
  });
  s.week(days, today, 23.55);
  s.leg([[960.5, 561], [960.5, 495]], { at: 25.55, dur: 1.3, carryIn: true, ...on('c6') });

  // AI layer (26.85): it searches the data and finds the memory, "Caller's last visit found"
  const dark = 's1-wash--dark';
  s.ring([785, 273, 238, 222], [960.5, 495], [785, 304.5], { at: 26.85, into: 1.8, outAt: 30.9, out: 1.3 }, 's1-run--dark');
  s.wash(mark(786, 457, 's1-mark--dark'), { at: 27.65, into: 0.5, outAt: 29.1, out: 0.4 }, 'bottom', 'top');
  s.wash(tint(card('ai-layer'), [786, 457, 236, 38], dark), { at: 27.8, into: 1.1, outAt: 29.1, out: 0.7 });
  s.wash(mark(786, 417, 's1-mark--dark'), { at: 29.2, into: 0.5, outAt: 30.9, out: 0.5 }, 'bottom', 'top');
  s.wash(tint(card('ai-layer'), [786, 417, 236, 39], dark), { at: 29.35, into: 1.1, outAt: 30.9, out: 0.9 }, 'left', 'left');
  s.chip(chip(3), 30, 32.6);

  // Agents (34.3): the answer comes back, and the job moves up the group's edge to the line to Your team
  s.leg([[785, 304.5], [744.5, 304.5], [744.5, 184.5], [703.5, 184.5]], { at: 31.5, dur: 2.8, radius: 8, carry: true, out: 1.4, ...on('c7') });
  s.fade(runs.appendChild(s.shape('rect', 's1-lit', { x: 208.5, y: 48.5, width: 495, height: 159 })), { at: 34.3, into: 0.8, outAt: 36.8, out: 1 });
  s.wash(tint(q('.s1-group'), [209, 49, 494, 158]), { at: 34.3, into: 1.8, outAt: 36.5, out: 1.5 }, 'right', 'right');
  s.leg([[703.5, 184.5], [703.5, 144.5]], { at: 35.4, dur: 0.9, carryIn: true, carry: true, run: false });

  // Your team (37.8): "Follow-up ready to approve"
  s.leg([[704, 144.5], [784.5, 144.5]], { at: 36.4, dur: 1.4, carryIn: true, ...on('c8') });
  s.ring([785, 97, 238, 94], [785, 144], [1023, 144], { at: 37.8, into: 1.5, outAt: 40.9, out: 1.2 });
  s.wash(tint(card('team'), [785, 97, 238, 94]), { at: 38, into: 1.2, outAt: 40.9, out: 1.1 });
  s.chip(chip(4), 38.6, 41.2);
  s.job();

  return {
    score: s,
    loop: 42.9,
    end: 42.1,
    height: 780,
    stations: [
      { at: 0.8, y: 96, h: 95 },
      { at: 3.9, y: 96, h: 95 },
      { at: 7.15, y: 272, h: 224 },
      { at: 11.3, y: 272, h: 224 },
      { at: 15.8, y: 560, h: 172 },
      { at: 26.85, y: 272, h: 224 },
      { at: 34.3, y: 48, h: 160 },
      { at: 37.8, y: 96, h: 95 },
    ],
    longer: [],
  };
}

/* ---------- the phone drawing: the runs and the job in one SVG over the column, the tints inside the boxes ---------- */

function phoneRound(root: Element): Round {
  const q = (selector: string) => root.querySelector(selector)!;
  const doc = root.ownerDocument;
  const base = root.getBoundingClientRect();
  const layer = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
  layer.setAttribute('class', 's1p__layer');
  layer.setAttribute('width', String(base.width));
  layer.setAttribute('height', String(base.height));
  const tablet = doc.documentElement.clientWidth >= TABLET;
  const [fastest, fastestOut] = tablet ? [FASTEST, FASTEST_OUT] : [Infinity, Infinity];
  const s = createScore(layer, layer, fastestOut);
  s.keep(layer);

  /** Where a part is, measured from the drawing's top left; `edge` is the line its 2 px run is drawn on. */
  const place = (el: Element) => {
    const box = el.getBoundingClientRect();
    const [x, y, w, h] = [box.left - base.left, box.top - base.top, box.width, box.height];
    const edge: Rect = [x + 1, y + 1, w - 2, h - 2];
    return { x, y, w, h, right: x + w, bottom: y + h, midX: x + w / 2, midY: y + h / 2, edge };
  };
  const node = (id: string) => q(`[data-s1-node="${id}"]`);
  const group = q('[data-s1-group="agents"]');
  const portOf = (line: string) => place(q(`[data-s1-line="${line}"] [data-s1-port]`));
  const port = (line: string) => {
    const { x, y } = portOf(line);
    return layer.appendChild(s.shape('rect', 's1-job-port', { x, y, width: 5, height: 5 }));
  };
  const head = (line: string) => {
    const { x, y } = place([...root.querySelectorAll(`[data-s1-line="${line}"] [data-s1-head]`)].at(-1)!);
    return layer.appendChild(s.shape('path', 's1-job-head', { d: 'M0.5 0.5 L4.5 5.5 L8.5 0.5', transform: `translate(${x} ${y})` }));
  };
  const on = (line: string) => ({ heads: [head(line)], ports: [port(line)] });
  /** A part under a box's words. */
  const under = (box: Element, className: string) => {
    const el = s.keep(doc.createElement('span'));
    el.className = className;
    box.prepend(el);
    return el;
  };
  /** A row's mark and its tint. */
  const row = (id: string, i: number, tone = '') => {
    const item = node(id).querySelectorAll('.s1p__item')[i];
    return [under(item, `s1p__mark ${tone && 's1p__mark--dark'}`), under(item, `s1p__tint s1p__tint--row ${tone && 's1p__tint--dark'}`)] as const;
  };

  const [requests, voice, agents, team] = [node('requests'), node('voice'), group, node('team')].map(place);
  const [workflows, tools, database, ai] = ['workflows', 'tools', 'database', 'ai-layer'].map((id) => place(node(id)));
  // the lines' three lanes: Requests down to the agents, then the column's left one and its middle one
  const [first, one, two] = ['c1', 'c2', 'c8'].map((line) => portOf(line).midX);

  // Requests (0.8): the call comes in
  s.ring(requests.edge, [requests.x + 1, requests.midY], [first, requests.bottom - 1], { at: 0.8, into: 1.5, outAt: 2.45, out: 1.2 });
  s.wash(under(node('requests'), 's1p__tint'), { at: 1, into: 1.1, outAt: 2.45, out: 1 });
  s.leg([[first, requests.bottom], [first, voice.y]], { at: 2.95, dur: 1.4, ...on('c1') });

  // Voice agent (4.35; it has the light tint already, so it takes the database's), then down inside the group's left
  // edge to Workflows
  s.ring(voice.edge, [first, voice.y + 1], [voice.x + 1, voice.midY], { at: 4.35, into: 1.5, outAt: 6, out: 1.1 });
  s.wash(under(node('voice'), 's1p__tint s1p__tint--db'), { at: 4.55, into: 1.1, outAt: 6, out: 1 }, 'right', 'left');
  const down: Point[] = [
    [voice.x, Math.round(voice.midY) + 0.5],
    [agents.x + 6.5, Math.round(voice.midY) + 0.5],
    [agents.x + 6.5, agents.bottom - 7.5],
    [one, agents.bottom - 7.5],
    [one, workflows.y],
  ];
  s.leg(down, { at: 6.6, dur: 3.6, out: 1.2, ...on('c2') });

  // Workflows (10.2): intake and routing
  s.ring(workflows.edge, [one, workflows.y + 1], [two, workflows.bottom - 1], { at: 10.2, into: 2, outAt: 12.55, out: 1.4 });
  const [intakeMark, intake] = row('workflows', 0);
  s.wash(intakeMark, { at: 10.8, into: 0.5, outAt: 12.55, out: 0.5 }, 'top', 'bottom');
  s.wash(intake, { at: 10.95, into: 1.3, outAt: 12.55, out: 0.9 });
  s.leg([[two, workflows.bottom], [two, tools.y]], { at: 13.25, dur: 1.1, ...on('c3') });

  // Your tools (14.35): calendar and bookings
  s.ring(tools.edge, [two, tools.y + 1], [two, tools.bottom - 1], { at: 14.35, into: 2, outAt: 17.2, out: 1.4 });
  const [calendarMark, calendar] = row('tools', 1);
  s.wash(calendarMark, { at: 15.45, into: 0.5, outAt: 17.2, out: 0.5 }, 'top', 'bottom');
  s.wash(calendar, { at: 15.6, into: 1.3, outAt: 17.2, out: 0.9 });
  s.leg([[two, tools.bottom], [two, database.y + 1]], { at: 17.9, dur: 1.1, carry: true, ...on('c5') });

  // One database (19.0): the job goes down its right edge, stops beside each part, and goes round to the feed line.
  // Its stops: [seconds in, for, how far along the edge]
  const IN = 19.1;
  const edge: Point[] = [
    [two, database.y + 1],
    [database.right - 1, database.y + 1],
    [database.right - 1, database.bottom - 1],
    [two, database.bottom - 1],
  ];
  const [, sources, status, ...layers] = node('database').querySelectorAll('.s1p__db-cell');
  const across = database.right - 1 - two;
  const beside = (cell: Element) => across + place(cell).midY - (database.y + 1);
  const all = 2 * across + database.h - 2;
  // the way there along the top and the way out along the bottom are as long as the drawing is wide
  const top = extra(1.9, beside(sources), fastest);
  const bottom = extra(2.5, all - beside(layers[2]), fastest);
  const stops = [
    [0, 1.9 + top, beside(sources)],
    [2.9 + top, 0.9, beside(status)],
    [5.2 + top, 0.9, beside(layers[0])],
    [6.9 + top, 0.8, beside(layers[1])],
    [8.55 + top, 0.8, beside(layers[2])],
    [10.2 + top, 2.5 + bottom, all],
  ] as const;
  const dur = 12.7 + top + bottom;
  const along = (k: number) => stops.reduce((from, [at, span, to]) => from + (to - from) * MOVE(prog(k * dur, at, span)), 0) / all;
  s.leg(edge, { at: IN, dur, ease: along, shift: false, carryIn: true, carry: true, outAt: IN + dur - 1.3, out: 2.2 });
  s.later(top);
  const tag = sources.querySelectorAll('.s1p__tag')[1];
  const { edge: tagEdge, right: tagRight, midY: tagY } = place(tag);
  s.ring(tagEdge, [tagRight - 1, tagY], [tagRight - 1, tagY], { at: IN + 1.6, into: 0.9, outAt: IN + 3, out: 0.8 });
  const cell = (el: Element, at: number, outAt: number) =>
    s.wash(under(el, 's1p__tint s1p__tint--db'), { at: IN + at, into: 1.2, outAt: IN + outAt, out: 0.9 }, 'right', 'right');
  cell(tag, 1.6, 3);
  cell(status, 3.4, 5.2);
  cell(layers[0], 5.6, 6.9);
  cell(layers[1], 7.2, 8.55);
  cell(layers[2], 8.85, 10.2);
  // a pale square under today's, as on the desktop, so the week has no gap while it empties and fills
  const today = q('[data-s1-today]');
  const week = today.parentElement!;
  s.write.css(under(week, 's1p__pale'), 'left', `${place(today).x - place(week).x}px`);
  const days = [...root.querySelectorAll('.s1p__day:not(.s1p__day--today)')].map((day) => under(day, 's1p__tint s1p__tint--day'));
  s.week(days, today, IN + 3.5);
  s.later(bottom);
  const toAi = s.late;
  s.leg([[two, database.bottom - 1], [two, ai.y]], { at: 31.9, dur: 1.2, carryIn: true, ...on('c6') });

  // AI layer (33.1): it searches the data, then finds the memory
  const out = portOf('c7');
  s.ring(ai.edge, [two, ai.y + 1], [ai.right - 1, out.midY], { at: 33.1, into: 2, outAt: 37.8, out: 1.4 }, 's1-run--dark');
  const [searchMark, search] = row('ai-layer', 2, 'dark');
  const [memoryMark, memory] = row('ai-layer', 1, 'dark');
  s.wash(searchMark, { at: 34.3, into: 0.5, outAt: 35.95, out: 0.4 }, 'bottom', 'top');
  s.wash(search, { at: 34.45, into: 1.3, outAt: 35.95, out: 0.7 });
  s.wash(memoryMark, { at: 36.05, into: 0.5, outAt: 37.8, out: 0.5 }, 'bottom', 'top');
  s.wash(memory, { at: 36.2, into: 1.3, outAt: 37.8, out: 0.9 });

  // Agents (44.5): the answer comes back up the return line, and the job follows the group's edge to the team's line
  const back = place(q('.s1p__lane--return .s1p__return')).midX;
  const answer = place(q('.s1p__lane--return-in svg')).y + 4.5;
  const home: Point[] = [[ai.right, out.midY], [back, out.midY], [back, answer], [agents.right, answer]];
  s.leg(home, { at: 38.5, dur: 6, carry: true, out: 2.4, ports: [port('c7')] });
  const round: Point[] = [[agents.right - 0.5, answer], [agents.right - 0.5, agents.bottom - 0.5], [two, agents.bottom - 0.5]];
  const around = extra(2, lineOf(round).length, fastest);
  const lit = s.shape('rect', 's1-lit', { x: agents.x + 0.5, y: agents.y + 0.5, width: agents.w - 1, height: agents.h - 1 });
  s.fade(layer.appendChild(lit), { at: 44.5, into: 0.8, outAt: 47.7 + around, out: 0.8 });
  s.wash(under(group, 's1p__tint'), { at: 44.5, into: 1.6, outAt: 47.6 + around, out: 1.3 }, 'right', 'bottom');
  s.leg(round, { at: 45.6, dur: 2 + around, carryIn: true, carry: true, run: false });
  s.later(around);

  // Your team (48.9)
  s.leg([[two, agents.bottom], [two, team.y]], { at: 47.7, dur: 1.2, carryIn: true, ...on('c8') });
  s.ring(team.edge, [two, team.y + 1], [team.right - 1, team.midY], { at: 48.9, into: 1.5, outAt: 50.9, out: 1.2 });
  s.wash(under(node('team'), 's1p__tint'), { at: 49.1, into: 1.2, outAt: 50.9, out: 1.1 });
  s.job();
  root.append(layer);

  const at = [0.8, 4.35, 10.2, 14.35, 19, 33.1 + toAi, 44.5 + toAi, 48.9 + s.late];
  return {
    score: s,
    loop: 52.9 + s.late,
    end: 52.1 + s.late + extra(1.2, team.edge[2] + team.edge[3], fastestOut),
    height: base.height,
    stations: [requests, voice, workflows, tools, database, ai, agents, team].map(({ y, h }, i) => ({ at: at[i], y, h })),
    longer: [[IN, 1.9, top], [IN + 10.2, 2.5, bottom], [45.6, 2, around]],
  };
}

/* ---------- the scene: the round's time, and the skips ---------- */

function drawingScene(name: string, root: Element, build: (root: Element) => Round): Scene {
  let round: Round | null = null;
  /** The size it was measured at. */
  let width = 0;
  let height = 0;
  /** The scene time of the last frame, and the round's own time, which the skips move. */
  let last = 0;
  let time = 0;
  /** Parts that began before this time in the round stay away (a skip passed them). */
  let since = -1;
  let unseen = 0;
  let looked = 0;

  const clear = () => {
    round?.score.clear();
    round = null;
  };
  /** The longer moves `time` and `since` count. */
  let longer: readonly Longer[] = [];
  const measure = () => {
    clear();
    ({ width, height } = root.getBoundingClientRect());
    // the layout shows only one of the two drawings; the other has no size, and nothing is built for it
    if (width === 0) return;
    round = build(root);
    // another width can make a move longer: the job stays where it is on it
    const [was, now] = [longer, round.longer];
    const same = (t: number) => (t < 0 ? t : stretched(designed(t, was), now));
    [time, since, longer] = [same(time), same(since), now];
  };

  /** Goes on to the next moment in sight once what the job is doing has been out of sight long enough. */
  const look = (passed: number) => {
    const win = root.ownerDocument.defaultView!;
    const box = root.getBoundingClientRect();
    if (Math.abs(box.width - width) > 0.5 || Math.abs(box.height - height) > 0.5) measure();
    if (!round) return;
    const { loop, end, stations, score } = round;
    /* the part of the drawing between what covers the top of the screen (the menu bar, on phones the section bar and
       an open menu, from 1024 px Collaboration's stuck tab row: Astra, round 38) and what covers its foot (an open
       section sheet), in the drawing's own pixels: the job behind the open menu or the sheet is out of sight too
       (Astra, round 39) */
    const covered = coveredEdges(root.ownerDocument, win);
    const top = ((covered.top - box.top) * round.height) / box.height;
    const bottom = ((covered.bottom - box.top) * round.height) / box.height;

    /** The move the job is on; one that carries into the next lasts until that one starts. */
    const legAt = (t: number) => score.legs.find((leg, i) => t >= leg.at && t < (leg.carry && score.legs[i + 1] ? score.legs[i + 1].at : leg.end));
    const inSight = (t: number) => {
      if (t < stations[0].at || t >= end) return true; // at rest
      const leg = legAt(t);
      if (leg) {
        const y = leg.pos(t)[1];
        return y > top && y < bottom;
      }
      const { y, h } = stations.findLast((station) => station.at <= t)!;
      return Math.min(bottom, y + h) - Math.max(top, y) >= Math.min(h * 0.5, (bottom - top) * 0.4);
    };

    unseen = inSight(time) ? 0 : unseen + passed;
    if (unseen <= UNSEEN) return;
    unseen = 0;
    for (let ahead = 0.1; ahead < loop; ahead += 0.1) {
      const t = (time + ahead) % loop;
      if (!inSight(t) || !inSight((t + 0.6) % loop)) continue; // something that stays in sight
      if (ahead <= 1) return; // close enough to wait for
      const leg = legAt(t);
      since = t < time ? -1 : leg ? leg.at - 0.35 : t < end ? t - 0.1 : loop;
      time = t;
      return;
    }
  };

  return {
    name,
    measure,
    frame(t) {
      const passed = t - last;
      last = t;
      if (!round) return;
      if (passed > 0) {
        time += passed;
        if (time >= round.loop) {
          time %= round.loop;
          since = -1;
        }
        looked += passed;
        if (looked >= LOOK) {
          const waited = looked;
          looked = 0;
          look(waited);
        }
      }
      round?.score.frame(time, since);
    },
    still() {
      clear();
      time = 0;
      since = -1;
      unseen = 0;
      looked = 0;
    },
  };
}

export function mountSystemDrawing(figure: Element, options: MountOptions = {}): { desk: SceneHandle; phone: SceneHandle } {
  const mount = (name: string, kind: string, build: (root: Element) => Round) => {
    const root = figure.querySelector(`[data-s1="${kind}"]`)!;
    return mountScene(root, drawingScene(name, root, build), options);
  };
  return { desk: mount('system-drawing', 'desk', deskRound), phone: mount('system-drawing-phone', 'phone', phoneRound) };
}
