// @vitest-environment node
// The contact route (/api/contact) against a mocked Resend client: no test sends an email. The guards are the ones
// the route ports from three-dots.dev's form: a honeypot answered as sent, length caps, control characters refused in
// the header fields, three messages an hour per visitor counted only once a request is valid and given back only when
// Resend refuses the send (a 4xx), an idempotency key from the fields, an in-progress conflict asked again with the same
// key, and a 10 s send timeout that keeps the count. There is no minimum open time.
import type { APIContext } from 'astro';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const sendMock = vi.fn();
const constructed: string[] = [];
vi.mock('resend', () => ({
  Resend: vi.fn().mockImplementation(function (this: unknown, key: string) {
    constructed.push(key);
    return { emails: { send: sendMock } };
  }),
}));
// astro:env/server answers from a snapshot taken when the dev server starts; here it reads process.env, which
// vi.stubEnv controls, so the key is read at request time as on Vercel.
vi.mock('astro:env/server', () => ({ getSecret: (key: string) => process.env[key] }));

import { POST } from '../src/pages/api/contact';
import { resetRateLimit } from '../src/lib/rate-limit';

const valid = () => ({
  name: 'Jane Doe',
  email: 'jane@example.com',
  topic: 'Measurement and attribution',
  message: "Hi Dominik,\n\nWe'd like an audit of our iOS SKAdNetwork setup.\n\nBest regards,\nJane Doe",
  website: '',
});

async function post(body: unknown, ip = '203.0.113.7') {
  const request = new Request('http://127.0.0.1:4331/api/contact', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
  const res = (await POST({ request, clientAddress: ip } as unknown as APIContext)) as Response;
  return { status: res.status, body: (await res.json()) as Record<string, unknown>, headers: res.headers };
}

const CONFLICT = { data: null, error: { name: 'concurrent_idempotent_requests', statusCode: 409, message: 'in progress' } };

const lastSend = () => sendMock.mock.calls.at(-1) as [Record<string, string>, { idempotencyKey: string }];

let errorSpy: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  sendMock.mockReset();
  sendMock.mockResolvedValue({ data: { id: 'email_123' }, error: null });
  constructed.length = 0;
  resetRateLimit();
  vi.stubEnv('RESEND_API_KEY', 're_test_key');
  errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
  errorSpy.mockRestore();
});

describe('a message that goes out', () => {
  it('sends from the form address to domi@dbenger.com with Reply-To the visitor, through the key read at request time', async () => {
    const res = await post(valid());
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
    expect(constructed).toEqual(['re_test_key']);
    const [email, options] = lastSend();
    expect(email.from).toBe('dbenger.com contact form <form@dbenger.com>');
    expect(email.to).toBe('domi@dbenger.com');
    expect(email.replyTo).toBe('jane@example.com');
    expect(email.subject).toBe('Measurement and attribution · Jane Doe');
    expect(options.idempotencyKey).toMatch(/^contact-[0-9a-f]{40}$/);
  });

  it('carries the name, the email, the topic and the message in the body, escaped in the HTML part', async () => {
    await post({ ...valid(), name: 'Jane <Doe>', message: 'Payback & <CPI>\nsecond line' });
    const [email] = lastSend();
    expect(email.text).toContain('Name:    Jane <Doe>');
    expect(email.text).toContain('Email:   jane@example.com');
    expect(email.text).toContain('Topic:   Measurement and attribution');
    expect(email.text).toContain('Message:\nPayback & <CPI>\nsecond line');
    expect(email.html).toContain('Jane &lt;Doe&gt;');
    expect(email.html).toContain('Payback &amp; &lt;CPI&gt;');
    expect(email.html).not.toContain('<CPI>');
    // nothing that changes between two sends of the same message, such as the time, is in the email
    expect(email.text).not.toMatch(/\d{1,2}:\d{2}/);
  });

  it('only the email is required: no topic reads "Message" in the subject, no name puts the address there', async () => {
    await post({ ...valid(), topic: undefined });
    expect(lastSend()[0].subject).toBe('Message · Jane Doe');
    expect(lastSend()[0].text).toContain('Topic:   none chosen');
    await post({ ...valid(), name: '' });
    expect(lastSend()[0].subject).toBe('Measurement and attribution · jane@example.com');
    expect(lastSend()[0].text).toContain('Name:    not given');
    const bare = await post({ email: 'jane@example.com' });
    expect(bare.status).toBe(200);
    expect(lastSend()[0].subject).toBe('Message · jane@example.com');
    expect(lastSend()[0].text).toContain('Message:\nno message');
  });

  it('sends a request at once: there is no minimum open time', async () => {
    const res = await post(valid());
    expect(res.status).toBe(200);
    expect(sendMock).toHaveBeenCalledTimes(1);
  });
});

