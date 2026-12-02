/**
 * What the "Ask your AI about me" toolbar sends: one prompt per page, pointing the visitor's own assistant at the
 * site's llms.txt and at the page's Markdown copy, and the addresses that open each assistant with it.
 */
import { ASK_AI } from '../content/shell';
import { SITE_URL, type RoutePath } from './seo';

/** The page's Markdown copy: /index.md for home, /404.md for the 404 page (round 21), /<page>.md for the others. */
export function markdownUrl(route: RoutePath | '404'): string {
  if (route === '/') return `${SITE_URL}/index.md`;
  return route === '404' ? `${SITE_URL}/404.md` : `${SITE_URL}${route}.md`;
}

export function promptFor(route: RoutePath | '404'): string {
  return ASK_AI.prompt(SITE_URL, markdownUrl(route));
}

export type AssistantId = 'chatgpt' | 'claude' | 'gemini' | 'perplexity';

/**
 * The four assistants, in the toolbar's order. ChatGPT, Claude and Perplexity read a question from their address
 * (`param`); Gemini reads none, so its cell copies the prompt and opens Gemini's start page.
 */
export const ASSISTANTS: { id: AssistantId; name: string; url: string; param?: string }[] = [
  { id: 'chatgpt', name: 'ChatGPT', url: 'https://chatgpt.com/', param: 'q' },
  { id: 'claude', name: 'Claude', url: 'https://claude.ai/new', param: 'q' },
  { id: 'gemini', name: 'Gemini', url: 'https://gemini.google.com/app' },
  { id: 'perplexity', name: 'Perplexity', url: 'https://www.perplexity.ai/search', param: 'q' },
];

/** The address that opens an assistant: with the prompt in it where the assistant reads one. */
export function askUrl(assistant: (typeof ASSISTANTS)[number], prompt: string): string {
  if (!assistant.param) return assistant.url;
  const url = new URL(assistant.url);
  url.searchParams.set(assistant.param, prompt);
  return url.toString();
}
