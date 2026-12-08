/**
 * Contact's one React island (ruling 107a: React state does not cross islands): the "Send a Message" form with the
 * drafter inside its Message field (design D3), and "Build a Call Agenda". It renders what the three state machines
 * say (drafter-machine.ts, form-machine.ts) and carries out the requests they hold: the drafter's stream, the
 * agenda, the send.
 *
 * The page hydrates it when it comes into view, keeping what was typed into the fields before that; until then Send is
 * inactive (aria-disabled, and no submit button, so Enter in a field sends nothing either). Answers render as text
 * nodes only. Under the Message field, Generate Agenda and Send Message, one quiet line says where the text goes and
 * links the privacy policy.
 */
import { useEffect, useLayoutEffect, useReducer, useRef, useState, type KeyboardEvent, type RefObject, type SubmitEvent } from 'react';
import { contact, EMAIL_ME } from '../../content/contact';
import type { RichText } from '../../content/types';
import { clientCall, failureOf, fillWait, readAnswer, readJson, troubleOf } from '../../lib/ai/errors';
import { MAX_GOAL_CHARS } from '../../lib/ai/limits';
import { charsLeft, leftLine } from '../../lib/chars-left';
import { CHARS_LEFT } from '../../content/shell';
import { topicFromSlug } from '../../lib/contact-topics';
import { REDUCED } from '../../lib/media';
import { pauseWhileUnseen } from '../../scripts/pause-unseen';
import { announcementOf, answerEvent, drafterReducer, hintOf, initialDrafter, TONES, type DrafterEvent, type Tone } from './drafter-machine';
import {
  agendaReducer,
  formReducer,
  initialAgenda,
  initialForm,
  MAX_LENGTH,
  type AgendaFailureKind,
  type AgendaItem,
} from './form-machine';
import StairMark from './StairMark';

const { form: FORM, drafter: DRAFTER, agenda: AGENDA, states: STATES, honeypot: HONEYPOT, notices: NOTICES } = contact;

/**
 * The line under Send where scripts are off (ruling 235): the form sends only with scripts (ruling 233), so without
 * them the line under the inactive Send points to email. It is in the markup always and hidden by contact.css; this
 * style, inlined in a <noscript> by the page (its hash joins the page's policy), shows it. With scripts it never
 * shows, not even before the form hydrates.
 */
export const CONTACT_NOSCRIPT_CSS = '.contact-send__fallback{display:block}';

/** The streamed draft plays into the field at about this pace. */
const WORDS_PER_SECOND = 28;
/** The Message field grows with its text up to this height, then scrolls. */
const FIELD_MAX_PX = 320;

/** Sizes the Message field to its text, up to FIELD_MAX_PX; past that it scrolls. */
function fitField(field: HTMLTextAreaElement | null) {
  if (!field) return;
  const top = field.scrollTop;
  field.style.height = 'auto';
  const height = Math.min(field.scrollHeight, FIELD_MAX_PX);
  field.style.height = `${height}px`;
  field.style.overflowY = field.scrollHeight > FIELD_MAX_PX ? 'auto' : 'hidden';
  field.scrollTop = top;
}

const TONE_LABEL = Object.fromEntries(TONES.map((tone, i) => [tone, DRAFTER.tones[i]])) as Record<Tone, string>;

/* ---------- shared pieces ---------- */

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const query = window.matchMedia(REDUCED);
    const update = () => setReduced(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return reduced;
}

function RowHead({ id, title, mark }: { id: string; title: string; mark: 'gmail' | 'calendar' }) {
  return (
    <div className="contact-row__head">
      <h2 id={id}>{title}</h2>
      {/* the span carries the 4 px lift, so the drawing keeps its full 16 px (padding on the svg would shrink it) */}
      <span className="contact-row__mark">
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">
          <path d={mark === 'gmail' ? GMAIL : CALENDAR} fill="currentColor" />
        </svg>
      </span>
    </div>
  );
}

/** A line with the 8 px ink square before it: an error, the failure hint, a failure line. */
function MarkedLine({ id, text, className = '' }: { id?: string; text: string; className?: string }) {
  return (
    <p id={id} className={`contact-marked ${className}`}>
      <span className="contact-marked__square" aria-hidden="true" />
      <span>{text}</span>
    </p>
  );
}

/* ---------- the drafter's streamed draft ---------- */

/** The draft split into words and the spaces between them, so a prefix keeps its line breaks. */
const tokensOf = (text: string) => text.split(/(\s+)/).filter(Boolean);
const wordsOf = (text: string) => tokensOf(text).filter((t) => !/^\s+$/.test(t)).length;

/** How many words of `source` are shown: they arrive at WORDS_PER_SECOND from the first one, never ahead of the text.
 * The reveal runs only while `box` is on screen and the tab is shown (ruling 111b, as every motion piece), so a draft
 * asked for and scrolled away from is still unread when the visitor comes back. */
