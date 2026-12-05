/**
 * The JSON-LD on every page, ported from three-dots.dev's src/lib/structured-data.ts. Every fact is from FACTS.md or
 * the page copy in src/content/: a Person, the WebSite and the page's WebPage on every page (Home's is a ProfilePage);
 * the offerings as an OfferCatalog on Collaboration; the projects as an ItemList on Projects; the Blog on /blog and a
 * BlogPosting on each post. The Person carries no address: the site never says where he lives or works from (ruling 112c).
 *
 * The block is data, not script, so the content security policy does not run it and it needs no hash. It is not
 * hash-checked either, so the JSON is escaped for the page: a `</script>` in a field cannot end the block.
 *
 * Also here: the day each page last changed (src/lib/sitemap-dates.json, kept by scripts/agent-files.mjs), which the
 * WebPage's dateModified and the sitemap's <lastmod> both read, and the address of each page's Markdown copy.
 */
import { existsSync, readFileSync } from 'node:fs';
import { collaboration } from '../content/collaboration';
import { EMAIL } from '../content/contact';
import { LINKS } from '../content/shell';
import { projects } from '../content/projects';
import { SITE_NAME, SITE_URL, blogPostUrl, canonicalUrl, type RoutePath } from './seo';
import DATES from './sitemap-dates.json';

const PERSON_ID = `${SITE_URL}/#person`;
const WEBSITE_ID = `${SITE_URL}/#website`;
const BLOG_ID = `${SITE_URL}/blog#blog`;
const SHARE_IMAGE = `${SITE_URL}/og-image.png`;
const person = { '@id': PERSON_ID };

/** A Blog post as the head needs it. */
export interface PostData {
  readonly slug: string;
  readonly title: string;
  readonly summary: string;
  readonly published: Date;
  readonly updated?: Date;
}

/** A collection entry, reduced to what the structured data reads. */
export function postData(entry: { id: string; data: { title: string; summary: string; published: Date; updated?: Date } }): PostData {
  return { slug: entry.id, ...entry.data };
}

const day = (date: Date) => date.toISOString().slice(0, 10);

/** The day a page's words last changed, from the record scripts/agent-files.mjs keeps. */
export function pageChanged(route: RoutePath): string | undefined {
  return (DATES as Record<string, { changed: string } | undefined>)[route]?.changed;
}

/** The address of a page's Markdown copy, from its canonical address: /index.md for home, /<path>.md otherwise. */
export function markdownPath(canonical: string): string {
  const path = new URL(canonical).pathname;
  return path === '/' ? '/index.md' : `${path}.md`;
}

function personNode() {
  return {
    '@type': 'Person',
    '@id': PERSON_ID,
    name: SITE_NAME,
    url: `${SITE_URL}/`,
    email: `mailto:${EMAIL}`,
    jobTitle: 'Product, Analytics and AI | UA & Performance Marketing',
    description:
      'Independent product, analytics and AI consultant building data products, developer tools and automation systems.',
    sameAs: [LINKS.linkedin, LINKS.github, 'https://three-dots.dev/', 'https://my-system.dbenger.com/'],
    alumniOf: { '@type': 'CollegeOrUniversity', name: 'Rochester Institute of Technology' },
    worksFor: { '@type': 'Organization', '@id': 'https://three-dots.dev/#organization', name: 'Three Dots', url: 'https://three-dots.dev/' },
  };
}

function websiteNode() {
  // Google takes the site name in its results from name, then alternateName
  return {
    '@type': 'WebSite',
    '@id': WEBSITE_ID,
    name: SITE_NAME,
    alternateName: 'dbenger.com',
    url: `${SITE_URL}/`,
    inLanguage: 'en',
    publisher: person,
  };
}

/** Home is about one person, so it is his ProfilePage (a kind of WebPage) with him as its main entity. */
function webPageNode(route: RoutePath, title: string, description: string) {
  const url = canonicalUrl(route);
  const changed = pageChanged(route);
  return {
    '@type': route === '/' ? 'ProfilePage' : 'WebPage',
    ...(route === '/' ? { mainEntity: person } : {}),
    '@id': `${url}#webpage`,
    url,
    name: title,
    description,
    inLanguage: 'en',
    isPartOf: { '@id': WEBSITE_ID },
    about: person,
    // Google reads ProfilePage's dateModified as a DateTime and flags a bare day, so the recorded day is written as
    // the start of that day in UTC
    ...(changed ? { dateModified: `${changed}T00:00:00Z` } : {}),
  };
}

const service = (name: string, description: string) => ({
  '@type': 'Offer',
  itemOffered: { '@type': 'Service', name, description, provider: person },
});

