/**
 * The close, "C2 on g2", ported from the design workspace's study (d1/motion/close/src/close.src.html, ?v=c2&bg=g2;
 * its NOTES.md, "C2" and "Backgrounds"). A 9 s loop that starts once half of the band is on screen, or where the
 * visitor stops with 15% or more of it there, and then plays while 15% or more is: the caret blinks,
 * the page's words type themselves on a seeded rhythm, the Agent pointer glides to "Book a call" (hover #006045 as its
 * tip enters, press 0.96), rests there, glides back, and the line clears (7.35 to 7.75 s); while it is empty the g2
 * field's ink climbs again (7.85 to 8.79 s), cell by cell from scale 0.55 like the mark's intro, the emerald last.
 *
 * The click also sends a wave through the squares round the words, and the squares near the mouse light up
 * (close-lights.ts; ruling 153). The wave leaves the pressed button as it is fully down, the emerald square answers
 * last, and it is over before the pointer leaves (3.695 to 6.095 s). Nothing else in the loop knows about either.
 *
 * Every page types its own words (src/content/shell.ts). The study's 9 s were timed for "working on." (11 characters):
 * the typing keeps its pace per character and every later beat keeps its distance from the end of the typing, so a
 * shorter or longer word shortens or lengthens the loop by its typing alone. Contact's close has no buttons and no
 * pointer: only the words and the field move, and the finished words send the wave.
 *
 * The phone band is the Paper drawing (358 x 486, 24 px cells) on the same frame function: the caret 3 x 58 at 3 px
 * after the word, the pointer pressing where the drawing puts it on "Book a call", and resting left of the icon
 * strip, the one place on the phone band where the Agent and its tag fit beside the buttons without covering a word.
 *
 * When the band is off screen as the page loads, the first frame is the study's live opening (the empty line, the
 * field about to climb). A visitor is still scrolling then, so this first climb waits a beat and takes 1.6 s; from
 * its end on, and in every later loop, the study's own times hold (ruling 137). When the band is already in view, the
 * loop starts just after the words are typed, the frame closest to the still, so nothing jumps.
 */
import { createLights } from './close-lights';
import {
  boxIn,
  clamp01,
  countUpTo,
  createWriter,
  DESKTOP,
  EASE_HOUSE,
  EASE_TRAVEL_SOFT,
  EASE_UI,
  fixed,
  glide,
  mountScene,
  prog,
  typingTimes,
  type Leg,
  type MountOptions,
  type Scene,
  type SceneHandle,
} from '../scene';

/** The study's beats for "working on.". */
const BASE = { TYPE: [0.35, 1.75], G1: [2.6, 3.4], CLICK: 3.62, G2: [6.3, 7.05], CLEAR: 7.35, CARET_BACK: 7.8, LOOP: 9 } as const;
const BASE_CHARS = 11;
const PER_CHAR = (BASE.TYPE[1] - BASE.TYPE[0]) / BASE_CHARS;
const CLEAR_DUR = 0.4;
const DOWN = 0.075;
const HOLD = 0.06;
const PRESS = 0.16;
const BLINK = 0.53;
/** The field's ink: each cell's start after the climb begins (two staircases), then the emerald. */
const INK_STARTS = [0, 0.08, 0.155, 0.225, 0.29, 0.35, 0.47, 0.525, 0.575, 0.62];
const EMERALD_AT = 0.66;
const INK_FROM = 0.55;
/** The whole climb, to the emerald's end. */
const CLIMB = 0.94;
/** The first climb after a visitor scrolls to the band: the wait before it, and its own, slower length. */
const FIRST_HOLD = 0.3;
const FIRST_CLIMB = 1.6;
/** The share of the band on screen that starts the loop as the visitor scrolls, and the rest, in seconds, that starts
 * it with less. */
const START_AT = 0.5;
const START_AFTER = 0.4;
/** On Contact the wave follows the last character by this long. */
const WAVE_AFTER_WORDS = 0.3;

const INK = '#18181B';
const HOVER = '#006045';
const mix = (a: string, b: string, k: number) =>
  '#' +
  [1, 3, 5]
    .map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0'))
    .join('');

