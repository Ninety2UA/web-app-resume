// The drafter inside the Contact message field, as a pure state machine: the island renders whatever these
// transitions say. States: rest (under three words), ready (the control shown), drafting (the field inert), drafted
// (the draft in the field, Undo), failed (the notes back, the failure hint).
import { describe, expect, it } from 'vitest';
import {
  drafterReducer,
  hintOf,
  initialDrafter,
  announcementOf,
  answerEvent,
  type DrafterEvent,
  type DrafterState,
} from '../src/components/contact/drafter-machine';
import { splitAnswer } from '../src/lib/ai/errors';

const NOTES = 'audit of our iOS SKAdNetwork setup,  free next month?\n';
const DRAFT = "Hi Dominik,\n\nWe'd like an audit of our iOS SKAdNetwork setup. Would you have time next month?\n\nBest regards,\nJane Doe";
const CASUAL = "Hey Dominik,\n\nCould you look at our SKAdNetwork setup next month?\n\nBest regards,\nJane Doe";
const END = '\u001E';

const run = (events: DrafterEvent[], from: DrafterState = initialDrafter()) => events.reduce(drafterReducer, from);

/** Notes typed, Draft pressed with the Measurement chip and the name Jane Doe. */
const drafting = () =>
  run([{ type: 'edit', text: NOTES }, { type: 'draft', topic: 'Measurement and attribution', name: 'Jane Doe' }]);

describe('typing notes', () => {
  it('rests under three words and shows the control from the third word on', () => {
    expect(run([{ type: 'edit', text: 'audit of' }]).phase).toBe('rest');
    expect(run([{ type: 'edit', text: 'audit of our' }]).phase).toBe('ready');
    expect(run([{ type: 'edit', text: 'audit of our' }, { type: 'edit', text: 'audit of ' }]).phase).toBe('rest');
  });

  it('ignores a press on Draft before the third word', () => {
    const state = run([{ type: 'edit', text: 'audit of' }]);
    expect(drafterReducer(state, { type: 'draft' })).toBe(state);
  });
});

describe('drafting', () => {
  it('captures the notes, the tone, the chosen topic and the name when Draft is pressed', () => {
    const state = drafting();
    expect(state.phase).toBe('drafting');
    expect(state.request).toEqual({
      notes: NOTES,
      tone: 'professional',
      topic: 'Measurement and attribution',
      name: 'Jane Doe',
    });
  });

  it('with no topic chosen and no name, the request carries neither, so the draft gets no placeholder', () => {
    const state = run([{ type: 'edit', text: NOTES }, { type: 'draft', topic: null, name: '   ' }]);
    expect(state.request).toEqual({ notes: NOTES, tone: 'professional' });
    expect(JSON.stringify(state.request)).not.toMatch(/topic|name/);
  });

  it('keeps the field inert: typing and a tone change while drafting change nothing', () => {
    const state = drafting();
    expect(drafterReducer(state, { type: 'edit', text: 'something else' })).toBe(state);
    expect(drafterReducer(state, { type: 'tone', tone: 'direct' })).toBe(state);
  });

  it('lands the draft in the field when the answer completes, with the drafted hint', () => {
    const state = drafting();
    const done = run([{ type: 'received', seq: state.seq, text: 'Hi Dominik,' }, { type: 'complete', seq: state.seq, text: DRAFT }], state);
    expect(done.phase).toBe('drafted');
    expect(done.text).toBe(DRAFT);
    expect(hintOf(done)).toBe('drafted');
  });

  it('ignores an answer for a request that is no longer the current one', () => {
    const state = drafting();
    expect(drafterReducer(state, { type: 'complete', seq: state.seq - 1, text: DRAFT })).toBe(state);
  });
});

describe('a failed draft puts the notes back exactly as typed', () => {
  it.each(['failed', 'timeout'] as const)('a %s answer restores the notes and shows the failure hint', (kind) => {
    const state = drafting();
    const failed = run([{ type: 'received', seq: state.seq, text: "Hi Dominik,\n\nWe'd" }, { type: 'fail', seq: state.seq, kind }], state);
    expect(failed.phase).toBe('failed');
    expect(failed.text).toBe(NOTES);
    expect(hintOf(failed)).toBe('failed');
    expect(announcementOf(failed)).toBe('failed');
  });

  it('a stream cut at the token limit, with part of the draft already shown, restores the notes instead of "Draft ready"', () => {
    const state = drafting();
    const wire = `Hi Dominik,\n\nWe'd like an audit of our iOS${END}{"ok":false,"kind":"failed"}`;
    const partial = drafterReducer(state, { type: 'received', seq: state.seq, text: wire.slice(0, 20) });
    expect(partial.streamed).toBe(wire.slice(0, 20));
    const after = drafterReducer(partial, answerEvent(state.seq, splitAnswer(wire)));
    expect(after.phase).toBe('failed');
    expect(after.text).toBe(NOTES);
    expect(announcementOf(after)).not.toBe('ready');
  });

  it('a stream that closes without its end event is a failure too', () => {
    const state = drafting();
    expect(answerEvent(state.seq, splitAnswer("Hi Dominik,\n\nWe'd like"))).toEqual({ type: 'fail', seq: state.seq, kind: 'failed' });
  });

  it('a stream that ends with the completion event completes with the text before it', () => {
    expect(answerEvent(4, splitAnswer(`${DRAFT}${END}{"ok":true}`))).toEqual({ type: 'complete', seq: 4, text: DRAFT });
  });

  it('typing after a failure brings the control back with the rest hint', () => {
    const state = drafting();
    const failed = drafterReducer(state, { type: 'fail', seq: state.seq, kind: 'failed' });
    const typed = drafterReducer(failed, { type: 'edit', text: `${NOTES} please` });
    expect(typed.phase).toBe('ready');
    expect(hintOf(typed)).toBe('rest');
  });
});

