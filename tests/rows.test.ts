// The shared row engine (src/scripts/rows.ts): a filter of radio cells, an index with a scroll spy, rows whose panels
// open, deep links, targets elsewhere on the page and the phone index sheet, all driven by data attributes. The
// fixture below is a generic list (four items in two groups), not the Experience page, so the tests also show that
// nothing in the engine knows which page it runs on. jsdom has no layout, no IntersectionObserver, no dialog and no
// Web Animations: the engine runs without them (rows open and close at once), and the tests stand in where needed.
// The real-browser checks (landing line, sheet gestures, Safari's engine) are in experience.built.test.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initRows, type Rows } from '../src/scripts/rows';

const FIXTURE = `
<button type="button" id="hero-gamma" data-rows-target="gamma" tabindex="-1">Gamma folder</button>
<section data-rows id="root">
  <fieldset data-rows-filter>
    <legend>Filter the list</legend>
    <label><input type="radio" name="f" value="all" checked> All 4</label>
    <label><input type="radio" name="f" value="a"> A 2</label>
    <label><input type="radio" name="f" value="b"> B 2</label>
  </fieldset>
  <p role="status" data-rows-status="{count} of {total} shown" id="status"></p>
  <nav data-rows-index id="index" aria-label="Index">
    <span data-rows-rule></span>
    <ul>
      <li data-rows-entry><a href="#alpha"><span>2025</span> <span>Alpha</span></a></li>
      <li data-rows-entry><a href="#beta"><span>2021</span> <span>Beta</span></a></li>
    </ul>
    <div data-rows-index-group id="index-more">
      <p>More</p>
      <ul>
        <li data-rows-entry><a href="#gamma"><span>2017</span> <span>Gamma</span></a></li>
        <li data-rows-entry><a href="#delta"><span>2013</span> <span>Delta</span></a></li>
      </ul>
    </div>
  </nav>
  <div data-rows-list>
    <div data-rows-group id="group-main">
      <div data-rows-item id="alpha" data-rows-tags="a b">
        <h2><button type="button" data-rows-toggle aria-expanded="true" aria-controls="alpha-panel">Alpha</button></h2>
        <div data-rows-panel id="alpha-panel">Alpha text</div>
      </div>
      <div data-rows-item id="beta" data-rows-tags="a">
        <h2><button type="button" data-rows-toggle aria-expanded="false" aria-controls="beta-panel">Beta</button></h2>
        <div data-rows-panel id="beta-panel" hidden="until-found">Beta text</div>
      </div>
    </div>
    <div data-rows-group id="group-more">
      <h2>More</h2>
      <div data-rows-item id="gamma" data-rows-tags="b">
        <h2><button type="button" data-rows-toggle aria-expanded="false" aria-controls="gamma-panel">Gamma</button></h2>
        <div data-rows-panel id="gamma-panel" hidden="until-found">Gamma text</div>
      </div>
      <div data-rows-item id="delta"><h2>Delta</h2></div>
    </div>
  </div>
  <div data-rows-bar id="bar">
    <span data-rows-bar-label id="bar-label"></span>
    <button type="button" data-rows-sheet-open aria-controls="sheet" aria-expanded="false" id="chevron">Index</button>
  </div>
  <dialog data-rows-sheet id="sheet">
    <button type="button" data-rows-sheet-close id="sheet-close">Close</button>
    <nav data-rows-index aria-label="Index">
      <ul>
        <li data-rows-entry><a href="#alpha"><span>2025</span> <span>Alpha</span></a></li>
        <li data-rows-entry><a href="#beta"><span>2021</span> <span>Beta</span></a></li>
        <li data-rows-entry><a href="#gamma"><span>2017</span> <span>Gamma</span></a></li>
        <li data-rows-entry><a href="#delta"><span>2013</span> <span>Delta</span></a></li>
      </ul>
    </nav>
  </dialog>
</section>`;

