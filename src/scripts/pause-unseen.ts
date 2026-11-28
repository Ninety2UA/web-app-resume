/**
 * Pauses the CSS animations inside an element while it is off screen or its tab is hidden (ruling 111b: a piece
 * stops drawing then), through a `data-paused` attribute the element's stylesheet reads. Used for the staircase marks
 * that climb while Ask, the drafter and the Agenda Builder work, and for the Contact entrances React adds (the receipt,
 * the agenda, the drafter's hint), which rise once when they arrive. Set up once per element, so a page script that
 * starts the watch before an island hydrates and the island itself can both ask for it. Returns the way to stop the
 * watch (a React ref callback hands it back as its cleanup), or nothing when the element was already watched.
 */
export function pauseWhileUnseen(el: Element | null | undefined): (() => void) | undefined {
  if (!el || el.hasAttribute('data-pause-watch') || typeof IntersectionObserver !== 'function') return;
  el.setAttribute('data-pause-watch', '');
  // measured now, so an element that arrives off screen is held from its first frame, not a frame later when the
  // observer first reports
  const box = el.getBoundingClientRect();
  let seen = box.bottom > 0 && box.top < innerHeight && box.right > 0 && box.left < innerWidth;
  const apply = () => el.toggleAttribute('data-paused', !seen || document.hidden);
  const observer = new IntersectionObserver((entries) => {
    seen = entries[entries.length - 1].isIntersecting;
    apply();
  });
  observer.observe(el);
  document.addEventListener('visibilitychange', apply);
  apply();
  return () => {
    observer.disconnect();
    document.removeEventListener('visibilitychange', apply);
    el.removeAttribute('data-pause-watch');
    el.removeAttribute('data-paused');
  };
}
