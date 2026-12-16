// A whole render in the cloud (kit/cloud/whole.mjs), the parts that need no cloud: what is sent, what is never sent, how the answer is put in
// place, and that the render is made here when the cloud cannot. Run: node --test test/whole-render.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { land, pick, SECRET } from '../kit/cloud/whole.mjs';
const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const studio = t => { const d = mkdtempSync(join(tmpdir(), 'whole-')); t.after(() => rmSync(d, { recursive: true, force: true })); return { d, put: (f, s = 'x') => { mkdirSync(dirname(join(d, f)), { recursive: true }); writeFileSync(join(d, f), typeof s === 'string' ? s : JSON.stringify(s)); } }; };
const hash = s => createHash('sha256').update(s).digest('hex');

test('what goes: the kit, the job and the clips its cut plays. Never keys, other videos, or what every render makes again', t => {
  const { d, put } = studio(t);
  for (const f of ['kit/reel.cjs', 'kit/key-words-only.cjs', 'kit/node_modules/x.js', 'kit/studio/web/src/App.jsx', 'kit/.env', 'scenes/local/a.json', 'jobs/.studio/keys.json', 'jobs/.studio/agent.json', 'jobs/.studio/state.json', 'jobs/.studio/brands/b/token.json', 'jobs/other/build/cut.json',
    'jobs/a/clips/c.mp4', 'jobs/a/.media/m.mp4', 'jobs/a/.media/old.mp4', 'jobs/a/reel-v1.mp4', 'jobs/a/reel-v1.build/cut.json', 'jobs/a/build/ovl/0001.png', 'jobs/a/build/base.mp4', 'jobs/a/build/base.sig', 'jobs/a/build/captions.js', 'jobs/a/versions/1/cut.json']) put(f);
  put('jobs/a/build/cut.json', { segs: [{ file: '../.media/m.mp4', in: 0, out: 1 }], bed: 'yeehaw' });
  const p = pick(d, 'a');
  assert.deepEqual(p.code.sort(), ['kit/key-words-only.cjs', 'kit/reel.cjs', 'scenes/local/a.json']);
  assert.deepEqual(p.mine.sort(), ['jobs/.studio/state.json', 'jobs/a/.media/m.mp4', 'jobs/a/build/captions.js', 'jobs/a/build/cut.json', 'jobs/a/clips/c.mp4']);
  assert.deepEqual(p.empty, ['jobs/a/reel-v1.mp4'], 'an earlier reel stays home, but its number is taken');
});

test('a file that holds keys stays home, by its name and wherever it is; the kit\'s own files go', t => {
  for (const f of ['kit/keys.json', 'jobs/a/api-key.txt', 'assets/google_credentials.json', 'library/credentials', 'kit/client_secret_12.json', 'effects/service-account.json', 'jobs/a/id_rsa', 'kit/id_ed25519.pub', 'kit/.npmrc', 'kit/.env.local', 'kit/server.key', 'assets/a.pem', 'jobs/a/.netrc', 'kit/token.json']) assert.ok(SECRET.test(f), f);
  for (const f of ['kit/icons/key.svg', 'kit/studio/keys.mjs', 'kit/key-words-only.cjs', 'kit/hyperframes-keyframes.json', 'jobs/a/build/cut.json', 'kit/keyframe.mjs', 'library/tokens-of-type.md', 'kit/studio/env.mjs']) assert.ok(!SECRET.test(f), f);
  const { d, put } = studio(t); put('assets/google_credentials.json'); put('jobs/a/id_rsa'); put('jobs/a/build/cut.json', { segs: [] }); const p = pick(d, 'a'); assert.deepEqual([p.code, p.mine], [[], ['jobs/a/build/cut.json']]);
});

test('a clip outside the Studio folder, or one that is gone: the render stays here, and says why', t => {
  const { d, put } = studio(t), away = mkdtempSync(join(tmpdir(), 'away-')); t.after(() => rmSync(away, { recursive: true, force: true }));
  writeFileSync(join(away, 'c.mp4'), 'x'); put('jobs/a/build/cut.json', { segs: [{ file: join(away, 'c.mp4') }] });
  assert.match(pick(d, 'a').why, /outside the Studio folder/);
  put('jobs/a/build/cut.json', { segs: [{ file: 'gone.mp4' }] }); assert.match(pick(d, 'a').why, /missing/);
  put('jobs/a/build/cut.json', { segs: [], bed: join(away, 'c.mp4') }); assert.match(pick(d, 'a').why, /music is outside/);
});

