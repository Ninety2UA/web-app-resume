// The Contact island in jsdom with fetch stubbed: no test reaches a route or Gemini. These cover what the pure machines
// cannot: the fields holding still while a send is out, and the one browser deadline over each AI call, which ends a
// body that stalls after its headers in the failed or timeout state with the visitor's text kept (ruling 106b).
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ContactIsland from '../src/components/contact/ContactIsland';
import { CLIENT_TIMEOUT_MS } from '../src/lib/ai/errors';

const NOTES = 'audit of our iOS SKAdNetwork setup, free next month?';
// the lines as the page kit drafts them, written out here so no expectation is read from the code under test
const SEND_FAILED = "That didn't go through. Try again, or email domi@dbenger.com.";
const AGENDA_TIMEOUT = 'That took too long. Your goal is still here, so try again.';
const DRAFT_FAILED = "Couldn't draft that just now. Your notes are still here.";

const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** A 200 answer whose body the test writes chunk by chunk, and may never close. */
function liveBody(contentType: string) {
  const encoder = new TextEncoder();
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start: (c) => void (controller = c) });
  return {
    response: new Response(body, { status: 200, headers: { 'Content-Type': contentType } }),
    push: (text: string) => controller.enqueue(encoder.encode(text)),
  };
}

/** Lets pending reads and renders run, moving the fake clock by `ms`. */
const advance = (ms = 0) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

function setup() {
  const view = render(<ContactIsland />);
  const $ = <T extends Element>(selector: string) => view.container.querySelector(selector) as T;
  return {
    ...view,
    name: $<HTMLInputElement>('#contact-name'),
    email: $<HTMLInputElement>('#contact-email'),
    message: $<HTMLTextAreaElement>('#contact-message'),
    chip: (label: string) => $<HTMLButtonElement>(`.contact-chip[data-label="${label}"]`),
    tone: () => $<HTMLButtonElement>('.drafter__tone'),
    draft: () => $<HTMLButtonElement>('.drafter__action'),
    send: () => $<HTMLButtonElement>('.contact-send button'),
    drafter: () => $<HTMLElement>('.drafter'),
    $,
  };
}

describe('while a send is out', () => {
  it('holds the fields, the chips and the drafter still, keeps every value, and hands them back on a failure', async () => {
    let answer!: (response: Response) => void;
    fetchMock.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const ui = setup();
    fireEvent.change(ui.name, { target: { value: 'Jane Doe' } });
    fireEvent.change(ui.email, { target: { value: 'jane@example.com' } });
    fireEvent.click(ui.chip('Workshops'));
    fireEvent.change(ui.message, { target: { value: NOTES } });
    fireEvent.submit(ui.send().form!);
    expect(ui.send().textContent).toBe('Sending…');

    expect(ui.name.readOnly).toBe(true);
    expect(ui.email.readOnly).toBe(true);
    expect(ui.message.readOnly).toBe(true);
    expect(ui.chip('Workshops').getAttribute('aria-disabled')).toBe('true');
    expect(ui.tone().getAttribute('aria-disabled')).toBe('true');
    expect(ui.draft().getAttribute('aria-disabled')).toBe('true');

    // nothing a visitor does now changes what is going out
    fireEvent.change(ui.email, { target: { value: 'jane.smith@example.com' } });
    fireEvent.change(ui.message, { target: { value: `${NOTES} And one more thing.` } });
    fireEvent.click(ui.chip('Other'));
    fireEvent.click(ui.draft());
    expect(ui.email.value).toBe('jane@example.com');
    expect(ui.message.value).toBe(NOTES);
    expect(ui.chip('Workshops').getAttribute('aria-pressed')).toBe('true');
    expect(ui.chip('Other').getAttribute('aria-pressed')).toBe('false');
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(['/api/contact']);

    await act(async () => answer(Response.json({ ok: false, kind: 'failed' }, { status: 502 })));
    expect(ui.$('.contact-send__status')?.textContent).toBe(SEND_FAILED);
    expect([ui.name.value, ui.email.value, ui.message.value]).toEqual(['Jane Doe', 'jane@example.com', NOTES]);
    expect([ui.name.readOnly, ui.email.readOnly, ui.message.readOnly]).toEqual([false, false, false]);
    expect(ui.chip('Workshops').getAttribute('aria-disabled')).toBeNull();
    expect(ui.draft().getAttribute('aria-disabled')).toBeNull();
  });
});