describe('tone and Undo', () => {
  const drafted = () => {
    const state = drafting();
    return drafterReducer(state, { type: 'complete', seq: state.seq, text: DRAFT });
  };

  it('a new tone on an untouched draft drafts again from the notes; Undo then puts the notes back', () => {
    const state = drafterReducer(drafted(), { type: 'tone', tone: 'casual', topic: 'Measurement and attribution', name: 'Jane Doe' });
    expect(state.phase).toBe('drafting');
    expect(state.request).toEqual({ notes: NOTES, tone: 'casual', topic: 'Measurement and attribution', name: 'Jane Doe' });
    const again = drafterReducer(state, { type: 'complete', seq: state.seq, text: CASUAL });
    const undone = drafterReducer(again, { type: 'undo' });
    expect(undone.text).toBe(NOTES);
    expect(undone.phase).toBe('ready');
  });

  it('a new tone on an edited draft drafts again from the notes; Undo returns the edited draft, then the notes', () => {
    const edited = `${DRAFT}\nP.S. We launch in March.`;
    const state = drafterReducer(drafterReducer(drafted(), { type: 'edit', text: edited }), { type: 'tone', tone: 'casual' });
    expect(state.phase).toBe('drafting');
    expect(state.request?.notes).toBe(NOTES);
    expect(state.request?.tone).toBe('casual');
    const again = drafterReducer(state, { type: 'complete', seq: state.seq, text: CASUAL });
    expect(again.text).toBe(CASUAL);

    const first = drafterReducer(again, { type: 'undo' });
    expect(first.phase).toBe('drafted');
    expect(first.text).toBe(edited);
    const second = drafterReducer(first, { type: 'undo' });
    expect(second.text).toBe(NOTES);
    expect(second.phase).toBe('ready');
  });

  it('keeps Undo while the field has text and rests once the field is emptied', () => {
    const state = drafterReducer(drafted(), { type: 'edit', text: 'Hi Dominik' });
    expect(state.phase).toBe('drafted');
    const emptied = drafterReducer(state, { type: 'edit', text: '' });
    expect(emptied.phase).toBe('rest');
    expect(drafterReducer(emptied, { type: 'undo' })).toBe(emptied);
  });

  it('choosing the tone already set does not draft again', () => {
    const state = drafted();
    expect(drafterReducer(state, { type: 'tone', tone: 'professional' })).toBe(state);
  });

  it('a failed tone change on an edited draft keeps the edited draft, its tone and Undo, with the failure hint', () => {
    const edited = `${DRAFT}\nP.S. We launch in March.`;
    const before = drafterReducer(drafted(), { type: 'edit', text: edited });
    const redraft = drafterReducer(before, { type: 'tone', tone: 'casual' });
    const failed = run([{ type: 'received', seq: redraft.seq, text: 'Hey Dominik,' }, { type: 'fail', seq: redraft.seq, kind: 'timeout' }], redraft);
    expect(failed.phase).toBe('drafted');
    expect(failed.text).toBe(edited);
    expect(failed.tone).toBe('professional');
    expect(failed.undo).toEqual(before.undo);
    expect(failed.streamed).toBe('');
    expect(hintOf(failed)).toBe('failed');
    expect(announcementOf(failed)).toBe('failed');

    // Undo still goes back to the notes, and the edit still counts as an edit for the next tone change
    const undone = drafterReducer(failed, { type: 'undo' });
    expect(undone.text).toBe(NOTES);
    expect(hintOf(undone)).toBe('rest');
    const again = drafterReducer(failed, { type: 'tone', tone: 'casual' });
    expect(again.phase).toBe('drafting');
    expect(again.undo).toEqual([NOTES, edited]);
  });

  it('a failed tone change on an untouched draft keeps that draft, and the next edit clears the failure hint', () => {
    const redraft = drafterReducer(drafted(), { type: 'tone', tone: 'direct' });
    const failed = drafterReducer(redraft, { type: 'fail', seq: redraft.seq, kind: 'failed' });
    expect(failed.text).toBe(DRAFT);
    expect(failed.undo).toEqual([NOTES]);
    expect(hintOf(failed)).toBe('failed');
    const typed = drafterReducer(failed, { type: 'edit', text: `${DRAFT} Thanks.` });
    expect(typed.phase).toBe('drafted');
    expect(hintOf(typed)).toBe('drafted');
  });

  it('a tone chosen before drafting is the tone of the first draft', () => {
    const state = run([{ type: 'tone', tone: 'direct' }, { type: 'edit', text: NOTES }, { type: 'draft' }]);
    expect(state.request?.tone).toBe('direct');
  });
});

