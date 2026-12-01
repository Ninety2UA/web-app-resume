# dbenger.com: Dominik Benger's site

## Project overview

Dominik Benger's personal site at dbenger.com: what he works on, his career, the projects he built, how to hire him, a
Blog and a contact form, with three AI features (Ask on Home; the message drafter and the Agenda Builder on Contact).
Built with Astro 7, deployed on Vercel. The design is D1 Workstation, signed off on 2026-11-26.

AGENTS.md and CLAUDE.md carry the same text; change both together.

## Startup ritual

When this repository is opened on its own, before changing anything:

1. Read `docs/STATUS.md`.
2. Check git state: `git status`, `git log --oneline -10`, `git diff --stat`.
3. Summarize for the user: the branch and any uncommitted work, the last few commits, anything open in
   `docs/STATUS.md`, and anything that needs attention (uncommitted changes, a failing build or test).
4. Wait for the user's instructions before making changes.

Inside the ninety2 repository (`products/web-app-resume/`), the product's own AGENTS.md, STATUS.md and TASKS.md lead
instead, under that repository's rules.

## Stack

- **Framework:** Astro 7 (`astro` 7.4.13) with the Vercel adapter (`@astrojs/vercel`). Every page is prerendered to
  static HTML; the five API routes set `prerender = false` and run as Vercel functions (at most 30 s each,
  `maxDuration` in `astro.config.mjs`). `trailingSlash: 'never'`: `/projects/` answers a 308 to `/projects`.
- **Islands:** React 19 (`@astrojs/react`) only where React state is needed: the Home Ask form
  (`src/components/home/Ask.tsx`) and the Contact island (`src/components/contact/ContactIsland.tsx`: the form, the
  drafter and the Agenda Builder). Both hydrate when they come into view (`client:visible`). Everything else is Astro
  components with small bundled scripts.
- **Styling:** Tailwind 4 through `@tailwindcss/vite`. The D1 tokens are in `src/styles/tokens.css` (light only,
  radius 0, no shadows, 1 px frames, one emerald accent) and are mapped into Tailwind's theme in `src/styles/global.css`.
- **Fonts:** Geist and Geist Mono as local variable fonts (`src/assets/fonts/`) through Astro's fonts API, with
  metric-matched fallback faces so lines keep their breaks when the font arrives (`astro.config.mjs`, `global.css`).
- **Other packages:** `@astrojs/sitemap`, `@astrojs/rss` (the feed), `@modelcontextprotocol/sdk` (the MCP route),
  `resend` (the contact route). Gemini is called with plain `fetch`, no SDK.
- **Types and tests:** TypeScript, strict (`astro check`). vitest 5 with jsdom; built tests read the prerendered output;
  browser tests drive Playwright: Chromium, WebKit on some pages, and Firefox for the scaled drawings where Playwright
  has it installed. Playwright's WebKit is not Safari; check layout and scaling changes in Safari too.
- **Runtime:** Node 22.23.4 or newer (`engines`), npm (`package-lock.json`), and `python3` for the build's site check.

## Commands

Run from the project folder.

- `npm install`
- `npm run dev`: `astro dev`, the site with hot reload. The API routes run too and need no key (see Environment).
- `npm run build`: `astro build`, then `node scripts/agent-files.mjs` (the agent files, written into the static
  output), then `python3 scripts/check_site.py .vercel/output/static --trailing-slash never` with `--allow` for the
  published skill, so any other SKILL.md fails. Output: `.vercel/output/`, the static pages in
  `.vercel/output/static/`. A failed check fails the build, on Vercel too.
- `npm run check`: `astro check`, the type check over the `.astro` and `.ts` files.
- `npm test`: `vitest run`, every test under `tests/`. One file: `npm test -- tests/rows.test.ts`.

What each gate means:

- **The build's site check** (`scripts/check_site.py`): every internal link, `src` and `srcset` resolves to a built
  file; every `#fragment` names an id on its page; every page has a title, a meta description and a canonical link
  (404 exempt); no `SKILL.md` sits outside `.well-known/` (npm packages ship their own, and a copied one would be read
  as a skill).
- **Built tests** (`tests/**/*.built.test.ts`) read `.vercel/output/static/` and stop with "run the build first" when
  it is missing. Run `npm run build` before `npm test`, and build again after changing sources: they test the last
  build. The Blog's built test also runs two builds of its own in a temporary folder (about a minute).
- **Browser tests** load Playwright from this package when it is installed, otherwise from the global npm root
  (`npm root -g`), and launch its browsers. Playwright is not a dependency in `package.json`.