const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector<T & Element>(sel)!;
const tick = () => new Promise((ok) => setTimeout(ok, 0));
const expanded = (slug: string) => $(`#${slug} [data-rows-toggle]`).getAttribute('aria-expanded');
const panelHidden = (slug: string) => $(`#${slug}-panel`).getAttribute('hidden');
const visibleItems = () => [...document.querySelectorAll('[data-rows-list] [data-rows-item]')].filter((e) => !e.hasAttribute('hidden')).map((e) => e.id);
const visibleEntries = (index = '#index') =>
  [...document.querySelectorAll(`${index} [data-rows-entry]`)].filter((e) => !e.hasAttribute('hidden')).map((e) => e.textContent!.trim().split(/\s+/).pop());
const choose = (value: string) => {
  const input = $<HTMLInputElement>(`[data-rows-filter] input[value="${value}"]`);
  input.checked = true;
  input.dispatchEvent(new Event('change', { bubbles: true }));
};
const checkedFilter = () => $<HTMLInputElement>('[data-rows-filter] input:checked').value;

let rows: Rows | undefined;
let scrolled: string[];

beforeEach(() => {
  history.replaceState(null, '', '/experience');
  document.body.innerHTML = FIXTURE;
  scrolled = [];
  // jsdom has no layout: scrolling is recorded by the element it was asked of
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this.id);
  };
});

afterEach(() => {
  rows?.destroy();
  rows = undefined;
  vi.unstubAllGlobals();
});

describe('the filter', () => {
  it('shows only the items that carry the chosen tag, and the index follows', () => {
    rows = initRows($('#root'));
    choose('a');
    expect(visibleItems()).toEqual(['alpha', 'beta']);
    expect(visibleEntries()).toEqual(['Alpha', 'Beta']);
    expect(rows.filter).toBe('a');

    choose('b');
    expect(visibleItems()).toEqual(['alpha', 'gamma']);
    expect(visibleEntries()).toEqual(['Alpha', 'Gamma']);

    choose('all');
    expect(visibleItems()).toEqual(['alpha', 'beta', 'gamma', 'delta']);
    expect(visibleEntries()).toEqual(['Alpha', 'Beta', 'Gamma', 'Delta']);
  });

  it('says how many items a chosen filter shows, in the status line, and says nothing on load', () => {
    rows = initRows($('#root'));
    expect($('#status').textContent).toBe('');
    choose('a');
    expect($('#status').textContent).toBe('2 of 4 shown');
    choose('all');
    expect($('#status').textContent).toBe('4 of 4 shown');
  });

  it('keeps the filtered items in the document, hidden', () => {
    rows = initRows($('#root'));
    choose('a');
    expect(document.getElementById('gamma')?.hasAttribute('hidden')).toBe(true);
    expect(document.getElementById('delta')?.hasAttribute('hidden')).toBe(true);
    expect(document.querySelectorAll('[data-rows-item]').length).toBe(4);
  });

  it('takes a group head away with its last item, in the list and in the index', () => {
    rows = initRows($('#root'));
    choose('a');
    expect($('#group-more').hasAttribute('hidden')).toBe(true);
    expect($('#index-more').hasAttribute('hidden')).toBe(true);
    expect($('#group-main').hasAttribute('hidden')).toBe(false);

    choose('b');
    expect($('#group-more').hasAttribute('hidden')).toBe(false);
    expect($('#index-more').hasAttribute('hidden')).toBe(false);
  });

  it('tells the stylesheet which cell is chosen, for the sliding fill', () => {
    rows = initRows($('#root'));
    expect($('[data-rows-filter]').style.getPropertyValue('--rows-choice')).toBe('0');
    choose('b');
    expect($('[data-rows-filter]').style.getPropertyValue('--rows-choice')).toBe('2');
  });

  it('applies a choice the browser restored before the script ran', () => {
    $<HTMLInputElement>('[data-rows-filter] input[value="b"]').checked = true;
    rows = initRows($('#root'));
    expect(visibleItems()).toEqual(['alpha', 'gamma']);
  });

  it('keeps each row open or closed through a change of filter', () => {
    rows = initRows($('#root'));
    choose('b');
    choose('all');
    expect(expanded('alpha')).toBe('true');
    expect(expanded('beta')).toBe('false');
  });
});

