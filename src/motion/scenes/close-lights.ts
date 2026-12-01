/**
 * The close's squares, alive (ruling 153): the wave the click on "Book a call" sends out, and the light that follows
 * the mouse. The design and how it was chosen: round3/e-close-background in the design workspace.
 *
 * Every slot of the field outside the type's box gets two drawings over its outline, both invisible at rest: a darker
 * outline, and a fill that grows from scale 0.55 as it comes, the way the staircases climb, and leaves by fading, the
 * way they clear. The wave and the mouse each ask for a strength from 0 to 1 and the slot shows the larger, so the two
 * never add up. The wave stops short of full strength and only the mouse draws an outline in the field, so the pointer's
 * place always reads over a passing wave.
 *
 * Nothing here sits under the type, takes the pointer or touches the field's own drawing, and none of it is in the
 * markup: it is built when the scene first measures and taken away with the still, so with reduced motion it never
 * exists. From frame to frame only opacity and transforms change.
 *
 * The wave is a function of the loop's time alone (close.ts calls it on every frame, on phones too). The mouse is for
 * the desktop picture (1024 px and up). It has its own tick on the page's shared clock, which runs only while something
 * changes, and it listens only while some of the band is on screen. Off screen or in a hidden tab its light goes out.
 */
import { lightSlots } from '../../components/shell/close-field';
import { sharedClock } from '../clock';
import { clamp01, EASE_HOUSE, fixed, prog, type MountOptions } from '../scene';

/** The wave, in seconds from its start. */
export const WAVE = {
  /** The front takes this long from the nearest slot to the farthest, slowing down towards the edges. */
  TRAVEL: 1.5,
  RISE: 0.22,
  FALL: 0.62,
  /** The strength at the nearest slot and at the farthest: it gathers towards the edges, as the field does. */
  NEAR: 0.42,
  FAR: 0.86,
  /** The emerald square answers this long after the front has reached the farthest slot. */
  ANSWER: 0.08,
  RING_IN: 0.32,
  RING_HOLD: 0.14,
  RING_OUT: 0.36,
} as const;
/** The whole wave, to the end of the emerald's answer. */
export const WAVE_LENGTH = WAVE.TRAVEL + WAVE.ANSWER + WAVE.RING_IN + WAVE.RING_HOLD + WAVE.RING_OUT;

/** The mouse. */
export const MOUSE = {
  /** How far the light reaches from the pointer, in the band's own pixels (three slots and a little). */
  REACH: 208,
  /** The trail: full to nothing. */
  FADE: 0.6,
  /** The closest slot's emerald outline after the pointer has moved on. */
  RING_FADE: 0.26,
  /** The tail of one frame's path starts this much weaker than its head, so a fast sweep has a direction. */
  TAIL: 0.35,
} as const;

/** How dark a slot at full strength is drawn. */
const FILL = 0.42;
const LINE = 0.5;
const FROM = 0.55;
const RINGS = 4;

const SVG = 'http://www.w3.org/2000/svg';

interface Slot {
  cx: number;
  cy: number;
  line: SVGElement;
  fill: SVGElement;
  /** When the wave's front arrives, in seconds from its start. */
  at: number;
  /** The wave's strength here. */
  peak: number;
  wave: number;
  waveScale: number;
  heat: number;
  /** The heat one tick ago. */
  was: number;
  /** The largest the mouse has drawn the fill since it was last empty. */
  heatScale: number;
  drawn: number;
  drawnScale: number;
  /** The words reach into this slot, so it stays dark. */
  behind: boolean;
}

/** Where the pointer was. `shut` is over a link, or over something in front of the close. */
interface Point {
  x: number;
  y: number;
  shut: boolean;
}

interface Ring {
  el: SVGElement;
  slot: number;
  v: number;
  drawn: number;
}

export interface Lights {
  /** Builds the drawings for the layout on screen and times the wave from `origin`, in the band's pixels. */
  measure(desktop: boolean, origin: { x: number; y: number }): void;
  /** Draws the wave `u` seconds after its start (any time outside it draws nothing). */
  wave(u: number): void;
  /** Takes everything away: the still. */
  still(): void;
}

/** The strength a heat is drawn at: strongest close by, thin at the edge of the light. */
const strength = (heat: number) => heat * Math.sqrt(heat);

