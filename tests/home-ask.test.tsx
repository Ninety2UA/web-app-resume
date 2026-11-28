// Ask on Home, the React island, in jsdom with fetch stubbed: no test reaches the route or Gemini. Each stub answers
// the way /api/ai/experience-qa does (src/lib/ai/errors.ts): an HTTP error with a JSON body before any answer text,
// or 200 text/plain chunks closed by one end event after U+001E.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Ask from '../src/components/home/Ask';
import { home } from '../src/content/home';
import { CLIENT_TIMEOUT_MS } from '../src/lib/ai/errors';

const COPY = home.ask;
const END = '\u001E';
const COMPLETE = `${END}{"ok":true}`;

// the state lines as the page kit drafts them, written out here so no expectation is read from the code under test
const WORKING = 'Checking my resume…';
const FAILED = "Couldn't answer that just now. Your question is still here.";
const TIMEOUT = 'That took too long. Your question is still here, so try again.';
const OFFLINE = "You're offline. Reconnect and try again.";
const UNAVAILABLE = "The AI isn't available right now. Try again later, or email domi@dbenger.com.";

const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** A 200 answer whose body arrives in one piece. */
const answer = (body: string) =>
  new Response(body, { status: 200, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });

/** An HTTP error as the route sends it. */
const failure = (status: number, body: object) => Response.json(body, { status });

/** A 200 answer whose body the test writes chunk by chunk. */
function liveAnswer() {
  const encoder = new TextEncoder();
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start: (c) => void (controller = c) });
  return {
    response: new Response(body, { status: 200, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }),
    push: (text: string) => controller.enqueue(encoder.encode(text)),
    close: () => controller.close(),
  };
}

/** Lets the island read what the stub has sent and render it. */
const settle = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 0))));

function setup() {
  const view = render(<Ask copy={COPY} />);
  const field = screen.getByRole('textbox', { name: 'Ask about my experience' }) as HTMLInputElement;
  const askButton = screen.getByRole('button', { name: 'Ask' });
  const status = screen.getByRole('status');
  const answerArea = view.container.querySelector('[data-ask-answer]') as HTMLElement;
  const chip = (question: string) => screen.getByRole('button', { name: question });
  const sentQuestions = () => fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init.body)).question);
  return { ...view, field, askButton, status, answerArea, chip, sentQuestions };
}

