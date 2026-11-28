/**
 * The shell's tooltips (the toolbar's cells, the close's icon cells) are CSS: they show on hover after a delay and at
 * once on keyboard focus. Escape hides every one of them without moving the pointer or focus (WCAG 1.4.13), until the
 * pointer enters another element or focus moves.
 */
let bound = false;

export function bindTipDismissal(doc: Document = document): void {
  if (bound) return;
  bound = true;
  const root = doc.documentElement;
  doc.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') root.dataset.tipsOff = '';
  });
  const restore = () => delete root.dataset.tipsOff;
  doc.addEventListener(
    'pointerover',
    (event) => {
      // a move inside the same control (onto its icon, say) is not entering another element: the tip stays dismissed
      const from = (event as PointerEvent).relatedTarget as Node | null;
      const host = (event.target as Element | null)?.closest?.('[data-tip]');
      if (from && host?.contains(from)) return;
      restore();
    },
    { passive: true },
  );
  doc.addEventListener('focusin', restore);
}
