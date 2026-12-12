// Studio's own video generation (kit/studio/gen.mjs provider "studio", kit/cloud/modal_wan.py through the bridge): Wan2.2-TI2V-5B
// from huggingface.co at a pinned revision, every weights file pinned by sha256 and a wrong one refused before any GPU run; it
// needs Studio's cloud on, is the provider when none is named and the cloud is on, and a test run never reaches Modal.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as GEN from '../kit/studio/gen.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), KIT = join(ROOT, 'kit');
const PY = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const app = readFileSync(join(KIT, 'cloud', 'modal_wan.py'), 'utf8');
const toml = () => { const d = mkdtempSync(join(tmpdir(), 'wan-')), f = join(d, 'modal.toml'); writeFileSync(f, '[x]\ntoken_id = "ak-test"\ntoken_secret = "as-test"\n'); return f; };
const OFF = { STUDIO_CLOUD: 'off', STUDIO_STAGES_CONFIG: join(tmpdir(), 'no-such-cloud.json'), PATH: process.env.PATH };
const ON = () => ({ ...OFF, STUDIO_CLOUD: 'modal', MODAL_CONFIG_PATH: toml() });

test('the weights come only from Wan-AI on huggingface.co at a pinned revision, every safetensors file by sha256; an L40S, nothing kept warm; no LTX', () => {
  assert.match(app, /REPO, REVISION = "Wan-AI\/Wan2\.2-TI2V-5B-Diffusers", "[0-9a-f]{40}"/);
  assert.match(app, /snapshot_download\(REPO, revision=REVISION,/);
  const pins = [...app.matchAll(/^ {4}"([^"]+)": "([0-9a-f]{64})",$/gm)].map(m => m[1]);
  for (const part of ['text_encoder/model-0000{1,2,3}-of-00003', 'transformer/diffusion_pytorch_model-0000{1,2,3,4,5}-of-00005'].flatMap(p => { const [a, n, b] = p.split(/[{}]/); return n.split(',').map(k => a + k + b); }).concat(['vae/diffusion_pytorch_model']))
    assert.ok(pins.includes(part + '.safetensors'), part);
  assert.equal(pins.filter(p => p.endsWith('.safetensors')).length, 9, 'every safetensors file of the revision');
  assert.match(app, /gpu="L40S"/); assert.ok(!/min_containers|keep_warm/.test(app)); assert.match(app, /scaledown_window=15/);
  for (const f of [app, readFileSync(join(KIT, 'studio', 'gen.mjs'), 'utf8')]) assert.ok(!/\bltx/i.test(f), 'no LTX');
  const bridge = readFileSync(join(KIT, 'cloud', 'modal_bridge.py'), 'utf8');
  assert.match(bridge, /own_fn\("modal_wan", "prepare"\)\.remote\(\)/); assert.match(bridge, /own_fn\("modal_wan", "generate"\)/);
  assert.equal((bridge.match(/\[task\]\(job, job_dir\)/g) || []).length, 1, 'one dispatch'); assert.match(bridge, /"wan": run_wan/);
  assert.match(bridge, /read_file_into_fileobj\(r\["name"\], fh\)/, 'the clip is streamed down');
});

test('a weights file that is not the pinned one, or is missing, is refused', () => {
  const d = mkdtempSync(join(tmpdir(), 'wan-pins-')); mkdirSync(join(d, 'vae'));
  writeFileSync(join(d, 'vae', 'w.safetensors'), 'weights');
  const run = pins => spawnSync(PY, ['-c', `import ast, hashlib, os, json, sys
src = open(sys.argv[1], encoding="utf-8").read()
f = [n for n in ast.parse(src).body if isinstance(n, ast.FunctionDef) and n.name == "check_pins"][0]
ns = {"hashlib": hashlib, "os": os}; exec(compile(ast.Module([f], []), sys.argv[1], "exec"), ns)
print(json.dumps(ns["check_pins"](sys.argv[2], json.loads(sys.argv[3]))))`, join(KIT, 'cloud', 'modal_wan.py'), d, JSON.stringify(pins)], { encoding: 'utf8' });
  const good = spawnSync(PY, ['-c', 'import hashlib;print(hashlib.sha256(b"weights").hexdigest())'], { encoding: 'utf8' }).stdout.trim();
  const ok = run({ 'vae/w.safetensors': good });
  assert.equal(ok.status, 0, ok.stderr); assert.deepEqual(JSON.parse(ok.stdout), { 'vae/w.safetensors': 7 });
  const wrong = run({ 'vae/w.safetensors': good.replace(/^./, c => (c === '0' ? '1' : '0')) });
  assert.notEqual(wrong.status, 0); assert.match(wrong.stderr, /vae\/w\.safetensors is not the pinned file .*refused/);
  const gone = run({ 'vae/other.safetensors': good });
  assert.notEqual(gone.status, 0); assert.match(gone.stderr, /vae\/other\.safetensors is missing from the Wan download; refused/);
});

test('Studio cloud needs the cloud on, is the provider when none is named and the cloud is on, and states its measured cost', async () => {
  assert.throws(() => GEN.check({ provider: 'studio', prompt: 'a desk at night' }, {}, OFF), e => e.needCloud && /Studio's cloud is off/.test(e.message));
  assert.throws(() => GEN.check({ prompt: 'a desk at night' }, {}, OFF), /provider: /, 'no provider and the cloud off: nothing is picked');
  const on = ON(), q = GEN.check({ prompt: 'a desk at night' }, {}, on);
  assert.deepEqual([q.provider, q.model, q.kind, q.seconds, q.aspect], ['studio', 'Wan-AI/Wan2.2-TI2V-5B-Diffusers', 'video', 5, '9:16']);
  assert.equal(GEN.check({ provider: 'fal', prompt: 'x', model: 'fal-ai/x' }, {}, { ...on, FAL_KEY: 'k' }).provider, 'fal', 'a named provider is kept');
  assert.throws(() => GEN.check({ prompt: 'x' }, {}, { ...on, FAL_KEY: 'k' }), /provider: /, 'another video key set: no default, the caller names one');
  for (const [bad, re] of [[{ aspect: '1:1' }, /9:16 or 16:9/], [{ seconds: 10 }, /5 s clips/], [{ image: '../x' }, /id of a library clip/], [{ kind: 'image' }, /makes video here/]])
    assert.throws(() => GEN.check({ provider: 'studio', prompt: 'x', ...bad }, {}, on), re, JSON.stringify(bad));
  const est = await GEN.estimate({ prompt: 'x' }, {}, { env: on });
  assert.deepEqual([est.provider, est.usd, est.verified], ['studio', 0.28, true]); assert.match(est.from, /\$0\.26 a 5 s clip warm, \$0\.28 cold/);
  const row = GEN.list({}, on).find(p => p.id === 'studio');
  assert.deepEqual([row.name, row.set, row.kinds], ['Studio cloud', true, ['video']]);
  assert.equal(GEN.list({}, OFF).find(p => p.id === 'studio').set, false);
});

test('a generate on Studio cloud in a test run never reaches Modal and fails closed with the reason, leaving no job folder', async () => {
  const jobs = () => { try { return readdirSync(join(tmpdir(), 'studio-gen')).filter(n => !/\.mp4$/.test(n)).length; } catch { return 0; } }, before = jobs();
  const env = { ...ON(), ...process.env, STUDIO_CLOUD: 'modal', STUDIO_TEST: '1', STUDIO_TEST_CLOUD: '', MODAL_CONFIG_PATH: toml() };
  await assert.rejects(GEN.run({ provider: 'studio', prompt: 'a desk at night', id: 'test' }, {}, { env }), e => /Studio cloud did not make the clip \(.*\)\. Nothing is kept\./.test(e.message) && e.code === 502);
  assert.equal(jobs(), before, 'the job folder is removed');
});

test('a Studio cloud clip is credited "Wan 2.2 (Apache-2.0)" and an agent can ask to animate a library clip', () => {
  const api = readFileSync(join(KIT, 'studio', 'broll-api.mjs'), 'utf8');
  assert.match(api, /license: out\.licence \? \{ name: out\.licence, url: out\.licenceUrl \|\| null \}/);
  assert.match(api, /if \(r\.image && !pic\) throw bad\(`image: no library clip/, 'an unknown clip is refused, never a silent text-only clip');
  assert.match(api, /image: a\.image \|\| null/, 'the ask keeps the clip to animate for the page\'s yes');
  assert.match(readFileSync(join(KIT, 'studio', 'gen.mjs'), 'utf8'), /licence: 'Wan 2\.2 \(Apache-2\.0\)'/);
  assert.match(readFileSync(join(KIT, 'mcp.mjs'), 'utf8'), /image: \{ type: 'string', description: 'studio only: the id of a library clip to animate/);
});

test('a run past its limit is stopped with everything it started, and says it timed out', async () => {
  const d = mkdtempSync(join(tmpdir(), 'wan-kill-')), pidFile = join(d, 'grandchild.pid');
  const parent = `const { spawn } = require('child_process'); const g = spawn(process.execPath, ['-e', "require('fs').writeFileSync(process.argv[1], String(process.pid)); setTimeout(() => {}, 60000)", ${JSON.stringify(pidFile)}], { stdio: 'ignore', detached: process.platform === 'win32' }); setTimeout(() => {}, 60000);`;   // on Windows a Node child dies with its parent (libuv's job); detached, it lives on like the bridge's Python
  const t = Date.now(), r = await GEN.runFor(process.execPath, ['-e', parent], { limitMs: 2500 });
  assert.equal(r.timedOut, true); assert.ok(Date.now() - t < 20000, 'stopped near its limit');
  const pid = +readFileSync(pidFile, 'utf8'); await new Promise(ok => setTimeout(ok, 500));
  assert.throws(() => process.kill(pid, 0), 'the grandchild is gone too');
  const quick = await GEN.runFor(process.execPath, ['-e', 'console.log(JSON.stringify({ ok: 1 }))'], { limitMs: 20000 });
  assert.deepEqual([quick.code, quick.timedOut, quick.said.trim()], [0, false, '{"ok":1}']);
  assert.match(readFileSync(join(KIT, 'studio', 'gen.mjs'), 'utf8'), /Studio cloud timed out after \$\{Math\.round\(limitMs \/ 60e3\)\} min/);
});

test('a Studio cloud generate past its limit is stopped and says it timed out, not "exit null"', async () => {
  const d = mkdtempSync(join(tmpdir(), 'wan-slow-')), slow = join(d, 'slow.cjs');
  writeFileSync(slow, 'Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 30000);');   // the "Python" sleeps before it runs anything
  const env = { ...process.env, ...ON(), STUDIO_TEST: '1', PYTHON: process.execPath, NODE_OPTIONS: '--require ' + slow };
  const t = Date.now();
  await assert.rejects(GEN.run({ provider: 'studio', prompt: 'a desk at night' }, {}, { env, wanLimitMs: 2000 }), e => /^Studio cloud timed out after \d+ min, so it was stopped; nothing is kept\./.test(e.message) && e.code === 504);
  assert.ok(Date.now() - t < 20000, 'stopped near its limit');
});
