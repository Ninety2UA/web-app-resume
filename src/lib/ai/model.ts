/** The one place the AI routes' model and its limits are set. */

/**
 * The pinned model. Retirement date: not announced as of 2026-11-26. Hydrogen went GA on 2026-11-12 as a
 * short-term release with a 45-day retirement notice (domains/ai-implementation learnings of 2026-11-13 and
 * 2026-11-19), so a retirement can land about six weeks after it is announced; the product's TASKS.md carries the
 * line that watches the model card. When a date is announced, write it here.
 */
export const MODEL_ID = 'gemini-4-hydrogen';

/** Gemini 4 takes a thinking level, not a token budget. */
export const THINKING_LEVEL = 'medium';

/**
 * Thinking and answer share this cap. The longest medium call in the model test used 1,666 tokens (1,320 thinking,
 * 346 answer); the most thinking in one medium call was 1,565. 4,096 leaves about two and a half times that, so
 * thinking cannot cut an answer, and no call runs unbounded.
 */
export const MAX_OUTPUT_TOKENS = 4096;

/**
 * Every route answers inside 20 s, both attempts together: a retry gets only the time the first attempt left. The
 * Vercel function limit is 30 s (the adapter's maxDuration), so the route always answers before the platform cuts it.
 */
export const REQUEST_BUDGET_MS = 20_000;

/**
 * The generation config every call sends. No temperature (Gemini 4 ignores it) and no thinkingBudget (Gemini 4
 * rejects or ignores it).
 */
export const GENERATION_CONFIG = {
  maxOutputTokens: MAX_OUTPUT_TOKENS,
  thinkingConfig: { thinkingLevel: THINKING_LEVEL },
} as const;

export const GEMINI_MODEL_URL = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL_ID}`;
