// The shared motion clock: one requestAnimationFrame loop drives every scene on a page, it asks for no frame while
// nothing plays, and a long gap (a stalled tab, a debugger) moves a scene by a quarter second at most.
import { describe, expect, it, vi } from 'vitest';
import { createClock, sharedClock } from '../../src/motion/clock';

/** A frame host whose frames the test hands out by hand, at the timestamps it chooses. */
function host() {
  let now = 1000;
  let next = 0;
  const queue = new Map<number, (time: number) => void>();
  return {
    performance: { now: () => now },
    requestAnimationFrame: vi.fn((cb: (time: number) => void) => {
      queue.set(++next, cb);
      return next;
    }),
    cancelAnimationFrame: vi.fn((id: number) => {
      queue.delete(id);
    }),
    /** Moves time on by `ms` and runs the frame callbacks that were waiting. */
    step(ms: number) {
      now += ms;
      const due = [...queue.values()];
      queue.clear();
      for (const cb of due) cb(now);
    },
    get pending() {
      return queue.size;
    },
  };
}

describe('the shared clock', () => {
  it('drives two scenes from one frame loop', () => {
    const h = host();
    const clock = createClock(h);
    const a: number[] = [];
    const b: number[] = [];
    clock.add((dt) => a.push(dt));
    clock.add((dt) => b.push(dt));
    expect(h.requestAnimationFrame).toHaveBeenCalledTimes(1);
    h.step(16);
    h.step(16);
    expect(a).toEqual([0.016, 0.016]);
    expect(b).toEqual([0.016, 0.016]);
    // one frame request per frame, however many scenes run
    expect(h.requestAnimationFrame).toHaveBeenCalledTimes(3);
    expect(h.pending).toBe(1);
  });

  it('asks for no frame once nothing runs', () => {
    const h = host();
    const clock = createClock(h);
    const tick = vi.fn();
    clock.add(tick);
    h.step(16);
    clock.remove(tick);
    expect(h.pending).toBe(0);
    h.step(16);
    expect(tick).toHaveBeenCalledTimes(1);
    expect(clock.running).toBe(false);
  });

  it('moves a scene by 0.25 s at most across a long gap', () => {
    const h = host();
    const clock = createClock(h);
    const steps: number[] = [];
    clock.add((dt) => steps.push(dt));
    h.step(3000);
    expect(steps).toEqual([0.25]);
  });

  it('is one clock per window, however many scripts ask for it', () => {
    const h = host();
    expect(sharedClock(h)).toBe(sharedClock(h));
    expect(sharedClock(host())).not.toBe(sharedClock(h));
  });
});
