# Dominik Benger: dbenger.com

Dominik Benger's personal site: what he works on now, his career, the projects he built, how to hire him, a Blog and a
contact form, with three AI features. Live at [dbenger.com](https://dbenger.com).

Built with Astro 7 on Vercel, React islands where state is needed, Tailwind 4, and tests in vitest and Playwright.

---

## Contents

- [Pages](#pages)
- [AI features](#ai-features)
- [Contact form](#contact-form)
- [For AI agents](#for-ai-agents)
- [Motion](#motion)
- [Stack](#stack)
- [Repository structure](#repository-structure)
- [Run locally](#run-locally)
- [Build and tests](#build-and-tests)
- [Environment variables](#environment-variables)
- [Deployment](#deployment)
- [License](#license)

---

## Pages

| Address | Page | Its words |
|---|---|---|
| `/` | Home: the hero workstation, what he does now, Ask, his work, his career, and Audit, Build and Operate | `src/content/home.ts` |
| `/experience` | Experience: every role, filterable, each opening in place | `src/content/experience.ts` (generated, protected) |
| `/projects` | Projects: the systems he built and runs | `src/content/projects.ts` |
| `/collaboration` | Collaboration: Audit, Build and Operate, and every area of work | `src/content/collaboration.ts` |
| `/blog`, `/blog/<slug>` | Blog: the index and the posts (no posts at launch) | `src/content/blog-topics.ts`; posts in `src/content/blog/` |
| `/contact` | Contact: the ways to reach him, the message form with the drafter, the Agenda Builder, what to expect | `src/content/contact.ts` |
| `/feed.xml` | the Blog's RSS feed (`/blog/rss.xml` redirects here) | built from the posts |
| `/legal`, `/privacy`, `/cookies` | the legal notice, the privacy policy and the cookie policy (drafted, not yet checked by Dominik or a lawyer) | `src/content/legal.ts` |

The header, phone menu, footer, the close at the end of each page and the "Ask your AI about me" toolbar take their
words from `src/content/shell.ts`. The resume PDF stays at `/resume/Dominik_Benger_Resume.pdf`, and the old
single-page links (`/#experience`, `/#projects`, `/#collaboration`, `/#contact`) land on their pages.

The Experience text is protected: `scripts/extract-experience.mjs` generates `src/content/experience.ts` from the
frozen Experience section in `tests/fixtures/experience-source.html` and a named list of allowed changes
(`tests/fixtures/experience-allowed-changes.json`), and a test fails on any other difference.

---

## AI features

| Route | Feature | Answer |
|---|---|---|
| `POST /api/ai/experience-qa` | Ask, on Home: a question about his background | streamed text |
| `POST /api/ai/outreach-drafter` | the drafter, in the Contact message field: notes in, a message out | streamed text |
| `POST /api/ai/agenda-builder` | the Agenda Builder, on Contact: a goal in, a call agenda out | JSON items |

All three run on Gemini 4 Hydrogen at medium thinking, set in one place (`src/lib/ai/model.ts`), with a 20 s budget
per request, one retry, a per-visitor allowance shared across the three, and the profile in `src/lib/ai/knowledge.ts`
in every prompt. Answers render as text, never as HTML.

---

## Contact form

`POST /api/contact` sends one email to domi@dbenger.com through [Resend](https://resend.com/), with Reply-To set to
the visitor. It refuses malformed or oversized fields, answers a filled honeypot as sent, allows three messages per
visitor per hour, sends a retried message once (an idempotency key) and gives up after 10 s. Nothing is stored on the
site's side.

---

## For AI agents

- Every page has a Markdown copy (`/index.md`, `/experience.md`, ...), also served for `Accept: text/markdown`.
- `/llms.txt` and `/llms-full.txt`, `robots.txt` with Content-Signal, the sitemap, and JSON-LD on every page.
- `.well-known/`: an agent skill (`agent-skills/`), the MCP server card, `ai-catalog.json`, `ard.json`,
  `api-catalog` and `poppy.json`.
- `/api/mcp`: a read-only MCP server over Streamable HTTP that answers from the page copy and calls no model.
- WebMCP tools in browsers that offer the API.

`npm run build` writes these files from the built pages (`scripts/agent-files.mjs`), so they say what the pages say.

---

## Motion

The hero films and the close are scenes ported from the design files: each draws a frame as a function of its own
time, and one shared `requestAnimationFrame` clock drives them (`src/motion/`). A scene plays only while it is on
screen and the tab is shown; with reduced motion the page shows the designed still frames. No motion library.

---

## Stack

| Layer | Technology |
|---|---|
| Framework | [Astro 7](https://astro.build/), every page prerendered |
| Hosting | [Vercel](https://vercel.com/), through `@astrojs/vercel` (API routes as functions) |
| Islands | React 19 (`@astrojs/react`): the Home Ask form and the Contact island |
| Styling | Tailwind 4 (`@tailwindcss/vite`) over the D1 tokens in `src/styles/tokens.css` |
| Fonts | Geist and Geist Mono, local variable files with metric-matched fallbacks |
| AI | Gemini 4 Hydrogen through the Gemini REST API (plain `fetch`) |
| Email | Resend (`resend`) |
| Agents | `@modelcontextprotocol/sdk`, `@astrojs/sitemap`, `@astrojs/rss` |
| Language | TypeScript, strict, checked with `astro check` |
| Tests | vitest 5 with jsdom, built-output tests, Playwright (Chromium and WebKit) |

---

## Repository structure

```
astro.config.mjs       Astro, the Vercel adapter, the CSP, the fonts, the sitemap
vercel.json            framework, Markdown answers, headers, the feed redirect
vitest.config.ts       tests through Astro's own Vite config
public/                robots.txt, llms.txt, favicons, og-image.png, logos/, resume/, wallpapers/
scripts/
  agent-files.mjs      the agent files and the sitemap dates (run by the build)
  check_site.py        the built-site check (run by the build)
  extract-experience.mjs  the protected Experience text into src/content/experience.ts
src/
  content/             each page's words (*.ts) and the Blog posts (blog/*.md)
  content.config.ts    the Blog collection and its frontmatter schema
  pages/               the pages, feed.xml.ts and api/ (ai/, contact.ts, mcp.ts)
  layouts/Base.astro   the page shell: head, SEO, JSON-LD, header and footer
  components/          shell/, home/, experience/, projects/, collaboration/, contact/, blog/
  motion/              the shared clock, the scene runner and scenes/
  scripts/             rows, hash landing, the "Ask your AI" toolbar, the pointer in use, WebMCP
  lib/                 ai/, seo.ts, structured-data.ts, mcp-tools.ts, rate-limit.ts
  styles/              tokens.css, global.css, hover.css (what answers the mouse), forced-colors.css
tests/                 unit tests, island logic, built tests (*.built.test.ts) and fixtures/
docs/                  STATUS.md, content sources, and notes and plans for sibling sites
```

---

## Run locally

Requires Node 22.23.4 or newer, npm and python3.

```bash
git clone https://github.com/Ninety2UA/web-app-resume.git
cd web-app-resume
npm install
npm run dev
```

No key is needed: without one, the AI and contact routes answer 503 ("unavailable") and the forms show their failure
lines; every page works.

---

## Build and tests

```bash
npm run build    # astro build, then the agent files, then the built-site check
npm run check    # astro check: types in .astro and .ts files
npm test         # vitest run: unit tests and the built tests
```

The build writes `.vercel/output/`; its static pages are in `.vercel/output/static/`. The built-site check fails the
build on a broken internal link or fragment, a page without a title, description or canonical, or a stray `SKILL.md`.
The built tests read the last build, so run `npm run build` before `npm test`. Browser tests load Playwright from this
package or from the global npm root.

---

## Environment variables

| Variable | Used by | Where |
|---|---|---|
| `GEMINI_API_KEY` | the three AI routes | Vercel project environment; `.env.local` for local runs |
| `RESEND_API_KEY` | `/api/contact` | Vercel project environment (Production and Preview); `.env.local` for local runs |

Both are server-only, read at request time. `.env.local` is gitignored. A real `RESEND_API_KEY` sends real mail.

---

## Deployment

Vercel builds the `main` branch of this repository (`vercel.json` sets the framework to Astro). The functions keep the
keys above in the project's environment.

---

## License

All rights reserved. This is a personal portfolio project and is not licensed for reuse.
