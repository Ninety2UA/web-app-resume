/**
 * The open panels' drawings in motion (rulings 190a and 201): each of the nine full drawings loops its story while its
 * panel is open and at least 15% of it is on screen, on the shared clock. The markup is the still (drawings.ts): what
 * shows without script, under reduced motion and in print, and every loop's time 0 and end.
 *
 * mountScene plays a scene by where it is on the screen alone, and a scene that ends stays ended. A panel loop also
 * follows its row: it stops the moment the row closes, gives its still back once the panel has folded away, and starts
 * from the still each time the row opens again. The rest follows mountScene: it starts after the fonts and a frame,
 * stands still off screen and in a hidden tab, measures again when the width changes, and under reduced motion (also
 * switched on partway) shows the still and asks for no frames.
 */
import { observeBelowHeader } from '../below-header';
import { sharedClock, type Clock } from '../clock';
import { createWriter, REDUCED } from '../scene';
import { awesomeAgentsAndApps, conceptSandbox, pmaxPerformancePack } from './projects-panel-builds';
import { campaignHealth, creativeHealth, geoHealth } from './projects-panel-health';
import type { LoopMaker, PanelLoop } from './projects-panel-kit';
import { agentBlueprint, agentTriforge, pmOperatingSystem } from './projects-panel-workflow';

export const PANEL_LOOPS: Record<string, LoopMaker> = {
  'agent-blueprint': agentBlueprint,
  'agent-triforge': agentTriforge,
  'pm-operating-system': pmOperatingSystem,
  'creative-health': creativeHealth,
  'campaign-health': campaignHealth,
  'geo-health': geoHealth,
  'concept-sandbox': conceptSandbox,
  'pmax-performance-pack': pmaxPerformancePack,
  'awesome-agents-and-apps': awesomeAgentsAndApps,
};

/** The width the full drawings are drawn at, in drawing units. */
const BOX = 292;

export interface PanelLoopHandle {
  /** The loop's own time, in seconds. */
  readonly time: number;
  /** True while it asks the clock for frames. */
  readonly playing: boolean;
}

export interface PanelOptions {
  win?: Window;
  clock?: Clock;
}

/** Builds one drawing's loop over its markup, with a writer that can give the still back. */
export function panelLoop(svg: SVGSVGElement, slug: string) {
  const w = createWriter();
  let scale = 1;
  const loop: PanelLoop = PANEL_LOOPS[slug](svg, { w, dash: () => scale });
  return {
    loop,
    /** Reads the drawing's scale, for its dashes (1 where there is no layout). */
    measure() {
      const width = svg.getBoundingClientRect().width;
      scale = width > 0 ? width / BOX : 1;
    },
    still: () => w.restore(),
  };
}

export function mountPanelLoop(svg: SVGSVGElement, options: PanelOptions = {}): PanelLoopHandle | null {
  const slug = svg.getAttribute('data-panel-drawing') ?? '';
  const item = svg.closest('[data-rows-item]');
  const panel = svg.closest('[data-rows-panel]');
  if (!PANEL_LOOPS[slug] || !item || !panel) return null;
  const doc = svg.ownerDocument;
  const win = (options.win ?? doc.defaultView) as Window & typeof globalThis;
  const clock = options.clock ?? sharedClock(win);
  const reduce = win.matchMedia(REDUCED);
  let built: ReturnType<typeof panelLoop> | null = null;
  let t = 0;
  let ready = false;
  let waiting = false;
  let seen = typeof win.IntersectionObserver !== 'function';
  let playing = false;
  const open = () => item.hasAttribute('data-open');

  const tick = (dt: number) => {
    if (!built) return;
    t = (t + dt) % built.loop.length;
    built.loop.frame(t);
  };
  const update = () => {
    const go = ready && open() && seen && !doc.hidden && !reduce.matches;
    if (go === playing) return;
    playing = go;
    if (go) clock.add(tick);
    else clock.remove(tick);
  };
  /** Back to the still: time 0, and every value the loop wrote undone. */
  const settle = () => {
    t = 0;
    built?.still();
  };
  const begin = () => {
    waiting = false;
    if (reduce.matches) return;
    if (!built) {
      built = panelLoop(svg, slug);
      try {
        win.performance.mark?.(`motion:projects-panel-${slug}`);
      } catch {
        // a timeline without marks changes nothing on the page
      }
    }
    built.measure();
    ready = true;
    update();
  };
  /** Starts after the fonts and one frame, so the first paint has already happened. */
  const arm = () => {
    if (waiting || ready) return;
    waiting = true;
    (doc.fonts?.ready ?? Promise.resolve()).then(() => win.requestAnimationFrame(begin));
  };

  if (!reduce.matches) arm();
  reduce.addEventListener?.('change', () => {
    if (reduce.matches) {
      ready = false;
      update();
      settle();
    } else arm();
  });
  // the row: closing stops the loop where it is (the panel folds away under it); once the panel is hidden the still
  // comes back; opening starts again from the still
  let wasOpen = open();
  new win.MutationObserver(() => {
    const now = open();
    if (now !== wasOpen && now) settle();
    wasOpen = now;
    if (!now && panel.hasAttribute('hidden')) settle();
    update();
  }).observe(item, { attributes: true, subtree: true, attributeFilter: ['data-open', 'hidden'] });
  if (!seen) {
    // measured below the sticky header, which covers the top of the screen (Sol, round 26)
    observeBelowHeader(
      doc,
      win,
      (entries: IntersectionObserverEntry[]) => {
        const last = entries[entries.length - 1];
        // 15% exactly, the observer's own threshold: with a margin below it a report of 14.9% counted as seen, and no
        // threshold below 15% reported the drawing leaving after that (Astra, round 31: it played at 3%)
        seen = last.isIntersecting && last.intersectionRatio >= 0.15;
        update();
      },
      { threshold: [0, 0.15] },
    ).observe(svg);
  }
  // a new width changes how long a screen pixel of dash is: measure again where the loop is
  if (typeof win.ResizeObserver === 'function') {
    let width = -1;
    new win.ResizeObserver((entries) => {
      const now = Math.round(entries[entries.length - 1].contentRect.width);
      const was = width;
      width = now;
      if (was < 0 || now === was || now === 0 || !built || !ready) return;
      win.requestAnimationFrame(() => {
        built?.measure();
        if (t > 0) built?.loop.frame(t);
      });
    }).observe(svg);
  }
  doc.addEventListener('visibilitychange', update);
  // print shows every panel, so each drawing goes back to its still first; an open one plays on from there
  win.addEventListener('beforeprint', settle);

  return {
    get time() {
      return t;
    },
    get playing() {
      return playing;
    },
  };
}

/** Every panel drawing on the page. */
export function mountPanelLoops(doc: Document = document, options: PanelOptions = {}): PanelLoopHandle[] {
  return [...doc.querySelectorAll<SVGSVGElement>('svg[data-panel-drawing]')]
    .map((svg) => mountPanelLoop(svg, options))
    .filter((h): h is PanelLoopHandle => h !== null);
}
