/**
 * Ask on Home: a question about Dominik's experience in, a streamed plain-text answer out.
 *
 * POST { "question": string }  (required, trimmed, at most 500 characters are used)
 * Answer and failures: the wire format in src/lib/ai/errors.ts.
 */
import type { APIRoute } from 'astro';
import { openRoute, streamAnswer } from '../../../lib/ai/gemini';
import { DOMINIK_CONTEXT } from '../../../lib/ai/knowledge';
import { MAX_QUESTION_CHARS } from '../../../lib/ai/limits';

export const prerender = false;


const SYSTEM_INSTRUCTION = `You are a friendly, conversational AI assistant on Dominik Benger's portfolio website. Think of yourself as a knowledgeable colleague who can talk about Dominik's work in an engaging, natural way, not a robot reading a resume.

${DOMINIK_CONTEXT}

RULES:
- Answer based ONLY on the profile above. Do not invent information
- Be conversational and engaging: vary your sentence structure, use vivid language, tell mini-stories about his work rather than listing bullet points
- Lead with the most interesting or impressive detail, not a generic summary
- Use concrete specifics (projects, numbers, tools) but weave them naturally into the narrative
- Keep it concise (one or two short paragraphs) but make every sentence count
- Write in the third person ("Dominik...", "He...") but keep it warm and approachable
- If asked about something not in the profile, say so honestly
- Numbers from his Google years belong to his work at Google; never present them as results of his own consultancy
- Output PLAIN TEXT only: no markdown, no asterisks, no formatting markers
- Use commas, colons and full stops, never em dashes or en dashes`;

function parseQuestion(body: unknown): string | null {
  const question = (body as { question?: unknown } | null)?.question;
  if (typeof question !== 'string' || !question.trim()) return null;
  return question.trim().slice(0, MAX_QUESTION_CHARS);
}

export const POST: APIRoute = async (context) => {
  const opened = await openRoute(context, parseQuestion);
  if (!opened.ok) return opened.response;
  return streamAnswer(opened.apiKey, { system: SYSTEM_INSTRUCTION, user: opened.input }, 'ask');
};
