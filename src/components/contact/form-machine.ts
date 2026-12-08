/**
 * The two forms on Contact as pure state machines, rendered by the island: "Send a Message" (the fields, the check,
 * the send and the receipt) and "Build a Call Agenda" (the goal, the working state, the result or its failure line).
 * Nothing here touches the page or the network. The Message field's text belongs to the drafter machine and comes in
 * with the press on Send.
 *
 * The length caps and the email check are shared with the contact route, so the browser never sends what the route
 * would refuse.
 */

/** The route refuses anything longer; the fields stop typing at the same lengths. */
export const MAX_LENGTH = { name: 200, email: 320, topic: 80, message: 5000 } as const;

/** Something, an @, something, a dot, something: the same check runs in the contact route. */
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** The body of a POST to /api/contact. topic is left out when no chip is chosen. */
export interface ContactPayload {
  name: string;
  email: string;
  topic?: string;
  message: string;
}

export type EmailError = 'emailEmpty' | 'emailMalformed';

export interface FormState {
  /**
   * editing until the first send; while sending the fields hold still (the payload is what goes out, and the receipt
   * reads it back); failed keeps the fields and shows the failure line until the next send
   */
  phase: 'editing' | 'sending' | 'sent' | 'failed';
  values: { name: string; email: string; topic: string | null };
  error: EmailError | null;
  /** What is being sent (or was sent last). */
  payload: ContactPayload | null;
  /** The read-back under "Message sent.". */
  receipt: { name: string; email: string; topic: string | null; message: string } | null;
  /** A focus move the island carries out once, then reports with "focused". */
  focus: 'email' | 'receipt' | 'message' | null;
  /** Numbers the sends; an answer for any other send is ignored. */
  seq: number;
}

export type FormEvent =
  | { type: 'name'; value: string }
  | { type: 'email'; value: string }
  | { type: 'topic'; topic: string }
  | { type: 'submit'; message: string; drafting: boolean }
  | { type: 'sent'; seq: number }
  | { type: 'failed'; seq: number }
  /** "Write another message" on the receipt (ruling 235). */
  | { type: 'again' }
  | { type: 'focused' };

export function initialForm(): FormState {
  return {
    phase: 'editing',
    values: { name: '', email: '', topic: null },
    error: null,
    payload: null,
    receipt: null,
    focus: null,
    seq: 0,
  };
}

export function checkEmail(value: string): EmailError | null {
  const email = value.trim();
  if (!email) return 'emailEmpty';
  return EMAIL_PATTERN.test(email) ? null : 'emailMalformed';
}

/** The events that change a field: none of them lands while a send is out or after it went through. */
const FIELD_EVENTS: ReadonlySet<FormEvent['type']> = new Set(['name', 'email', 'topic']);

export function formReducer(state: FormState, event: FormEvent): FormState {
  if (state.phase === 'sent' && event.type !== 'focused' && event.type !== 'again') return state;
  if (state.phase === 'sending' && FIELD_EVENTS.has(event.type)) return state;
  switch (event.type) {
    case 'name':
      return { ...state, values: { ...state.values, name: event.value } };
    case 'email': {
      // a line already shown stays until the address passes the check, so it never flips while typing
      const error = state.error && checkEmail(event.value) === null ? null : state.error;
      return { ...state, values: { ...state.values, email: event.value }, error };
    }
    case 'topic': {
      const topic = state.values.topic === event.topic ? null : event.topic;
      return { ...state, values: { ...state.values, topic } };
    }
    case 'submit': {
      if (state.phase === 'sending' || event.drafting) return state;
      const error = checkEmail(state.values.email);
      if (error) return { ...state, error, focus: 'email' };
      const payload: ContactPayload = {
        name: state.values.name.trim(),
        email: state.values.email.trim(),
        message: event.message.trim(),
      };
      if (state.values.topic) payload.topic = state.values.topic;
      return { ...state, phase: 'sending', error: null, payload, seq: state.seq + 1 };
    }
    case 'sent': {
      if (state.phase !== 'sending' || event.seq !== state.seq || !state.payload) return state;
      const { name, email, topic, message } = state.payload;
      return { ...state, phase: 'sent', receipt: { name, email, topic: topic ?? null, message }, focus: 'receipt' };
    }
    case 'failed': {
      if (state.phase !== 'sending' || event.seq !== state.seq) return state;
      return { ...state, phase: 'failed' };
    }
    case 'again': {
      // the fields come back for another message from the same person: name and email stay, the topic and the
      // message start empty, and focus goes to the Message field. The send count runs on, so a late answer to the
      // last send changes nothing
      if (state.phase !== 'sent') return state;
      return {
        ...initialForm(),
        values: { name: state.values.name, email: state.values.email, topic: null },
        seq: state.seq,
        focus: 'message',
      };
    }
    case 'focused':
      return state.focus === null ? state : { ...state, focus: null };
  }
}

/* ---------- Build a Call Agenda ---------- */

export interface AgendaItem {
  label: string;
  text: string;
}

/** The answers that have their own line: the route's failure kinds, plus the browser being offline. */
export type AgendaFailureKind = 'failed' | 'timeout' | 'busy' | 'offline' | 'unavailable';

export interface AgendaState {
  phase: 'idle' | 'working' | 'done' | 'failed';
  /** The goal field; it keeps its text through every answer. */
  goal: string;
  /** The latest agenda; a new result replaces it, a failure line takes its place. */
  items: AgendaItem[] | null;
  failure: { kind: AgendaFailureKind; retryAfter?: number } | null;
  request: { goal: string } | null;
  focus: 'goal' | null;
  seq: number;
}

export type AgendaEvent =
  | { type: 'goal'; value: string }
  /** `goal`: the goal as it stood at the press, for a press made before the island hydrated (contact.astro) */
  | { type: 'generate'; goal?: string }
  | { type: 'result'; seq: number; items: AgendaItem[] }
  | { type: 'fail'; seq: number; kind: AgendaFailureKind; retryAfter?: number }
  | { type: 'focused' };

export function initialAgenda(): AgendaState {
  return { phase: 'idle', goal: '', items: null, failure: null, request: null, focus: null, seq: 0 };
}

export function agendaReducer(state: AgendaState, event: AgendaEvent): AgendaState {
  switch (event.type) {
    case 'goal':
      return { ...state, goal: event.value };
    case 'generate': {
      if (state.phase === 'working') return state;
      const goal = (event.goal ?? state.goal).trim();
      if (!goal) return { ...state, focus: 'goal' };
      return { ...state, phase: 'working', failure: null, request: { goal }, seq: state.seq + 1 };
    }
    case 'result': {
      if (state.phase !== 'working' || event.seq !== state.seq) return state;
      return { ...state, phase: 'done', items: event.items };
    }
    case 'fail': {
      if (state.phase !== 'working' || event.seq !== state.seq) return state;
      return { ...state, phase: 'failed', items: null, failure: { kind: event.kind, retryAfter: event.retryAfter } };
    }
    case 'focused':
      return state.focus === null ? state : { ...state, focus: null };
  }
}
