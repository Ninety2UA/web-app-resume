/**
 * The Projects rows' line drawings, as the signed-off board draws them (Paper, the Projects selection, "Rows 756"):
 * one 96 x 40 drawing per project, one 1.25 stroke, ink only, each with one solid shape as its accent.
 *
 * An opened row shows a full-size drawing (292 x 104) beside (desktop) or above (phone) its live page, carrying the one
 * emerald body. Both kinds move (rulings 190a and 193): src/motion/scenes/projects-rows.ts plays a row drawing's short
 * story once as it comes into view, and src/motion/scenes/projects-panel.ts loops the full drawing while its panel is
 * open. The markup here is each one's finished frame, the still under reduced motion and without script. A row story
 * finds its parts by their order in this markup, so a change to a row drawing needs its story checked too.
 */
import type { ProjectSlug } from '../../content/projects';

const INK = '#09090B';
const WHITE = '#FFFFFF';
const s = `stroke="${INK}" stroke-width="1.25"`;

/** The 96 x 40 row drawings, inner SVG markup. `pj-accent` marks the drawing's accent. */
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
const ln = `fill="none" stroke="${INK}"`;
const bx = `fill="${WHITE}" stroke="${INK}"`;
const em = `fill="${EMERALD}" stroke="${EMERALD}"`;
const solid = `fill="${INK}" stroke="${INK}"`;

/** A PM Operating System card: its paper, its edge and its text line, with an emerald fill wiped in by a clip. */
const card = (name: string, x: number, y: number, filled: boolean) => `
    <g data-card="${name}" transform="translate(${x} ${y})">
      <clipPath id="pj-pmos-wipe-${name}"><rect data-wipe x="-1" y="-1" width="55" height="18"${filled ? '' : ' transform="scale(0 1)"'}/></clipPath>
      <rect width="53" height="16" fill="${WHITE}" stroke="none"/>
      <path data-edge d="M0 0H53V16H0Z" ${ln}/>
      <path data-text d="M6 8H30" ${ln}/>
      <g clip-path="url(#pj-pmos-wipe-${name})"><rect width="53" height="16" fill="${EMERALD}" stroke="${EMERALD}"/><path d="M6 8H30" fill="none" stroke="${WHITE}"/></g>
    </g>`;

/**
 * The open panels' full-size drawings, on a 292 x 104 box with 1 px strokes and one emerald body each (ruling 190a):
 * the approved round 6 loops' finished frames, which src/motion/scenes/projects-panel-*.ts play. Agent Blueprint's and
 * Creative Health's are the design file's own; the other seven grow their 96 x 40 row drawing. Parts that only the
 * loop shows sit in the markup hidden (opacity 0), and a part the loop moves carries a data attribute it finds it by.
 */
