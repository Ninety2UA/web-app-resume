/**
 * A per-visitor cap over a sliding window, for the contact route (three messages an hour). Ported from three-dots.dev's
 * api/_rate-limit.ts: the caller takes a slot only once a request is valid, and gives the slot back when the send
 * is confirmed not to have gone out, so a visitor whose message was refused keeps their attempts.
 *
 * Best effort: the counts live in one warm Vercel instance's memory, so a cold start or a second instance starts
 * fresh. Resend's own plan limits are the hard ceiling behind it.
 */

/**
 * The visitor's address, for a rate-limit key: "unknown" where the adapter gives none, since Astro's clientAddress
 * getter throws then (astro dev without a socket address, a host that strips it). One helper for every route that
 * counts calls: contact, the AI routes and /api/mcp.
 */
export function clientOf(context: { readonly clientAddress: string }): string {
  try {
    return context.clientAddress || 'unknown';
  } catch {
    return 'unknown';
  }
}

/** Past this many tracked keys, keys with no slot left in their own window are dropped. */
const SWEEP_AT = 5000;

/**
 * Each key keeps its own window length beside its stamps. Callers with different windows share this map (contact,
 * three an hour; /api/mcp, sixty a minute), so the sweep must judge every key by its own window: judged by the
 * caller's, an MCP request would drop contact keys older than a minute and hand back a used-up hourly allowance.
 */
interface Entry {
  windowMs: number;
  stamps: number[];
}

const windows = new Map<string, Entry>();

export type SlotResult = { ok: true; stamp: number } | { ok: false; retryAfterS: number };

/** Takes one of `max` slots in the last `windowMs` for `key`, or says how many seconds until one is free. */
export function takeSlot(key: string, max: number, windowMs: number, now = Date.now()): SlotResult {
  const cutoff = now - windowMs;
  const stamps = (windows.get(key)?.stamps ?? []).filter((t) => t > cutoff);
  if (stamps.length >= max) {
    windows.set(key, { windowMs, stamps });
    return { ok: false, retryAfterS: Math.max(1, Math.ceil((stamps[0] + windowMs - now) / 1000)) };
  }
  stamps.push(now);
  windows.set(key, { windowMs, stamps });
  if (windows.size > SWEEP_AT) sweep(now);
  return { ok: true, stamp: now };
}

/** Gives back the slot taken at `stamp`, for a request confirmed not to have gone out. */
export function giveBack(key: string, stamp: number): void {
  const stamps = windows.get(key)?.stamps;
  const at = stamps?.indexOf(stamp) ?? -1;
  if (stamps && at >= 0) stamps.splice(at, 1);
}

function sweep(now: number): void {
  for (const [key, { windowMs, stamps }] of windows) {
    if (stamps.length === 0 || stamps[stamps.length - 1] <= now - windowMs) windows.delete(key);
  }
}

/** Forgets every visitor (tests). */
export function resetRateLimit(): void {
  windows.clear();
}
