/**
 * The failure kinds of the three AI routes and the wire format of the two streaming ones. This module holds no server
 * code, so the Home and Contact islands import it too: the types, `splitAnswer` and the client helpers at the end
 * (one deadline per call, `failureOf`, `readAnswer`) are the browser's side of the contract, read the same way by
 * every island.
 *
 * Wire format
 *
 * Every failure that happens before an answer starts is an HTTP error with a JSON body:
 *   { "ok": false, "kind": "<kind>" }                        400 invalid, 503 unavailable, 502 failed, 504 timeout
 *   { "ok": false, "kind": "busy", "retryAfter": <seconds> } 429, with a Retry-After header, from this site's limiter
 *   { "ok": false, "kind": "busy" }                          429, when Gemini itself refuses for quota
 *
 * Ask (/api/ai/experience-qa) and the drafter (/api/ai/outreach-drafter) answer 200 with Content-Type
 * text/plain; charset=utf-8 once the first answer text exists. The body is the answer text in chunks as they arrive,
 * then exactly one end event and the end of the stream:
 *   <text chunks...> U+001E {"ok":true}                       the answer is complete
 *   <text chunks...> U+001E {"ok":false,"kind":"failed"}      cut at the token limit, a broken stream, any finish
 *                                                             that is not a clean stop
 *   <text chunks...> U+001E {"ok":false,"kind":"timeout"}     the 20 s budget ran out mid-answer
 * U+001E (the ASCII record separator) never occurs in the text: the route removes it from the model's output. A body
 * that ends without the separator and a parseable event (the connection dropped) is a failure too, and the browser
 * treats it as "failed". Text that arrived before a failure event is not a usable answer: Ask shows its failure line,
 * the drafter puts back what the field held (the notes, or the draft a redraft was asked over).
 *
 * The Agenda Builder (/api/ai/agenda-builder) answers 200 with JSON { "items": [{ "label", "text" }] } (one to five
 * items, already validated) or one of the HTTP errors above.
 */

/**
 * What went wrong, in the terms the browser needs to choose its line:
 * - invalid: the request body is wrong (a field missing or of the wrong kind); a bug in the island, not the visitor
 * - unavailable: the site has no Gemini key configured; nothing was sent to Gemini
 * - busy: too many requests, from this visitor (this site's limiter) or for the whole key (Gemini's quota)
 * - timeout: no complete answer inside the 20 s budget
 * - failed: Gemini answered with an error, twice with nothing usable, or an answer that stopped before its end
 */
export type FailureKind = 'invalid' | 'unavailable' | 'busy' | 'timeout' | 'failed';

/** The kinds a stream can end with once its text has started. */
export type StreamFailureKind = Extract<FailureKind, 'timeout' | 'failed'>;

export type StreamEnd = { ok: true } | { ok: false; kind: StreamFailureKind };

/** U+001E, the record separator that opens the end event of a streamed answer. */
export const END_MARK = '\u001E';

export const FAILURE_STATUS: Record<FailureKind, number> = {
  invalid: 400,
  unavailable: 503,
  busy: 429,
  timeout: 504,
  failed: 502,
};

/** The HTTP error for a failure that happens before any answer text exists. */
export function failureResponse(kind: FailureKind, retryAfterS?: number): Response {
  const headers = new Headers({ 'Cache-Control': 'no-store' });
  const body: { ok: false; kind: FailureKind; retryAfter?: number } = { ok: false, kind };
  if (retryAfterS !== undefined) {
    headers.set('Retry-After', String(retryAfterS));
    body.retryAfter = retryAfterS;
  }
  return Response.json(body, { status: FAILURE_STATUS[kind], headers });
}

/** The end event a streamed answer closes with. */
export function endEvent(end: StreamEnd): string {
  return END_MARK + JSON.stringify(end);
}

/**
 * The browser's reader: everything received so far, split into the answer text and the end event. `end` stays null
 * while the stream is still open, and is null for good when the stream closed without its event (treat as "failed").
 */
export function splitAnswer(received: string): { text: string; end: StreamEnd | null } {
  const at = received.indexOf(END_MARK);
  if (at < 0) return { text: received, end: null };
  const text = received.slice(0, at);
  try {
    const event = JSON.parse(received.slice(at + END_MARK.length)) as unknown;
    if (isStreamEnd(event)) return { text, end: event };
  } catch {
    // the event has not fully arrived yet
  }
  return { text, end: null };
}

function isStreamEnd(value: unknown): value is StreamEnd {
  if (typeof value !== 'object' || value === null) return false;
  const event = value as { ok?: unknown; kind?: unknown };
  return event.ok === true || (event.ok === false && (event.kind === 'failed' || event.kind === 'timeout'));
}

