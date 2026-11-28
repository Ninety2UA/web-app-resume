/**
 * The clock in every computer's title bar: the time alone, no city, since the site does not say where Dominik
 * lives. The HTML holds an empty slot of fixed width; the time (24-hour, Central European Time) fills in after load
 * and again on each new minute. Geist's tabular
 * figures make every time as wide as any other, and the slot is that wide from the first paint, so nothing moves.
 */
const FORMAT = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Berlin',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export function fillClocks(root: ParentNode, now: Date): void {
  const time = FORMAT.format(now);
  for (const slot of root.querySelectorAll<HTMLElement>('[data-clock-time]')) {
    if (slot.textContent !== time) slot.textContent = time;
  }
}

/** One timer for every clock on the page, woken just after each minute turns; none while the tab is hidden, and the
 * time is set again the moment it is shown. */
export function startClocks(doc: Document = document): void {
  if (!doc.querySelector('[data-clock-time]')) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tick = () => {
    clearTimeout(timer);
    if (doc.hidden) return;
    const now = new Date();
    fillClocks(doc, now);
    timer = setTimeout(tick, 60_000 - (now.getSeconds() * 1000 + now.getMilliseconds()) + 50);
  };
  doc.addEventListener('visibilitychange', tick);
  tick();
}
