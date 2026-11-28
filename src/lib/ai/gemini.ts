/**
 * Calling Gemini for the three AI routes, with plain fetch (no SDK): the checks before a call, one retry, the shared
 * 20 s budget, thought-part filtering and the streamed answer. The wire format the browser reads is in ./errors.ts.
 *
 * Server only: it reads the key through astro:env.
 */
import type { APIContext } from 'astro';
import { getSecret } from 'astro:env/server';
import { END_MARK, endEvent, failureResponse, type FailureKind, type StreamEnd } from './errors';
import { clientOf } from '../rate-limit';
import { readJsonBody } from '../request-body';
import { takeCall } from './limiter';
import { GEMINI_MODEL_URL, GENERATION_CONFIG, REQUEST_BUDGET_MS } from './model';

/** The system instruction holds only the route's own text; everything the visitor typed goes in the user turn. */
export interface Prompt {
  system: string;
  user: string;
}

/** One server-sent event (or one whole answer), reduced to its answer text and finish reason. */
export interface Piece {
  text: string;
  finishReason?: string;
}

type Opened<T> = { ok: true; apiKey: string; input: T } | { ok: false; response: Response };

/** The largest body an AI route reads: the drafter's notes (the 5,000-character message field) in the widest UTF-8,
 * with its tone, topic and name, and room to spare. */
const MAX_BODY_BYTES = 64 * 1024;

/**
 * The checks every AI route runs, in this order: a key is set (else "unavailable", and nothing is sent to Gemini),
 * the body parses into the route's request (else "invalid"), and the visitor has a call left in the shared allowance
 * (else "busy" with Retry-After). The body comes before the allowance, as in the contact route, so a request that
 * could never be answered spends none of the visitor's calls; it is read with a bound, so that costs little.
 */
export async function openRoute<T>(context: APIContext, parse: (body: unknown) => T | null): Promise<Opened<T>> {
  const apiKey = readApiKey();
  if (!apiKey) return { ok: false, response: failureResponse('unavailable') };
  const input = parse(await readJsonBody(context.request, MAX_BODY_BYTES));
  if (input === null) return { ok: false, response: failureResponse('invalid') };
  const allowance = takeCall(clientOf(context));
  if (!allowance.ok) return { ok: false, response: failureResponse('busy', allowance.retryAfterS) };
  return { ok: true, apiKey, input };
}

/**
 * The key, read at request time: process.env on Vercel, .env.local under astro dev. astro:env keeps it out of the
 * build output, where import.meta.env would inline it.
 */
function readApiKey(): string | undefined {
  const key = getSecret('GEMINI_API_KEY')?.trim();
  return key && key !== 'your-key-here' ? key : undefined;
}

/**
 * Streams a text answer (Ask, the drafter). The response waits for the first answer text; an attempt that ends with
 * none (only thought parts, or no parts) is asked once more inside the same budget. Failures before the first text
 * are HTTP errors; after it, the stream closes with a failure event instead of the completion event.
 */
export async function streamAnswer(apiKey: string, prompt: Prompt, label: string): Promise<Response> {
  const budget = new Budget(REQUEST_BUDGET_MS);
  let streaming = false;
  try {
    for (let attempt = 1; attempt <= 2; attempt++) {
      const res = await callGemini(apiKey, 'streamGenerateContent?alt=sse', prompt, budget.signal);
      if (!res.ok || !res.body) return failureResponse(await upstreamKind(res, label));
      const pieces = readPieces(res.body);
      let finish: string | undefined;
      for (;;) {
        const next = await pieces.next();
        if (next.done) break;
        finish = next.value.finishReason ?? finish;
        if (next.value.text) {
          streaming = true;
          return textResponse(next.value.text, finish, pieces, budget, label);
        }
      }
      console.warn(`[ai:${label}] empty answer on attempt ${attempt} (finish ${finish ?? 'none'})`);
    }
    return failureResponse('failed');
  } catch (error) {
    const kind = budget.kindOf();
    console.warn(`[ai:${label}] ${kind} before the answer started:`, errorName(error));
    return failureResponse(kind);
  } finally {
    if (!streaming) budget.end();
  }
}

/**
 * One whole answer (the Agenda Builder), passed through `check`; an answer that is empty or that `check` refuses is
 * asked once more inside the same budget.
 */
export async function generateChecked<T>(
  apiKey: string,
  prompt: Prompt,
  check: (answer: Piece) => T | null,
  label: string,
): Promise<{ ok: true; value: T } | { ok: false; kind: FailureKind }> {
  const budget = new Budget(REQUEST_BUDGET_MS);
  try {
    for (let attempt = 1; attempt <= 2; attempt++) {
      const res = await callGemini(apiKey, 'generateContent', prompt, budget.signal);
      if (!res.ok) return { ok: false, kind: await upstreamKind(res, label) };
      const answer = pieceOf(await res.json());
      const value = check(answer);
      if (value !== null) return { ok: true, value };
      console.warn(`[ai:${label}] unusable answer on attempt ${attempt} (finish ${answer.finishReason ?? 'none'})`);
    }
    return { ok: false, kind: 'failed' };
  } catch (error) {
    const kind = budget.kindOf();
    console.warn(`[ai:${label}] ${kind}:`, errorName(error));
    return { ok: false, kind };
  } finally {
    budget.end();
  }
}

