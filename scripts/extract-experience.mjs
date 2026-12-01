#!/usr/bin/env node
// Turns the frozen Experience section (tests/fixtures/experience-source.html) into src/content/experience.ts.
// It reads every visible string of the section into the typed page model, applies the allowed changes listed in
// tests/fixtures/experience-allowed-changes.json and nothing else, and maps the old single-page anchors to the new
// pages. Besides removals, an allowed change may replace a role's place (the text after its dates' middle dot), replace
// a whole run of text in a list, or add filter tags to a role (tags are not visible text). A change that matches nothing, or fixture text the model has no
// place for, stops the script.
//
// Run from the product folder: node scripts/extract-experience.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

const FIXTURE = 'tests/fixtures/experience-source.html';
const ALLOWED = 'tests/fixtures/experience-allowed-changes.json';
const OUTPUT = 'src/content/experience.ts';
const SEPARATOR = '·';

/** Role slugs, in page order: the element ids the index and /experience#<slug> deep links use. */
const SLUGS = [
  'product-analytics-ai',
  'senior-analytical-lead',
  'technical-apps-lead',
  'account-manager',
  'analytical-consultant-intern',
  'business-development-manager',
  'marketing-analyst-intern',
  'marketing-and-business-intelligence-intern',
];
const EDUCATION_SLUG = 'rochester-institute-of-technology';

const collapse = (s) => s.replace(/\s+/g, ' ');
const text = (el) => collapse(el.textContent ?? '').trim();
const children = (el) => [...el.children];
const fail = (message) => {
  throw new Error(`extract-experience: ${message}`);
};

/** Inline content as segments: text runs, bold lead-ins and links, whitespace collapsed as a browser shows it. */
function richText(el) {
  const out = [];
  const push = (seg) => {
    const last = out.at(-1);
    if (seg.type === 'text' && last?.type === 'text') last.text += seg.text;
    else out.push(seg);
  };
  const walk = (node) => {
    for (const child of node.childNodes) {
      if (child.nodeType === 3) push({ type: 'text', text: collapse(child.textContent) });
      else if (child.nodeType !== 1) continue;
      else if (child.tagName === 'A') push({ type: 'link', text: text(child), href: child.getAttribute('href') });
      else if (child.tagName === 'STRONG' || child.tagName === 'B') push({ type: 'strong', text: text(child) });
      else walk(child);
    }
  };
  walk(el);
  for (const seg of out) if (seg.type === 'text') seg.text = seg.text.replace(/ {2,}/g, ' ');
  if (out[0]?.type === 'text') out[0].text = out[0].text.trimStart();
  if (out.at(-1)?.type === 'text') out.at(-1).text = out.at(-1).text.trimEnd();
  return out.filter((seg) => seg.type !== 'text' || seg.text !== '');
}

const chipsOf = (el) => children(el).filter((c) => c.tagName === 'SPAN').map(text);
const isChipRow = (el) => el.tagName === 'DIV' && el.classList.contains('flex-wrap') && children(el).every((c) => c.tagName === 'SPAN');

