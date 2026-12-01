/**
 * The Experience hero, "folders by company" with Ask (A2 v3), ported from the design workspace's film
 * (round2/redo/A/src/experience-a.src.html, ?v=3; its notes give the beats). It plays once, when the hero first comes
 * into view, and rests on its payoff, the page's still: the Agent double-presses Google, Files lists the four Google
 * roles and the pointer walks them (each row takes the hover band after 240 ms of intent), Files closes, the Agent
 * double-presses Ask, `dbenger career --since 2014` types itself, the eight lines print oldest first and a new prompt
 * waits with its caret. Desktop payoff at 14.4 s, phone at 13.45 s. On the phone a window closes by its minimise
 * control, whose press keeps the Agent's tag inside the screen.
 */
import { SCENE } from '../../components/experience/hero-scene';
import {
  boxIn,
  clamp01,
  countUpTo,
  createWriter,
  drawnForDesktop,
  EASE_ENTER,
  EASE_TRAVEL_SOFT,
  EASE_UI,
  EASE_WINDOW,
  fixed,
  glide,
  mountScene,
  prog,
  seeded,
  typingTimes,
  type Leg,
  type MountOptions,
  type Scene,
  type SceneHandle,
} from '../scene';

const OPEN_DUR = 0.15;
const CLOSE_DUR = 0.12;
const SEL_DUR = 0.075;
/** A single press, and each press of a double press. */
const PRESS = 0.16;
const DBL = 0.11;
/** A row takes the band once the pointer has stayed this long. */
const HOVER_INTENT = 0.24;


/** The pointer's travel values on each screen: where it walks the rows, and where it aims on Google and on Ask. */
const LAY = {
  desk: { rowX: 401, aimX: 0.6, askAimX: 0.4 },
  phone: { rowX: 240, aimX: 0.15, askAimX: 0.5 },
} as const;

type Span = readonly [number, number];
interface Beats {
  G1: Span;
  CLICK: Span;
  OPEN: number;
  ROWS: readonly Span[];
  G6: Span;
  CLICKX: number;
  CLOSE: number;
  G8: Span;
  CLICK2: Span;
  OPEN2: number;
  G9: Span;
  TYPE: Span;
  ENTER: number;
  LINE_AT: number[];
  PROMPT2: number;
  G10: Span;
  CLICKX2: number;
  CLOSE2: number;
  G11: Span;
  /** The payoff, where the scene rests. */
  END: number;
}

/** The film's script, in seconds. */
function beats(phone: boolean, lines: number): Beats {
  const first = phone
    ? { G1: [0.6, 1.3], CLICK: [1.42, 1.62], OPEN: 1.74, ROWS: [[2.05, 2.6], [3.15, 3.45], [3.95, 4.25], [4.75, 5.05]], HOLD: 1.2 }
    : { G1: [0.7, 1.55], CLICK: [1.66, 1.86], OPEN: 1.98, ROWS: [[2.3, 2.95], [3.5, 3.8], [4.35, 4.65], [5.2, 5.5]], HOLD: 1.6 };
  const lastRow = first.ROWS[3][1];
  const G6: Span = [lastRow + first.HOLD, lastRow + first.HOLD + 0.75];
  const CLICKX = G6[1] + 0.12;
  const CLOSE = CLICKX + 0.06;
  const G8: Span = [CLOSE + 0.22, CLOSE + (phone ? 0.92 : 1.02)];
  const CLICK2: Span = [G8[1] + 0.11, G8[1] + 0.31];
  const OPEN2 = CLICK2[1] + 0.12;
  const TYPE: Span = [OPEN2 + 0.5, OPEN2 + 1.8];
  const ENTER = TYPE[1] + 0.22;
  const rnd = seeded(11);
  const LINE_AT: number[] = [];
  let at = ENTER + 0.28;
  for (let i = 0; i < lines; i++) {
    LINE_AT.push(at);
    at += 0.12 + 0.06 * rnd();
  }
  const lastDone = LINE_AT[lines - 1] + 0.22;
  const G10: Span = [lastDone + 2.5, lastDone + 3.12];
  const CLICKX2 = G10[1] + 0.12;
  const CLOSE2 = CLICKX2 + 0.06;
  return {
    G1: first.G1 as unknown as Span,
    CLICK: first.CLICK as unknown as Span,
    OPEN: first.OPEN,
    ROWS: first.ROWS as unknown as Span[],
    G6,
    CLICKX,
    CLOSE,
    G8,
    CLICK2,
    OPEN2,
    G9: [OPEN2 + 0.28, OPEN2 + 0.92],
    TYPE,
    ENTER,
    LINE_AT,
    PROMPT2: lastDone + 0.1,
    G10,
    CLICKX2,
    CLOSE2,
    G11: [CLOSE2 + 0.22, CLOSE2 + 1.02],
    END: lastDone + 1.4,
  };
}

/** orgo's caret blink, 1.06 s, each edge a short fade rather than a cut. */
const blink = (L: number, since: number) => {
  const p = Math.max(0, L - since) % 1.06;
  if (p < 0.47) return 1;
  if (p < 0.56) return 1 - (p - 0.47) / 0.09;
  if (p < 1.0) return 0;
  return (p - 1.0) / 0.06;
};