describe('rows that open', () => {
  it('opens and closes a row from its button, and several rows can be open at once', () => {
    rows = initRows($('#root'));
    $('#beta [data-rows-toggle]').click();
    expect(expanded('beta')).toBe('true');
    expect(panelHidden('beta')).toBeNull();
    expect(expanded('alpha')).toBe('true');
    expect($('#beta').hasAttribute('data-open')).toBe(true);

    $('#beta [data-rows-toggle]').click();
    expect(expanded('beta')).toBe('false');
    expect(panelHidden('beta')).toBe('until-found');
    expect($('#beta').hasAttribute('data-open')).toBe(false);
  });

  it('opens a closed row when find in page reaches its text (beforematch)', () => {
    rows = initRows($('#root'));
    $('#gamma-panel').dispatchEvent(new Event('beforematch'));
    expect(expanded('gamma')).toBe('true');
    expect($('#gamma').hasAttribute('data-open')).toBe(true);
  });

  it('falls back to plain toggles where beforematch is missing (Safari)', () => {
    const descriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'onbeforematch');
    delete (HTMLElement.prototype as { onbeforematch?: unknown }).onbeforematch;
    try {
      expect('onbeforematch' in document.body).toBe(false);
      rows = initRows($('#root'));
      // such a browser treats until-found as plain hidden; the buttons still open and close the panels
      $('#beta [data-rows-toggle]').click();
      expect(panelHidden('beta')).toBeNull();
      expect(expanded('beta')).toBe('true');
      $('#beta [data-rows-toggle]').click();
      expect(panelHidden('beta')).toBe('until-found');
      expect(expanded('beta')).toBe('false');
    } finally {
      if (descriptor) Object.defineProperty(HTMLElement.prototype, 'onbeforematch', descriptor);
    }
  });
});

describe('deep links', () => {
  it('opens the row named in the address on load and scrolls it to its landing line', async () => {
    history.replaceState(null, '', '/experience#beta');
    rows = initRows($('#root'));
    expect(expanded('beta')).toBe('true');
    await tick();
    expect(scrolled).toEqual(['beta']);
    expect($('#index a[href="#beta"]').getAttribute('aria-current')).toBe('true');
  });

  it('opens the next row a later hashchange names, and leaves the first one open', async () => {
    history.replaceState(null, '', '/experience#beta');
    rows = initRows($('#root'));
    await tick();
    history.replaceState(null, '', '/experience#gamma');
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    await tick();
    expect(expanded('gamma')).toBe('true');
    expect(expanded('beta')).toBe('true');
    expect(scrolled.at(-1)).toBe('gamma');
  });

  it('resets the filter to all when the address names a row the filter hides, then opens it', async () => {
    rows = initRows($('#root'));
    choose('a');
    expect(visibleItems()).not.toContain('gamma');
    history.replaceState(null, '', '/experience#gamma');
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    await tick();
    expect(checkedFilter()).toBe('all');
    expect(visibleItems()).toEqual(['alpha', 'beta', 'gamma', 'delta']);
    expect(expanded('gamma')).toBe('true');
    expect(scrolled.at(-1)).toBe('gamma');
  });

  it('leaves the page alone for an address that names no row', async () => {
    history.replaceState(null, '', '/experience#content');
    rows = initRows($('#root'));
    await tick();
    expect(scrolled).toEqual([]);
    expect(expanded('beta')).toBe('false');
  });
});

describe('the toggles', () => {
  it('arrive disabled with no state and are enabled with the state of their panels', () => {
    for (const toggle of document.querySelectorAll<HTMLButtonElement>('[data-rows-toggle]')) {
      toggle.removeAttribute('aria-expanded');
      toggle.disabled = true;
    }
    rows = initRows($('#root'));
    const states = [...document.querySelectorAll<HTMLButtonElement>('[data-rows-toggle]')].map((t) => [
      t.getAttribute('aria-controls'),
      t.getAttribute('aria-expanded'),
      t.disabled,
    ]);
    expect(states).toEqual(
      [...document.querySelectorAll<HTMLElement>('[data-rows-panel]')].map((p) => [p.id, String(!p.hasAttribute('hidden')), false]),
    );
  });
});

