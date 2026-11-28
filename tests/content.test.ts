// The page copy in src/content/: the house rules every string follows (no em or en dash outside the protected
// Experience text, and no city where the site would say where he lives), the counts the signed-off boards draw, and the
// resume PDF the site serves.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { blog } from '../src/content/blog-topics';
import { collaboration } from '../src/content/collaboration';
import { contact } from '../src/content/contact';
import { home } from '../src/content/home';
import { projects } from '../src/content/projects';
import * as shell from '../src/content/shell';

const here = dirname(fileURLToPath(import.meta.url));
const contentDir = resolve(here, '../src/content') + '/';
const DASHES = /[\u2013\u2014]/;

/** Every string reachable from a value, with the path that leads to it. */
function strings(value: unknown, path = ''): Array<{ path: string; text: string }> {
  if (typeof value === 'string') return [{ path, text: value }];
  if (typeof value === 'function') return strings(value('{x}'), `${path}()`);
  if (Array.isArray(value)) return value.flatMap((v, i) => strings(v, `${path}[${i}]`));
  if (value && typeof value === 'object')
    return Object.entries(value).flatMap(([k, v]) => strings(v, path ? `${path}.${k}` : k));
  return [];
}

const pages = { home, projects, collaboration, contact, blog };

describe('content files', () => {
  it('have no em or en dash outside experience.ts, in source or in value', () => {
    const files = readdirSync(contentDir).filter((f) => f.endsWith('.ts') && f !== 'experience.ts');
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const source = readFileSync(`${contentDir}${file}`, 'utf8');
      expect(source.match(DASHES), file).toBeNull();
      expect(source, file).not.toMatch(/\\u201[34]|&[mn]dash;/);
    }
    const offenders = strings(pages).filter((s) => DASHES.test(s.text));
    expect(offenders).toEqual([]);
  });

  it('never place him in Munich or Dubai', () => {
    const offenders = strings(pages).filter((s) => /Munich|Dubai/.test(s.text));
    expect(offenders).toEqual([]);
  });
});

describe('no city where the site would say where he lives', () => {
  it('names no Berlin in any page copy except past roles in the protected Experience text', () => {
    for (const [name, content] of Object.entries({ home, projects, collaboration, contact, blog, shell })) {
      const hits = strings(content).filter((s) => /berlin/i.test(s.text)).map((s) => `${name}.${s.path}`);
      expect(hits).toEqual([]);
    }
  });

  it('retitles the Home cell and says the time zone on the Contact ledger', () => {
    expect(home.now.cells.map((c) => c.title)).toContain('Remote');
    expect(contact.ledger.availability.items[0]).toEqual({ title: 'Time zone', text: 'Central European Time (CET)' });
  });

  it('leaves the historical places alone: the Home career table puts the internship in Zagreb', () => {
    const intern = home.career.rows.find((r) => r.title === 'Analytical Consultant Intern');
    expect(intern?.city).toBe('Zagreb');
    expect(home.career.rows.map((r) => r.city)).toEqual(['Amsterdam', 'Hamburg', 'Dublin', 'Zagreb', 'Zagreb']);
  });
});

describe('what the boards draw', () => {
  it('Projects: ten rows in four groups of 3, 3, 3 and 1', () => {
    expect(projects.rows).toHaveLength(10);
    const counts = projects.groups.map((g) => projects.rows.filter((r) => r.group === g.id).length);
    expect(projects.groups.map((g) => g.label)).toEqual([
      'Agent systems',
      'Google Ads health',
      'Apps and tools',
      'How I work',
    ]);
    expect(counts).toEqual([3, 3, 3, 1]);
  });

  it('Projects: only Agent Blueprint has a drawn panel; every other panel is a draft for approval, My System has none', () => {
    const drafts = projects.rows.filter((r) => r.panel?.draft).map((r) => r.slug);
    expect(projects.rows.find((r) => r.slug === 'agent-blueprint')?.panel?.draft).toBe(false);
    expect(projects.rows.find((r) => r.slug === 'my-system')?.panel).toBeNull();
    expect(drafts).toHaveLength(8);
  });

  it('Projects: each Health row opens on the demo sign-in line', () => {
    const health = projects.rows.filter((r) => r.group === 'google-ads-health');
    expect(health.map((r) => r.panel?.note)).toEqual(
      Array(3).fill('Live demo on synthetic data. Sign in with demo@three-dots.dev.'),
    );
  });

  it('Collaboration: twelve AI items, six agentic rows, nine growth rows with campaign health monitoring', () => {
    expect(collaboration.ai.items).toHaveLength(12);
    expect(collaboration.agentic.rows).toHaveLength(6);
    expect(collaboration.growth.rows).toHaveLength(9);
    expect(collaboration.growth.rows.map((r) => r.title)).toContain('Campaign health monitoring');
    expect(strings(collaboration).filter((s) => /monetization/i.test(s.text))).toEqual([]);
    const proof = collaboration.ai.proof.map((s) => s.text).join('');
    expect(proof).toContain('Sign in with demo@three-dots.dev.');
  });

  it('Contact: the ten topic chips in order', () => {
    expect(contact.form.topics.options).toEqual([
      'AI agents and automation',
      'Agentic engineering',
      'Data and analytics',
      'Performance marketing',
      'User acquisition',
      'Measurement and attribution',
      'Strategy and advisory',
      'Workshops',
      'A role on your team',
      'Other',
    ]);
  });

  it('Blog: the seven launch topics, numbered 01 to 07', () => {
    expect(blog.topics.map((t) => `${t.number} ${t.name}`)).toEqual([
      '01 AI agents and automation',
      '02 Agentic engineering',
      '03 Memory and context',
      '04 Data and analytics',
      '05 Growth and measurement',
      '06 Tools and setups',
      '07 A practice run on agents',
    ]);
  });
});

describe('the resume download', () => {
  // sha256 of resume V9 (design workspace inputs/resume-v9.pdf, ruling 106d).
  const RESUME_V9_SHA256 = '480a22e83c665455d0d0819129c35686eaec28a719741585a376f4f7e0aac7b6';
  const served = resolve(here, '../public/resume/Dominik_Benger_Resume.pdf');
  const v9 = '/Users/dbenger/projects/dbenger-site-design/inputs/resume-v9.pdf';

  it('serves resume V9 at /resume/Dominik_Benger_Resume.pdf', () => {
    expect(createHash('sha256').update(readFileSync(served)).digest('hex')).toBe(RESUME_V9_SHA256);
  });

  it.runIf(existsSync(v9))('is byte-identical to the V9 file in the design workspace', () => {
    expect(readFileSync(served).equals(readFileSync(v9))).toBe(true);
  });
});
