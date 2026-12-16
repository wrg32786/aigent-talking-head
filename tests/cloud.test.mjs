// The cloud boost (kit/cloud/): off unless asked, a malformed token never beats a good ~/.modal.toml, no Modal set up
// means everything runs here, the keyframes sent ahead are exactly the ones kit/mask.py's loop asks for, test shards
// are balanced, and the steps that use the cloud only call it through thin hooks. No network: nothing here calls Modal.
// Run: node tests/cloud.test.mjs   (npm run check runs it too)
import assert from 'assert';
import { spawnSync } from 'child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { balance, testFiles } from '../kit/cloud/shards.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), CLOUD = join(ROOT, 'kit', 'cloud');
const PY = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const tmp = mkdtempSync(join(tmpdir(), 'cloud-test-'));
const GOOD_ID = 'ak-' + 'A1'.repeat(11), GOOD_SECRET = 'as-' + 'B2'.repeat(11);
const base = { PATH: process.env.PATH, HOME: tmp, MODAL_CONFIG_PATH: join(tmp, 'none.toml') };
const py = (code, env = {}) => {
  const r = spawnSync(PY, ['-c', `import sys, json; sys.path.insert(0, ${JSON.stringify(CLOUD)}); import cloud_env as E\n${code}`], { encoding: 'utf8', env: { ...base, ...env } });
  assert.strictEqual(r.status, 0, r.stderr); return JSON.parse(r.stdout.trim().split('\n').pop());
};

// off by default, modal or auto when asked, anything else is off
assert.strictEqual(py('print(json.dumps(E.mode()))'), 'off');
assert.strictEqual(py('print(json.dumps(E.mode()))', { STUDIO_CLOUD: 'modal' }), 'modal');
assert.strictEqual(py('print(json.dumps(E.mode()))', { STUDIO_CLOUD: 'auto' }), 'auto');
assert.strictEqual(py('print(json.dumps(E.mode()))', { STUDIO_CLOUD: 'runpodx' }), 'off');

// a malformed environment token (a pasted command) is dropped so the toml wins; a well-formed pair is kept
const bad = py('print(json.dumps(sum(k.startswith("MODAL_TOKEN") for k in E.clean_env())))', { MODAL_TOKEN_ID: 'modal token set --token-id ak-x', MODAL_TOKEN_SECRET: GOOD_SECRET });
assert.equal(bad, 0);
const good = py('print(json.dumps(sum(k.startswith("MODAL_TOKEN") for k in E.clean_env())))', { MODAL_TOKEN_ID: GOOD_ID, MODAL_TOKEN_SECRET: GOOD_SECRET });
assert.equal(good, 2);
// Supply test profile data in memory so setup checks never use a real credential file.
const profile = valid => py(`from unittest.mock import patch, mock_open
import io
data = "[default]\\nactive=true\\ntoken_id=\\"%s\\"\\ntoken_secret=\\"%s\\"\\n" % (E.os.environ.get("MODAL_TOKEN_ID",""),E.os.environ.get("MODAL_TOKEN_SECRET",""))
def opened(path, mode="r", **kw): return io.BytesIO(data.encode()) if "b" in mode else io.StringIO(data)
with patch("os.path.exists", return_value=True), patch("builtins.open", opened):
    print(json.dumps(E.toml_token_ok()))`, valid ? {MODAL_TOKEN_ID: GOOD_ID, MODAL_TOKEN_SECRET: GOOD_SECRET} : {});
assert.equal(profile(true), true);
assert.equal(profile(false), false);

// asked for, but no token: no provider, so the step runs here (and says why on stderr)
assert.strictEqual(py('print(json.dumps(E.provider() is None))', { STUDIO_CLOUD: 'modal' }), true);
const st = createRequire(import.meta.url)('../kit/cloud/index.cjs').status(PY, base);
for (const k of ['mode', 'provider', 'configured', 'on', 'why']) assert.ok(k in st, 'status has ' + k);

