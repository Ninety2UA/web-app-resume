/**
 * Ask on Home (design inventory 2.1, section 5): the heading and its line, the Ask window and the three suggestions.
 * The one React island on Home; it hydrates as it nears the view.
 *
 * A suggestion fills the field and sends at once; Enter sends what was typed. While a question is out, every other
 * send is ignored. From the press to the first words, the staircase mark climbs in the button and the working line
 * stands where the answer will be, said once in the polite live region. The answer streams in as text (links only
 * for Dominik's own hosts, answer-links.ts) and replaces the drawn example and its tag; the source line closes it.
 * When Ask cannot answer, its line shows instead, and the question stays in the field. A stream that ends without
 * its completion event is a failure: the words it brought are not shown as an answer (src/lib/ai/errors.ts). One
 * browser deadline (CLIENT_TIMEOUT_MS) covers the question and the whole answer, so a stream that stalls ends in the
 * timeout line instead of holding every later question back.
 * Under the window, one quiet line says where the question goes and links the privacy policy.
 *
 * Without JavaScript the form goes to /experience by GET. The field has no name, so the question never reaches the
 * address.
 */
import { useEffect, useLayoutEffect, useRef, useState, type SubmitEvent } from 'react';
import type { HomePage } from '../../content/home';
import { clientCall, failureOf, fillWait, readAnswer, troubleOf, type ClientCall, type FailureKind } from '../../lib/ai/errors';
import { MAX_QUESTION_CHARS } from '../../lib/ai/limits';
import { charsLeft, leftLine } from '../../lib/chars-left';
import { CHARS_LEFT } from '../../content/shell';
import { linkAnswer } from './answer-links';
import { pauseWhileUnseen } from '../../scripts/pause-unseen';

interface Props {
  copy: HomePage['ask'];
}

type Phase =
  | { readonly kind: 'example' }
  | { readonly kind: 'working' }
  | { readonly kind: 'streaming'; readonly text: string }
  | { readonly kind: 'answered'; readonly text: string }
  | { readonly kind: 'failed'; readonly line: string };

/** What went wrong, as the browser sees it: the route's kinds plus a lost connection. */
type Trouble = FailureKind | 'offline';

const ROUTE = '/api/ai/experience-qa';

/** Read at each use: the connection can drop between two awaits. */
const offline = () => navigator.onLine === false;

/** An address whose lines end where they do in Chrome: Firefox also ends one after a slash, so each slash stays with the
    character after it. The text is the same, and a long address still wraps. */
const address = (text: string) =>
  text.split(/(\/[^/])/).map((part, i) =>
    /^\/[^/]$/.test(part) ? (
      <span key={i} className="home-ask__keep">
        {part}
      </span>
    ) : (
      part
    ),
  );