export function closeScene(section: HTMLElement, options: Pick<MountOptions, 'clock'> = {}): Scene {
  const doc = section.ownerDocument;
  const win = doc.defaultView as Window;
  const q = <T extends Element = HTMLElement>(selector: string, from: ParentNode = section) => from.querySelector<T>(selector);
  const band = q('.close__band')!;
  const content = q('.close__content')!;
  const word = q('[data-close-word]')!;
  const caret = q('[data-close-caret]')!;
  const actions = q('[data-close-actions]');
  const pointer = q('[data-close-pointer]');
  const arrow = pointer ? q<SVGElement>('svg', pointer) : null;
  const book = actions ? q('.close__button', actions) : null;
  const strip = q('.close__strip')!;
  const w = createWriter();
  const lights = createLights(section, options);

  const words = word.textContent ?? '';
  const shift = ([...words].length - BASE_CHARS) * PER_CHAR;
  const S = {
    TYPE: [BASE.TYPE[0], BASE.TYPE[1] + shift] as const,
    G1: [BASE.G1[0] + shift, BASE.G1[1] + shift] as const,
    CLICK: BASE.CLICK + shift,
    G2: [BASE.G2[0] + shift, BASE.G2[1] + shift] as const,
    CLEAR: BASE.CLEAR + shift,
    CARET_BACK: BASE.CARET_BACK + shift,
    LOOP: BASE.LOOP + shift,
  };
  /** The field's ink fades with the line clear and climbs again in the empty line. */
  const INK_OUT = S.LOOP - 1.65;
  const INK_IN = S.LOOP - 1.15;
  const typeTimes = typingTimes(words, S.TYPE[0], S.TYPE[1]);
  /** The wave starts with the button fully down; on Contact, where nothing is pressed, after the last character. */
  const WAVE_AT = book ? S.CLICK + DOWN : S.TYPE[1] + WAVE_AFTER_WORDS;
  /** Where the opening starts, so that its climb ends when the loop's own would; null when the band was in view. */
  let opensAt: number | null = null;

  let chars: HTMLElement[] = [];
  let ends: number[] = [];
  let startX = 0;
  let gap = 8;
  let rest: readonly [number, number] = [0, 0];
  let legs: Leg[] = [];
  let base = { x: 0, y: 0 };
  let hoverIn = 0;
  let hoverOut = 0;
  let ink: { el: Element; at: number; dur: number }[] = [];

  return {
    name: 'close',
    prepare() {
      // each character in its own span, so the words type; the text still reads whole
      const text = word.firstChild;
      if (text && text.nodeType === 3) {
        chars = [...(text.textContent ?? '')].map((ch) => {
          const span = doc.createElement('span');
          span.setAttribute('data-close-char', '');
          span.textContent = ch;
          return span;
        });
        text.replaceWith(...chars);
      }
    },
    measure() {
      const desktop = win.matchMedia(DESKTOP).matches;
      ends = chars.map((c) => c.offsetLeft + c.offsetWidth);
      startX = (chars[0]?.offsetLeft ?? 0) - (desktop ? 14 : 5);
      gap = desktop ? 8 : 3;
      if (pointer && book && actions) {
        base = { x: pointer.offsetLeft, y: pointer.offsetTop };
        const b = boxIn(book, actions);
        // desktop: at rest 236 px left of "Book a call", pressing under its label; the phone presses where its
        // drawing puts the pointer and rests left of the icon strip
        let aim: [number, number];
        if (desktop) {
          rest = [b.x - 236, b.y + b.h * 0.4];
          aim = [b.x + b.w * 0.52, b.y + b.h * 0.72];
        } else {
          const s = boxIn(strip, content);
          const a = boxIn(actions, content);
          rest = [12 - a.x - content.offsetLeft, s.y - a.y - 1];
          aim = [base.x, base.y];
        }
        legs = [[...S.G1, ...aim], [...S.G2, ...rest]];
        // the hover starts as the tip enters the button and ends as it leaves: found by walking the path
        hoverIn = S.G1[1];
        hoverOut = S.G2[0];
        let entered = false;
        for (let t = S.G1[0]; t <= S.G2[1]; t += 0.002) {
          const p = glide(rest, legs, t, EASE_TRAVEL_SOFT, 36);
          const inside = p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;
          if (inside && !entered) {
            entered = true;
            hoverIn = t;
          }
          if (!inside && entered && t > S.G2[0]) {
            hoverOut = t;
            break;
          }
        }
      }
      const field = q(desktop ? '.close__field--desktop' : '.close__field--phone');
      const cells = field ? [...field.querySelectorAll('[data-close-ink] rect')] : [];
      ink = cells.map((el, i) =>
        i < INK_STARTS.length ? { el, at: INK_STARTS[i], dur: 0.22 } : { el, at: EMERALD_AT, dur: 0.28 },
      );
      // the wave leaves the pressed button; on Contact, the middle of the words
      const from = boxIn(book ?? word, band);
      lights.measure(desktop, { x: from.x + from.w / 2, y: from.y + from.h / 2 });
    },
    start() {
      const box = band.getBoundingClientRect();
      const shown = Math.min(box.bottom, win.innerHeight) - Math.max(box.top, 0);
      if (box.height > 0 && shown >= box.height * 0.15) return S.TYPE[1];
      opensAt = INK_IN + CLIMB - FIRST_CLIMB - FIRST_HOLD;
      return opensAt;
    },
    frame(t) {
      // the opening begins earlier than the loop's empty line; until that line, the words and pointer hold its start
      const opening = opensAt !== null && t < S.LOOP + S.TYPE[0] ? t - opensAt : null;
      const L = opening !== null && t < S.CARET_BACK ? S.CARET_BACK : ((t % S.LOOP) + S.LOOP) % S.LOOP;

      // the words type, then clear with a 400 ms fade
      const n = countUpTo(typeTimes, L);
      const cleared = L >= S.CLEAR + CLEAR_DUR;
      const shown = cleared ? 0 : 1 - EASE_UI(prog(L, S.CLEAR, CLEAR_DUR));
      chars.forEach((c, i) => w.css(c, 'opacity', i < n && !cleared ? fixed(shown) : '0'));
      // the caret: blinking at the line's start, solid while typing, blinking after the words, back once they clear
      const on = (since: number) => Math.floor(Math.max(0, since) / BLINK) % 2 === 0;
      let x = startX;
      let opacity = 0;
      if (L >= S.CARET_BACK || L < S.TYPE[0]) {
        const since = opening ?? (L >= S.CARET_BACK ? L - S.CARET_BACK : L + S.LOOP - S.CARET_BACK);
        opacity = (on(since) ? 1 : 0) * EASE_HOUSE(clamp01(since / 0.16));
      } else if (!cleared) {
        x = n ? ends[n - 1] + gap : startX;
        const typed = typeTimes[typeTimes.length - 1];
        opacity = (L < typed + 0.05 || on(L - typed) ? 1 : 0) * shown;
      }
      w.css(caret, 'transform', `translate3d(${x.toFixed(2)}px, 0, 0)`);
      w.css(caret, 'opacity', fixed(opacity));

      // the pointer, its press, and the button's hover and press
      if (pointer && arrow && book) {
        const p = glide(rest, legs, L, EASE_TRAVEL_SOFT, 36);
        w.css(pointer, 'transform', `translate3d(${(p.x - base.x).toFixed(2)}px, ${(p.y - base.y).toFixed(2)}px, 0)`);
        const c = S.CLICK;
        const press = L >= c - 0.04 && L < c + PRESS + 0.06 ? Math.min(clamp01((L - c + 0.04) / 0.04), clamp01((c + PRESS + 0.06 - L) / 0.06)) : 0;
        w.css(arrow, 'transform', press ? `scale(${(1 - 0.111 * press).toFixed(3)})` : '');
        const hover = EASE_UI(prog(L, hoverIn, 0.075)) * (1 - EASE_UI(prog(L, hoverOut, 0.075)));
        const scale = 1 - 0.04 * EASE_UI(prog(L, c, DOWN)) * (1 - EASE_UI(prog(L, c + DOWN + HOLD, DOWN)));
        // while the scene drives the button its own transition stays out of the way; at rest it is the visitor's
        w.css(book, 'transition', hover > 0 ? 'none' : '');
        w.css(book, 'background-color', hover > 0 ? mix(INK, HOVER, hover) : '');
        w.css(book, 'transform', scale < 0.9999 ? `scale(${scale.toFixed(4)})` : '');
      }

      // the field's ink: in place, fading with the clear, climbing again in the empty line
      let u = L + S.LOOP - INK_IN;
      let k = 1;
      if (opening !== null) u = (Math.max(0, opening - FIRST_HOLD) * CLIMB) / FIRST_CLIMB;
      else if (L >= INK_IN) u = L - INK_IN;
      else if (L >= INK_OUT) {
        u = Infinity;
        k = 1 - EASE_UI(prog(L, INK_OUT, CLEAR_DUR));
      }
      for (const cell of ink) {
        const p = EASE_HOUSE(prog(u, cell.at, cell.dur));
        const s = INK_FROM + (1 - INK_FROM) * p;
        w.css(cell.el, 'opacity', fixed(p * k));
        w.css(cell.el, 'transform', s > 0.9995 ? '' : `scale(${s.toFixed(4)})`);
      }
      lights.wave(L - WAVE_AT);
    },
    still() {
      w.restore();
      lights.still();
    },
  };
}

/** Plays the close while its band is on screen, from when half of it has been or the visitor has stopped there. */
export function mountClose(section: HTMLElement, options: MountOptions = {}): SceneHandle {
  return mountScene(section, closeScene(section, options), {
    ...options,
    observe: section.querySelector('.close__band') ?? section,
    armAt: START_AT,
    armAfter: START_AFTER,
  });
}