function usePlayback(source: string, active: boolean, box: RefObject<HTMLElement | null>): number {
  const [shown, setShown] = useState(0);
  const elapsed = useRef(0);
  const total = wordsOf(source);
  useEffect(() => {
    if (!active) {
      elapsed.current = 0;
      setShown(0);
    }
  }, [active]);
  useEffect(() => {
    if (!active || total === 0) return;
    let frame = 0;
    let last: number | null = null;
    let seen = typeof IntersectionObserver !== 'function';
    const tick = (now: number) => {
      frame = 0;
      if (!seen || document.hidden) {
        last = null;
        return;
      }
      if (last !== null) elapsed.current += now - last;
      last = now;
      const due = Math.floor((elapsed.current / 1000) * WORDS_PER_SECOND) + 1;
      setShown(Math.min(due, total));
      if (due < total) frame = requestAnimationFrame(tick);
    };
    const run = () => {
      if (!frame) frame = requestAnimationFrame(tick);
    };
    const el = box.current;
    const observer =
      el && typeof IntersectionObserver === 'function'
        ? new IntersectionObserver((entries) => {
            seen = entries[entries.length - 1].isIntersecting;
            if (seen) run();
          })
        : null;
    if (el) observer?.observe(el);
    const onShow = () => !document.hidden && run();
    document.addEventListener('visibilitychange', onShow);
    run();
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      document.removeEventListener('visibilitychange', onShow);
    };
  }, [active, total]);
  return Math.min(shown, total);
}

function StreamedDraft({ text, words }: { text: string; words: number }) {
  const tokens = tokensOf(text);
  let count = 0;
  let end = 0;
  while (end < tokens.length && count < words) {
    if (!/^\s+$/.test(tokens[end])) count++;
    end++;
  }
  const before = tokens.slice(0, end - 1).join('');
  const last = tokens[end - 1] ?? '';
  return (
    <div className="drafter__stream" aria-hidden="true">
      <div className="drafter__stream-text">
        {before}
        <span key={end} className="drafter__word">
          {last}
        </span>
      </div>
    </div>
  );
}

/* ---------- the tone menu (a menu button with a native popover) ---------- */

function ToneMenu({ tone, inert, onChoose }: { tone: Tone; inert: boolean; onChoose: (tone: Tone) => void }) {
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const menuId = 'contact-tone-menu';

  useEffect(() => {
    const list = menu.current;
    if (!list) return;
    const onToggle = (event: Event) => {
      const isOpen = (event as ToggleEvent).newState === 'open';
      setOpen(isOpen);
      if (isOpen) {
        list.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
      } else if (!document.activeElement || document.activeElement === document.body || list.contains(document.activeElement)) {
        button.current?.focus();
      }
    };
    /* The button is the menu's popover invoker (popovertarget), so the browser opens and closes it, by mouse, touch
       and keyboard, and a press on the button never counts as a press outside the open menu: a second press closes
       it however long it is held, and a press dragged off the button changes nothing. It is placed in the frame
       that first draws it, measured open, before that frame is painted. */
    const onBeforeToggle = (event: Event) => {
      if ((event as ToggleEvent).newState === 'open') requestAnimationFrame(place);
    };
    // the open menu follows its button when the page scrolls or the window resizes
    const follow = () => list.matches(':popover-open') && place();
    list.addEventListener('beforetoggle', onBeforeToggle);
    list.addEventListener('toggle', onToggle);
    window.addEventListener('scroll', follow, { passive: true });
    window.addEventListener('resize', follow);
    return () => {
      list.removeEventListener('beforetoggle', onBeforeToggle);
      list.removeEventListener('toggle', onToggle);
      window.removeEventListener('scroll', follow);
      window.removeEventListener('resize', follow);
    };
  }, []);

  /** Under the tone half, its left edge on the unit's edge; over it when the screen has no room below and more room
   * above (the bar can sit at the foot of a phone's screen), and never past the screen's right edge. Measured open. */
  function place() {
    const list = menu.current;
    const anchor = button.current;
    if (!list || !anchor) return;
    const rect = anchor.getBoundingClientRect();
    const height = list.offsetHeight;
    const below = window.innerHeight - rect.bottom - 4;
    const above = rect.top - 4;
    const up = height > below && above > below;
    // and never off the screen: a menu whose button has scrolled away stays in sight, so the option keys reach a
    // visible option
    const top = up ? above - height : rect.bottom + 4;
    list.style.top = `${Math.max(0, Math.min(top, window.innerHeight - height))}px`;
    list.style.left = `${Math.max(0, Math.min(rect.left - 1, window.innerWidth - list.offsetWidth))}px`;
  }


  const onMenuKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const items = [...(menu.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? [])];
    const at = items.indexOf(document.activeElement as HTMLElement);
    const go = (i: number) => items[(i + items.length) % items.length]?.focus();
    if (event.key === 'ArrowDown') go(at + 1);
    else if (event.key === 'ArrowUp') go(at - 1);
    else if (event.key === 'Home') go(0);
    else if (event.key === 'End') go(items.length - 1);
    else if (event.key === 'Tab') {
      // Tab leaves the menu as it would leave its button: the menu closes and focus moves on from the button, to
      // "Draft my message" forward or the Message field back (the default action, so no preventDefault)
      menu.current?.hidePopover();
      button.current?.focus();
      return;
    } else return;
    event.preventDefault();
  };

  return (
    <>
      <button
        ref={button}
        type="button"
        className="drafter__tone"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={DRAFTER.screenReader.toneMenuCurrent.replace('{tone}', TONE_LABEL[tone])}
        aria-disabled={inert || undefined}
        popoverTarget={inert ? undefined : menuId}
      >
        <span>{TONE_LABEL[tone]}</span>
        <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true" focusable="false">
          <path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <div ref={menu} id={menuId} className="drafter__menu" popover="auto" role="menu" aria-label={DRAFTER.screenReader.toneMenu} onKeyDown={onMenuKey}>
        {TONES.map((option) => (
          <button
            key={option}
            type="button"
            role="menuitemradio"
            aria-checked={option === tone}
            tabIndex={-1}
            onClick={() => {
              menu.current?.hidePopover();
              onChoose(option);
            }}
          >
            {TONE_LABEL[option]}
          </button>
        ))}
      </div>
    </>
  );
}

