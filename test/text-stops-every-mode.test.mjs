import {authorFixtureBoard} from '../tests/fixtures/approve-board.mjs';
import {asCurrentDraft} from '../tests/fixtures/current-draft.mjs';
// Words that lie on words, or stand in the wrong order, stop the sign-off, the Inbox card and the render in the ai-first mode too. A real ad draft had
// six words on others and one line in the wrong order; the checks found all seven, and the person was asked to sign it. The flags here are its own.
// Run: node --test test/text-stops-every-mode.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), TC = createRequire(import.meta.url)('../kit/text-check.cjs');
const flag = (check, at, end, words, what) => ({ check, at, end, words, what, fix: 'Move one of them.', start: at });
const FOUND = [['spent', 'years', 16.83, 18.25], ['business', 'problem', 25.5, 26.83], ['the', 'one', 52.21, 52.92], ['into', 'edge', 57.04, 57.38], ['so', 'join', 66.96, 67.88], ['Mike', 'answer', 73.29, 74.42]]
  .map(([a, b, at, end]) => flag('letters on letters', at, end, [a, b], `the letters of "${a} ${b}" lie on each other, so nobody can read them`));

test('textcheck.json and textflags.json give one answer to "does text lie on text"', () => {
  const clean = { frames: 2287, together: 22, clashFrames: 0, pairs: [], moved: [], clashes: [] };
  const tc = TC.into(clean, [...FOUND, flag('head', 3.88, 4.63, ['AI'], 'behind the head')], 24);
  assert.deepEqual(tc.pairs.map(p => [p.a, p.b]), FOUND.map(f => f.words)); assert.equal(tc.clashes.length, 6); assert.ok(tc.clashFrames > 100, String(tc.clashFrames));
  assert.equal(clean.clashFrames, 0, 'what it was given is not changed');
  assert.deepEqual(TC.into(tc, FOUND, 24), tc, 'written twice, counted once');
  assert.equal(TC.into(clean, [flag('word order', 91, 91.8, ['see', 'I\'ll'], 'x')], 24), clean, 'a wrong order is no overlap');
  const has = { ...clean, clashFrames: 3, clashes: [{ t: 17, a: 'spent', b: 'years', kinds: ['title', 'title'], px: 90 }], pairs: [{ a: 'spent', b: 'years', frames: 3 }] };
  assert.equal(TC.into(has, FOUND.slice(0, 1), 24), has, 'one it found by itself is not listed again');
});

