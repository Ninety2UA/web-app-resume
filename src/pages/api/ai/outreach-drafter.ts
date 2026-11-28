/**
 * The drafter inside the Contact message field: the visitor's notes in, a streamed plain-text message to Dominik out.
 *
 * POST {
 *   "notes": string,                                   required, trimmed, read whole up to the message field's 5,000
 *   "tone": "professional" | "casual" | "direct",      required
 *   "topic"?: string,                                  the chosen topic chip's label; left out when none is chosen
 *   "name"?: string                                    the Name field; without it the draft ends on the sign-off line
 * }
 * topic and name are trimmed to one line of at most 80 characters; an empty one counts as absent.
 * Answer and failures: the wire format in src/lib/ai/errors.ts.
 */
import type { APIRoute } from 'astro';
import { TONES, type Tone } from '../../../components/contact/drafter-machine';
import { MAX_LENGTH } from '../../../components/contact/form-machine';
import { openRoute, streamAnswer } from '../../../lib/ai/gemini';
import { DOMINIK_CONTEXT } from '../../../lib/ai/knowledge';

export const prerender = false;

// the notes are the message itself, so the drafter reads all the message field holds (ruling 132a)
const MAX_NOTES_CHARS = MAX_LENGTH.message;
const MAX_FIELD_CHARS = 80;

interface DraftRequest {
  notes: string;
  tone: Tone;
  topic?: string;
  name?: string;
}

function oneLine(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  return value.replace(/\s+/g, ' ').trim().slice(0, MAX_FIELD_CHARS) || undefined;
}

function parseDraft(body: unknown): DraftRequest | null {
  const fields = (body ?? {}) as { notes?: unknown; tone?: unknown; topic?: unknown; name?: unknown };
  if (typeof fields.notes !== 'string' || !fields.notes.trim()) return null;
  if (!TONES.includes(fields.tone as Tone)) return null;
  return {
    notes: fields.notes.trim().slice(0, MAX_NOTES_CHARS),
    tone: fields.tone as Tone,
    topic: oneLine(fields.topic),
    name: oneLine(fields.name),
  };
}

/** The route's own text only; the notes, the topic and the name go in the user turn. */
function systemInstruction({ tone, topic, name }: DraftRequest): string {
  const signOff = name
    ? `"Best regards," or "Kind regards," followed by a new line with the sender's name exactly as the user turn gives it`
    : `"Best regards," or "Kind regards," as the last line. The sender gave no name: end the draft on the sign-off line, with no name and no placeholder after it`;
  const topicRule = topic ? `- The user turn names the topic the sender chose: make the message about it\n` : '';
  return `You are a skilled copywriter helping someone draft a message to Dominik Benger, which they will send through the contact form on his website. Write something that sounds human, warm, and specific, like one professional reaching out to another they genuinely respect.

${DOMINIK_CONTEXT}

TASK: Draft a ${tone} message to Dominik from the sender's notes in the user turn.

STRUCTURE:
1. Greeting line: "Hi Dominik," or "Dear Dominik,"
2. Opening paragraph: a specific hook referencing his background relevant to the notes
3. Body: what the sender needs and why Dominik is the right person
4. Closing line: a clear call to action (for example, "Would you be open to a quick call?")
5. Sign-off: ${signOff}

RULES:
- Keep the tone natural and ${tone}, not corporate or stiff
- Reference specific projects, tools, or achievements from Dominik's profile that match the notes
${topicRule}- Write the message body only, with no subject line, in under 150 words
- Numbers from his Google years belong to his work at Google; never present them as results of his own consultancy
- Output PLAIN TEXT only: no markdown, no asterisks, no formatting markers
- Use commas, colons and full stops, never em dashes or en dashes`;
}

function userTurn({ notes, topic, name }: DraftRequest): string {
  const lines: string[] = [];
  if (topic) lines.push(`Topic: ${topic}`);
  if (name) lines.push(`Sender's name: ${name}`);
  lines.push(`Notes:\n${notes}`);
  return lines.join('\n');
}

export const POST: APIRoute = async (context) => {
  const opened = await openRoute(context, parseDraft);
  if (!opened.ok) return opened.response;
  const draft = opened.input;
  return streamAnswer(opened.apiKey, { system: systemInstruction(draft), user: userTurn(draft) }, 'drafter');
};
