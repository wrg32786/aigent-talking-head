// An agent's connection (kit/mcp.mjs) loads Studio's code once, when it starts. After an update of Studio it goes on with the
// old code, and a fault that was just fixed is still there for that agent. It says so on top of a tool result.
// In: the code files of kit and kit/studio and when they changed, and when this process started.
// Out: updatedAt(dir, since) when a file of the code changed after `since` (ms), or 0; note(result, clock) the result, with the message when it is due.
import { readdirSync, statSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const KIT = join(dirname(fileURLToPath(import.meta.url)), '..'), STARTED = Date.now() - process.uptime() * 1000, LOOK = 60e3, AGAIN = 15 * 60e3;

export function updatedAt(dir = KIT, since = STARTED) {
  let last = 0;
  for (const d of [dir, join(dir, 'studio')]) {
    let names = []; try { names = readdirSync(d); } catch { continue; }
    for (const f of names) if (/\.[mc]?js$/.test(f)) last = Math.max(last, (statSync(join(d, f), { throwIfNoEntry: false }) || {}).mtimeMs || 0);
  }
  return last > since ? last : 0;
}

let looked = 0, told = 0, updated = 0;
export function note(result, { now = Date.now(), at = updatedAt } = {}) {
  if (!updated && now - looked > LOOK) { looked = now; updated = at(); }
  if (!updated || now - told < AGAIN) return result;
  told = now;
  const msg = `Studio was updated at ${new Date(updated).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}, and this connection still runs the code from before that. Reconnect the Studio MCP server (in Claude Code: /mcp, then reconnect), or restart the agent. Until then a tool can still have a fault that is fixed.`;
  return { ...result, content: [{ type: 'text', text: msg }, ...(result.content || [])], ...(result.structuredContent ? { structuredContent: { studioUpdated: msg, ...result.structuredContent } } : {}) };
}