describe('the small aids of ruling 235', () => {
  it('Email says "Required" beside its label for the eye, and only the field says it to assistive technology', () => {
    const ui = setup();
    const need = ui.$<HTMLElement>('.contact-field__need');
    expect(need.textContent).toBe('Required');
    expect(need.getAttribute('aria-hidden')).toBe('true');
    expect(need.closest('label')).toBeNull();
    expect(ui.$('label[for="contact-email"]')?.textContent).toBe('Email');
    expect(ui.email.getAttribute('aria-required')).toBe('true');
    expect(ui.name.getAttribute('aria-required')).toBeNull();
  });

  it('carries the line beside Send that points to email where the form cannot send', () => {
    const ui = setup();
    const line = ui.$<HTMLElement>('.contact-send .contact-send__fallback');
    expect(line.textContent).toBe('Sending needs JavaScript. Email me instead');
    expect(line.querySelector('a')?.getAttribute('href')).toBe('mailto:domi@dbenger.com');
  });

  it('"Write another message" on the receipt brings the form back with the name and email kept and focus on Message', async () => {
    fetchMock.mockResolvedValue(Response.json({ ok: true }));
    const ui = setup();
    fireEvent.change(ui.name, { target: { value: 'Jane Doe' } });
    fireEvent.change(ui.email, { target: { value: 'jane@example.com' } });
    fireEvent.click(ui.chip('Other'));
    fireEvent.change(ui.message, { target: { value: NOTES } });
    await act(async () => void fireEvent.submit(ui.send().form!));
    const again = ui.$<HTMLButtonElement>('.receipt__again button');
    expect(again.textContent).toBe('Write another message');
    // outside the receipt's status region, so it is not read out with the receipt
    expect(again.closest('[role="status"]')).toBeNull();

    fireEvent.click(again);
    expect(ui.$('.receipt')).toBeNull();
    const name = ui.$<HTMLInputElement>('#contact-name');
    const email = ui.$<HTMLInputElement>('#contact-email');
    const message = ui.$<HTMLTextAreaElement>('#contact-message');
    expect([name.value, email.value, message.value]).toEqual(['Jane Doe', 'jane@example.com', '']);
    expect(ui.chip('Other').getAttribute('aria-pressed')).toBe('false');
    expect(document.activeElement).toBe(message);

    fireEvent.change(message, { target: { value: 'A second note' } });
    await act(async () => void fireEvent.submit(ui.send().form!));
    expect(JSON.parse(String(fetchMock.mock.calls[1][1].body))).toMatchObject({ email: 'jane@example.com', message: 'A second note' });
    expect(ui.$('.receipt h3')?.textContent).toBe('Message sent.');
  });
});