export default function Ask({ copy }: Props) {
  const { window: win, states } = copy;
  const [phase, setPhase] = useState<Phase>({ kind: 'example' });
  const [announcement, setAnnouncement] = useState('');
  // what the live region says now: a line the same as it (a second press while offline) gets a no-break space, so it
  // changes and is said again (as ask-your-ai.ts and the Contact ledger do)
  const shown = useRef('');
  useEffect(() => {
    shown.current = announcement;
  }, [announcement]);
  const say = (line: string) => setAnnouncement(line === shown.current ? `${line}\u00a0` : line);
  const field = useRef<HTMLInputElement>(null);
  // the lock is a ref, not state: a second press in the same tick must already see it
  const pending = useRef(false);
  // the call in flight, so leaving the page stops it
  const call = useRef<ClientCall | null>(null);
  useEffect(() => () => call.current?.cancel(), []);
  const form = useRef<HTMLFormElement>(null);
  const [hydrated, setHydrated] = useState(false);
  // how much of the field's 500 characters is typed, for the line under it near the end (ruling 132b)
  const [length, setLength] = useState(0);

  const lineFor = (trouble: Trouble, retryAfter: number | null): string => {
    switch (trouble) {
      case 'offline':
        return states.offline;
      case 'timeout':
        return states.timeout;
      case 'unavailable':
        return states.unavailable;
      case 'busy':
        return retryAfter ? fillWait(states.busy, retryAfter) : states.busySoon;
      default:
        return states.failed;
    }
  };

  const fail = (trouble: Trouble, retryAfter: number | null = null) => {
    const line = lineFor(trouble, retryAfter);
    setPhase({ kind: 'failed', line });
    say(line);
    pending.current = false;
  };

  /** `said`: the working line was already said (a question asked before hydration, index.astro's page script). */
  async function send(question: string, said = false) {
    const asked = question.trim();
    if (!asked || pending.current) return;
    pending.current = true;
    setPhase({ kind: 'working' });
    if (!said) say(states.working);
    if (offline()) return fail('offline');

    const current = (call.current = clientCall());
    try {
      const response = await current.post(ROUTE, { question: asked });
      if (!response.ok || !response.body) {
        const { kind, retryAfter } = await failureOf(response, current.signal);
        return fail(kind, retryAfter);
      }
      const { text, end } = await readAnswer(response.body, (text) => setPhase({ kind: 'streaming', text }), current.signal);
      if (!end) return fail('failed');
      if (!end.ok) return fail(end.kind);
      setPhase({ kind: 'answered', text });
      say(text);
      pending.current = false;
    } catch {
      const trouble = troubleOf(current);
      if (trouble) fail(trouble);
    } finally {
      current.done();
    }
  }

  const onSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    void send(field.current?.value ?? '');
  };

  const onSuggestion = (question: string) => {
    if (pending.current || !field.current) return;
    field.current.value = question;
    setLength(question.length);
    void send(question);
  };

  /* a question asked before hydration (index.astro's page script keeps it on the form, marks the button working and
     says the working line): the button goes back to what this render drew, then the question is sent, before the
     first paint, so the staircase does not stop and the working line is not said twice */
  useLayoutEffect(() => {
    setHydrated(true);
    // text typed before the island arrived counts too
    setLength(field.current?.value.length ?? 0);
    const el = form.current;
    // a failure line the page script showed while the island had not arrived goes as it does
    el?.closest('.home-ask')?.querySelector('[data-ask-early-failed]')?.setAttribute('hidden', '');
    const asked = el?.getAttribute('data-asked');
    if (!el || !asked) return;
    el.removeAttribute('data-asked');
    const go = el.querySelector('.home-ask__go');
    go?.setAttribute('data-state', 'idle');
    go?.setAttribute('aria-disabled', 'false');
    el.closest('.home-ask')?.querySelector('[data-ask-answer]')?.removeAttribute('aria-busy');
    const said = el.closest('.home-ask')?.querySelector('[data-ask-early]');
    if (said) said.textContent = '';
    void send(asked, true);
  }, []);

  const busy = phase.kind === 'working' || phase.kind === 'streaming';
  const left = charsLeft(length, MAX_QUESTION_CHARS);

  return (
    <div className="home-ask__grid">
      <div className="home-ask__head">
        <h2 className="home-h2" id="ask-title">
          {copy.heading}
        </h2>
        <p className="home-ask__intro">{copy.intro}</p>
      </div>

      <div className="home-ask__window">
        <div className="home-window-bar" aria-hidden="true">
          <span className="home-window-bar__title">{win.title}</span>
          <WindowControls />
        </div>
        <div className="home-ask__term">
          <form
            ref={form}
            className="home-ask__form"
            action="/experience"
            method="get"
            onSubmit={onSubmit}
            data-ready={hydrated || undefined}
          >
            <div className="home-ask__field">
              <svg className="home-ask__prompt" viewBox="0 0 10 14" width="10" height="14" aria-hidden="true">
                <path d="M2 2L8 7L2 12" fill="none" stroke="currentColor" strokeWidth="1.8" />
              </svg>
              <input
                ref={field}
                id="ask-question"
                className="home-ask__input"
                type="text"
                autoComplete="off"
                aria-labelledby="ask-title"
                placeholder={win.placeholder}
                maxLength={MAX_QUESTION_CHARS}
                aria-describedby={left === null ? undefined : 'ask-left'}
                onInput={(e) => setLength(e.currentTarget.value.length)}
              />
            </div>
            <button
              type="submit"
              className="home-ask__go"
              data-state={phase.kind === 'working' ? 'working' : 'idle'}
              aria-disabled={busy}
            >
              <span className="home-ask__go-label">{win.submit}</span>
              <StairMark />
            </button>
          </form>
          {left !== null && (
            <p className="home-ask__left" id="ask-left">
              {leftLine(left, CHARS_LEFT)}
            </p>
          )}

          <div className="home-ask__answer" data-ask-answer aria-busy={busy || undefined}>
            {phase.kind === 'example' && (
              <>
                <div className="home-ask__meta">
                  <span className="home-ask__tag">{win.example.tag}</span>
                  <span className="home-ask__echo">{win.example.question}</span>
                </div>
                <p className="home-ask__text">
                  {win.example.answer.map((segment, i) =>
                    segment.type === 'link' ? (
                      <a key={i} href={segment.href}>
                        {address(segment.text)}
                      </a>
                    ) : (
                      segment.text
                    ),
                  )}
                </p>
                <p className="home-ask__source">{win.example.source}</p>
              </>
            )}
            {phase.kind === 'working' && <p className="home-ask__text home-ask__text--quiet">{states.working}</p>}
            {(phase.kind === 'streaming' || phase.kind === 'answered') && (
              <p className="home-ask__text">
                {linkAnswer(phase.text).map((part, i) =>
                  typeof part === 'string' ? (
                    part
                  ) : (
                    <a key={i} href={part.href}>
                      {address(part.text)}
                    </a>
                  ),
                )}
              </p>
            )}
            {phase.kind === 'answered' && <p className="home-ask__source">{win.example.source}</p>}
            {phase.kind === 'failed' && <p className="home-ask__text">{phase.line}</p>}
          </div>
        </div>
      </div>

      <p className="home-ask__notice" data-privacy-notice="ask">
        {copy.notice.map((segment, i) =>
          segment.type === 'link' ? (
            <a key={i} href={segment.href}>
              {segment.text}
            </a>
          ) : (
            segment.text
          ),
        )}
      </p>

      <div className="home-ask__chips">
        {copy.suggestions.map((question) => (
          <button key={question} type="button" className="home-ask__chip" onClick={() => onSuggestion(question)}>
            {question}
          </button>
        ))}
      </div>

      <p className="sr-only" role="status" aria-live="polite">
        {announcement}
      </p>
    </div>
  );
}

