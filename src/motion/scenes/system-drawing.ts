/**
 * The system drawing S1e2 on the Collaboration page (d1/diagram: s1o2g-nocursor.html, the motion in
 * src-s1-enriched/core.js and src-s1e2g/core.js, the page behaviour in NOTES-S1-enriched.md, "S1o behaviour on the
 * page"). Motion is spent once:
 *
 * - When 35% of the drawing is on screen (or, for a drawing taller than the screen can show that much of, 90% of the
 *   share it can show), its lines draw themselves in once, in work order (2.31 s, the house curve),
 *   and the drawing rests as a still, complete figure. Nothing moves by itself after that.
 * - Desktop: a mouse or pen that stays on the drawing for 120 ms plays the emerald pulse once (7.85 s): one job travels
 *   the path, each box takes its emerald edge as the job reaches it, the rows it touches take their marks, and the four
 *   example chips come and go. A pointer that crosses on its way elsewhere does nothing; entering again during a round
 *   neither restarts nor queues it; leaving and coming back after a round plays it again; a pointer that arrives during
 *   the draw-in plays the round as the lines finish, unless it has left. A tap (a click) plays it; a finger entering
 *   does not, so scrolling past never starts it.
 * - Phone: the same draw-in on the phone drawing's own lines (Paper PP8-0); a tap plays the same round on them (ruling
 *   11, the phone notes: "the pulse plays on tap"): the run and its head travel the lines, each box takes a 2 px emerald
 *   edge while the job is in it, and today's refresh square fills again. The phone draws no example chips or row marks.
 * - Off screen (under 15%) or in a hidden tab, a draw-in or a round in progress waits. Reduced motion: the complete
 *   still, no draw-in, no pulse; the markup is that still.
 *
 * Each drawing is one scene whose time runs through the draw-in to 2.31 s and rests there; a round moves the scene's
 * end one round later and plays on to it (the scene's time stands still while it rests).
 */
import { EASE_HOUSE, bezier, clamp01, createWriter, fixed, mountScene, prog, type MountOptions, type Scene, type SceneHandle } from '../scene';

const EASE = EASE_HOUSE;
/** On-screen travel: the pulse between two boxes. */
const EASE_IO = bezier(0.65, 0, 0.35, 1);
/** The share of a drawing on screen that starts its draw-in. */
const DRAW_AT = 0.35;
/** A pointer's hover intent before the pulse, in seconds. */
const INTENT = 0.12;

/** The lines draw themselves in work order: [line, start, duration]. */
const DRAWS = [
  ['c1', 0.0, 0.3], // the request comes in
  ['c2', 0.25, 0.3], // the agents hand work to Workflows
  ['c3', 0.47, 0.3], // Workflows to your tools
  ['c4', 0.51, 0.3], //   and Workflows to the database, together
  ['c5', 0.75, 0.3], // your tools to the database
  ['c6', 1.01, 0.36], // the database feeds the AI layer
  ['c7', 1.31, 0.72], // the emerald answer, back up to the agents
  ['c8', 1.95, 0.36], // hands over to your team; complete at 2.31
] as const;
export const DRAW_END = 2.31;

/** One job: [line, departs, travel time, the box it enters]. */
const HOPS = [
  ['c1', 0.45, 0.42, 'voice'], // a call reaches the voice agent
  ['c2', 1.25, 0.46, 'workflows'], // intake and routing
  ['c3', 2.05, 0.42, 'tools'], // into calendar and bookings
  ['c5', 2.9, 0.46, 'database'], // the booking settles in the database
  ['c6', 3.75, 0.46, 'ai-layer'], // the database feeds the AI layer: extracted memory
  ['c7', 4.7, 0.86, 'agents'], // the answer runs back to the agents on the emerald line
  ['c8', 5.9, 0.52, 'team'], // hands over to your team
] as const;
const TRAIL = 56;
const LAST_OFF = 7.55;
export const ROUND_END = 7.85;
/** The four example chips: [chip, in, out]. */
const CHIPS = [
  ['1', 0.05, 1.2],
  ['2', 2.55, 3.65],
  ['3', 4.3, 5.4],
  ['4', 6.45, 7.55],
] as const;
/** A row's mark holds while its chip is up. */
const MARK_CHIP: Record<string, string> = { tools: '2', 'ai-layer': '3' };

