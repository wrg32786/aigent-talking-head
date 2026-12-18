// The kit's MCP tools over HTTP at Studio's /mcp (Streamable HTTP, MCP spec 2025-03-26), so an agent whose stdio MCP dropped
// goes on with the Studio that still runs. The tools are kit/mcp.mjs's own: same names, same handlers, same results.
// No session: each POST gets a server and a transport of its own (the SDK's stateless pattern), so a dropped connection, a
// restarted agent or a restarted Studio loses no handshake. Only this computer: server.mjs refuses another Host first, and this
// refuses a cross-site Origin on any method. Built on the official MCP TypeScript SDK (@modelcontextprotocol/sdk, MIT).
// SizedStdio is kit/mcp.mjs's stdio transport: the SDK's own stops for good on a call over its 10 MB read buffer, so that call never
// gets an answer and every later one says "Transport closed" (12-17 00:16Z: 41 stills inline in one hyperframes_compose, 17 MB).
// This one reads the same messages line by line, answers a line over the limit with an error that says what to send instead, and reads on.
// In:  handle(req, res, port): a request to /mcp on the Studio server, and the port that server listens on; new SizedStdio({ stdin, stdout, max })
// Out: the MCP answer as JSON; 403 for a cross-site page, 405 for anything but a POST; a stdio transport for Server.connect
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { JSONRPCMessageSchema } from '@modelcontextprotocol/sdk/types.js';

const size = (n) => (n >= 1 << 20 ? (n / 1048576).toFixed(1) + ' MB' : Math.ceil(n / 1024) + ' KB');
// the id of a call too big to read: the first key of its object (most clients) or its last (the SDK's own client); never one in its arguments
const ID = /^\s*\{\s*(?:"jsonrpc"\s*:\s*"2\.0"\s*,\s*)?"id"\s*:\s*(-?\d+|"(?:[^"\\]|\\.)*")|"id"\s*:\s*(-?\d+|"(?:[^"\\]|\\.)*")\s*\}\s*$/;
export class SizedStdio extends StdioServerTransport {
  constructor({ stdin, stdout, max = 10 << 20 } = {}) {
    super(stdin, stdout);
    let parts = [], n = 0, tail = Buffer.alloc(0);
    this._ondata = (chunk) => {
      for (let from = 0; from < chunk.length;) {
        const nl = chunk.indexOf(10, from), to = nl < 0 ? chunk.length : nl, piece = chunk.subarray(from, to); from = to + 1;
        if (n <= max) parts.push(piece); // past the limit only the line's start is kept (parts) and its end (tail), for its id
        n += piece.length; tail = Buffer.concat([tail, piece]).subarray(-256);
        if (nl < 0) return;
        const line = Buffer.concat(parts), long = n; parts = []; n = 0; const end = tail.toString('latin1'); tail = Buffer.alloc(0);
        if (long > max) { this.tooBig(line.subarray(0, 256).toString('latin1'), end, long, max); continue; }
        const text = line.toString('utf8').replace(/\r$/, '');
        if (text.trim()) try { this.onmessage?.(JSONRPCMessageSchema.parse(JSON.parse(text))); } catch (e) { this.onerror?.(e); }
      }
    };
  }
  tooBig(head, end, long, max) {
    this.onerror?.(new Error(`a call of ${size(long)} was refused (one may carry ${size(max)})`));
    const m = head.match(ID) || end.replace(/\r$/, '').match(ID), id = m && JSON.parse(m[1] ?? m[2]);
    if (id != null) this.send({ jsonrpc: '2.0', id, error: { code: -32600, message: `This call is ${size(long)}; one call may carry ${size(max)} at most. Send file paths, not file contents: a picture, a still or a video goes in by its path (hyperframes_compose assets, add_broll file).` } });
  }
}

const LOCAL = /^http:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/;
const refuse = (res, code, error) => { res.writeHead(code, { 'content-type': 'application/json', ...(code === 405 ? { allow: 'POST' } : {}) }); res.end(JSON.stringify({ jsonrpc: '2.0', error: { code: -32000, message: error }, id: null })); };

export async function handle(req, res, port) {
  if (req.headers.origin && !LOCAL.test(req.headers.origin)) return refuse(res, 403, 'cross-site request refused');
  if (req.method !== 'POST') return refuse(res, 405, 'POST only: this endpoint keeps no session, so every call stands alone');
  process.env.STUDIO_PORT = String(port); // the Studio tools call this server back over its API, on the port it really listens on
  const M = await import('../mcp.mjs?embed'), server = M.makeServer(), transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  res.on('close', () => { transport.close(); server.close(); });
  await server.connect(transport);
  await transport.handleRequest(req, res);
  M.named(server); // an initialize: the page names the agent from it
}