describe('a retried message arrives once', () => {
  it('the same message has the same key and the same email, an edited one a new key', async () => {
    await post(valid());
    const first = lastSend();
    await post(valid(), '198.51.100.4');
    const retry = lastSend();
    await post({ ...valid(), message: 'A different project.' });
    const edited = lastSend();
    expect(retry[1].idempotencyKey).toBe(first[1].idempotencyKey);
    expect(retry[0]).toEqual(first[0]);
    expect(edited[1].idempotencyKey).not.toBe(first[1].idempotencyKey);
  });

  it('asks again with the same key while an earlier request is sending the same message, and answers sent once Resend accepts', async () => {
    vi.useFakeTimers();
    sendMock.mockResolvedValueOnce(CONFLICT);
    let settled = false;
    const pending = post(valid()).then((res) => {
      settled = true;
      return res;
    });
    await vi.advanceTimersByTimeAsync(999);
    // the conflict is never answered as sent: the route waits and asks again
    expect(settled).toBe(false);
    expect(sendMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(await pending).toMatchObject({ status: 200, body: { ok: true } });
    expect(sendMock).toHaveBeenCalledTimes(2);
    const [first, second] = sendMock.mock.calls as [Record<string, string>, { idempotencyKey: string }][];
    expect(second[1].idempotencyKey).toBe(first[1].idempotencyKey);
    expect(second[0]).toEqual(first[0]);
    // one message, one slot: two more go out, the fourth is refused
    vi.useRealTimers();
    for (let i = 0; i < 2; i++) expect((await post(valid())).status).toBe(200);
    expect((await post(valid())).status).toBe(429);
  });

  it('answers 504 and keeps the count when the same message is still being sent after 10 seconds', async () => {
    vi.useFakeTimers();
    sendMock.mockResolvedValue(CONFLICT);
    let settled = false;
    const pending = post(valid()).then((res) => {
      settled = true;
      return res;
    });
    await vi.advanceTimersByTimeAsync(9_999);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await pending).toMatchObject({ status: 504, body: { ok: false, kind: 'timeout' } });
    expect(sendMock.mock.calls.length).toBeGreaterThanOrEqual(10);
    const keys = new Set(sendMock.mock.calls.map(([, options]) => (options as { idempotencyKey: string }).idempotencyKey));
    expect(keys.size).toBe(1);
    vi.useRealTimers();
    sendMock.mockResolvedValue({ data: { id: 'email_1' }, error: null });
    for (let i = 0; i < 2; i++) expect((await post(valid())).status).toBe(200);
    expect((await post(valid())).status).toBe(429);
  });
});

describe('the honeypot', () => {
  it('answers a filled hidden field as sent, sends nothing and counts nothing', async () => {
    for (let i = 0; i < 4; i++) {
      const res = await post({ ...valid(), website: 'https://spam.example' });
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ ok: true });
    }
    expect(sendMock).not.toHaveBeenCalled();
    expect((await post(valid())).status).toBe(200);
  });
});

describe('what the route refuses', () => {
  it.each([
    ['a newline in the name', { name: 'Jane\nBcc: someone@example.com' }],
    ['a carriage return in the email', { email: 'jane@example.com\r\nBcc: someone@example.com' }],
    ['a line separator in the topic', { topic: 'Workshops\u2028Bcc' }],
    ['a tab in the name', { name: 'Jane\tDoe' }],
    ['no email', { email: '' }],
    ['a malformed email', { email: 'jane@example' }],
    ['a name over 200 characters', { name: 'x'.repeat(201) }],
    ['an email over 320 characters', { email: `${'x'.repeat(310)}@example.com` }],
    ['a topic over 80 characters', { topic: 'x'.repeat(81) }],
    ['a message over 5,000 characters', { message: 'x'.repeat(5001) }],
    ['a name that is not text', { name: 42 }],
  ])('refuses %s with 400 and sends nothing', async (_case, change) => {
    const res = await post({ ...valid(), ...change });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ ok: false, kind: 'invalid' });
    expect(sendMock).not.toHaveBeenCalled();
  });

  it('takes a message of exactly 5,000 characters, with its newlines', async () => {
    expect((await post({ ...valid(), message: `${'x'.repeat(4998)}\n\n` })).status).toBe(200);
  });

  it('refuses a body that is not JSON', async () => {
    expect((await post('name=Jane')).status).toBe(400);
  });

  it('takes a message of 5,000 four-byte characters, and refuses a body past 64 KB unread', async () => {
    expect((await post({ ...valid(), message: '\u{1F600}'.repeat(2500) })).status).toBe(200);
    const huge = await post({ ...valid(), message: 'x'.repeat(70 * 1024) });
    expect(huge).toMatchObject({ status: 400, body: { ok: false, kind: 'invalid' } });
    expect(sendMock).toHaveBeenCalledTimes(1);
  });

  it('answers 503 unavailable, sends nothing and counts nothing when no key is set', async () => {
    vi.stubEnv('RESEND_API_KEY', '');
    for (let i = 0; i < 4; i++) expect(await post(valid())).toMatchObject({ status: 503, body: { ok: false, kind: 'unavailable' } });
    expect(sendMock).not.toHaveBeenCalled();
    vi.stubEnv('RESEND_API_KEY', 're_test_key');
    for (let i = 0; i < 3; i++) expect((await post(valid())).status).toBe(200);
  });
});

