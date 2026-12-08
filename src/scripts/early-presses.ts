/**
 * Presses that arrive before an island has hydrated, on Home (Ask) and on Contact (the topic chips and Generate
 * Agenda). The islands hydrate as they near the view, and on a slow phone the page's own module scripts arrive after
 * the page is painted too, so these run inline, at the top of the body (slot "early", after the page's policy):
 * from the first paint a press is kept, shown and said, and the island adopts it as it hydrates. Once an island is
 * ready (data-ready) it handles its controls itself, and the first event after that takes the listener away.
 * Collaboration's hero switch is kept the same way (earlyCollab), and Home keeps that its toolbar was used
 * (earlyToolbar). Contact's topic index under the hero buttons is bound here too (bindTopicIndex), as Home's
 * workstation link is (bindStationLink).
 * Without JavaScript none of this runs: Ask's form keeps its GET to /experience. Controls a module script owns
 * outside the islands wait disabled until it holds them (the row toggles, the copy cells), except Gemini's cell in
 * the "Ask your AI about me" toolbar, a link that works without script: earlyGemini copies for it until then.
 *
 * Each function is written to stand alone: its source text is the script, so it may not reach for anything outside
 * its own body. pauseWhileUnseen, and the glide's watch and landing (glide.ts), come in as arguments, as their own
 * source text.
 */
import { bindTopicIndex } from '../components/contact/topic-index';
import { bindStationLink } from '../components/home/station-link';
import { landGlide, watchGlide } from './glide';
import { pauseWhileUnseen } from './pause-unseen';

type Pause = (el: Element | null | undefined) => unknown;

/** Home: a question asked by a suggestion or by Enter before Ask has hydrated. The first one wins and every later one
 * is ignored; the field shows it, the button's staircase climbs and the working line is said at once, and the island
 * sends it as it hydrates. If the island never arrives (its script failed to load), after ten seconds the press is
 * let go and Ask's own failure line says so, the question still in the field; a retry takes the line away. */
export function earlyAsk(pause: Pause): void {
  // a suggestion's question is written into the field; a typed one stays exactly as typed, spaces and all, so a
  // failure keeps what the visitor typed (plan R19), and only the question sent is trimmed
  const ask = (form: HTMLFormElement, question: string, fill: boolean) => {
    if (form.hasAttribute('data-asked')) return;
    const input = form.querySelector('input');
    if (input && fill) input.value = question;
    if (!question) return;
    form.setAttribute('data-asked', question);
    const failed = document.querySelector<HTMLElement>('[data-ask-early-failed]');
    if (failed) failed.hidden = true;
    const go = form.querySelector('.home-ask__go');
    go?.setAttribute('data-state', 'working');
    go?.setAttribute('aria-disabled', 'true');
    const answer = form.closest('.home-ask')?.querySelector('[data-ask-answer]');
    answer?.setAttribute('aria-busy', 'true');
    pause(go?.querySelector('.home-ask__mark'));
    const said = document.querySelector<HTMLElement>('[data-ask-early]');
    if (said) said.textContent = said.dataset.working ?? '';
    setTimeout(() => {
      if (form.hasAttribute('data-ready')) return;
      form.removeAttribute('data-asked');
      go?.setAttribute('data-state', 'idle');
      go?.setAttribute('aria-disabled', 'false');
      answer?.removeAttribute('aria-busy');
      if (failed) failed.hidden = false;
      if (said) said.textContent = failed?.textContent?.trim() ?? '';
    }, 10000);
  };
  const ready = () => !!document.querySelector('.home-ask__form[data-ready]');
  const onClick = (event: Event) => {
    if (ready()) return void document.removeEventListener('click', onClick);
    const chip = (event.target as Element | null)?.closest?.('.home-ask__chip');
    const form = chip?.closest('.home-ask')?.querySelector<HTMLFormElement>('.home-ask__form');
    if (!chip || !form) return;
    if (!form.hasAttribute('data-asked')) ask(form, chip.textContent?.trim() ?? '', true);
  };
  const onSubmit = (event: Event) => {
    if (ready()) return void document.removeEventListener('submit', onSubmit);
    const form = (event.target as Element | null)?.closest?.('.home-ask__form') as HTMLFormElement | null | undefined;
    if (!form) return;
    event.preventDefault();
    ask(form, form.querySelector('input')?.value.trim() ?? '', false);
  };
  document.addEventListener('click', onClick);
  document.addEventListener('submit', onSubmit);
}