describe('the index', () => {
  it('leaves a click with a modifier to the browser: a new tab opens the row there, this page stays as it is', () => {
    rows = initRows($('#root'));
    for (const modifier of ['metaKey', 'ctrlKey', 'shiftKey', 'altKey']) {
      const click = new MouseEvent('click', { bubbles: true, cancelable: true, [modifier]: true });
      $('#index a[href="#gamma"]').dispatchEvent(click);
      expect(click.defaultPrevented, modifier).toBe(false);
    }
    expect(scrolled).toEqual([]);
    expect(expanded('gamma')).toBe('false');
    // a plain click still opens the row here
    $('#index a[href="#gamma"]').click();
    expect(expanded('gamma')).toBe('true');
  });

  it('opens the row, scrolls to it, moves focus to its button and writes the address in place', async () => {
    rows = initRows($('#root'));
    const replace = vi.spyOn(history, 'replaceState');
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    $('#index a[href="#gamma"]').dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
    expect(expanded('gamma')).toBe('true');
    expect(scrolled.at(-1)).toBe('gamma');
    expect(document.activeElement).toBe($('#gamma [data-rows-toggle]'));
    expect(replace).toHaveBeenCalledWith(history.state, '', '#gamma');
    expect($('#index a[href="#gamma"]').getAttribute('aria-current')).toBe('true');
    expect($('#index a[href="#alpha"]').hasAttribute('aria-current')).toBe(false);
    replace.mockRestore();
  });

  it('scrolls to a row with nothing to open and focuses its heading, kept out of the Tab order', () => {
    rows = initRows($('#root'));
    $('#index a[href="#delta"]').click();
    expect(scrolled.at(-1)).toBe('delta');
    // the next Tab goes on from the chosen row, not back to the first row after the index
    expect(document.activeElement).toBe($('#delta h2'));
    expect($('#delta h2').getAttribute('tabindex')).toBe('-1');
  });
});