export function experienceHero(root: HTMLElement): Scene {
  const win = root.ownerDocument.defaultView as Window;
  const q = <T extends Element = HTMLElement>(selector: string, from: ParentNode = root) => from.querySelector<T>(selector)!;
  const desk = q('.xh__desk');
  const agent = q('[data-scene-agent]');
  const arrow = q<SVGElement>('svg', agent);
  const files = q('[data-scene-window="files"]');
  const ask = q('[data-scene-window="ask"]');
  const rows = [...root.querySelectorAll<HTMLElement>('[data-scene-file]')];
  const bands = rows.map((row) => q('[data-scene-band]', row));
  const typed = q('[data-scene-typed]');
  const typingCaret = q('[data-scene-typing]');
  const lines = [...root.querySelectorAll<HTMLElement>('[data-scene-line]')];
  const prompt = q('[data-scene-prompt]');
  const promptCaret = q('[data-scene-caret]', prompt);
  const google = q('[data-scene-icon="google"]');
  const askIcon = q('[data-scene-icon="ask"]');
  const w = createWriter();

  const command = typed.textContent ?? '';
  let phone = false;
  let S = beats(false, lines.length);
  let rest: readonly [number, number] = SCENE.rest.desk;
  let legs: Leg[] = [];
  let clicks: [number, number][] = [];
  let typeTimes: number[] = [];
  let hover: [number, number][][] = [];

  const pressAt = (L: number) => {
    let p = 0;
    for (const [c, len] of clicks)
      if (L >= c - 0.04 && L < c + len + 0.06) p = Math.max(p, Math.min(clamp01((L - c + 0.04) / 0.04), clamp01((c + len + 0.06 - L) / 0.06)));
    return p;
  };
  /** A window's open (150 ms from 0.98) and close (120 ms; on the phone it drops 16 px toward the dock). */
  const windowAt = (el: HTMLElement, L: number, open: number, close: number) => {
    let visible = true;
    let scale = 1;
    let opacity = 1;
    let dy = 0;
    if (L < open || L >= close + CLOSE_DUR) visible = false;
    else if (L < close) {
      const e = EASE_WINDOW(prog(L, open, OPEN_DUR));
      scale = 0.98 + 0.02 * e;
      opacity = e;
    } else {
      const p = prog(L, close, CLOSE_DUR);
      const e = EASE_WINDOW(p);
      scale = 1 - (phone ? 0.04 : 0.02) * e;
      opacity = 1 - p;
      dy = phone ? 16 * e : 0;
    }
    w.css(el, 'visibility', visible ? 'visible' : 'hidden');
    w.css(el, 'opacity', visible ? fixed(opacity) : '0');
    w.css(el, 'transform', visible && (scale < 1 || dy) ? `translate3d(0, ${dy.toFixed(2)}px, 0) scale(${scale.toFixed(4)})` : 'none');
  };
  const hoverLevel = (list: [number, number][], L: number, fade: number) => {
    let v = 0;
    for (const [on, off] of list) {
      if (L >= on && L < off) v = Math.max(v, EASE_UI(prog(L, on, fade)));
      else if (L >= off && L < off + fade) v = Math.max(v, EASE_UI(prog(off, on, fade)) * (1 - prog(L, off, fade)));
    }
    return v;
  };

  return {
    name: 'experience',
    get end() {
      return S.END;
    },
    measure() {
      phone = !drawnForDesktop(win, desk);
      S = beats(phone, lines.length);
      const lay = phone ? LAY.phone : LAY.desk;
      rest = phone ? SCENE.rest.phone : SCENE.rest.desk;
      const park = phone ? SCENE.agent.phone : SCENE.agent.desk;
      typeTimes = typingTimes(command, S.TYPE[0], S.TYPE[1]);
      const aim = (el: Element, fx: number, fy: number): [number, number] => {
        const b = boxIn(el, desk);
        return [b.x + b.w * fx, b.y + b.h * fy];
      };
      /** The control the pointer presses: the close glyph, or on the phone the minimise glyph. */
      const control = (el: HTMLElement): [number, number] => {
        const bar = el.firstElementChild as HTMLElement;
        const b = boxIn(bar, desk);
        const pad = parseFloat(win.getComputedStyle(bar).paddingRight) || (phone ? 12 : 16);
        const x = b.x + b.w - pad - 76;
        const y = b.y + (bar.clientHeight - 12) / 2;
        return [x + (phone ? 9.5 : 72) + 1, y + 8 + 2];
      };
      const frame = (icon: Element) => q('.xh-icon__frame', icon);
      const A = aim(frame(google), lay.aimX, 0.64);
      const B = aim(frame(askIcon), lay.askAimX, 0.64);
      const rowY = rows.map((row) => aim(row, 0, 0.5)[1]);
      const X = control(files);
      const right = boxIn(files, desk).x + files.offsetWidth;
      // on the desktop the pointer goes round the outside of the window's right edge, so it crosses no row
      const around = phone ? [] : [right + 24, rowY[3] - 6, right + 24, X[1] + 2];
      legs = [
        [...S.G1, ...A],
        ...S.ROWS.map(([a, b], i): Leg => [a, b, lay.rowX, rowY[i]]),
        [...S.G6, X[0], X[1], ...around],
        [...S.G8, ...B],
        [...S.G9, ...park],
        [...S.G10, ...control(ask)],
        [...S.G11, ...rest],
      ];
      clicks = [[S.CLICK[0], DBL], [S.CLICK[1], DBL], [S.CLICKX, PRESS], [S.CLICK2[0], DBL], [S.CLICK2[1], DBL], [S.CLICKX2, PRESS]];
      // windows grow out of the icon that opened them
      for (const [el, icon] of [[files, google], [ask, askIcon]] as const) {
        const f = boxIn(frame(icon), desk);
        const r = boxIn(el, desk);
        w.css(el, 'transform-origin', `${(f.x + f.w / 2 - r.x).toFixed(1)}px ${(f.y + f.h / 2 - r.y).toFixed(1)}px`);
      }
      // a row's band: found by walking the pointer's path against the row while Files is open
      hover = rows.map((row) => {
        const b = boxIn(row, desk);
        const list: [number, number][] = [];
        let since = -1;
        const from = S.OPEN + OPEN_DUR;
        for (let t = from; t <= S.CLOSE; t += 1 / 600) {
          const p = glide(rest, legs, t, EASE_TRAVEL_SOFT, 28);
          const inside = p.x >= b.x && p.x < b.x + b.w && p.y >= b.y && p.y < b.y + b.h;
          if (inside && since < 0) since = t;
          if ((!inside || t + 1 / 600 > S.CLOSE) && since >= 0) {
            if (t - since > HOVER_INTENT) list.push([since + HOVER_INTENT, t]);
            since = -1;
          }
        }
        return list;
      });
    },
    frame(t) {
      const L = Math.min(t, S.END);
      const at = glide(rest, legs, L, EASE_TRAVEL_SOFT, 28);
      w.css(agent, 'transform', `translate3d(${(at.x - 1.5).toFixed(2)}px, ${(at.y - 1.5).toFixed(2)}px, 0)`);
      w.css(arrow, 'transform', `scale(${(1.08 - 0.12 * pressAt(L)).toFixed(3)})`);

      // each label takes the emerald fill on the (first) press and clears when its window closes
      const googleSelected = prog(L, S.CLICK[0], SEL_DUR) * (1 - prog(L, S.CLOSE, SEL_DUR));
      const askSelected = prog(L, S.CLICK2[0], SEL_DUR) * (1 - prog(L, S.CLOSE2, SEL_DUR));
      w.css(q('[data-scene-selected]', google), 'opacity', fixed(EASE_UI(googleSelected)));
      w.css(q('[data-scene-selected]', askIcon), 'opacity', fixed(EASE_UI(askSelected)));
      windowAt(files, L, S.OPEN, S.CLOSE);
      windowAt(ask, L, S.OPEN2, S.CLOSE2);
      bands.forEach((band, i) => w.css(band, 'opacity', fixed(hoverLevel(hover[i] ?? [], L, 0.1))));

      // Ask: the command types itself, Enter, the lines print one by one, a new prompt waits. The command stays laid
      // out whole and a clip uncovers it, the caret following by transform (the terminal's font is monospaced, one
      // character to a ch), so typing moves nothing in the layout, as on Home (no layout shift)
      const hide = command.length - countUpTo(typeTimes, L);
      w.css(typed, 'clip-path', hide > 0 ? `inset(0 ${hide}ch 0 0)` : 'none');
      w.css(typingCaret, 'transform', hide > 0 ? `translate3d(-${hide}ch, 0, 0)` : 'none');
      const typing = L >= S.TYPE[0] && L < S.ENTER;
      const caret =
        L < S.OPEN2 ? 0 : L < S.TYPE[0] ? blink(L, S.OPEN2) : typing ? 1 : 1 - prog(L, S.ENTER, 0.09);
      w.css(typingCaret, 'opacity', fixed(caret));
      lines.forEach((line, i) => {
        const p = EASE_ENTER(prog(L, S.LINE_AT[i], 0.22));
        w.css(line, 'opacity', fixed(p));
        w.css(line, 'transform', p >= 1 ? 'none' : `translate3d(0, ${((1 - p) * 4).toFixed(2)}px, 0)`);
      });
      w.css(prompt, 'opacity', fixed(EASE_ENTER(prog(L, S.PROMPT2, 0.16))));
      w.css(promptCaret, 'opacity', fixed(L >= S.PROMPT2 ? blink(L, S.PROMPT2) : 0));
    },
    still() {
      w.restore();
    },
  };
}

/** Plays the hero once, when it first comes into view, and rests on its payoff. */
export function mountExperienceHero(root: HTMLElement, options: MountOptions = {}): SceneHandle {
  return mountScene(root, experienceHero(root), options);
}