export const FULL_DRAWINGS: Record<Exclude<ProjectSlug, 'my-system'>, string> = {
  // the job (emerald) has landed on the end; five stations, the dashed loop back and the record
  'agent-blueprint': `
    <path d="M24.5 30.5H262" ${ln}/>
    <path d="M269 37V84.5H18.5V40" ${ln} stroke-dasharray="3 3"/>
    <path d="M15 41.5L18.5 37L22 41.5" ${ln}/>
    <rect x="12.5" y="24.5" width="12" height="12" ${bx}/>
    ${[60.5, 104.5, 148.5, 192.5, 236.5].map((x) => `<rect x="${x}" y="26.5" width="8" height="8" ${bx}/>`).join('\n    ')}
    ${[64.5, 108.5, 152.5, 196.5, 240.5].map((x) => `<rect data-fill x="-4" y="-4" width="8" height="8" ${solid} transform="translate(${x} 30.5)" opacity="0"/>`).join('\n    ')}
    <rect x="40.5" y="78.5" width="12" height="12" ${bx}/>
    <path data-mark d="M43.5 82.5H49.5" ${ln}/>
    <path data-mark d="M43.5 86.5H47.5" ${ln}/>
    <rect data-slot x="262.5" y="23.5" width="14" height="14" ${bx} opacity="0"/>
    <rect data-job x="-4" y="-4" width="8" height="8" ${em} transform="translate(269.5 30.5) scale(1.75)"/>`,
  // the task (emerald) waits in the start; three lanes of two ticked checks and the last run's result in the square
  'agent-triforge': `
    <path data-route="mid" d="M24.5 52.5H262" ${ln}/>
    <path data-route="top" d="M52.5 52.5V18.5H236.5V52.5" ${ln}/>
    <path data-route="bottom" d="M52.5 52.5V86.5H236.5V52.5" ${ln}/>
    <rect data-start x="12.5" y="46.5" width="12" height="12" ${bx} opacity="0"/>
    ${[13.5, 47.5, 81.5].flatMap((y) => [107.5, 171.5].map((x) => `<rect x="${x}" y="${y}" width="10" height="10" ${bx}/>`)).join('\n    ')}
    ${[18.5, 52.5, 86.5].flatMap((y, lane) => [110, 174].map((x, check) => `<path data-tick="${lane} ${check}" d="M${x} ${y}L${x + 2} ${y + 2}L${x + 5} ${y - 2}" ${ln}/>`)).join('\n    ')}
    <rect x="262.5" y="45.5" width="14" height="14" ${bx}/>
    <rect data-core x="-3" y="-3" width="6" height="6" fill="${INK}" stroke="none" transform="translate(269.5 52.5)"/>
    <rect data-part="top" x="-4" y="-4" width="8" height="8" ${em} transform="translate(52.5 52.5) scale(0.75)" opacity="0"/>
    <rect data-part="bottom" x="-4" y="-4" width="8" height="8" ${em} transform="translate(52.5 52.5) scale(0.75)" opacity="0"/>
    <rect data-job x="-4" y="-4" width="8" height="8" ${em} transform="translate(18.5 52.5) scale(1.5)"/>`,
  // four columns of cards, the dashed now line with its marker, the planned card dashed, the shipped card emerald
  'pm-operating-system': `
    <path d="M146.5 2V102" ${ln} stroke-dasharray="3 3"/>
    <rect x="142.5" y="52.5" width="8" height="8" ${bx}/>
    <path d="M8 9.5H62M80 9.5H134M158 9.5H212M230 9.5H284" ${ln}/>
    <g transform="translate(8.5 22.5)"><rect width="53" height="16" ${bx}/><path d="M6 8H36" ${ln}/></g>
    <g transform="translate(8.5 74.5)"><rect width="53" height="16" ${bx}/><path d="M6 8H24" ${ln}/></g>
    <g transform="translate(80.5 22.5)"><rect width="53" height="16" ${bx}/><path d="M6 8H40" ${ln}/></g>
    <g data-plan transform="translate(158.5 74.5)">
      <clipPath id="pj-pmos-wipe-plan"><rect data-wipe x="-1" y="-1" width="55" height="18"/></clipPath>
      <rect width="53" height="16" ${bx} stroke-dasharray="3 2" clip-path="url(#pj-pmos-wipe-plan)"/>
    </g>${card('N', 8.5, 48.5, false)}${card('M', 80.5, 48.5, false)}${card('R', 158.5, 22.5, false)}${card('E', 230.5, 22.5, true)}`,
  // the decision map with its creatives; the chosen one (emerald) in Scale, top right
  'creative-health': `
    <path d="M146.5 4V100M8 52.5H284" ${ln}/>
    ${[
      [58.5, 20.5],
      [98.5, 34.5],
      [118.5, 14.5],
      [174.5, 36.5],
      [196.5, 18.5],
      [36.5, 72.5],
      [88.5, 86.5],
      [186.5, 68.5],
      [226.5, 80.5],
      [262.5, 64.5],
    ]
      .map(([x, y]) => `<rect data-part="ink" x="${x}" y="${y}" width="6" height="6" ${bx}/>`)
      .join('\n    ')}
    <rect data-part="proxy" x="248.5" y="12.5" width="6" height="6" ${bx} opacity="0"/>
    <rect data-part="em" x="246.5" y="10.5" width="10" height="10" ${em}/>`,
  // daily spend against the dashed budget in place on each date; the cut (emerald) and the day still over it (ink)
  'campaign-health': `
    <clipPath id="pj-cam-lead"><rect data-part="lead" x="-1000" y="-60" width="1000" height="224" transform="translate(304 0)"/></clipPath>
    <clipPath id="pj-cam-tail"><rect data-part="tail" x="0" y="-60" width="1000" height="224" transform="translate(-40 0)"/></clipPath>
    <clipPath id="pj-cam-drop"><rect data-part="drop" x="-60" y="-300" width="412" height="300" transform="translate(0 63.5)"/></clipPath>
    <path d="M8 96.5H284" ${ln}/>
    <g clip-path="url(#pj-cam-tail)">
      <g clip-path="url(#pj-cam-lead)">
        <path d="M8 52.5H96.5V30.5H184.5" ${ln} stroke-dasharray="3 3"/>
        <path d="M184.5 62.5H284" ${ln} stroke-dasharray="3 3"/>
        <path d="M8 74L21 72.5L34 73L47 69L60 66.5L73 67L86 63L99 58L112 52L125 53L138 49L151 45.5L164 46L177 42.5L190 47L203 55L216 69L229 67L242 70.5L255 71L268 73.5L284 72" ${ln} stroke-linejoin="round"/>
      </g>
      <g clip-path="url(#pj-cam-drop)">
        <path d="M184.5 30.5V62.5" ${ln} stroke-dasharray="3 3"/>
      </g>
    </g>
    <rect data-part="flag" x="187" y="44" width="6" height="6" fill="${INK}"/>
    <rect data-part="em" x="180.5" y="58.5" width="8" height="8" ${em}/>`,
  // markets as bars from the axis against the two dashed range lines; the top market (emerald) past both, the lowest
  // still developing
  'geo-health': `
    <path d="M188.5 6V98M246.5 6V98" ${ln} stroke-dasharray="3 3"/>
    ${[
      [27.5, 220],
      [41.5, 202],
      [55.5, 150],
      [69.5, 116],
    ]
      .map(([y, w], i) => `<rect data-part="bar" data-i="${i + 1}" x="12.5" y="${y}" width="${w}" height="7" ${bx}/>`)
      .join('\n    ')}
    <g data-part="bar" data-i="5"><rect x="12.5" y="83.5" width="84" height="7" fill="${WHITE}" stroke="none"/><path d="M12.5 83.5H96.5M12.5 90.5H96.5" ${ln} stroke-dasharray="3 3"/><path d="M96.5 83.5V90.5" ${ln}/></g>
    <g data-part="early" opacity="0"><rect x="12.5" y="13.5" width="258" height="7" fill="${WHITE}" stroke="none"/><path d="M12.5 13.5H270.5M12.5 20.5H270.5" ${ln} stroke-dasharray="3 3"/><path d="M270.5 13.5V20.5" ${ln}/></g>
    <rect data-part="solid" x="12.5" y="13.5" width="258" height="7" ${bx} opacity="0"/>
    <clipPath id="pj-geo-fill"><rect data-part="fill" x="-1000" y="-60" width="1000" height="224" transform="translate(272.5 0)"/></clipPath>
    <g clip-path="url(#pj-geo-fill)"><rect data-part="em" x="12.5" y="13.5" width="258" height="7" ${em}/></g>
    <path d="M12.5 6V98" ${ln}/>`,
  // rough notes to a spec to a product screen; the screen's button (emerald) is the spec's footer, carried on
  'concept-sandbox': `
    <g ${ln}>
      <rect x="8.5" y="19.5" width="60" height="65" stroke-dasharray="3 3"/>
      <path d="M17 32.5H49M22 43.5H58M17 52.5H42M22 63.5H54M17 72.5H47"/>
      <path data-k="a1" d="M74 52.5H97"/>
      <path data-k="a1h" d="M93 48.5L97 52.5L93 56.5"/>
      <path data-k="sf1" d="M102.5 52.5V9.5H170.5V52.5"/>
      <path data-k="sf2" d="M102.5 52.5V95.5H170.5V52.5"/>
      <rect data-k="box0" x="112.5" y="37.5" width="8" height="8"/>
      <rect data-k="box1" x="112.5" y="51.5" width="8" height="8"/>
      <rect data-k="box2" x="112.5" y="65.5" width="8" height="8"/>
      <path data-k="a2" d="M176 52.5H199"/>
      <path data-k="a2h" d="M195 48.5L199 52.5L195 56.5"/>
      <path data-k="scf1" d="M204.5 52.5V19.5H283.5V52.5"/>
      <path data-k="scf2" d="M204.5 52.5V84.5H283.5V52.5"/>
      <path data-k="bar" d="M204.5 31.5H283.5"/>
      <path data-k="cardA" d="M212.5 40.5H242.5V60.5H212.5Z"/>
      <path data-k="cardB" d="M249.5 40.5H275.5V60.5H249.5Z"/>
      <path data-k="cl0" d="M217 54.5H231"/>
      <path data-k="cl1" d="M254 54.5H266"/>
      <rect data-k="title" x="0" y="-4" width="1" height="8" fill="${INK}" stroke="none" transform="translate(112 23) scale(38 1)"/>
      <path data-k="row0" d="M0 0H1" transform="translate(126 41.5) scale(36 1)"/>
      <path data-k="row1" d="M0 0H1" transform="translate(126 55.5) scale(30 1)"/>
      <path data-k="row2" d="M0 0H1" transform="translate(126 69.5) scale(33 1)"/>
      <path data-k="foot" d="M0 0H1" transform="translate(112 84.5) scale(30 1)"/>
      <g data-k="btn">
        <path data-e="t" d="M0 0H1" transform="translate(212 68.5) scale(31 1)"/>
        <path data-e="b" d="M0 0H1" transform="translate(212 77.5) scale(31 1)"/>
        <path data-e="l" d="M0 0V1" transform="translate(212.5 68.5) scale(1 9)"/>
        <path data-e="r" d="M0 0V1" transform="translate(242.5 68.5) scale(1 9)"/>
      </g>
      <rect data-k="fill" x="212" y="68" width="31" height="10" fill="${EMERALD}" stroke="none"/>
    </g>`,
  // three sources into BigQuery with its validated band, out to eight tables; the report (emerald) is the first
  'pmax-performance-pack': `
    <g ${ln}>
      <path d="M16.5 34.5H130.5M16.5 52.5H130.5M16.5 70.5H130.5"/>
      <path d="M190.5 52.5H214"/>
      <g stroke="${EMERALD}">
        ${[34.5, 52.5, 70.5].map((y, i) => `<path data-k="tail${i}" d="M12.5 ${y}H150" opacity="0"/>`).join('\n        ')}
        <path data-k="tail3" d="M182 52.5H216" opacity="0"/>
        ${[0, 1, 2, 3].map((i) => `<rect data-k="head${i}" x="0" y="0" width="5" height="5" fill="${EMERALD}" stroke="none" opacity="0"/>`).join('\n        ')}
      </g>
      ${[34.5, 52.5, 70.5].map((y) => `<rect x="8.5" y="${y - 4}" width="8" height="8" fill="${WHITE}"/>`).join('\n      ')}
      <path d="M130.5 22.5V82.5C130.5 86.37 143.93 89.5 160.5 89.5C177.07 89.5 190.5 86.37 190.5 82.5V22.5" fill="${WHITE}"/>
      <path d="M130.5 52.5C130.5 56.37 143.93 59.5 160.5 59.5C177.07 59.5 190.5 56.37 190.5 52.5"/>
      <path data-k="level" d="M130.5 52.5C130.5 56.37 143.93 59.5 160.5 59.5C177.07 59.5 190.5 56.37 190.5 52.5"/>
      <ellipse cx="160.5" cy="22.5" rx="30" ry="7" fill="${WHITE}"/>
      <path d="M210 48.5L214.5 52.5L210 56.5"/>
      ${[222.5, 256.5]
        .flatMap((x, c) =>
          [20.5, 37.5, 54.5, 71.5].map((y, r) => {
            const i = c * 4 + r;
            const data = [0, 16, 12, 18, 14, 19, 11, 15][i];
            return (
              `<rect x="${x}" y="${y}" width="28" height="13" fill="${WHITE}"/><path d="M${x} ${y + 4}H${x + 28}"/>` +
              (data ? `<path data-k="d${i}" d="M${x + 3.5} ${y + 9}H${x + 3.5 + data}"/>` : '')
            );
          }),
        )
        .join('\n      ')}
      <rect data-k="report" x="222" y="20" width="29" height="14" fill="${EMERALD}" stroke="none"/>
    </g>`,
  // an entry (the filled tile) and the same entry built in three frameworks; its eval run (emerald) rests in the second
  'awesome-agents-and-apps': `
    <g ${ln}>
      ${[
        [8.5, 10.5, [76, 54, 38]],
        [151.5, 10.5, [72, 54, 36]],
        [8.5, 55.5, [72, 46, 28]],
        [151.5, 55.5, [72, 58, 44]],
      ]
        .map(([x, y, lines], i) => {
          const [tx, ty] = [x as number, y as number];
          const entry = i === 0;
          const tone = entry ? WHITE : INK;
          return (
            `<rect x="${tx}" y="${ty}" width="132" height="38" fill="${entry ? INK : WHITE}"/>` +
            `<rect x="${tx + 12}" y="${ty + 10}" width="9" height="9" stroke="${tone}"/>` +
            (entry ? '' : `<rect data-k="ink${i}" x="${tx + 11.5}" y="${ty + 9.5}" width="10" height="10" fill="${INK}" stroke="none"/>`) +
            (lines as number[])
              .map((l, k) => `<path${k && !entry ? ` data-k="r${i}${k}"` : ''} d="M${tx + 33.5} ${ty + 12 + 9 * k}H${tx + 33.5 + l}" stroke="${tone}"/>`)
              .join('')
          );
        })
        .join('\n      ')}
      <rect data-k="run" x="0" y="0" width="10" height="10" fill="${EMERALD}" stroke="none" transform="translate(163 20)"/>
    </g>`,
};