// the keyframes sent ahead are mask.py's: first and last frame of each window, and every 7th frame of the shot
{
  const r = spawnSync(PY, ['-c', `
import sys, json, types; sys.path.insert(0, ${JSON.stringify(CLOUD)})
src = open(${JSON.stringify(join(CLOUD, 'cloud_matte.py'))}, encoding="utf-8").read()
cls = src[src.index("class KeyPicker"):src.index("def prefetch(")]
ns = {}; exec(cls, ns)
def run(windows, n, ids=None):
    kp = ns["KeyPicker"](windows, 24, 7, (lambda k: ids[k]) if ids else (lambda k: None)); out = []
    for k in range(n): out += kp.feed(k)
    return out + kp.end()
print(json.dumps([run([(0, 1.0), (2.0, 2.5)], 80), run([(0, 10)], 30), run([(0, 1.0)], 30, [["a", k + 3] for k in range(30)])]))
`], { encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stderr);
  const [two, cut, shot] = JSON.parse(r.stdout);
  assert.deepStrictEqual(two, [0, 7, 14, 21, 24, 48, 49, 56, 60]);
  assert.deepStrictEqual(cut, [0, 7, 14, 21, 28, 29], 'a window cut off by the end of the file ends on a keyframe');
  assert.deepStrictEqual(shot, [0, 4, 11, 18, 24], 'keyframes count from the start of their shot');
}

// shards: longest first into the emptiest shard
{
  const g = balance(['a', 'b', 'c', 'd'], 2, { a: 100, b: 60, c: 50, d: 10 });
  assert.deepStrictEqual(g, [['a', 'd'], ['b', 'c']]);
  assert.ok(testFiles(ROOT).includes('tests/cloud.test.mjs'));
  assert.strictEqual(balance(['x'], 8).length, 1, 'no empty shards');
}

// modules, not a monolith: every part says In and Out, only modal_bridge.py and modal_app.py import modal, the steps
// call the cloud through one name each, and no part grows past 400 lines
{
  for (const f of readdirSync(CLOUD).filter(f => /\.(py|cjs|mjs)$/.test(f))) {
    const t = readFileSync(join(CLOUD, f), 'utf8');
    assert.ok(/^\W*In:/m.test(t.slice(0, 4000)) && /^\W*Out:/m.test(t.slice(0, 4000)), f + ' says In: and Out:');
    assert.ok(t.split('\n').length <= 400, f + ' is under 400 lines');
    if (!['modal_bridge.py', 'modal_app.py', 'modal_client.py', 'modal_stages.py', 'modal_hyperframes.py', 'modal_video_matte.py', 'modal_align.py', 'modal_depth.py', 'modal_rife.py', 'modal_denoise.py', 'modal_wan.py', 'modal_whole.py', 'whole_client.py'].includes(f)) assert.ok(!/^\s*import modal\b/m.test(t), f + ' does not import modal');
    assert.ok(!/print\([^)]*token_(id|secret)\b/.test(t), f + ' prints no token');
  }
  const mask = readFileSync(join(ROOT, 'kit', 'mask.py'), 'utf8');
  assert.ok((mask.match(/\bCLOUD\.\w+\(/g) || []).length <= 3, 'mask.py calls the cloud in at most three places');
  assert.ok(/from cloud import cloud_matte as CLOUD/.test(mask));
  assert.ok(/m\.close\(\); MC\.matter = None; CLOUD_ON = False/.test(mask) && /global next_box, CLOUD_ON/.test(mask), 'a cloud cut-out that stops mid-run goes on with the model here, not a second cloud session the local matte cannot use');
  assert.ok(/from cloud import cloud_whisper as CW/.test(readFileSync(join(ROOT, 'kit', 'tx.py'), 'utf8')));
  assert.ok(/from cloud import cloud_whisper as CW/.test(readFileSync(join(ROOT, 'kit', 'studio', 'tx_chunks.py'), 'utf8')));
  const app = readFileSync(join(CLOUD, 'modal_app.py'), 'utf8');
  for (const m of app.matchAll(/scaledown_window=(\w+)/g)) assert.ok(m[1] === 'SCALEDOWN', 'every function uses the short scale-down');
  assert.ok(+/SCALEDOWN = (\d+)/.exec(app)[1] <= 30, 'containers stop within 30 s of the last call');
  assert.ok(!/min_containers/.test(app), 'nothing kept warm (it would bill while idle)');
  assert.ok(!/RobustVideoMatting|PeterL1n/.test(app), 'no GPL matting in the cloud app');
}
// the default quality of the person mask: best on the cloud GPU, fast on a CPU; and the weights go in the Volume once, before the GPUs start
{
  const r = spawnSync(PY, ['-c', `
import sys, json
src = open(${JSON.stringify(join(CLOUD, 'cloud_matte.py'))}, encoding="utf-8").read()
fn = src[src.index("def default_quality("):src.index("class KeyPicker")]
class P: name = "modal"
ns = {"active": lambda: None}; exec(fn, ns); off = ns["default_quality"]()
ns["active"] = lambda: P()
print(json.dumps([off, ns["default_quality"](), ns["default_quality"](True), ns["default_quality"](False)]))
`], { encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stderr);
  assert.deepStrictEqual(JSON.parse(r.stdout.trim().split('\n').pop()), ['fast', 'best', 'best', 'fast']);
  const app = readFileSync(join(CLOUD, 'modal_app.py'), 'utf8'), bridge = readFileSync(join(CLOUD, 'modal_bridge.py'), 'utf8');
  assert.ok(/def ensure_weights\(model\)/.test(app) && /@app\.function\(image=matte_image, volumes=\{W: weights\}, timeout=900, scaledown_window=SCALEDOWN\)\s+def ensure_weights/.test(app), 'the weights are fetched by a CPU function (no gpu=), into the Volume');
  assert.ok(/aigent-studio-weights/.test(app) && /weights\.commit\(\)/.test(app), 'in a persistent Volume, committed');
  const run = bridge.slice(bridge.indexOf('def run_matte'), bridge.indexOf('def run_whisper'));
  assert.ok(run.indexOf('ensure_weights') > -1 && run.indexOf('ensure_weights') < run.indexOf('f.map('), 'run_matte puts the weights in the Volume before the GPU containers start');
  assert.ok(/portrait/.test(app) && /birefnet-portrait/.test(app), 'the portrait weights have a URL');
  const matteFn = app.slice(app.indexOf('def matte('), app.indexOf('@app.function', app.indexOf('def matte(')));
  assert.ok(/R\.matte_weights = lambda m: weights_file/.test(matteFn), 'the GPU function reads the weights from the Volume, not from the net, each time');
}
// a test run never reaches Modal: with STUDIO_TEST set (kit/check.mjs and kit/smoke.mjs set it, tests/test_fast_mask.py too) the bridge
// and the stage client refuse before they import modal, and nothing is deployed; STUDIO_TEST_CLOUD=1 is the only way past
{
  const job = mkdtempSync(join(tmpdir(), 'bridge-guard-')), home = mkdtempSync(join(tmpdir(), 'bridge-home-'));
  const env = { ...base, HOME: home, USERPROFILE: home, STUDIO_CLOUD: 'modal', STUDIO_TEST: '1' };
  const r = spawnSync(PY, [join(CLOUD, 'modal_bridge.py'), 'ping', job], { encoding: 'utf8', env });
  assert.strictEqual(r.status, 1, r.stderr);
  assert.match(JSON.parse(readFileSync(join(job, 'result.json'), 'utf8')).error, /a test run never deploys to or calls Modal/);
  assert.ok(!existsSync(join(home, '.cache', 'aigent-studio')), 'no deploy record is written');
  const c = spawnSync(PY, [join(CLOUD, 'modal_client.py'), 'aigent-studio-stages', 'frames', 'in', 'out', '{}'], { encoding: 'utf8', env });
  assert.notStrictEqual(c.status, 0); assert.match(c.stderr, /a test run never calls Modal/);
  for (const f of ['kit/check.mjs', 'kit/smoke.mjs']) assert.match(readFileSync(join(ROOT, f), 'utf8'), /if \(process\.env\.STUDIO_TEST_CLOUD !== '1'\) process\.env\.STUDIO_TEST = '1'/, f + ' marks its run');
  assert.match(readFileSync(join(ROOT, 'tests', 'test_fast_mask.py'), 'utf8'), /os\.environ\["STUDIO_TEST"\] = "1"/, 'the mask tests mark their run when run by hand');
}
// the video quality (SAM 2.1 + ViTMatte): one track per run of window frames in one shot, at most MAX_SEG long, and a
// track already in the cache is not sent; its own Modal app on its own deploy record, so aigent-studio-cloud is never redeployed for it
{
  const r = spawnSync(PY, ['-c', `
import json
src = open(${JSON.stringify(join(CLOUD, 'cloud_matte.py'))}, encoding="utf-8").read()
ns = {"MAX_SEG": 720}; exec(src[src.index("def breaks("):src.index("class CloudMatter")], ns)
seg = lambda fr, ids=None, m=720: [[f[0] for f in r] for r in ns["segments"](fr, (lambda k: ids[k]) if ids else (lambda k: None), m)]
fr = [(k, 0, "n", False) for k in range(5)] + [(k, 1, "n", False) for k in range(8, 11)]
gap = [(k, 0, "n", False) for k in (0, 1, 3)]
shot = [(k, 0, "n", False) for k in range(4)]
cached = [(k, 0, "n", True) for k in range(3)] + [(k, 1, "n", k == 5) for k in range(5, 7)]
print(json.dumps([seg(fr), seg(gap), seg(shot, [["a", 0], ["a", 1], ["b", 0], ["b", 1]]), seg(fr, m=2), seg(cached)]))
`], { encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stderr);
  const [two, gap, shot, capped, cached] = JSON.parse(r.stdout.trim().split('\n').pop());
  assert.deepStrictEqual(two, [[0, 1, 2, 3, 4], [8, 9, 10]], 'one track per title window');
  assert.deepStrictEqual(gap, [[0, 1], [3]], 'a gap starts a new track');
  assert.deepStrictEqual(shot, [[0, 1], [2, 3]], 'a cut to another shot starts a new track');
  assert.deepStrictEqual(capped, [[0, 1], [2, 3], [4], [8, 9], [10]], 'a track holds at most MAX_SEG frames');
  assert.deepStrictEqual(cached, [[5, 6]], 'a track all in the cache is not sent; one with a frame missing is sent whole');
  const v = readFileSync(join(CLOUD, 'modal_video_matte.py'), 'utf8'), cm = readFileSync(join(CLOUD, 'cloud_matte.py'), 'utf8');
  const bridge = readFileSync(join(CLOUD, 'modal_bridge.py'), 'utf8');
  assert.match(v, /APP_NAME = "aigent-studio-video-matte"/); assert.match(v, /modal\.App\(APP_NAME\)/);
  assert.strictEqual(/MAX_SEG = (\d+)/.exec(v)[1], /MAX_SEG = (\d+)/.exec(cm)[1], 'the track cap is the same on both sides');
  assert.ok(!/min_containers/.test(v) && /scaledown_window=15/.test(v), 'nothing kept warm; containers stop 15 s after the last call');
  assert.ok(!/RobustVideoMatting|PeterL1n|MatAnyone|facebook\/sam3/.test(v), 'no GPL, non-commercial or gated matting');
  const vfn = bridge.slice(bridge.indexOf('def own_fn'), bridge.indexOf('def run_video_matte'));
  assert.ok(/modal-deploy-\{mod\}\.json/.test(vfn) && /V\.app\.deploy\(name=V\.APP_NAME\)/.test(vfn) && !/modal_app|\bdeploy\(\)/.test(vfn), 'an app of its own deploys on its own record, never aigent-studio-cloud');
  assert.match(bridge, /own_fn\("modal_video_matte", "track_and_matte"\)/);
  assert.match(bridge, /"video_matte": run_video_matte/);
}
// word times from the sound (modal_align.py): pieces reach back into the silence before them but never into the piece
// before; the bridge swaps in aligned times, passes each chunk's t0, and keeps Whisper's times when alignment fails or is off
{
  const r = spawnSync(PY, ['-c', `
import json, os, sys
sys.path.insert(0, ${JSON.stringify(CLOUD)})
src = open(${JSON.stringify(join(CLOUD, 'modal_align.py'))}, encoding="utf-8").read()
ns = {"GAP": 0.6, "PAD": 1.0}; exec(src[src.index("def pieces("):src.index("@app.function")], ns)
ws = [[0.5, 0.8, "a"], [0.9, 1.2, "b"], [3.0, 3.4, "c"], [3.5, 3.9, "d"], [4.2, 4.6, "e"]]
p = ns["pieces"](ws, 5.0)
g = ns["good"]
bad = [g({"start": float("nan"), "end": 1.0}), g({"start": 2.0, "end": 1.0}), g({"start": 1.0}), g({"start": 1.0, "end": float("inf")})]
fine = g({"start": 1.0, "end": 1.5})
import modal_bridge as B
B.read = lambda d, f: b"WAV"
class Map:
    def __init__(s, out): s.out = out
    def map(s, jobs): return [{"words": [[1.0, 1.5, "hi"]], "t0": j.get("t0")} for j in jobs]
    def starmap(s, args): s.args = list(args); return [{"words": [[0.7, 1.4, "hi"]], "moved": 1} for _ in s.args]
m = Map(None)
B.fn = lambda name: m
B.own_fn = lambda mod, name: m
job = {"jobs": [{"file": "c0.wav", "model": "small.en", "kind": "chunk", "t0": 120}]}
ok = B.run_whisper(job, ".")["results"][0]["words"]
t0 = m.args[0][2]
def boom(mod, name): raise RuntimeError("no GPU")
B.own_fn = boom
kept = B.run_whisper(job, ".")["results"][0]["words"]
B.own_fn = lambda mod, name: m; os.environ["TX_ALIGN"] = " OFF"
off = B.run_whisper(job, ".")["results"][0]["words"]
print(json.dumps([p, ok, t0, kept, off, bad, fine]))
`], { encoding: 'utf8', env: { ...process.env, STUDIO_CLOUD: 'off', TX_ALIGN: '' } });
  assert.strictEqual(r.status, 0, r.stderr);
  const [p, ok, t0, kept, off, bad, fine] = JSON.parse(r.stdout.trim().split('\n').pop());
  assert.deepStrictEqual(bad, [null, null, null, null], 'a NaN, an infinity, a missing end or a start after the end is not taken: Whisper\'s time stays');
  assert.deepStrictEqual(fine, [1.0, 1.5]);
  assert.deepStrictEqual(p, [[0, 1, 0, 1.5], [2, 4, 2, 4.9]], 'a piece reaches PAD back, never into the piece before, and 0.3 s past its last word');
  assert.deepStrictEqual(ok, [[0.7, 1.4, 'hi']], 'aligned times replace Whisper\'s');
  assert.strictEqual(t0, 120, 'a chunk is aligned with its own start in the take');
  assert.deepStrictEqual(kept, [[1.0, 1.5, 'hi']], 'alignment failing keeps Whisper\'s times');
  assert.deepStrictEqual(off, [[1.0, 1.5, 'hi']], 'TX_ALIGN=off, in any case, keeps Whisper\'s times');
  const al = readFileSync(join(CLOUD, 'modal_align.py'), 'utf8');
  assert.match(al, /APP_NAME = "aigent-studio-align"/); assert.match(al, /modal\.App\(APP_NAME\)/);
  assert.ok(!/min_containers/.test(al) && /scaledown_window=15/.test(al), 'nothing kept warm; containers stop 15 s after the last call');
  assert.ok(!/gpu=/.test(al.slice(al.indexOf('@app.function'), al.indexOf('def align('))), 'alignment runs on CPU (same times as a GPU, a quarter of the cost)');
  assert.match(al, /whisperx==3\.8\.6/, 'WhisperX pinned');
}
{ // the folder for the answers stays empty while the GPU works; on 2026-12-16 it was gone when the first one came back, and a paid cut-out was thrown away
  const r = spawnSync(PY, ['-c', `
import json, os, shutil, sys, tempfile, types
sys.path.insert(0, ${JSON.stringify(CLOUD)})
import modal_bridge as B
job = tempfile.mkdtemp(prefix="answers-"); out = os.path.join(job, "out"); open(os.path.join(job, "a.jpg"), "wb").close()
def gone(xs):
    for x in xs:
        shutil.rmtree(out, ignore_errors=True); yield x
T = {"total": 1.0, "sam_track": 0, "vitmatte": 0, "models": 0}
class F:
    def remote(s, *a): return ("birefnet", 1, True)
    def map(s, models, batches): return gone([[(i, b"PNG", 0.1) for i, _ in b] for b in batches])
    def starmap(s, args): return gone([{"alphas": [b"PNG"], "depths": [b"PNG"], "video": b"MP4", "frames": 1, "gpu": "T4", "t": T, "note": "", "seed_k": 0} for _ in args])
B.fn = lambda name: F(); B.own_fn = lambda mod, name: F()
V = types.ModuleType("modal_video_matte"); V.put_video = lambda src: "v"; sys.modules["modal_video_matte"] = V
seg = {"k0": 0, "k1": 0, "ids": ["t0"], "seeds": [[0, "a.jpg"]]}
there = []
there.append(list(B.run_matte({"model": "m", "frames": [{"id": "f1", "file": "a.jpg"}]}, job)["frames"].values()))
there[-1] = [os.path.isfile(p) for p in there[-1]]
B.run_matte = lambda j, d: {"frames": {"0-0": os.path.join(job, "a.jpg")}}
there.append([os.path.isfile(p) for p in B.run_video_matte({"src": "s", "size": [1, 1], "segments": [seg]}, job)["frames"].values()])
there.append([os.path.isfile(x["file"]) for x in B.run_retime({"src": "s", "size": [1, 1], "runs": [{"k0": 0, "k1": 0, "speed": 0.5}]}, job)["runs"]])
there.append([os.path.isfile(p) for p in B.run_depth({"src": "s", "size": [1, 1], "segments": [seg]}, job)["frames"].values()])
shutil.rmtree(job); print(json.dumps(there))
`], { encoding: 'utf8', env: { ...process.env, STUDIO_CLOUD: 'off' } });
  assert.strictEqual(r.status, 0, r.stderr); assert.deepStrictEqual(JSON.parse(r.stdout.trim().split('\n').pop()), [[true], [true], [true], [true]], 'the cut-out, the video cut-out, slow motion and depth each keep their answers');
}
console.log('cloud tests passed');
