/**
 * An Ask answer split into text and links. The answer is rendered as text nodes, so nothing in it can become markup;
 * an address becomes a link only when its host is one of Dominik's own (the allow-list), and every other address
 * stays text. GitHub links only under his account.
 */
export const LINK_HOSTS: readonly string[] = [
  'dbenger.com',
  'agent-blueprint.dbenger.com',
  'agent-triforge.dbenger.com',
  'my-system.dbenger.com',
  'three-dots.dev',
  'creative-health-demo.three-dots.dev',
  'campaign-health-demo.three-dots.dev',
  'geo-health-demo.three-dots.dev',
  'unified-data-foundation.three-dots.dev',
  'concept-sandbox.com',
  'ninety2ua.github.io',
];

/** A host that links only under one path (compared without case, as GitHub compares account names). */
const LINK_PATHS: readonly { host: string; path: string }[] = [{ host: 'github.com', path: '/ninety2ua' }];

export type AnswerPart = string | { readonly text: string; readonly href: string };

/** An address with or without its scheme; never part of an email address, a longer word or a path. */
const ADDRESS = /(?<![\w@.\-/])(?:https?:\/\/)?(?:[a-z0-9-]+\.)+[a-z]{2,}(?::\d+)?(?:\/[^\s<>"'()]*)?/gi;
/** Sentence punctuation after an address belongs to the sentence. */
const TRAILING = /[.,;:!?'"\]]+$/;

export function linkAnswer(text: string): AnswerPart[] {
  const parts: AnswerPart[] = [];
  let last = 0;
  for (const match of text.matchAll(ADDRESS)) {
    const address = match[0].replace(TRAILING, '');
    const href = allowedHref(address);
    if (!href) continue;
    const start = match.index ?? 0;
    if (start > last) parts.push(text.slice(last, start));
    parts.push({ text: address, href });
    last = start + address.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

/** The https address for an allow-listed one, or null. */
function allowedHref(address: string): string | null {
  const bare = address.replace(/^https?:\/\//i, '');
  let url: URL;
  try {
    url = new URL(`https://${bare}`);
  } catch {
    return null;
  }
  if (url.port || url.username || url.password) return null;
  const host = url.hostname.toLowerCase();
  const path = url.pathname.toLowerCase();
  const allowed =
    LINK_HOSTS.includes(host) ||
    LINK_PATHS.some((p) => host === p.host && (path === p.path || path.startsWith(`${p.path}/`)));
  return allowed ? `https://${bare}` : null;
}
