// The old single-page site answered dbenger.com/#experience, #projects, #collaboration and #contact (the resume
// prints #projects). The script inlined at the top of the body of / sends those four to their pages, drops #home and #ebook
// from the address, and leaves every other fragment alone. These tests run the script text the page carries.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HASH_LANDING_SCRIPT } from '../src/scripts/hash-landing';

function run(hash: string) {
  const location = { hash, pathname: '/', search: '', replace: vi.fn() };
  const history = { state: null, replaceState: vi.fn() };
  new Function('location', 'history', HASH_LANDING_SCRIPT)(location, history);
  return { replace: location.replace, replaceState: history.replaceState };
}

describe('hash landing on /', () => {
  afterEach(() => window.history.replaceState(null, '', '/'));

  it.each(['experience', 'projects', 'collaboration', 'contact'])('sends /#%s to its page', (page) => {
    const { replace, replaceState } = run(`#${page}`);
    expect(replace).toHaveBeenCalledExactlyOnceWith(`/${page}`);
    expect(replaceState).not.toHaveBeenCalled();
  });

  it.each(['home', 'ebook'])('clears /#%s from the address and stays on /', (view) => {
    const { replace, replaceState } = run(`#${view}`);
    expect(replace).not.toHaveBeenCalled();
    expect(replaceState).toHaveBeenCalledExactlyOnceWith(null, '', '/');
  });

  it('clears the hash in a real document without adding a history entry', () => {
    window.history.replaceState(null, '', '/?ref=resume#home');
    const entries = window.history.length;
    new Function('location', 'history', HASH_LANDING_SCRIPT)(window.location, window.history);
    expect(window.location.hash).toBe('');
    expect(window.location.href).toBe(`${window.location.origin}/?ref=resume`);
    expect(window.history.length).toBe(entries);
  });

  it('lands an old address followed from / itself, on the change of fragment', () => {
    const location = { hash: '', pathname: '/', search: '', replace: vi.fn() };
    const history = { state: null, replaceState: vi.fn() };
    new Function('location', 'history', HASH_LANDING_SCRIPT)(location, history);
    expect(location.replace).not.toHaveBeenCalled();
    location.hash = '#projects';
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    expect(location.replace).toHaveBeenCalledExactlyOnceWith('/projects');
    location.hash = '#ebook';
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    expect(history.replaceState).toHaveBeenCalledExactlyOnceWith(null, '', '/');
  });

  it.each(['#ask', '#Projects', '#projects/', ''])('leaves %j alone', (hash) => {
    const { replace, replaceState } = run(hash);
    expect(replace).not.toHaveBeenCalled();
    expect(replaceState).not.toHaveBeenCalled();
  });
});
