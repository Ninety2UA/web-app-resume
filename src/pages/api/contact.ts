/**
 * The Contact form's send: one email to domi@dbenger.com through Resend, with Reply-To the visitor. Ported from
 * three-dots.dev's api/contact.ts (rulings 107b, 108b, 109, 110). Nothing is kept on this side: the message goes to
 * Resend and nowhere else, and nothing the visitor typed is logged.
 *
 * POST {
 *   "email": string,        required: something@something.something, at most 320 characters
 *   "name"?: string,        at most 200 characters
 *   "topic"?: string,       the chosen chip's label, at most 80 characters; left out when none is chosen
 *   "message"?: string,     at most 5,000 characters
 *   "website"?: string      the hidden field: a person leaves it empty
 * }
 * Name, email and topic reach the email's headers (Reply-To, Subject), so any control character or line break in
 * them is refused.
 *
 * Answers, in the AI routes' shape (src/lib/ai/errors.ts):
 *   200 { "ok": true }                                    Resend accepted it, or the hidden field was filled (answered as sent)
 *   400 { "ok": false, "kind": "invalid" }                a field missing, too long, malformed or with a control character
 *   429 { "ok": false, "kind": "busy", "retryAfter": n }  a fourth message inside the hour, with a Retry-After header
 *   503 { "ok": false, "kind": "unavailable" }            no RESEND_API_KEY on this deployment
 *   502 { "ok": false, "kind": "failed" }                 Resend refused the send, or answered with an error that does
 *                                                         not say whether it went out, or could not be reached
 *   504 { "ok": false, "kind": "timeout" }                Resend gave no answer in 10 s, or an earlier request was still
 *                                                         sending the same message when the 10 s ran out
 *
 * The cap of three an hour counts only a request that is valid and could go out. A send gives its count back only
 * when Resend refused it, an error with a 4xx status, because then nothing went out. Every outcome this side cannot
 * confirm keeps the count: the timeout, a 5xx, an error with no status (the SDK reports a network failure that way)
 * and a thrown error, since the email may still land and a retry must not send a second one outside the cap.
 *
 * The same message sent twice (a retry after a timeout or a lost answer) carries the same idempotency key, so Resend
 * delivers it once; the email therefore carries nothing that differs between two sends, such as the time (its own
 * Date header has that). While an earlier request is still sending it, Resend answers concurrent_idempotent_requests,
 * which says nothing about whether it will go out: the route asks again with the same key about once a second, inside
 * the same 10 s, until Resend gives the stored result, and answers 504 if it never does. No minimum open time
 * (ruling 108b).
 */
import { createHash } from 'node:crypto';
import type { APIRoute } from 'astro';
import { getSecret } from 'astro:env/server';
import { type CreateEmailOptions, Resend } from 'resend';
import { EMAIL_PATTERN, MAX_LENGTH } from '../../components/contact/form-machine';
import { EMAIL } from '../../content/contact';
import { failureResponse } from '../../lib/ai/errors';
import { clientOf, giveBack, takeSlot } from '../../lib/rate-limit';
import { readJsonBody } from '../../lib/request-body';

export const prerender = false;

const FROM = 'dbenger.com contact form <form@dbenger.com>';
const TO = EMAIL;
const PER_HOUR = 3;
const HOUR_MS = 3_600_000;
const SEND_TIMEOUT_MS = 10_000;
/** How long to wait before asking again while an earlier request is still sending the same message. */
const CONFLICT_WAIT_MS = 1_000;

/** Every C0 and C1 control character (line breaks and tabs among them), and the Unicode line and paragraph separators. */
const CONTROL = /[\u0000-\u001F\u007F-\u009F\u2028\u2029]/;

interface Message {
  name: string;
  email: string;
  topic: string;
  message: string;
}

type Parsed = { ok: true; message: Message; honeypot: boolean } | { ok: false };

function field(value: unknown): string | null {
  if (value === undefined || value === null) return '';
  return typeof value === 'string' ? value.trim() : null;
}

function parse(body: unknown): Parsed {
  if (typeof body !== 'object' || body === null) return { ok: false };
  const fields = body as Record<string, unknown>;
  const website = field(fields.website);
  if (website) return { ok: true, honeypot: true, message: { name: '', email: '', topic: '', message: '' } };
  const name = field(fields.name);
  const email = field(fields.email);
  const topic = field(fields.topic);
  const message = field(fields.message);
  if (name === null || email === null || topic === null || message === null) return { ok: false };
  if (name.length > MAX_LENGTH.name || email.length > MAX_LENGTH.email) return { ok: false };
  if (topic.length > MAX_LENGTH.topic || message.length > MAX_LENGTH.message) return { ok: false };
  if (!EMAIL_PATTERN.test(email)) return { ok: false };
  if ([name, email, topic].some((value) => CONTROL.test(value))) return { ok: false };
  return { ok: true, honeypot: false, message: { name, email, topic, message } };
}

/** The key is read at request time: process.env on Vercel. astro:env keeps it out of the build output. */
function readApiKey(): string | undefined {
  return getSecret('RESEND_API_KEY')?.trim() || undefined;
}

