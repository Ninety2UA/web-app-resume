// Built tests: they read what `npm run build` wrote to .vercel/output (the Vercel adapter's Build Output API
// folder; static/ is what the CDN serves). Run `npm run build` before `npm test`.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { NOT_FOUND, ROUTE_SEO, canonicalUrl, type RoutePath } from '../src/lib/seo';

const OUTPUT = `${resolve(dirname(fileURLToPath(import.meta.url)), '..', '.vercel', 'output')}/`;
const STATIC = `${OUTPUT}static/`;
const PAGES: RoutePath[] = ['/', '/experience', '/projects', '/collaboration', '/contact', '/blog', '/legal', '/privacy', '/cookies'];

interface Route {
  src?: string;
  dest?: string;
  status?: number;
  continue?: boolean;
  handle?: string;
  headers?: Record<string, string>;
  has?: unknown[];
}

const fileFor = (path: string) => (path === '/' ? 'index.html' : `${path.slice(1)}/index.html`);
const read = (file: string) => readFileSync(`${STATIC}${file}`, 'utf8');
const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html');
const sha256 = (text: string) => `sha256-${createHash('sha256').update(text).digest('base64')}`;

beforeAll(() => {
  if (!existsSync(`${STATIC}index.html`)) {
    throw new Error(`no prerendered site in ${STATIC}: run \`npm run build\` first`);
  }
});

describe('every page builds with its own title, description and canonical', () => {
  const heads = () =>
    PAGES.map((path) => {
      const doc = parse(read(fileFor(path)));
      return {
        path,
        title: doc.title,
        description: doc.querySelector('meta[name="description"]')?.getAttribute('content'),
        canonical: doc.querySelector('link[rel="canonical"]')?.getAttribute('href'),
      };
    });

  it.each(PAGES)('%s carries the head seo.ts gives it', (path) => {
    const head = heads().find((h) => h.path === path)!;
    expect(head.title).toBe(ROUTE_SEO[path].title);
    expect(head.description).toBe(ROUTE_SEO[path].description);
    expect(head.canonical).toBe(canonicalUrl(path));
  });

  // a link shared on LinkedIn, Slack or X shows the page's own title and sentence, not only the image
  it.each(PAGES)('%s carries its share card words: og:title, og:description, og:url and og:type', (path) => {
    const doc = parse(read(fileFor(path)));
    const og = (key: string) => doc.querySelector(`meta[property="og:${key}"]`)?.getAttribute('content');
    expect(og('title')).toBe(ROUTE_SEO[path].title);
    expect(og('description')).toBe(ROUTE_SEO[path].description);
    expect(og('url')).toBe(canonicalUrl(path));
    expect(doc.querySelectorAll('meta[property="og:type"]')).toHaveLength(1);
    expect(og('type')).toBe('website');
  });

  it('no two pages share a title, a description or a canonical', () => {
    const all = heads();
    for (const key of ['title', 'description', 'canonical'] as const) {
      expect(new Set(all.map((h) => h[key])).size, key).toBe(PAGES.length);
    }
  });

  it('canonicals are on https://dbenger.com without a trailing slash', () => {
    expect(heads().map((h) => h.canonical)).toEqual([
      'https://dbenger.com/',
      'https://dbenger.com/experience',
      'https://dbenger.com/projects',
      'https://dbenger.com/collaboration',
      'https://dbenger.com/contact',
      'https://dbenger.com/blog',
      'https://dbenger.com/legal',
      'https://dbenger.com/privacy',
      'https://dbenger.com/cookies',
    ]);
  });
});

