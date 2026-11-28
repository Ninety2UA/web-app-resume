/**
 * The Projects hero computer (the selection board's "Hero visual (computer, Projects edition)", desktop 704 x 488 and
 * phone 358 x 400): the ten projects as icons in two columns, the browser window open on agent-triforge.dbenger.com
 * over the dock, and the Agent pointer on the live page. The page draws this still frame, which is also the
 * reduced-motion frame; the motion (the design workspace's round2/og-motion/projects-hero, where the Agent goes over
 * Agent Blueprint, opens Agent Triforge, reads its page and minimizes it) plays over it on the shared clock
 * (src/motion/scenes/projects-hero.ts).
 *
 * Coordinates are the board's: desktop on the 702 x 446 screen, phone on the 356 x 358 screen. Icon slots are 160
 * wide on the desktop (two columns at x 0 and 542, 80 px apart, 94 after a two-line label) and 118 on the phone (the
 * first six icons, two rows of three at y 10 and 110). The other four icons are not on the phone screen.
 */
import type { ProjectSlug } from '../../content/projects';

export interface SceneIcon {
  readonly id: ProjectSlug;
  /** The 28 x 28 glyph, inner SVG markup (stroke 1.3, ink only). */
  readonly glyph: string;
  /** The label is the project's name from projects.ts; it breaks after this many words where the board breaks it. */
  readonly breakAfter?: number;
  /** Top left of the icon's slot. */
  readonly desk: readonly [number, number];
  readonly phone: readonly [number, number] | null;
  /** The label carries the selected (tag) fill: the project the Agent opened. */
  readonly selected?: boolean;
}

const INK = '#09090B';
const WHITE = '#FFFFFF';
const s = `stroke="${INK}" stroke-width="1.3"`;

export const SCENE = {
  icons: [
    {
      id: 'agent-blueprint',
      desk: [0, 10],
      phone: [1, 10],
      glyph: `<path d="M9 4V24" fill="none" ${s}/><rect x="6.5" y="2.5" width="5" height="5" fill="${WHITE}" ${s}/><rect x="6.5" y="11.5" width="5" height="5" fill="${WHITE}" ${s}/><rect x="6.5" y="20.5" width="5" height="5" fill="${INK}" ${s}/><path d="M12 5H20M12 14H24M12 23H18" fill="none" ${s} stroke-dasharray="2 2"/>`,
    },
    {
      id: 'agent-triforge',
      desk: [0, 90],
      phone: [119, 10],
      selected: true,
      glyph: `<path d="M14 7L6 21H22Z" fill="none" ${s} stroke-dasharray="2 2"/><circle cx="14" cy="6" r="3.2" fill="${INK}" ${s}/><circle cx="5.5" cy="21.5" r="3.2" fill="${WHITE}" ${s}/><circle cx="22.5" cy="21.5" r="3.2" fill="${WHITE}" ${s}/>`,
    },
    {
      id: 'pm-operating-system',
      breakAfter: 2,
      desk: [0, 170],
      phone: [237, 10],
      glyph: `<path d="M14 4L25 9.5L14 15L3 9.5Z" fill="${WHITE}" ${s} stroke-linejoin="round"/><path d="M3 14L14 19.5L25 14" fill="none" ${s} stroke-linejoin="round"/><path d="M3 18.5L14 24L25 18.5" fill="none" ${s} stroke-linejoin="round"/>`,
    },
    {
      id: 'concept-sandbox',
      desk: [0, 264],
      phone: null,
      glyph: `<rect x="3.5" y="3.5" width="12" height="12" fill="none" ${s} stroke-dasharray="2 2"/><rect x="11.5" y="11.5" width="13" height="13" fill="${WHITE}" ${s}/><path d="M14.5 15.5H21.5M14.5 18.5H21.5M14.5 21.5H18.5" fill="none" ${s}/>`,
    },
    {
      id: 'pmax-performance-pack',
      breakAfter: 1,
      desk: [0, 344],
      phone: null,
      glyph: `<path d="M2.5 11.5H7.5M2.5 15.5H8.5M2.5 19.5H7.5" fill="none" ${s}/><path d="M6.5 13L9 15.5L6.5 18" fill="none" ${s}/><ellipse cx="18" cy="8" rx="7" ry="2.5" fill="${WHITE}" ${s}/><path d="M11 8V20C11 21.4 14.1 22.5 18 22.5C21.9 22.5 25 21.4 25 20V8" fill="none" ${s}/><path d="M11 14C11 15.4 14.1 16.5 18 16.5C21.9 16.5 25 15.4 25 14" fill="none" ${s}/>`,
    },
    {
      id: 'my-system',
      desk: [542, 10],
      phone: [1, 110],
      glyph: `<rect x="2.5" y="3.5" width="9" height="7" fill="none" ${s}/><rect x="16.5" y="3.5" width="9" height="7" fill="${INK}" ${s}/><rect x="2.5" y="17.5" width="9" height="7" fill="none" ${s}/><rect x="16.5" y="17.5" width="9" height="7" fill="none" ${s}/><path d="M11.5 7H16.5M7 10.5V17.5M21 10.5V17.5M11.5 21H16.5" fill="none" ${s} stroke-dasharray="2 1.5"/>`,
    },
    {
      id: 'creative-health',
      desk: [542, 90],
      phone: [119, 110],
      glyph: `<rect x="3.5" y="4.5" width="21" height="16" fill="none" ${s} stroke-linejoin="round"/><path d="M3.5 16L9 11L14 15L18 12L24.5 17" fill="none" ${s} stroke-linejoin="round"/><path d="M8 25H20" fill="none" ${s} stroke-linejoin="round"/>`,
    },
    {
      id: 'campaign-health',
      desk: [542, 170],
      phone: [237, 110],
      glyph: `<path d="M2.5 15H8L11 8L16 21L19 13H25.5" fill="none" ${s} stroke-linejoin="round"/><circle cx="14" cy="14" r="11.5" fill="none" ${s} stroke-linejoin="round" stroke-dasharray="2 2"/>`,
    },
    {
      id: 'geo-health',
      desk: [542, 250],
      phone: null,
      glyph: `<circle cx="14" cy="14" r="11" fill="none" ${s}/><ellipse cx="14" cy="14" rx="5" ry="11" fill="none" ${s}/><path d="M3 14H25M5 8.5H23M5 19.5H23" fill="none" ${s}/>`,
    },
    {
      id: 'awesome-agents-and-apps',
      breakAfter: 1,
      desk: [542, 330],
      phone: null,
      glyph: `<rect x="3.5" y="3.5" width="9" height="9" fill="${INK}" ${s}/><rect x="15.5" y="3.5" width="9" height="9" fill="none" ${s}/><rect x="3.5" y="15.5" width="9" height="9" fill="none" ${s}/><rect x="15.5" y="15.5" width="9" height="9" fill="none" ${s}/><rect x="18.5" y="6.5" width="3" height="3" fill="${INK}"/><rect x="6.5" y="18.5" width="3" height="3" fill="${INK}"/><rect x="18.5" y="18.5" width="3" height="3" fill="${INK}"/>`,
    },
  ] satisfies readonly SceneIcon[],
  /** The browser window: left, top, width, height; the bar is 40 px on the desktop, 34 on the phone. */
  window: { desk: [170, 16, 362, 376], phone: [10, 198, 336, 262] },
  /** The dock, desktop only, in front of the window's foot. */
  dock: [263, 372],
  /** The Agent pointer's box (the arrow's tip is 1.5 px in from its top left). */
  agent: { desk: [295, 238], phone: [236, 286] },
} as const;