/** "<topic> · <name>"; without a topic the subject says "Message", without a name it carries the visitor's address. */
function subjectOf({ name, email, topic }: Message): string {
  return `${topic || 'Message'} · ${name || email}`;
}

function textOf({ name, email, topic, message }: Message): string {
  return [
    `Name:    ${name || 'not given'}`,
    `Email:   ${email}`,
    `Topic:   ${topic || 'none chosen'}`,
    '',
    'Message:',
    message || 'no message',
    '',
    '',
    'Sent from the contact form on dbenger.com/contact',
  ].join('\n');
}

function htmlOf({ name, email, topic, message }: Message): string {
  const row = (label: string, value: string) =>
    `<p style="margin:0 0 4px;"><strong>${label}:</strong> ${value}</p>`;
  return [
    '<div style="font-family:-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;max-width:600px;">',
    row('Name', name ? escapeHtml(name) : '<em>not given</em>'),
    row('Email', `<a href="mailto:${escapeHtml(email)}">${escapeHtml(email)}</a>`),
    row('Topic', topic ? escapeHtml(topic) : '<em>none chosen</em>'),
    '<hr style="border:none;border-top:1px solid #e4e4e7;margin:16px 0;"/>',
    `<p style="white-space:pre-wrap;margin:0;">${message ? escapeHtml(message) : '<em>no message</em>'}</p>`,
    '<hr style="border:none;border-top:1px solid #e4e4e7;margin:16px 0;"/>',
    '<p style="color:#71717a;font-size:12px;margin:0;">Sent from the contact form on dbenger.com/contact</p>',
    '</div>',
  ].join('');
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * What became of the send, as far as this side can tell: accepted, refused (nothing went out), unconfirmed (an error
 * that may still have sent it) or timed out. The 10 s run from the first attempt and cover every ask after an
 * in-progress conflict.
 */
type Outcome = 'sent' | 'refused' | 'unconfirmed' | 'timeout';

async function deliver(resend: Resend, email: CreateEmailOptions, idempotencyKey: string): Promise<Outcome> {
  const timers: ReturnType<typeof setTimeout>[] = [];
  const after = <T>(ms: number, value: T) =>
    new Promise<T>((resolve) => {
      timers.push(setTimeout(() => resolve(value), ms));
    });
  const deadline = after(SEND_TIMEOUT_MS, 'timeout' as const);
  try {
    for (;;) {
      const result = await Promise.race([resend.emails.send(email, { idempotencyKey }), deadline]);
      if (result === 'timeout') {
        console.error(`[api/contact] Resend gave no answer in ${SEND_TIMEOUT_MS} ms`);
        return 'timeout';
      }
      const { error } = result;
      if (!error) return 'sent';
      if (error.name === 'concurrent_idempotent_requests') {
        // an earlier request is sending this same message right now; Resend gives its stored result once it settles
        if ((await Promise.race([after(CONFLICT_WAIT_MS, 'again' as const), deadline])) === 'timeout') {
          console.error(`[api/contact] the same message was still being sent after ${SEND_TIMEOUT_MS} ms`);
          return 'timeout';
        }
        continue;
      }
      const status = error.statusCode ?? null;
      console.error('[api/contact] Resend answered an error:', error.name, status ?? '');
      return status !== null && status >= 400 && status < 500 ? 'refused' : 'unconfirmed';
    }
  } finally {
    for (const timer of timers) clearTimeout(timer);
  }
}

/** The largest body the route reads: the message's 5,000 characters in the widest UTF-8, with the name, the address
 * and the topic, and room to spare; a larger one is refused unread, as invalid. */
const MAX_BODY_BYTES = 64 * 1024;

const sent = () => Response.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });

export const POST: APIRoute = async (context) => {
  const body = await readJsonBody(context.request, MAX_BODY_BYTES);
  const parsed = parse(body);
  if (!parsed.ok) return failureResponse('invalid');
  if (parsed.honeypot) return sent();
  const message = parsed.message;

  const apiKey = readApiKey();
  if (!apiKey) return failureResponse('unavailable');

  const visitor = `contact:${clientOf(context)}`;
  const slot = takeSlot(visitor, PER_HOUR, HOUR_MS);
  if (!slot.ok) return failureResponse('busy', slot.retryAfterS);

  const idempotencyKey = `contact-${createHash('sha256')
    .update(JSON.stringify([message.name, message.email, message.topic, message.message]))
    .digest('hex')
    .slice(0, 40)}`;

  const email: CreateEmailOptions = {
    from: FROM,
    to: TO,
    replyTo: message.email,
    subject: subjectOf(message),
    text: textOf(message),
    html: htmlOf(message),
  };
  try {
    const outcome = await deliver(new Resend(apiKey), email, idempotencyKey);
    if (outcome === 'sent') return sent();
    if (outcome === 'refused') giveBack(visitor, slot.stamp);
    return failureResponse(outcome === 'timeout' ? 'timeout' : 'failed');
  } catch (error) {
    console.error('[api/contact] the send failed:', error instanceof Error ? error.name : 'unknown error');
    return failureResponse('failed');
  }
};