test('the answer is put in place only when every file is whole, and only inside the job', async t => {
  const { d, put } = studio(t); put('jobs/a/build/captions.js', 'old'); put('jobs/a/build/gone.json'); put('back/' + hash('reel'), 'reel'); put('back/' + hash('new'), 'cut short');
  const row = (path, s) => ({ path, sha: hash(s), size: s.length, mtime: 1e9 }), known = new Map(), dir = join(d, 'back');
  await assert.rejects(land(d, { files: [row('jobs/a/reel-v1.mp4', 'reel'), row('jobs/a/build/captions.js', 'new')] }, dir, known), /came back changed/);
  assert.ok(!existsSync(join(d, 'jobs/a/reel-v1.mp4')) && readFileSync(join(d, 'jobs/a/build/captions.js'), 'utf8') === 'old', 'nothing was touched');
  for (const bad of ['kit/reel.cjs', 'jobs/a/../../kit/reel.cjs']) await assert.rejects(land(d, { files: [row(bad, 'reel')] }, dir, known), /outside the job/);
  put('back/' + hash('new'), 'new'); await land(d, { files: [row('jobs/a/reel-v1.mp4', 'reel'), row('jobs/a/build/captions.js', 'new')], gone: ['jobs/a/build/gone.json', 'kit/reel.cjs'] }, dir, known);
  assert.equal(readFileSync(join(d, 'jobs/a/reel-v1.mp4'), 'utf8'), 'reel'); assert.equal(readFileSync(join(d, 'jobs/a/build/captions.js'), 'utf8'), 'new'); assert.ok(!existsSync(join(d, 'jobs/a/build/gone.json')));
});

test('with the cloud off the same steps run here, in order, and the first failure is the answer', t => {
  const { d } = studio(t), step = (n, code) => { const f = join(d, n + '.mjs'); writeFileSync(f, `console.log('ran ${n} ' + process.argv[2] + ' ' + process.env.X); process.exit(${code})`); return [f, ['go'], { X: '7' }]; };
  // a step is named from the Studio folder: these stand outside it, so they are reached by a relative path
  const rel = s => [join('..', '..').replace(/.*/, () => s[0]), s[1], s[2]], steps = join(d, 'steps.json');
  writeFileSync(steps, JSON.stringify([step('one', 0), step('two', 4), step('three', 0)].map(rel)));
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', `import { here } from ${JSON.stringify(new URL('../kit/cloud/whole.mjs', import.meta.url).href)}; import { readFileSync } from 'fs'; import { relative } from 'path'; const root = ${JSON.stringify(d)}; process.exitCode = await here(JSON.parse(readFileSync(${JSON.stringify(steps)}, 'utf8')).map(([s, a, e]) => [relative(root, s), a, e]), root);`], { encoding: 'utf8' });
  assert.deepEqual([r.stdout.trim().split(/\r?\n/), r.status], [['ran one go 7', 'ran two go 7'], 4]);
});

test('the switch: off unless asked, and only the steps from the reel on go', async t => {
  const { steps } = await import('../kit/cloud/whole.mjs'), { d, put } = studio(t); put('jobs/a/build/cut.json', {}); put('modal.toml', '[p]\n');
  const list = [['kit/studio/broll-run.mjs', ['apply']], ['kit/reel.cjs', ['--rebuild'], { A: '1' }], ['kit/fx.cjs', []]], env = { STUDIO_CLOUD: 'modal', MODAL_CONFIG_PATH: join(d, 'modal.toml'), STUDIO_STAGES_CONFIG: join(d, 'none.json') };
  assert.deepEqual(steps(d, 'a', list, false, env), list); assert.deepEqual(steps(d, 'a', list, true, { ...env, STUDIO_CLOUD: 'off' }), list, 'a cloud that is off stays off');
  assert.deepEqual(steps(d, 'a', list, true, { ...env, MODAL_CONFIG_PATH: join(d, 'none.toml') }), list, 'nor with no Modal account'); assert.deepEqual(steps(d, 'a', list, true, { ...env, STUDIO_WHOLE_RENDER: 'off' }), list);
  const got = steps(d, 'a', list, true, env);
  assert.deepEqual(got.map(s => s[0]), ['kit/studio/broll-run.mjs', 'kit/cloud/whole.mjs']);
  assert.deepEqual(JSON.parse(readFileSync(join(d, got[1][1][3]), 'utf8')), list.slice(1));
});

