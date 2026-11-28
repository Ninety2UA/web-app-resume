// @vitest-environment node
// The build's SKILL.md guard: scripts/check_site.py, run the way package.json's build runs it, over a small built
// folder. The one skill the site publishes passes by its exact path; any other SKILL.md fails the build, a stray one at
// the root included.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { SKILL_FILE } from '../scripts/agent-files.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PAGE =
  '<!doctype html><html><head><title>Home</title><meta name="description" content="A page.">' +
  '<link rel="canonical" href="https://dbenger.com/"></head><body><main><h1>Home</h1></main></body></html>';

/** The check_site.py arguments of package.json's build script, after the build folder. */
function buildArgs(): string[] {
  const build = JSON.parse(readFileSync(resolve(ROOT, 'package.json'), 'utf8')).scripts.build as string;
  const check = build.split('&&').map((step) => step.trim()).find((step) => step.startsWith('python3 scripts/check_site.py'));
  expect(check, 'the build runs the site check').toBeTruthy();
  return check!.split(/\s+/).slice(3);
}

let dist = '';
function site(files: string[]) {
  dist = mkdtempSync(join(tmpdir(), 'check-site-'));
  writeFileSync(join(dist, 'index.html'), PAGE);
  for (const file of files) {
    mkdirSync(dirname(join(dist, file)), { recursive: true });
    writeFileSync(join(dist, file), '---\nname: test\n---\n');
  }
  return spawnSync('python3', [resolve(ROOT, 'scripts/check_site.py'), dist, ...buildArgs()], { encoding: 'utf8' });
}

afterEach(() => {
  if (dist) rmSync(dist, { recursive: true, force: true });
  dist = '';
});

describe('the build\'s SKILL.md guard', () => {
  it('allows the published skill by its exact path', () => {
    const args = buildArgs();
    expect(args[args.indexOf('--allow') + 1]).toBe(SKILL_FILE);
    const run = site([SKILL_FILE]);
    expect(run.stdout).toBe('');
    expect(run.status, run.stderr).toBe(0);
  });

  it.each(['SKILL.md', 'node_modules/some-package/SKILL.md', '.well-known/agent-skills/other/SKILL.md'])(
    'fails the build on a stray %s beside the published skill',
    (stray) => {
      const run = site([SKILL_FILE, stray]);
      expect(run.status).toBe(1);
      expect(run.stdout.trim()).toBe(`${stray}: matches the forbidden pattern SKILL.md; keep it out of the build`);
    },
  );
});
