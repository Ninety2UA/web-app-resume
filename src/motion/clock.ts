/**
 * The motion clock: one requestAnimationFrame loop per page drives every scene on it. A scene adds its tick while it
 * plays and removes it when it stops (off screen, a hidden tab, reduced motion, its end), and once no tick is left the
 * clock asks for no more frames. Each tick gets the seconds since the last frame, at most 0.25 s, so a stalled tab
 * moves a scene on by a quarter second, not by the whole gap.
 *
 * Every scene script on a page shares one clock: sharedClock keeps it on the window object itself, so even two
 * bundles that each carry a copy of this module find the same loop.
 */
export const MAX_STEP = 0.25;

export type Tick = (dt: number) => void;

/** What the clock needs from the page: a window, or a stand-in for one in tests. */
export interface FrameHost {
  requestAnimationFrame(callback: (time: number) => void): unknown;
  cancelAnimationFrame(handle: never): void;
  performance: { now(): number };
}

export interface Clock {
  add(tick: Tick): void;
  remove(tick: Tick): void;
  readonly running: boolean;
}

export function createClock(host: FrameHost): Clock {
  const ticks = new Set<Tick>();
  let handle: unknown = null;
  let last = 0;
  const loop = (now: number) => {
    handle = null;
    const dt = Math.min(MAX_STEP, Math.max(0, (now - last) / 1000));
    last = now;
    for (const tick of [...ticks]) if (ticks.has(tick)) tick(dt);
    if (ticks.size > 0 && handle === null) handle = host.requestAnimationFrame(loop);
  };
  return {
    add(tick) {
      ticks.add(tick);
      if (handle === null) {
        last = host.performance.now();
        handle = host.requestAnimationFrame(loop);
      }
    },
    remove(tick) {
      ticks.delete(tick);
      if (ticks.size === 0 && handle !== null) {
        host.cancelAnimationFrame(handle as never);
        handle = null;
      }
    },
    get running() {
      return handle !== null;
    },
  };
}

const KEY = Symbol.for('dbenger.motion.clock');

/** The page's one clock. */
export function sharedClock(host: FrameHost): Clock {
  const slot = host as FrameHost & { [KEY]?: Clock };
  return (slot[KEY] ??= createClock(host));
}
