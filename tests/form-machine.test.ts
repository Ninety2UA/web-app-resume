// The two forms on Contact as pure state machines: "Send a Message" (the fields, the check, the send and the receipt)
// and "Build a Call Agenda" (the goal, the working state, the result or the failure line). The island renders what
// these transitions say.
import { describe, expect, it } from 'vitest';
import {
  agendaReducer,
  formReducer,
  initialAgenda,
  initialForm,
  type FormEvent,
  type FormState,
} from '../src/components/contact/form-machine';

const run = (events: FormEvent[], from: FormState = initialForm()) => events.reduce(formReducer, from);
const MESSAGE = "Hi Dominik,\n\nWe'd like an audit of our iOS SKAdNetwork setup.\n\nBest regards,\nJane Doe";

const filled = () =>
  run([
    { type: 'name', value: 'Jane Doe' },
    { type: 'email', value: 'jane@example.com' },
    { type: 'topic', topic: 'Measurement and attribution' },
  ]);

describe('the topic chips', () => {
  it('start with none chosen, take one at a time, and a second press on the chosen chip clears it', () => {
    expect(initialForm().values.topic).toBeNull();
    const one = run([{ type: 'topic', topic: 'Workshops' }, { type: 'topic', topic: 'Other' }]);
    expect(one.values.topic).toBe('Other');
    expect(formReducer(one, { type: 'topic', topic: 'Other' }).values.topic).toBeNull();
  });
});

describe('the check before sending', () => {
  it.each([
    ['', 'emailEmpty'],
    ['   ', 'emailEmpty'],
    ['jane@example', 'emailMalformed'],
    ['jane example.com', 'emailMalformed'],
  ] as const)('an email of "%s" shows the %s line, sends nothing and asks for focus on the email field', (email, line) => {
    const state = run([{ type: 'email', value: email }, { type: 'submit', message: MESSAGE, drafting: false }]);
    expect(state.error).toBe(line);
    expect(state.phase).toBe('editing');
    expect(state.payload).toBeNull();
    expect(state.focus).toBe('email');
  });

  it('only Email is required: no name, no topic and no message still send', () => {
    const state = run([{ type: 'email', value: 'jane@example.com' }, { type: 'submit', message: '', drafting: false }]);
    expect(state.phase).toBe('sending');
    expect(state.payload).toEqual({ name: '', email: 'jane@example.com', message: '' });
  });

  it('clears the email line once the address is fixed', () => {
    const state = run([{ type: 'email', value: 'jane@' }, { type: 'submit', message: MESSAGE, drafting: false }]);
    expect(state.error).toBe('emailMalformed');
    expect(formReducer(state, { type: 'email', value: 'jane@exam' }).error).toBe('emailMalformed');
    expect(formReducer(state, { type: 'email', value: 'jane@example.com' }).error).toBeNull();
  });
});

describe('sending', () => {
  it('sends the name, the trimmed email, the chosen topic and the message', () => {
    const state = formReducer(filled(), { type: 'submit', message: MESSAGE, drafting: false });
    expect(state.phase).toBe('sending');
    expect(state.payload).toEqual({
      name: 'Jane Doe',
      email: 'jane@example.com',
      topic: 'Measurement and attribution',
      message: MESSAGE,
    });
  });

  it('ignores a second press on Send while sending', () => {
    const state = formReducer(filled(), { type: 'submit', message: MESSAGE, drafting: false });
    expect(formReducer(state, { type: 'submit', message: MESSAGE, drafting: false })).toBe(state);
  });

  it('ignores Send while a draft is writing', () => {
    const state = filled();
    expect(formReducer(state, { type: 'submit', message: MESSAGE, drafting: true })).toBe(state);
  });

  it('a refused or timed-out send shows the failure line and keeps every field', () => {
    const sending = formReducer(filled(), { type: 'submit', message: MESSAGE, drafting: false });
    const failed = formReducer(sending, { type: 'failed', seq: sending.seq });
    expect(failed.phase).toBe('failed');
    expect(failed.values).toEqual({ name: 'Jane Doe', email: 'jane@example.com', topic: 'Measurement and attribution' });
    // a retry sends the same message again
    const retry = formReducer(failed, { type: 'submit', message: MESSAGE, drafting: false });
    expect(retry.phase).toBe('sending');
    expect(retry.payload).toEqual(sending.payload);
  });

  it('holds the fields still while sending, so the receipt reads back what went out, and a failure hands them back', () => {
    const sending = formReducer(filled(), { type: 'submit', message: MESSAGE, drafting: false });
    const edits: FormEvent[] = [
      { type: 'name', value: 'Jane Smith' },
      { type: 'email', value: 'jane.smith@example.com' },
      { type: 'topic', topic: 'Workshops' },
    ];
    expect(run(edits, sending)).toBe(sending);
    const sent = formReducer(run(edits, sending), { type: 'sent', seq: sending.seq });
    expect(sent.receipt?.email).toBe('jane@example.com');
    const failed = formReducer(run(edits, sending), { type: 'failed', seq: sending.seq });
    expect(failed.values).toEqual({ name: 'Jane Doe', email: 'jane@example.com', topic: 'Measurement and attribution' });
    expect(formReducer(failed, { type: 'email', value: 'jane.smith@example.com' }).values.email).toBe('jane.smith@example.com');
  });

  it('a sent message closes the fields into the receipt with the read-back, and asks for focus on its heading', () => {
    const sending = formReducer(filled(), { type: 'submit', message: MESSAGE, drafting: false });
    const sent = formReducer(sending, { type: 'sent', seq: sending.seq });
    expect(sent.phase).toBe('sent');
    expect(sent.receipt).toEqual({
      name: 'Jane Doe',
      email: 'jane@example.com',
      topic: 'Measurement and attribution',
      message: MESSAGE,
    });
    expect(sent.focus).toBe('receipt');
    expect(formReducer(sent, { type: 'focused' }).focus).toBeNull();
  });

  it('ignores the answer to a send that is no longer the current one', () => {
    const sending = formReducer(filled(), { type: 'submit', message: MESSAGE, drafting: false });
    expect(formReducer(sending, { type: 'sent', seq: sending.seq + 1 })).toBe(sending);
  });
});

