/**
 * The Projects rows' line drawings, as the signed-off board draws them (Paper, the Projects selection, "Rows 756"):
 * one 96 x 40 drawing per project, one 1.25 stroke, ink only, each with one solid shape as its accent.
 *
 * An opened row shows its drawing again at full size beside (desktop) or above (phone) its live page, carrying the one
 * emerald marker. Two full-size drawings exist in the design file and are copied here: Agent Blueprint's (the
 * selection's opened row, 292 x 104) and Creative Health's (the opened row on the P4 phone board). Every other opened
 * row shows its own 96 x 40 drawing scaled into the same 292 x 104 box with 1 px strokes, one shape (marked
 * `pj-accent`) in emerald: the drawing's solid accent, or for Awesome Agents & Apps the second tile's square, where
 * the P4b phone board puts its marker.
 */
import type { ProjectSlug } from '../../content/projects';

const INK = '#09090B';
const WHITE = '#FFFFFF';
const s = `stroke="${INK}" stroke-width="1.25"`;

/** The 96 x 40 row drawings, inner SVG markup. The element marked `pj-accent` turns emerald at full size. */
export const ROW_DRAWINGS: Record<ProjectSlug, string> = {
  // four steps to a filled end, the dashed loop back and the record square
  'agent-blueprint': `
    <path d="M10.5 12H85.5" fill="none" ${s}/>
    <path d="M90 16.5V32.5H7V17.5" fill="none" ${s} stroke-dasharray="2.5 2.5"/>
    <path d="M4.5 20L7 17.5L9.5 20" fill="none" ${s}/>
    <rect x="3.5" y="8.5" width="7" height="7" fill="${WHITE}" ${s}/>
    <rect x="22.5" y="9.5" width="5" height="5" fill="${WHITE}" ${s}/>
    <rect x="38.5" y="9.5" width="5" height="5" fill="${WHITE}" ${s}/>
    <rect x="54.5" y="9.5" width="5" height="5" fill="${WHITE}" ${s}/>
    <rect x="70.5" y="9.5" width="5" height="5" fill="${WHITE}" ${s}/>
    <rect class="pj-accent" x="85.5" y="7.5" width="9" height="9" fill="${INK}" ${s}/>
    <rect x="13.5" y="29.5" width="6" height="6" fill="${WHITE}" ${s}/>`,
  // three lanes of two checks between a filled start and the merge square
  'agent-triforge': `
    <path d="M9.5 20H18M18 6.5V33.5M18 6.5H78M18 20H78M18 33.5H78M78 6.5V33.5M78 20H85.5" fill="none" ${s}/>
    <rect class="pj-accent" x="2.5" y="16.5" width="7" height="7" fill="${INK}" ${s}/>
    <rect x="30.5" y="4" width="5" height="5" fill="${WHITE}" ${s}/>
    <rect x="30.5" y="17.5" width="5" height="5" fill="${WHITE}" ${s}/>
    <rect x="30.5" y="31" width="5" height="5" fill="${WHITE}" ${s}/>
    <rect x="55.5" y="4" width="5" height="5" fill="${WHITE}" ${s}/>
    <rect x="55.5" y="17.5" width="5" height="5" fill="${WHITE}" ${s}/>
    <rect x="55.5" y="31" width="5" height="5" fill="${WHITE}" ${s}/>
    <rect x="85.5" y="15.5" width="9" height="9" fill="${WHITE}" ${s}/>
    <rect x="88" y="18" width="4" height="4" fill="${INK}"/>`,
  // four columns of cards, the dashed now line with its marker, one planned card and the shipped card filled
  'pm-operating-system': `
    <path d="M3 3.5H20M27 3.5H44M52 3.5H69M76 3.5H93" fill="none" ${s}/>
    <path d="M48 1V39" fill="none" ${s} stroke-dasharray="2 2"/>
    <rect x="3.5" y="9.5" width="16" height="6" fill="none" ${s}/>
    <rect x="3.5" y="19.5" width="16" height="6" fill="none" ${s}/>
    <rect x="3.5" y="29.5" width="16" height="6" fill="none" ${s}/>
    <rect x="27.5" y="9.5" width="16" height="6" fill="none" ${s}/>
    <rect x="27.5" y="19.5" width="16" height="6" fill="none" ${s}/>
    <rect x="52.5" y="9.5" width="16" height="6" fill="none" ${s}/>
    <rect x="52.5" y="29.5" width="16" height="6" fill="none" ${s} stroke-dasharray="2 1.5"/>
    <rect x="46" y="20" width="4" height="4" fill="${WHITE}" ${s}/>
    <rect class="pj-accent" x="76.5" y="9.5" width="16" height="6" fill="${INK}" ${s}/>`,
  // the decision map with its creatives, one filled
  'creative-health': `
    <path d="M48 1.5V38.5M2 20H94" fill="none" ${s}/>
    <rect x="17" y="6" width="4" height="4" fill="${WHITE}" ${s}/>
    <rect x="30" y="11" width="4" height="4" fill="${WHITE}" ${s}/>
    <rect x="56" y="11" width="4" height="4" fill="${WHITE}" ${s}/>
    <rect x="65" y="4" width="4" height="4" fill="${WHITE}" ${s}/>
    <rect class="pj-accent" x="80" y="3.5" width="6" height="6" fill="${INK}" ${s}/>
    <rect x="10" y="26" width="4" height="4" fill="${WHITE}" ${s}/>
    <rect x="29" y="31" width="4" height="4" fill="${WHITE}" ${s}/>
    <rect x="60" y="25" width="4" height="4" fill="${WHITE}" ${s}/>
    <rect x="73" y="30" width="4" height="4" fill="${WHITE}" ${s}/>
    <rect x="85" y="24" width="4" height="4" fill="${WHITE}" ${s}/>`,
  // daily spend against the dashed budget step, two filled markers
  'campaign-health': `
    <path d="M2 37.5H94" fill="none" ${s}/>
    <path d="M2 17H32V9.5H61V22H94" fill="none" ${s} stroke-dasharray="3 2"/>
    <path d="M2 26L10 22.5L18 23.5L26 19.5L34 15.5L42 16.5L50 13.5L56 12L62 16.5L68 25L76 23.5L84 26.5L94 25" fill="none" ${s} stroke-linejoin="round"/>
    <rect x="30" y="7.5" width="4" height="4" fill="${INK}"/>
    <rect class="pj-accent" x="59" y="20" width="4" height="4" fill="${INK}"/>`,
  // markets as bars against the hold and cut lines, the top bar filled
  'geo-health': `
    <path d="M2.5 1V39" fill="none" ${s}/>
    <path d="M54.5 1V39M71.5 1V39" fill="none" ${s} stroke-dasharray="2 2"/>
    <rect class="pj-accent" x="2.5" y="4.5" width="76" height="3" fill="${INK}" ${s}/>
    <rect x="2.5" y="13.5" width="60" height="3" fill="${WHITE}" ${s}/>
    <rect x="2.5" y="22.5" width="36" height="3" fill="${WHITE}" ${s}/>
    <rect x="2.5" y="31.5" width="24" height="3" fill="${WHITE}" ${s} stroke-dasharray="2 1.5"/>`,
  // rough notes to a spec to a product screen, one bar and one button filled
  'concept-sandbox': `
    <rect x="2.5" y="7.5" width="20" height="25" fill="none" ${s} stroke-dasharray="2 2"/>
    <path d="M6 13.5H16M8 18.5H19M6 23.5H14M8 28H17" fill="none" ${s}/>
    <path d="M24.5 20H32M30 17.5L32.5 20L30 22.5" fill="none" ${s}/>
    <rect x="35.5" y="3.5" width="23" height="33" fill="${WHITE}" ${s}/>
    <rect x="39" y="7" width="13" height="3" fill="${INK}"/>
    <rect x="39.5" y="14.5" width="3" height="3" fill="none" ${s}/>
    <rect x="39.5" y="22.5" width="3" height="3" fill="none" ${s}/>
    <path d="M46 16H55M46 24H53M39 31H49" fill="none" ${s}/>
    <path d="M60.5 20H68M66 17.5L68.5 20L66 22.5" fill="none" ${s}/>
    <rect x="70.5" y="7.5" width="23" height="25" fill="${WHITE}" ${s}/>
    <path d="M70.5 12H93.5" fill="none" ${s}/>
    <rect x="73.5" y="15.5" width="8" height="6" fill="none" ${s}/>
    <rect x="83.5" y="15.5" width="7" height="6" fill="none" ${s}/>
    <rect class="pj-accent" x="73.5" y="25" width="8" height="4" fill="${INK}" ${s}/>`,
  // three sources into BigQuery, out to eight reporting tables, the first filled
  'pmax-performance-pack': `
    <rect x="2.5" y="12" width="4" height="4" fill="${WHITE}" ${s}/>
    <rect x="2.5" y="18" width="4" height="4" fill="${WHITE}" ${s}/>
    <rect x="2.5" y="24" width="4" height="4" fill="${WHITE}" ${s}/>
    <path d="M6.5 14H45.5M6.5 20H45.5M6.5 26H45.5" fill="none" ${s}/>
    <path d="M45.5 8V31.5C45.5 33.2 50.4 34.5 56.5 34.5C62.6 34.5 67.5 33.2 67.5 31.5V8" fill="${WHITE}" ${s}/>
    <path d="M45.5 20C45.5 21.7 50.4 23 56.5 23C62.6 23 67.5 21.7 67.5 20" fill="none" ${s}/>
    <ellipse cx="56.5" cy="8" rx="11" ry="2.75" fill="${WHITE}" ${s}/>
    <path d="M67.5 20H75M73 17.5L75.5 20L73 22.5" fill="none" ${s}/>
    <rect class="pj-accent" x="78.5" y="8.5" width="7" height="4" fill="${INK}" ${s}/>
    <rect x="87.5" y="8.5" width="7" height="4" fill="${WHITE}" ${s}/>
    <rect x="78.5" y="14.5" width="7" height="4" fill="${WHITE}" ${s}/>
    <rect x="87.5" y="14.5" width="7" height="4" fill="${WHITE}" ${s}/>
    <rect x="78.5" y="20.5" width="7" height="4" fill="${WHITE}" ${s}/>
    <rect x="87.5" y="20.5" width="7" height="4" fill="${WHITE}" ${s}/>
    <rect x="78.5" y="26.5" width="7" height="4" fill="${WHITE}" ${s}/>
    <rect x="87.5" y="26.5" width="7" height="4" fill="${WHITE}" ${s}/>`,
  // agents side by side, one tile per framework, the first filled
  'awesome-agents-and-apps': `
    <rect x="2.5" y="4.5" width="42" height="14" fill="${INK}" ${s}/>
    <path d="M8 9.5H36M8 13.5H28" fill="none" stroke="${WHITE}" stroke-width="1.25"/>
    <rect x="51.5" y="4.5" width="42" height="14" fill="${WHITE}" ${s}/>
    <rect class="pj-accent" x="55.5" y="8" width="3.5" height="3.5" fill="${INK}"/>
    <path d="M63 9.5H86M63 13.5H79" fill="none" ${s}/>
    <rect x="2.5" y="22.5" width="42" height="14" fill="${WHITE}" ${s}/>
    <rect x="6.5" y="26" width="3.5" height="3.5" fill="${INK}"/>
    <path d="M14 27.5H37M14 31.5H30" fill="none" ${s}/>
    <rect x="51.5" y="22.5" width="42" height="14" fill="${WHITE}" ${s}/>
    <rect x="55.5" y="26" width="3.5" height="3.5" fill="${INK}"/>
    <path d="M63 27.5H86M63 31.5H79" fill="none" ${s}/>`,
  // the phone, the agent at the centre and the work it routes, inside the dashed boundary
  'my-system': `
    <rect x="31.5" y="2.5" width="62" height="35" fill="none" ${s} stroke-dasharray="2.5 2.5"/>
    <path d="M11.5 20H36.5" fill="none" ${s} stroke-dasharray="2.5 2.5"/>
    <path d="M56.5 18H64.5V10H74.5M56.5 22H67V30.5H75.5" fill="none" ${s}/>
    <rect x="3.5" y="11.5" width="8" height="17" fill="${WHITE}" ${s}/>
    <path d="M6 25H9" fill="none" ${s}/>
    <rect class="pj-accent" x="36.5" y="16.5" width="20" height="7" fill="${INK}" ${s}/>
    <rect x="74.5" y="5.5" width="16" height="9" fill="${WHITE}" ${s}/>
    <path d="M77.5 8.5H86M77.5 11.5H83" fill="none" ${s}/>
    <rect x="75.5" y="25.5" width="13" height="10" fill="${WHITE}" ${s}/>`,
};