describe('three messages an hour per visitor', () => {
  it('refuses a fourth message within the hour with Retry-After, and takes one again after it', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-27T10:00:00Z'));
    for (let i = 0; i < 3; i++) expect((await post(valid())).status).toBe(200);
    vi.setSystemTime(new Date('2026-11-27T10:59:00Z'));
    const fourth = await post(valid());
    expect(fourth.status).toBe(429);
    expect(fourth.body).toEqual({ ok: false, kind: 'busy', retryAfter: 60 });
    expect(fourth.headers.get('Retry-After')).toBe('60');
    expect(sendMock).toHaveBeenCalledTimes(3);
    // another visitor is not affected
    expect((await post(valid(), '198.51.100.4')).status).toBe(200);
    vi.setSystemTime(new Date('2026-11-27T11:00:01Z'));
    expect((await post(valid())).status).toBe(200);
  });

  it('does not count a request it refuses', async () => {
    for (let i = 0; i < 4; i++) expect((await post({ ...valid(), email: 'nope' })).status).toBe(400);
    for (let i = 0; i < 3; i++) expect((await post(valid())).status).toBe(200);
    expect((await post(valid())).status).toBe(429);
  });

  it('gives the count back when Resend refuses the send with a 4xx, so a refusal never locks the visitor out', async () => {
    sendMock.mockResolvedValue({ data: null, error: { name: 'validation_error', statusCode: 422, message: 'refused' } });
    for (let i = 0; i < 3; i++) expect(await post(valid())).toMatchObject({ status: 502, body: { ok: false, kind: 'failed' } });
    sendMock.mockResolvedValueOnce({ data: null, error: { name: 'rate_limit_exceeded', statusCode: 429, message: 'slow down' } });
    expect((await post(valid())).status).toBe(502);
    sendMock.mockResolvedValue({ data: { id: 'email_1' }, error: null });
    for (let i = 0; i < 3; i++) expect((await post(valid())).status).toBe(200);
    expect((await post(valid())).status).toBe(429);
  });

  it.each([
    ['a 5xx', () => sendMock.mockResolvedValueOnce({ data: null, error: { name: 'internal_server_error', statusCode: 500, message: 'down' } })],
    // the SDK answers a network failure with an error that has no status
    ['an error with no status', () => sendMock.mockResolvedValueOnce({ data: null, error: { name: 'application_error', statusCode: null, message: 'Unable to fetch data.' } })],
    ['a thrown error', () => sendMock.mockRejectedValueOnce(new TypeError('fetch failed'))],
  ])('answers 502 and keeps the count after %s, since the email may still have gone out', async (_case, fail) => {
    fail();
    expect(await post(valid())).toMatchObject({ status: 502, body: { ok: false, kind: 'failed' } });
    for (let i = 0; i < 2; i++) expect((await post(valid())).status).toBe(200);
    expect((await post(valid())).status).toBe(429);
  });

  it('answers 504 when Resend does not answer in 10 seconds, and keeps the count', async () => {
    vi.useFakeTimers();
    for (let i = 0; i < 3; i++) {
      sendMock.mockReturnValueOnce(new Promise(() => {}));
      const pending = post(valid());
      await vi.advanceTimersByTimeAsync(9_999);
      expect(sendMock).toHaveBeenCalledTimes(i + 1);
      await vi.advanceTimersByTimeAsync(2);
      expect(await pending).toMatchObject({ status: 504, body: { ok: false, kind: 'timeout' } });
    }
    vi.useRealTimers();
    // the three timed-out sends may still land, so a fourth inside the hour is refused
    const fourth = await post(valid());
    expect(fourth).toMatchObject({ status: 429, body: { ok: false, kind: 'busy' } });
    expect(sendMock).toHaveBeenCalledTimes(3);
  });
});
