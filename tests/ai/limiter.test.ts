// @vitest-environment node
// The AI routes' shared allowance (src/lib/ai/limiter.ts) on its own: a token bucket of ten calls that refills one call
// every 30 seconds, with a Retry-After that says when the next call is free.
import { beforeEach, describe, expect, it } from 'vitest';
import { resetLimiter, takeCall } from '../../src/lib/ai/limiter';

const T0 = Date.parse('2026-11-27T10:00:00Z');
const VISITOR = '203.0.113.7';

beforeEach(() => {
  resetLimiter();
});

describe('the shared AI allowance', () => {
  it('passes ten calls at one instant and refuses the eleventh with a 30 s wait', () => {
    for (let i = 0; i < 10; i++) expect(takeCall(VISITOR, T0)).toEqual({ ok: true });
    expect(takeCall(VISITOR, T0)).toEqual({ ok: false, retryAfterS: 30 });
  });

  it('frees one call 30 s later, and the next one at that instant waits 30 s again', () => {
    for (let i = 0; i < 10; i++) takeCall(VISITOR, T0);
    expect(takeCall(VISITOR, T0).ok).toBe(false);
    expect(takeCall(VISITOR, T0 + 30_000)).toEqual({ ok: true });
    expect(takeCall(VISITOR, T0 + 30_000)).toEqual({ ok: false, retryAfterS: 30 });
  });

  it('counts down the wait as the bucket refills', () => {
    for (let i = 0; i < 10; i++) takeCall(VISITOR, T0);
    expect(takeCall(VISITOR, T0 + 10_000)).toEqual({ ok: false, retryAfterS: 20 });
    expect(takeCall(VISITOR, T0 + 29_000)).toEqual({ ok: false, retryAfterS: 1 });
  });

  it('is full again after 300 s idle, and never holds more than ten', () => {
    for (let i = 0; i < 10; i++) takeCall(VISITOR, T0);
    const later = T0 + 300_000;
    for (let i = 0; i < 10; i++) expect(takeCall(VISITOR, later)).toEqual({ ok: true });
    expect(takeCall(VISITOR, later)).toEqual({ ok: false, retryAfterS: 30 });
    resetLimiter();
    for (let i = 0; i < 10; i++) takeCall(VISITOR, T0);
    const muchLater = T0 + 3_600_000;
    for (let i = 0; i < 10; i++) expect(takeCall(VISITOR, muchLater).ok).toBe(true);
    expect(takeCall(VISITOR, muchLater).ok).toBe(false);
  });

  it('keeps each visitor in their own bucket', () => {
    for (let i = 0; i < 10; i++) takeCall(VISITOR, T0);
    expect(takeCall(VISITOR, T0).ok).toBe(false);
    expect(takeCall('198.51.100.20', T0)).toEqual({ ok: true });
  });
});
