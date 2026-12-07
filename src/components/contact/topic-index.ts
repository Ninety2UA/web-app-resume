/**
 * Contact's topic index (ruling 226, option C of the Round 8 boards): the form's ten topics under the hero buttons,
 * shown from 1440 px. Each is a link to /contact?topic=<slug>#send-a-message, so without scripts the page opens again
 * with that chip chosen (the island's one-topic prefill, src/lib/contact-topics.ts). Pressed by pointer or with Enter,
 * it chooses that chip in Send a Message (a chip already chosen stays chosen), scrolls there, smoothly unless the
 * visitor asks for reduced motion, and moves focus to the chosen chip, so the next key goes on from the form. A click
 * with a modifier is left to the browser (a new tab or window). Once a message is sent the chips are gone: the link
 * still scrolls to the receipt.
 *
 * The chip is chosen by pressing it, so the press goes where any press on a chip goes: the island's handler once it
 * has hydrated, or the page's early handler before then (earlyContact, src/scripts/early-presses.ts), which the island
 * adopts. It runs inline with Contact's early presses (EARLY_CONTACT_SCRIPT), so a press in the moment after the
 * first paint works too; that script is its only owner. A listener on the document, so it holds before the links are
 * parsed. Written to stand alone: its source text is the script, so it may not reach for anything outside its body.
 */
export function bindTopicIndex(doc: Document): void {
  doc.addEventListener('click', (event) => {
    const link = (event.target as Element | null)?.closest?.('a[data-topic-link]');
    const section = doc.getElementById('send-a-message');
    if (!link || !section) return;
    // a click with a modifier (a new tab, a new window) or another button is the browser's: this page stays as it is
    const click = event as MouseEvent;
    if (click.metaKey || click.ctrlKey || click.shiftKey || click.altKey || click.button !== 0) return;
    event.preventDefault();
    const label = link.getAttribute('data-topic-link');
    let chip: HTMLElement | null = null;
    for (const each of section.querySelectorAll<HTMLElement>('.contact-chip')) {
      if (each.getAttribute('data-label') === label) chip = each;
    }
    if (chip && chip.getAttribute('aria-pressed') !== 'true' && chip.getAttribute('aria-disabled') !== 'true') chip.click();
    const reduce = doc.defaultView?.matchMedia('(prefers-reduced-motion: reduce)').matches ?? true;
    section.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    chip?.focus({ preventScroll: true });
  });
}
