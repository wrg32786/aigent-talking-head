// The B-roll step's shot list (kit/studio/shots.mjs, kit/studio/web/src/ShotRow.jsx, POST /api/broll/shot):
// a removed shot stays removed when a new draft numbers the spots again (it is kept by time), Swap offers the clip
// that was on before and the plan's other picks with their source and license, and the rows have Swap and Remove,
// Put back on a removed one, no "Use it" and no terminal text.
import assert from 'assert';
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const SH = await import('../kit/studio/shots.mjs');
let n = 0; const ok = async (m, f) => { await f(); n++; console.log('ok ' + m); };

await ok('a removed shot is found again by its time after the spots are numbered again', () => {
  const j = { removed: [{ start: 4.2, end: 6.8, clip: 'c1' }] };
  assert.ok(SH.removedAt(j, { n: 3, start: 4.2, end: 6.8 }));
  assert.ok(SH.removedAt(j, { n: 5, start: 4.0, end: 7.0 }), 'a re-draft moved it a little and renumbered it');
  assert.strictEqual(SH.removedAt(j, { n: 3, start: 9, end: 11 }), null, 'another shot is not removed');
  assert.strictEqual(SH.removedAt({}, { start: 1, end: 2 }), null);
});

await ok('a pacing change moves every shot: the removed one is found by its words, and the shot now at its old time is not removed', () => {
  const j = { removed: [{ start: 4.2, end: 6.8, line: 'I tried every app.' }] };
  assert.ok(SH.removedAt(j, { n: 2, start: 2.6, end: 5.2 }, 'I tried every app.'), 'the same line, 1.6 s earlier');
  assert.strictEqual(SH.removedAt(j, { n: 3, start: 5.4, end: 6.8 }, 'Then I found one prompt.'), null, 'another line at the old time');
  assert.deepStrictEqual(SH.putBack(j, { start: 2.6, end: 5.2 }, 'I tried every app.'), []);
  assert.ok(SH.removedAt(j, { start: 4.2, end: 6.8 }), 'no words: by time');
});

await ok('new footage starts with no removed shots: the times they were kept by belong to the old take', async () => {
  const C = await import('../kit/studio/core.mjs'), s = { job: 'j', broll: { j: { slots: { 1: { clip: 'a' } }, removed: [{ start: 4, end: 6, was: null }] } } };
  C.clearBrollTimeline(s); assert.deepStrictEqual(s.broll.j.removed, []);
});

await ok('Swap choices: the clip that was on first, then the plan\'s other picks, three at most, never the clip that is on', () => {
  const byId = { a: { id: 'a', name: 'Lake photo', source: 'commons', kind: 'image', license: { name: 'CC BY 4.0' }, author: { name: 'Jane' } }, card: { id: 'card', name: 'Key words', source: 'agent' } };
  const rs = { alt: [{ type: 'list', card: { kind: 'list', items: ['a', 'b'] } }, { type: 'icon', card: { kind: 'icon', icon: 'x' } }, { type: 'counter', card: { kind: 'counter', to: 3 } }] };
  const alts = SH.altOf({ clip: 'a', alt: ['card'] }, rs, byId, c => c.kind + ' card');
  assert.strictEqual(alts.length, 3); assert.strictEqual(alts[0].clip, 'card'); assert.strictEqual(alts[1].type, 'List'); assert.ok(!alts.some(x => x.clip === 'a'));
  assert.strictEqual(SH.srcLine(byId.a), 'Wikimedia Commons, CC BY 4.0, by Jane'); assert.strictEqual(SH.srcLine(byId.card), null);
  assert.deepStrictEqual(SH.keepAlt({ clip: 'a', alt: ['card'] }, 'card'), ['a'], 'after a swap the old clip is the first way back');
});

