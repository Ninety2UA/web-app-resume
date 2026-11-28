// The Contact island hydrated the way the page hydrates it: the server HTML first, the visitor typing into those
// fields before React arrives (on a phone the island hydrates when it comes into view), then Astro's own React client
// calling hydrateRoot. What was typed stays in every field and is what the island works with: the drafter, Send and
// the Agenda Builder read it.
import { act, cleanup } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
// the client the site's build hydrates React islands with (@astrojs/react)
import astroReactClient from '@astrojs/react/client.js';
import ContactIsland from '../src/components/contact/ContactIsland';

const NAME = 'Jane Doe';
const EMAIL = 'jane@example.com';
const NOTES = 'sample notes typed before download';
const GOAL = 'Migrating our reporting to BigQuery.';

const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
let island: HTMLElement;

beforeEach(() => {
  fetchMock.mockReset();
  // no answer ever comes: these tests read what each call carried
  fetchMock.mockReturnValue(new Promise<Response>(() => {}));
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  // the server HTML inside an astro-island, as the prerendered page ships it
  island = document.createElement('astro-island');
  island.setAttribute('ssr', '');
  island.innerHTML = renderToString(<ContactIsland />);
  document.body.append(island);
});

afterEach(() => {
  // Astro unmounts its React root on this event
  act(() => void island.dispatchEvent(new Event('astro:unmount')));
  island.remove();
  cleanup();
  vi.unstubAllGlobals();
});

const $ = <T extends Element>(selector: string) => island.querySelector(selector) as T;
const fields = () => ({
  name: $<HTMLInputElement>('#contact-name'),
  email: $<HTMLInputElement>('#contact-email'),
  message: $<HTMLTextAreaElement>('#contact-message'),
  goal: $<HTMLTextAreaElement>('textarea[name="goal"]'),
});

/** What a visitor's typing does to a field before any script runs: its value changes and input fires. */
function type(field: HTMLInputElement | HTMLTextAreaElement, text: string) {
  field.focus();
  field.value = text;
  field.dispatchEvent(new Event('input', { bubbles: true }));
}

/** Astro's React client hydrates the island (hydrateRoot in a transition), then every effect and re-render runs. */
async function hydrate() {
  await act(async () => {
    astroReactClient(island)(ContactIsland, {}, {}, { client: 'visible' });
  });
  await act(async () => {});
}

const posted = (url: string) => {
  const call = fetchMock.mock.calls.find(([to]) => to === url);
  return call ? JSON.parse(String(call[1].body)) : undefined;
};

describe('typing before the island hydrates', () => {
  it('keeps the name, the email, the message and the agenda goal through hydration', async () => {
    const before = fields();
    type(before.name, NAME);
    type(before.email, EMAIL);
    type(before.message, NOTES);
    type(before.goal, GOAL);

    await hydrate();
    // hydration adopts the server's elements, so these are the very fields the visitor typed into
    const after = fields();
    expect(after.message).toBe(before.message);
    expect(island.querySelector('.contact-send button')?.getAttribute('type')).toBe('submit');
    expect([after.name.value, after.email.value, after.message.value, after.goal.value]).toEqual([NAME, EMAIL, NOTES, GOAL]);
  });

  it('hands what was typed to the drafter, to Send and to the Agenda Builder', async () => {
    const f = fields();
    type(f.name, NAME);
    type(f.email, EMAIL);
    type(f.message, NOTES);
    type(f.goal, GOAL);
    await hydrate();

    // the notes are five words, so the drafter shows its control as for notes typed after hydration
    expect($<HTMLElement>('.drafter').dataset.phase).toBe('ready');
    await act(async () => $<HTMLButtonElement>('.drafter__action').click());
    expect(posted('/api/ai/outreach-drafter')).toEqual({ notes: NOTES, tone: 'professional', name: NAME });

    await act(async () => $<HTMLButtonElement>('.agenda__button').click());
    expect(posted('/api/ai/agenda-builder')).toEqual({ goal: GOAL });
  });

  it('sends the name, the email and the message typed before hydration', async () => {
    const f = fields();
    type(f.name, NAME);
    type(f.email, EMAIL);
    type(f.message, NOTES);
    await hydrate();

    await act(async () => $<HTMLFormElement>('#send-a-message form').requestSubmit());
    expect(posted('/api/contact')).toEqual({ name: NAME, email: EMAIL, message: NOTES, website: '' });
  });

  it('leaves untouched fields empty and the drafter at rest', async () => {
    await hydrate();
    const f = fields();
    expect([f.name.value, f.email.value, f.message.value, f.goal.value]).toEqual(['', '', '', '']);
    expect($<HTMLElement>('.drafter').dataset.phase).toBe('rest');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