export function createLights(section: HTMLElement, options: Pick<MountOptions, 'clock'> = {}): Lights {
  const doc = section.ownerDocument;
  const win = doc.defaultView as Window & typeof globalThis;
  const clock = options.clock ?? sharedClock(win);
  const band = section.querySelector<HTMLElement>('.close__band')!;

  let built: 'desktop' | 'phone' | null = null;
  let groups: Element[] = [];
  let slots: Slot[] = [];
  let rings: Ring[] = [];
  let answer: SVGElement | null = null;
  let lift: SVGElement | null = null;
  let half = 24;
  let quiet = false;

  const make = (parent: Element, className: string, x: number, y: number, size: number) => {
    const rect = doc.createElementNS(SVG, 'rect');
    rect.setAttribute('class', className);
    for (const [name, value] of Object.entries({ x, y, width: size, height: size })) rect.setAttribute(name, String(value));
    parent.append(rect);
    return rect;
  };

  const draw = (s: Slot) => {
    const heat = strength(s.heat);
    const v = s.behind ? 0 : Math.max(s.wave, heat);
    if (heat > 0) s.heatScale = Math.max(s.heatScale, FROM + (1 - FROM) * clamp01(heat / 0.8));
    else s.heatScale = 0;
    const scale = Math.max(s.wave > 0 ? s.waveScale : 0, s.heatScale);
    if (Math.abs(v - s.drawn) > 0.002 || (v === 0 && s.drawn !== 0)) {
      s.drawn = v;
      s.fill.style.opacity = fixed(v * FILL);
      s.line.style.opacity = fixed(v * LINE);
    }
    if (v > 0 && Math.abs(scale - s.drawnScale) > 0.002) {
      s.drawnScale = scale;
      s.fill.style.transform = scale > 0.998 ? '' : `scale(${fixed(scale)})`;
    }
  };

  /* ---------- the words ---------- */

  // in the design's own text, every slot is clear of these (KEEP_OUT in close-field.ts)
  const words = section.querySelectorAll('.close__lead, .close__word, .close__actions, .close__strip');

  /** A visitor's own text spacing can make the words wider than the room the design keeps for them. */
  const clear = () => {
    const box = band.getBoundingClientRect();
    const k = box.width / band.offsetWidth;
    if (!(k > 0)) return;
    const boxes = [...words].map((el) => el.getBoundingClientRect());
    let changed = false;
    for (const s of slots) {
      const x = box.left + s.cx * k;
      const y = box.top + s.cy * k;
      const r = half * k;
      const behind = boxes.some((b) => b.width > 0 && b.right > x - r && b.left < x + r && b.bottom > y - r && b.top < y + r);
      if (behind === s.behind) continue;
      s.behind = behind;
      draw(s);
      changed = true;
    }
    if (changed) wake();
  };
  let sizes: ResizeObserver | null = null;

  /* ---------- the mouse ---------- */

  /** The pointer on screen; `open` is over the close itself, not a link in it or something in front of it. */
  let client: { x: number; y: number; open: boolean } | null = null;
  let path: { x: number; y: number; open: boolean }[] = [];
  let last: Point | null = null;
  let recheck = false;
  let listening = false;
  let running = false;

  const isOpen = (target: EventTarget | null) =>
    target instanceof win.Element && band.contains(target) && !target.closest('a, button');

  /** Distance from a slot's centre to the path from a to b, and where on it the nearest point lies (0 to 1). */
  const reach = (s: Slot, a: { x: number; y: number }, b: { x: number; y: number }) => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = dx * dx + dy * dy;
    const k = len > 0 ? clamp01(((s.cx - a.x) * dx + (s.cy - a.y) * dy) / len) : 1;
    return { d: Math.hypot(s.cx - a.x - dx * k, s.cy - a.y - dy * k), k };
  };

  const tick = (dt: number) => {
    const width = band.offsetWidth;
    if (built !== 'desktop' || width === 0) return rest();
    // the band's real place and size on screen, read before anything is written: it is scaled between 1024 and 1440 px,
    // and the page may have scrolled under a still pointer
    const box = band.getBoundingClientRect();
    const k = box.width / width;
    const height = band.offsetHeight;
    const local = (p: { x: number; y: number; open: boolean }): Point => {
      const x = (p.x - box.left) / k;
      const y = (p.y - box.top) / k;
      return { x, y, shut: !p.open && x >= 0 && x <= width && y >= 0 && y <= height };
    };
    if (recheck && client) client.open = isOpen(doc.elementFromPoint(client.x, client.y));
    recheck = false;
    const now = client && local(client);
    const lit = !!now && client!.open;

    // the way the pointer came since the last frame, however far that was
    const points = path.map(local);
    path = [];
    if (last && points.length) points.unshift(last);
    const steps = points.length - 1;
    last = now;

    let moving = false;
    let nearest = -1;
    let nearestD = half + 32;
    slots.forEach((s, i) => {
      s.was = s.heat;
      let heat = Math.max(0, s.was - dt / MOUSE.FADE);
      for (let n = 0; n < steps; n++) {
        if (points[n].shut && points[n + 1].shut) continue;
        const r = reach(s, points[n], points[n + 1]);
        if (r.d >= MOUSE.REACH) continue;
        const tail = 1 - MOUSE.TAIL * (1 - (n + r.k) / steps);
        heat = Math.max(heat, (1 - r.d / MOUSE.REACH) * tail);
      }
      if (lit && now) {
        const d = Math.hypot(s.cx - now.x, s.cy - now.y);
        heat = Math.max(heat, 1 - d / MOUSE.REACH);
        if (!s.behind && d < nearestD) {
          nearestD = d;
          nearest = i;
        }
      }
      s.heat = heat;
    });
    if (nearest >= 0) slots[nearest].heat = 1;
    for (const s of slots) {
      if (s.heat === s.was) continue;
      draw(s);
      moving = true;
    }

    if (nearest >= 0 && !rings.some((r) => r.slot === nearest && r.v === 1)) {
      const ring = rings.find((r) => r.slot === nearest) ?? rings.reduce((a, b) => (b.v < a.v ? b : a));
      ring.slot = nearest;
      ring.v = 1;
      ring.el.setAttribute('transform', `translate(${slots[nearest].cx} ${slots[nearest].cy})`);
    }
    for (const ring of rings) {
      ring.v = ring.slot === nearest && nearest >= 0 ? 1 : Math.max(0, ring.v - dt / MOUSE.RING_FADE);
      if (ring.v !== ring.drawn) {
        ring.drawn = ring.v;
        ring.el.style.opacity = fixed(ring.v);
        moving = true;
      }
      if (ring.v === 0) ring.slot = -1;
    }
    if (!moving) rest();
  };
  const wake = () => {
    if (running || built !== 'desktop') return;
    running = true;
    clock.add(tick);
  };
  const rest = () => {
    if (!running) return;
    running = false;
    clock.remove(tick);
  };

  const onMove = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse') return onOther(event);
    const all = event.getCoalescedEvents?.() ?? [];
    const open = isOpen(event.target);
    for (const e of all.length ? all : [event]) path.push({ x: e.clientX, y: e.clientY, open });
    client = { x: event.clientX, y: event.clientY, open };
    wake();
  };
  const forget = () => {
    client = null;
    last = null;
    path = [];
  };
  const onGone = () => {
    forget();
    wake();
  };
  /** Only a mouse lights the squares: a touch or a pen puts out what one had lit (ruling 173d). */
  const onOther = (event: PointerEvent) => {
    if (client && event.pointerType !== 'mouse') onGone();
  };
  /** Off screen, in a hidden tab and before the still: the light goes out at once and the tick stops. */
  const dark = () => {
    forget();
    for (const s of slots) {
      if (s.heat === 0) continue;
      s.heat = 0;
      draw(s);
    }
    for (const ring of rings) {
      ring.slot = -1;
      ring.v = ring.drawn = 0;
      ring.el.style.opacity = '0';
    }
    rest();
  };
  const onTab = () => {
    if (doc.hidden) dark();
  };
  const onShift = () => {
    if (!client) return;
    // the page moved, not the pointer: the light jumps to its new place and draws no path
    last = null;
    recheck = true;
    wake();
  };
  const onWheel = (event: WheelEvent) => {
    client ??= { x: event.clientX, y: event.clientY, open: false };
    onShift();
  };
  const listen = (on: boolean) => {
    if (on === listening) return;
    listening = on;
    const change = on ? 'addEventListener' : 'removeEventListener';
    const passive = { passive: true };
    win[change]('pointermove', onMove as EventListener, passive);
    win[change]('pointerdown', onOther as EventListener, passive);
    win[change]('wheel', onWheel as EventListener, passive);
    win[change]('scroll', onShift, passive);
    win[change]('resize', onShift, passive);
    win[change]('blur', onGone);
    doc[change]('visibilitychange', onTab);
    doc.documentElement[change]('pointerleave', onGone);
    if (!on) dark();
  };
  let observer: IntersectionObserver | null = null;

  return {
    measure(desktop, origin) {
      const layout = desktop ? 'desktop' : 'phone';
      if (built !== layout) {
        this.still();
        const field = section.querySelector(`.close__field--${layout}`);
        const ink = field?.querySelector('[data-close-ink]');
        const emerald = field?.querySelector('.close__emerald');
        if (!field || !ink || !emerald) return;
        const { cell, cells } = lightSlots(desktop);
        half = cell / 2;
        const under = doc.createElementNS(SVG, 'g');
        under.setAttribute('class', 'close__lights');
        ink.before(under);
        const over = doc.createElementNS(SVG, 'g');
        over.setAttribute('class', 'close__rings');
        ink.after(over);
        groups = [under, over];
        slots = cells.map(([x, y]) => ({
          cx: x + half,
          cy: y + half,
          fill: make(under, 'close__light', x, y, cell),
          line: make(under, 'close__edge', x + 0.5, y + 0.5, cell - 1),
          at: 0,
          peak: 0,
          wave: 0,
          waveScale: 0,
          heat: 0,
          was: 0,
          heatScale: 0,
          drawn: 0,
          drawnScale: 1,
          behind: false,
        }));
        const ex = Number(emerald.getAttribute('x'));
        const ey = Number(emerald.getAttribute('y'));
        lift = make(over, 'close__lift', ex, ey, cell);
        // "Book a call"'s own ring: 2 px, 4 px out (half of both on the phone's smaller cells)
        const out = desktop ? 5 : 3;
        answer = make(over, 'close__answer', ex - out, ey - out, cell + 2 * out);
        rings = desktop
          ? Array.from({ length: RINGS }, () => ({ el: make(over, 'close__near', -half - out, -half - out, cell + 2 * out), slot: -1, v: 0, drawn: 0 }))
          : [];
        built = layout;
        quiet = false;
        // the pointer is only listened to while some of the band is on screen
        if (desktop && typeof win.IntersectionObserver === 'function') {
          observer = new win.IntersectionObserver((entries) => {
            listen(built === 'desktop' && entries[entries.length - 1].isIntersecting);
          });
          observer.observe(band);
        }
        if (typeof win.ResizeObserver === 'function') {
          sizes = new win.ResizeObserver(clear);
          for (const el of words) sizes.observe(el);
        }
      }
      clear();
      // the front leaves the nearest slot first and slows towards the farthest: r = 1 - (1 - t)^1.5
      const d = slots.map((s) => Math.hypot(s.cx - origin.x, s.cy - origin.y));
      const near = Math.min(...d);
      const far = Math.max(...d);
      slots.forEach((s, i) => {
        const k = (d[i] - near) / (far - near);
        s.at = WAVE.TRAVEL * (1 - (1 - k) ** (2 / 3));
        s.peak = WAVE.NEAR + (WAVE.FAR - WAVE.NEAR) * k;
      });
    },
    wave(u) {
      const still = u <= 0 || u >= WAVE_LENGTH;
      if (still && quiet) return;
      quiet = still;
      for (const s of slots) {
        const t = u - s.at;
        const on = !still && t > 0 && t < WAVE.RISE + WAVE.FALL;
        if (!on && s.wave === 0) continue;
        const rise = EASE_HOUSE(prog(t, 0, WAVE.RISE));
        const fall = prog(t, WAVE.RISE, WAVE.FALL);
        s.wave = on ? s.peak * rise * (1 - fall) ** 2 : 0;
        s.waveScale = FROM + (1 - FROM) * rise;
        draw(s);
      }
      if (answer && lift) {
        const t = still ? -1 : u - WAVE.TRAVEL - WAVE.ANSWER;
        const come = EASE_HOUSE(prog(t, 0, WAVE.RING_IN));
        const go = prog(t, WAVE.RING_IN + WAVE.RING_HOLD, WAVE.RING_OUT);
        const v = come * (1 - go * go * (3 - 2 * go));
        answer.style.opacity = fixed(v);
        answer.style.transform = v > 0 ? `scale(${fixed(0.82 + 0.18 * come)})` : '';
        lift.style.opacity = fixed(0.5 * v);
      }
    },
    still() {
      observer?.disconnect();
      observer = null;
      sizes?.disconnect();
      sizes = null;
      listen(false);
      dark();
      for (const g of groups) g.remove();
      groups = [];
      slots = [];
      rings = [];
      answer = lift = null;
      built = null;
    },
  };
}