const EMERALD = '#007A55';

/**
 * The full-size drawings the design file draws, on a 292 x 104 box with 1 px strokes: Agent Blueprint's finished
 * pull request and Creative Health's chosen creative carry the emerald marker.
 */
export const FULL_DRAWINGS: Partial<Record<ProjectSlug, string>> = {
  'agent-blueprint': `
    <path d="M24.5 30.5H262" fill="none" stroke="${INK}"/>
    <path d="M269 37V84.5H18.5V40" fill="none" stroke="${INK}" stroke-dasharray="3 3"/>
    <path d="M15 41.5L18.5 37L22 41.5" fill="none" stroke="${INK}"/>
    <rect x="12.5" y="24.5" width="12" height="12" fill="${WHITE}" stroke="${INK}"/>
    <rect x="60.5" y="26.5" width="8" height="8" fill="${WHITE}" stroke="${INK}"/>
    <rect x="104.5" y="26.5" width="8" height="8" fill="${WHITE}" stroke="${INK}"/>
    <rect x="148.5" y="26.5" width="8" height="8" fill="${WHITE}" stroke="${INK}"/>
    <rect x="192.5" y="26.5" width="8" height="8" fill="${WHITE}" stroke="${INK}"/>
    <rect x="236.5" y="26.5" width="8" height="8" fill="${WHITE}" stroke="${INK}"/>
    <rect x="262.5" y="23.5" width="14" height="14" fill="${EMERALD}" stroke="${EMERALD}"/>
    <rect x="40.5" y="78.5" width="12" height="12" fill="${WHITE}" stroke="${INK}"/>
    <path d="M43.5 82.5H49.5M43.5 86.5H47.5" fill="none" stroke="${INK}"/>`,
  'creative-health': `
    <path d="M146.5 4V100M8 52.5H284" fill="none" stroke="${INK}"/>
    <rect x="58.5" y="20.5" width="6" height="6" fill="${WHITE}" stroke="${INK}"/>
    <rect x="98.5" y="34.5" width="6" height="6" fill="${WHITE}" stroke="${INK}"/>
    <rect x="118.5" y="14.5" width="6" height="6" fill="${WHITE}" stroke="${INK}"/>
    <rect x="174.5" y="36.5" width="6" height="6" fill="${WHITE}" stroke="${INK}"/>
    <rect x="196.5" y="18.5" width="6" height="6" fill="${WHITE}" stroke="${INK}"/>
    <rect x="246.5" y="10.5" width="10" height="10" fill="${EMERALD}" stroke="${EMERALD}"/>
    <rect x="36.5" y="72.5" width="6" height="6" fill="${WHITE}" stroke="${INK}"/>
    <rect x="88.5" y="86.5" width="6" height="6" fill="${WHITE}" stroke="${INK}"/>
    <rect x="186.5" y="68.5" width="6" height="6" fill="${WHITE}" stroke="${INK}"/>
    <rect x="226.5" y="80.5" width="6" height="6" fill="${WHITE}" stroke="${INK}"/>
    <rect x="262.5" y="64.5" width="6" height="6" fill="${WHITE}" stroke="${INK}"/>`,
};
