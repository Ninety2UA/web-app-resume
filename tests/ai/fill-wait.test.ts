// The busy lines name the limiter's wait; a one-second wait must not read "1 seconds".
import { describe, expect, it } from 'vitest';
import { fillWait } from '../../src/lib/ai/errors';
import { home } from '../../src/content/home';
import { contact } from '../../src/content/contact';

describe('fillWait', () => {
  it('says "1 second" for a one-second wait and "<n> seconds" otherwise, in the Ask and Agenda busy lines', () => {
    expect(fillWait(home.ask.states.busy, 1)).toBe('Too many questions right now. Try again in 1 second.');
    expect(fillWait(home.ask.states.busy, 30)).toBe('Too many questions right now. Try again in 30 seconds.');
    const agendaBusy = contact.states.agenda.busy;
    expect(fillWait(agendaBusy, 1)).toMatch(/Try again in 1 second\.$/);
    expect(fillWait(agendaBusy, 12)).toMatch(/Try again in 12 seconds\.$/);
  });

  it('fills a bare {n} when the line has no "seconds" after it', () => {
    expect(fillWait('Wait {n}.', 5)).toBe('Wait 5.');
  });
});
