import { readRequestBody } from '@modelcontextprotocol/sdk/server/requestBody.js';

/**
 * A POST route's JSON body, or null when it is missing, malformed or over `maxBytes`. A declared Content-Length over
 * the bound is refused unread; otherwise the read stops once the bound is passed (the MCP SDK's reader, which
 * /api/mcp uses too). The contact route and the AI routes read with it, before any rate limit is counted.
 */
export async function readJsonBody(request: Request, maxBytes: number): Promise<unknown> {
  try {
    const read = await readRequestBody(request, maxBytes);
    return read.tooLarge ? null : JSON.parse(read.text);
  } catch {
    return null;
  }
}
