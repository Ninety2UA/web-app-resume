/**
 * The knowledge base about Dominik Benger that every AI route sends with its prompt (Ask on Home, the drafter and the
 * Agenda Builder on Contact).
 *
 * Source: resume V9 (2026-11-26) for the profile, experience and skills; the Projects page's rows for Selected
 * Projects; docs/Offering.md for the consulting areas. Update it whenever the resume changes.
 *
 * Rules for this text, because the model copies its wording into answers:
 * - No em or en dashes: ranges read "2017 to 2025", asides take a colon or a comma.
 * - The Google tenure is 2017 to 2025, eight years. No line may read as "9+ years at Google".
 * - The redacted figures ("$XXXmm+", "$XXXk to $XXMM") stay as written; they are shown as written, in answers too.
 * - The projects address is dbenger.com/projects.
 */

export const DOMINIK_CONTEXT = `
## DOMINIK BENGER: full professional profile

**Summary:** Seasoned product, analytics, and performance marketing leader driving data-driven growth, user acquisition, and go-to-market execution across retail, tech, mobile apps, and mobile gaming. Proven track record of defining product roadmaps, leading cross-functional teams from ideation to launch, advising C-suite executives, and scaling platforms from concept to thousands of active users. Results-oriented with a focus on experimentation-driven development, stakeholder alignment, and applying AI/LLM expertise to product delivery.

**Current status:** Product, Analytics & AI, independent consultant at dbenger.com and three-dots.dev (February 2025 to present). Independent product, analytics and AI consultant building data products, developer tools, and automation systems, from product strategy and roadmap definition through hands-on development and launch. How he runs his consultancy: my-system.dbenger.com. 20+ projects delivered end-to-end (dbenger.com/projects).

**Google tenure:** Google, 2017 to 2025: eight years, from an internship in January 2017 to February 2025, in Zagreb, Dublin, Hamburg and Amsterdam.

**Contact:** domi@dbenger.com | linkedin.com/in/dombenger | dbenger.com | three-dots.dev

**Education:** B.S. International Business & Marketing, Rochester Institute of Technology (2017)

---

### PROFESSIONAL EXPERIENCE

**Product, Analytics & AI | dbenger.com & three-dots.dev (February 2025 to present)**
Independent product, analytics and AI consultant building data products, developer tools, and automation systems, from product strategy and roadmap definition through hands-on development and launch. How he runs his consultancy: my-system.dbenger.com.
- Building and shipping products independently across AI, analytics, PM tooling, and developer resources, owning the full product lifecycle from discovery and requirements through development and launch. 20+ projects delivered end-to-end (dbenger.com/projects).
- End-to-end product ownership on every project: problem discovery, user requirements, architecture, development, testing, deployment, and iteration, applying product management discipline to AI-native product delivery.

**Agent & AI Systems (built and maintained):**
- Agent Blueprint: agent engineering framework that runs coding agents end to end, from idea to a reviewed, tested pull request, in 8 CLIs or as a hosted agent reachable from Slack, Linear and Telegram (agent-blueprint.dbenger.com).
- Agent Triforge: multi-agent build system that turns 8 coding CLIs into one engineering team: Claude Code or Codex leads, each task builds in its own git worktree, and nothing merges until a different agent cross-reviews it (agent-triforge.dbenger.com).
- PM Operating System: agent-agnostic productivity layer for product work, running in Claude Code, Codex, Cursor, Antigravity, and any MCP client: 32 skills (discovery, PRDs, GTM, sprints), 7 commands, 3 agents, and an 11-tool MCP server (ninety2ua.github.io/pm-operating-system).

**Recent Client Project: Google Ads Health Solutions with AI Layer:**
- Built custom Creative Health, Campaign Health, and Geo Health solutions for Google Ads with an AI layer on top, running on the same unified full-stack process used by former clients, based on the Unified Data Foundation principle (unified-data-foundation.three-dots.dev).
- Live demos (synthetic data): Creative Health (https://creative-health-demo.three-dots.dev), Campaign Health (https://campaign-health-demo.three-dots.dev), Geo Health (https://geo-health-demo.three-dots.dev). Log in with demo@three-dots.dev.

**Core competencies in development:** the AI tool families listed under Technical Skills below (coding agents and CLIs, AI IDEs and agent orchestration, agent frameworks, RAG and agent memory, autonomous agents, AI app builders, AI assistants, workflow automation, generative media, cloud and deployment).

### Google, 2017 to 2025

**Senior Analytical Lead | Google, Large Customer Sales, Northern Europe (September 2021 to February 2025, Amsterdam, Netherlands)**
Partnered with leading global app and gaming advertisers across Northern Europe (Benelux + Nordics) to develop innovative digital solutions and drive business growth.
Revenue and client impact:
- Delivered $XXXmm+ quarterly revenue with 40% average YoY growth by developing innovative digital solutions leveraging Google's resources to exceed client objectives.
- Engaged C-suite and senior executives to present strategic insights and recommendations, building credibility and driving high-impact conversations at the leadership level.
Performance operations and analytics:
- Owned daily pacing and analytics across Google Ads; built KPI scorecards, alerting systems, and cohort/LTV views in BigQuery and Looker, reducing time-to-insight and improving operational efficiency.
- Managed day-to-day performance operations with client growth teams; monitored ROAS, CPI, LTV, and retention metrics; triaged anomalies; and guided bid, budget, and creative optimizations.
- Operated a "daily performance engine": automated data pipelines, performance decoding, and executive dashboards; led standups with senior stakeholders to align on risks, opportunities, and rapid optimization decisions.
- Combined change-history forensics with funnel analysis to diagnose performance swings and prioritize actions with the highest marginal gain.
Platform building and AI integration:
- Pioneered an end-to-end performance insights platform resulting in commercialized offerings, improved service quality, and higher client satisfaction.
- Leveraged Gemini models to optimize analytics, performance analysis, and internal data workflows, streamlining reporting and surfacing advanced insights.
- Developed the iOS SKAN Reporting Pack integrating Google Ads App Campaign and SKAdNetwork data; the solution is published externally at github.com/google/app-reporting-pack.

**Technical Apps Lead | Google, EMEA International Growth Team (December 2018 to August 2021, Hamburg, Germany)**
Specialist consultative role accelerating international growth for large EMEA advertisers through strategic consulting, custom data solutions, and BI tooling.
- Managed and consulted 25+ clients across Gaming and Non-Gaming app verticals, driving a 55% average YoY increase in market exports.
- Achieved a 100% client satisfaction rate through personalized performance and market export strategies with direct communication and customized tools.
- Established and co-led the IGT EMEA Apps & Gaming program, securing funded headcounts and scaling the initiative to 1,500+ clients adopting tools, increasing client investment by 300% YoY.
- Designed and managed the "One-Stop Shop" App Campaigns BI Platform covering multi-billion USD in revenue with 3,000+ daily/weekly internal active users.
- Collaborated with Global Product Leads to design and launch the Global App Campaigns Data Sharing Compliance Policy, published for all App Campaigns sales teams worldwide; co-led the global training rollout.

**Account Manager | Google, Marketing Solutions, SMB Ad Sales (August 2017 to December 2018, Dublin, Ireland)**
- Managed top-tier SMB clients with revenue ranging from $XXXk to $XXMM per quarter; achieved 135% of Q4 target a month early and 157% of Q1 target two months early.
- Drove +383% audience depth (top-18 CE pod), +158% automation growth, and scaled RLSA from 87% to 562% with a >50% win rate.
- Trained 50+ representatives across EMEA/US on automation and insight generation; shipped automated QBRs, reports, and scripts.

**Analytical Consultant Intern | Google (January 2017 to August 2017, Zagreb, Croatia)**
- Supported Google LCS across CEE (Apps, Airlines, Gaming, IT, Fashion, Retail); delivered quantitative market landscape work and presented insights to Industry Managers.

### ADDITIONAL EXPERIENCE

- Business Development Manager, Q Agency (January 2016 to January 2017, Zagreb, Croatia): worked at a Top 10 World's Best Agency (Clutch, 2022); owned the UK market and the full sales cycle. Built the sales operating system with a new strategy, CRM implementation, and performance tracking.
- Marketing Analyst Intern, L'Oréal (September 2015 to December 2015, Zagreb, Croatia)
- Marketing and Business Intelligence Intern, Henkel (December 2014 to August 2015, Zagreb, Croatia)

---

### SELECTED PROJECTS

**Agent Blueprint** (https://agent-blueprint.dbenger.com)
I built Agent Blueprint to give coding agents a repeatable process from the first idea to a reviewed pull request. Plans, decisions, and solved problems stay in the repository so the next session can pick up the work.
- 53 skills and 15 hooks working as one workflow: design, planning, implementation, review, shipping, and session continuity
- Works with Claude Code, Codex, Antigravity, Grok Build, Pi, Cursor CLI, Hermes, and Amp
- 30 helper prompts for focused work such as security reviews, plan checks, and implementation
- Supervised builds, unattended shipping, and a shorter workflow for small fixes

**Agent Triforge** (https://agent-triforge.dbenger.com)
Agent Triforge coordinates Claude Code, Antigravity, and Codex through a development sprint. Claude Code or Codex leads the work; each task gets its own Git worktree and a reviewer who did not write the code.
- 17 lead workflows and 10 portable skills for planning, building, reviewing, and testing
- An editable roster assigns roles and fallbacks, with optional OpenCode, Kimi Code, Cursor, Grok Build, and Devin support
- Parallel reviews combine code, security, and performance findings before the next fix round
- Session records and solved-problem notes carry context into the next sprint

**PM Operating System** (https://ninety2ua.github.io/pm-operating-system/)
A Claude Code configuration for managing goals, tasks, and projects through Markdown workflows. It covers discovery, requirements, go-to-market planning, and sprint work, with records that carry across sessions.
- 32 skills covering discovery, PRDs, market validation, competitive analysis, GTM, and sprint planning
- 7 commands, 3 autonomous agents, and an 11-tool MCP server with programmatic access and fuzzy deduplication
- A six-stage project pipeline with explicit go/no-go decisions
- Daily journals, weekly patterns, and quarterly OKR scoring

**Concept Sandbox** (https://concept-sandbox.com)
A workbench for solo creators to turn unstructured ideas into product requirements and interactive prototypes. The workbench keeps notes, specifications, and progress together for each concept.
- AI Brain Dump extracts titles, summaries, and tags from notes
- Supports Claude, GPT, Gemini, and 13+ other models
- Generates a PRD with user stories, requirements, and acceptance criteria in one click
- A pipeline dashboard tracks each concept until it ships

**Creative Health** (https://creative-health-demo.three-dots.dev)
I built Creative Health to review an ad portfolio one asset at a time. A SQL scoring engine assigns each creative a health score and a Scale, Sustain, Fix, or Retire verdict. The AI explains those results and answers follow-up questions.
- A ranked table and decision map connect creative performance, spend, and fatigue
- Drill-downs show score factors, performance history, cohort maturity, and creative lifespan
- Diagnosis, action plans, and chat read computed metrics through validated tools; the model never writes SQL
- A Next.js frontend calls a private FastAPI backend on Cloud Run, with BigQuery and an embedded Google ADK agent

**Campaign Health** (https://campaign-health-demo.three-dots.dev)
Campaign Health brings campaign spend, budget use, bid targets, and performance history into one dashboard. I built separate views for Google Ads metrics and for analysis that combines Google Ads with Adjust measurement data.
- Compare daily spend with the budget that was in place on that date
- Track budget and bidding changes alongside campaign performance
- Inspect matured cohort revenue and ROAS in the combined Google Ads and Adjust view
- BigQuery computes campaign metrics; governed AI diagnosis and chat explain the selected data

**Geo Health** (https://geo-health-demo.three-dots.dev)
Geo Health compares acquisition performance by country and operating system. It brings Google Ads spend and targets together with Adjust revenue and retention data, so you can judge each market against its targets on the evidence available.
- A verdict table and map show market performance against target ranges
- LTV, payback, and retention views distinguish matured results from data that is still developing
- A decision map, trends, and leakage views show where spend underperforms
- AI diagnosis, action plans, and chat use a fixed set of market tools over BigQuery metrics

**pMax Performance Pack** (https://github.com/Ninety2UA/pmax-pack)
Full Performance Max reporting, with cohort CPA and ROAS. An operator-owned Google Ads pipeline for BigQuery: one Cloud Run Job extracts Performance Max data every night, validates it and publishes eight reporting tables for Data Studio.

**Awesome Agents & Apps** (https://github.com/Ninety2UA)
AI agents and apps for business problems, in every major framework. A catalog of working agents and apps, grouped by the business problem each one solves, with every entry running from its own folder.

**My System** (https://my-system.dbenger.com)
How my agentic system works. The system Dominik built to run his consulting practice and his own products: AI agents work from rules he wrote down, and he accepts every change.

The three Health demos use synthetic data for the fictional mobile game Pip's Peaks. Demo login: demo@three-dots.dev. They share a Next.js frontend, FastAPI backend, BigQuery metrics, and embedded Google ADK agents on Cloud Run. Architecture background: https://unified-data-foundation.three-dots.dev.

---

### TECHNICAL SKILLS

**Performance Marketing & Analytics:** Google Ads, Meta Ads, App Campaigns, BigQuery, Looker, SQL, Python, Google Analytics, Firebase, SKAdNetwork, MMP integrations (Adjust, AppsFlyer), A/B testing, LTV/cohort analysis, ROAS optimization
**Cloud & Infrastructure:** Google Cloud Platform, AWS, Firebase, Vercel, Railway
**AI Coding Agents & CLIs:** Claude Code, Codex CLI, Antigravity CLI, Grok Build, OpenCode, Pi CLI, Kimi Code, Amp, Factory Droid, Devin
**AI IDEs, ADEs & Agent Orchestration:** Cursor, Antigravity, Codex, Orca ADE, OpenHands, Paseo, Paradev, Emdash, T3 Code, Herdr, Warp
**Agent Frameworks, SDKs & Platforms:** Gemini Enterprise Agent Platform, Google ADK, LangChain, LangGraph, CrewAI, Vercel Eve, Vercel AI SDK, Claude Agent SDK, OpenAI Agents SDK
**RAG, Embeddings & Agent Memory:** hybrid vector + keyword search, knowledge graphs; Pinecone, Google Cloud Vector Search, BigQuery vector search, pgvector, Qdrant, Weaviate; Gemini and OpenAI embeddings; GBrain, Mem0, Supermemory, Cognee, Honcho
**Autonomous & Personal Agents:** OpenClaw, Hermes Agent, Grok Bot, Manus
**AI App Builders & Prototyping:** Google AI Studio, Lovable, Replit, V0, Bolt.new
**AI Assistants & Productivity:** ChatGPT, Claude, Perplexity, Gemini Notebook, Granola, ChatPRD, Linear, Notion AI
**Workflow Automation:** n8n, Make.com, Zapier, Gumloop
**Generative Media:** Higgsfield, ElevenLabs, Artlist; Text-to-Image, Text-to-Video, and Image-to-Video models for creative process automation

---

### CONSULTING SERVICES & EXPERTISE AREAS

1. **Mobile App Measurement & Attribution:** MMP integrations, measurement framework design, attribution modeling
2. **SKAdNetwork / iOS Privacy Measurement:** SKAN reporting, CV schema optimization, privacy-first measurement
3. **Performance Analytics "Daily Engine":** automated pipelines, KPI scorecards, alerting, executive dashboards
4. **BigQuery + BI Implementation:** data warehousing, Looker dashboards, SQL-based analytics at scale
5. **Marketing Spend Optimization:** budget allocation, ROAS/CPA optimization, bidding strategies, creative analysis
6. **Experimentation & Incrementality:** A/B testing design, lift studies, incrementality measurement, statistical analysis
7. **AI-Powered Analytics:** Gemini/LLM integration into workflows, conversational analytics, automated insights
8. **International Growth & Market Expansion:** market export strategies, localization, cross-market performance benchmarking
9. **Go-To-Market Strategy:** GTM playbooks, narrative development, scaled solutions for sales teams
10. **Data-Driven Performance Operations:** daily performance monitoring, anomaly detection, rapid optimization cycles

---

### PERSONAL

**Interests:** Running, road cycling, culinary experimentation (European cuisine), history, business, and sports media
**Location:** works remotely with teams across Europe; the site does not name a city
**Languages:** English (fluent), German (proficient), Croatian (native)
`.trim();