describe('an unknown address', () => {
  it('serves the 404 page with status 404', () => {
    const routes: Route[] = JSON.parse(readFileSync(`${OUTPUT}config.json`, 'utf8')).routes;
    const path = '/no-such-page';
    const matches = (r: Route) => r.src !== undefined && new RegExp(r.src).test(path);
    const filesystem = routes.findIndex((r) => r.handle === 'filesystem');
    expect(filesystem, 'config.json has a filesystem phase').toBeGreaterThanOrEqual(0);
    // before the file lookup, only header rules that continue may touch the address
    for (const r of routes.slice(0, filesystem).filter(matches)) {
      expect(r.continue && r.dest === undefined && r.status === undefined, JSON.stringify(r)).toBe(true);
    }
    // no file answers it, so the first matching route after the lookup decides
    // (a browser's request: the 404 page's Markdown copy answers only an agent that asks for it)
    const decided = routes.slice(filesystem + 1).find((r) => r.handle === undefined && matches(r) && !r.continue && !r.has);
    expect(decided).toMatchObject({ dest: '/404.html', status: 404 });
    expect(existsSync(`${STATIC}no-such-page/index.html`)).toBe(false);
    expect(parse(read('404.html')).title).toBe(NOT_FOUND.title);
  });

  it('/site.html, the old single-page site, is not served', () => {
    expect(existsSync(`${STATIC}site.html`)).toBe(false);
  });
});

