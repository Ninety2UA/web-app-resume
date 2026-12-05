/**
 * The single source of each page's title, description and canonical address. Base.astro writes the head from
 * here, astro.config.mjs takes the site's origin from here, and the built tests compare the pages against it.
 *
 * Addresses are clean: the origin with no trailing slash, every page but home without one either (Astro's
 * trailingSlash 'never', which the Vercel adapter turns into a 308 from /page/ to /page).
 */

export const SITE_URL = 'https://dbenger.com';
export const SITE_NAME = 'Dominik Benger';

/** The legal notice, the privacy policy and the cookie policy: linked from the footer's bottom row, not the header. */
export type LegalRoute = '/legal' | '/privacy' | '/cookies';

export type RoutePath = '/' | '/experience' | '/projects' | '/collaboration' | '/contact' | '/blog' | LegalRoute;

export interface RouteSeo {
  title: string;
  description: string;
}

export const ROUTE_SEO: Record<RoutePath, RouteSeo> = {
  '/': {
    title: 'Dominik Benger: Product, Analytics and AI',
    description:
      'Dominik Benger is an independent product, analytics and AI consultant, building data products, developer tools and automation systems.',
  },
  '/experience': {
    title: 'Experience: Google, Performance Marketing and Analytics | Dominik Benger',
    description:
      'Google from 2017 to 2025, ending as Senior Analytical Lead in Large Customer Sales, then independent product, analytics and AI work.',
  },
  '/projects': {
    title: 'Projects | Dominik Benger',
    description:
      'The systems Dominik Benger built and runs: Agent Blueprint, Agent Triforge, the PM Operating System and Google Ads health solutions with an AI layer.',
  },
  '/collaboration': {
    title: 'Work With Me: AI, Data and Growth Consulting | Dominik Benger',
    description:
      'How to work with Dominik Benger on product, analytics and AI: what he takes on, and the Audit, Build and Operate engagements.',
  },
  '/contact': {
    title: 'Contact | Dominik Benger',
    description: 'Book a call with Dominik Benger, send him a message or download his resume as a PDF.',
  },
  '/blog': {
    title: 'Blog | Dominik Benger',
    description: 'Writing by Dominik Benger on product, analytics and AI.',
  },
  '/legal': {
    title: 'Legal notice | Dominik Benger',
    description: 'Who runs dbenger.com, how to reach him, and what the AI answers on the site are and are not.',
  },
  '/privacy': {
    title: 'Privacy policy | Dominik Benger',
    description:
      'What happens to what you type and send on dbenger.com: the AI features, the contact form, email and booking, the services involved and your rights.',
  },
  '/cookies': {
    title: 'Cookie policy | Dominik Benger',
    description: 'dbenger.com sets no cookies and stores nothing on your device. What that means, and what other sites do.',
  },
};

/** The page for an address the site does not have. It carries no canonical: it stands for no address. */
export const NOT_FOUND: RouteSeo = {
  title: 'Page not found | Dominik Benger',
  description: 'There is no page at this address on dbenger.com.',
};

/** The absolute canonical address of a route: home keeps its single slash, every other page has none. */
export function canonicalUrl(path: RoutePath): string {
  return path === '/' ? `${SITE_URL}/` : `${SITE_URL}${path}`;
}

/** The Blog's RSS feed (/blog/rss.xml forwards here, vercel.json). Its channel links to the Blog page. */
export const BLOG_FEED = {
  path: '/feed.xml',
  title: ROUTE_SEO['/blog'].title,
  description: ROUTE_SEO['/blog'].description,
  link: canonicalUrl('/blog'),
};

/** A Blog post's address: /blog/<slug>, the slug being the post's file name. */
export function blogPostPath(slug: string): string {
  return `/blog/${slug}`;
}

/** A Blog post's title and description: its own title with the site's name, and its one-sentence summary. */
export function blogPostSeo(post: { title: string; summary: string }): RouteSeo {
  return { title: `${post.title} | ${SITE_NAME}`, description: post.summary };
}

/** The absolute canonical address of a Blog post. */
export function blogPostUrl(slug: string): string {
  return `${SITE_URL}${blogPostPath(slug)}`;
}