test('ai-first: no sign-off, no Inbox card and no render while words lie on words; other findings are named on the card and stop nothing', async () => {
  const STATE = mkdtempSync(join(tmpdir(), 'text-stops-')), JOB = 'text-stops-' + process.pid, JD = join(ROOT, 'jobs', JOB), BUILD = join(JD, 'build');
  mkdirSync(join(BUILD, 'storyboard'), { recursive: true });
  writeFileSync(join(BUILD, 'words.json'), JSON.stringify({ 'x.mp4': [[0, 0.4, 'hello'], [0.4, 1, 'there']] }));
  writeFileSync(join(BUILD, 'cut.json'), JSON.stringify({ segs: [{ file: 'x.mp4', in: 0, out: 6 }] }));
  writeFileSync(join(BUILD, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ flips: [{ start: 0.2, end: 1.5, text: 'hello there', mode: 0 }] }) + ';\n');
  const env = { ...process.env, CI: '1', STUDIO_DIR: STATE, STUDIO_CHAT: '', ANTHROPIC_API_KEY: '', OPENAI_API_KEY: '', STUDIO_CLOUD: 'off', STUDIO_REEL: 'tests/fixtures/fake-reel.mjs', STUDIO_TX: 'tests/fixtures/fake-tx.mjs', CHROME_PATH: join(STATE, 'no-chrome') };
  delete env.STUDIO_MODE; delete env.STUDIO_PREVIEWS;
  const srv = spawn(process.execPath, [join(ROOT, 'kit', 'studio', 'server.mjs'), '--port', '0', '--no-open'], { cwd: ROOT, env });
  try {
    const url = await new Promise((ok, bad) => { let out = ''; srv.stdout.on('data', d => { out += d; const m = out.match(/Studio: (http:\/\/127\.0\.0\.1:\d+)/); if (m) ok(m[1]); }); srv.stderr.on('data', d => { out += d; }); srv.on('close', c => bad(new Error('studio exited ' + c + '\n' + out))); setTimeout(() => bad(new Error('no Studio line\n' + out)), 30000).unref(); });
    const req = async (p, body) => { const r = await fetch(url + p, { method: body !== undefined ? 'POST' : 'GET', headers: body !== undefined ? { 'content-type': 'application/json' } : {}, body: body !== undefined ? JSON.stringify(body) : undefined }); let j = {}; try { j = await r.json(); } catch {} return { status: r.status, j }; };
    await req('/api/state', { job: JOB });
    await authorFixtureBoard(url, env);
    await asCurrentDraft(async p => (await req(p)).j, ROOT, STATE, JOB);
    const { sigOf } = await import('../kit/studio/board-preview.mjs');
    // the agent has looked this draft over (test/draft-look.test.mjs has that gate)
    const pictures = flags => { mkdirSync(join(JD, 'review'), { recursive: true }); writeFileSync(join(JD, 'review', 'draft-look.json'), JSON.stringify({ sig: sigOf(BUILD), done: true })); writeFileSync(join(BUILD, 'storyboard', 'previews.json'), JSON.stringify({ sig: sigOf(BUILD), shots: [{ n: 1, t: 0.5, file: join(ROOT, 'showcase', 'source', 'presenter.jpg') }] })); writeFileSync(join(BUILD, 'storyboard', 'textflags.json'), JSON.stringify({ flags })); };
    const spent = flag('letters on letters', 0.3, 1.2, ['spent', 'years'], FOUND[0].what), order = flag('word order', 0.5, 1.1, ['see', 'I\'ll'], 'it reads "see I\'ll", and "I\'ll see" is what is said'), advice = flag('head', 0.4, 1, ['AI'], 'the short word "AI" is behind the head');
    const said = async text => { await req('/api/chat', { text }); return JSON.parse(readFileSync(join(STATE, 'state.json'), 'utf8')).chat.filter(x => x.role === 'user').pop().id; };
    const board = async () => (await req('/api/storyboard')).j, sign = async n => { const b = await board(); return req('/api/storyboard/ready', { n, ready: true, revision: b.cards[0].revision }); };

    for (const [f, words] of [[spent, /spent years/], [order, /see I'll/]]) {
      pictures([f, advice]); const b = await board(); assert.equal(b.ready, true, JSON.stringify(b).slice(0, 300));
      assert.equal(b.signoff.allReady, false); assert.match(b.signoff.fixFirst, words); assert.doesNotMatch(b.signoff.fixFirst, /behind the head/, 'only what stops it is asked for');
      let r = await sign(1); assert.equal(r.status, 409, 'the checkbox: ' + JSON.stringify(r.j)); assert.match(r.j.error, words);
      r = await req('/api/storyboard/approve', { message: await said('looks good'), cards: 'all' }); assert.equal(r.status, 409, 'the chat: ' + JSON.stringify(r.j)); assert.match(r.j.error, words);
      r = await req('/api/storyboard/inbox-card'); assert.equal(r.status, 409, 'the Inbox card: ' + JSON.stringify(r.j)); assert.match(r.j.error, words);
      r = await req('/api/render', {}); assert.equal(r.status, 409, 'the render: ' + JSON.stringify(r.j)); assert.match(r.j.error, words);
    }

    pictures([advice]);
    let r = await req('/api/storyboard/inbox-card'); assert.equal(r.status, 200, JSON.stringify(r.j)); assert.match(r.j.ctx, /found one thing to look at\. 0:00\.4: the short word "AI" is behind the head/);
    r = await sign(1); assert.equal(r.status, 200, JSON.stringify(r.j)); assert.equal(r.j.signoff.allReady, true, JSON.stringify(r.j));
    pictures([]); assert.equal((await req('/api/storyboard/inbox-card')).j.ctx, 'Studio\'s checks found nothing wrong.');

    // signed while it was clean, and then the same draft gets a flag: the old sign-off does not carry it
    pictures([spent]); assert.equal((await board()).signoff.allReady, false);
    // the person saw it and wants it like that: only they can say so
    r = await req('/api/storyboard/approve', { message: await said('keep it like that, looks good'), cards: 'all', textOk: true }); assert.equal(r.status, 200, JSON.stringify(r.j)); assert.equal(r.j.signoff.allReady, true);
  } finally { try { srv.kill('SIGKILL'); } catch {} rmSync(STATE, { recursive: true, force: true }); rmSync(JD, { recursive: true, force: true }); }
});

test('a board whose words are not checked yet is not ready, in any mode; where the check cannot run, the person\'s own look decides', async () => {
  const was = process.env.STUDIO_MODE, root = mkdtempSync(join(tmpdir(), 'unchecked-')), SBR = await import('../kit/studio/sb-ready.mjs'); mkdirSync(join(root, 'jobs', 'a'), { recursive: true });
  try {
    for (const mode of [undefined, 'gated']) {
      if (mode) process.env.STUDIO_MODE = mode; else delete process.env.STUDIO_MODE;
      const card = { n: 1, start: 0, end: 2, said: 'a', problems: [] }, gate = mode ? (process.env.STUDIO_TX_SIGNOFF = '1') : null; SBR.setReady(root, 'a', card, true);
      assert.equal(SBR.status(root, 'a', [card])[0].ready, true);
      assert.match(SBR.status(root, 'a', [{ ...card, unchecked: { why: 'its text is still being checked' } }])[0].why, /still being checked/, mode || 'ai-first');
      assert.equal(SBR.status(root, 'a', [{ ...card, unchecked: { why: 'no Chrome', failed: true } }])[0].ready, true, 'it cannot run here');
      if (gate) delete process.env.STUDIO_TX_SIGNOFF;
    }
    // and the board says so on its cards (it was inside a comment from 12-05 on, so no card ever had it)
    const src = readFileSync(join(ROOT, 'kit/studio/storyboard.mjs'), 'utf8').split('\n').find(l => l.includes('problems: SBR.marked(')); assert.ok(src.indexOf('unchecked ? { unchecked }') < (src.indexOf('//') + 1 || Infinity), src.slice(-200));
  } finally { if (was === undefined) delete process.env.STUDIO_MODE; else process.env.STUDIO_MODE = was; rmSync(root, { recursive: true, force: true }); }
});
