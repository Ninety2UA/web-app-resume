/**
 * The drafter inside the Contact message field (design D3), as a pure state machine. The island renders what these
 * transitions say and carries out the requests they hold; nothing here touches the page or the network.
 *
 *   rest      under three words: the bar shows the rest hint on a wide field, no control
 *   ready     three words or more: the tone and "Draft my message" control is shown
 *   drafting  Draft was pressed (or a new tone chosen on a draft): the field and the tone menu are inert
 *   drafted   the draft is in the field, editable, with Undo and the drafted hint
 *   failed    the first draft failed: the notes are back exactly as typed, with the failure hint, the control as in
 *             ready
 *
 * The notes the drafts are written from are captured at the first press and kept through every redraft. A new tone on
 * a draft drafts again from those notes; when the visitor had edited the draft, Undo first returns the edited draft,
 * then the notes. A redraft that fails puts the field, its tone and Undo back as they were when it started (the
 * edited draft too), drafted again with the failure hint (ruling 106b: a failure keeps what the visitor typed). Undo
 * stays while the field has text; an emptied field rests.
 */
import type { FailureKind, StreamEnd } from '../../lib/ai/errors';

export type Tone = 'professional' | 'casual' | 'direct';
export const TONES: readonly Tone[] = ['professional', 'casual', 'direct'];

export type DrafterPhase = 'rest' | 'ready' | 'drafting' | 'drafted' | 'failed';

/** What the drafter route is asked for. topic and name are left out when there is none. */
export interface DraftRequest {
  notes: string;
  tone: Tone;
  topic?: string;
  name?: string;
}

export interface DrafterState {
  phase: DrafterPhase;
  /** What the Message field holds. While drafting it keeps the text that was there, under the streamed draft. */
  text: string;
  tone: Tone;
  /** The notes the drafts are written from, captured when Draft is pressed. */
  notes: string;
  /** The draft as it landed, to tell an edited draft from an untouched one. */
  landed: string;
  /** Where Undo goes, the next step last: the notes, then (after a redraft of an edited draft) the edited draft. */
  undo: string[];
  /** The draft text received so far for the request being written. */
  streamed: string;
  /** The request being written, or the last one. */
  request: DraftRequest | null;
  /** Numbers the requests; an answer for any other request is ignored. */
  seq: number;
  /** While a redraft is written: the field, its tone and Undo as they were when it started, for a failure to restore. */
  before: Pick<DrafterState, 'text' | 'tone' | 'landed' | 'undo'> | null;
  /** The last redraft failed: the field is drafted again as before, with the failure hint until the next change. */
  failed: boolean;
  /** A draft has just landed and the field holds it untouched since: what "Draft ready" stands on. Any change after
   * the landing ends it, a change typed back to the landed text included, so the region never says it twice for one
   * answer, nor after a failed redraft. */
  fresh: boolean;
}

/** The chip and the Name field at the moment of the press; empty or blank counts as none. */
interface Captured {
  topic?: string | null;
  name?: string | null;
}

export type DrafterEvent =
  | { type: 'edit'; text: string }
  | ({ type: 'draft' } & Captured)
  | ({ type: 'tone'; tone: Tone } & Captured)
  | { type: 'received'; seq: number; text: string }
  | { type: 'complete'; seq: number; text: string }
  | { type: 'fail'; seq: number; kind: FailureKind | 'offline' }
  | { type: 'undo' }
  /** The field emptied for another message after a send (ruling 235). */
  | { type: 'clear' };

export const MIN_WORDS = 3;

