/**
 * Says which pointer is in use, for what answers the mouse (hover.css and the other sheets' hover rules, ruling 170a).
 * `hover: hover` speaks for the device's main pointer only: a tablet with a mouse would show no hover, and on a laptop
 * with a touch screen a tap would leave one behind. So those rules ask for any mouse, and stay off while <html> has
 * data-touch: from a touch (or a pen) until the mouse is used again. It runs inline at the top of the body on every
 * page (Base.astro), so the first tap counts too. Without JavaScript the device alone decides.
 */
export function followPointer(): void {
  const root = document.documentElement;
  const onPointer = (event: PointerEvent) => {
    const touch = event.pointerType !== 'mouse';
    if (touch !== root.hasAttribute('data-touch')) root.toggleAttribute('data-touch', touch);
  };
  for (const kind of ['pointerdown', 'pointermove'] as const) addEventListener(kind, onPointer, { capture: true, passive: true });
}

export const POINTER_SCRIPT = `(${followPointer.toString()})();`;
