// @vitest-environment node
// The knowledge base every AI route sends with its prompt, checked against resume V9 and the redesign's rulings.
import { describe, expect, it } from 'vitest';
import { DOMINIK_CONTEXT } from '../../src/lib/ai/knowledge';
import { projects } from '../../src/content/projects';

describe('the knowledge base', () => {
  it('states the Google tenure as 2017 to 2025 and never as "9+ years"', () => {
    expect(DOMINIK_CONTEXT).toContain('Google, 2017 to 2025');
    expect(DOMINIK_CONTEXT).not.toMatch(/9\+ years/);
  });

  it('points to dbenger.com/projects, not the old hash address', () => {
    expect(DOMINIK_CONTEXT).toContain('dbenger.com/projects');
    expect(DOMINIK_CONTEXT).not.toContain('#projects');
  });

  it('never says where he lives', () => {
    expect(DOMINIK_CONTEXT).not.toMatch(/berlin/i);
    expect(DOMINIK_CONTEXT).not.toMatch(/Munich|Dubai/);
  });

  it('keeps the redacted figures as written', () => {
    expect(DOMINIK_CONTEXT).toContain('$XXXmm+');
    expect(DOMINIK_CONTEXT).toContain('$XXXk to $XXMM');
  });

  it('carries the V9 additions', () => {
    expect(DOMINIK_CONTEXT).toContain('my-system.dbenger.com');
    expect(DOMINIK_CONTEXT).toContain('hosted agent reachable from Slack, Linear and Telegram');
    expect(DOMINIK_CONTEXT).toContain('Gemini Enterprise Agent Platform');
    expect(DOMINIK_CONTEXT).toContain('Factory Droid');
    expect(DOMINIK_CONTEXT).toContain('Paradev');
    expect(DOMINIK_CONTEXT).not.toMatch(/\bJules\b|Conductor|Superset/);
  });

  it('holds no em or en dashes', () => {
    expect(DOMINIK_CONTEXT).not.toMatch(/[\u2013\u2014]/);
  });

  it('describes exactly the projects the Projects page shows, and none that left the site', () => {
    const onThePage = projects.rows.map((row) => row.name);
    const described = [...DOMINIK_CONTEXT.matchAll(/^\*\*(.+?)\*\* \(https?:\/\//gm)].map((m) => m[1]);
    expect(described.sort()).toEqual([...onThePage].sort());
    expect(DOMINIK_CONTEXT).not.toMatch(/Knowledge Hub|Job Application Example/);
  });
});