/** Contact: a topic tapped before the form's island has hydrated is kept, as typed text is (the chip shows it pressed
 * at once and the island adopts it), and Generate Agenda pressed before then is kept as the goal stood at the press
 * (what is typed after stays in the field, as after hydration): from the press the button's staircase climbs, the
 * result is busy and the working line is said, and the island generates with that goal as it hydrates. With no goal
 * nothing waits: the goal field takes focus, as the island does. */
export function earlyContact(pause: Pause): void {
  const onClick = (event: Event) => {
    // the island marks Generate Agenda ready; the button stays when the form gives way to the receipt
    if (document.querySelector('.agenda__button[data-ready]')) return void document.removeEventListener('click', onClick);
    const agenda = (event.target as Element | null)?.closest?.('.agenda__button');
    if (agenda) {
      if (agenda.hasAttribute('data-asked')) return;
      const goal = document.querySelector<HTMLTextAreaElement>('.agenda__goal');
      const value = goal?.value.trim() ?? '';
      if (!value) {
        goal?.focus();
        return;
      }
      agenda.setAttribute('data-asked', value);
      // a retry after the failure line below: the line goes as the new attempt starts, as the island's does
      const stale = document.querySelector<HTMLElement>('[data-agenda-early-failed]');
      if (stale) stale.hidden = true;
      agenda.setAttribute('data-state', 'working');
      agenda.setAttribute('aria-disabled', 'true');
      document.getElementById('agenda-result')?.setAttribute('aria-busy', 'true');
      pause(agenda.querySelector('.stair-mark'));
      const said = document.querySelector<HTMLElement>('[data-agenda-early]');
      if (said) said.textContent = said.dataset.working ?? '';
      // the island never arrived (its script failed to load): after ten seconds the press is let go, the button and the
      // result are themselves again, and the Agenda Builder's failure line says so; the goal stays in its field
      setTimeout(() => {
        if (agenda.hasAttribute('data-ready')) return;
        agenda.removeAttribute('data-asked');
        agenda.removeAttribute('data-state');
        agenda.removeAttribute('aria-disabled');
        document.getElementById('agenda-result')?.setAttribute('aria-busy', 'false');
        const failed = document.querySelector<HTMLElement>('[data-agenda-early-failed]');
        if (failed) failed.hidden = false;
        if (said) said.textContent = failed?.textContent?.trim() ?? '';
      }, 10000);
      return;
    }
    const chip = (event.target as Element | null)?.closest?.('.contact-chip');
    const form = chip?.closest('form');
    if (!chip || !form || form.hasAttribute('data-ready')) return;
    const pressed = chip.getAttribute('aria-pressed') === 'true';
    for (const other of form.querySelectorAll('.contact-chip')) other.setAttribute('aria-pressed', 'false');
    chip.setAttribute('aria-pressed', String(!pressed));
    // the visitor has chosen (or cleared) a topic: the address's ?topic= default no longer applies
    form.setAttribute('data-topic-chosen', '');
  };
  document.addEventListener('click', onClick);
}

/** Collaboration: "Projects" or "Join your team" in the hero window, pressed before the hero's module script has bound
 * the switch (data-collab-ready). The first press stops the loop (ruling 111c), so it takes the computer over and shows
 * the chosen side at once, as the bound switch does without its motion: the computer gets data-visitor-took-over, which
 * the loop reads as it starts (collab-hero.ts) and the page's CSS reads to put the agent's pointer away, and the window's
 * data-side names the side the CSS draws. Once the switch is bound, the first event after that takes the listener away. */
export function earlyCollab(): void {
  const onClick = (event: Event) => {
    if (document.querySelector('[data-collab-window][data-collab-ready]'))
      return void document.removeEventListener('click', onClick);
    const option = (event.target as Element | null)?.closest?.('[data-collab-switch-option]') as HTMLElement | null | undefined;
    const win = option?.closest<HTMLElement>('[data-collab-window]');
    if (!option || !win) return;
    event.preventDefault();
    win.closest('[data-computer]')?.setAttribute('data-visitor-took-over', '');
    win.dataset.side = option.dataset.collabSwitchOption;
  };
  document.addEventListener('click', onClick);
}

