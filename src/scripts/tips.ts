/**
 * The shell's tooltips (the toolbar's cells, the close's icon cells) are CSS: they show on hover after a delay and at
 * once on keyboard focus. Escape hides every one of them without moving the pointer or focus (WCAG 1.4.13), until the
 * pointer enters another element or focus moves. Each strip of cells also says in `data-tip-by` who asked for a tip
 * last, the mouse or a key, so that only that one shows (ruling 173c). It runs inline at the top of the body on every
 * page (Base.astro), so what is asked for before the page's scripts arrive counts too (ruling 174d). Its source text
 * is the script, so it may not reach for anything outside its own body.
 */
export function followTips(): void {
  const doc = document;
  const root = doc.documentElement;
  const hostOf = (target: EventTarget | null) => (target as Element | null)?.closest?.<HTMLElement>('[data-tip]') ?? null;
  const asked = (host: HTMLElement | null, by: 'mouse' | 'key') => {
    if (host?.parentElement) host.parentElement.dataset.tipBy = by;
  };
  // a key can show the focus without moving it: after a press with the mouse, and then Space, say
  let ringed: HTMLElement | null = null;
  const look = () => {
    const now = hostOf(doc.activeElement);
    const host = now?.matches(':focus-visible') ? now : null;
    if (host !== ringed) asked(host, 'key');
    ringed = host;
  };
  doc.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') root.dataset.tipsOff = '';
    look();
  });
  doc.addEventListener('keyup', look);
  const restore = () => delete root.dataset.tipsOff;
  doc.addEventListener(
    'pointerover',
    (event) => {
      // a move inside the same control (onto its icon, say) is not entering another element: the tip stays dismissed
      const from = event.relatedTarget as Node | null;
      const host = hostOf(event.target);
      if (from && host?.contains(from)) return;
      if (event.pointerType === 'mouse') asked(host, 'mouse');
      restore();
    },
    { passive: true },
  );
  doc.addEventListener('focusin', () => {
    look();
    restore();
  });
  doc.addEventListener('focusout', () => void (ringed = null));
}

export const TIPS_SCRIPT = `(${followTips.toString()})();`;
