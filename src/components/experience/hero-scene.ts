/**
 * The Experience hero computer, "folders by company" (ruling 59; the scene round2/redo/A/experience-a.html?v=3 in the
 * design workspace): a folder per employer as the page names it, Ask and Resume.pdf on the right, and Ask open on
 * "$ dbenger career --since 2014" with the career printed oldest first. The page draws the designed still frame, the
 * reduced-motion payoff (desktop 14.40 s, phone 13.45 s); src/motion/scenes/experience-hero.ts plays the story up to
 * it once, when the hero first comes into view: the Agent opens Google in Files, walks its four roles, closes it, then
 * opens Ask, runs the command and rests on the printed career.
 *
 * Coordinates are the scene's, measured from its still frame: desktop on the 702 x 446 screen, phone on a 356 x 358
 * screen (the 358 x 400 window under its bar). Each folder and career line opens a role on the page below (`target`,
 * an element id there); Ask and Resume.pdf open nothing.
 */

export type Glyph = 'folder' | 'ask' | 'doc';

export interface SceneIcon {
  readonly id: string;
  /** The label under the icon; a line break where the scene breaks it. */
  readonly label: string;
  readonly glyph: Glyph;
  readonly target: string | null;
  /** Top left of the icon's slot: desktop slots are 128 wide, phone slots 108. */
  readonly desk: readonly [number, number];
  readonly phone: readonly [number, number];
  /** The label carries the selected (tag) fill: the icon the Agent opened. */
  readonly selected?: boolean;
}

export interface CareerLine {
  readonly year: string;
  readonly name: string;
  readonly city: string | null;
  readonly target: string;
  /** The current line, in the terminal accent. */
  readonly now?: boolean;
}

export const SCENE = {
  window: 'Ask',
  prompt: '$',
  command: 'dbenger career --since 2014',
  slot: { desk: 128, phone: 108 },
  icons: [
    { id: 'dbenger', label: 'dbenger.com', glyph: 'folder', target: 'product-analytics-ai', desk: [6, 24], phone: [20, 12] },
    { id: 'three-dots', label: 'three-dots.dev', glyph: 'folder', target: 'product-analytics-ai', desk: [134, 24], phone: [128, 12] },
    { id: 'google', label: 'Google', glyph: 'folder', target: 'senior-analytical-lead', desk: [262, 24], phone: [236, 12] },
    { id: 'q-agency', label: 'Q Agency', glyph: 'folder', target: 'business-development-manager', desk: [390, 24], phone: [20, 102] },
    { id: 'loreal', label: 'L’Oréal', glyph: 'folder', target: 'marketing-analyst-intern', desk: [6, 136], phone: [128, 102] },
    { id: 'henkel', label: 'Henkel', glyph: 'folder', target: 'marketing-and-business-intelligence-intern', desk: [134, 136], phone: [236, 102] },
    { id: 'rit', label: 'Rochester Institute\nof Technology', glyph: 'folder', target: 'rochester-institute-of-technology', desk: [262, 136], phone: [20, 192] },
    { id: 'ask', label: 'Ask', glyph: 'ask', target: null, desk: [556, 24], phone: [128, 192], selected: true },
    { id: 'resume', label: 'Resume.pdf', glyph: 'doc', target: null, desk: [556, 136], phone: [236, 192] },
  ] satisfies readonly SceneIcon[],
  /** Oldest first, as the terminal prints them. */
  lines: [
    { year: '2014', name: 'Henkel', city: 'Zagreb', target: 'marketing-and-business-intelligence-intern' },
    { year: '2015', name: 'L’Oréal', city: 'Zagreb', target: 'marketing-analyst-intern' },
    { year: '2016', name: 'Q Agency', city: 'Zagreb', target: 'business-development-manager' },
    { year: '2017', name: 'Google', city: 'Zagreb', target: 'analytical-consultant-intern' },
    { year: '2017', name: 'Google', city: 'Dublin', target: 'account-manager' },
    { year: '2018', name: 'Google', city: 'Hamburg', target: 'technical-apps-lead' },
    { year: '2021', name: 'Google', city: 'Amsterdam', target: 'senior-analytical-lead' },
    { year: '2025', name: 'dbenger.com & three-dots.dev', city: null, target: 'product-analytics-ai', now: true },
  ] satisfies readonly CareerLine[],
  /** The Ask window on each screen: left, top, width, and the phone's fixed height (the desktop's follows its text). */
  ask: { desk: [134, 24, 412], phone: [8, 6, 340, 286] },
  /**
   * The Google folder opened in Files, which the motion shows before Ask (closed in the still): its window on each
   * screen as for Ask, and the four Google roles newest first, as the page orders them, each opening its role below.
   */
  files: {
    title: 'Google',
    desk: [27, 124, 388],
    phone: [8, 6, 340, 286],
    rows: [
      { title: 'Senior Analytical Lead', year: '2021', city: 'Amsterdam', target: 'senior-analytical-lead' },
      { title: 'Technical Apps Lead', year: '2018', city: 'Hamburg', target: 'technical-apps-lead' },
      { title: 'Account Manager', year: '2017', city: 'Dublin', target: 'account-manager' },
      { title: 'Analytical Consultant Intern', year: '2017', city: 'Zagreb', target: 'analytical-consultant-intern' },
    ],
  },
  /** Where the Agent's arrow tip rests at the payoff. */
  agent: { desk: [596, 290], phone: [236, 300] },
  /** Where it rests before the story starts (the motion's first frame). */
  rest: { desk: [448, 196], phone: [236, 300] },
  /** The dock (desktop only): its top left on the screen. */
  dock: [263, 368],
  pointer: 'Agent',
} as const;