describe('the scroll spy', () => {
  type Entry = { target: Element; isIntersecting: boolean };
  let observe: ((entries: Entry[]) => void) | undefined;
  let rootMargin: string | undefined;

  beforeEach(() => {
    observe = undefined;
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(cb: (entries: Entry[]) => void, options: { rootMargin?: string }) {
          observe = cb;
          rootMargin = options.rootMargin;
        }
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });

  it('marks the row crossing the reading line in every index and names it in the bar', () => {
    rows = initRows($('#root'));
    expect(rootMargin).toBe('-96px 0px -70% 0px');
    observe!([{ target: $('#beta'), isIntersecting: true }]);
    expect($('#index a[href="#beta"]').getAttribute('aria-current')).toBe('true');
    expect($('#sheet a[href="#beta"]').getAttribute('aria-current')).toBe('true');
    expect(rows.active).toBe('beta');
    expect($('#bar-label').textContent!.replace(/\s+/g, ' ').trim()).toBe('2021 Beta');

    observe!([{ target: $('#beta'), isIntersecting: false }, { target: $('#gamma'), isIntersecting: true }]);
    expect($('#index a[href="#gamma"]').getAttribute('aria-current')).toBe('true');
    expect($('#index a[href="#beta"]').hasAttribute('aria-current')).toBe(false);
  });

  it('marks the first row shown while the list is still below the reading line, as the boards draw it', () => {
    rows = initRows($('#root'));
    // jsdom has no layout: the list sits below the line when its rows are 500 px down
    for (const id of ['#alpha', '#beta', '#gamma'])
      $(id).getBoundingClientRect = () => ({ top: 500, bottom: 560, left: 0, right: 0, width: 0, height: 60, x: 0, y: 500, toJSON() {} }) as DOMRect;
    observe!([{ target: $('#alpha'), isIntersecting: false }]);
    expect($('#index a[href="#alpha"]').getAttribute('aria-current')).toBe('true');
    expect(rows.active).toBe('alpha');
  });

  it('marks the row the root names in data-rows-initial while the list is below the line, and the bar names it', () => {
    $('#root').setAttribute('data-rows-initial', 'gamma');
    rows = initRows($('#root'));
    for (const id of ['#alpha', '#beta', '#gamma'])
      $(id).getBoundingClientRect = () => ({ top: 500, bottom: 560, left: 0, right: 0, width: 0, height: 60, x: 0, y: 500, toJSON() {} }) as DOMRect;
    observe!([{ target: $('#alpha'), isIntersecting: false }]);
    expect(rows.active).toBe('gamma');
    expect($('#index a[href="#gamma"]').getAttribute('aria-current')).toBe('true');
    expect($('#index a[href="#alpha"]').hasAttribute('aria-current')).toBe(false);
    expect($('#bar-label').textContent!.replace(/\s+/g, ' ').trim()).toBe('2017 Gamma');
    // once the reader reaches the rows, the spy follows them as before
    observe!([{ target: $('#alpha'), isIntersecting: true }]);
    expect(rows.active).toBe('alpha');
  });

  it('falls back to the first row shown when the filter hides the row the root names', () => {
    $('#root').setAttribute('data-rows-initial', 'gamma');
    rows = initRows($('#root'));
    choose('a');
    for (const id of ['#alpha', '#beta'])
      $(id).getBoundingClientRect = () => ({ top: 500, bottom: 560, left: 0, right: 0, width: 0, height: 60, x: 0, y: 500, toJSON() {} }) as DOMRect;
    observe!([{ target: $('#alpha'), isIntersecting: false }]);
    expect(rows.active).toBe('alpha');
  });

  it('moves the mark to the first row shown when the filter hides the row being read, with no observer call', () => {
    rows = initRows($('#root'));
    observe!([{ target: $('#beta'), isIntersecting: true }]);
    expect(rows.active).toBe('beta');
    // the page is held still: the observer has nothing new to report, so the filter itself moves the mark
    choose('b');
    expect(visibleItems()).toEqual(['alpha', 'gamma']);
    expect(rows.active).toBe('alpha');
    expect($('#index a[href="#alpha"]').getAttribute('aria-current')).toBe('true');
    expect($('#index a[href="#beta"]').hasAttribute('aria-current')).toBe(false);
    expect($('#bar-label').textContent!.replace(/\s+/g, ' ').trim()).toBe('2025 Alpha');
    // a filter that keeps the row being read leaves the mark where it is
    observe!([{ target: $('#alpha'), isIntersecting: false }, { target: $('#gamma'), isIntersecting: true }]);
    expect(rows.active).toBe('gamma');
    choose('all');
    expect(rows.active).toBe('gamma');
  });

  it('keeps a band to watch on a screen too short for the foot inset, and follows the window as it grows', () => {
    // a phone on its side: 30% of 200 px is 60 px, above the 96 px line, so the 70% inset would leave no band at all
    vi.stubGlobal('innerHeight', 200);
    rows = initRows($('#root'));
    expect(rootMargin).toBe('-96px 0px -103px 0px');
    vi.stubGlobal('innerHeight', 768);
    window.dispatchEvent(new Event('resize'));
    expect(rootMargin).toBe('-96px 0px -70% 0px');
  });

  it('takes the reading line from the root when the page sets one', () => {
    $('#root').setAttribute('data-rows-spy-margin', '-80px 0px -60% 0px');
    rows = initRows($('#root'));
    expect(rootMargin).toBe('-80px 0px -60% 0px');
  });
});

