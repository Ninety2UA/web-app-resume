/**
 * The Projects hero loop (round2/og-motion/projects-hero, OG motion A): the Agent goes over Agent Blueprint (its label
 * selects), on to Agent Triforge (the selection moves), presses it, and the browser window opens out of the icon on
 * agent-triforge.dbenger.com; it goes back to the page and holds while the page is read, then minimizes the window and
 * comes back to rest. 9.6 s, looping (the design file has no notes, and the site's heroes loop, ruling 111b).
 *
 * The page's markup is the film's still (its 4.2 s: the window open, Agent Triforge selected, the Agent on the page),
 * so the loop starts there and the first frame changes nothing. The film is drawn for the desktop; the phone plays the
 * same beats on its own drawing (the 356 px desk, Agent Blueprint and Agent Triforge side by side in the top row).
 */
import {
  boxIn,
  createWriter,
  EASE_PRESS,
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

const S = {
  G1: [0.6, 1.35],
  G2: [1.95, 2.45],
  PRESS: 2.58,
  OPEN: 2.66,
  G3: [3.0, 3.65],
  G4: [6.45, 7.05],
  CLOSE_PRESS: 7.17,
  CLOSE: 7.23,
  G5: [7.45, 8.25],
} as const;
export const LOOP = 9.6;
/** The film's still: the board's frame, the reduced-motion picture and the loop's first frame on the page. */
export const STILL_L = 4.2;
const SEL_DUR = 0.14;
const OPEN_DUR = 0.15;
const CLOSE_DUR = 0.12;
/** The pointer's arc: at most 24 px, and bowed down near the screen's top so it never rides under the bar. */
const ARC = 24;
const BOW_DOWN_ABOVE = 80;

/** On from `a`, off from `b`, each over `d`. */
const span = (L: number, a: number, b: number, d: number) => EASE_PRESS(prog(L, a, d)) * (1 - EASE_PRESS(prog(L, b, d)));

export function projectsHero(root: HTMLElement): Scene {
  const desk = root.querySelector<HTMLElement>('.pjh__desk') ?? root;
  const q = (sel: string) => root.querySelector<HTMLElement>(sel)!;
  const icon = (slug: string) => q(`[data-scene-icon="${slug}"]`);
  const blueprint = icon('agent-blueprint');
  const triforge = icon('agent-triforge');
  const selected = {
    blueprint: blueprint.querySelector<HTMLElement>('[data-scene-selected]')!,
    triforge: triforge.querySelector<HTMLElement>('[data-scene-selected]')!,
  };
  const triforgeFrame = triforge.querySelector<HTMLElement>('[data-scene-frame]')!;
  const win = q('[data-scene-window="browser"]');
  const controls = q('[data-scene-controls]');
  const agent = q('[data-scene-agent]');
  const arrow = q('[data-scene-arrow]');
  const write = createWriter();

  let rest: [number, number] = [0, 0];
  let base = { x: 0, y: 0 };
  let legs: Leg[] = [];

  function windowAt(L: number) {
    let shown = true;
    let scale = 1;
    let opacity = 1;
    if (L < S.OPEN || L >= S.CLOSE + CLOSE_DUR) shown = false;
    else if (L < S.CLOSE) {
      const e = EASE_WINDOW(prog(L, S.OPEN, OPEN_DUR));
      scale = 0.98 + 0.02 * e;
      opacity = e;
    } else {
      const k = prog(L, S.CLOSE, CLOSE_DUR);
      scale = 1 - 0.02 * EASE_WINDOW(k);
      opacity = 1 - k;
    }
    write.css(win, 'visibility', shown ? 'visible' : 'hidden');
    write.css(win, 'opacity', shown ? fixed(opacity) : '0');
    write.css(win, 'transform', shown && scale < 1 ? `scale(${fixed(scale, 4)})` : 'none');
  }

  return {
    name: 'projects',
    measure() {
      const a = boxIn(agent, desk);
      base = { x: a.x, y: a.y };
      rest = [a.x + 1.5, a.y + 1.5];
      /* presses aim at a frame's upper part, so the tag never covers the label under it; the window goes on a press of
         minimize (2 to 11 of the 60-wide controls), which keeps the tag clear of the right column's labels */
      const aim = (el: Element, fx: number, fy: number): [number, number] => {
        const b = boxIn(el, desk);
        return [b.x + b.w * fx, b.y + b.h * fy];
      };
      const ctl = boxIn(controls, desk);
      const leg = ([a, b]: readonly [number, number], [x, y]: readonly [number, number]): Leg => [a, b, x, y];
      legs = [
        leg(S.G1, aim(blueprint.querySelector('[data-scene-frame]')!, 0.6, 0.15)),
        leg(S.G2, aim(triforgeFrame, 0.6, 0.15)),
        leg(S.G3, rest),
        leg(S.G4, [ctl.x + 4, ctl.y + 5]),
        leg(S.G5, rest),
      ];
      // the window opens out of Agent Triforge's frame and closes back into it
      const f = boxIn(triforgeFrame, desk);
      const w = boxIn(win, desk);
      write.css(win, 'transform-origin', `${fixed(f.x + f.w / 2 - w.x, 1)}px ${fixed(f.y + f.h / 2 - w.y, 1)}px`);
    },
    start: () => STILL_L,
    frame(t) {
      const L = t % LOOP;
      const sel = {
        blueprint: span(L, S.G1[1] - 0.02, S.G2[0] + 0.08, SEL_DUR),
        triforge: span(L, S.G2[1] - 0.02, S.CLOSE_PRESS, SEL_DUR),
      };
      write.css(selected.blueprint, 'opacity', fixed(EASE_UI(sel.blueprint)));
      write.css(selected.triforge, 'opacity', fixed(EASE_UI(sel.triforge)));
      const hit = pressAt(L, S.PRESS);
      write.css(triforgeFrame, 'transform', hit ? `scale(${fixed(1 - 0.04 * hit, 4)})` : 'none');
      windowAt(L);
      const p = glide(rest, legs, L, EASE_TRAVEL, ARC, BOW_DOWN_ABOVE);
      write.css(agent, 'transform', `translate3d(${fixed(p.x - 1.5 - base.x, 2)}px, ${fixed(p.y - 1.5 - base.y, 2)}px, 0)`);
      const press = Math.max(pressAt(L, S.PRESS), pressAt(L, S.CLOSE_PRESS));
      write.css(arrow, 'transform', press ? `scale(${fixed(1 - 0.1 * press, 4)})` : 'none');
    },
    still: () => write.restore(),
  };
}

export function mountProjectsHero(root: HTMLElement, options: MountOptions = {}): SceneHandle {
  return mountScene(root, projectsHero(root), options);
}