describe('what the live region says', () => {
  it('announces "Drafting your message" while drafting and then "Draft ready"', () => {
    const state = drafting();
    expect(announcementOf(initialDrafter())).toBeNull();
    expect(announcementOf(state)).toBe('drafting');
    expect(announcementOf(drafterReducer(state, { type: 'complete', seq: state.seq, text: DRAFT }))).toBe('ready');
  });

  it('after a failed redraft, an edit or an Undo step falls quiet: no "Draft ready" that no answer brought', () => {
    // a redraft of an edited draft lands, so Undo holds two steps; the next redraft fails
    const state = drafting();
    const drafted = drafterReducer(state, { type: 'complete', seq: state.seq, text: DRAFT });
    const edited = `${DRAFT}\nP.S. We launch in March.`;
    const first = drafterReducer(drafted, { type: 'edit', text: edited });
    const redraft = drafterReducer(first, { type: 'tone', tone: 'casual' });
    const landed = drafterReducer(redraft, { type: 'complete', seq: redraft.seq, text: `Hey Dominik,\n\n${DRAFT}` });
    expect(landed.undo).toEqual([NOTES, edited]);
    expect(announcementOf(landed)).toBe('ready');
    const again = drafterReducer(landed, { type: 'tone', tone: 'direct' });
    const failed = drafterReducer(again, { type: 'fail', seq: again.seq, kind: 'failed' });
    expect(announcementOf(failed)).toBe('failed');
    expect(announcementOf(drafterReducer(failed, { type: 'edit', text: `${failed.text} Thanks.` }))).toBeNull();
    const undone = drafterReducer(failed, { type: 'undo' });
    expect([undone.phase, undone.text]).toEqual(['drafted', edited]);
    expect(announcementOf(undone)).toBeNull();
  });

  it('an edit typed back to the text that landed stays quiet: "Draft ready" is said once per answer', () => {
    const state = drafting();
    const drafted = drafterReducer(state, { type: 'complete', seq: state.seq, text: DRAFT });
    expect(announcementOf(drafted)).toBe('ready');
    const typed = drafterReducer(drafted, { type: 'edit', text: `${DRAFT}!` });
    expect(announcementOf(typed)).toBeNull();
    const back = drafterReducer(typed, { type: 'edit', text: DRAFT });
    expect(back.text).toBe(back.landed);
    expect(announcementOf(back)).toBeNull();
    // and after a failed redraft, typed and deleted back again
    const again = drafterReducer(back, { type: 'tone', tone: 'casual' });
    const failed = drafterReducer(again, { type: 'fail', seq: again.seq, kind: 'failed' });
    expect(announcementOf(failed)).toBe('failed');
    const edited = drafterReducer(failed, { type: 'edit', text: `${failed.text}!` });
    expect(announcementOf(drafterReducer(edited, { type: 'edit', text: failed.text }))).toBeNull();
    // the next answer that lands is said again
    const redraft = drafterReducer(edited, { type: 'tone', tone: 'direct' });
    expect(announcementOf(drafterReducer(redraft, { type: 'complete', seq: redraft.seq, text: `Hi Dominik,\n\n${DRAFT}` }))).toBe('ready');
  });
});

describe('another message after a send (ruling 235)', () => {
  it('clear empties the field to rest and keeps the tone the visitor chose', () => {
    const drafted = run([{ type: 'tone', tone: 'casual' }, { type: 'edit', text: NOTES }, { type: 'draft', topic: null, name: '' }]);
    const done = run([{ type: 'complete', seq: drafted.seq, text: CASUAL }], drafted);
    const cleared = drafterReducer(done, { type: 'clear' });
    expect(cleared.phase).toBe('rest');
    expect(cleared.text).toBe('');
    expect(cleared.undo).toEqual([]);
    expect(cleared.tone).toBe('casual');
    expect(hintOf(cleared)).toBe(hintOf(initialDrafter()));
  });

  it('an answer for a request before the clear does not land in the new message', () => {
    const state = drafting();
    const cleared = drafterReducer(state, { type: 'clear' });
    expect(cleared.seq).toBeGreaterThan(state.seq);
    expect(drafterReducer(cleared, { type: 'complete', seq: state.seq, text: DRAFT })).toBe(cleared);
  });
});
