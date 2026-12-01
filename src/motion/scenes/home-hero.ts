/**
 * The Home workstation's loop, ported from the design workspace's redrawn film (round2/home-hero-motion,
 * src/home-hero.src.html; its notes hold the beat tables). Every frame is a function of the loop time L, 15 s: the
 * Agent opens Ask, the question types, Ask is pressed and the answer streams word by word, Agent Triforge opens, both
 * close and the pointer returns. The phone's story differs where its screen cannot hold the desktop's beat: the
 * question is sent with Enter, and Ask closes before Agent Triforge opens.
 *
 * It plays as the design file does: the page shows the film's first frame (L 0, "Rest, as drawn": no window open, no
 * label selected, the pointer at its rest) while the entrance plays, and the loop starts from L 0 at 1.1 s into the
 * page, so a visitor sees the Agent open Ask out of its icon at L 1.66 and the answer stream in. The page's markup
 * draws that rest frame for motion and the film's still (L 7.4, Ask open with its answer) for reduced motion, picked
 * in home.css, so the first drawn frame matches the markup and nothing jumps when the script arrives; with reduced
 * motion the scene never runs and the still stays. A scene that starts after 1.1 s (late fonts, or the page opened
 * scrolled away) starts at L 0 too. A click on the workstation hands control to the visitor: the loop ends where it is
 * and the Agent pointer fades out, while the link itself takes the visitor to the Ask section.
 *
 * The entrance that comes before the loop is CSS (home.css); holdEntrance (home-entrance.ts, inline on Home) pauses
 * each of its rows while the row is off screen or the tab is hidden, so it waits for the visitor as the loop does.
 */
import {
  boxIn,
  countUpTo,
  createWriter,
  DESKTOP,
  drawnForDesktop,
  EASE_HOUSE,
  EASE_TRAVEL,
  EASE_UI,
  EASE_WINDOW,
  fixed,
  glide,
  mountScene,
  pressAt,
  prog,
  typingTimes,
  type Leg,
  type MountOptions,
  type Scene,
  type SceneHandle,
} from '../scene';

const LOOP = 15;
/** The film's page time where the loop begins, after the entrance. */
const LOOP_START = 1.1;
const OPEN_DUR = 0.15;
const CLOSE_DUR = 0.12;
const SEL_DUR = 0.075;
/** Each streamed word's fade. */
const WORD_FADE = 0.18;

type Span = readonly [number, number];
interface Beats {
  G1: Span;
  CLICK_ASK: number;
  OPEN_ASK: number;
  G2: Span;
  TYPE: Span;
  SEND: number;
  META: number;
  STREAM: Span;
  SOURCE: number;
  CLICK_TRI: number;
  OPEN_TRI: number;
  CLICK_TC: number;
  CLOSE_TRI: number;
  CLICK_AC: number;
  CLOSE_ASK: number;
}
const DESK = {
  G1: [0.7, 1.45], CLICK_ASK: 1.58, OPEN_ASK: 1.66,
  G2: [1.95, 2.8], TYPE: [2.3, 3.4], SEND: 3.62, META: 3.7, STREAM: [4.2, 6.1], SOURCE: 6.25,
  G3: [8.3, 9.15], CLICK_TRI: 9.3, OPEN_TRI: 9.38,
  G5: [12.1, 12.65], CLICK_TC: 12.78, CLOSE_TRI: 12.84,
  G6: [12.95, 13.45], CLICK_AC: 13.55, CLOSE_ASK: 13.61,
  G7: [13.75, 14.6],
} as const satisfies Beats & Record<string, unknown>;
const PHONE = {
  G1: [0.7, 1.4], CLICK_ASK: 1.58, OPEN_ASK: 1.66,
  G2: [1.95, 2.55], TYPE: [2.3, 3.4], SEND: 3.62, META: 3.7, STREAM: [4.2, 6.1], SOURCE: 6.25,
  G3: [8.3, 8.85], CLICK_AC: 8.98, CLOSE_ASK: 9.04,
  G4: [9.2, 9.8], CLICK_TRI: 9.94, OPEN_TRI: 10.02,
  G5: [12.4, 12.85], CLICK_TC: 12.98, CLOSE_TRI: 13.04,
  G6: [13.2, 14.05],
} as const satisfies Beats & Record<string, unknown>;