/** The request's whole time allowance: one abort signal for both attempts, so a retry gets only the time left. */
class Budget {
  private readonly controller = new AbortController();
  private readonly timer: ReturnType<typeof setTimeout>;
  private timedOut = false;

  constructor(ms: number) {
    this.timer = setTimeout(() => {
      this.timedOut = true;
      this.controller.abort();
    }, ms);
  }

  get signal(): AbortSignal {
    return this.controller.signal;
  }

  /** What a thrown error stands for: the budget ran out, or something else broke. */
  kindOf(): 'timeout' | 'failed' {
    return this.timedOut ? 'timeout' : 'failed';
  }

  end(): void {
    clearTimeout(this.timer);
  }

  /** The visitor went away: stop the Gemini call. */
  cancel(): void {
    this.end();
    this.controller.abort();
  }
}

function callGemini(
  apiKey: string,
  method: 'streamGenerateContent?alt=sse' | 'generateContent',
  prompt: Prompt,
  signal: AbortSignal,
): Promise<Response> {
  return fetch(`${GEMINI_MODEL_URL}:${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: prompt.system }] },
      contents: [{ role: 'user', parts: [{ text: prompt.user }] }],
      generationConfig: GENERATION_CONFIG,
    }),
    signal,
  });
}

/**
 * Gemini refused: its 429 (quota) is "busy" like this site's own limiter; any other error is "failed". The log keeps
 * the HTTP status and Gemini's error status and code only: the error message can quote the visitor's text, and the
 * privacy policy says error logs never hold it.
 */
async function upstreamKind(res: Response, label: string): Promise<'busy' | 'failed'> {
  console.error(`[ai:${label}] Gemini answered ${res.status}:`, await errorCodeOf(res));
  return res.status === 429 ? 'busy' : 'failed';
}

/** "<status> <code>" from Gemini's error body ({ "error": { "code", "status", "message" } }), never its message. */
async function errorCodeOf(res: Response): Promise<string> {
  try {
    const error = ((await res.json()) as { error?: { status?: unknown; code?: unknown } } | null)?.error;
    const status = typeof error?.status === 'string' && /^[A-Z_]{1,64}$/.test(error.status) ? error.status : '';
    const code = typeof error?.code === 'number' && Number.isInteger(error.code) ? String(error.code) : '';
    return [status, code].filter(Boolean).join(' ') || 'no error code';
  } catch {
    return 'no error code';
  }
}

/** The answer text of one Gemini response or event: text parts only, thought parts dropped. */
function pieceOf(data: unknown): Piece {
  const candidate = (data as { candidates?: { content?: { parts?: unknown[] }; finishReason?: unknown }[] } | null)
    ?.candidates?.[0];
  let text = '';
  for (const part of candidate?.content?.parts ?? []) {
    const { text: partText, thought } = (part ?? {}) as { text?: unknown; thought?: unknown };
    if (typeof partText === 'string' && thought !== true) text += partText;
  }
  const finishReason = typeof candidate?.finishReason === 'string' ? candidate.finishReason : undefined;
  return { text, finishReason };
}

/** Reads Gemini's server-sent events (streamGenerateContent?alt=sse) as pieces. */
async function* readPieces(body: ReadableStream<Uint8Array>): AsyncGenerator<Piece> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let newline: number;
      while ((newline = buffer.indexOf('\n')) >= 0) {
        const piece = pieceOfLine(buffer.slice(0, newline));
        buffer = buffer.slice(newline + 1);
        if (piece) yield piece;
      }
    }
    const last = pieceOfLine(buffer + decoder.decode());
    if (last) yield last;
  } finally {
    reader.releaseLock();
  }
}

function pieceOfLine(line: string): Piece | null {
  const trimmed = line.trim();
  if (!trimmed.startsWith('data:')) return null;
  const payload = trimmed.slice(5).trim();
  if (!payload) return null;
  try {
    return pieceOf(JSON.parse(payload));
  } catch {
    return null;
  }
}

/** The 200 answer stream: the first text, the rest as it arrives, then the end event (./errors.ts). */
function textResponse(
  firstText: string,
  firstFinish: string | undefined,
  pieces: AsyncGenerator<Piece>,
  budget: Budget,
  label: string,
): Response {
  const encoder = new TextEncoder();
  const clean = (text: string) => encoder.encode(text.replaceAll(END_MARK, ''));
  let cancelled = false;
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let finish = firstFinish;
      let end: StreamEnd;
      try {
        controller.enqueue(clean(firstText));
        for await (const piece of pieces) {
          finish = piece.finishReason ?? finish;
          if (piece.text) controller.enqueue(clean(piece.text));
        }
        end = finish === 'STOP' ? { ok: true } : { ok: false, kind: 'failed' };
      } catch {
        end = { ok: false, kind: budget.kindOf() };
      } finally {
        budget.end();
      }
      if (cancelled) return;
      if (!end.ok) console.warn(`[ai:${label}] answer ended with ${end.kind} (finish ${finish ?? 'none'})`);
      controller.enqueue(encoder.encode(endEvent(end)));
      controller.close();
    },
    cancel() {
      cancelled = true;
      budget.cancel();
    },
  });
  return new Response(stream, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'X-Accel-Buffering': 'no',
    },
  });
}

function errorName(error: unknown): string {
  return error instanceof Error ? `${error.name}: ${error.message}` : String(error);
}
