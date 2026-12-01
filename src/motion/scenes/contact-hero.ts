/**
 * The Contact hero computer's loop, ported from the design workspace's film (round2/hero-motion-contact-blog,
 * src/contact.src.html with src/common.js; contact-notes.md holds the beat table). "Write to me, then book a call":
 * every frame is a function of the loop time L, 15 s. L 0 is the board's still, the page's drawing: Send a Message open
 * on the drafted Example, the Agent on Send Message. The Agent sends it (the form goes, the window's foot rises to the
 * receipt), closes the window, opens Book a call out of its icon and rests there while the steps are read, closes it,
 * opens Email again on the Example and comes back to rest on Send Message. The phone composition plays the same beats
 * on its own drawing, and leaves its windows by minimize (the close cross would push the Agent tag off the screen).
 *
 * The scene starts at L 0, so its first frame is the still. The receipt and the Book a call window are laid out
 * behind the still, hidden (ContactScreen.astro). Both compositions are in the markup; the scene drives the one the
 * page shows and leaves the other as drawn.
 */
import {
  boxIn,
  createWriter,
  drawnForDesktop,
  EASE_ENTER,
  EASE_TRAVEL,
  EASE_UI,
  EASE_WINDOW,
  fixed,
  glide,
  mountScene,
  pressAt,
  prog,
  type Leg,
  type MountOptions,
  type Scene,
  type SceneHandle,
} from '../scene';

const LOOP = 15;
const S = {
  SEND: 0.8,
  OUT: 0.88,
  FOOT: 0.92,
  IN: 1.0,
  G1: [3.1, 3.75],
  MX: 3.87,
  CLOSE_MAIL: 3.93,
  G2: [4.1, 4.85],
  BOOK: 4.97,
  OPEN_BOOK: 5.05,
  G3: [8.6, 9.35],
  BX: 9.47,
  CLOSE_BOOK: 9.53,
  G4: [9.7, 10.35],
  MAIL: 10.47,
  OPEN_MAIL: 10.55,
  G5: [10.8, 11.6],
} as const;
const OPEN_DUR = 0.15;
const CLOSE_DUR = 0.12;
const SEL_DUR = 0.075;


/** A window open from `open` to `close` in loop time (open after close means it is open through L 0): it opens in
 * 150 ms from 0.98, out of its icon, and closes in 120 ms, its fade linear. */
function windowAt(L: number, open: number, close: number) {
  const shown = open <= close ? L >= open && L < close + CLOSE_DUR : L >= open || L < close + CLOSE_DUR;
  if (!shown) return { visible: false, scale: 1, opacity: 0 };
  if (L >= close && L < close + CLOSE_DUR) {
    const q = prog(L, close, CLOSE_DUR);
    return { visible: true, scale: 1 - 0.02 * EASE_WINDOW(q), opacity: 1 - q };
  }
  const e = EASE_WINDOW(Math.min(1, ((L - open + LOOP) % LOOP) / OPEN_DUR));
  return { visible: true, scale: 0.98 + 0.02 * e, opacity: e };
}

/** An icon's selection: in for 75 ms at its press; out over its window's 120 ms linear close (may wrap L 0). */
function selectedAt(L: number, on: number, off: number) {
  if (on <= off) return EASE_UI(prog(L, on, SEL_DUR)) * (1 - prog(L, off, CLOSE_DUR));
  return L >= on ? EASE_UI(prog(L, on, SEL_DUR)) : 1 - prog(L, off, CLOSE_DUR);
}

interface Parts {
  stage: HTMLElement;
  mail: HTMLElement;
  book: HTMLElement;
  form: HTMLElement;
  sent: HTMLElement;
  send: HTMLElement;
  pointer: HTMLElement;
  arrow: SVGElement;
  icons: Record<'email' | 'call', { frame: HTMLElement; label: HTMLElement }>;
}

