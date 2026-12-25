// kit/check-tools.mjs: a part left out for a missing tool is found in a passing file's output, and an ordinary test about skipping is not.
// No Chrome, no ffmpeg. Run: node tests/check-tools.test.mjs   (part of npm run check)
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { files, run, shard, skips } from '../kit/check-tools.mjs';

for (const l of ['skipped: no Chrome to draw frames with', 'skip: no ffmpeg for the frame read', '(noise finder skipped: no ffmpeg)', 'skipped the frames: no Chrome or no Python with Pillow and numpy',
  '  note: skipped (Pillow is not installed on this Python)', 'ok 3 - a see-through render # SKIP no ffmpeg', '# skipped 2', 'ℹ skipped 1',
  'Chrome canvas unavailable in this sandbox', 'no Chrome for drawn lists', 'no Chrome for drawn captions', 'no Chrome to draw pile onsets', 'note: no Chrome to draw frames with: the drawn captions are not checked',
  'note: no Chrome, so the page itself was not drawn', '  (no Python transcriber here: faster-whisper is missing)', 'skip: no node packages for the server test', 'note: git cannot list the files of the kit here, so its modules were not checked'])
  assert.equal(skips('ok one\n' + l + '\nok two').length, 1, 'not found: ' + l);
for (const l of ['ok skipped shots and empty reels say nothing', 'ok a one-off with no ffmpeg call is skipped', '✔ the frames are skipped without Chrome (3ms)', '# skipped 0', 'ℹ skipped 0',
  'ok a card with no Chrome is skipped and said', 'ok no FFmpeg: the clip is not checked', '# Subtest: past an edge the panel is clipped or not drawn'])
  assert.deepEqual(skips(l), [], 'taken for a missing tool: ' + l);
assert.deepEqual(skips('ok 23 - the real engine # SKIP HyperFrames is not installed (npm run hyperframes:setup)\n# skipped 1'), [], 'a setup of its own is a note');
assert.equal(skips('ok 1 - a # SKIP HyperFrames is not installed\nok 2 - b # SKIP no ffmpeg\n# skipped 2').length, 1, 'and never hides a missing tool');
assert.deepEqual(skips('ok 1 - a # SKIP HyperFrames is not installed\n# skipped 2'), ['2 skipped, 1 of them named'], 'nor a skip that no line names');
assert.deepEqual(skips('skip a real fast mask (needs the birefnet-lite weights and the memory for them; off in CI)'), [], 'the weights stay out');
assert.equal(skips('skip: a real fast mask needs ffmpeg, and rembg with onnxruntime in effects/.venv (npm run effects:setup)').length, 1, 'rembg does not');
const list = files();
for (const f of ['clip-sync.test.mjs', 'scene-hold.test.mjs', 'judge.test.mjs', 'hyperframes.test.mjs', 'book-gates-render-review.test.mjs', 'teardown-extras.test.mjs', 'studio-sizes.test.mjs', 'py-utf8.test.mjs']) assert.ok(list.includes(f), f + ' is not picked');
assert.ok(!list.includes('clip-sound.test.mjs'), 'smoke runs clip-sound already');
for (const n of [1, 2, 3]) assert.deepEqual(Array.from({ length: n }, (_, k) => shard(list, `${k + 1}/${n}`)).flat().sort(), list, n + ' shards are every file, once');
for (const s of ['', '1', '0/2', '3/2', '1/-2', '-1/2', '1/2/extra', '1.5/2', 'a/b', '1/0']) assert.throws(() => shard(list, s), /--shard/, 'taken for a shard: ' + s);
for (const a of [['--shard'], ['--shard', '1/2/extra']]) { const r = spawnSync(process.execPath, [fileURLToPath(new URL('../kit/check-tools.mjs', import.meta.url)), ...a], { encoding: 'utf8' }); assert.equal(r.status, 1); assert.match(r.stderr, /it is k\/n/); }

// a late file fails and is stopped with what it started; a tool that fails is a failure here and a skip in the check job
const d = mkdtempSync(join(tmpdir(), 'check-tools-')), file = (name, body) => { const f = join(d, name); writeFileSync(f, body); return f; };
const gone = pid => { try { process.kill(pid, 0); return false; } catch { return true; } };
try {
  const child = "import { spawn } from 'node:child_process'; const c = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'inherit' }); console.log('child ' + c.pid);";
  const slow = await run(file('slow.mjs', child + ' setInterval(() => {}, 1000);'), 3000);
  assert.equal(slow.code, 'late', slow.out); assert.match(slow.out, /stopped after 3 s/);
  const pid = +/child (\d+)/.exec(slow.out)[1]; for (let i = 0; i < 50 && !gone(pid); i++) await new Promise(r => setTimeout(r, 100)); assert.ok(gone(pid), 'what the file started is stopped with it');
  const tools = JSON.stringify(new URL('./fixtures/tools.cjs', import.meta.url).href), f = file('tool.mjs', `import { left } from ${tools}; left('the reader does not work');`);
  const strict = await run(f); assert.notEqual(strict.code, 0); assert.match(strict.out, /left out where every tool is installed: the reader does not work/);
  const env = { ...process.env }; delete env.CHECK_TOOLS; const light = spawnSync(process.execPath, [f], { env, encoding: 'utf8' }); assert.deepEqual([light.status, light.stdout.trim()], [0, 'skip: the reader does not work']);
  assert.equal((await run(file('fine.mjs', "console.log('ok a')"))).code, 0);
} finally { rmSync(d, { recursive: true, force: true }); }
console.log('CHECK TOOLS TEST PASS');
