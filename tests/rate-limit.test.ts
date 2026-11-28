// @vitest-environment node
// The shared sliding-window limiter (src/lib/rate-limit.ts) on its own: the contact route (three an hour) and /api/mcp
// (sixty a minute) keep their counts in one map, so the sweep that runs past 5,000 tracked keys must judge each key by
// its own window, and a slot given back must free exactly that one stamp.
import { beforeEach, describe, expect, it } from 'vitest';
import { giveBack, resetRateLimit, takeSlot } from '../src/lib/rate-limit';

const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;
/** One past the limiter's SWEEP_AT, so the next take sweeps. */
const PAST_SWEEP = 5_001;
const T0 = Date.parse('2026-11-27T10:00:00Z');

beforeEach(() => {
  resetRateLimit();
});

describe('the sweep', () => {
  it('keeps a recent hour-window key when a minute-window caller sweeps past the key limit', () => {
    for (let i = 0; i < 3; i++) expect(takeSlot('contact:203.0.113.7', 3, HOUR_MS, T0).ok).toBe(true);
    for (let i = 0; i < PAST_SWEEP; i++) expect(takeSlot(`mcp:10.0.${i >> 8}.${i & 255}`, 60, MINUTE_MS, T0).ok).toBe(true);
    // two minutes on, every MCP key is past its own window; one more MCP request triggers the sweep
    const later = T0 + 2 * MINUTE_MS;
    expect(takeSlot('mcp:198.51.100.9', 60, MINUTE_MS, later).ok).toBe(true);
    // the contact key is still inside its hour, so its three sends still count
    const fourth = takeSlot('contact:203.0.113.7', 3, HOUR_MS, later);
    expect(fourth).toEqual({ ok: false, retryAfterS: (HOUR_MS - 2 * MINUTE_MS) / 1000 });
  });

  it('drops a key once its own window has passed, so it starts fresh', () => {
    for (let i = 0; i < 3; i++) takeSlot('contact:203.0.113.7', 3, HOUR_MS, T0);
    for (let i = 0; i < PAST_SWEEP; i++) takeSlot(`mcp:10.0.${i >> 8}.${i & 255}`, 60, MINUTE_MS, T0);
    const nextHour = T0 + HOUR_MS + 1;
    expect(takeSlot('mcp:198.51.100.9', 60, MINUTE_MS, nextHour).ok).toBe(true);
    for (let i = 0; i < 3; i++) expect(takeSlot('contact:203.0.113.7', 3, HOUR_MS, nextHour).ok).toBe(true);
    expect(takeSlot('contact:203.0.113.7', 3, HOUR_MS, nextHour).ok).toBe(false);
  });
});

describe('giving a slot back', () => {
  it('frees exactly the slot taken at that stamp', () => {
    const stamps = [0, 1_000, 2_000].map((offset) => takeSlot('contact:a', 3, HOUR_MS, T0 + offset));
    expect(takeSlot('contact:a', 3, HOUR_MS, T0 + 3_000).ok).toBe(false);
    const middle = stamps[1];
    if (!middle.ok) throw new Error('the second take should pass');
    giveBack('contact:a', middle.stamp);
    const again = takeSlot('contact:a', 3, HOUR_MS, T0 + 4_000);
    expect(again).toEqual({ ok: true, stamp: T0 + 4_000 });
    // full again; the oldest stamp, T0, still sets the wait
    expect(takeSlot('contact:a', 3, HOUR_MS, T0 + 5_000)).toEqual({ ok: false, retryAfterS: (HOUR_MS - 5_000) / 1000 });
  });

  it('ignores a stamp it never handed out and a key it does not know', () => {
    for (let i = 0; i < 3; i++) takeSlot('contact:a', 3, HOUR_MS, T0);
    giveBack('contact:a', T0 - 1);
    giveBack('contact:unknown', T0);
    expect(takeSlot('contact:a', 3, HOUR_MS, T0).ok).toBe(false);
  });

  it('gives back one slot per call when two were taken at the same instant', () => {
    takeSlot('contact:a', 3, HOUR_MS, T0);
    takeSlot('contact:a', 3, HOUR_MS, T0);
    takeSlot('contact:a', 3, HOUR_MS, T0);
    giveBack('contact:a', T0);
    expect(takeSlot('contact:a', 3, HOUR_MS, T0).ok).toBe(true);
    expect(takeSlot('contact:a', 3, HOUR_MS, T0).ok).toBe(false);
  });
});
