// The Experience text is protected: the page says, word for word, what the frozen Experience section of the old
// single-page site said, minus the named list of allowed changes beside the fixture. These tests read the fixture
// with the browser's own DOM (not with the extraction script), apply the allowed list to that text, and compare it
// with every string in src/content/experience.ts in reading order. Link targets are compared the same way.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DATES_SEPARATOR, experience } from '../src/content/experience';
import type { ExperiencePage, RichText } from '../src/content/types';
import { buildExperienceSource } from '../scripts/extract-experience.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const fixturePath = resolve(here, 'fixtures/experience-source.html');
const allowedPath = resolve(here, 'fixtures/experience-allowed-changes.json');
const generatedPath = resolve(here, '../src/content/experience.ts');

const fixtureHtml = readFileSync(fixturePath, 'utf8');
const allowed = JSON.parse(readFileSync(allowedPath, 'utf8')) as {
  changes: Array<{
    remove?: string[];
    removeLinks?: string[];
    removeSummaries?: Array<{ role: string; text: string }>;
    replaceLink?: { from: { text: string; href: string }; to: { text: string; href: string } };
    replacePlace?: { role: string; from: string; to: string };
    replaceText?: Array<{ from: string; to: string }>;
  }>;
  linkTargets: { map: Record<string, string> };
};

const collapse = (s: string) => s.replace(/\s+/g, ' ').trim();

/** Removes the first occurrence of a whole phrase from collapsed text, failing loudly when it is not there. */
function removeOnce(text: string, phrase: string): string {
  const padded = ` ${text} `;
  const at = padded.indexOf(` ${phrase} `);
  if (at === -1) throw new Error(`allowed change names text the fixture does not have: ${phrase}`);
  return collapse(padded.slice(0, at) + ' ' + padded.slice(at + phrase.length + 2));
}

/** The fixture's visible text and link targets, with only the allowed changes applied. */
function expectedFromFixture(): { text: string; hrefs: string[] } {
  const doc = new DOMParser().parseFromString(fixtureHtml, 'text/html');
  const root = doc.getElementById('page-experience');
  if (!root) throw new Error('fixture has no #page-experience');
  let text = collapse(root.textContent ?? '');
  let hrefs = [...root.querySelectorAll('a')].map((a) => a.getAttribute('href') ?? '');
  for (const change of allowed.changes) {
    for (const phrase of change.remove ?? []) text = removeOnce(text, phrase);
    for (const { text: summary } of change.removeSummaries ?? []) text = removeOnce(text, summary);
    for (const href of change.removeLinks ?? []) {
      const at = hrefs.indexOf(href);
      if (at === -1) throw new Error(`allowed change names a link the fixture does not have: ${href}`);
      hrefs.splice(at, 1);
    }
    if (change.replaceLink) {
      const { from, to } = change.replaceLink;
      if (!text.includes(from.text) || !hrefs.includes(from.href)) throw new Error('replaceLink does not match');
      text = text.replace(from.text, to.text);
      hrefs = hrefs.map((h) => (h === from.href ? to.href : h));
    }
    for (const { from, to } of change.replaceText ?? []) {
      if (text.split(from).length !== 2) throw new Error(`replaceText does not match once: ${from}`);
      text = text.replace(from, () => to);
    }
    if (change.replacePlace) {
      const { from, to } = change.replacePlace;
      if (text.split(` ${DATES_SEPARATOR} ${from} `).length !== 2) throw new Error('replacePlace does not match once');
      text = text.replace(` ${DATES_SEPARATOR} ${from} `, ` ${DATES_SEPARATOR} ${to} `);
    }
  }
  hrefs = hrefs.map((h) => allowed.linkTargets.map[h] ?? h);
  return { text, hrefs };
}

/** Every string of the content file in the order the page reads it. */
function flatten(page: ExperiencePage): { text: string; hrefs: string[] } {
  const parts: string[] = [];
  const hrefs: string[] = [];
  const rich = (r: RichText) =>
    r
      .map((s) => {
        if (s.type === 'link') hrefs.push(s.href);
        return s.text;
      })
      .join('');
  parts.push(page.hero.title, page.hero.lead, page.hero.paragraph);
  for (const f of page.filters) parts.push(f.label);
  for (const group of page.groups) {
    if (group.heading) parts.push(group.heading);
    for (const role of group.roles) {
      parts.push(role.year, role.title);
      if (role.badge) parts.push(role.badge);
      parts.push(rich(role.company), `${role.dates} ${DATES_SEPARATOR} ${role.location}`);
      if (role.summary) parts.push(rich(role.summary));
      for (const block of role.blocks) {
        if (block.type === 'section') parts.push(block.heading, ...block.items.map(rich));
        if (block.type === 'list') parts.push(...block.items.map(rich));
        if (block.type === 'chips') parts.push(...block.items);
        if (block.type === 'key-projects') {
          parts.push(block.heading);
          for (const p of block.projects) {
            parts.push(p.title);
            if (p.link) {
              parts.push(p.link.text);
              hrefs.push(p.link.href);
            }
            parts.push(p.body, ...p.chips);
          }
        }
      }
    }
  }
  parts.push(page.education.heading);
  for (const e of page.education.entries) parts.push(e.year, e.title, e.detail);
  return { text: collapse(parts.join(' ')), hrefs };
}

