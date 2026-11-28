// How many posts the normal build publishes: one Markdown file each in src/content/blog/ (src/content.config.ts).
// The launch-state checks (an empty feed, "No posts are published yet") apply only while this is zero, so the first
// real post does not fail the suite; the one-post build in tests/blog.built.test.ts covers what a post brings.
import { readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const postsDir = resolve(dirname(fileURLToPath(import.meta.url)), '../src/content/blog');

export const PUBLISHED_POSTS = readdirSync(postsDir).filter((file) => file.endsWith('.md')).length;
