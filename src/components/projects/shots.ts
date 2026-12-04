/**
 * The captures of each project's live page that the opened rows show in their window, and the hero window's own, as
 * webp at 1x and 2x (360 css px wide for the rows, which covers the 290 px desktop window and the 356 px phone window).
 *
 * Sources, all images the design file already holds: Agent Blueprint's is the selection board's (captured 2026-11-25
 * at 1440 px); pMax Performance Pack's (the README top) and Awesome Agents & Apps' (the README hero, while the
 * repository is private) are the P4b boards' GitHub windows; Agent Triforge's, PM Operating System's and Concept
 * Sandbox's are the P3 boards' captures of the same 2026-11-25 set. These six are grayscale. The three Health demos'
 * are in colour, the pictures Dominik picked in round 7 (ruling 200): Creative Health E, Campaign Health A and Geo
 * Health A, crops of the loaded demos captured on 2026-12-02, made from their 876 x 548 (3x) files in the design
 * workspace's research/projects/panel-round7/health/. The hero's two are the board's computer window, desktop and
 * phone. A row whose entry is null shows its window frame and caption with no capture.
 */
import type { ProjectSlug } from '../../content/projects';
import heroDesktop1 from './shots/hero-desktop@1x.webp';
import heroDesktop2 from './shots/hero-desktop@2x.webp';
import heroPhone1 from './shots/hero-phone@1x.webp';
import heroPhone2 from './shots/hero-phone@2x.webp';
import blueprint1 from './shots/agent-blueprint@1x.webp';
import blueprint2 from './shots/agent-blueprint@2x.webp';
import triforge1 from './shots/agent-triforge@1x.webp';
import triforge2 from './shots/agent-triforge@2x.webp';
import pmos1 from './shots/pm-operating-system@1x.webp';
import pmos2 from './shots/pm-operating-system@2x.webp';
import creative1 from './shots/creative-health@1x.webp';
import creative2 from './shots/creative-health@2x.webp';
import campaign1 from './shots/campaign-health@1x.webp';
import campaign2 from './shots/campaign-health@2x.webp';
import geo1 from './shots/geo-health@1x.webp';
import geo2 from './shots/geo-health@2x.webp';
import creative3 from './shots/creative-health@3x.webp';
import campaign3 from './shots/campaign-health@3x.webp';
import geo3 from './shots/geo-health@3x.webp';
import sandbox1 from './shots/concept-sandbox@1x.webp';
import sandbox2 from './shots/concept-sandbox@2x.webp';
import pmax1 from './shots/pmax-performance-pack@1x.webp';
import pmax2 from './shots/pmax-performance-pack@2x.webp';
import awesome1 from './shots/awesome-agents-and-apps@1x.webp';
import awesome2 from './shots/awesome-agents-and-apps@2x.webp';

type Image = { src: string; width: number; height: number };

export interface Shot {
  /** src and the 1x size */
  readonly src: string;
  readonly width: number;
  readonly height: number;
  /** the two files by their widths, so the browser picks by the width the window is drawn at */
  readonly srcset: string;
  readonly sizes: string;
}

/** The window is 292 px wide beside the text from 64rem up; below it, the column's width (the page less its 16 px
 * gutters). Sol and Fable, round 23: with 1x and 2x a standard tablet screen drew the 360 px file 734 px wide. */
export const WINDOW_SIZES = '(min-width: 64rem) 292px, calc(100vw - 32px)';

/** `three`, where there is one, is the full 876 px source (the Health demos), for a tablet's 2x screen (Fable,
 * round 24). */
const shot = (one: Image, two: Image, three?: Image): Shot => ({
  src: one.src,
  width: one.width,
  height: one.height,
  srcset: [one, two, ...(three ? [three] : [])].map((f) => `${f.src} ${f.width}w`).join(', '),
  sizes: WINDOW_SIZES,
});

export const ROW_SHOTS: Record<Exclude<ProjectSlug, 'my-system'>, Shot | null> = {
  'agent-blueprint': shot(blueprint1, blueprint2),
  'agent-triforge': shot(triforge1, triforge2),
  'pm-operating-system': shot(pmos1, pmos2),
  'creative-health': shot(creative1, creative2, creative3),
  'campaign-health': shot(campaign1, campaign2, campaign3),
  'geo-health': shot(geo1, geo2, geo3),
  'concept-sandbox': shot(sandbox1, sandbox2),
  'pmax-performance-pack': shot(pmax1, pmax2),
  'awesome-agents-and-apps': shot(awesome1, awesome2),
};

/** A picture CSS draws as a background: `set` is its image-set(), and `sharp` its 2x file. */
const background = (one: Image, two: Image) => ({
  src: one.src,
  sharp: two.src,
  width: one.width,
  height: one.height,
  set: `image-set(url(${one.src}) 1x,url(${two.src}) 2x)`,
});

/** The hero window: desktop 360 x 334 under a 40 px bar, phone 334 x 226 under a 34 px bar. */
export const HERO_SHOTS = { desktop: background(heroDesktop1, heroDesktop2), phone: background(heroPhone1, heroPhone2) };
