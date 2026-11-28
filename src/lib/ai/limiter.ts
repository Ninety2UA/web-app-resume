/**
 * One per-visitor allowance shared by the three AI routes: Ask, the drafter and the Agenda Builder draw on the same
 * bucket, so a visitor's AI calls are one pool across the site.
 *
 * A token bucket keyed by IP: ten calls at once, then one more every 30 seconds (two a minute). A visitor who asks a
 * few questions, drafts a message in two tones and builds an agenda stays well inside it; a script hammering the
 * routes is turned away after ten.
 *
 * Best effort: the buckets live in one warm Vercel instance's memory, so a cold start or a second instance starts
 * fresh. The hard spend ceiling is the daily request quota and the billing alert on the Gemini key's Google Cloud
 * project, which Dominik sets.
 */

const CAPACITY = 10;
const REFILL_MS = 30_000;

/** Past this many tracked visitors, buckets idle long enough to be full again are dropped. */
const SWEEP_AT = 500;

interface Bucket {
  tokens: number;
  at: number;
}

const buckets = new Map<string, Bucket>();

export type LimitResult = { ok: true } | { ok: false; retryAfterS: number };

/** Takes one call from the visitor's allowance, or says how many seconds until the next one is free. */
export function takeCall(visitor: string, now = Date.now()): LimitResult {
  if (buckets.size > SWEEP_AT) sweep(now);
  const bucket = buckets.get(visitor);
  const tokens = bucket ? Math.min(CAPACITY, bucket.tokens + Math.max(0, now - bucket.at) / REFILL_MS) : CAPACITY;
  if (tokens >= 1) {
    buckets.set(visitor, { tokens: tokens - 1, at: now });
    return { ok: true };
  }
  buckets.set(visitor, { tokens, at: now });
  // whole milliseconds first: the fractional tokens carry float error (a third of a call is 9,999.999... ms short of
  // a full one), which would otherwise round a 20 s wait up to 21
  const waitMs = Math.round((1 - tokens) * REFILL_MS);
  return { ok: false, retryAfterS: Math.max(1, Math.ceil(waitMs / 1000)) };
}

function sweep(now: number): void {
  for (const [visitor, bucket] of buckets) {
    if (now - bucket.at >= CAPACITY * REFILL_MS) buckets.delete(visitor);
  }
}

/** Forgets every visitor (tests). */
export function resetLimiter(): void {
  buckets.clear();
}