/** Every page: Gemini's cell in the "Ask your AI about me" toolbar pressed before the toolbar's script has bound it
 * (data-bound) copies the prompt as the link opens, as the bound toolbar does (ruling 33: "Gemini's cell opens Gemini
 * and copies the prompt"), with the same states: done for a moment, or blocked with the prompt shown to copy by hand.
 * The write starts inside the click, the only place browsers allow it. */
export function earlyGemini(): void {
  const onClick = (event: Event) => {
    if (document.readyState !== 'loading' && !document.querySelector('[data-ask-ai]:not([data-bound])'))
      return void document.removeEventListener('click', onClick);
    const link = (event.target as Element | null)?.closest?.('a[data-assistant="gemini"]');
    const root = link?.closest<HTMLElement>('[data-ask-ai]');
    if (!root || root.hasAttribute('data-bound')) return;
    const field = root.querySelector<HTMLTextAreaElement>('textarea[data-ask-field]');
    const status = root.querySelector<HTMLElement>('[data-ask-status]');
    const prompt = root.dataset.prompt ?? field?.value ?? '';
    // a repeat of the line differs by a no-break space, so a screen reader says it again (as the toolbar's script)
    const say = (state: string, message: string) => {
      root.dataset.state = state;
      if (status) status.textContent = message && message === status.textContent ? `${message}\u00a0` : message;
    };
    const blocked = () => {
      say('blocked', root.dataset.blockedMessage ?? '');
      if (!field) return;
      field.hidden = false;
      field.focus();
      field.select();
    };
    try {
      navigator.clipboard.writeText(prompt).then(() => {
        if (field) field.hidden = true;
        say('done', root.dataset.doneMessage ?? '');
        // the toolbar's one expiry (data-done-until), shared with its script: only the latest copy's moment ends it
        const until = Date.now() + 2500;
        root.dataset.doneUntil = String(until);
        setTimeout(() => {
          if (root.dataset.state === 'done' && Number(root.dataset.doneUntil) <= until) say('idle', '');
        }, 2500);
      }, blocked);
    } catch {
      blocked();
    }
  };
  document.addEventListener('click', onClick);
}

/** Home: the toolbar was used before its script arrived, by mouse, key or tap (data-used), so its opening does not play
 * (toolbar-light.ts, rulings 167d and 169c). Only a mouse uses it by being over it: a pen has to press (ruling 174e).
 * Once the toolbar is bound, the first event after that takes the listeners away. */
export function earlyToolbar(): void {
  const kinds = ['pointerover', 'pointerdown', 'focusin'];
  const onUse = (event: Event) => {
    const root = document.querySelector('.ai-toolbar--hero');
    if (root?.hasAttribute('data-bound')) return kinds.forEach((kind) => document.removeEventListener(kind, onUse));
    const target = event.target as Element | null;
    if (!root?.querySelector('.ai-toolbar__bar')?.contains(target)) return;
    /* a pen's hover is not a use; Chromium follows it with a mouse pointerover while pointer.ts still marks the pen
       (data-touch), and that is not the mouse either: a real mouse moves or presses first, which clears the mark */
    if (event.type === 'pointerover' && ((event as PointerEvent).pointerType !== 'mouse' || document.documentElement.hasAttribute('data-touch'))) return;
    if (event.type !== 'focusin' || target?.matches(':focus-visible')) root.setAttribute('data-used', '');
  };
  for (const kind of kinds) document.addEventListener(kind, onUse);
}

export const EARLY_GEMINI_SCRIPT = `(${earlyGemini.toString()})();`;
export const EARLY_ASK_SCRIPT = `(${earlyAsk.toString()})(${pauseWhileUnseen.toString()});(${bindStationLink.toString()})(document,${watchGlide.toString()},${landGlide.toString()});(${earlyToolbar.toString()})();`;
export const EARLY_COLLAB_SCRIPT = `(${earlyCollab.toString()})();`;
export const EARLY_CONTACT_SCRIPT = `(${earlyContact.toString()})(${pauseWhileUnseen.toString()});(${bindTopicIndex.toString()})(document,${watchGlide.toString()},${landGlide.toString()});`;
