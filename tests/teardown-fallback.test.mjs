// A rea-video that is there but does not start (user test, finding 8: the program was on the PATH, its Python module
// was gone) must not stop a breakdown or pass the Setup check:
// - kit/teardown.mjs falls back to the built-in reader and says so in one plain line
// - kit/setup.mjs reaState starts it, so "there" is not "ready", and --only rea installs it again
// - the page gets a Fix it button for it, with no command in its text
//   node tests/teardown-fallback.test.mjs   (needs ffmpeg and the kit's Python; npm run check runs it too)
import assert from 'assert';
import { spawnSync, execFileSync } from 'child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const TMP = mkdtempSync(join(tmpdir(), 'td-fallback-'));
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
// the built-in reader needs ffmpeg and the kit's Python (OpenCV); without them (the CI check job) only the Setup and page checks run, smoke runs the rest
const PY = process.env.PYTHON || 'python3';
const canRead = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0 && spawnSync(PY, ['-c', 'import cv2, numpy'], { stdio: 'ignore' }).status === 0;
// stand-ins for rea-video: one that fails the way a missing module does (and, asked for a breakdown, leaves a
// part-written breakdown.json behind first), one that starts
const stub = (name, body) => { const f = join(TMP, name + (process.platform === 'win32' ? '.cmd' : '')); writeFileSync(f, process.platform === 'win32' ? `@echo off\r\n${body.win}\r\n` : `#!/bin/sh\n${body.sh}\n`); chmodSync(f, 0o755); return f; };
const BROKEN = stub('rea-broken', { sh: '[ "$3" = "-o" ] && mkdir -p "$4" && echo "{" > "$4/breakdown.json"\necho "ModuleNotFoundError: No module named \'rea_video\'" >&2\nexit 1', win: 'if "%3"=="-o" ( mkdir %4 & echo { > %4\\breakdown.json )\r\necho ModuleNotFoundError 1>&2\r\nexit /b 1' });
const WORKS = stub('rea-works', { sh: 'exit 0', win: 'exit /b 0' });

try {
  if (!canRead) console.log('skip teardown fallback run: needs ffmpeg and the kit\'s Python');
  else await t('teardown: a rea-video that does not start falls back to the built-in reader, with one plain line', async () => {
    const clip = join(TMP, 'ref.mp4'), out = join(TMP, 'out');
    execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=320x568:rate=24:duration=2', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2', '-shortest', '-pix_fmt', 'yuv420p', clip]);
    const r = spawnSync(process.execPath, [join(ROOT, 'kit', 'teardown.mjs'), clip, '--out', out, '--no-asr', '--no-ocr', '--no-scenes'], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, REA_VIDEO: BROKEN }, timeout: 240e3 });
    const log = r.stdout + r.stderr;
    assert.strictEqual(r.status, 0, log.split('\n').slice(-12).join('\n'));
    const notes = log.split('\n').filter(l => /rea-video did not run/.test(l));
    assert.strictEqual(notes.length, 1, 'one line says so: ' + notes.join(' | '));
    assert.ok(/built-in reader/.test(notes[0]) && !/—|Traceback/.test(notes[0]), notes[0]);
    assert.ok(existsSync(join(out, 'fallback.json')) && existsSync(join(out, 'Reel.md')), 'the built-in reader wrote the recipe');
    assert.ok(/fallback/.test(readFileSync(join(out, 'Reel.md'), 'utf8')), 'the recipe says which reader made it (Studio shows "Read by the built-in analyzer" from this)');
    assert.ok(/teardown\.py"? analyze/.test(r.stdout), 'the built-in reader ran');
    assert.ok(!existsSync(join(out, 'videomd', 'breakdown.json')), 'what rea-video left behind is gone, so the page does not say rea-video read it');
  });

  await t('setup: rea-video counts as ready only when it starts', async () => {
    // each state in its own process: the answer is kept for half a minute per path
    const state = bin => spawnSync(process.execPath, ['-e', 'import("./kit/setup.mjs").then(m => console.log(m.reaState("python3")))'], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, REA_VIDEO: bin } }).stdout.trim();
    assert.strictEqual(state(BROKEN), 'broken');
    assert.strictEqual(state(WORKS), 'ready');
    const src = readFileSync(join(ROOT, 'kit', 'setup.mjs'), 'utf8');
    assert.ok(/reaState\(p2\) === 'broken'\) sh\(p2, \['-m', 'pip', 'install', '--quiet', '--force-reinstall', '--no-deps', REA_PKG\]/.test(src), '--only rea puts a broken rea-video in again');
  });

  await t('the page: Fix it for rea-video is an Install step, and its text carries no command', async () => {
    const FX = await import('../kit/studio/fixes.mjs');
    assert.strictEqual(FX.stepOf('rea'), 'rea');
    const d = FX.describe('rea'); assert.ok(d.install && !/npm |pip |setup:all/.test(d.label + d.why), d.why);
    const web = f => readFileSync(join(ROOT, 'kit', 'studio', 'web', 'src', f), 'utf8');
    // one Fix it for a stopped breakdown (TeardownFix), in all three places; on Start a failed link's own fix counts too
    assert.strictEqual(web('Reference.jsx').match(/TeardownFix\(\{ V, apply \}\)/g).length, 2); assert.ok(/TeardownFix\(\{ V, apply, own: failed\.fix \}\)/.test(web('RecreateStart.jsx')));
    assert.ok(/const id = own \|\| teardownFix\(V\); return id \? <FixActions V=\{V\} id=\{id\} label="Fix it"/.test(web('Fix.jsx')));
    // a broken rea-video does not stop a breakdown, so it is not offered there: only beside a breakdown the built-in reader read
    assert.ok(!/rea/.test(web('Fix.jsx').match(/export const teardownFix = .*/)[0]), 'a stopped breakdown does not blame rea-video');
    assert.ok(/fallback && !fixes\.includes\('rea'\)[^\n]*label=\{reaBroken \? 'Fix it' : undefined\}/.test(web('Reference.jsx')), 'Fix it for rea-video where it is the cause');
  });
  console.log(`\nteardown-fallback: ${n} tests passed`);
} finally { rmSync(TMP, { recursive: true, force: true }); }