- **Lighthouse** (100 in every category, phone and desktop, median of five runs per page; plan R11): serve the build
  with `node scripts/serve-built.mjs` (HTTP/2 and brotli, as Vercel serves it), then run
  `npx -y lighthouse@13.6.0 https://127.0.0.1:4430/<page> --chrome-flags="--headless=new --ignore-certificate-errors"`
  (plus `--preset=desktop`). Not a plain HTTP/1.1 server: its six-connection queue moves a phone LCP by a 150 ms step
  from run to run. For the 404 page use `/404.html`: Lighthouse stops on a 404 status.
- **`astro check`** stands where a lint step would.

Scripts run by hand:

- `node scripts/extract-experience.mjs`: regenerates `src/content/experience.ts` (see Content).
- `node scripts/agent-files.mjs --date-pages`, between two builds: dates every page whose words changed (see Agent
  files).

## Pages and where their words live

| Address | Page | Words |
|---|---|---|
| `/` | Home | `src/content/home.ts` |
| `/experience` | Experience | `src/content/experience.ts`, generated (below) |
| `/projects` | Projects | `src/content/projects.ts` |
| `/collaboration` | Collaboration | `src/content/collaboration.ts` |
| `/contact` | Contact | `src/content/contact.ts` |
| `/blog`, `/blog/<slug>` | Blog index and posts | `src/content/blog-topics.ts` (the page copy and the topics); posts are Markdown files in `src/content/blog/` |
| `/feed.xml` | RSS feed | `src/pages/feed.xml.ts`, from the posts; `/blog/rss.xml` redirects to it (`vercel.json`) |
| `/legal`, `/privacy`, `/cookies` | Legal notice, privacy policy, cookie policy | `src/content/legal.ts` (drafted, awaiting Dominik's check before launch) |
| 404 | Page not found | `src/pages/404.astro` |

- Pages are in `src/pages/`, their parts in `src/components/<page>/`, the layout in `src/layouts/Base.astro`.
- The shared shell (header, phone menu, footer, the "Ask your AI about me" toolbar, the close at the end of each page,
  the hero computer's title bar) takes its words from `src/content/shell.ts`; its components are in
  `src/components/shell/`. Shared types: `src/content/types.ts`.
- Titles, descriptions and canonical addresses: `src/lib/seo.ts`, the single source. JSON-LD on every page:
  `src/lib/structured-data.ts`.
- Blog posts: one Markdown file per post, the file name being its address. Frontmatter: `title`, `summary`,
  `published`, optional `updated`, and `topic` (one of the slugs in `src/content/blog-topics.ts`); the schema is in
  `src/content.config.ts`. The Blog launches with no posts; the index, the feed and the agent files read the same
  folder, so the first post needs no other change.
- Rows that open (Experience, Projects, the Collaboration phone sheet) share one engine, `src/scripts/rows.ts`: a
  filter of radio inputs, panels closed with `hidden="until-found"`, deep links as `/experience#<slug>`.
- Old addresses of the single-page site: `src/scripts/hash-landing.ts`, inline in the head of `/`, sends
  `/#experience`, `/#projects`, `/#collaboration` and `/#contact` to their pages and clears `#home` and `#ebook`; every
  other fragment is left alone. `/resume/Dominik_Benger_Resume.pdf` keeps its address.

## Content rules

- **Protected Experience text.** `src/content/experience.ts` is generated by `node scripts/extract-experience.mjs` from
  `tests/fixtures/experience-source.html` (the Experience section of the old site, frozen word for word) through
  `tests/fixtures/experience-allowed-changes.json`, the named list of allowed changes, each with its ruling. Never edit
  the generated file: `tests/experience-text.test.ts` fails on any difference, and the built page marks the protected
  nodes `data-protected`. To change the text, change the allowed list on Dominik's ruling, then rerun the script.
- Every visible fact comes from FACTS.md or a signed-off board in the design workspace; a board wins over COPY-DECK.md.
  Strings marked "drafted" in `src/content/` are new wording for the owner to approve.
- No em dashes or en dashes in anything written (copy, code strings, comments, docs), except inside the protected
  Experience text.
- `src/lib/ai/knowledge.ts` follows the rules in its header (no dashes, the Google tenure 2017 to 2025, the redacted
  figures as written). Update it whenever the resume changes.

## AI features

Three routes under `src/pages/api/ai/`, sharing `src/lib/ai/`:

| Route | Used by | Answer |
|---|---|---|
| `/api/ai/experience-qa` | Ask on Home | streamed plain text |
| `/api/ai/outreach-drafter` | the drafter in the Contact message field | streamed plain text |
| `/api/ai/agenda-builder` | the Agenda Builder on Contact | JSON `{ items: [{ label, text }] }`, one to five items, validated whole |

- `src/lib/ai/model.ts` is the one place the model and its limits are set: `gemini-4-hydrogen` at `thinkingLevel`
  `medium`, `maxOutputTokens` 4096, a 20 s budget per request shared by both attempts, and neither a `temperature` nor
  a token budget for thinking (Gemini 4 ignores or rejects both). The model is a short-term release; its retirement
  date goes beside the pin once announced.
- `src/lib/ai/gemini.ts`: the checks before a call (a key, the visitor's allowance, a valid body), one retry on an empty
  answer (and, for the Agenda Builder, on one that fails validation), thought parts filtered out, the stream.
- `src/lib/ai/errors.ts`: the failure kinds and the wire format, imported by the islands too. Failures before the
  answer starts are HTTP errors with `{ "ok": false, "kind": ... }` (400 invalid, 429 busy, 502 failed, 503
  unavailable, 504 timeout); a streamed answer ends with one end event after U+001E.
- `src/lib/ai/limiter.ts`: one allowance per visitor shared by the three routes (ten calls at once, then one every
  30 s), best effort per warm instance. The hard spend ceiling is the quota on the Gemini key's Google Cloud project.
- The visitor's text goes in the user turn only; answers render as text nodes, so no HTML sanitizer ships. Links in
  Ask answers become links only for Dominik's own hosts (`src/components/home/answer-links.ts`).

## Contact form

`src/pages/api/contact.ts` sends one email through Resend, from "dbenger.com contact form <form@dbenger.com>" to
domi@dbenger.com, Reply-To the visitor. A filled honeypot field is answered as sent; length caps and a refusal of
control characters guard the headers; three messages per visitor per hour (`src/lib/rate-limit.ts`), counted only for
a valid request and given back when the send fails on this side; an idempotency key hashed from the fields, so a
retried message arrives once; a 10 s send timeout. Nothing is stored and nothing the visitor typed is logged.

## Environment

| Variable | Read by | Without it |
|---|---|---|
| `GEMINI_API_KEY` | the three AI routes | 503 `{"ok":false,"kind":"unavailable"}`; nothing is sent to Gemini. The value `your-key-here` counts as unset |
| `RESEND_API_KEY` | `/api/contact` | a valid message gets 503 unavailable; nothing is sent |
| `BLOG_POSTS_DIR` | `src/content.config.ts` and `astro.config.mjs`, at build | posts come from `src/content/blog/`; only the Blog's built tests set it |

Both keys are server-only and read at request time through `astro:env` (`getSecret`): `process.env` on Vercel,
`.env.local` under `astro dev`. Never read them through `import.meta.env`, which would inline them into the build.
Local development needs no key: every page works, and the AI forms and the contact form show their failure lines. A
real `RESEND_API_KEY` in `.env.local` sends real mail.

## Motion

`src/motion/` holds it, with no motion library:

- `clock.ts`: one `requestAnimationFrame` loop per page that every scene shares; it asks for no frames once no scene is
  playing.
- `scene.ts`: `mountScene` plays a scene over the markup, which is the designed still frame. With reduced motion
  nothing is built and the still stays. Otherwise a scene starts once the fonts are in and the largest text is painted,
  and plays only while 15% of it is on screen and the tab is shown.
- `scenes/`: one file per scene (the Home hero, the Experience hero, the close, the logo intro, Collaboration's system
  drawing, and Home's "Audit, build, operate" in `method.ts`); a hero's geometry sits beside its component (for example
  `src/components/experience/hero-scene.ts`). The system drawing's timing and phone skips are in `system-drawing.ts`
  and its moving parts in `system-drawing-score.ts`.
- `scenes/close-lights.ts`: the squares behind the close (`close.ts` mounts it). The wave that the press on "Book a
  call" sends out (on Contact, the finished words) is part of the close's loop. From 1024 px the squares near the mouse
  also light up, on a tick of their own. Nothing is in the markup, and nothing sits behind the words: a square they
  reach into, for example with a visitor's own text spacing, stays dark.
- `src/scripts/toolbar-light.ts`: the green square and frame on every "Ask your AI" toolbar, on the same clock but not
  a scene: it answers the pointer, the keys, a tap and a copy, and Home's toolbar also gets one lap as the page opens
  (`AskYourAi.astro` mounts it). It draws over the bar and never changes the toolbar's links, words or script.
- No pause or play control anywhere, by Dominik's ruling: every piece runs on its own; reduced motion gets the stills.

## Agent files

The site is built to be read by AI agents:

- `public/robots.txt` (search and AI answers allowed, training crawlers refused, Content-Signal) and `public/llms.txt`
  (hand-written).
- `scripts/agent-files.mjs`, run inside `npm run build`, writes into the static output from the built pages: a
  Markdown copy of every page and post (`index.md`, `experience.md`, ..., `blog/<slug>.md`), `llms.txt` with its Blog
  section filled, `llms-full.txt`, `.well-known/agent-skills/`, `.well-known/mcp/server-card.json`,
  `.well-known/ai-catalog.json`, `.well-known/ard.json`, `.well-known/api-catalog` and `.well-known/poppy.json`.
  Anything marked `data-agent-skip` (the "Ask your AI" toolbars) stays out of the copies; the privacy notices
  (`data-privacy-notice`) stay in them.
- `vercel.json` answers a page address with its Markdown copy when the request's Accept list names `text/markdown`
  (in any case, anywhere in the list, and not when it is marked `q=0`), sends `Vary: Accept` and a `Link` header
  naming the alternates, and sets the content types and CORS headers of these files. Every Markdown copy also answers
  with `x-markdown-tokens` (its code points over four): `scripts/agent-files.mjs` writes those header routes into
  `.vercel/output/config.json` during the build, so they exist only in a built output, never in `vercel.json`.
- `/api/mcp` (`src/pages/api/mcp.ts`): a read-only MCP server over Streamable HTTP, no session, answering from the page
  copy (`src/lib/mcp-tools.ts`) and the posts; it calls no model. 60 requests a minute per caller, best effort.
- WebMCP (`src/scripts/webmcp.ts`): `Base.astro` loads it only where the browser offers the API. Its tools read
  published text or open a page; none sends anything.
- Sitemap dates: `src/lib/sitemap-dates.json` holds the day each page's words last changed and a fingerprint of them;
  the sitemap's `<lastmod>` and the JSON-LD read it, and `tests/agent-files.built.test.ts` fails when a built page no
  longer matches its record. After changing a page's words: `npm run build`, then
  `node scripts/agent-files.mjs --date-pages`, then `npm run build` again.

## Security

- Astro's `security.csp` hashes the scripts and styles it emits into a CSP meta tag on every page; an inline script it
  does not process adds its own hash (`src/pages/index.astro`, `src/layouts/Base.astro`). `connect-src` stays
  `'self'`. `vercel.json` sends `frame-ancestors 'none'` as a header, since a meta tag cannot carry it.
- Keys stay server-side (Environment). The visitor's input reaches the model only in the user turn.

## Pitfalls

- `.gitignore` ignores `*.png`, with exceptions for `public/logos/*.png`, `public/og-image.png`,
  `public/favicon-*.png` and `public/apple-touch-icon.png`. A new PNG needs its own exception.
- `src/content/experience.ts` is generated: edit the allowed-changes list, never the file.
- A change to a page's words without `--date-pages` fails `tests/agent-files.built.test.ts`.
- Built tests read the last build, not the sources.
- Links inside the site carry no trailing slash.
- A drawing that scales as one sets `--fit-width` and `scale: tan(atan2(var(--fit-width), <its drawn width>))`. Never
  give `atan2()` a container or viewport length directly: Safari 26.5 then reads the angle's degrees as radians. The
  property is registered in `src/styles/global.css`, and `tests/scale.built.test.ts` checks every use.
- In Firefox, while a drawing is shrunk, `global.css` slants it by 0.01 degrees so that its 1 px lines are all
  painted. It must stay a slant: even that small a turn drops part of a line of text by a row of pixels.
- The model id, the thinking level and the output cap are set only in `src/lib/ai/model.ts`.

## Records

- `docs/STATUS.md`: this site's state and history.
- The redesign's plan, Dominik's rulings, the round records and the model test: `plans/2026-11-23-redesign/` beside
  the product's records in the ninety2 repository (`products/web-app-resume/`).
- The design workspace: `/Users/dbenger/projects/dbenger-site-design/` (the signed-off boards, COPY-DECK.md,
  FACTS.md, the motion studies); the live design source is the Paper file 01M857JC3PT708H454BRSTWT3W.
- `docs/brainstorms/` and `docs/plans/` are notes and plans kept from before the rebuild, most of them for sibling
  sites; they do not describe the current code. The old site's PRD, Spec, Plan, task list and ebook
  were removed with the rebuild and are in git history. `docs/Offering.md` and `docs/Dominik_Benger_Resume_4Page.md`
  are content sources.
- Session notes from the old site and its sibling application sites were in this file's Session Continuity section
  until the rebuild; they are in git history.

## Contact

- **Owner:** Dominik Benger
- **Domain:** dbenger.com
- **Email:** domi@dbenger.com
- **LinkedIn:** https://www.linkedin.com/in/dombenger
- **GitHub:** https://github.com/Ninety2UA/web-app-resume