describe('the browser deadline covers the whole answer', () => {
  it('a draft whose stream stalls after its first words fails at the deadline: the notes come back and Send works again', async () => {
    vi.useFakeTimers();
    const stream = liveBody('text/plain; charset=utf-8');
    fetchMock.mockResolvedValueOnce(stream.response);
    const ui = setup();
    fireEvent.change(ui.message, { target: { value: NOTES } });
    fireEvent.click(ui.draft());
    stream.push('Hi Dominik,\n\nWe');
    await advance();
    expect(ui.drafter().dataset.phase).toBe('drafting');
    expect(ui.send().getAttribute('aria-disabled')).toBe('true');

    await advance(CLIENT_TIMEOUT_MS - 1);
    expect(ui.drafter().dataset.phase).toBe('drafting');
    await advance(1);
    expect(ui.drafter().dataset.phase).toBe('failed');
    expect(ui.message.value).toBe(NOTES);
    expect(ui.message.readOnly).toBe(false);
    expect(ui.$('#contact-message-hint')?.textContent?.trim()).toBe(DRAFT_FAILED);
    expect(ui.send().getAttribute('aria-disabled')).toBeNull();
    expect(fetchMock.mock.calls[0][1].signal?.aborted).toBe(true);
  });

  it('an agenda whose JSON stalls after the headers shows the timeout line and keeps the goal', async () => {
    vi.useFakeTimers();
    const body = liveBody('application/json');
    fetchMock.mockResolvedValueOnce(body.response);
    const ui = setup();
    const goal = ui.$<HTMLTextAreaElement>('.agenda__goal');
    fireEvent.change(goal, { target: { value: 'Migrating our App Campaign reporting to BigQuery.' } });
    fireEvent.click(ui.$('.agenda__button'));
    body.push('{"items":[');
    await advance(CLIENT_TIMEOUT_MS);
    expect(ui.$('#agenda-result')?.textContent?.trim()).toBe(AGENDA_TIMEOUT);
    expect(goal.value).toBe('Migrating our App Campaign reporting to BigQuery.');
    expect(ui.$('.agenda__button').getAttribute('aria-disabled')).toBeNull();
  });

  it('an agenda refused as busy with no wait in its body reads the Retry-After header', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ ok: false, kind: 'busy' }, { status: 429, headers: { 'Retry-After': '12' } }));
    const ui = setup();
    fireEvent.change(ui.$('.agenda__goal'), { target: { value: 'Migrating our reporting.' } });
    fireEvent.click(ui.$('.agenda__button'));
    await act(async () => void (await new Promise((resolve) => setTimeout(resolve, 0))));
    expect(ui.$('#agenda-result')?.textContent?.trim()).toBe('Too many requests right now. Try again in 12 seconds.');
  });
});

describe("the Agenda Builder's working line", () => {
  const WORKING = 'Building your agenda…';

  it('is said by its own polite status region, there before the first press, while the busy result region says only the answer', async () => {
    // each call waits for the test to answer it
    let reply!: (response: Response) => void;
    fetchMock.mockImplementation(() => new Promise((resolve) => (reply = resolve)));
    const answer = (response: Response) =>
      act(async () => {
        reply(response);
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    const ui = setup();
    const status = ui.$<HTMLElement>('#call-agenda [role="status"]');
    const result = ui.$<HTMLElement>('#agenda-result');
    expect(status).not.toBeNull();
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toBe('');
    expect(result.contains(status)).toBe(false);
    const said: string[] = [];
    new MutationObserver(() => status.textContent && said.push(status.textContent)).observe(status, {
      childList: true,
      subtree: true,
      characterData: true,
    });

    fireEvent.change(ui.$('.agenda__goal'), { target: { value: 'Migrating our reporting.' } });
    fireEvent.click(ui.$('.agenda__button'));
    expect(status.textContent).toBe(WORKING);
    // the visible line stays where it was, out of the busy region's hearing
    expect(result.getAttribute('aria-busy')).toBe('true');
    expect(result.textContent).toBe(WORKING);
    expect(result.querySelector('.agenda__status')?.getAttribute('aria-hidden')).toBe('true');

    await answer(Response.json({ ok: false, kind: 'failed' }, { status: 502 }));
    expect(status.textContent).toBe('');
    expect(result.getAttribute('aria-busy')).toBe('false');
    expect(result.textContent?.trim()).toBe("Couldn't build that agenda just now. Your goal is still here.");
    expect(result.querySelector('[aria-hidden="true"]:not(.contact-marked__square)')).toBeNull();

    // a second try is said again, once
    fireEvent.click(ui.$('.agenda__button'));
    await answer(Response.json({ items: [{ label: 'Minutes 0 to 10', text: 'Where things stand.' }] }));
    expect(status.textContent).toBe('');
    expect(result.getAttribute('aria-busy')).toBe('false');
    expect(result.querySelector('.agenda__item')?.textContent).toBe('Minutes 0 to 10Where things stand.');
    expect(said).toEqual([WORKING, WORKING]);
  });
});
