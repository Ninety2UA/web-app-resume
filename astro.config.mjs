// @ts-check
// dbenger.com: every page prerendered to static HTML on Vercel, React only in the islands that need it, Tailwind 4,
// the D1 Workstation tokens (src/styles/tokens.css). On-demand routes opt out of prerendering one by one.
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { defineConfig, fontProviders } from 'astro/config';
import vercel from '@astrojs/vercel';
import react from '@astrojs/react';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';
import { SITE_URL } from './src/lib/seo.ts';
import { sitemapLastmod } from './src/lib/structured-data.ts';

// The Blog's posts, where src/content.config.ts reads them: a post's own date is its sitemap <lastmod>.
const postsDir = process.env.BLOG_POSTS_DIR
  ? pathToFileURL(`${resolve(process.env.BLOG_POSTS_DIR)}/`)
  : new URL('./src/content/blog/', import.meta.url);

export default defineConfig({
  site: SITE_URL,
  // today's addresses have no trailing slash (dbenger.com/projects); the adapter answers /projects/ with a 308
  trailingSlash: 'never',
  adapter: vercel({ maxDuration: 30 }),
  build: {
    // one request fewer before first paint; a render-blocking stylesheet costs about a second on a throttled phone
    inlineStylesheets: 'always',
  },
  integrations: [
    react(),
    sitemap({
      filter: (page) => !/\/404\/?$/.test(page),
      // <lastmod> is the day a page's words last changed (src/lib/sitemap-dates.json), never the build's date
      serialize: (item) => {
        const lastmod = sitemapLastmod(item.url, postsDir);
        return lastmod ? { ...item, lastmod } : item;
      },
    }),
  ],
  security: {
    // Astro hashes the scripts and styles it emits into a CSP meta tag, which it writes at the end of each page's
    // head; an inline script it does not process adds its own hash (index.astro). Style attributes, which the motion
    // scenes and React style props set, are allowed on their own directive; <style> and <link> stay hash-checked.
    // frame-ancestors cannot sit in a meta tag, so vercel.json sends it as a header.
    csp: {
      // base-uri and form-action do not fall back to default-src, so they are set on their own
      directives: ["default-src 'self'", "connect-src 'self'", "object-src 'none'", "base-uri 'self'", "form-action 'self'"],
      styleDirective: {
        resources: [{ resource: "'self'", kind: 'element' }, { resource: "'unsafe-inline'", kind: 'attribute' }],
      },
    },
  },
  markdown: {
    // Blog code blocks are drawn in ink only (Blog article board), so they need no highlighter. Shiki, the default,
    // colours tokens with inline styles and loads its themes at build time; Prism would add a stylesheet the design
    // has no use for. Plain <pre><code> keeps the page inside the content security policy with nothing to hash.
    syntaxHighlight: false,
  },
  fonts: [
    {
      provider: fontProviders.local(),
      name: 'Geist',
      cssVariable: '--font-geist',
      // "Geist Fallback" is the set of metric-matched Arial faces in src/styles/global.css: one per weight band for
      // letters, one for digits and one for the space, each carrying Geist's width and its ascent and descent, so
      // the layout made before Geist arrives already has Geist's line breaks. Astro's generated fallback is one
      // Arial face for every weight, which moves lines when the real font lands.
      fallbacks: ['Geist Fallback', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      optimizedFallbacks: false,
      options: {
        variants: [
          {
            weight: '100 900',
            style: 'normal',
            // optional and preloaded: Chrome holds the first render briefly for a preloaded optional face and never
            // swaps it in later, so no line moves when Geist lands (CLS 0 on a cold Slow 4G load, plan R11). On a
            // connection too slow for that wait the page keeps its metric-matched fallback, and Geist, downloaded
            // meanwhile, draws every page after it. block laid the text out in the fallback first, then moved a few
            // wrapped lines by 20 to 30 px when Geist arrived.
            display: 'optional',
            src: ['./src/assets/fonts/Geist-var-latin.woff2'],
          },
        ],
      },
    },
    {
      provider: fontProviders.local(),
      name: 'Geist Mono',
      cssVariable: '--font-geist-mono',
      // only real terminals and Blog code blocks use it; "Geist Mono Fallback" (global.css) is Menlo or Courier
      // scaled to Geist Mono's 0.6 em advance, so a line keeps its breaks when the font swaps in
      fallbacks: ['Geist Mono Fallback', 'ui-monospace', 'monospace'],
      optimizedFallbacks: false,
      options: {
        variants: [
          {
            weight: '100 900',
            style: 'normal',
            // optional for the same reason as Geist: a terminal or code line never moves when the face arrives
            display: 'optional',
            src: ['./src/assets/fonts/GeistMono-var-latin.woff2'],
          },
        ],
      },
    },
  ],
  vite: {
    plugins: [tailwindcss()],
  },
});