export function wordCount(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

const restingPhase = (text: string): DrafterPhase => (wordCount(text) >= MIN_WORDS ? 'ready' : 'rest');

export function initialDrafter(): DrafterState {
  return {
    phase: 'rest',
    text: '',
    tone: 'professional',
    notes: '',
    landed: '',
    undo: [],
    streamed: '',
    request: null,
    seq: 0,
    before: null,
    failed: false,
    fresh: false,
  };
}

function requestFor(notes: string, tone: Tone, { topic, name }: Captured): DraftRequest {
  const request: DraftRequest = { notes, tone };
  const chip = topic?.trim();
  const sender = name?.trim();
  if (chip) request.topic = chip;
  if (sender) request.name = sender;
  return request;
}

function startDraft(
  state: DrafterState,
  notes: string,
  tone: Tone,
  captured: Captured,
  undo: string[],
  before: DrafterState['before'],
): DrafterState {
  return {
    ...state,
    phase: 'drafting',
    tone,
    notes,
    undo,
    streamed: '',
    request: requestFor(notes, tone, captured),
    seq: state.seq + 1,
    before,
    failed: false,
    fresh: false,
  };
}

export function drafterReducer(state: DrafterState, event: DrafterEvent): DrafterState {
  switch (event.type) {
    case 'edit': {
      if (state.phase === 'drafting') return state;
      if (state.phase === 'drafted') {
        if (!event.text.trim()) return { ...state, phase: 'rest', text: event.text, undo: [], landed: '', failed: false, fresh: false };
        return { ...state, text: event.text, failed: false, fresh: false };
      }
      return { ...state, phase: restingPhase(event.text), text: event.text };
    }
    case 'draft': {
      if ((state.phase !== 'ready' && state.phase !== 'failed') || wordCount(state.text) < MIN_WORDS) return state;
      return startDraft(state, state.text, state.tone, event, [state.text], null);
    }
    case 'tone': {
      if (state.phase === 'drafting' || event.tone === state.tone) return state;
      if (state.phase !== 'drafted') return { ...state, tone: event.tone };
      const edited = state.text !== state.landed;
      const { text, tone, landed, undo } = state;
      return startDraft(state, state.notes, event.tone, event, edited ? [state.notes, state.text] : [state.notes], {
        text,
        tone,
        landed,
        undo,
      });
    }
    case 'received': {
      if (state.phase !== 'drafting' || event.seq !== state.seq) return state;
      return { ...state, streamed: event.text };
    }
    case 'complete': {
      if (state.phase !== 'drafting' || event.seq !== state.seq) return state;
      return { ...state, phase: 'drafted', text: event.text, landed: event.text, streamed: '', before: null, fresh: true };
    }
    case 'fail': {
      if (state.phase !== 'drafting' || event.seq !== state.seq) return state;
      // a redraft puts back the draft it was asked over; a first draft puts back the notes
      if (state.before) return { ...state, ...state.before, phase: 'drafted', streamed: '', before: null, failed: true, fresh: false };
      return { ...state, phase: 'failed', text: state.notes, landed: '', undo: [], streamed: '', fresh: false };
    }
    case 'undo': {
      if (state.phase !== 'drafted' || state.undo.length === 0) return state;
      const undo = state.undo.slice(0, -1);
      const text = state.undo[state.undo.length - 1];
      if (undo.length > 0) return { ...state, text, undo, failed: false, fresh: false };
      return { ...state, phase: restingPhase(text), text, undo, landed: '', failed: false, fresh: false };
    }
    case 'clear':
      // an empty field at rest, the tone the visitor chose kept; the request count runs on, so nothing answered for
      // the last message lands in the new one
      return { ...initialDrafter(), tone: state.tone, seq: state.seq + 1 };
  }
}

/**
 * The event a finished answer means (readAnswer in src/lib/ai/errors.ts): a completion with its text, or a failure.
 * An answer that closed without its end event failed.
 */
export function answerEvent(seq: number, { text, end }: { text: string; end: StreamEnd | null }): DrafterEvent {
  if (end?.ok) return { type: 'complete', seq, text };
  return { type: 'fail', seq, kind: end?.kind ?? 'failed' };
}

/** Which hint the field shows: the rest hint (also while drafting), the drafted hint, or the failure hint. */
export function hintOf(state: DrafterState): 'rest' | 'drafted' | 'failed' {
  if (state.phase === 'failed' || state.failed) return 'failed';
  if (state.phase === 'drafted') return 'drafted';
  return 'rest';
}

/** What the polite live region says in this state, if anything. "Draft ready" stands only from a landing until the
 * next change: once the visitor edits the draft (even back to the text that landed), or Undo steps back (after a
 * failed redraft too), the region falls quiet rather than say a draft is ready that no answer brought. */
export function announcementOf(state: DrafterState): 'drafting' | 'ready' | 'failed' | null {
  if (state.phase === 'drafting') return 'drafting';
  if (state.phase === 'failed' || state.failed) return 'failed';
  if (state.phase === 'drafted' && state.fresh) return 'ready';
  return null;
}