/* ---------- the island ---------- */

export default function ContactIsland() {
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  const reduced = useReducedMotion();

  const [drafter, dispatchDrafter] = useReducer(drafterReducer, undefined, initialDrafter);
  const [form, dispatchForm] = useReducer(formReducer, undefined, initialForm);
  const [agenda, dispatchAgenda] = useReducer(agendaReducer, undefined, initialAgenda);
  // the line under the goal near its 500 characters (ruling 132b)
  const goalLeft = charsLeft(agenda.goal.length, MAX_GOAL_CHARS);

  /* the one-topic prefill an agent or a link opens the form with: /contact?topic=<slug> chooses that chip once, when
     the island mounts (it hydrates when it comes into view); an unknown or missing slug chooses nothing */
  const prefilled = useRef(false);
  // set before this effect runs (layout effects run first): the visitor chose or cleared a chip before hydration, and
  // that choice wins over the address's default
  const choseEarly = useRef(false);
  useEffect(() => {
    if (prefilled.current) return;
    prefilled.current = true;
    if (choseEarly.current) return;
    const topic = topicFromSlug(new URLSearchParams(window.location.search).get('topic'));
    if (topic) dispatchForm({ type: 'topic', topic });
  }, []);

  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const receiptRef = useRef<HTMLHeadingElement>(null);
  const goalRef = useRef<HTMLTextAreaElement>(null);
  const agendaButtonRef = useRef<HTMLButtonElement>(null);
  // the request whose working line the page script already said (an agenda asked for before hydration): not said again
  const [saidSeq, setSaidSeq] = useState<number | null>(null);
  const honeypotRef = useRef<HTMLInputElement>(null);

  /* what the visitor typed before the island hydrated (it hydrates when it comes into view, and the server's fields
     take typing before that): hydration adopts those fields as they are, so their text goes into the machines before
     the first paint, where the next render would otherwise write the empty state over it */
  useLayoutEffect(() => {
    const name = nameRef.current?.value;
    const email = emailRef.current?.value;
    const message = fieldRef.current?.value;
    const goal = goalRef.current?.value;
    if (name) dispatchForm({ type: 'name', value: name });
    if (email) dispatchForm({ type: 'email', value: email });
    // a topic chip tapped before hydration (contact.astro's page script marks it pressed, and marks the form, until the
    // island is ready): its choice, or its clearing, is adopted, and the address's ?topic= default is then not applied
    const formEl = nameRef.current?.form;
    choseEarly.current = !!formEl?.hasAttribute('data-topic-chosen');
    const chosen = formEl?.querySelector('.contact-chip[aria-pressed="true"]')?.getAttribute('data-label');
    const topic = FORM.topics.options.find((option) => option === chosen);
    if (topic) dispatchForm({ type: 'topic', topic });
    if (message) dispatchDrafter({ type: 'edit', text: message });
    if (goal) dispatchAgenda({ type: 'goal', value: goal });
    // Generate Agenda pressed before hydration (contact.astro's page script keeps the goal as it stood at the press on
    // the button, shows the button working and the result busy, and says the working line): the button and the result
    // go back to what this render drew, and the request is made now with that goal, its working line not said again
    const agendaButton = agendaButtonRef.current;
    // a failure line the page script showed while the island had not arrived goes as it does
    agendaButton?.closest('.contact-rows')?.querySelector('[data-agenda-early-failed]')?.setAttribute('hidden', '');
    const asked = agendaButton?.getAttribute('data-asked');
    if (agendaButton && asked) {
      agendaButton.removeAttribute('data-asked');
      agendaButton.removeAttribute('data-state');
      agendaButton.removeAttribute('aria-disabled');
      agendaButton.closest('#call-agenda')?.querySelector('#agenda-result')?.setAttribute('aria-busy', 'false');
      const said = agendaButton.closest('.contact-rows')?.querySelector('[data-agenda-early]');
      if (said) said.textContent = '';
      setSaidSeq(agenda.seq + 1);
      dispatchAgenda({ type: 'generate', goal: asked });
    }
  }, []);

  const drafting = drafter.phase === 'drafting';
  const sending = form.phase === 'sending';
  const sendInactive = !hydrated || drafting || sending;

  /* the drafter's call: the stream is read as it arrives; a completed draft waits for the playback to reach its end.
     One deadline covers the request and the whole stream, so a body that stalls lands in the failed state too. */
  const [pending, setPending] = useState<{ seq: number; text: string } | null>(null);
  useEffect(() => {
    if (drafter.phase !== 'drafting' || !drafter.request) return;
    const seq = drafter.seq;
    const call = clientCall();
    let live = true;
    const finish = (event: DrafterEvent) => {
      if (!live) return;
      if (event.type === 'complete') setPending({ seq, text: event.text });
      else dispatchDrafter(event);
    };
    (async () => {
      try {
        const res = await call.post('/api/ai/outreach-drafter', drafter.request);
        if (!res.ok || !res.body) {
          const { kind } = await failureOf(res, call.signal);
          return finish({ type: 'fail', seq, kind });
        }
        const answer = await readAnswer(res.body, (text) => live && dispatchDrafter({ type: 'received', seq, text }), call.signal);
        finish(answerEvent(seq, answer));
      } catch {
        const trouble = troubleOf(call);
        if (trouble) finish({ type: 'fail', seq, kind: trouble });
      } finally {
        call.done();
      }
    })();
    return () => {
      live = false;
      call.cancel();
    };
    // a new request is a new seq; the request object is captured with it
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drafter.seq, drafting]);

  const streamSource = pending && pending.seq === drafter.seq ? pending.text : drafter.streamed;
  const playing = drafting && !reduced;
  const shownWords = usePlayback(streamSource, playing, boxRef);
  useEffect(() => {
    if (!pending) return;
    if (pending.seq !== drafter.seq || !drafting) return setPending(null);
    if (reduced || shownWords >= wordsOf(pending.text)) {
      dispatchDrafter({ type: 'complete', seq: pending.seq, text: pending.text });
      setPending(null);
    }
  }, [pending, shownWords, reduced, drafting, drafter.seq]);

  /* focus after the drafter's own moves: after Undo, and when the draft lands while the visitor is still at the
     drafter (focus on its controls, or dropped when the pressed button was replaced), the field takes focus with
     the caret at the end of its text */
  const prevPhase = useRef(drafter.phase);
  const focusField = useRef(false);
  useEffect(() => {
    const field = fieldRef.current;
    const active = document.activeElement;
    const atDrafter = !active || active === document.body || boxRef.current?.contains(active);
    // a redraft that failed is not a landing: focus stays where the visitor chose the tone
    const landed = prevPhase.current === 'drafting' && drafter.phase === 'drafted' && !drafter.failed && atDrafter;
    if (field && (landed || focusField.current)) {
      // without scrolling: a visitor who scrolled on while the draft came in stays where they are
      field.focus({ preventScroll: true });
      field.setSelectionRange(field.value.length, field.value.length);
    }
    focusField.current = false;
    prevPhase.current = drafter.phase;
  }, [drafter.phase, drafter.text]);
  const undo = () => {
    if (sending) return;
    focusField.current = true;
    dispatchDrafter({ type: 'undo' });
  };

  /* the Message field grows with its text up to 320 px, then scrolls. It fits again whenever its text changes, and
     whenever the form's layout does (a narrower window, a visitor's text spacing, WCAG 1.4.12), so text never sits
     below the field's edge out of reach */
  useLayoutEffect(() => {
    fitField(fieldRef.current);
  }, [drafter.text, form.phase]);
  useEffect(() => {
    const field = fieldRef.current;
    const box = field?.form;
    if (!field || !box || typeof ResizeObserver !== 'function') return;
    let frame = 0;
    // the next frame, so the field's own growth is not measured inside the observer's delivery
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => fitField(field));
    });
    observer.observe(box);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, []);

  /* the send */
  useEffect(() => {
    if (form.phase !== 'sending' || !form.payload) return;
    const seq = form.seq;
    const body = { ...form.payload, website: honeypotRef.current?.value ?? '' };
    // the send answers with its status alone, so the deadline covers the request; a send is never cancelled once out
    const call = clientCall();
    let live = true;
    (async () => {
      let ok = false;
      try {
        ok = (await call.post('/api/contact', body)).ok;
      } catch {
        ok = false;
      } finally {
        call.done();
      }
      if (live) dispatchForm({ type: ok ? 'sent' : 'failed', seq });
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.seq, form.phase === 'sending']);

  /* the agenda: one deadline covers the request and its JSON */
  useEffect(() => {
    if (agenda.phase !== 'working' || !agenda.request) return;
    const seq = agenda.seq;
    const call = clientCall();
    let live = true;
    const fail = (kind: AgendaFailureKind, retryAfter?: number) => live && dispatchAgenda({ type: 'fail', seq, kind, retryAfter });
    (async () => {
      try {
        const res = await call.post('/api/ai/agenda-builder', agenda.request);
        if (!res.ok) {
          const { kind, retryAfter } = await failureOf(res, call.signal);
          // an invalid request is the island's bug, not the visitor's: it reads as any other failure
          return fail(kind === 'invalid' ? 'failed' : kind, retryAfter ?? undefined);
        }
        const body = (await readJson(res, call.signal)) as { items?: unknown } | null;
        const items = Array.isArray(body?.items)
          ? (body.items as unknown[]).filter(
              (item): item is AgendaItem =>
                typeof (item as AgendaItem)?.label === 'string' && typeof (item as AgendaItem)?.text === 'string',
            )
          : [];
        if (items.length === 0) return fail('failed');
        if (live) dispatchAgenda({ type: 'result', seq, items: items.map(({ label, text }) => ({ label, text })) });
      } catch {
        const trouble = troubleOf(call);
        if (trouble) fail(trouble);
      } finally {
        call.done();
      }
    })();
    return () => {
      live = false;
      call.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agenda.seq, agenda.phase === 'working']);

  /* focus moves the machines ask for */
  useEffect(() => {
    if (form.focus === 'email') emailRef.current?.focus();
    if (form.focus === 'receipt') receiptRef.current?.focus();
    if (form.focus === 'message') fieldRef.current?.focus();
    if (form.focus) dispatchForm({ type: 'focused' });
  }, [form.focus]);
  useEffect(() => {
    if (agenda.focus === 'goal') goalRef.current?.focus();
    if (agenda.focus) dispatchAgenda({ type: 'focused' });
  }, [agenda.focus]);

  const onSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!hydrated) return;
    dispatchForm({ type: 'submit', message: drafter.text, drafting });
  };

  const captured = () => ({ topic: form.values.topic, name: form.values.name });
  /* the drafter's controls hold still while it drafts; while a send is out, everything the send carries holds still
     too (the fields read-only, the chips and the drafter inactive), each value kept for a failure to hand back */
  const held = drafting || sending;
  const hint = hintOf(drafter);
  /* The hint rises in only when a different hint replaces it (drafted, failed, or the rest hint back again), never
     for the hint the page opened with: the phase moving from rest to ready at the third word leaves it as it is (the
     D3 notes: the hint is "there from the first frame"; only the unit arrives). */
  const firstHint = useRef(hint);
  const hintSwapped = useRef(false);
  if (hint !== firstHint.current) hintSwapped.current = true;
  const announcement = announcementOf(drafter);
  const control = drafter.phase !== 'rest';
  const streaming = playing && shownWords > 0;

  // a first draft that failed puts the notes back; a redraft that failed puts its draft back, and says so
  const failureLine = drafter.failed ? DRAFTER.redraftFailure : DRAFTER.failure;
  const hintText = hint === 'drafted' ? DRAFTER.hintDrafted : hint === 'failed' ? failureLine : DRAFTER.hintRest;
  const liveText =
    announcement === 'drafting'
      ? DRAFTER.screenReader.drafting
      : announcement === 'ready'
        ? DRAFTER.screenReader.ready
        : announcement === 'failed'
          ? failureLine
          : '';

  return (
    <>
      <section id="send-a-message" className="contact-row contact-row--first" aria-labelledby="send-a-message-title" data-contact-row="email">
        <RowHead id="send-a-message-title" title={FORM.heading} mark="gmail" />
        {form.phase === 'sent' && form.receipt ? (
          <>
            <div ref={holdUnseen} className="receipt" role="status">
              <div className="receipt__head">
                <span className="receipt__check" aria-hidden="true">
                  <svg viewBox="0 0 14 14" width="14" height="14" focusable="false">
                    <path d="M2.5 7.5L5.5 10.5L11.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.75" />
                  </svg>
                </span>
                <div>
                  <h3 ref={receiptRef} tabIndex={-1} className="receipt__title">
                    {FORM.sent.heading}
                  </h3>
                  <p className="receipt__line">{FORM.sent.line.replace('{email}', form.receipt.email)}</p>
                </div>
              </div>
              <dl className="receipt__readback">
                {[
                  [FORM.name.label, form.receipt.name],
                  [FORM.email.label, form.receipt.email],
                  [FORM.topics.legend, form.receipt.topic ?? ''],
                  [FORM.message.label, form.receipt.message],
                ]
                  .filter(([, value]) => value)
                  .map(([label, value]) => (
                    <div key={label} className="receipt__row">
                      <dt>{label}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
              </dl>
            </div>
            {/* another message from the same sender (ruling 235): outside the receipt's status region, so it is not read
                out with the receipt */}
            <div ref={holdUnseen} className="receipt__again">
              <button
                type="button"
                className="contact-button contact-button--ghost"
                onClick={() => {
                  dispatchDrafter({ type: 'clear' });
                  dispatchForm({ type: 'again' });
                }}
              >
                {FORM.sent.again}
              </button>
            </div>
          </>
        ) : (
          <form className="contact-form" noValidate onSubmit={onSubmit} data-ready={hydrated || undefined}>
            <div className="contact-form__pair">
              <div className="contact-field">
                <label htmlFor="contact-name">{FORM.name.label}</label>
                <input
                  ref={nameRef}
                  id="contact-name"
                  className="contact-input"
                  type="text"
                  name="name"
                  autoComplete="name"
                  maxLength={MAX_LENGTH.name}
                  placeholder={FORM.name.placeholder}
                  readOnly={sending}
                  value={form.values.name}
                  onChange={(e) => dispatchForm({ type: 'name', value: e.target.value })}
                />
              </div>
              <div className="contact-field">
                {/* "Required" for the eye; the field itself says so to assistive technology (aria-required) */}
                <div className="contact-field__label">
                  <label htmlFor="contact-email">{FORM.email.label}</label>
                  <span className="contact-field__need" aria-hidden="true">
                    {FORM.email.required}
                  </span>
                </div>
                <input
                  ref={emailRef}
                  id="contact-email"
                  className="contact-input"
                  type="email"
                  name="email"
                  inputMode="email"
                  autoComplete="email"
                  spellCheck={false}
                  maxLength={MAX_LENGTH.email}
                  placeholder={FORM.email.placeholder}
                  aria-required="true"
                  aria-invalid={form.error ? true : undefined}
                  aria-describedby={form.error ? 'contact-email-error' : undefined}
                  readOnly={sending}
                  value={form.values.email}
                  onChange={(e) => dispatchForm({ type: 'email', value: e.target.value })}
                />
                {form.error && <MarkedLine id="contact-email-error" className="contact-field__error" text={FORM.errors[form.error]} />}
              </div>
            </div>

            <fieldset className="contact-topics">
              <legend>{FORM.topics.legend}</legend>
              <div className="contact-topics__chips">
                {FORM.topics.options.map((topic) => (
                  <button
                    key={topic}
                    type="button"
                    className="contact-chip"
                    data-label={topic}
                    aria-pressed={form.values.topic === topic}
                    aria-disabled={sending || undefined}
                    onClick={() => dispatchForm({ type: 'topic', topic })}
                  >
                    <span>{topic}</span>
                  </button>
                ))}
              </div>
            </fieldset>

            <div className="contact-field drafter" data-phase={drafter.phase}>
              <label htmlFor="contact-message">{FORM.message.label}</label>
              <div ref={boxRef} className="drafter__box" data-control={control || undefined}>
                <div className="drafter__field">
                  <textarea
                    ref={fieldRef}
                    id="contact-message"
                    name="message"
                    className={`drafter__text${drafting ? ' is-drafting' : ''}${streaming ? ' is-streaming' : ''}`}
                    rows={1}
                    maxLength={MAX_LENGTH.message}
                    placeholder={FORM.message.placeholder}
                    aria-describedby="contact-message-hint"
                    aria-busy={drafting || undefined}
                    readOnly={held}
                    value={drafter.text}
                    onChange={(e) => !sending && dispatchDrafter({ type: 'edit', text: e.target.value })}
                  />
                  {streaming && <StreamedDraft text={streamSource} words={shownWords} />}
                </div>
                <div className="drafter__bar">
                  {/* a span, not a paragraph: a line in the control bar, which a visitor's paragraph spacing (WCAG 1.4.12)
                      would push out of the bar */}
                  <span className="drafter__hint drafter__hint--bar" aria-hidden="true">
                    <DrafterHint kind={hint} text={hintText} swapped={hintSwapped.current} />
                  </span>
                  <div className="drafter__unit" data-shown={control || undefined} inert={!control}>
                    <ToneMenu tone={drafter.tone} inert={held} onChoose={(tone) => dispatchDrafter({ type: 'tone', tone, ...captured() })} />
                    {drafter.phase === 'drafted' ? (
                      <button
                        type="button"
                        className="drafter__action drafter__action--undo"
                        aria-label={DRAFTER.screenReader.undo}
                        aria-disabled={sending || undefined}
                        onClick={undo}
                      >
                        <span className="drafter__action-in">
                          <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" focusable="false">
                            <path d="M9 14 4 9l5-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                            <path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                          <span>{DRAFTER.undo}</span>
                        </span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="drafter__action"
                        aria-disabled={held || undefined}
                        onClick={() => !sending && dispatchDrafter({ type: 'draft', ...captured() })}
                      >
                        <span className="drafter__action-in">
                          <StairMark tone="dark" climbing={drafting && !reduced} />
                          <span className="drafter__labels">
                            <span aria-hidden={drafting || undefined} className={drafting ? 'is-off' : undefined}>
                              {DRAFTER.action}
                            </span>
                            <span aria-hidden={!drafting || undefined} className={drafting ? undefined : 'is-off'}>
                              {DRAFTER.drafting}
                            </span>
                          </span>
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
              <p id="contact-message-hint" className="drafter__hint drafter__hint--under">
                <DrafterHint kind={hint} text={hintText} swapped={hintSwapped.current} />
              </p>
              <Notice name="drafter" text={NOTICES.drafter} />
              <p className="sr-only" aria-live="polite">
                {liveText}
              </p>
            </div>

            <div className="contact-honeypot" aria-hidden="true">
              <label htmlFor="contact-website">{HONEYPOT.label}</label>
              <input ref={honeypotRef} id="contact-website" type="text" name="website" tabIndex={-1} autoComplete="off" />
            </div>

            <div className="contact-send">
              <button
                type={hydrated ? 'submit' : 'button'}
                className="contact-button contact-button--filled"
                aria-disabled={sendInactive || undefined}
              >
                {sending ? STATES.form.sending : FORM.submit}
              </button>
              <p className="contact-send__fallback">
                {FORM.noScript.line} <a href={EMAIL_ME.href}>{FORM.noScript.link}</a>
              </p>
              <div className="contact-send__status" aria-live="polite">
                {form.phase === 'failed' && <MarkedLine text={FORM.errors.sendFailed} />}
              </div>
              <Notice name="send" text={NOTICES.send} />
            </div>
          </form>
        )}
      </section>

      <section id="call-agenda" className="contact-row" aria-labelledby="call-agenda-title" data-contact-row="call">
        <RowHead id="call-agenda-title" title={AGENDA.heading} mark="calendar" />
        <p className="contact-row__intro">{AGENDA.intro}</p>
        <div className="agenda__form">
          <textarea
            ref={goalRef}
            className="agenda__goal"
            name="goal"
            aria-label={AGENDA.fieldLabel}
            placeholder={AGENDA.placeholder}
            maxLength={MAX_GOAL_CHARS}
            aria-describedby={goalLeft === null ? undefined : 'agenda-left'}
            value={agenda.goal}
            onChange={(e) => dispatchAgenda({ type: 'goal', value: e.target.value })}
          />
          {goalLeft !== null && (
            <p className="agenda__left" id="agenda-left">
              {leftLine(goalLeft, CHARS_LEFT)}
            </p>
          )}
          <div>
            <button
              ref={agendaButtonRef}
              type="button"
              className="contact-button contact-button--ghost agenda__button"
              data-ready={hydrated || undefined}
              data-state={agenda.phase === 'working' ? 'working' : undefined}
              aria-disabled={agenda.phase === 'working' || undefined}
              onClick={() => dispatchAgenda({ type: 'generate' })}
            >
              {/* drawn always, shown while working (contact.css), so the page script can show it before hydration */}
              <StairMark tone="light" climbing={agenda.phase === 'working' && !reduced} />
              <span>{AGENDA.submit}</span>
            </button>
          </div>
          <Notice name="agenda" text={NOTICES.agenda} />
        </div>
        {/* the working line is said by its own status region, there from the first render so it is heard each time it
            fills; the result region stays busy while it works and says only the answer, so the visible working line
            in it is hidden from assistive tech and nothing is said twice */}
        <p className="sr-only" role="status" aria-live="polite">
          {agenda.phase === 'working' && agenda.seq !== saidSeq ? STATES.agenda.working : ''}
        </p>
        <div id="agenda-result" className="agenda__result" aria-live="polite" aria-busy={agenda.phase === 'working'}>
          {agenda.phase === 'working' && (
            <p className="agenda__status" aria-hidden="true">
              {STATES.agenda.working}
            </p>
          )}
          {agenda.phase === 'failed' && agenda.failure && <MarkedLine className="agenda__status" text={agendaLine(agenda.failure)} />}
          {agenda.phase === 'done' && agenda.items && (
            <>
              <h3 className="agenda__label">{AGENDA.resultLabel}</h3>
              <ol ref={holdUnseen} className="agenda__items">
                {agenda.items.map((item, i) => (
                  <li key={i} className="agenda__item">
                    <span className="agenda__time">{item.label}</span>
                    <span className="agenda__text">{item.text}</span>
                  </li>
                ))}
              </ol>
            </>
          )}
        </div>
      </section>
    </>
  );
}

/**
 * One quiet line where visitors type: where their text goes, with a link to the privacy policy. The Markdown copy for
 * agents keeps all three (scripts/agent-files.mjs reads data-privacy-notice), so an agent sees the same disclosures.
 */
function Notice({ name, text }: { name: 'drafter' | 'agenda' | 'send'; text: RichText }) {
  return (
    <p className="contact-notice" data-privacy-notice={name}>
      {text.map((segment, i) =>
        segment.type === 'link' ? (
          <a key={i} href={segment.href}>
            {segment.text}
          </a>
        ) : (
          segment.text
        ),
      )}
    </p>
  );
}

/** The receipt, the agenda and the drafter's hint rise once as they arrive (contact.css); one that arrives off screen
 * or in a hidden tab waits there, paused, for the visitor to see it (ruling 111b). A ref callback, so React hands the
 * watch's cleanup back when the element goes. */
const holdUnseen = (el: HTMLElement | null) => pauseWhileUnseen(el);

/** The hint under the drafter: it swaps in place, the failure hint with the square marker. */
function DrafterHint({ kind, text, swapped }: { kind: 'rest' | 'drafted' | 'failed'; text: string; swapped: boolean }) {
  return (
    <span key={kind} ref={holdUnseen} className={`drafter__hint-text drafter__hint-text--${kind}`} data-swapped={swapped || undefined}>
      {kind === 'failed' && <span className="contact-marked__square" aria-hidden="true" />}
      {text}
    </span>
  );
}

function agendaLine({ kind, retryAfter }: { kind: AgendaFailureKind; retryAfter?: number }): string {
  const lines = STATES.agenda;
  if (kind === 'busy') return retryAfter ? fillWait(lines.busy, retryAfter) : lines.busyUnknown;
  return lines[kind];
}

/* simple-icons 13.21.0 marks, as the shell's ContactMark draws them */
const GMAIL =
  'M24 5.457v13.909c0 .904-.732 1.636-1.636 1.636h-3.819V11.73L12 16.64l-6.545-4.91v9.273H1.636A1.636 1.636 0 0 1 0 19.366V5.457c0-2.023 2.309-3.178 3.927-1.964L5.455 4.64 12 9.548l6.545-4.91 1.528-1.145C21.69 2.28 24 3.434 24 5.457z';
const CALENDAR =
  'M18.316 5.684H24v12.632h-5.684V5.684zM5.684 24h12.632v-5.684H5.684V24zM18.316 5.684V0H1.895A1.894 1.894 0 0 0 0 1.895v16.421h5.684V5.684h12.632zm-7.207 6.25v-.065c.272-.144.5-.349.687-.617s.279-.595.279-.982c0-.379-.099-.72-.3-1.025a2.05 2.05 0 0 0-.832-.714 2.703 2.703 0 0 0-1.197-.257c-.6 0-1.094.156-1.481.467-.386.311-.65.671-.793 1.078l1.085.452c.086-.249.224-.461.413-.633.189-.172.445-.257.767-.257.33 0 .602.088.816.264a.86.86 0 0 1 .322.703c0 .33-.12.589-.36.778-.24.19-.535.284-.886.284h-.567v1.085h.633c.407 0 .748.109 1.02.327.272.218.407.499.407.843 0 .336-.129.614-.387.832s-.565.327-.924.327c-.351 0-.651-.103-.897-.311-.248-.208-.422-.502-.521-.881l-1.096.452c.178.616.505 1.082.977 1.401.472.319.984.478 1.538.477a2.84 2.84 0 0 0 1.293-.291c.382-.193.684-.458.902-.794.218-.336.327-.72.327-1.149 0-.429-.115-.797-.344-1.105a2.067 2.067 0 0 0-.881-.689zm2.093-1.931l.602.913L15 10.045v5.744h1.187V8.446h-.827l-2.158 1.557zM22.105 0h-3.289v5.184H24V1.895A1.894 1.894 0 0 0 22.105 0zm-3.289 23.5l4.684-4.684h-4.684V23.5zM0 22.105C0 23.152.848 24 1.895 24h3.289v-5.184H0v3.289z';
