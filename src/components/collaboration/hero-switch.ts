/**
 * The Collaboration hero window's switch, pressed by a visitor (ruling: the switch is pressable and the first press
 * stops the hero loop). A press on "Projects" or "Join your team" shows that side: the page's CSS draws the side the
 * window's data-side names, and the window's height follows its content.
 *
 * The first press is the visitor taking over from the hero loop: before the window changes side, the nearest
 * [data-computer] gets data-visitor-took-over and "collaboration:took-over" fires from it (bubbling, detail { side }).
 * The loop listens for it, stops, and removes the inline styles it set, synchronously, so this press measures and
 * animates the page's own layout. Later presses only switch.
 *
 * Motion, unless the visitor asks for less: the ink segment slides to the chosen label (240 ms), the window's foot
 * moves to its new height (320 ms) carrying the action row, whose items glide to their new places, Resume (PDF)
 * arrives in the place Book a call left, and the side that arrives fades in with a 4 px rise. Values from the
 * collab-hero scene (round2/collaboration-hero-motion-notes.md).
 */

type Side = 'projects' | 'team';

import { REDUCED } from '../../lib/media';

export const TOOK_OVER_EVENT = 'collaboration:took-over';

const EASE_MOVE = 'cubic-bezier(0.77, 0, 0.175, 1)';
const EASE_UI = 'cubic-bezier(0.2, 0, 0, 1)';

export function initHeroSwitch(doc: Document = document): void {
  for (const win of doc.querySelectorAll<HTMLElement>('[data-collab-window]')) {
    if (win.dataset.collabReady !== undefined) continue;
    win.dataset.collabReady = '';
    win.addEventListener('click', (e) => {
      const option = (e.target as Element).closest<HTMLElement>('[data-collab-switch-option]');
      if (!option || !win.contains(option)) return;
      e.preventDefault();
      press(win, option.dataset.collabSwitchOption as Side);
    });
  }
}

function press(win: HTMLElement, side: Side) {
  const view = win.ownerDocument.defaultView!;
  const computer = win.closest<HTMLElement>('[data-computer]');
  if (computer && !computer.hasAttribute('data-visitor-took-over')) {
    computer.setAttribute('data-visitor-took-over', '');
    computer.dispatchEvent(new CustomEvent(TOOK_OVER_EVENT, { bubbles: true, detail: { side } }));
  }
  if (win.dataset.side === side) return;

  const still = view.matchMedia?.(REDUCED).matches ?? false;
  const thumb = win.querySelector<HTMLElement>('[data-collab-switch-thumb]');
  const items = [...win.querySelectorAll<HTMLElement>('[data-collab-action]')];
  // where things are before the switch (layout pixels, unscaled: the desktop computer is drawn scaled)
  const before = {
    height: win.offsetHeight,
    clip: thumb ? view.getComputedStyle(thumb).clipPath : '',
    items: items.map((el) => (el.offsetParent === null ? null : [el.offsetLeft, el.offsetTop])),
  };

  for (const el of win.getAnimations({ subtree: true })) el.cancel();
  win.dataset.side = side;
  if (still || typeof win.animate !== 'function') return;

  const after = {
    height: win.offsetHeight,
    clip: thumb ? view.getComputedStyle(thumb).clipPath : '',
  };
  if (thumb && before.clip !== after.clip) {
    thumb.animate([{ clipPath: before.clip }, { clipPath: after.clip }], { duration: 240, easing: EASE_MOVE });
  }
  if (before.height !== after.height) {
    win.animate([{ height: `${before.height}px` }, { height: `${after.height}px` }], { duration: 320, easing: EASE_UI });
  }
  items.forEach((el, i) => {
    if (el.offsetParent === null) return; // not on this side
    const was = before.items[i];
    if (!was) {
      // it arrives with this side (Resume (PDF))
      el.animate([{ opacity: 0, scale: '0.97' }, { opacity: 1, scale: '1' }], { duration: 160, delay: 240, easing: EASE_UI, fill: 'backwards' });
      return;
    }
    const dx = was[0] - el.offsetLeft;
    const dy = was[1] - el.offsetTop;
    if (dx || dy) {
      // the row rides with the window's foot, so it moves on the foot's curve
      el.animate([{ translate: `${dx}px ${dy}px` }, { translate: '0 0' }], { duration: 320, easing: EASE_UI });
    }
  });
  const shown = win.querySelector<HTMLElement>(`[data-collab-side="${side}"]`);
  shown?.animate([{ opacity: 0, translate: '0 4px' }, { opacity: 1, translate: '0 0' }], {
    duration: 160,
    delay: side === 'team' ? 140 : 160,
    easing: EASE_UI,
    fill: 'backwards',
  });
}
