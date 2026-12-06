// The kit's MCP tools over HTTP at Studio's /mcp (Streamable HTTP, MCP spec 2025-03-26), so an agent whose stdio MCP dropped
// goes on with the Studio that still runs (fleet 9). The tools are kit/mcp.mjs's own: same names, same handlers, same results.
// No session: each POST gets a server and a transport of its own (the SDK's stateless pattern), so a dropped connection, a
// restarted agent or a restarted Studio loses no handshake. Only this computer: server.mjs refuses another Host first, and this
// refuses a cross-site Origin on any method. Built on the official MCP TypeScript SDK (@modelcontextprotocol/sdk, MIT).
// In:  handle(req, res, port): a request to /mcp on the Studio server, and the port that server listens on
// Out: the MCP answer as JSON; 403 for a cross-site page, 405 for anything but a POST
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';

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
