/**
 * Shapes shared by the page copy in src/content/. Every visible string on the site lives in these files, written from
 * the signed-off boards; a page renders them as they are and adds no words of its own.
 */

/** One run of inline text. A rich text renders its segments in order with nothing added between them. */
export type Segment =
  | { readonly type: 'text'; readonly text: string }
  | { readonly type: 'strong'; readonly text: string }
  | { readonly type: 'link'; readonly text: string; readonly href: string };

export type RichText = readonly Segment[];

/** A labelled link or button. External addresses start with https:, mail with mailto:, pages with /. */
export interface Link {
  readonly label: string;
  readonly href: string;
}

/** A name with one line under it: a cell, a row or a list item. */
export interface Item {
  readonly title: string;
  readonly text: string;
}

/** The three engagement stages, as Home, the Collaboration hero window and Ways to work name them. */
export interface Stage {
  readonly duration: string;
  readonly title: string;
  readonly text: string;
}

/** The hero computer's static labels. The clock shows the time alone, with no city. */
export interface ComputerLabels {
  readonly title: string;
  readonly clockCity?: string;
  readonly pointer: string;
}

// ---- Experience (the protected text; experience.ts is generated, never edited by hand) ----

export type ExperienceFilterId = 'all' | 'apps_gaming' | 'retail' | 'leadership' | 'analytics' | 'innovation';
export type ExperienceTagId = Exclude<ExperienceFilterId, 'all'>;

export interface ExperienceFilter {
  readonly id: ExperienceFilterId;
  readonly label: string;
}

export interface ExperienceKeyProject {
  readonly title: string;
  /** The link printed after the title ("View →"), or null. */
  readonly link: { readonly text: string; readonly href: string } | null;
  readonly body: string;
  /** Chips inside the project box; empty when the box has none. */
  readonly chips: readonly string[];
}

/** A role's body, in the order the text runs. */
export type ExperienceBlock =
  | { readonly type: 'section'; readonly heading: string; readonly items: readonly RichText[] }
  | { readonly type: 'list'; readonly items: readonly RichText[] }
  | { readonly type: 'key-projects'; readonly heading: string; readonly projects: readonly ExperienceKeyProject[] }
  | { readonly type: 'chips'; readonly items: readonly string[] };

export interface ExperienceRole {
  /** Element id and deep link: /experience#<slug>. */
  readonly slug: string;
  /** The year shown in the year lane and the index ("2025+", "2021"). */
  readonly year: string;
  readonly title: string;
  /** The tag beside the title ("Independent Consultant"), or null. */
  readonly badge: string | null;
  /** The company line under the title; it can hold a link (three-dots.dev). */
  readonly company: RichText;
  /** First half of the dates line, printed before the middle dot: the period, as the protected text writes it. */
  readonly dates: string;
  /** Second half of the dates line, after the middle dot (the role's place). */
  readonly location: string;
  readonly logo: { readonly src: string; readonly alt: string } | null;
  readonly tags: readonly ExperienceTagId[];
  readonly summary: RichText | null;
  readonly blocks: readonly ExperienceBlock[];
}

export interface ExperienceEducation {
  readonly slug: string;
  readonly year: string;
  readonly title: string;
  /** The degree line, printed whole ("B.S. in International Business & Marketing · 2017"). */
  readonly detail: string;
  readonly logo: { readonly src: string; readonly alt: string } | null;
}

export interface ExperienceGroup {
  /** Null for the first group, which has no head. */
  readonly heading: string | null;
  readonly roles: readonly ExperienceRole[];
}

export interface ExperiencePage {
  readonly hero: { readonly title: string; readonly lead: string; readonly paragraph: string };
  /** Accessible name of the filter group, as the live page has it. */
  readonly filterLabel: string;
  readonly filters: readonly ExperienceFilter[];
  readonly groups: readonly ExperienceGroup[];
  readonly education: { readonly heading: string; readonly entries: readonly ExperienceEducation[] };
}
