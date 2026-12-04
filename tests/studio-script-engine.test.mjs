// Studio writes scripts that work for strangers, keeps what the person picked, never cuts a long chat message without
// saying so, and names the real reason a teardown failed (not a Node stack line).
// Run: node tests/studio-script-engine.test.mjs   (npm run check runs it)
import assert from 'assert';
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { SCRIPT_CRAFT_RULES } from '../kit/studio/scripts.mjs';
import { refFailure } from '../kit/studio/ref-error.mjs';
import { CHAT_MAX, chatTooLong } from '../kit/studio/core.mjs';
const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok ' + name); };
const read = rel => readFileSync(join(ROOT, rel), 'utf8');
const noEmDash = (rel, text) => assert.ok(!text.includes('\u2014'), rel + ' has an em dash');

t('script-craft tells the agent how to write for strangers and order scenes', () => {
  const rel = 'skills/script-craft/SKILL.md', s = read(rel);
  noEmDash(rel, s);
  assert.ok(/plain roles, not insider names/i.test(s), 'plain roles');
  assert.ok(/proof line/i.test(s), 'a proof line');
  assert.ok(/Credit the people/i.test(s), 'credit the people');
  assert.ok(/pitch and the call to action in the last scene, after the proof/i.test(s), 'pitch and CTA in the last scene');
  assert.ok(/Never quietly move their scene to another time or place/i.test(s), 'keeps the time of day and place');
  assert.ok(/no \[CONFIRM\]/.test(s), 'paste blocks have no markers');
});

t('the fallback LLM gets the same craft rules', () => {
  const all = SCRIPT_CRAFT_RULES.join(' ');
  assert.ok(/plain roles/.test(all) && /proof line/.test(all) && /credit them/.test(all), 'roles, proof, credit');
  assert.ok(/pitch and the call to action go in the last scene, after the proof/.test(all), 'order');
  assert.ok(/never quietly change their pick/.test(all), 'keep picks');
  noEmDash('SCRIPT_CRAFT_RULES', all);
});

t('the chat-agent prompt and CHAT-FIRST keep picks, keep markers out of paste blocks, and give no terminal commands', () => {
  for (const rel of ['skills/aigent-studio/chat-agent-prompt.md', 'skills/aigent-studio/CHAT-FIRST.md']) {
    const s = read(rel); noEmDash(rel, s);
    assert.ok(/never (with )?\[CONFIRM\]/i.test(s), rel + ': no [CONFIRM] in paste blocks');
    assert.ok(/time of day/.test(s), rel + ': keeps the time of day');
  }
  const p = read('skills/aigent-studio/chat-agent-prompt.md');
  assert.ok(/never give the person a terminal command/i.test(p), 'no terminal commands');
  assert.ok(/Install button/.test(p), 'points to the Install button');
});

t('a long chat message is refused with its length, not cut', () => {
  assert.ok(CHAT_MAX >= 8000, 'room for a full brief');
  assert.strictEqual(chatTooLong('x'.repeat(CHAT_MAX)), null);
  const m = chatTooLong('x'.repeat(CHAT_MAX + 1));
  assert.ok(m && /two parts/.test(m) && m.includes((CHAT_MAX + 1).toLocaleString('en-US')), m);
  const core = read('kit/studio/core.mjs'), server = read('kit/studio/server.mjs');
  assert.ok(!/String\(p\.say\)\.slice\(0, 2000\)/.test(core), 'core no longer cuts at 2000');
  const at = (re, from) => server.indexOf(re, server.indexOf(from));
  const chatRoute = server.indexOf("p === '/api/chat' && M === 'POST'"), aguiRoute = server.indexOf('async function aguiRun');
  assert.ok(chatRoute > 0 && aguiRoute > 0, 'both routes found');
  assert.ok(at('C.chatTooLong(text)', "p === '/api/chat' && M === 'POST'") - chatRoute < 400, '/api/chat checks the length before it saves');
  assert.ok(at('C.chatTooLong(text)', 'async function aguiRun') - aguiRoute < 1500, 'AG-UI checks the length');
  assert.ok(/chatTooLong\(text\); if \(long\) throw/.test(server), 'a card note checks the length');
  const page = read('kit/studio/web/static/chat.html');
  assert.ok(page.indexOf("post('/api/chat'") < page.indexOf("post('/api/reference/url'"), 'the chat page sends the message before it starts a teardown');
  assert.ok(!/chatTurn\(text\.slice\(0, 4000\)/.test(server), 'AG-UI no longer cuts at 4000');
});

t('a teardown that failed on a missing Python module says so and offers the python fix', () => {
  const lines = ['$ node kit/teardown.mjs ref.mp4', 'Traceback (most recent call last):', "ModuleNotFoundError: No module named 'cv2'", 'Error: Command failed: python3 kit/teardown.py analyze ref.mp4', ' at checkExecSyncError (node:child_process:943:11)', ' at execSync (node:child_process:1015:15)', 'Node.js v22.11.0'];
  const f = refFailure(lines);
  assert.strictEqual(f.fix, 'python');
  assert.ok(/Python tools/.test(f.error) && /cv2/.test(f.error) && /Try again/.test(f.error), f.error);
  assert.ok(!/checkExecSyncError|npm run|node:/.test(f.error), 'no stack line or command');
});

t('only the last Python exception counts', () => {
  // rea-video missing (a fallback that worked), then the built-in reader failed on the video itself
  const f = refFailure(["ModuleNotFoundError: No module named 'rea_video'", 'falling back to the built-in analyzer', 'ValueError: the video has no frames', 'Error: Command failed: python3 kit/teardown.py analyze ref.mp4', ' at checkExecSyncError (node:child_process:943:11)']);
  assert.strictEqual(f.error, 'ValueError: the video has no frames');
  assert.notStrictEqual(f.fix, 'python');
});

t('a missing Python on Windows (py) offers the python fix', () => {
  assert.strictEqual(refFailure(['Error: spawnSync py ENOENT']).fix, 'python');
});

t('stack lines are never the reason', () => {
  const f = refFailure(['Error: the reel is private', ' at checkExecSyncError (node:child_process:943:11)', ' at node:internal/main:1:1']);
  assert.strictEqual(f.error, 'the reel is private');
  assert.strictEqual(refFailure(['download failed: HTTP 404 not found']).error, 'HTTP 404 not found');
  assert.strictEqual(refFailure([]).error, 'failed');
});

console.log(`studio-script-engine: ${n} passed`);
