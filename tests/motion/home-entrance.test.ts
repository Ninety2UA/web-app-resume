// The Home hero's entrance on real markup (Hero and Workstation rendered by Astro's container, in the scene tests'
// JSDOM page): the entrance itself is CSS (home.css), so these tests prove what holdEntrance marks, not the motion. A
// row is held (data-entrance-held, which pauses its animation) while none of it is on screen or the tab is hidden,
// plays on once it is seen, and is let go for good when its rise ends; with reduced motion nothing is marked.
// @vitest-environment node
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { beforeAll, describe, expect, it } from 'vitest';
import Hero from '../../src/components/home/Hero.astro';
import Workstation from '../../src/components/home/Workstation.astro';
import { holdEntrance } from '../../src/motion/scenes/home-entrance';
import { stage } from './harness';

let markup = '';
beforeAll(async () => {
  const container = await AstroContainer.create();
  markup = (await container.renderToString(Hero, {})) + (await container.renderToString(Workstation, {}));
});

const rows = (doc: Document) => [...doc.querySelectorAll<HTMLElement>('[data-home-entrance]')];
const held = (doc: Document) => rows(doc).map((row) => row.hasAttribute('data-entrance-held'));
const end = (s: Awaited<ReturnType<typeof stage>>, row: Element, animationName: string) => {
  const event = new s.win.Event('animationend', { bubbles: true });
  Object.assign(event, { animationName });
  row.dispatchEvent(event);
};

describe('the Home entrance', () => {
  it('marks the six rows of the film: the name, the sentence, the buttons, the toolbar, the note, the workstation', async () => {
    const s = await stage(markup);
    expect(rows(s.doc).map((row) => row.className.split(' ')[0])).toEqual([
      'home-hero__title',
      'home-hero__sentence',
      'home-hero__actions',
      'home-hero__toolbar',
      'home-hero__note',
      'home-station',
    ]);
  });

  it('holds a row while none of it is on screen and plays it once it is seen', async () => {
    const s = await stage(markup);
    holdEntrance(s.doc, { win: s.win });
    // JSDOM lays nothing out, so every row starts off screen and held, as on a page opened at #ask
    expect(held(s.doc)).toEqual([true, true, true, true, true, true]);
    const [title, , , , , station] = rows(s.doc);
    s.show(title, 0.4);
    expect(held(s.doc)).toEqual([false, true, true, true, true, true]);
    for (const row of rows(s.doc)) s.show(row, 1);
    expect(held(s.doc)).toEqual([false, false, false, false, false, false]);
    s.show(station, 0);
    expect(held(s.doc)).toEqual([false, false, false, false, false, true]);
  });

  it('holds every row while the tab is hidden', async () => {
    const s = await stage(markup);
    holdEntrance(s.doc, { win: s.win });
    for (const row of rows(s.doc)) s.show(row, 1);
    s.tab(false);
    expect(held(s.doc)).toEqual([true, true, true, true, true, true]);
    s.tab(true);
    expect(held(s.doc)).toEqual([false, false, false, false, false, false]);
  });

  it('lets a row go when its rise ends, not when a shorter fade on it ends', async () => {
    const s = await stage(markup);
    holdEntrance(s.doc, { win: s.win });
    const [title, , actions] = rows(s.doc);
    for (const row of rows(s.doc)) s.show(row, 1);
    end(s, actions, 'home-fade');
    end(s, title, 'home-rise');
    s.tab(false);
    expect(held(s.doc)).toEqual([false, true, true, true, true, true]);
  });

  it('with reduced motion marks nothing: there is no entrance to hold', async () => {
    const s = await stage(markup, { reduce: true });
    holdEntrance(s.doc, { win: s.win });
    s.tab(false);
    expect(held(s.doc)).toEqual([false, false, false, false, false, false]);
    expect(s.observed()).toEqual([]);
  });
});