/* ---------- the browser's side of a call ---------- */

/** The AI routes answer inside 20 s and the send inside 10 s; past this the browser stops waiting for the whole answer. */
export const CLIENT_TIMEOUT_MS = 30_000;

/**
 * One call from the browser under one deadline: the request and the reading of its body, to the last byte. `post`
 * sends JSON with the call's signal; `cancel` stops it (an island unmounting, a newer request); `done` disarms the
 * deadline once the body is read. A fetch or a read in progress rejects when the deadline passes or the call is
 * cancelled, even where the fetch itself ignores its signal.
 */
export interface ClientCall {
  readonly signal: AbortSignal;
  /** True once the deadline passed. */
  readonly expired: boolean;
  post(url: string, body: unknown): Promise<Response>;
  cancel(): void;
  done(): void;
}

export function clientCall(ms: number = CLIENT_TIMEOUT_MS): ClientCall {
  const controller = new AbortController();
  let expired = false;
  const timer = setTimeout(() => {
    expired = true;
    controller.abort(new DOMException('The answer took too long', 'TimeoutError'));
  }, ms);
  const { signal } = controller;
  return {
    signal,
    get expired() {
      return expired;
    },
    post: (url, body) =>
      untilStopped(
        fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal }),
        signal,
      ),
    cancel() {
      clearTimeout(timer);
      controller.abort();
    },
    done: () => clearTimeout(timer),
  };
}

/** `work`, or a rejection with the signal's reason once the signal aborts, whichever comes first. */
function untilStopped<T>(work: Promise<T>, signal: AbortSignal | undefined): Promise<T> {
  if (!signal) return work;
  if (signal.aborted) return Promise.reject(signal.reason);
  return new Promise<T>((resolve, reject) => {
    const stop = () => reject(signal.reason);
    signal.addEventListener('abort', stop, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener('abort', stop));
  });
}

/**
 * What a call that rejected means to the visitor: the deadline passed (timeout), the browser lost its connection
 * (offline), or the network failed (failed). null when the call was cancelled: there is no one left to tell.
 */
export function troubleOf(call: ClientCall): 'timeout' | 'offline' | 'failed' | null {
  if (call.expired) return 'timeout';
  if (call.signal.aborted) return null;
  return typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'failed';
}

/** The body as JSON, or null when it is not JSON. Rejects when the call stops while the body is still arriving. */
export function readJson(response: Response, signal?: AbortSignal): Promise<unknown> {
  return untilStopped(response.json().catch(() => null), signal);
}

const KINDS = Object.keys(FAILURE_STATUS) as FailureKind[];

/**
 * An HTTP error read the same way by every island: the body's kind when it is one of the route's kinds, else
 * "failed"; the wait in whole seconds from the body's retryAfter, else the Retry-After header, else null.
 */
export async function failureOf(response: Response, signal?: AbortSignal): Promise<{ kind: FailureKind; retryAfter: number | null }> {
  const body = (await readJson(response, signal)) as { kind?: unknown; retryAfter?: unknown } | null;
  const kind = KINDS.find((known) => known === body?.kind) ?? 'failed';
  const seconds = Number(body?.retryAfter ?? response.headers.get('Retry-After'));
  return { kind, retryAfter: Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : null };
}

/**
 * Reads a streamed answer (the wire format above) until its end event or the end of the stream. `onText` gets the
 * answer text so far each time it grows. The result is the text and the end event; `end` is null when the stream
 * closed without one (treat as "failed"). Rejects when the signal aborts or the connection drops mid-answer.
 */
export async function readAnswer(
  body: ReadableStream<Uint8Array>,
  onText: (text: string) => void,
  signal?: AbortSignal,
): Promise<{ text: string; end: StreamEnd | null }> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let received = '';
  let shown = '';
  try {
    for (;;) {
      const { done, value } = await untilStopped(reader.read(), signal);
      if (done) break;
      received += decoder.decode(value, { stream: true });
      const answer = splitAnswer(received);
      if (answer.end) return answer;
      if (answer.text && answer.text !== shown) onText((shown = answer.text));
    }
  } finally {
    // a stopped call lets go of the body, so a stalled connection is not held open
    if (signal?.aborted) void reader.cancel().catch(() => {});
  }
  received += decoder.decode();
  return splitAnswer(received);
}

/**
 * A busy line with the limiter's wait filled in: "{n} seconds" in the line becomes "1 second" or "<n> seconds", so a
 * one-second wait never reads "1 seconds".
 */
export function fillWait(line: string, seconds: number): string {
  return line.replace('{n} seconds', seconds === 1 ? '1 second' : `${seconds} seconds`).replace('{n}', String(seconds));
}