test('Cancel reaches the program that talks to the cloud, and nothing starts after it', { skip: process.platform === 'win32' && 'Windows ends the programs itself' }, async t => {
  const { d } = studio(t), f = join(d, 'slow.mjs'); writeFileSync(f, "process.on('SIGTERM', () => { console.log('told'); process.exit(143); }); console.log('up'); setInterval(() => {}, 1000);");
  const steps = join(d, 'steps.json'); writeFileSync(steps, JSON.stringify([[relative(ROOT, f), []], [relative(ROOT, f), []]]));
  const p = spawn(process.execPath, [join(ROOT, 'kit', 'cloud', 'whole.mjs'), '--name', 'a', '--steps', steps], { env: { ...process.env, STUDIO_CLOUD: 'off' } }); let out = ''; p.stdout.on('data', b => { out += b; if (/up/.test(String(b))) p.kill('SIGTERM'); });
  assert.equal(await new Promise(ok => p.on('close', ok)), 143); assert.equal(out.match(/up/g).length, 1); assert.match(out, /told/);
});

const PY = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
test('the program that talks to the cloud, start to finish with a stand-in for Modal: only new files are sent, the answer and its files come home', { skip: spawnSync(PY, ['-c', 'pass']).status !== 0 && 'needs Python' }, t => {
  const { d, put } = studio(t); put('a.tar.gz', 'tar'); put('big.mp4', 'B'.repeat(50)); put('old.mp4', 'old');
  put('job.json', { id: 'x1', key: 'k', name: 'a', root: d, steps: [], tars: [{ sha: 'h1', file: join(d, 'a.tar.gz') }], files: [{ path: 'jobs/a/big.mp4', sha: 'h2', mtime: 1, file: join(d, 'big.mp4') }, { path: 'jobs/a/old.mp4', sha: 'h3', mtime: 1, file: join(d, 'old.mp4') }, { path: 'jobs/a/reel-v1.mp4', empty: true }] });
  const code = `import sys, json, types; from unittest.mock import MagicMock
sent, asked = [], []
class Up:
    def __enter__(s): return s
    def __exit__(s, *a): pass
    def put_file(s, f, to): sent.append(to)
class Vol:
    def iterdir(s, p, recursive): return [types.SimpleNamespace(path='blobs/h3')]
    def batch_upload(s, force): return Up()
    def read_file_into_fileobj(s, p, f): f.write(b'reel')
def gen(job):
    asked.append(job); yield {'line': 'cloud: step 1 of 1'}
    if len(asked) == 1: raise RuntimeError('Input aborted due to internal failure (e.g. preemption). Retries are disabled')
    yield {'code': 0, 'files': [{'path': 'jobs/a/reel-v2.mp4', 'sha': 'h9', 'size': 4, 'mtime': 2}, {'path': 'jobs/a/big.mp4', 'sha': 'h2', 'size': 50, 'mtime': 2}], 'gone': [], 'secs': {'all': 1}, 'cpu': 32, 'gib': 64}
modal = MagicMock(); modal.Volume.from_name.return_value = Vol()
bridge = types.ModuleType('modal_bridge'); bridge.own_fn = lambda m, n: types.SimpleNamespace(remote_gen=gen)
sys.modules.update(modal=modal, modal_bridge=bridge); sys.path.insert(0, sys.argv[1])
import whole_client as W
W.main(sys.argv[2]); print(json.dumps([sent, asked[0]['tars'], asked[0]['files']]))`;
  const r = spawnSync(PY, ['-c', code, join(ROOT, 'kit', 'cloud'), join(d, 'job.json')], { encoding: 'utf8', env: { ...process.env, STUDIO_TEST: '1', STUDIO_TEST_CLOUD: '1', PYTHONDONTWRITEBYTECODE: '1' } }); assert.equal(r.status, 0, r.stderr);
  const [sent, tars, files] = JSON.parse(r.stdout.trim().split('\n').pop()); assert.match(r.stdout, /step 1 of 1[^]*took the machine back[^]*step 1 of 1/);
  assert.deepEqual([sent.sort(), tars, files[0]], [['/blobs/h1', '/blobs/h2'], ['h1'], { path: 'jobs/a/big.mp4', sha: 'h2', mtime: 1 }], 'a file that is there is not sent again, and no path of this computer goes along');
  const end = JSON.parse(readFileSync(join(d, 'job.json.result.json'), 'utf8')); assert.equal(end.up_mb, 0); assert.equal(end.code, 0); assert.ok('down_s' in end);
  assert.equal(readFileSync(join(d, 'job.json.out', 'h9'), 'utf8'), 'reel'); assert.ok(!existsSync(join(d, 'job.json.out', 'h2')), 'what came back unchanged is not fetched');
});