function partsOf(layout: Element): Parts {
  const q = <T extends Element = HTMLElement>(selector: string, from: ParentNode = layout) => from.querySelector<T>(selector)!;
  const icon = (id: string) => {
    const app = q(`[data-screen-app="${id}"]`);
    return { frame: q('.contact-screen__icon', app), label: q('.contact-screen__app-label', app) };
  };
  const pointer = q('[data-screen-pointer]');
  return {
    stage: q('[data-screen-stage]'),
    mail: q('[data-screen-window]'),
    book: q('[data-screen-book]'),
    form: q('[data-screen-form]'),
    sent: q('[data-screen-sent]'),
    send: q('[data-screen-send]'),
    pointer,
    arrow: q<SVGElement>('svg', pointer),
    icons: { email: icon('email'), call: icon('call') },
  };
}

export function contactHero(root: HTMLElement): Scene {
  const win = root.ownerDocument.defaultView as Window;
  const desk = partsOf(root.querySelector('[data-screen-layout="desk"]')!);
  const phoneParts = partsOf(root.querySelector('[data-screen-layout="phone"]')!);
  const w = createWriter();

  let P = desk;
  let phone = false;
  let rest: readonly [number, number] = [0, 0];
  let base = { x: 0, y: 0 };
  let legs: Leg[] = [];
  let clicks: number[] = [];
  /** The Send a Message window's height as drawn, and at the receipt. */
  let formHeight = 0;
  let sentHeight = 0;

  const loopAt = (L: number) => {
    // the pointer, and the press of its arrow
    const at = glide(rest, legs, L, EASE_TRAVEL, 36);
    let press = 0;
    for (const c of clicks) press = Math.max(press, pressAt(L, c));
    w.css(P.pointer, 'transform', `translate3d(${(at.x - 1.5 - base.x).toFixed(2)}px, ${(at.y - 1.5 - base.y).toFixed(2)}px, 0)`);
    w.css(P.arrow, 'transform', press ? `scale(${(1 - 0.1 * press).toFixed(4)})` : 'none');

    // a pressed icon gives to 0.96; its label takes the emerald fill for as long as its window is open
    const selected = { email: selectedAt(L, S.MAIL, S.MX), call: selectedAt(L, S.BOOK, S.BX) };
    const hit = { email: pressAt(L, S.MAIL), call: pressAt(L, S.BOOK) };
    for (const id of ['email', 'call'] as const) {
      const pct = `${fixed(selected[id] * 100, 2)}%`;
      w.css(P.icons[id].label, 'background-color', `color-mix(in srgb, var(--d1-tag) ${pct}, #ffffff)`);
      w.css(P.icons[id].label, 'color', `color-mix(in srgb, var(--d1-tag-ink) ${pct}, var(--d1-ink))`);
      w.css(P.icons[id].frame, 'transform', hit[id] ? `scale(${(1 - 0.04 * hit[id]).toFixed(4)})` : 'none');
    }

    for (const [el, open, close] of [
      [P.mail, S.OPEN_MAIL, S.CLOSE_MAIL],
      [P.book, S.OPEN_BOOK, S.CLOSE_BOOK],
    ] as const) {
      const s = windowAt(L, open, close);
      w.css(el, 'visibility', s.visible ? 'visible' : 'hidden');
      w.css(el, 'opacity', s.visible ? fixed(s.opacity) : '0');
      w.css(el, 'transform', s.visible && s.scale < 1 ? `scale(${s.scale.toFixed(4)})` : 'none');
    }

    // sent: the button gives (75 ms down, 150 back), the form goes (150 ms, linear), the foot rises to the receipt
    // (320 ms) and the receipt arrives with a 6 px rise (200 ms); Email opens again on the drafted Example
    const p = pressAt(L, S.SEND, 0.075, 0.15);
    w.css(P.send, 'transform', p ? `scale(${(1 - 0.04 * p).toFixed(4)})` : 'none');
    const sending = L >= S.SEND && L < S.OPEN_MAIL;
    const out = sending ? prog(L, S.OUT, 0.15) : 0;
    const foot = sending ? EASE_UI(prog(L, S.FOOT, 0.32)) : 0;
    const arrive = sending ? EASE_ENTER(prog(L, S.IN, 0.2)) : 0;
    w.css(P.form, 'opacity', fixed(1 - out));
    w.css(P.form, 'visibility', out >= 1 ? 'hidden' : 'visible');
    w.css(P.sent, 'visibility', arrive > 0 ? 'visible' : 'hidden');
    w.css(P.sent, 'opacity', fixed(arrive));
    w.css(P.sent, 'transform', arrive > 0 && arrive < 1 ? `translate3d(0, ${((1 - arrive) * 6).toFixed(2)}px, 0)` : 'none');
    w.css(P.mail, 'height', foot > 0 ? `${fixed(formHeight + (sentHeight - formHeight) * foot, 2)}px` : '');
  };

  return {
    name: 'contact',
    measure() {
      phone = !drawnForDesktop(win, root.querySelector('[data-screen-layout="desk"] [data-screen-stage]')!);
      P = phone ? phoneParts : desk;
      const box = (el: Element) => boxIn(el, P.stage);
      // the rest is where the still draws the Agent; its arrow's tip is 1.5 px in
      base = { x: P.pointer.offsetLeft, y: P.pointer.offsetTop };
      rest = [base.x + 1.5, base.y + 1.5];
      // presses aim at a frame's upper part, so the tag never covers the label; on the phone at its left part too,
      // so the tag stops short of the next app in the row
      const aim = (el: Element): [number, number] => {
        const b = box(el);
        return [b.x + b.w * (phone ? 0.22 : 0.6), b.y + b.h * 0.3];
      };
      // a window's control: the close cross's upper left on the desktop, the minimize line on the phone (the
      // controls are the bar's last 60 px, its padding inside)
      const control = (el: HTMLElement): [number, number] => {
        const bar = el.querySelector<HTMLElement>('.contact-screen__titlebar')!;
        const b = box(bar);
        const pad = parseFloat(win.getComputedStyle(bar).paddingRight) || (phone ? 10 : 12);
        const x = b.x + b.w - pad - 60;
        const y = b.y + (bar.clientHeight - 12) / 2;
        return phone ? [x + 5.5, y + 4.5] : [x + 52, y + 3];
      };
      legs = [
        [...S.G1, ...control(P.mail)],
        [...S.G2, ...aim(P.icons.call.frame)],
        [...S.G3, ...control(P.book)],
        [...S.G4, ...aim(P.icons.email.frame)],
        [...S.G5, ...rest],
      ];
      clicks = [S.SEND, S.MX, S.BOOK, S.BX, S.MAIL];
      // windows grow out of (and go back into) the icon that opens them
      for (const [el, id] of [
        [P.mail, 'email'],
        [P.book, 'call'],
      ] as const) {
        const f = box(P.icons[id].frame);
        const r = box(el);
        w.css(el, 'transform-origin', `${fixed(f.x + f.w / 2 - r.x, 1)}px ${fixed(f.y + f.h / 2 - r.y, 1)}px`);
      }
      // the window's drawn height (380 on the desktop, its foot behind the dock; its content's on the phone) and the
      // receipt's: the bar, the receipt and the window's two borders
      const held = P.mail.style.getPropertyValue('height');
      P.mail.style.removeProperty('height');
      formHeight = P.mail.offsetHeight;
      if (held) P.mail.style.setProperty('height', held);
      sentHeight = P.mail.querySelector<HTMLElement>('.contact-screen__titlebar')!.offsetHeight + P.sent.offsetHeight + 2;
    },
    start: () => 0,
    frame(t) {
      loopAt(t % LOOP);
    },
    still() {
      w.restore();
    },
  };
}

/** Plays the Contact computer's loop. */
export function mountContactHero(root: HTMLElement, options: MountOptions = {}): SceneHandle {
  return mountScene(root, contactHero(root), options);
}