const env = (t: number, on: number, off: number | null, din: number, dout: number) => {
  if (t < on) return 0;
  const a = EASE(prog(t, on, din));
  return off == null || t < off ? a : a * (1 - EASE(prog(t, off, dout)));
};
/** The input of an increasing curve that gives `y`. */
const inverse = (fn: (x: number) => number, y: number) => {
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 40; i++) {
    const m = (lo + hi) / 2;
    if (fn(m) < y) lo = m;
    else hi = m;
  }
  return (lo + hi) / 2;
};

interface DeskScene extends Scene {
  /** The scene time the round starts at, or null for none; moving it moves the scene's end. */
  pulseAt: number | null;
}

/* ---------- the desktop drawing ---------- */

function deskDrawing(svg: SVGSVGElement): DeskScene {
  const q = <T extends Element = SVGElement>(sel: string) => svg.querySelector<T>(sel);
  const write = createWriter();
  const lines = DRAWS.map(([id]) => {
    const part = q(`g[data-s1-line="${id}"]`)!;
    const path = part.querySelector<SVGPathElement>('[data-s1-path]')!;
    return {
      id,
      path,
      head: part.querySelector('[data-s1-head]'),
      label: part.querySelector('[data-s1-label]'),
      port: q(`[data-s1-port][data-s1-line="${id}"]`),
      accent: path.classList.contains('s1-cn--accent'),
      d: path.getAttribute('d') ?? '',
      length: 0,
    };
  });
  const byId = Object.fromEntries(lines.map((l) => [l.id, l]));
  const pieces = [...svg.querySelectorAll<SVGPathElement>('[data-s1-beam] path')];
  const dot = q('[data-s1-dot]');
  const edges = Object.fromEntries([...svg.querySelectorAll('[data-s1-edge]')].map((e) => [e.getAttribute('data-s1-edge')!, e]));
  const marks = Object.fromEntries([...svg.querySelectorAll('[data-s1-mark]')].map((e) => [e.getAttribute('data-s1-mark')!, e]));
  const chips = Object.fromEntries([...svg.querySelectorAll('[data-s1-chip]')].map((e) => [e.getAttribute('data-s1-chip')!, e]));
  const today = q('[data-s1-today]');
  let beamOn: string | null = null;
  /** When each box is lit: [box, on, off]. */
  let windows: [string, number, number][] = [];

  const op = (el: Element | null | undefined, v: number) => el && write.css(el, 'opacity', fixed(v));
  const tone = (id: string) => (byId[id].accent ? 'var(--d1-signal)' : 'var(--d1-accent)');

  function draw(td: number) {
    for (const [id, t0, d] of DRAWS) {
      const l = byId[id];
      const p = EASE(prog(td, t0, d));
      if (p >= 1) {
        write.css(l.path, 'stroke-dasharray', '');
        write.css(l.path, 'stroke-dashoffset', '');
      } else {
        write.css(l.path, 'stroke-dasharray', `${l.length.toFixed(2)} ${(l.length + 20).toFixed(0)}`);
        write.css(l.path, 'stroke-dashoffset', (l.length * (1 - p)).toFixed(2));
      }
      op(l.head, prog(td, t0 + d - 0.04, 0.12));
      op(l.label, EASE(prog(td, t0 + d * 0.5, 0.24)));
      op(l.port, prog(td, t0, 0.08));
    }
  }

  /** The pulse: a short emerald run on the line that fades towards its tail, and the dot at its head. */
  function trail(id: string, h: number) {
    const l = byId[id];
    if (beamOn !== id) {
      for (const p of pieces) {
        p.setAttribute('d', l.d);
        write.css(p, 'stroke', tone(id));
      }
      beamOn = id;
    }
    const k = pieces.length;
    const s = TRAIL / k;
    pieces.forEach((p, i) => {
      const a = Math.max(0, h - (i + 1) * s);
      const b = Math.min(l.length, h - i * s);
      if (b - a < 0.05) return op(p, 0);
      write.css(p, 'stroke-dasharray', `${(b - a).toFixed(2)} ${(l.length + TRAIL + 50).toFixed(0)}`);
      write.css(p, 'stroke-dashoffset', (-a).toFixed(2));
      op(p, (1 - i / k) ** 1.6);
    });
    if (!dot) return;
    if (h < 0 || h > l.length) return op(dot, 0);
    const pt = l.path.getPointAtLength(h);
    write.css(dot, 'transform', `translate(${pt.x.toFixed(2)}px, ${pt.y.toFixed(2)}px)`);
    write.css(dot, 'fill', tone(id));
    op(dot, Math.min(1, h / 3, (l.length - h) / 5)); // slips under the box it reaches
  }

  function job(tp: number) {
    const on = tp >= 0;
    const hop = on ? HOPS.find(([, t0, d]) => tp >= t0 && tp <= t0 + d) : undefined;
    if (hop) {
      const [id, t0, d] = hop;
      trail(id, EASE_IO(prog(tp, t0, d)) * (byId[id].length + TRAIL));
    } else {
      for (const p of pieces) op(p, 0);
      op(dot, 0);
    }
    const lit: Record<string, number> = {};
    const marked: Record<string, number> = {};
    if (on)
      for (const [box, a, b] of windows) {
        lit[box] = Math.max(lit[box] ?? 0, env(tp, a, b, 0.16, 0.3));
        if (marks[box]) {
          const chip = MARK_CHIP[box];
          const hold = chip ? CHIPS.find(([c]) => c === chip)![2] : b;
          marked[box] = Math.max(marked[box] ?? 0, env(tp, a + 0.08, Math.max(b, hold), 0.16, 0.3));
        }
      }
    for (const box in edges) if (box !== 'calendar') op(edges[box], lit[box] ?? 0);
    for (const box in marks) op(marks[box], marked[box] ?? 0);
    for (const [id, a, b] of CHIPS) {
      const t = on ? tp : -1;
      op(chips[id], env(t, a, b, 0.22, 0.18));
      if (chips[id]) write.css(chips[id], 'transform', `translate(0px, ${(4 * (1 - EASE(prog(t, a, 0.22)))).toFixed(2)}px)`);
    }
    /* the database's own beats: the Calendar tag takes its emerald edge 80 ms after the database's rim and keeps it
       while the database is lit; the Daily refresh strip's last day clears softly as the job starts and fills from the
       bottom 160 ms after the database lights, so it fills once a round and is solid at rest */
    const [, dbOn, dbOff] = windows.find(([box]) => box === 'database') ?? ['database', 0, 0];
    op(edges.calendar, on ? env(tp, dbOn + 0.08, dbOff, 0.16, 0.3) : 0);
    let fill = 1;
    let height = 1;
    if (on && tp < dbOn + 0.16) fill = 1 - EASE(prog(tp, 0.05, 0.4));
    else if (on) height = EASE(prog(tp, dbOn + 0.16, 0.4));
    op(today, fill);
    if (today) write.css(today, 'transform', height < 1 ? `scaleY(${fixed(height, 4)})` : 'none');
  }

  return {
    name: 'system-drawing',
    pulseAt: null,
    measure() {
      // still() takes the attribute away, and the runner measures on every start (the first, and each one after reduced
      // motion is switched off again), so set here it comes back whenever the drawing plays
      svg.setAttribute('data-s1-live', '');
      for (const l of lines) l.length = l.path.getTotalLength();
      // each box takes its edge when the pulse's head reaches it and gives it back as the tail leaves
      windows = [['requests', 0, HOPS[0][1] + 0.06]];
      HOPS.forEach(([id, t0, d, box], i) => {
        const length = byId[id].length;
        const arrives = t0 + d * inverse(EASE_IO, length / (length + TRAIL));
        windows.push([box, arrives, i + 1 < HOPS.length ? HOPS[i + 1][1] + 0.06 : LAST_OFF]);
      });
    },
    start: () => 0,
    frame(t) {
      draw(t >= DRAW_END ? Infinity : t);
      job(this.pulseAt !== null && t >= this.pulseAt ? t - this.pulseAt : -1);
    },
    still() {
      write.restore();
      beamOn = null;
      this.pulseAt = null;
      svg.removeAttribute('data-s1-live');
    },
    get end() {
      return this.pulseAt === null ? DRAW_END : this.pulseAt + ROUND_END;
    },
  };
}