/** The pointer's rest as drawn (the arrow's tip, 1.5 px inside its box). */
const REST = { desk: [431.5, 177.5], phone: [271.5, 299.5] } as const;
/** The close cross inside each window's controls. */
const CROSS = { desk: [65, 74], phone: [49, 58] } as const;

/** Wraps each word of the answer in its own span (a link and the stop after it make one word), keeping its text. */
function splitWords(answer: Element): HTMLElement[] {
  const doc = answer.ownerDocument;
  const words: HTMLElement[] = [];
  const out: Node[] = [];
  let word: HTMLElement | null = null;
  const current = () => {
    if (!word) {
      word = doc.createElement('span');
      word.setAttribute('data-station-word', '');
      words.push(word);
      out.push(word);
    }
    return word;
  };
  for (const node of [...answer.childNodes]) {
    if (node.nodeType === 3) {
      for (const part of (node.textContent ?? '').split(/(\s+)/)) {
        if (!part) continue;
        if (/^\s+$/.test(part)) {
          word = null;
          out.push(doc.createTextNode(part));
        } else current().append(part);
      }
    } else if (node.nodeName === 'BR') {
      word = null;
      out.push(node);
    } else current().append(node);
  }
  answer.replaceChildren(...out);
  return words;
}

export function homeHero(root: HTMLElement): Scene {
  const win = root.ownerDocument.defaultView as Window;
  const q = <T extends Element = HTMLElement>(selector: string, from: ParentNode = root) => from.querySelector<T>(selector)!;
  const desk = q('[data-station-desk]');
  const pointer = q('[data-station-pointer]');
  const arrow = q<SVGElement>('[data-station-arrow]');
  const ask = q('[data-station-window="ask"]');
  const tri = q('[data-station-window="triforge"]');
  const typed = q('[data-station-typed]');
  const caret = q('[data-station-caret]');
  const go = q('[data-station-go]');
  const meta = q('[data-station-meta]');
  const answer = q('[data-station-answer]');
  const source = q('[data-station-source]');
  const icon = (id: string) => q(`[data-app="${id}"]`);
  const w = createWriter();

  let question = '';
  let words: HTMLElement[] = [];
  let phone = false;
  let S: Beats = DESK;
  let legs: Leg[] = [];
  let rest: readonly [number, number] = REST.desk;
  let clicks: number[] = [];
  let typeTimes: number[] = [];
  /** Where the question's characters end, in its own layout pixels: typedAt[i] is the width of its first i. */
  let typedAt: number[] = [0];
  let base = { x: 0, y: 0 };

  /** A window opens in 150 ms from scale 0.98 and closes in 120 ms, its fade linear. */
  /** The question's character ends from a range over its text, in layout pixels (the stage may be scaled, and a window
   * mid-open is); evenly spread where ranges have no boxes. */
  const measureTyped = (): number[] => {
    const chars = [...question];
    const node = typed.firstChild;
    const full = typed.offsetWidth;
    const box = typed.getBoundingClientRect();
    const k = box.width ? full / box.width : 1;
    const range = root.ownerDocument.createRange();
    const ranged = node?.nodeType === 3 && typeof range.getBoundingClientRect === 'function';
    let offset = 0;
    return [0, ...chars.map((ch, i) => {
      offset += ch.length;
      if (i === chars.length - 1) return full;
      if (!ranged) return (full * (i + 1)) / chars.length;
      range.setStart(node, 0);
      range.setEnd(node, offset);
      return Math.min(full, Math.max(0, (range.getBoundingClientRect().right - box.left) * k));
    })];
  };

  const windowAt = (el: HTMLElement, L: number, open: number, close: number) => {
    let visible = true;
    let scale = 1;
    let opacity = 1;
    if (L < open || L >= close + CLOSE_DUR) visible = false;
    else if (L < close) {
      const e = EASE_WINDOW(prog(L, open, OPEN_DUR));
      scale = 0.98 + 0.02 * e;
      opacity = e;
    } else {
      const p = prog(L, close, CLOSE_DUR);
      scale = 1 - 0.02 * EASE_WINDOW(p);
      opacity = 1 - p;
    }
    w.css(el, 'visibility', visible ? 'visible' : 'hidden');
    w.css(el, 'opacity', visible ? fixed(opacity) : '0');
    w.css(el, 'transform', visible && scale < 1 ? `scale(${scale.toFixed(4)})` : 'none');
  };

  const loopAt = (L: number) => {
    // the pointer, and the press of its arrow
    const at = glide(rest, legs, L, EASE_TRAVEL, 36);
    let press = 0;
    for (const c of clicks) press = Math.max(press, pressAt(L, c));
    w.css(pointer, 'transform', `translate3d(${(at.x - 1.5 - base.x).toFixed(2)}px, ${(at.y - 1.5 - base.y).toFixed(2)}px, 0)`);
    w.css(arrow, 'transform', press ? `scale(${(1 - 0.1 * press).toFixed(4)})` : 'none');

    // a pressed icon gives to 0.96, and its label takes the emerald fill for as long as its window leads
    const endAsk = Math.min(S.CLICK_TRI, S.CLICK_AC);
    const selected = {
      ask: prog(L, S.CLICK_ASK, SEL_DUR) * (1 - prog(L, endAsk, SEL_DUR)),
      triforge: prog(L, S.CLICK_TRI, SEL_DUR) * (1 - prog(L, S.CLICK_TC, SEL_DUR)),
    };
    const hit = { ask: pressAt(L, S.CLICK_ASK), triforge: pressAt(L, S.CLICK_TRI) };
    for (const id of ['ask', 'triforge'] as const) {
      w.css(q('[data-station-selected]', icon(id)), 'opacity', fixed(EASE_UI(selected[id])));
      w.css(q('[data-station-frame]', icon(id)), 'transform', hit[id] ? `scale(${(1 - 0.04 * hit[id]).toFixed(4)})` : 'none');
    }

    windowAt(ask, L, S.OPEN_ASK, S.CLOSE_ASK);
    windowAt(tri, L, S.OPEN_TRI, S.CLOSE_TRI);
    if (!phone) {
      const g = pressAt(L, S.SEND);
      w.css(go, 'transform', g ? `scale(${(1 - 0.03 * g).toFixed(4)})` : 'none');
    }

    // Ask: the question types (the caret solid while it types, blinking at rest), it is sent, the example tag and the
    // question arrive, the answer streams word by word, then its source. The question stays laid out whole and is
    // uncovered by a clip, the caret following by transform, so typing moves nothing in the layout (no layout shift).
    const hide = typedAt[typedAt.length - 1] - typedAt[countUpTo(typeTimes, L)];
    w.css(typed, 'clip-path', hide > 0.01 ? `inset(0 ${hide.toFixed(2)}px 0 0)` : 'none');
    w.css(caret, 'transform', hide > 0.01 ? `translate3d(${(-hide).toFixed(2)}px, 0, 0)` : 'none');
    const blink = (since: number) => Math.floor(Math.max(0, L - since) / 0.53) % 2 === 0;
    const typing = L >= S.TYPE[0] && L < S.SEND;
    w.css(caret, 'opacity', L >= S.OPEN_ASK && (typing || blink(L < S.TYPE[0] ? S.OPEN_ASK : S.SEND)) ? '1' : '0');
    const m = EASE_HOUSE(prog(L, S.META, 0.16));
    w.css(meta, 'opacity', fixed(m));
    w.css(meta, 'transform', m > 0 && m < 1 ? `translate3d(0, ${((1 - m) * 4).toFixed(2)}px, 0)` : 'none');
    const step = (S.STREAM[1] - S.STREAM[0]) / words.length;
    words.forEach((word, i) => w.css(word, 'opacity', fixed(prog(L, S.STREAM[0] + i * step, WORD_FADE))));
    w.css(source, 'opacity', fixed(EASE_HOUSE(prog(L, S.SOURCE, 0.16))));
  };

  return {
    name: 'home',
    prepare() {
      question = typed.textContent ?? '';
      words = splitWords(answer);
    },
    measure() {
      // a tablet plays the desktop's beats where it has room for the Ask button, else the phone's
      phone = !drawnForDesktop(win, desk);
      S = phone ? PHONE : DESK;
      typeTimes = typingTimes(question, S.TYPE[0], S.TYPE[1]);
      typedAt = measureTyped();
      base = { x: pointer.offsetLeft, y: pointer.offsetTop };
      // a tablet's desk is as wide as its window, so its rest is where the styles put the pointer (its tip is 1.5 px in)
      const tablet = !win.matchMedia(DESKTOP).matches && win.getComputedStyle(desk).getPropertyValue('--tablet').trim() === '1';
      rest = tablet ? [base.x + 1.5, base.y + 1.5] : phone ? REST.phone : REST.desk;
      const aim = (el: Element, fx: number, fy: number): [number, number] => {
        const b = boxIn(el, desk);
        return [b.x + b.w * fx, b.y + b.h * fy];
      };
      const frame = (id: string) => q('[data-station-frame]', icon(id));
      /** The upper left of a window's close cross, so the Agent tag clears what is under it. */
      const cross = (el: HTMLElement): [number, number] => {
        const bar = el.firstElementChild as HTMLElement;
        const b = boxIn(bar, desk);
        const width = phone ? 60 : 76;
        const pad = parseFloat(win.getComputedStyle(bar).paddingRight) || (phone ? 12 : 16);
        const x = b.x + b.w - pad - width;
        const y = b.y + (bar.clientHeight - 12) / 2;
        return [x + (phone ? CROSS.phone : CROSS.desk)[0] + (phone ? 2 : 3), y + 3];
      };
      // presses aim at a frame's upper part, so the tag never covers the label under it
      const askIcon = aim(frame('ask'), 0.6, 0.3);
      const triIcon = aim(frame('triforge'), 0.6, 0.3);
      if (phone) {
        const s = PHONE;
        legs = [[...s.G1, ...askIcon], [...s.G2, ...rest], [...s.G3, ...cross(ask)], [...s.G4, ...triIcon], [...s.G5, ...cross(tri)], [...s.G6, ...rest]];
        clicks = [s.CLICK_ASK, s.CLICK_AC, s.CLICK_TRI, s.CLICK_TC];
      } else {
        const s = DESK;
        legs = [[...s.G1, ...askIcon], [...s.G2, ...aim(go, 0.8, 0.45)], [...s.G3, ...triIcon], [...s.G5, ...cross(tri)], [...s.G6, ...cross(ask)], [...s.G7, ...rest]];
        clicks = [s.CLICK_ASK, s.SEND, s.CLICK_TRI, s.CLICK_TC, s.CLICK_AC];
      }
      // windows grow out of the icon that opened them
      for (const [el, id] of [[ask, 'ask'], [tri, 'triforge']] as const) {
        const f = boxIn(frame(id), desk);
        const r = boxIn(el, desk);
        w.css(el, 'transform-origin', `${(f.x + f.w / 2 - r.x).toFixed(1)}px ${(f.y + f.h / 2 - r.y).toFixed(1)}px`);
      }
    },
    // until the loop starts the scene draws its first frame, the rest the markup already shows
    start: () => Math.min(0, win.performance.now() / 1000 - LOOP_START),
    frame(t) {
      loopAt(t < 0 ? 0 : t % LOOP);
    },
    still() {
      w.restore();
    },
  };
}

/** Plays the workstation (the [data-station] root); a click on its link hands control to the visitor. */
export function mountHomeHero(root: HTMLElement, options: MountOptions = {}): SceneHandle {
  const handle = mountScene(root, homeHero(root), options);
  root.querySelector('a[data-station-link]')?.addEventListener('click', () => {
    if (!handle.live) return;
    handle.stop();
    root.setAttribute('data-station-handed', '');
  });
  return handle;
}