/** The window's minimise, maximise and close marks, as drawn (Ask window title bar). */
function WindowControls() {
  return (
    <svg className="home-window-bar__controls" viewBox="0 0 76 12" width="76" height="12" aria-hidden="true">
      <path d="M2 6H12" fill="none" stroke="currentColor" strokeWidth="1.2" />
      <rect x="33.5" y="1.5" width="9" height="9" fill="none" stroke="currentColor" strokeWidth="1.2" />
      <path d="M65 1.5L74 10.5M74 1.5L65 10.5" fill="none" stroke="currentColor" strokeWidth="1.2" />
    </svg>
  );
}

/**
 * Mark C at 16 px in the Agent key's colours (the drafter's "Draft my message" button): the outline grid, a hold
 * outline under each cell, and the four ink cells and the emerald, which climb the stair while Ask works.
 */
function StairMark() {
  const outline = (x: number, y: number) => <rect x={x} y={y} width="3" height="3" />;
  const mark = useRef<SVGSVGElement>(null);
  useEffect(() => pauseWhileUnseen(mark.current), []);
  return (
    <svg ref={mark} className="home-ask__mark" data-ask-mark viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
      <g className="home-ask__mark-lines">
        {outline(0.5, 0.5)}
        {outline(6.5, 0.5)}
        {outline(0.5, 6.5)}
        {outline(12.5, 12.5)}
        {outline(0.5, 12.5)}
        {outline(6.5, 12.5)}
        {outline(6.5, 6.5)}
        {outline(12.5, 6.5)}
        {outline(12.5, 0.5)}
      </g>
      <rect className="home-ask__mark-cell" x="0" y="12" width="4" height="4" />
      <rect className="home-ask__mark-cell" x="6" y="12" width="4" height="4" />
      <rect className="home-ask__mark-cell" x="6" y="6" width="4" height="4" />
      <rect className="home-ask__mark-cell" x="12" y="6" width="4" height="4" />
      <rect className="home-ask__mark-cell home-ask__mark-cell--top" x="12" y="0" width="4" height="4" />
    </svg>
  );
}