/* ---------- the phone drawing: its lines are 1 px boxes, drawn in by scaling each along the way the line runs ---------- */

function phoneDrawing(root: HTMLElement): DeskScene {
  const write = createWriter();
  const lines = DRAWS.map(([id]) => {
    const parts = [...root.querySelectorAll<HTMLElement>(`[data-s1-line="${id}"]`)];
    // the return line runs up the right lane, from the AI layer to the agents: the reverse of the page's order
    const up = id === 'c7';
    const segments = parts.flatMap((p) => [...p.querySelectorAll<HTMLElement>('[data-s1-path]')]);
    if (up) segments.reverse();
    return {
      id,
      up,
      accent: id === 'c7',
      // each part's place in the drawing (its centre line, top and bottom), measured with the lengths
      segments: segments.map((el) => ({ el, from: 0, length: 0, x: 0, top: 0, bottom: 0 })),
      length: 0,
      heads: parts.flatMap((p) => [...(p.matches('[data-s1-head]') ? [p] : []), ...p.querySelectorAll<Element>('[data-s1-head]')]),
      // the return line leaves the AI layer through the little corner that carries its port
      ports: parts.flatMap((p) => [...p.querySelectorAll<Element>('[data-s1-port]')].map((port) => (port.closest('svg') ?? port) as Element)),
      labels: [...root.querySelectorAll<Element>(`[data-s1-label="${id}"]`)],
    };
  });
  const byId = Object.fromEntries(lines.map((l) => [l.id, l]));
  const trailEl = root.querySelector<HTMLElement>('[data-s1-beam]');
  const dot = root.querySelector<HTMLElement>('[data-s1-dot]');
  const today = root.querySelector<HTMLElement>('[data-s1-today]');
  // the boxes the job lights: the node boxes, and the agents' dashed group
  const boxes: Record<string, HTMLElement> = Object.fromEntries(
    [...root.querySelectorAll<HTMLElement>('[data-s1-node]'), ...root.querySelectorAll<HTMLElement>('[data-s1-group]')].map((el) => [
      el.getAttribute('data-s1-node') ?? el.getAttribute('data-s1-group')!,
      el,
    ]),
  );
  let windows: [string, number, number][] = [];
  const op = (el: Element | null | undefined, v: number) => el && write.css(el, 'opacity', fixed(v));
  const tone = (id: string) => (byId[id].accent ? 'var(--d1-signal)' : 'var(--d1-accent)');

  function draw(td: number) {
    for (const [id, t0, d] of DRAWS) {
      const l = byId[id];
      const p = EASE(prog(td, t0, d));
      const drawn = p * l.length;
      for (const s of l.segments) {
        // a line with no length yet (not laid out) draws all its parts together
        const k = l.length > 0 ? (s.length > 0 ? clamp01((drawn - s.from) / s.length) : drawn > s.from ? 1 : 0) : p;
        write.css(s.el, 'transform-origin', l.up ? '50% 100%' : '50% 0');
        write.css(s.el, 'transform', k >= 1 ? 'none' : `scaleY(${fixed(k, 4)})`);
      }
      for (const head of l.heads) op(head, prog(td, t0 + d - 0.04, 0.12));
      for (const label of l.labels) op(label, EASE(prog(td, t0 + d * 0.5, 0.24)));
      for (const port of l.ports) op(port, prog(td, t0, 0.08));
    }
  }

  /** The point `h` along a line, the part it lies on, and where on the page of the drawing that is. */
  function at(id: string, h: number) {
    const l = byId[id];
    const s = l.segments.find((seg) => h <= seg.from + seg.length) ?? l.segments[l.segments.length - 1];
    const local = Math.min(Math.max(0, h - s.from), s.length);
    return { s, x: s.x, y: l.up ? s.bottom - local : s.top + local };
  }

  /** The pulse on a line: the run behind the head, within the part the head is on, and the dot at the head. */
  function trail(id: string, h: number) {
    const l = byId[id];
    if (!l.segments.length || l.length <= 0) return;
    const b = Math.min(l.length, h);
    const a = Math.max(0, h - TRAIL);
    if (trailEl) {
      if (b - a < 0.5) op(trailEl, 0);
      else {
        const head = at(id, b);
        // the run stays on the part the head is on
        const tail = at(id, Math.max(a, head.s.from));
        const top = Math.min(head.y, tail.y);
        const height = Math.abs(head.y - tail.y);
        write.css(trailEl, 'transform', `translate(${fixed(head.x - 1, 2)}px, ${fixed(top, 2)}px)`);
        write.css(trailEl, 'height', `${fixed(height, 2)}px`);
        write.css(trailEl, 'background', `linear-gradient(${l.up ? 'to top' : 'to bottom'}, transparent, ${tone(id)})`);
        op(trailEl, 1);
      }
    }
    if (!dot) return;
    if (h < 0 || h > l.length) return op(dot, 0);
    const p = at(id, h);
    write.css(dot, 'transform', `translate(${fixed(p.x - 3.5, 2)}px, ${fixed(p.y - 3.5, 2)}px)`);
    write.css(dot, 'background', tone(id));
    op(dot, Math.min(1, h / 3, (l.length - h) / 5)); // slips under the box it reaches
  }

  function job(tp: number) {
    const on = tp >= 0;
    const hop = on ? HOPS.find(([, t0, d]) => tp >= t0 && tp <= t0 + d) : undefined;
    if (hop) {
      const [id, t0, d] = hop;
      trail(id, EASE_IO(prog(tp, t0, d)) * (byId[id].length + TRAIL));
    } else {
      op(trailEl, 0);
      op(dot, 0);
    }
    // each box takes a 2 px emerald edge while the job is in it (the dark AI layer's in the brighter emerald)
    const lit: Record<string, number> = {};
    if (on) for (const [box, a, b] of windows) lit[box] = Math.max(lit[box] ?? 0, env(tp, a, b, 0.16, 0.3));
    for (const box in boxes) {
      const v = lit[box] ?? 0;
      if (v <= 0.001) {
        write.css(boxes[box], 'outline', '');
        write.css(boxes[box], 'outline-offset', '');
        continue;
      }
      const color = box === 'ai-layer' ? 'var(--d1-signal)' : 'var(--d1-accent)';
      write.css(boxes[box], 'outline', `2px solid color-mix(in srgb, ${color} ${Math.round(v * 100)}%, transparent)`);
      write.css(boxes[box], 'outline-offset', '-1px');
    }
    // today's refresh square clears as the job starts and fills again once the database has it, as on the desktop
    const [, dbOn] = windows.find(([box]) => box === 'database') ?? ['database', 0, 0];
    let fill = 1;
    let height = 1;
    if (on && tp < dbOn + 0.16) fill = 1 - EASE(prog(tp, 0.05, 0.4));
    else if (on) height = EASE(prog(tp, dbOn + 0.16, 0.4));
    op(today, fill);
    if (today) {
      write.css(today, 'transform-origin', '50% 100%');
      write.css(today, 'transform', height < 1 ? `scaleY(${fixed(height, 4)})` : 'none');
    }
  }

  return {
    name: 'system-drawing-phone',
    pulseAt: null,
    measure() {
      // set on every start, as on the desk drawing, so a start after reduced motion brings the lines back
      root.setAttribute('data-s1-live', '');
      const base = root.getBoundingClientRect();
      for (const l of lines) {
        let at = 0;
        for (const s of l.segments) {
          s.from = at;
          s.length = s.el.offsetHeight;
          // where the part is drawn, with any draw-in scale taken off (offsets are the laid-out box)
          const box = s.el.getBoundingClientRect();
          s.x = box.left - base.left + box.width / 2;
          s.bottom = box.bottom - base.top;
          s.top = s.bottom - s.length;
          if (!l.up) {
            s.top = box.top - base.top;
            s.bottom = s.top + s.length;
          }
          at += s.length;
        }
        l.length = at;
      }
      windows = [['requests', 0, HOPS[0][1] + 0.06]];
      HOPS.forEach(([id, t0, d, box], i) => {
        const length = byId[id].length;
        const arrives = t0 + d * inverse(EASE_IO, length / (length + TRAIL));
        windows.push([box, arrives, i + 1 < HOPS.length ? HOPS[i + 1][1] + 0.06 : LAST_OFF]);
      });
    },
    start: () => 0,
    frame(t) {
      draw(t >= DRAW_END ? Infinity : t);
      job(this.pulseAt !== null && t >= this.pulseAt ? t - this.pulseAt : -1);
    },
    still() {
      write.restore();
      this.pulseAt = null;
      root.removeAttribute('data-s1-live');
    },
    get end() {
      return this.pulseAt === null ? DRAW_END : this.pulseAt + ROUND_END;
    },
  };
}