describe('fonts', () => {
  const doc = () => parse(read('index.html'));
  const css = () => {
    const d = doc();
    const inline = [...d.querySelectorAll('style')].map((s) => s.textContent ?? '');
    const linked = [...d.querySelectorAll('link[rel="stylesheet"]')].map((l) =>
      read(l.getAttribute('href')!.replace(/^\//, '')),
    );
    return [...inline, ...linked].join('\n');
  };
  const faces = (family: string) =>
    [...css().matchAll(/@font-face\s*\{([^}]*)\}/g)]
      .map(([, body]) => Object.fromEntries([...body.matchAll(/([\w-]+)\s*:\s*([^;]+)/g)].map(([, k, v]) => [k, v.trim()])))
      .filter((f) => f['font-family']?.replace(/["']/g, '') === family);
  // Astro gives each face a hashed family name (Geist-f041601027662e29), so a copy installed on the visitor's
  // machine never stands in for it; the variable from astro.config.mjs names that face and the fallbacks behind it.
  const stack = (variable: string) =>
    (new RegExp(`${variable}\\s*:([^;}]+)`).exec(css())?.[1] ?? '').split(',').map((f) => f.trim().replace(/["']/g, ''));
  const fileOf = (face: Record<string, string>) => /url\("?([^")]+\.woff2)"?\)/.exec(face.src)?.[1];

  it.each([
    // optional: a face never swaps in after the first render, so no line moves when it lands (CLS 0, plan R11)
    ['--font-geist', 'Geist-var-latin.woff2', 'Geist Fallback', 'optional'],
    ['--font-geist-mono', 'GeistMono-var-latin.woff2', 'Geist Mono Fallback', 'optional'],
  ])('the built CSS carries the %s face, serving %s, with its fallback faces behind it', (variable, file, fallback, display) => {
    const [family, next] = stack(variable);
    expect(next).toBe(fallback);
    const [face, ...rest] = faces(family);
    expect(face, family).toBeDefined();
    expect(rest, family).toHaveLength(0);
    expect(face['font-display']).toBe(display);
    const served = readFileSync(`${STATIC}${fileOf(face)!.replace(/^\//, '')}`);
    expect(served.equals(readFileSync(resolve(OUTPUT, '..', '..', 'src', 'assets', 'fonts', file)))).toBe(true);
  });

  it('the built CSS carries the metric-matched fallback faces for every weight band', () => {
    const fallback = faces('Geist Fallback').map((f) => {
      const [lo, hi = lo] = f['font-weight'].split(/\s+/).map(Number);
      const ranges = (f['unicode-range'] ?? 'U+0-10FFFF').split(',').map((r) => {
        const [a, b = a] = r.trim().replace(/^U\+/i, '').split('-').map((h) => Number.parseInt(h, 16));
        return [a, b];
      });
      return { lo, hi, ranges, sizeAdjust: f['size-adjust'] };
    });
    for (const weight of [400, 450, 500, 600, 700]) {
      for (const char of [0x20, 0x30, 0x61]) {
        const covering = fallback.filter(
          (f) => f.lo <= weight && weight <= f.hi && f.ranges.some(([a, b]) => a <= char && char <= b),
        );
        expect(covering, `weight ${weight}, U+${char.toString(16)}`).toHaveLength(1);
        expect(covering[0].sizeAdjust).toMatch(/%$/);
      }
    }
    expect(faces('Geist Mono Fallback')).toHaveLength(1);
  });

  it('preloads Geist and not Geist Mono', () => {
    const preloads = [...doc().querySelectorAll('link[rel="preload"][as="font"]')].map((l) => l.getAttribute('href'));
    expect(preloads).toEqual([fileOf(faces(stack('--font-geist')[0])[0])]);
  });

  // the hero computer's wallpaper is the largest paint on the six pages that draw it; CSS alone finds it late
  it.each(PAGES)('%s preloads the hero wallpaper exactly when its hero draws one', (path) => {
    const html = parse(read(fileFor(path)));
    const preloads = [...html.querySelectorAll('link[rel="preload"][as="image"]')].map((l) => l.getAttribute('href'));
    const drawn = ['/', '/experience', '/projects', '/collaboration', '/contact', '/blog'].includes(path);
    expect(preloads).toEqual(drawn ? ['/wallpapers/w8-fog-hills.webp'] : []);
    if (drawn) expect(read(fileFor(path))).toMatch(/url\(['"]?\/wallpapers\/w8-fog-hills\.webp/);
  });
});

describe('content security policy', () => {
  const policy = (file: string) =>
    parse(read(file)).querySelector('meta[http-equiv="content-security-policy"]')?.getAttribute('content') ?? '';

  it.each([...PAGES, '/404'])('%s carries a policy that only allows its own scripts', (path) => {
    const csp = policy(path === '/404' ? '404.html' : fileFor(path));
    expect(csp).toMatch(/script-src 'self'/);
    expect(csp).not.toMatch(/script-src[^;]*'unsafe-inline'/);
  });

  // A meta policy binds only what the parser meets after it, so a script above it would run unchecked.
  it.each([...PAGES, '/404'])('%s has no executable script before its policy', (path) => {
    const html = read(path === '/404' ? '404.html' : fileFor(path));
    const at = html.indexOf('http-equiv="content-security-policy"');
    expect(at).toBeGreaterThan(0);
    const before = html.slice(0, at).match(/<script\b(?![^>]*type="application\/ld\+json")[^>]*>/g) ?? [];
    expect(before).toEqual([]);
  });

  // ruling 170a
  it.each([...PAGES, '/404'])('%s says which pointer is in use before anything can be pressed, and its policy allows it', (path) => {
    const file = path === '/404' ? '404.html' : fileFor(path);
    const doc = parse(read(file));
    // the one that sets data-touch (pointer.ts); the toolbar's early script only reads it
    const scripts = [...doc.querySelectorAll('script:not([src]):not([type])')].filter((s) => s.textContent?.includes('toggleAttribute("data-touch"'));
    expect(scripts).toHaveLength(1);
    expect(policy(file)).toContain(`'${sha256(scripts[0].textContent!)}'`);
    const first = doc.querySelector('a, button')!;
    expect(scripts[0].compareDocumentPosition(first) & 4).toBe(4); // Node.DOCUMENT_POSITION_FOLLOWING
  });

  it("the hash-landing script inlined in / is allowed by the hash in /'s policy", () => {
    const scripts = [...parse(read('index.html')).querySelectorAll('script:not([src]):not([type])')];
    const landing = scripts.find((s) => s.textContent?.includes('replaceState'));
    expect(landing).toBeDefined();
    expect(policy('index.html')).toContain(`'${sha256(landing!.textContent!)}'`);
    for (const path of PAGES.filter((p) => p !== '/')) {
      expect(read(fileFor(path)), path).not.toContain(landing!.textContent!);
    }
  });
});