describe('sending a question', () => {
  it('a chip fills the field and sends that question at once', async () => {
    fetchMock.mockReturnValue(new Promise(() => {}));
    const { field, chip, sentQuestions } = setup();
    fireEvent.click(chip('What did you do at Google?'));
    expect(field.value).toBe('What did you do at Google?');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/ai/experience-qa');
    expect(init.method).toBe('POST');
    expect(sentQuestions()).toEqual(['What did you do at Google?']);
  });

  it('submitting the field (Enter) sends what was typed', async () => {
    fetchMock.mockReturnValue(new Promise(() => {}));
    const { field, sentQuestions } = setup();
    fireEvent.change(field, { target: { value: 'Which teams did you lead at Google?' } });
    fireEvent.submit(field.form!);
    expect(sentQuestions()).toEqual(['Which teams did you lead at Google?']);
  });

  it('a second send while one is pending is ignored: chip, Ask button and Enter alike', async () => {
    fetchMock.mockReturnValue(new Promise(() => {}));
    const { field, askButton, chip, sentQuestions } = setup();
    fireEvent.click(chip('Which AI agents have you shipped?'));
    fireEvent.click(askButton);
    fireEvent.click(chip('Can you help with app measurement?'));
    fireEvent.submit(field.form!);
    expect(sentQuestions()).toEqual(['Which AI agents have you shipped?']);
    expect(field.value).toBe('Which AI agents have you shipped?');
  });

  it('an empty field sends nothing', async () => {
    const { field } = setup();
    fireEvent.change(field, { target: { value: '   ' } });
    fireEvent.submit(field.form!);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('the working state', () => {
  it('shows from the click to the first text, announced once in a polite live region', async () => {
    const stream = liveAnswer();
    fetchMock.mockResolvedValue(stream.response);
    const { askButton, status, answerArea, chip } = setup();
    expect(status.getAttribute('aria-live')).toBe('polite');
    const announced: string[] = [];
    new MutationObserver(() => announced.push(status.textContent ?? '')).observe(status, {
      childList: true,
      characterData: true,
      subtree: true,
    });

    fireEvent.click(chip('What did you do at Google?'));
    // from the click: the staircase climbs in the button, and the line shows where the answer will go
    expect(askButton.dataset.state).toBe('working');
    expect(askButton.getAttribute('aria-disabled')).toBe('true');
    expect(askButton.querySelector('[data-ask-mark]')).not.toBeNull();
    expect(answerArea.textContent).toContain(WORKING);
    await settle();
    expect(status.textContent).toBe(WORKING);
    expect(askButton.dataset.state).toBe('working');

    stream.push('Dominik built a BI platform');
    await settle();
    expect(askButton.dataset.state).not.toBe('working');
    expect(answerArea.textContent).toContain('Dominik built a BI platform');
    expect(answerArea.textContent).not.toContain(WORKING);
    // still answering: another send stays ignored until the stream ends
    expect(askButton.getAttribute('aria-disabled')).toBe('true');
    expect(announced.filter((text) => text === WORKING)).toHaveLength(1);

    stream.push(` for 3,000 people.${COMPLETE}`);
    stream.close();
    await settle();
    expect(askButton.getAttribute('aria-disabled')).toBe('false');
    expect(announced.filter((text) => text === WORKING)).toHaveLength(1);
  });
});

describe('when Ask cannot answer, the question stays in the field', () => {
  it.each([
    ['502 failed', () => failure(502, { ok: false, kind: 'failed' }), FAILED],
    ['504 timeout', () => failure(504, { ok: false, kind: 'timeout' }), TIMEOUT],
    ['503 unavailable', () => failure(503, { ok: false, kind: 'unavailable' }), UNAVAILABLE],
    [
      '429 busy with seconds',
      () => failure(429, { ok: false, kind: 'busy', retryAfter: 30 }),
      'Too many questions right now. Try again in 30 seconds.',
    ],
    ['429 busy without seconds', () => failure(429, { ok: false, kind: 'busy' }), 'Too many questions right now. Try again in a minute.'],
    ['400 invalid', () => failure(400, { ok: false, kind: 'invalid' }), FAILED],
  ])('%s shows its line', async (_name, respond, line) => {
    fetchMock.mockResolvedValue(respond());
    const { field, askButton, status, answerArea, chip } = setup();
    fireEvent.click(chip('What did you do at Google?'));
    await settle();
    expect(answerArea.textContent).toContain(line);
    expect(status.textContent).toBe(line);
    expect(field.value).toBe('What did you do at Google?');
    expect(askButton.dataset.state).not.toBe('working');
    expect(askButton.getAttribute('aria-disabled')).toBe('false');
  });

  it('offline: shows the offline line and sends nothing', async () => {
    vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
    const { field, status, answerArea, chip } = setup();
    fireEvent.click(chip('Can you help with app measurement?'));
    await settle();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(answerArea.textContent).toContain(OFFLINE);
    expect(status.textContent).toBe(OFFLINE);
    expect(field.value).toBe('Can you help with app measurement?');
  });

  it('a request the network drops shows the failure line', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    const { field, answerArea, chip } = setup();
    fireEvent.click(chip('What did you do at Google?'));
    await settle();
    expect(answerArea.textContent).toContain(FAILED);
    expect(field.value).toBe('What did you do at Google?');
  });

  it('a stream that ends without the completion event shows the failure line, not the partial answer', async () => {
    fetchMock.mockResolvedValue(answer('Dominik built a BI platform with 3,000'));
    const { field, answerArea, chip } = setup();
    fireEvent.click(chip('What did you do at Google?'));
    await settle();
    expect(answerArea.textContent).toContain(FAILED);
    expect(answerArea.textContent).not.toContain('Dominik built');
    expect(answerArea.textContent).not.toContain(COPY.window.example.source);
    expect(field.value).toBe('What did you do at Google?');
  });

  it('a stream that ends on its timeout event shows the timeout line, not the partial answer', async () => {
    fetchMock.mockResolvedValue(answer(`Dominik built a BI platform${END}{"ok":false,"kind":"timeout"}`));
    const { answerArea, chip } = setup();
    fireEvent.click(chip('What did you do at Google?'));
    await settle();
    expect(answerArea.textContent).toContain(TIMEOUT);
    expect(answerArea.textContent).not.toContain('Dominik built');
  });

  it('a stream that stalls after its first words ends in the timeout line at the browser deadline, and the next question goes out', async () => {
    vi.useFakeTimers();
    try {
      const stream = liveAnswer();
      fetchMock.mockResolvedValueOnce(stream.response);
      const { field, askButton, answerArea, chip, sentQuestions } = setup();
      fireEvent.click(chip('What did you do at Google?'));
      stream.push('Dominik built a BI platform');
      await act(async () => void (await vi.advanceTimersByTimeAsync(0)));
      expect(answerArea.textContent).toContain('Dominik built a BI platform');
      expect(fetchMock.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);

      await act(async () => void (await vi.advanceTimersByTimeAsync(CLIENT_TIMEOUT_MS - 1)));
      expect(askButton.getAttribute('aria-disabled')).toBe('true');
      await act(async () => void (await vi.advanceTimersByTimeAsync(1)));
      expect(answerArea.textContent).toContain(TIMEOUT);
      expect(answerArea.textContent).not.toContain('Dominik built');
      expect(field.value).toBe('What did you do at Google?');
      expect(askButton.getAttribute('aria-disabled')).toBe('false');
      expect(fetchMock.mock.calls[0][1].signal?.aborted).toBe(true);

      fetchMock.mockReturnValueOnce(new Promise(() => {}));
      fireEvent.click(chip('Which AI agents have you shipped?'));
      expect(sentQuestions()).toEqual(['What did you do at Google?', 'Which AI agents have you shipped?']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('a busy answer without a wait in its body reads the Retry-After header', async () => {
    fetchMock.mockResolvedValue(Response.json({ ok: false, kind: 'busy' }, { status: 429, headers: { 'Retry-After': '1' } }));
    const { answerArea, chip } = setup();
    fireEvent.click(chip('What did you do at Google?'));
    await settle();
    expect(answerArea.textContent).toContain('Too many questions right now. Try again in 1 second.');
  });

  it('after a failure the next question goes out', async () => {
    fetchMock.mockResolvedValueOnce(failure(502, { ok: false, kind: 'failed' }));
    fetchMock.mockReturnValueOnce(new Promise(() => {}));
    const { chip, sentQuestions } = setup();
    fireEvent.click(chip('What did you do at Google?'));
    await settle();
    fireEvent.click(chip('Which AI agents have you shipped?'));
    expect(sentQuestions()).toEqual(['What did you do at Google?', 'Which AI agents have you shipped?']);
  });
});

describe('the answer', () => {
  it('replaces the example and its tag, and closes with the source line', async () => {
    const { answerArea, chip } = setup();
    expect(answerArea.textContent).toContain('Example');
    expect(answerArea.textContent).toContain('A BI platform with 3,000+ daily or weekly internal users');
    fetchMock.mockResolvedValue(answer(`He shipped Agent Blueprint and Agent Triforge.${COMPLETE}`));
    fireEvent.click(chip('Which AI agents have you shipped?'));
    await settle();
    expect(answerArea.textContent).toContain('He shipped Agent Blueprint and Agent Triforge.');
    expect(answerArea.textContent).not.toContain('Example');
    expect(answerArea.textContent).not.toContain('A BI platform with 3,000+ daily or weekly internal users');
    expect(answerArea.textContent).toContain('From my resume and the Experience page');
  });

  it('links only the allow-listed hosts and renders everything else as text', async () => {
    fetchMock.mockResolvedValue(
      answer(
        'See https://evil.example/login and agent-blueprint.dbenger.com, his code at github.com/Ninety2UA/agent-triforge, ' +
          `email domi@dbenger.com, or <img src=x onerror=alert(1)>.${COMPLETE}`,
      ),
    );
    const { answerArea, chip } = setup();
    fireEvent.click(chip('Which AI agents have you shipped?'));
    await settle();
    const links = [...answerArea.querySelectorAll('a')].map((a) => [a.textContent, a.getAttribute('href')]);
    expect(links).toEqual([
      ['agent-blueprint.dbenger.com', 'https://agent-blueprint.dbenger.com'],
      ['github.com/Ninety2UA/agent-triforge', 'https://github.com/Ninety2UA/agent-triforge'],
    ]);
    expect(answerArea.textContent).toContain('See https://evil.example/login and agent-blueprint.dbenger.com, his code');
    expect(answerArea.textContent).toContain('email domi@dbenger.com, or <img src=x onerror=alert(1)>.');
    expect(answerArea.querySelector('img')).toBeNull();
  });
});

describe('without JavaScript', () => {
  it('the form asks /experience by GET and the question never lands in the address', () => {
    document.body.innerHTML = renderToString(<Ask copy={COPY} />);
    const form = document.querySelector('form')!;
    expect(form.getAttribute('action')).toBe('/experience');
    expect(form.getAttribute('method')).toBe('get');
    const field = form.querySelector('input')!;
    expect(field.hasAttribute('name')).toBe(false);
    field.value = 'What did you do at Google?';
    const query = new URLSearchParams(new FormData(form) as unknown as Record<string, string>).toString();
    expect(query).toBe('');
  });
});