describe('the protected Experience text', () => {
  const expected = expectedFromFixture();

  // The fixture is the Experience section (#page-experience) of the old public/site.html, frozen before that file left
  // the repository with the rebuild. Its hash pins it, so the fixture and the content cannot change together.
  it('reads the fixture as it was frozen', () => {
    expect(createHash('sha256').update(readFileSync(fixturePath)).digest('hex')).toBe(
      '51506a78c8865f619079f235e4c70980d04c768d8f7f5e21d3e2f2c5d1f93d76',
    );
  });

  it('says what the frozen fixture says, minus the allowed changes and nothing else', () => {
    const actual = flatten(experience);
    expect(actual.text).toBe(expected.text);
  });

  it('keeps every link target, with only the allowed and mapped changes', () => {
    expect(flatten(experience).hrefs).toEqual(expected.hrefs);
  });

  it('carries the allowed changes themselves', () => {
    const { text, hrefs } = flatten(experience);
    expect(text).not.toContain('Background');
    expect(text).not.toContain('Interested in working together?');
    expect(text).toContain('agent-triforge.dbenger.com');
    expect(text).not.toContain('ninety2ua.github.io/agent-triforge');
    expect(hrefs).toContain('https://agent-triforge.dbenger.com');
    expect(hrefs).toContain('/projects');
    expect(hrefs).not.toContain('#projects');
    const summaryOf = (slug: string) =>
      experience.groups.flatMap((g) => g.roles).find((r) => r.slug === slug)?.summary;
    expect(summaryOf('analytical-consultant-intern')).toBeNull();
    expect(summaryOf('marketing-analyst-intern')).toBeNull();
    expect(summaryOf('marketing-and-business-intelligence-intern')).toBeNull();
    expect(summaryOf('business-development-manager')).not.toBeNull();
    // the site no longer says where Dominik lives or works from: the current role says how he works; past roles keep their cities
    const roleOf = (slug: string) => experience.groups.flatMap((g) => g.roles).find((r) => r.slug === slug)!;
    expect(roleOf('product-analytics-ai').location).toBe('Remote, CET time zone');
    expect(text).not.toContain('Berlin');
    expect(roleOf('senior-analytical-lead').location).toBe('Amsterdam, Netherlands');
  });

  it('gives every role the slug the index links to', () => {
    const slugs = [
      ...experience.groups.flatMap((g) => g.roles.map((r) => r.slug)),
      ...experience.education.entries.map((e) => e.slug),
    ];
    expect(slugs).toEqual([
      'product-analytics-ai',
      'senior-analytical-lead',
      'technical-apps-lead',
      'account-manager',
      'analytical-consultant-intern',
      'business-development-manager',
      'marketing-analyst-intern',
      'marketing-and-business-intelligence-intern',
      'rochester-institute-of-technology',
    ]);
  });

  it.each(experience.groups.flatMap((g) => g.roles.map((r) => r.slug)))(
    'fails when one character of %s changes',
    (slug) => {
      const copy = structuredClone(experience) as ExperiencePage;
      const role = copy.groups.flatMap((g) => g.roles).find((r) => r.slug === slug)!;
      const block = role.blocks.find((b) => b.type === 'section' || b.type === 'list');
      if (block && (block.type === 'section' || block.type === 'list')) {
        const segment = block.items.at(-1)!.at(-1)! as { text: string };
        segment.text = segment.text.replace(/.$/, (c) => (c === 'x' ? 'y' : 'x'));
      } else {
        (role as { title: string }).title += 'x';
      }
      expect(flatten(copy).text).not.toBe(expected.text);
    },
  );

  it('fails when one character of the education entry changes', () => {
    const copy = structuredClone(experience) as ExperiencePage;
    (copy.education.entries[0] as { detail: string }).detail = copy.education.entries[0].detail.replace('2017', '2018');
    expect(flatten(copy).text).not.toBe(expected.text);
  });

  it('is the extraction script output, not a hand edit', () => {
    const source = buildExperienceSource(fixtureHtml, JSON.parse(readFileSync(allowedPath, 'utf8')));
    expect(readFileSync(generatedPath, 'utf8')).toBe(source);
  });
});