/* ---------- mounting ---------- */

export function mountSystemDrawing(figure: Element, options: MountOptions = {}): { desk: SceneHandle; phone: SceneHandle } {
  const svg = figure.querySelector<SVGSVGElement>('[data-s1="desk"]')!;
  const phoneRoot = figure.querySelector<HTMLElement>('[data-s1="phone"]')!;
  const view = figure.ownerDocument.defaultView!;
  const scene = deskDrawing(svg);
  const phoneScene = phoneDrawing(phoneRoot);
  const at = { ...options, threshold: 0.15, armAt: DRAW_AT };
  const desk = mountScene(svg, scene, { ...at, observe: svg });
  const phone = mountScene(phoneRoot, phoneScene, { ...at, observe: phoneRoot });

  /* the round: one at a time per drawing, asked for by a pointer's intent or a tap */
  const roundOf = (handle: SceneHandle, s: DeskScene) => () => {
    if (!handle.live) return;
    const t = handle.time;
    const round = s.pulseAt;
    if (round !== null && t < round + ROUND_END) return; // a round is playing, or waits for the lines: never two
    // during the draw-in the round runs as soon as the lines are in
    s.pulseAt = Math.max(t, DRAW_END);
    handle.resume();
  };
  let intent: number | undefined;
  const request = roundOf(desk, scene);
  svg.addEventListener('pointerenter', (e) => {
    if ((e as PointerEvent).pointerType === 'touch') return; // a finger is handled by its tap, so a scroll never starts it
    view.clearTimeout(intent);
    intent = view.setTimeout(request, INTENT * 1000);
  });
  svg.addEventListener('pointerleave', (e) => {
    if ((e as PointerEvent).pointerType === 'touch') return;
    view.clearTimeout(intent);
    // a round asked for during the draw-in is dropped when the pointer leaves before it starts
    if (scene.pulseAt !== null && desk.time < scene.pulseAt) scene.pulseAt = null;
  });
  svg.addEventListener('click', request);
  // the phone drawing has no pointer to rest on: a tap plays its round (the phone notes: "the pulse plays on tap")
  phoneRoot.addEventListener('click', roundOf(phone, phoneScene));
  return { desk, phone };
}
