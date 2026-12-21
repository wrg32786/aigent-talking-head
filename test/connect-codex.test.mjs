// npm run studio:connect -- codex on a config made before 12-20: Studio's own entry waited 300 s for a tool call, under one cutout
// of a 10 s clip (about 7 minutes), so Codex stopped waiting and the work was lost. connect now raises a shorter wait in place and
// leaves everything else in the file as it was. Run: node --test test/connect-codex.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CONNECT = fileURLToPath(new URL('../kit/studio/connect.mjs', import.meta.url));
// runs connect codex against its own CODEX_HOME holding toml (none when null) and returns what it said and the file after
function run(t, toml) {
  const home = mkdtempSync(join(tmpdir(), 'codex-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  if (toml != null) writeFileSync(join(home, 'config.toml'), toml);
  const r = spawnSync(process.execPath, [CONNECT, 'codex'], { env: { ...process.env, CODEX_HOME: home }, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return { out: r.stdout, toml: readFileSync(join(home, 'config.toml'), 'utf8') };
}
const OLD = '[mcp_servers.aigent-talking-head]\ncommand = "node"\nargs = ["/kit/mcp.mjs"]\ntool_timeout_sec = 300\n\n[mcp_servers.other]\ncommand = "x"\ntool_timeout_sec = 300\n';
const RAISED = OLD.replace('tool_timeout_sec = 300\n\n[mcp_servers.other]', 'tool_timeout_sec = 3600\n\n[mcp_servers.other]');

test('an entry from before waits 300 s: connect raises it to 3600 in place and changes nothing else', t => {
  const { out, toml } = run(t, OLD);
  assert.equal(toml, RAISED, 'only Studio\'s own entry changes; the other server keeps its 300');
  assert.match(out, /tool_timeout_sec is now 3600 \(was 300\)/);
});

test('an entry with no wait gets one; a longer wait, a fresh entry and a second run stay as they are', t => {
  assert.equal(run(t, '[mcp_servers.aigent-talking-head]\ncommand = "node"\n').toml, '[mcp_servers.aigent-talking-head]\ntool_timeout_sec = 3600\ncommand = "node"\n');
  const after = '[mcp_servers.other]\ntool_timeout_sec = 300\n\n[mcp_servers.aigent-talking-head]\ncommand = "node"\n';
  assert.equal(run(t, after).toml, after.replace('aigent-talking-head]\n', 'aigent-talking-head]\ntool_timeout_sec = 3600\n'), 'another server\'s wait before ours is not ours');
  const long = OLD.replace('tool_timeout_sec = 300\n\n', 'tool_timeout_sec = 7200\n\n'), kept = run(t, long);
  assert.equal(kept.toml, long);
  assert.match(kept.out, /already in/);
  const fresh = run(t, null);
  assert.match(fresh.toml, /\[mcp_servers\.aigent-talking-head\][\s\S]*tool_timeout_sec = 3600/);
  assert.equal(run(t, fresh.toml).toml, fresh.toml, 'a second run changes nothing');
});

test('a config with Windows line ends keeps them', t => {
  const crlf = OLD.replace(/\n/g, '\r\n');
  assert.equal(run(t, crlf).toml, RAISED.replace(/\n/g, '\r\n'));
});
