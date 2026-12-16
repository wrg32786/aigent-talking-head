// Any error while the session was read gave an empty session, and the next save wrote that over the real one: the name of the video, the picks and the chat were gone.
import test from 'node:test'; import assert from 'node:assert/strict'; import { spawn } from 'node:child_process'; import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'; import { join } from 'node:path'; import { tmpdir } from 'node:os';
const dir = mkdtempSync(join(tmpdir(), 'session-')); process.env.STUDIO_DIR = dir; const C = await import('../kit/studio/core.mjs'); test.after(() => rmSync(dir, { recursive: true, force: true }));
const mine = () => { const s = C.load(); s.job = 'my-video'; s.chat.push({ id: 1, role: 'user', text: 'hello' }); C.save(s); return readFileSync(C.statePath(), 'utf8'); };

test('a file that is only half there for a moment is read again, and nothing is lost', async () => {
  const whole = mine(); writeFileSync(C.statePath(), whole.slice(0, whole.length >> 1));
  const p = spawn(process.execPath, ['-e', 'setTimeout(() => require("fs").writeFileSync(process.argv[1], process.argv[2]), 250)', C.statePath(), whole], { stdio: 'ignore' }), done = new Promise(r => p.on('exit', r));
  const s = C.load(); assert.equal(s.job, 'my-video'); assert.equal(s.chat.length, 1); await done; C.save(s); assert.equal(C.load().job, 'my-video'); assert.ok(C.load().rev > 1, 'the count goes on');
});

test('one that stays broken is put aside and kept, and only then a new session starts; no file at all is a new session at once', () => {
  const said = [], was = console.error; console.error = m => said.push(m);
  try {
    const half = mine().slice(0, 400); writeFileSync(C.statePath(), half); const s = C.load(); assert.equal(s.job, null); const aside = readdirSync(dir).filter(f => /^state\.json\.broken-/.test(f)); assert.equal(aside.length, 1); assert.equal(readFileSync(join(dir, aside[0]), 'utf8'), half); assert.match(said.join('\n'), /It is kept as .*broken-/);
    C.save(s); assert.equal(readFileSync(join(dir, aside[0]), 'utf8'), half, 'the next save leaves it alone');
  } finally { console.error = was; }
  rmSync(C.statePath()); const t = Date.now(); assert.equal(C.load().job, null); assert.ok(Date.now() - t < 500);
});

test('a session that cannot be brought up to date is still the session', () => {
  const was = console.error; console.error = () => {}; try { writeFileSync(C.statePath(), JSON.stringify({ ...JSON.parse(mine()), picks: null, music: 7, reference: 'x' })); const s = C.load(); assert.equal(s.job, 'my-video'); assert.ok(s.chat.length); } finally { console.error = was; }
});