function keyProjects(container) {
  const heading = text(container.querySelector(':scope > h3'));
  const boxes = [...container.querySelectorAll('h4')].map((h4) => h4.parentElement);
  const projects = boxes.map((box) => {
    const h4 = box.querySelector('h4');
    const a = h4.querySelector('a');
    const title = collapse([...h4.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('')).trim();
    const chipRow = children(box).find(isChipRow);
    return {
      title,
      link: a ? { text: text(a), href: a.getAttribute('href') } : null,
      body: text(box.querySelector('p')),
      chips: chipRow ? chipsOf(chipRow) : [],
    };
  });
  return { type: 'key-projects', heading, projects };
}

/** A role body's blocks in reading order; wrapper divs are walked through. */
function blocks(nodes, out) {
  for (const el of nodes) {
    if (el.tagName === 'UL') out.push({ type: 'list', items: children(el).map(richText) });
    else if (isChipRow(el)) out.push({ type: 'chips', items: chipsOf(el) });
    else if (el.tagName === 'DIV' && el.querySelector(':scope > h3') && el.querySelector('h4'))
      out.push(keyProjects(el));
    else if (el.tagName === 'DIV' && el.querySelector(':scope > h3'))
      out.push({
        type: 'section',
        heading: text(el.querySelector(':scope > h3')),
        items: children(el.querySelector(':scope > ul')).map(richText),
      });
    else if (el.tagName === 'DIV') blocks(children(el), out);
    else fail(`unexpected <${el.tagName.toLowerCase()}> in a role body`);
  }
  return out;
}

function role(entry, slug, year) {
  const card = entry.querySelector('article.exp-card');
  const body = card.firstElementChild;
  const [header, ...rest] = children(body);
  const h2 = header.querySelector('h2');
  const lines = [...header.querySelectorAll('p')];
  if (lines.length !== 2) fail(`${slug}: expected a company line and a dates line`);
  const meta = text(lines[1]);
  const cut = meta.lastIndexOf(` ${SEPARATOR} `);
  if (cut === -1) fail(`${slug}: the dates line has no middle dot`);
  const img = header.querySelector('img');
  const badge = h2.parentElement.querySelector(':scope > span');
  let summary = null;
  if (rest[0]?.tagName === 'P') summary = richText(rest.shift());
  return {
    slug,
    year,
    title: text(h2),
    badge: badge ? text(badge) : null,
    company: richText(lines[0]),
    dates: meta.slice(0, cut),
    location: meta.slice(cut + 3),
    logo: img ? { src: img.getAttribute('src'), alt: img.getAttribute('alt') ?? '' } : null,
    tags: (card.getAttribute('data-tags') ?? '').split(/\s+/).filter(Boolean),
    summary,
    blocks: blocks(rest, []),
  };
}

/** Reads the fixture into the page model, with the removable parts (hero label, closing call to action) kept. */
function read(html) {
  const doc = new JSDOM(html).window.document;
  const root = doc.getElementById('page-experience') ?? fail('no #page-experience in the fixture');
  const [heroSection, listSection, closingSection, ...more] = children(root);
  if (more.length) fail('the fixture has more sections than hero, list and closing call to action');

  const heroBox = heroSection.querySelector('.relative.z-10');
  const [labelEl, h1, lead, paragraph] = children(heroBox);
  const filterGroup = listSection.querySelector('[role="group"]');

  const groups = [{ heading: null, roles: [] }];
  const education = { heading: null, entries: [] };
  let inEducation = false;
  let slugIndex = 0;
  for (const entry of listSection.querySelectorAll('.timeline-entry')) {
    const year = entry.querySelector('.timeline-year');
    const sectionHeading = entry.querySelector('.exp-section-heading h2');
    if (sectionHeading) {
      if (sectionHeading.parentElement.id === 'education-heading') {
        education.heading = text(sectionHeading);
        inEducation = true;
      } else groups.push({ heading: text(sectionHeading), roles: [] });
    } else if (inEducation) {
      const card = entry.querySelector('#education-card') ?? fail('education entry without its card');
      const img = card.querySelector('img');
      education.entries.push({
        slug: EDUCATION_SLUG,
        year: text(year),
        title: text(card.querySelector('h3')),
        detail: text(card.querySelector('p')),
        logo: img ? { src: img.getAttribute('src'), alt: img.getAttribute('alt') ?? '' } : null,
      });
    } else {
      const slug = SLUGS[slugIndex++] ?? fail('more roles than slugs');
      groups.at(-1).roles.push(role(entry, slug, text(year)));
    }
  }
  if (slugIndex !== SLUGS.length) fail(`found ${slugIndex} roles, expected ${SLUGS.length}`);

  return {
    hero: { label: text(labelEl), title: text(h1), lead: text(lead), paragraph: text(paragraph) },
    filterLabel: filterGroup.getAttribute('aria-label'),
    filters: [...filterGroup.querySelectorAll('button')].map((b) => ({ id: b.getAttribute('data-filter'), label: text(b) })),
    groups,
    education,
    closing: {
      text: text(closingSection.querySelector('p')),
      links: [...closingSection.querySelectorAll('a')].map((a) => ({ text: text(a), href: a.getAttribute('href') })),
    },
  };
}

function eachLink(model, fn) {
  const visit = (segments) => segments.forEach((s) => s.type === 'link' && fn(s));
  for (const g of model.groups)
    for (const r of g.roles) {
      visit(r.company);
      if (r.summary) visit(r.summary);
      for (const b of r.blocks) {
        if (b.type === 'section' || b.type === 'list') b.items.forEach(visit);
        if (b.type === 'key-projects') b.projects.forEach((p) => p.link && fn(p.link));
      }
    }
}

/** Applies the allowed list; every entry must match exactly once. */
function applyAllowed(model, allowed) {
  const roles = model.groups.flatMap((g) => g.roles);
  for (const change of allowed.changes) {
    for (const phrase of change.remove ?? []) {
      if (model.hero.label === phrase) model.hero.label = null;
      else if (model.closing?.text === phrase) model.closing.text = null;
      else if (model.closing?.links.some((l) => l.text === phrase))
        model.closing.links = model.closing.links.filter((l) => l.text !== phrase);
      else fail(`allowed change "${change.id}" removes text the fixture does not have: ${phrase}`);
    }
    if (change.replacePlace) {
      const { role: slug, from, to } = change.replacePlace;
      const r = roles.find((x) => x.slug === slug) ?? fail(`"${change.id}": no role ${slug}`);
      if (r.location !== from) fail(`"${change.id}": the ${slug} place is not ${from}`);
      r.location = to;
    }
    for (const href of change.removeLinks ?? [])
      if (model.closing?.links.some((l) => l.href === href)) fail(`link ${href} is still there after "${change.id}"`);
    for (const { role: slug, text: summary } of change.removeSummaries ?? []) {
      const r = roles.find((x) => x.slug === slug) ?? fail(`no role ${slug}`);
      const current = (r.summary ?? []).map((s) => s.text).join('');
      if (current !== summary) fail(`"${change.id}": the ${slug} summary does not match the list`);
      r.summary = null;
    }
    if (change.addTags) {
      const { role: slug, tags } = change.addTags;
      const r = roles.find((x) => x.slug === slug) ?? fail(`"${change.id}": no role ${slug}`);
      const filterIds = model.filters.map((f) => f.id).filter((id) => id !== 'all');
      for (const tag of tags) {
        if (!filterIds.includes(tag)) fail(`"${change.id}": ${tag} is not one of the filters`);
        if (r.tags.includes(tag)) fail(`"${change.id}": ${slug} already carries ${tag}`);
        r.tags.push(tag);
      }
    }
    for (const { from, to } of change.replaceText ?? []) {
      const hits = roles
        .flatMap((r) => r.blocks.filter((b) => b.type === 'section' || b.type === 'list').flatMap((b) => b.items.flat()))
        .filter((s) => s.type === 'text' && s.text === from);
      if (hits.length !== 1) fail(`"${change.id}" matched ${hits.length} runs of text: ${from}`);
      hits[0].text = to;
    }
    if (change.replaceLink) {
      const { from, to } = change.replaceLink;
      let hits = 0;
      eachLink(model, (link) => {
        if (link.text === from.text && link.href === from.href) {
          link.text = to.text;
          link.href = to.href;
          hits++;
        }
      });
      if (hits !== 1) fail(`"${change.id}" matched ${hits} links`);
    }
  }
  eachLink(model, (link) => {
    link.href = allowed.linkTargets.map[link.href] ?? link.href;
  });
  if (model.hero.label !== null) fail('the hero label is still there and the page has no place for it');
  if (model.closing.text !== null || model.closing.links.length) fail('the closing call to action is still there');
  delete model.hero.label;
  delete model.closing;
  return model;
}

/** The full source of src/content/experience.ts for a fixture and an allowed list. */
export function buildExperienceSource(html, allowed) {
  const model = applyAllowed(read(html), allowed);
  return [
    '// Generated by scripts/extract-experience.mjs from tests/fixtures/experience-source.html with the allowed',
    '// changes in tests/fixtures/experience-allowed-changes.json. Do not edit by hand: the text is protected and',
    '// tests/experience-text.test.ts fails on any difference. Change the fixture or the allowed list, then rerun.',
    "import type { ExperiencePage } from './types';",
    '',
    "/** The middle dot between a role's dates and its place, as the protected dates line prints it. */",
    `export const DATES_SEPARATOR = '${SEPARATOR}';`,
    '',
    `export const experience: ExperiencePage = ${JSON.stringify(model, null, 2)};`,
    '',
  ].join('\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const source = buildExperienceSource(readFileSync(FIXTURE, 'utf8'), JSON.parse(readFileSync(ALLOWED, 'utf8')));
  writeFileSync(OUTPUT, source);
  console.log(`wrote ${OUTPUT}`);
}