describe('another message after a send (ruling 235)', () => {
  const sentForm = () => {
    const sending = formReducer(filled(), { type: 'submit', message: MESSAGE, drafting: false });
    return run([{ type: 'sent', seq: sending.seq }, { type: 'focused' }], sending);
  };

  it('"Write another message" brings the fields back with the name and email kept, no topic, and focus on Message', () => {
    const again = formReducer(sentForm(), { type: 'again' });
    expect(again.phase).toBe('editing');
    expect(again.values).toEqual({ name: 'Jane Doe', email: 'jane@example.com', topic: null });
    expect(again.receipt).toBeNull();
    expect(again.payload).toBeNull();
    expect(again.error).toBeNull();
    expect(again.focus).toBe('message');
    expect(formReducer(again, { type: 'focused' }).focus).toBeNull();
  });

  it('the second message sends like the first, and a late answer to the first changes nothing', () => {
    const sent = sentForm();
    const again = formReducer(sent, { type: 'again' });
    expect(formReducer(again, { type: 'sent', seq: sent.seq })).toBe(again);
    const second = run([{ type: 'topic', topic: 'Other' }, { type: 'submit', message: 'A second note', drafting: false }], again);
    expect(second.phase).toBe('sending');
    expect(second.seq).toBeGreaterThan(sent.seq);
    expect(second.payload).toMatchObject({ email: 'jane@example.com', topic: 'Other', message: 'A second note' });
  });

  it('is ignored anywhere but on the receipt', () => {
    const editing = filled();
    expect(formReducer(editing, { type: 'again' })).toBe(editing);
    const sending = formReducer(editing, { type: 'submit', message: MESSAGE, drafting: false });
    expect(formReducer(sending, { type: 'again' })).toBe(sending);
  });
});

describe('the Agenda Builder', () => {
  const GOAL = 'I want to discuss migrating our App Campaign reporting to BigQuery.';
  const ITEMS = [
    { label: 'Minutes 0 to 10', text: 'Where the reporting lives today.' },
    { label: 'Minutes 10 to 20', text: 'What BigQuery changes.' },
  ];
  const working = () => agendaReducer(agendaReducer(initialAgenda(), { type: 'goal', value: GOAL }), { type: 'generate' });

  it('works from the press, and a second press while working is ignored', () => {
    const state = working();
    expect(state.phase).toBe('working');
    expect(state.request).toEqual({ goal: GOAL });
    expect(agendaReducer(state, { type: 'generate' })).toBe(state);
  });

  it('ignores a press with no goal and asks for focus on the goal field', () => {
    const state = agendaReducer(initialAgenda(), { type: 'generate' });
    expect(state.phase).toBe('idle');
    expect(state.request).toBeNull();
    expect(state.focus).toBe('goal');
  });

  it('shows the items, and a new result replaces the old one', () => {
    const first = agendaReducer(working(), { type: 'result', seq: 1, items: ITEMS });
    expect(first.phase).toBe('done');
    expect(first.items).toEqual(ITEMS);
    const again = agendaReducer(first, { type: 'generate' });
    const second = agendaReducer(again, { type: 'result', seq: again.seq, items: [ITEMS[1]] });
    expect(second.items).toEqual([ITEMS[1]]);
  });

  it.each(['failed', 'timeout', 'busy', 'offline', 'unavailable'] as const)(
    'a %s answer shows its line and keeps the goal in the field',
    (kind) => {
      const state = agendaReducer(working(), { type: 'fail', seq: 1, kind, retryAfter: kind === 'busy' ? 12 : undefined });
      expect(state.phase).toBe('failed');
      expect(state.failure).toEqual({ kind, retryAfter: kind === 'busy' ? 12 : undefined });
      expect(state.goal).toBe(GOAL);
      expect(state.items).toBeNull();
    },
  );
});
