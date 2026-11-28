/**
 * The contact form's one-topic prefill: /contact?topic=<slug> opens the form with that one chip chosen. The Contact
 * island reads the address through topicFromSlug; the MCP server and the browser tools give agents the slugs and
 * the address (src/lib/mcp-tools.ts). It imports only the Contact copy, so the island bundles nothing more for it.
 */
import { contact } from '../content/contact';

/** A topic chip's address form: lower case, every run of other characters than letters and digits turned into "-". */
export function topicSlug(label: string): string {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** The chip label a prefill slug names, or null for a missing or unknown slug. */
export function topicFromSlug(slug: string | null | undefined): string | null {
  if (!slug) return null;
  return contact.form.topics.options.find((label) => topicSlug(label) === slug) ?? null;
}

