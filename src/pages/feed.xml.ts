/**
 * /feed.xml, the Blog's RSS 2.0 feed (/blog/rss.xml forwards here, vercel.json). One item per post, newest first,
 * each dated from the post. The channel carries no build date, so the file only changes when a post does: at launch
 * it is a valid channel with no items.
 */
import rss from '@astrojs/rss';
import { getPosts, topicOf } from '../components/blog/posts';
import { BLOG_FEED, SITE_URL, blogPostPath } from '../lib/seo';

export async function GET() {
  const posts = await getPosts();
  return rss({
    title: BLOG_FEED.title,
    description: BLOG_FEED.description,
    site: BLOG_FEED.link,
    trailingSlash: false,
    xmlns: { atom: 'http://www.w3.org/2005/Atom' },
    customData: `<language>en</language><atom:link href="${SITE_URL}${BLOG_FEED.path}" rel="self" type="application/rss+xml"/>`,
    items: posts.map((post) => ({
      title: post.data.title,
      description: post.data.summary,
      link: blogPostPath(post.id),
      pubDate: post.data.published,
      categories: [topicOf(post).name],
    })),
  });
}
