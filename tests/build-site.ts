// Builds a copy of the site in a temporary folder, for the tests that need a site other than the one `npm run build`
// wrote: a second build to compare, or one with the post in tests/fixtures/blog. The copy has the sources and the
// config (node_modules linked) and runs Astro's build API there, so it never touches .vercel/output.
import { execFile } from 'node:child_process';
import { cpSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
/** The folder with the one fixture post. */
export const FIXTURE_POSTS = `${ROOT}/tests/fixtures/blog`;

const execFileAsync = promisify(execFile);
const roots: string[] = [];

/** Builds the site with the posts in `postsDir` (null: the site's own) and returns its .vercel/output folder. */
export async function buildSite(postsDir: string | null): Promise<string> {
  // the real path: on macOS the temporary folder sits behind a link (/var is /private/var), which Astro's module ids
  // do not follow
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'site-build-')));
  roots.push(root);
  for (const entry of ['src', 'public', 'astro.config.mjs', 'tsconfig.json', 'package.json', 'vercel.json']) {
    cpSync(`${ROOT}/${entry}`, `${root}/${entry}`, { recursive: true });
  }
  symlinkSync(`${ROOT}/node_modules`, `${root}/node_modules`, 'dir');
  // the caches would otherwise sit in node_modules, which the copy shares with the project
  const options = { root, cacheDir: `${root}/cache`, vite: { cacheDir: `${root}/cache/vite` }, logLevel: 'error' };
  const script = `const { build } = await import('astro'); await build(${JSON.stringify(options)});`;
  const env: Record<string, string | undefined> = { ...process.env, BLOG_POSTS_DIR: postsDir ?? '' };
  for (const key of Object.keys(env)) if (key === 'NODE_ENV' || key.startsWith('VITEST')) delete env[key];
  await execFileAsync(process.execPath, ['--input-type=module', '-e', script], {
    cwd: root,
    env,
    maxBuffer: 64 * 1024 * 1024,
  });
  return `${root}/.vercel/output/`;
}

/** Removes every copy this file's caller built. */
export function removeBuilds() {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
}
