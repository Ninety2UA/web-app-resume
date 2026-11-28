// @vitest-environment jsdom
// The clocks in the computers' title bars keep no timer while the tab is hidden (as every motion piece stops then) and
// set the time again the moment it is shown.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { startClocks } from '../src/components/shell/clock';

describe('the title-bar clocks', () => {
  afterEach(() => {
    vi.useRealTimers();
    Reflect.deleteProperty(document, 'hidden');
    document.body.innerHTML = '';
  });

  it('set no timer while the tab is hidden, and the time again when it is shown', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-28T10:00:30Z'));
    document.body.innerHTML = '<span data-clock-time></span>';
    let hidden = false;
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
    startClocks(document);
    const slot = document.querySelector('[data-clock-time]')!;
    expect(slot.textContent).toBe('11:00');
    expect(vi.getTimerCount()).toBe(1);
    hidden = true;
    document.dispatchEvent(new Event('visibilitychange'));
    expect(vi.getTimerCount()).toBe(0);
    vi.setSystemTime(new Date('2026-11-28T10:05:10Z'));
    hidden = false;
    document.dispatchEvent(new Event('visibilitychange'));
    expect(slot.textContent).toBe('11:05');
    expect(vi.getTimerCount()).toBe(1);
  });
});
