/**
 * The Blog's posts: one Markdown file per post in src/content/blog/, the file name being the post's address
 * (/blog/<file name>). The folder is empty at launch, and every Blog page, the feed and the agent files read the
 * posts from here, so the first post needs no other change.
 *
 * BLOG_POSTS_DIR, when set, names another folder to read the posts from. The Blog's built tests use it to build the
 * site with the fixture post in tests/fixtures/blog; the site's own build never sets it.
 */
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { BLOG_TOPICS, type BlogTopicSlug } from './content/blog-topics';

const topicSlugs = BLOG_TOPICS.map((topic) => topic.slug) as [BlogTopicSlug, ...BlogTopicSlug[]];

const postsDir = process.env.BLOG_POSTS_DIR
  ? pathToFileURL(`${resolve(process.env.BLOG_POSTS_DIR)}/`)
  : new URL('./content/blog/', import.meta.url);

const blog = defineCollection({
  loader: glob({ pattern: '*.md', base: postsDir }),
  schema: z.object({
    title: z.string(),
    /** One sentence: the index row's summary, the article's dek and the feed item's description. */
    summary: z.string(),
    published: z.coerce.date(),
    /** Set when the post was changed after it went out. */
    updated: z.coerce.date().optional(),
    topic: z.enum(topicSlugs),
  }),
});

export const collections = { blog };
