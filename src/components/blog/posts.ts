/**
 * The Blog's posts as the pages and the feed read them: newest first, each with its topic, its month and its reading
 * time. One source for /blog, /blog/<slug> and /feed.xml.
 */
import { getCollection, type CollectionEntry } from 'astro:content';
import { BLOG_TOPICS, type BlogTopic } from '../../content/blog-topics';

export type Post = CollectionEntry<'blog'>;

/** Words per minute behind the reading time, rounded up to whole minutes. */
const WORDS_PER_MINUTE = 230;

export async function getPosts(): Promise<Post[]> {
  const posts = await getCollection('blog');
  return posts.sort((a, b) => b.data.published.getTime() - a.data.published.getTime() || a.id.localeCompare(b.id));
}

export function topicOf(post: Post): BlogTopic {
  return BLOG_TOPICS.find((topic) => topic.slug === post.data.topic)!;
}

/** Minutes to read the post's text: code blocks, link addresses and Markdown marks are not counted. */
export function readingMinutes(post: Post): number {
  const prose = (post.body ?? '').replace(/```[\s\S]*?```/g, ' ').replace(/\]\([^)]*\)/g, ' ');
  const words = prose.match(/[\p{L}\p{N}][\p{L}\p{N}'’.]*/gu)?.length ?? 0;
  return Math.max(1, Math.ceil(words / WORDS_PER_MINUTE));
}

const MONTH = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** "February 2026", as the boards date a post. */
export function monthOf(date: Date): string {
  return MONTH.format(date);
}

/** The date for a time element's datetime attribute: 2026-02-05. */
export function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Fills {n} in a reading-time string. */
export function withMinutes(template: string, minutes: number): string {
  return template.replace('{n}', String(minutes));
}
