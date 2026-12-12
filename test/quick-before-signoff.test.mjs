import {authorFixtureBoard} from '../tests/fixtures/approve-board.mjs';
import {asCurrentDraft} from '../tests/fixtures/current-draft.mjs';
// A Quick render is there to look at, so it starts before the person has checked every storyboard card; only Render waits for
// the approved board (Will 12-12 12:44 PT, STUD-1848: "why is the take 2 video not in studio for me to watch?").
// A throwaway Studio with a seeded draft and a board written through its real MCP tools, as test/card-pins-server.test.mjs does.
// Run: node --test test/quick-before-signoff.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
test('Quick render starts with storyboard cards still unchecked; Render still waits for them', async () => {
  const STATE = mkdtempSync(join(tmpdir(), 'quick-signoff-')), JOB = 'quick-signoff-' + process.pid, JD = join(ROOT, 'jobs', JOB), BUILD = join(JD, 'build');
  mkdirSync(BUILD, { recursive: true });
  writeFileSync(join(BUILD, 'words.json'), JSON.stringify({'x.mp4': [[0,0.4,'hello'],[0.4,1,'there']]}));
  writeFileSync(join(BUILD, 'cut.json'), JSON.stringify({ segs: [{ file: 'x.mp4', in: 0, out: 6 }] }));
  writeFileSync(join(BUILD, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ flips: [{ start: 0.2, end: 1.5, text: 'hello there', mode: 0 }] }) + ';\n');
  const env = { ...process.env, CI: '1', STUDIO_DIR: STATE, STUDIO_CHAT: '', ANTHROPIC_API_KEY: '', OPENAI_API_KEY: '', STUDIO_CLOUD: 'off', STUDIO_REEL: 'tests/fixtures/fake-reel.mjs', STUDIO_TX: 'tests/fixtures/fake-tx.mjs', CHROME_PATH: join(STATE, 'no-chrome') };
  delete env.STUDIO_MODE;
  const srv = spawn(process.execPath, [join(ROOT, 'kit', 'studio', 'server.mjs'), '--port', '0', '--no-open'], { cwd: ROOT, env });
  try {
    const url = await new Promise((ok, bad) => { let out = ''; srv.stdout.on('data', d => { out += d; const m = out.match(/Studio: (http:\/\/127\.0\.0\.1:\d+)/); if (m) ok(m[1]); }); srv.stderr.on('data', d => { out += d; }); srv.on('close', c => bad(new Error('studio exited ' + c + '\n' + out))); setTimeout(() => bad(new Error('no Studio line\n' + out)), 30000); });
    const req = async (p, body) => { const r = await fetch(url + p, { method: body !== undefined ? 'POST' : 'GET', headers: body !== undefined ? { 'content-type': 'application/json' } : {}, body: body !== undefined ? JSON.stringify(body) : undefined }); let j = {}; try { j = await r.json(); } catch {} return { status: r.status, j }; };
    await req('/api/state', { job: JOB });
    await authorFixtureBoard(url, env);
    await asCurrentDraft(async p => (await req(p)).j, ROOT, STATE, JOB);
    // its stills, as a draft opened from disk has them (test/card-pins-server.test.mjs)
    const {sigOf} = await import('../kit/studio/board-preview.mjs');
    mkdirSync(join(BUILD, 'storyboard'), { recursive: true });
    writeFileSync(join(BUILD, 'storyboard', 'previews.json'), JSON.stringify({ sig: sigOf(BUILD), shots: [{ n: 1, t: 0.5, file: join(ROOT, 'showcase', 'source', 'presenter.jpg') }] }));
    const b = (await req('/api/storyboard')).j;
    assert.equal(b.ready, true, JSON.stringify(b).slice(0, 300)); assert.equal(b.signoff.gate, true, 'the storyboard sign-off is on'); assert.equal(b.signoff.allReady, false, 'no card is checked');

    const r = await req('/api/render', {}); assert.equal(r.status, 409, 'Render waits for the approved board: ' + JSON.stringify(r.j).slice(0, 300));
    const q = await req('/api/quick', {}); assert.equal(q.status, 202, 'Quick render starts without the sign-off: ' + JSON.stringify(q.j).slice(0, 300));
    assert.equal(((await req('/api/state')).j.task || {}).kind, 'quick render');
  } finally { try { srv.kill('SIGKILL'); } catch {} rmSync(STATE, { recursive: true, force: true }); rmSync(JD, { recursive: true, force: true }); }
});
