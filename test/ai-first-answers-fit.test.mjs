// AI-first: what Studio answers a plan with can be read by the agent that sent it. With the books' homework in it (a missing decision for each book, rule and place,
// a scorecard and a report) it was 118,000 characters for a 24 s ad, over what an agent's client shows, so the agent never saw what to do next.
// No Chrome, no keys, no network: a stand-in reel. Run: node --test test/ai-first-answers-fit.test.mjs
import { authorFixtureBoard } from '../tests/fixtures/approve-board.mjs';
import { asCurrentDraft } from '../tests/fixtures/current-draft.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
test('the plan\'s answer and the board carry what the books measured, never the decisions nobody was asked for', async t => {
  const STATE = mkdtempSync(join(tmpdir(), 'answers-fit-')), JOB = 'answers-fit-' + process.pid, JD = join(ROOT, 'jobs', JOB), BUILD = join(JD, 'build'); let srv;
  t.after(() => { if (srv) srv.kill('SIGKILL'); rmSync(STATE, { recursive: true, force: true }); rmSync(JD, { recursive: true, force: true }); });
  mkdirSync(join(BUILD, 'storyboard'), { recursive: true }); const say = 'here is what nobody tells you about the first week of a new shop and why it matters'.split(' ');
  writeFileSync(join(BUILD, 'words.json'), JSON.stringify({ 'x.mp4': say.map((w, i) => [i * 0.4, i * 0.4 + 0.3, w]) })); writeFileSync(join(BUILD, 'cut.json'), JSON.stringify({ segs: [{ file: 'x.mp4', in: 0, out: 3.1 }, { file: 'x.mp4', in: 3.1, out: 7 }] }));
  writeFileSync(join(BUILD, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ flips: [{ start: 0.2, end: 1.5, text: 'here is what', mode: 0 }] }) + ';\n');
  const env = { ...process.env, CI: '1', STUDIO_DIR: STATE, STUDIO_CHAT: 'agent', ANTHROPIC_API_KEY: '', OPENAI_API_KEY: '', STUDIO_CLOUD: 'off', STUDIO_REEL: 'tests/fixtures/fake-reel.mjs', STUDIO_TX: 'tests/fixtures/fake-tx.mjs', CHROME_PATH: join(STATE, 'no-chrome') }; delete env.STUDIO_MODE;
  srv = spawn(process.execPath, [join(ROOT, 'kit', 'studio', 'server.mjs'), '--port', '0', '--no-open'], { cwd: ROOT, env });
  const url = await new Promise((ok, bad) => { let out = ''; const on = d => { out += d; const m = out.match(/Studio: (http:\/\/127\.0\.0\.1:\d+)/); if (m) ok(m[1]); }; srv.stdout.on('data', on); srv.stderr.on('data', on); srv.on('close', c => bad(new Error('studio exited ' + c + '\n' + out))); setTimeout(() => bad(new Error('no Studio line\n' + out)), 30000).unref(); });
  const req = async (p, body) => { const r = await fetch(url + p, body !== undefined ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}); const text = await r.text(); return { status: r.status, text, j: JSON.parse(text) }; };
  await req('/api/state', { job: JOB }); await authorFixtureBoard(url, env); await asCurrentDraft(async p => (await req(p)).j, ROOT, STATE, JOB);

  const r = await req('/api/beat-plan', {}); assert.equal(r.status, 200, r.text.slice(0, 300)); t.diagnostic(`${r.text.length} characters, ${r.j.bookFindings.length} findings`);
  assert.ok(r.text.length < 10000, `${r.text.length} characters`); assert.ok(r.j.next && Array.isArray(r.j.bookFindings)); assert.doesNotMatch(r.text, /Book decisions are missing/); assert.deepEqual([r.j.scorecard, r.j.bookReview], [undefined, undefined]);
  for (const f of r.j.bookFindings) assert.deepEqual(Object.keys(f).filter(k => !['at', 'what', 'fix'].includes(k)), []);
  const b = await req('/api/storyboard'); assert.doesNotMatch(JSON.stringify((b.j.cards || []).map(c => c.problems)), /Book decisions are missing/); assert.ok(b.j.cards.length);
});

test('however much the books find, the answer stays under 25,000 characters and says what is left', async () => {
  const { brief, MOST } = await import('../kit/book-gates/studio.mjs'), many = Array.from({ length: 500 }, (_, i) => ({ at: 500 - i, what: 'the cut lands in the middle of a thought '.repeat(20), fix: 'Move it to the end of the line. '.repeat(20), measurement: 'mid-thought', version: 'x'.repeat(64) }));
  const b = brief([...many, { at: 0, what: 'Book decisions are missing.', fix: '' }, { at: 0, what: '4.00/10', measurement: 'score' }]), n = JSON.stringify(b).length; assert.ok(n < 25000, `${n} characters`);
  assert.equal(b.bookFindings.length, MOST); assert.equal(b.bookFindings[0].at, 1, 'the first ones by time'); assert.match(b.bookFindingsLeft, /^470 more/); assert.equal(brief([]).bookFindingsLeft, undefined);
});
