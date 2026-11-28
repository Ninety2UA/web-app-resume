# Project Status

## Now (2026-11-27)

- The site is being rebuilt on Astro 7 with the Vercel adapter, React islands and Tailwind 4 (branch
  `macbook/dbenger-website-redesign`). dbenger.com serves the old single-file site until the rebuild is landed and
  published; landing and deploying are Dominik's.
- Pages, all prerendered: `/`, `/experience`, `/projects`, `/collaboration`, `/contact`, `/blog` with a page per post
  (none at launch), `/feed.xml`, and the legal pages `/legal`, `/privacy` and `/cookies`. Each page's words are typed files in `src/content/`; the Experience text is
  generated from the frozen old Experience section through a named list of allowed changes.
- Routes: `/api/ai/experience-qa` (Ask on Home), `/api/ai/outreach-drafter` and `/api/ai/agenda-builder` (Contact), all
  on Gemini 4 Hydrogen at medium thinking (`src/lib/ai/`); `/api/contact` through Resend; `/api/mcp`, a read-only MCP
  server. Keys: `GEMINI_API_KEY`, `RESEND_API_KEY`; local development needs neither (the routes answer 503
  unavailable).
- Gates: `npm run build` (astro build, the agent files, the built-site check), `npm run check` (`astro check`),
  `npm test` (vitest; the built tests read the last build, so build first). AGENTS.md has the detail.
- Records: the product's STATUS.md, TASKS.md, RUNBOOK.md and the redesign's plan and rulings
  (`plans/2026-11-23-redesign/`) sit beside this folder in the ninety2 repository (`products/web-app-resume/`).

## Before the rebuild

The record of the single-file site this rebuild replaced (to 2026-10-16) is in git history.