await ok('badges: a library find says Photo or Stock clip, a made card says its kind, your own clip says so', () => {
  assert.strictEqual(SH.typeLabel({ type: 'counter' }, { source: 'agent' }), 'Counter');
  assert.strictEqual(SH.typeLabel({ type: 'kinetic' }, { source: 'openverse', kind: 'image' }), 'Photo');
  assert.strictEqual(SH.typeLabel({ type: 'clip' }, { source: 'pexels', kind: 'video' }), 'Stock clip');
  assert.strictEqual(SH.typeLabel({ type: 'clip' }, { source: 'upload', kind: 'video' }), 'Your clip');
});

await ok('the rows: Swap and Remove on every shot, Put back on a removed one, labelled buttons, no "Use it"', () => {
  const src = readFileSync(join(ROOT, 'kit', 'studio', 'web', 'src', 'ShotRow.jsx'), 'utf8');
  for (const l of ['label="Swap"', 'label="Remove"', 'label="Put back"', 'label="Something else"']) assert.ok(src.includes(l), l);
  assert.ok(!/Use it/.test(src), 'nothing on the default path says Use it');
  assert.strictEqual((src.match(/<Button /g) || []).length, (src.match(/<Button [^>]*(label=)/g) || []).length, 'every button has a label');
  assert.ok(/aria-label=\{`Remove the shot/.test(src) && /aria-label=\{`Swap the shot/.test(src), 'buttons say which shot they act on');
});

await ok('no terminal text in the shot list, in the source or the built page', () => {
  const src = readFileSync(join(ROOT, 'kit', 'studio', 'web', 'src', 'ShotRow.jsx'), 'utf8'), strings = src.match(/(['"`])(?:(?!\1).)*\1|>[^<{}]+</g) || [];
  for (const s of strings) assert.ok(!/\bnpm |\bnode |\$ /.test(s), 'terminal text: ' + s);
  const app = readFileSync(join(ROOT, 'kit', 'studio', 'public', 'assets', 'app.js'), 'utf8'), i = app.indexOf('We added');
  assert.ok(i >= 0, 'the built page has the shot list'); const near = app.slice(Math.max(0, i - 3000), i + 3000);
  assert.ok(!/["'`](?:npm|node) [a-z]/.test(near), 'no command near the shot list in the bundle');
});


// ---------- the routes, on a real server: a drafted job whose plan has two shots from the B-roll plan ----------
// The cards are pictures with a slow move (ffmpeg, no Chrome), so this runs anywhere ffmpeg does. No network.
const { spawn, spawnSync, execFileSync } = await import('child_process');
const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = await import('fs');
const { tmpdir } = await import('os');
if (spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status !== 0) console.log('skip the shot routes (needs ffmpeg)');
else {
  const STATE = mkdtempSync(join(tmpdir(), 'broll-shots-')), JOB = 'broll-shots-' + process.pid, build = join(ROOT, 'jobs', JOB, 'build'); mkdirSync(build, { recursive: true });
  const pic = (name, src) => { const f = join(STATE, name); execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', `${src}=size=360x640:rate=1:duration=1`, '-frames:v', '1', f]); return f; };
  const A = pic('a.jpg', 'testsrc'), B2 = pic('b.jpg', 'testsrc2'), C3 = pic('c.jpg', 'smptebars');
  const LINES = ['Editing ate my weekends.', 'I tried every app.', 'Then I found one prompt.', 'It plans the whole edit.', 'Leads went up 40 percent.', 'In three months.'];
  const flips = LINES.map((l, k) => ({ start: +(k * 2 + 0.1).toFixed(2), end: +(k * 2 + 1.8).toFixed(2), text: l }));
  const slot = (n, start, end, file, alt = []) => ({ n, kind: 'full', layout: 'cutaway', type: 'still', cls: 'number', start, end, why: 'It shows what you say here.', fill: { card: { kind: 'still', file, seconds: 2 }, clip: null, query: null, kind: null, offline: null }, alt });
  const plan = sl => writeFileSync(join(build, 'plan.json'), JSON.stringify({ version: 1, mode: 'brain', brain: { type: 'educational', energy: 'standard' }, broll: sl }));
  writeFileSync(join(build, 'cut.json'), JSON.stringify({ segs: [{ file: 'x.mp4', in: 0, out: 12 }] }));
  writeFileSync(join(build, 'captions.js'), 'window.CAPTIONS = ' + JSON.stringify({ flips }) + ';\n');
  plan([slot(1, 2.2, 3.8, A, [{ type: 'still', card: { kind: 'still', file: B2, move: 'pull', seconds: 2 } }]), slot(2, 8.2, 9.8, C3)]);
  const env = { ...process.env, CI: '1', STUDIO_DIR: STATE, STUDIO_BROLL_LIBRARY: join(STATE, 'lib'), STUDIO_CHAT: '', STUDIO_AGENT_CLIENT: '', CHROME_PATH: join(STATE, 'no-chrome'), PEXELS_API_KEY: '', PIXABAY_API_KEY: '', STUDIO_BROLL_AUTO: '', STUDIO_OFFLINE: '1' };
  const srv = spawn(process.execPath, [join(ROOT, 'kit', 'studio', 'server.mjs'), '--port', '0', '--no-open'], { cwd: ROOT, env });
  let out = ''; const url = await new Promise((yes, no) => { srv.stdout.on('data', d => { out += d; const m = out.match(/Studio: (http:\/\/127\.0\.0\.1:\d+)/); if (m) yes(m[1]); }); srv.stderr.on('data', d => { out += d; }); srv.on('close', c => no(new Error('server exited ' + c + ': ' + out))); });
  const req = async (path, body) => { const r = await fetch(url + path, { method: body !== undefined ? 'POST' : 'GET', headers: body !== undefined ? { 'content-type': 'application/json' } : {}, body: body !== undefined ? JSON.stringify(body) : undefined }); const text = await r.text(); let j = {}; try { j = JSON.parse(text); } catch {} return { status: r.status, j, text }; };
  const shots = async () => (await req('/api/broll')).j.shots.sort((a, b) => a.start - b.start);
  try {
    await req('/api/state', { job: JOB });
    let first;
    await ok('the view lists every shot the plan placed, each with its clip, words, badge, why and choices', async () => {
      const sg = await req('/api/broll/suggest', { all: true, fill: true }); assert.strictEqual(sg.status, 200, sg.text);
      const sh = await shots(); assert.strictEqual(sh.length, 2, sg.text.slice(0, 400)); first = sh[0];
      for (const x of sh) { assert.ok(x.clip && x.clip.id, 'placed, nothing waits for a yes'); assert.strictEqual(x.removed, false); for (const k of ['n', 'start', 'end', 'line', 'type', 'layout', 'takeover', 'why', 'src', 'alt', 'removed']) assert.ok(k in x, k); }
      assert.strictEqual(first.type, 'Picture'); assert.strictEqual(first.line, 'I tried every app.'); assert.strictEqual(first.alt.length, 1); assert.ok(first.alt[0].card);
      const v = (await req('/api/broll')).j; assert.strictEqual(v.energy, 'standard'); assert.ok(/B-roll in /.test(v.credits), 'the credits preview'); assert.ok(!v.beats.some(b => b.idea), 'no idea waits');
    });
    await ok('Remove takes the shot off and keeps it removed: Suggest again does not put it back, and it is not a slot that needs a clip', async () => {
      const r = await req('/api/broll/shot', { n: first.n, action: 'remove' }); assert.strictEqual(r.status, 200, r.text);
      let a = (await shots())[0]; assert.strictEqual(a.removed, true); assert.strictEqual(a.clip, null);
      const sg = await req('/api/broll/suggest', { all: true, fill: true }); a = sg.j.broll.shots.find(x => x.n === first.n);
      assert.strictEqual(a.removed, true); assert.strictEqual(a.clip, null); const bt = sg.j.broll.beats.find(b => b.n === first.n); assert.ok(!bt.slot && !bt.idea && !bt.need);
    });
    await ok('a new draft that moves the shot a little and numbers the slots again keeps it removed (by time)', async () => {
      plan([slot(4, 2.3, 3.9, A, [{ type: 'still', card: { kind: 'still', file: B2, move: 'pull', seconds: 2 } }]), slot(7, 8.2, 9.8, C3)]);
      const sg = await req('/api/broll/suggest', { all: true, fill: true }), sh = sg.j.broll.shots.sort((a, b) => a.start - b.start);
      assert.deepStrictEqual(sh.map(x => [x.removed, !!x.clip]), [[true, false], [false, true]]);
    });
    await ok('Put back brings the same clip back, and the shot is no longer removed', async () => {
      const r = await req('/api/broll/shot', { n: first.n, action: 'restore' }); assert.strictEqual(r.status, 200, r.text);
      const a = (await shots())[0]; assert.strictEqual(a.removed, false); assert.strictEqual(a.clip.id, first.clip.id);
    });
    await ok('Swap puts the other choice on, offers the old clip as the way back, and swapping back makes no new card', async () => {
      const r = await req('/api/broll/shot', { n: first.n, action: 'swap', alt: 0 }); assert.strictEqual(r.status, 200, r.text);
      const a = (await shots())[0]; assert.notStrictEqual(a.clip.id, first.clip.id); assert.strictEqual(a.alt[0].clip, first.clip.id, 'the old clip is the first choice');
      const count = (await req('/api/broll')).j.library.count;
      const r2 = await req('/api/broll/shot', { n: first.n, action: 'swap', alt: 0 }); assert.strictEqual(r2.status, 200, r2.text);
      const b = (await shots())[0]; assert.strictEqual(b.clip.id, first.clip.id); assert.strictEqual(b.alt[0].clip, a.clip.id); assert.strictEqual(b.alt.length, 1, 'the card already made is not offered twice');
      assert.strictEqual((await req('/api/broll')).j.library.count, count);
    });
    await ok('Remove in the spot panel on a plan shot is the same removal; your own clip on that spot ends it', async () => {
      const r = await req('/api/broll/slot', { beat: first.n, clear: true }); assert.strictEqual(r.status, 200, r.text);
      assert.strictEqual((await shots())[0].removed, true);
      const r2 = await req('/api/broll/slot', { beat: first.n, clip: first.clip.id }); assert.strictEqual(r2.status, 200, r2.text);
      const a = (await shots())[0]; assert.strictEqual(a.removed, false); assert.strictEqual(a.clip.id, first.clip.id);
    });
    await ok('Remove after Clear all, then Undo: the removed shot stays off, and Put back brings the same clip', async () => {
      assert.strictEqual((await req('/api/broll/clear', {})).status, 200);
      assert.strictEqual((await req('/api/broll/shot', { n: first.n, action: 'remove' })).status, 200);
      assert.strictEqual((await req('/api/broll/clear', { undo: true })).status, 200);
      const sh = await shots(); assert.deepStrictEqual(sh.map(x => [x.removed, !!x.clip]), [[true, false], [false, true]]);
      assert.strictEqual((await req('/api/broll/shot', { n: first.n, action: 'restore' })).status, 200);
      const a = (await shots())[0]; assert.strictEqual(a.removed, false); assert.strictEqual(a.clip.id, first.clip.id);
    });
    await ok('the route refuses a spot that is not a plan shot, a choice that is not there and an unknown action', async () => {
      const free = (await req('/api/broll')).j.beats.find(b => !(b.ref && b.ref.slot));
      assert.strictEqual((await req('/api/broll/shot', { n: free.n, action: 'remove' })).status, 400);
      assert.strictEqual((await req('/api/broll/shot', { n: first.n, action: 'swap', alt: 9 })).status, 400);
      assert.strictEqual((await req('/api/broll/shot', { n: first.n, action: 'swap', alt: null })).status, 400);
      assert.strictEqual((await req('/api/broll/shot', { n: first.n, action: 'hide' })).status, 400);
    });
  } finally { srv.kill(); rmSync(STATE, { recursive: true, force: true }); rmSync(join(ROOT, 'jobs', JOB), { recursive: true, force: true }); }
}

console.log(`broll-shots: ${n} ok`);
