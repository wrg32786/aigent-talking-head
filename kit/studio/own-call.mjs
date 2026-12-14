// A GET that spends a provider's quota or starts work answers only Studio's own page (x-studio-page: 1) or the member's agent
// (x-studio-agent: 1, which kit/mcp.mjs sends on every call). Another site can fire a GET from an image, a link or a no-CORS fetch,
// but it cannot add a header without a preflight Studio refuses (Titus, PR 189 gate, 12-10, still open 2).
// In:  a request
// Out: ownCall(req) true when the page or the agent sent it; NOT_OWN the refusal's words (403)
export const ownCall = req => !!(req && req.headers && (req.headers['x-studio-page'] === '1' || req.headers['x-studio-agent'] === '1'));
export const NOT_OWN = 'Only Studio\'s page or your agent can ask for this.';
