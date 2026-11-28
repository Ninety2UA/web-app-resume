/**
 * A read-only MCP server over Streamable HTTP, ported from three-dots.dev's api/mcp.ts and built on the SDK's McpServer
 * (ruling 131c), each tool registered with registerTool. It keeps no session: each POST gets a fresh server and a JSON
 * answer. It holds no key and calls no other service and no model: every tool answers
 * from the page copy (src/lib/mcp-tools.ts) and the Blog collection, so a request costs one short function run.
 * Its card is /.well-known/mcp/server-card.json, written by scripts/agent-files.mjs.
 *
 *   POST      JSON-RPC: initialize, tools/list, tools/call and the client's notifications
 *   OPTIONS   204, so a browser client may call it from any origin
 *   other     405: the server offers no event stream
 *
 * A caller gets 60 requests a minute (best effort, per warm instance, src/lib/rate-limit.ts). A body over the SDK
 * transport's own bound (4 MiB) is refused with 413 before it is read in full or parsed.
 */
import type { APIRoute } from 'astro';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { DEFAULT_MAX_REQUEST_BODY_SIZE, readRequestBody } from '@modelcontextprotocol/sdk/server/requestBody.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { z } from 'zod';
import { getPosts, topicOf } from '../../components/blog/posts';
import { INSTRUCTIONS, SERVER_INFO, callTool, mcpTools, type AgentPost } from '../../lib/mcp-tools';
import { clientOf, takeSlot } from '../../lib/rate-limit';

export const prerender = false;

const PER_MINUTE = 60;
const MINUTE_MS = 60_000;
// the route parses the body itself, so the transport's own size check never runs; this is that check, at its bound
const MAX_BODY_BYTES = DEFAULT_MAX_REQUEST_BODY_SIZE;

// public, read-only and without cookies, so any origin may call it, browser clients included
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID',
  'Access-Control-Expose-Headers': 'Mcp-Session-Id, Mcp-Protocol-Version',
};

function rpcError(status: number, code: number, message: string, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify({ jsonrpc: '2.0', error: { code, message }, id: null }), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS, ...headers },
  });
}

/** The posts as the tools read them, from the collection the Blog pages read. */
async function agentPosts(): Promise<AgentPost[]> {
  return (await getPosts()).map((post) => ({
    slug: post.id,
    title: post.data.title,
    summary: post.data.summary,
    published: post.data.published,
    updated: post.data.updated,
    topic: topicOf(post).name,
    body: post.body ?? '',
  }));
}

/** The two tools that read the Blog; only a call to one of them loads the posts. */
const POST_TOOLS = new Set(['list_posts', 'get_post']);

/* What each tool takes, as the SDK validates it before the tool runs. The tools themselves, their JSON input schemas
   included, live in src/lib/mcp-tools.ts, which the page's WebMCP script shares, so zod stays out of the browser;
   this says the same for the one tool with input, and a test holds the two lists equal. A tool missing here takes
   no input. */
const INPUT: Record<string, z.ZodRawShape> = {
  get_post: { slug: z.string().describe('The post slug from list_posts.') },
};

function buildServer(): McpServer {
  const server = new McpServer(SERVER_INFO, { instructions: INSTRUCTIONS });
  for (const { name, title, description, annotations } of mcpTools()) {
    const run = async (args: Record<string, unknown>) => callTool(name, args, POST_TOOLS.has(name) ? await agentPosts() : []);
    const input = INPUT[name];
    if (input) server.registerTool(name, { title, description, inputSchema: input, annotations }, (args) => run(args));
    else server.registerTool(name, { title, description, annotations }, () => run({}));
  }
  return server;
}

export const ALL: APIRoute = async (context) => {
  const { request } = context;
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (request.method !== 'POST') {
    return rpcError(405, -32000, 'This MCP server takes JSON-RPC over POST. Its card: /.well-known/mcp/server-card.json', {
      Allow: 'POST, OPTIONS',
    });
  }

  const slot = takeSlot(`mcp:${clientOf(context)}`, PER_MINUTE, MINUTE_MS);
  if (!slot.ok) return rpcError(429, -32000, 'Too many requests. Try again shortly.', { 'Retry-After': String(slot.retryAfterS) });

  let body: unknown;
  try {
    // a declared Content-Length over the bound is refused unread; otherwise the read stops once it passes the bound
    const read = await readRequestBody(request, MAX_BODY_BYTES);
    if (read.tooLarge) return rpcError(413, -32000, `Payload too large: the body must not exceed ${MAX_BODY_BYTES} bytes.`);
    body = JSON.parse(read.text);
  } catch {
    return rpcError(400, -32700, 'Parse error: the body is not valid JSON.');
  }

  const server = buildServer();
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  try {
    await server.connect(transport);
    const answer = await transport.handleRequest(request, { parsedBody: body });
    const headers = new Headers(answer.headers);
    for (const [key, value] of Object.entries(CORS)) headers.set(key, value);
    // the JSON answer is complete once handleRequest returns, so the server can close before it is sent
    const text = await answer.text();
    return new Response(text || null, { status: answer.status, headers });
  } catch (error) {
    console.error('[api/mcp] request failed:', error instanceof Error ? error.message : error);
    return rpcError(500, -32603, 'Internal error.');
  } finally {
    void transport.close();
    void server.close();
  }
};