describe('targets elsewhere on the page', () => {
  it('a click on a target opens its row, resetting a filter that hides it', async () => {
    rows = initRows($('#root'));
    choose('a');
    $('#hero-gamma').click();
    await tick();
    expect(checkedFilter()).toBe('all');
    expect(expanded('gamma')).toBe('true');
    expect(scrolled.at(-1)).toBe('gamma');
  });

  /** Web Animations stand-ins (jsdom has none): an animation ends only when told to, and a cancel rejects, as in a browser. */
  function fakeAnimations() {
    type Fake = { finished: Promise<unknown>; cancel(): void; finish(): void };
    const running = new Map<Element, Fake[]>();
    const proto = HTMLElement.prototype as unknown as Record<string, unknown>;
    proto.animate = function (this: Element) {
      let ok!: (a: unknown) => void;
      let no!: (e: unknown) => void;
      const finished = new Promise((resolve, reject) => ((ok = resolve), (no = reject)));
      finished.catch(() => {});
      const drop = () => running.set(this, (running.get(this) ?? []).filter((a) => a !== animation));
      const animation: Fake = {
        finished,
        cancel: () => (drop(), no(new DOMException('cancelled', 'AbortError'))),
        finish: () => (drop(), ok(animation)),
      };
      running.set(this, [...(running.get(this) ?? []), animation]);
      return animation;
    };
    proto.getAnimations = function (this: Element) {
      return [...(running.get(this) ?? [])];
    };
    return {
      async finishAll() {
        for (const list of running.values()) for (const a of [...list]) a.finish();
        await tick();
      },
      restore() {
        delete proto.animate;
        delete proto.getAnimations;
      },
    };
  }

  it('a target the new choice hides, reached while the list fades to it, stays shown when the fade ends', async () => {
    const fades = fakeAnimations();
    try {
      rows = initRows($('#root'));
      // the visitor chooses A, which hides Gamma, and a target asks for Gamma before the fade has applied A
      choose('a');
      $('#hero-gamma').click();
      await tick();
      await fades.finishAll();
      expect(checkedFilter()).toBe('all');
      expect(visibleItems()).toEqual(['alpha', 'beta', 'gamma', 'delta']);
      expect(expanded('gamma')).toBe('true');
    } finally {
      fades.restore();
    }
  });

  it('an address the shown filter hides, reached while the list fades to another choice, stays shown', async () => {
    const fades = fakeAnimations();
    try {
      rows = initRows($('#root'));
      choose('b');
      await fades.finishAll();
      expect(visibleItems()).toEqual(['alpha', 'gamma']);
      // B shows, the visitor chooses A, and an address names Beta, which B hides, before the fade has applied A
      choose('a');
      history.replaceState(null, '', '/experience#beta');
      window.dispatchEvent(new HashChangeEvent('hashchange'));
      await tick();
      await fades.finishAll();
      expect(checkedFilter()).toBe('all');
      expect(visibleItems()).toEqual(['alpha', 'beta', 'gamma', 'delta']);
      expect(expanded('beta')).toBe('true');
    } finally {
      fades.restore();
    }
  });
});

