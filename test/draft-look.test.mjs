import {authorFixtureBoard} from '../tests/fixtures/approve-board.mjs';
import {asCurrentDraft} from '../tests/fixtures/current-draft.mjs';
// Studio's agent looks its own draft over before it asks for a sign-off (kit/studio/draft-look.mjs): every still seen, every finding answered. Until then its
// reply waits and there is no Inbox card. A real Studio and a real MCP client; the stills and the findings are written by hand. No network, no keys.
// Run: node --test test/draft-look.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), PIL = [process.env.PYTHON, 'py', 'python3', 'python'].filter(Boolean).find(p => spawnSync(p, ['-c', 'from PIL import Image']).status === 0);
const skip = spawnSync('ffmpeg', ['-version']).status === 0 && PIL ? false : 'this needs ffmpeg and a Python with Pillow';
const flag = (check, at, end, words, what) => ({ check, at, end, words, what, fix: 'Move one of them.', start: at });

test('the agent cannot speak of a draft, or get a card to sign, before it looked the draft over; an answer to a new message goes', { skip }, async t => {
  const STATE = mkdtempSync(join(tmpdir(), 'draft-look-')), JOB = 'draft-look-' + process.pid, JD = join(ROOT, 'jobs', JOB), BUILD = join(JD, 'build'), stop = [];
  t.after(async () => { for (const f of stop.reverse()) try { await f(); } catch {} rmSync(STATE, { recursive: true, force: true }); rmSync(JD, { recursive: true, force: true }); });
  mkdirSync(join(BUILD, 'storyboard'), { recursive: true });
  writeFileSync(join(BUILD, 'words.json'), JSON.stringify({ 'x.mp4': [[0, 0.4, 'hello'], [0.4, 1, 'there']] })); writeFileSync(join(BUILD, 'cut.json'), JSON.stringify({ segs: [{ file: 'x.mp4', in: 0, out: 6 }] }));
  writeFileSync(join(BUILD, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ flips: [{ start: 0.2, end: 1.5, text: 'hello there', mode: 0 }] }) + ';\n');
  const env = { ...process.env, CI: '1', STUDIO_DIR: STATE, STUDIO_CHAT: 'agent', ANTHROPIC_API_KEY: '', OPENAI_API_KEY: '', STUDIO_CLOUD: 'off', STUDIO_REEL: 'tests/fixtures/fake-reel.mjs', STUDIO_TX: 'tests/fixtures/fake-tx.mjs', CHROME_PATH: join(STATE, 'no-chrome'), ...(PIL ? { PYTHON: PIL } : {}) };
  delete env.STUDIO_MODE; delete env.STUDIO_PREVIEWS;
  const srv = spawn(process.execPath, [join(ROOT, 'kit', 'studio', 'server.mjs'), '--port', '0', '--no-open'], { cwd: ROOT, env }); stop.push(() => srv.kill('SIGKILL'));
  const url = await new Promise((ok, bad) => { let out = ''; const on = d => { out += d; const m = out.match(/Studio: (http:\/\/127\.0\.0\.1:\d+)/); if (m) ok(m[1]); }; srv.stdout.on('data', on); srv.stderr.on('data', on); srv.on('close', c => bad(new Error('studio exited ' + c + '\n' + out))); setTimeout(() => bad(new Error('no Studio line\n' + out)), 30000).unref(); });
  const req = async (p, body) => { const r = await fetch(url + p, body !== undefined ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}); let j = {}; try { j = await r.json(); } catch {} return { status: r.status, j }; };
  await req('/api/state', { job: JOB }); await authorFixtureBoard(url, env); await asCurrentDraft(async p => (await req(p)).j, ROOT, STATE, JOB);
  const state = f => { const p = join(STATE, 'state.json'), s = JSON.parse(readFileSync(p, 'utf8')); if (f) { f(s); writeFileSync(p, JSON.stringify(s)); } return s; };
  const { sigOf } = await import('../kit/studio/board-preview.mjs');
  const still = (n, color) => { const f = join(BUILD, 'storyboard', `pv-${n}.jpg`); execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=${color}:s=270x480`, '-frames:v', '1', f]); return f; };
  const pictures = (files, flags) => { writeFileSync(join(BUILD, 'storyboard', 'previews.json'), JSON.stringify({ sig: sigOf(BUILD), shots: files.map((file, i) => ({ n: 1, k: i, t: 0.5 + i / 10, file, shows: { texts: [{ text: 'hello there', px: 300 }] } })) })); writeFileSync(join(BUILD, 'storyboard', 'textflags.json'), JSON.stringify({ flags })); };
  // a new draft: other words in the captions, so the stills before it are not its own
  const draft = (k, files, flags) => { writeFileSync(join(BUILD, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ flips: [{ start: 0.2, end: 1.5, text: 'hello there', mode: 0, k }] }) + ';\n'); pictures(files, flags); state(s => { s.drafted = { ...s.drafted, at: Date.now() }; s.boardLoop = { job: JOB, ends: [...((s.boardLoop || {}).ends || []), Date.now()], shown: null }; }); };

  const client = new Client({ name: 'plain-agent', version: '1.0.0' }); await client.connect(new StdioClientTransport({ command: process.execPath, args: [join(ROOT, 'kit', 'mcp.mjs')], cwd: ROOT, env: { ...env, STUDIO_PORT: url.split(':').pop() } })); stop.push(() => client.close());
  const call = async (name, args = {}) => { const r = await client.callTool({ name, arguments: args }), text = r.content.map(c => c.text || '').join(''); let j = null; try { j = JSON.parse(text); } catch {} return { err: !!r.isError, text, j }; };
  const said = () => state().chat.filter(m => m.role !== 'user').map(m => m.text).pop();

  const a = still(1, 'red'), b = still(2, 'blue'), c = still(3, 'green'), spent = flag('letters on letters', 0.3, 1.2, ['spent', 'years'], 'the letters of "spent years" lie on each other, so nobody can read them'), advice = flag('blob', 0.4, 1, ['hello'], 'the letters of "hello" are thicker than their font has them');
  draft(1, [a, b], [spent, advice]);
  let r = await call('studio_reply', { text: 'Your storyboard is ready, say looks good.' }); assert.ok(r.err && /studio_review_draft/.test(r.text), r.text);
  r = await call('studio_review_draft'); assert.ok(!r.err, r.text); assert.equal(r.j.toLookAt, 2); assert.equal(r.j.sheets.length, 1); assert.ok(existsSync(r.j.sheets[0].file)); assert.deepEqual(r.j.findings.map(f => [f.check, !!f.mustFix]), [['letters on letters', true], ['blob', false]]);
  const look = r.j.look; r = await call('studio_review_draft', { look: look + 7, saw: ['two stills with the same title on them'] }); assert.match(r.j.refused, /nothing was marked/); assert.equal(r.j.toLookAt, 2);
  r = await call('studio_review_draft', { look, saw: ['ok'] }); assert.ok(r.err && /say what that sheet shows/.test(r.text), r.text);
  r = await call('studio_review_draft', { look, saw: ['both stills show "spent years" in one heap over the person'], keep: [{ check: 'blob', why: 'the heavy weight is the font they picked' }] }); assert.ok(!r.err && !r.j.done, r.text); assert.deepEqual(r.j.findings.map(f => f.check), ['letters on letters']);
  r = await call('studio_review_draft', { keep: [{ n: [1], why: 'it looks fine to me as it is' }] }); assert.ok(r.err && /cannot be kept/.test(r.text), r.text);
  r = await call('studio_reply', { text: 'It is ready.' }); assert.ok(r.err, 'a fault that must be fixed is still there');
  // they write meanwhile: the answer goes, and says how it stands
  await req('/api/chat', { text: 'how is it going?' }); const m = state().chat.filter(x => x.role === 'user').pop().id;
  r = await call('studio_reply', { text: 'I am fixing two words that lie on each other.', replyTo: m }); assert.ok(!r.err, r.text); assert.match(said(), /this draft is not looked over yet/);

  // no agent here: nobody will look, so their card does not wait for one
  const P = join(STATE, 'agent.json'), here = JSON.parse(readFileSync(P, 'utf8')), hard = () => pictures([a, b], [advice]);
  hard(); writeFileSync(P, JSON.stringify({ ...here, lastSeen: Date.now() - 10 * 60e3 })); r = await req('/api/storyboard/inbox-card'); assert.equal(r.status, 200, JSON.stringify(r.j)); writeFileSync(P, JSON.stringify({ ...here, lastSeen: Date.now() })); pictures([a, b], [spent, advice]);

  // fixed in the next draft: only the still that changed is shown, and what was kept stays kept
  await req('/api/chat', { text: 'show me the storyboard when it is ready' }); const there = () => state().chat.filter(m => /^Your storyboard is ready on the right/.test(m.text)).length;
  draft(2, [a, c], [advice]); r = await call('studio_reply', { text: 'Fixed.' }); assert.ok(r.err, 'a new draft is looked at again');
  r = await req('/api/storyboard/inbox-card'); assert.equal(r.status, 409, JSON.stringify(r.j)); assert.match(r.j.error, /studio_review_draft/);
  r = await call('studio_review_draft'); assert.equal(r.j.toLookAt, 1, r.text); assert.deepEqual(r.j.findings, []);
  r = await call('studio_review_draft', { look: r.j.look, saw: ['the title stands clear of the person, in two lines'] }); assert.equal(r.j.done, true, r.text); assert.equal(r.j.kept.length, 1);
  assert.equal(there(), 1, 'they asked to see it: Studio says it is there once the look is over'); r = await call('studio_review_draft'); assert.equal(r.j.done, true); assert.equal(there(), 1, 'and says it once');
  r = await req('/api/storyboard/inbox-card'); assert.equal(r.status, 200, JSON.stringify(r.j));
  r = await call('studio_reply', { text: 'Your storyboard is ready.' }); assert.ok(!r.err, r.text); assert.doesNotMatch(said(), /Studio: /);

  // on its way to the next draft it may say what it is doing
  draft(7, [a, b], [spent]); r = await call('studio_reply', { text: 'Moving two words.' }); assert.ok(r.err); writeFileSync(join(JD, 'card-edits.json'), '{}'); utimesSync(join(JD, 'card-edits.json'), new Date(), new Date(Date.now() + 2000));
  r = await call('studio_reply', { text: 'Moving two words, then I draft again.' }); assert.ok(!r.err, r.text); r = await req('/api/storyboard/inbox-card'); assert.equal(r.status, 409, 'still nothing to sign'); rmSync(join(JD, 'card-edits.json'));

  // they sign the board off on the page before the agent has looked: they have seen it, so it may speak
  draft(8, [a, b], []); const v = (await req('/api/storyboard')).j; r = await req('/api/storyboard/ready', { n: 1, ready: true, revision: v.cards[0].revision }); assert.equal(r.status, 200, JSON.stringify(r.j)); assert.equal(r.j.signoff.allReady, true);
  r = await call('studio_reply', { text: 'Rendering it now.' }); assert.ok(!r.err, r.text);
  // the render writes into the build: it is the draft they signed all the same
  writeFileSync(join(BUILD, 'captions.js'), readFileSync(join(BUILD, 'captions.js'), 'utf8') + '// laid out again\n'); r = await call('studio_reply', { text: 'Still rendering.' }); assert.ok(!r.err, r.text); assert.doesNotMatch(said(), /looked this draft over|not looked over/);

  // a cut with no reason in the plan: the person's board waits for it, the agent sees its stills all the same, with that as one more thing to put right
  const CUT = join(BUILD, 'cut.json'), one = readFileSync(CUT, 'utf8'); writeFileSync(CUT, JSON.stringify({ segs: [{ file: 'x.mp4', in: 0, out: 3 }, { file: 'x.mp4', in: 3, out: 6, transition: 'cut' }] })); draft(9, [a, still(5, 'yellow')], []);
  r = await req('/api/storyboard'); assert.equal(r.j.ready, false); assert.match(r.j.why, /add a placement for transition "cut" at 3 s/);
  r = await call('studio_review_draft'); assert.ok(!r.err, r.text); assert.ok(r.j.sheets.length, 'its stills are there'); const credit = r.j.findings.find(f => f.check === 'credits'); assert.ok(credit && credit.mustFix); assert.match(credit.what, /^1 things you drew have no reason in the plan: beat 1, transition "cut" at 3 s$/);
  r = await call('studio_review_draft', { look: r.j.look, saw: ['a yellow still with the title on it, nothing wrong in it'] }); assert.ok(!r.j.done, r.text); r = await call('studio_reply', { text: 'It is ready.' }); assert.ok(r.err);
  const why = { skill: 'video-ai-skills/designing-with-type/SKILL.md', source: 'transition:cut', why: 'The second half of the line starts here.' }; r = await req('/api/beat-plan', { beats: [{ n: 1, ...why, placements: [{ kind: 'transition', id: 'cut', at: 3, ...why }] }] }); assert.equal(r.status, 200, JSON.stringify(r.j).slice(0, 300));
  r = await call('studio_review_draft'); assert.equal(r.j.done, true, r.text); writeFileSync(CUT, one);

  // a fault it cannot fix does not keep the person waiting for ever, and nobody is asked to sign it
  for (let k = 3; k < 7; k++) draft(k, [a, c], [spent]);
  r = await call('studio_review_draft'); assert.ok(r.j.done && /Tell the person what is still wrong/.test(r.j.next), r.text);
  r = await call('studio_reply', { text: 'I could not get two words apart.' }); assert.ok(!r.err, r.text); assert.match(said(), /still wrong on this draft: the letters of "spent years"/);
  r = await req('/api/storyboard/inbox-card'); assert.equal(r.status, 409); assert.match(r.j.error, /spent years/);
  // stills that are still being drawn are not stills that could not be made: the look says wait, and nothing is written down about the draft. 113 stills took longer
  // than the four minutes this tool waits: it said they could not be made, and the next call gave the open sheets of the draft before
  { const LOOK = await import('../kit/studio/draft-look.mjs'), file = join(JD, 'review', 'draft-look.json'), CAPS = join(BUILD, 'captions.js'), was = readFileSync(CAPS, 'utf8'), s = { job: JOB, chat: [] }, board = status => ({ cards: [], previews: { status } });
    const keep = readFileSync(file, 'utf8'); writeFileSync(file, JSON.stringify({ ...JSON.parse(keep), open: { look: 9, sheets: [{ file: 'old.jpg', cards: [1], stills: ['x'] }] } })); writeFileSync(CAPS, was + '// another draft\n'); const before = readFileSync(file, 'utf8');
    const w = await LOOK.look(s, board('building')); assert.ok(w.wait && !w.cannot, JSON.stringify(w)); assert.equal(readFileSync(file, 'utf8'), before, 'nothing is written down while they are drawn');
    const no = await LOOK.look(s, board('failed')); assert.match(no.cannot, /could not be made/); // and when they really failed, and come after all, the draft is looked at from the start
    pictures([a, still(77, 'orange')], []); const r2 = await LOOK.look(s, board('ready')); assert.ok(r2.sheets && !r2.sheets.some(x => x.file === 'old.jpg'), JSON.stringify(r2).slice(0, 300)); assert.ok(!JSON.parse(readFileSync(file, 'utf8')).cannot);
    writeFileSync(CAPS, was); writeFileSync(file, keep); }
  // pictures that could not be made: the person reads what that means, then what stopped it
  const seen = join(JD, 'review', 'draft-look.json'); writeFileSync(seen, JSON.stringify({ ...JSON.parse(readFileSync(seen, 'utf8')), done: false, stuck: null, cannot: 'the sheets need Python with Pillow' }));
  r = await call('studio_reply', { text: 'The draft is there.' }); assert.ok(!r.err, r.text); assert.match(said(), /nobody looked this draft over, because its pictures could not be made\. What stopped it: the sheets need Python with Pillow\./);
});
