// A draft or render that fails reaches the agent by itself (kit/studio/channel.mjs failNotice, called where a task ends in kit/studio/server.mjs), so the user hears
// what happened without asking. Run: node tests/studio-task-failed.test.mjs   (npm run check runs it too)
import assert from 'assert';
import { mkdtempSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

const TMP = mkdtempSync(join(tmpdir(), 'task-failed-')); process.env.STUDIO_DIR = join(TMP, 'state');
const C = await import('../kit/studio/core.mjs'), CH = await import('../kit/studio/channel.mjs');
try {
  const failed = { kind: 'render', status: 'failed', lines: ['$ node kit/reel.cjs', "TypeError: Cannot set properties of undefined (setting 'entrance')"] };
  const s = { ...C.defaultState(), chat: [] }; C.applyPatch(s, CH.failNotice(failed, 'agent'));
  const q = CH.peek(s);
  assert.strictEqual(q.count, 1, 'queued for the agent');
  assert.match(q.messages[0].text, /render stopped/);
  assert.deepStrictEqual([q.messages[0].attach.kind, q.messages[0].attach.lines.slice(-1)[0]], ['task-failed', failed.lines[1]], 'the agent gets the error');
  for (const [task, backend] of [[{ ...failed, status: 'done' }, 'agent'], [failed, 'auto'], [{ ...failed, auto: true }, 'agent'], [{ ...failed, kind: 'cuts' }, 'agent']]) assert.strictEqual(CH.failNotice(task, backend), null, JSON.stringify([task.status, task.kind, task.auto, backend]));
  // Studio's own notice is nobody waiting: the next draft starts. It was refused until the notice had an answer, and the answer until every frame of the render
  // before it was read, so the agent could do neither. What the person wrote still comes first
  const CN = await import('../kit/studio/chat-notes.mjs'); assert.strictEqual(CN.answerFirst(s), null, 'the notice does not hold the next draft'); C.applyPatch(s, { say: 'Make it shorter', toAgent: true }); assert.match(CN.answerFirst(s), /answer to message 2: "Make it shorter"/);
  assert.ok(/CH\.failNotice\(me, /.test(readFileSync(new URL('../kit/studio/server.mjs', import.meta.url), 'utf8')), 'called where a task ends');
  console.log('ok a failed draft or render is queued for the agent, nothing else is');
} finally { rmSync(TMP, { recursive: true, force: true }); }