describe('the index sheet', () => {
  // jsdom has no modal dialog: a stand-in that keeps the open attribute and fires close, as browsers do
  beforeEach(() => {
    const proto = HTMLDialogElement.prototype as unknown as Record<string, unknown>;
    proto.showModal = function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
    proto.close = function (this: HTMLDialogElement) {
      if (!this.hasAttribute('open')) return;
      this.removeAttribute('open');
      this.dispatchEvent(new Event('close'));
    };
  });

  const open = () => $<HTMLDialogElement>('#sheet').hasAttribute('open');

  it('opens from the chevron and closes from its close cell, giving focus back to the chevron', async () => {
    rows = initRows($('#root'));
    $('#chevron').click();
    expect(open()).toBe(true);
    expect($('#chevron').getAttribute('aria-expanded')).toBe('true');
    $('#sheet-close').click();
    await tick();
    expect(open()).toBe(false);
    expect($('#chevron').getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe($('#chevron'));
  });

  it('closes on Escape (the dialog cancel event) and gives focus back to the chevron', async () => {
    rows = initRows($('#root'));
    $('#chevron').click();
    $('#sheet').dispatchEvent(new Event('cancel', { cancelable: true }));
    await tick();
    expect(open()).toBe(false);
    expect(document.activeElement).toBe($('#chevron'));
  });

  it('a tap anywhere on the bar opens it', () => {
    rows = initRows($('#root'));
    $('#bar-label').click();
    expect(open()).toBe(true);
  });

  /** A stand-in for the desktop media query (jsdom has no matchMedia) that the test widens and narrows. */
  function fakeDesktop() {
    const listeners = new Set<(e: Event) => void>();
    const query = {
      matches: false,
      media: '(min-width: 64rem)',
      addEventListener: (_: string, fn: (e: Event) => void) => listeners.add(fn),
      removeEventListener: (_: string, fn: (e: Event) => void) => listeners.delete(fn),
    };
    vi.stubGlobal('matchMedia', (media: string) => (media === query.media ? query : { matches: false, addEventListener() {}, removeEventListener() {} }));
    return (matches: boolean) => {
      query.matches = matches;
      for (const fn of listeners) fn(new Event('change'));
    };
  }
  /** jsdom draws nothing: these elements count as shown, as the desktop index is from the breakpoint. */
  const drawn = (...els: Element[]) => {
    for (const el of els) el.getClientRects = () => [{}] as unknown as DOMRectList;
  };

  it('closes when the window widens to the desktop and moves focus to the current entry of the shown index', async () => {
    const widen = fakeDesktop();
    rows = initRows($('#root'));
    rows.reveal('beta');
    drawn(...document.querySelectorAll('#index a'));
    $('#chevron').click();
    $('#sheet a[href="#gamma"]').focus();
    widen(true);
    await tick();
    expect(open()).toBe(false);
    expect($('#chevron').getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe($('#index a[href="#beta"]'));
  });

  it('closes on widening while it is still sliding out, and never hands focus to the hidden chevron', async () => {
    const widen = fakeDesktop();
    rows = initRows($('#root'));
    rows.reveal('beta');
    drawn(...document.querySelectorAll('#index a'));
    $('#chevron').click();
    $('#sheet').setAttribute('data-closing', '');
    widen(true);
    await tick();
    expect(open()).toBe(false);
    expect($('#sheet').hasAttribute('data-closing')).toBe(false);
    expect(document.activeElement).toBe($('#index a[href="#beta"]'));
  });

  it('with no index shown on the desktop, focus goes to the page heading, kept out of the Tab order', async () => {
    const widen = fakeDesktop();
    document.body.insertAdjacentHTML('afterbegin', '<main><h1 id="title">Rows</h1></main>');
    drawn($('#title'));
    rows = initRows($('#root'));
    $('#chevron').click();
    widen(true);
    await tick();
    expect(open()).toBe(false);
    expect(document.activeElement).toBe($('#title'));
    expect($('#title').getAttribute('tabindex')).toBe('-1');
  });

  it('leaves a closed sheet and the phone width alone', async () => {
    const widen = fakeDesktop();
    rows = initRows($('#root'));
    $('#chevron').focus();
    widen(true);
    expect(document.activeElement).toBe($('#chevron'));
    widen(false);
    $('#chevron').click();
    widen(false);
    expect(open()).toBe(true);
  });

  it('choosing a row in the sheet closes it, opens the row and focuses its button', async () => {
    rows = initRows($('#root'));
    $('#chevron').click();
    $('#sheet a[href="#gamma"]').click();
    await tick();
    expect(open()).toBe(false);
    expect(expanded('gamma')).toBe('true');
    expect(scrolled.at(-1)).toBe('gamma');
    expect(document.activeElement).toBe($('#gamma [data-rows-toggle]'));
  });
});

describe('cleaning up', () => {
  it('stops listening once destroyed', () => {
    rows = initRows($('#root'));
    rows.destroy();
    rows = undefined;
    choose('a');
    expect(visibleItems()).toEqual(['alpha', 'beta', 'gamma', 'delta']);
    $('#beta [data-rows-toggle]').click();
    expect(expanded('beta')).toBe('false');
  });
});