/** The Collaboration offerings: the three ways to work, then each area of work with its services. */
function offerCatalogNode() {
  const { waysToWork, ai, agentic, data, growth, strategy, workshops } = collaboration;
  const section = (name: string, offers: ReturnType<typeof service>[]) => ({ '@type': 'OfferCatalog', name, itemListElement: offers });
  return {
    '@type': 'OfferCatalog',
    '@id': `${canonicalUrl('/collaboration')}#services`,
    name: `${SITE_NAME}: ${collaboration.hero.title}`,
    provider: person,
    itemListElement: [
      section(waysToWork.heading, waysToWork.packages.map((p) => service(p.title, `${p.duration}. ${p.bestIf} ${p.text}`))),
      section(ai.heading, ai.items.map((i) => service(i.title, i.text))),
      section(agentic.heading, agentic.rows.map((i) => service(i.title, i.text))),
      section(data.heading, data.cards.map((i) => service(i.title, i.text))),
      section(growth.heading, growth.rows.map((i) => service(i.title, i.text))),
      section(strategy.heading, strategy.rows.map((i) => service(i.title, i.text))),
      section(workshops.heading, workshops.rows.map((r) => service(r.label, r.text))),
    ],
  };
}

function projectListNode() {
  return {
    '@type': 'ItemList',
    '@id': `${canonicalUrl('/projects')}#projects`,
    name: `${SITE_NAME}: ${projects.hero.title}`,
    itemListElement: projects.rows.map((row, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      item: { '@type': 'CreativeWork', name: row.name, description: row.tagline, url: row.href, creator: person },
    })),
  };
}

function blogNode(posts: readonly PostData[]) {
  return {
    '@type': 'Blog',
    '@id': BLOG_ID,
    name: `${SITE_NAME}: Blog`,
    url: canonicalUrl('/blog'),
    inLanguage: 'en',
    author: person,
    publisher: person,
    blogPost: posts.map((post) => ({ '@id': `${blogPostUrl(post.slug)}#post` })),
  };
}

function blogPostingNode(post: PostData) {
  const url = blogPostUrl(post.slug);
  return {
    '@type': 'BlogPosting',
    '@id': `${url}#post`,
    headline: post.title,
    description: post.summary,
    datePublished: day(post.published),
    dateModified: day(post.updated ?? post.published),
    author: person,
    publisher: person,
    mainEntityOfPage: url,
    url,
    image: SHARE_IMAGE,
    inLanguage: 'en',
    isPartOf: { '@id': BLOG_ID },
  };
}

export interface PageInput {
  readonly route: RoutePath;
  readonly title: string;
  readonly description: string;
  /** Every post, newest first: the Blog lists them. Only /blog and its posts need them. */
  readonly posts?: readonly PostData[];
  /** The post this page is, on /blog/<slug>. */
  readonly post?: PostData;
}

/** The structured-data graph of a page. */
export function structuredDataFor({ route, title, description, posts = [], post }: PageInput): Record<string, unknown> {
  const graph: Record<string, unknown>[] = [personNode(), websiteNode()];
  if (post) graph.push(blogPostingNode(post));
  else {
    graph.push(webPageNode(route, title, description));
    if (route === '/collaboration') graph.push(offerCatalogNode());
    if (route === '/projects') graph.push(projectListNode());
    if (route === '/blog') graph.push(blogNode(posts));
  }
  return { '@context': 'https://schema.org', '@graph': graph };
}

/** The JSON for the page's ld+json block, with `<` escaped so no field can end the block. */
export function jsonLdText(data: Record<string, unknown>): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

/**
 * The sitemap's <lastmod> for an address: a page's recorded day, a post's own date (updated, else published) read
 * from its front matter, or nothing. astro.config.mjs calls it for each sitemap entry at build.
 */
export function sitemapLastmod(url: string, postsDir: URL): string | undefined {
  const path = new URL(url).pathname.replace(/\/$/, '') || '/';
  const page = pageChanged(path as RoutePath);
  if (page) return page;
  const slug = /^\/blog\/([^/]+)$/.exec(path)?.[1];
  if (!slug) return undefined;
  const file = new URL(`${slug}.md`, postsDir);
  if (!existsSync(file)) return undefined;
  const front = /^---\n([\s\S]*?)\n---/.exec(readFileSync(file, 'utf8'))?.[1] ?? '';
  const field = (key: string) => new RegExp(`^${key}:\\s*["']?(\\d{4}-\\d{2}-\\d{2})`, 'm').exec(front)?.[1];
  return field('updated') ?? field('published');
}
