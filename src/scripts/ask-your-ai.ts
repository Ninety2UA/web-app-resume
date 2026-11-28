/**
 * The "Ask your AI about me" toolbar in the browser. The three assistant links work without script; this adds the
 * copying: the copy cell copies the prompt, and Gemini's cell (Gemini reads no question from its address) copies it
 * as the link opens. Three states, on the toolbar's data-state:
 * - idle;
 * - done: the label reads "Prompt copied" in place and the copy icon is a check, for a moment;
 * - blocked: the browser refused the clipboard (or has none, on an insecure page). The prompt shows in a field,
 *   focused and selected, so it can be copied by hand; it stays until a copy succeeds.
 * A Blog post's toolbar has no copy cell; its Gemini cell copies the same way. The prompt is the toolbar's
 * data-prompt. The status region says the same for screen readers. Messages come from the markup (data-done-message,
 * data-blocked-message), so the strings live in one place.
 */
import { bindTipDismissal } from '../components/shell/tips';

type Clipboardish = { writeText(text: string): Promise<void> } | undefined;

const DONE_MS = 2500;

export function bindAskYourAi(root: HTMLElement, clipboard: Clipboardish = navigator.clipboard): void {
  const copyCell = root.querySelector<HTMLButtonElement>('button[data-ask-copy]');
  const gemini = root.querySelector<HTMLAnchorElement>('a[data-assistant="gemini"]');
  const field = root.querySelector<HTMLTextAreaElement>('textarea[data-ask-field]');
  const status = root.querySelector<HTMLElement>('[data-ask-status]');
  if (!field || !status) return;
  const prompt = root.dataset.prompt ?? copyCell?.dataset.copy ?? field.value;
  let timer: ReturnType<typeof setTimeout> | undefined;

  // VoiceOver skips a message identical to the one before it; a no-break space makes a repeat differ. The region's
  // own text is the one before, so a line earlyGemini said before this script arrived counts too.
  const say = (message: string) => {
    status.textContent = message && message === status.textContent ? `${message}\u00a0` : message;
  };

  // The write starts before the first await, so it runs inside the click: browsers allow the clipboard only there,
  // and Gemini's link opens only after this handler returns.
  async function copy() {
    clearTimeout(timer);
    try {
      if (!clipboard) throw new Error('no clipboard');
      await clipboard.writeText(prompt);
      field!.hidden = true;
      root.dataset.state = 'done';
      say(root.dataset.doneMessage ?? '');
      // the toolbar's one expiry, shared with earlyGemini: only the latest copy's moment ends the done state
      const until = Date.now() + DONE_MS;
      root.dataset.doneUntil = String(until);
      timer = setTimeout(() => {
        if (root.dataset.state !== 'done' || Number(root.dataset.doneUntil) > until) return;
        root.dataset.state = 'idle';
        status!.textContent = '';
      }, DONE_MS);
    } catch {
      root.dataset.state = 'blocked';
      say(root.dataset.blockedMessage ?? '');
      field!.hidden = false;
      field!.focus();
      field!.select();
    }
  }

  copyCell?.addEventListener('click', () => void copy());
  gemini?.addEventListener('click', () => void copy());
  // the state the markup or an early Gemini press left stands: a done line runs out on its own moment, a blocked one
  // stays until a copy succeeds
  if (copyCell) copyCell.disabled = false;
  // from here the toolbar is this script's; until now earlyGemini (early-presses.ts) copied for Gemini's cell
  root.setAttribute('data-bound', '');
}

export function bindAllAskYourAi(doc: Document = document): void {
  for (const root of doc.querySelectorAll<HTMLElement>('[data-ask-ai]')) bindAskYourAi(root);
  bindTipDismissal(doc);
}
