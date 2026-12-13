// The person matte checked after it is made (kit/matte_check.py, Higgsfield 5.2 and 16), on a synthetic person that moves: the good matte passes; one written
// in TV range (the see-through hat: the body reads 0.92), one a frame late (a chunk resumed after a seek) and one short of frames fail, each in plain words;
// and the head box on every frame comes from the matte. kit/mask.py runs it on every matte it makes and keeps it in mask.json "checks".
// Run: node tests/matte-check.test.mjs   (part of npm run check; needs ffmpeg and a Python with numpy, and says so without)
import assert from 'assert';
import { execFileSync, spawnSync } from 'child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { PY } from '../kit/logo-fetch.mjs';
const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), work = mkdtempSync(join(tmpdir(), 'matte-check-'));
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok ' + name); };
if (spawnSync(PY, ['-c', 'import numpy'], { stdio: 'ignore' }).status !== 0) { console.log('skipped: needs a Python with numpy'); process.exit(0); }
try {
  writeFileSync(join(work, 'gen.py'), `import subprocess, sys, numpy as np
W, H, N, out = 1080, 1920, 72, sys.argv[1]
def enc(path, frames, gray=True, extra=()):
    p = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "gray" if gray else "rgb24", "-s", f"{W}x{H}", "-r", "24", "-i", "-", *extra, path], stdin=subprocess.PIPE)
    for f in frames: p.stdin.write(f.tobytes())
    p.stdin.close(); p.wait()
src, mat = [], []
for i in range(N):
    x = int(300 + 220 * np.sin(i / 5)); y = int(700 + 60 * np.sin(i / 3))
    s = np.full((H, W, 3), 40, np.uint8); s[y:y + 900, x:x + 420] = (230, 190, 160); src.append(s)
    m = np.zeros((H, W), np.uint8); m[y:y + 900, x:x + 420] = 255; mat.append(m)
ff = ("-c:v", "ffv1", "-pix_fmt", "gray")
enc(out + "/src.mp4", src, gray=False, extra=("-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p"))
enc(out + "/good.mkv", mat, extra=ff); enc(out + "/late.mkv", [mat[0]] + mat[:-1], extra=ff)
enc(out + "/tv.mkv", [(16 + m.astype(np.float32) * (219 / 255)).astype(np.uint8) for m in mat], extra=ff); enc(out + "/short.mkv", mat[:-6], extra=ff)
# a title window in the middle: the matte only there, off before and after (kit/mask.py clears frames outside the windows)
win = lambda ms: [m if 14 <= i <= 56 else np.zeros_like(m) for i, m in enumerate(ms)]
enc(out + "/windowed.mkv", win(mat), extra=ff); enc(out + "/windowed-late.mkv", win([mat[0]] + mat[:-1]), extra=ff)
`);
  execFileSync(PY, [join(work, 'gen.py'), work]);
  const check = m => JSON.parse(execFileSync(PY, [join(ROOT, 'kit', 'matte_check.py'), join(work, `${m}.mkv`), join(work, 'src.mp4')]).toString().trim().split('\n').pop());
  t('a good matte: the body 1.00 and the wall 0.00, as many frames as the picture, on its own frame', () => {
    const c = check('good'); assert.deepStrictEqual([c.ok, c.range.body, c.range.wall, c.frames.ok, c.align.best, c.why], [true, 1, 0, true, 0, []]);
  });
  t('the see-through person: a matte in TV range reads 0.92 and fails', () => {
    const c = check('tv'); assert.strictEqual(c.ok, false); assert.ok(c.range.body < 0.95, JSON.stringify(c.range)); assert.match(c.why[0], /the person is see-through \(a matte written in TV range reads about 0\.92\)/);
  });
  t('a matte one frame late fails: it moves one frame after the picture', () => {
    const c = check('late'); assert.strictEqual(c.ok, false); assert.strictEqual(c.align.best, -1); assert.match(c.why.join(' '), /moves one frame after the picture/);
  });
  // take 2 v8 (12-13): a matte on its own frame but only inside title windows read "one frame after the picture": the frame it
  // switches off paired with the picture's last change before it. The window edges are no evidence of a lag either way.
  t('a good matte inside a title window only is on its own frame; a late one there still fails', () => {
    const c = check('windowed'); assert.deepStrictEqual([c.ok, c.align.best, c.why], [true, 0, []], JSON.stringify(c.align));
    const l = check('windowed-late'); assert.strictEqual(l.align.best, -1, JSON.stringify(l.align)); assert.match(l.why.join(' '), /moves one frame after the picture/);
  });
  t('a matte short of frames fails: frame n of one is not frame n of the other', () => { const c = check('short'); assert.deepStrictEqual([c.ok, c.frames.matte, c.frames.source], [false, 66, 72]); });
  t('the head box on every frame comes from the matte: the top of the person and its sides', () => {
    const b = check('good').heads.boxes; assert.strictEqual(b.length, 72); assert.deepStrictEqual(b[0], [300, 700, 720, 1035]);
    for (let i = 0; i < 72; i += 9) { const x = Math.round(300 + 220 * Math.sin(i / 5)), y = Math.round(700 + 60 * Math.sin(i / 3)); assert.ok(Math.abs(b[i][0] - x) <= 8 && Math.abs(b[i][1] - y) <= 8, `frame ${i}: ${b[i]} against ${x}, ${y}`); }
  });
  t('kit/mask.py checks every matte it makes and keeps it in mask.json', () => { const src = readFileSync(join(ROOT, 'kit', 'mask.py'), 'utf8'); assert.ok(src.includes('meta["checks"] = matte_check.check(a.out, a.src,') && src.includes('WARNING: the person cut-out:')); });
  console.log(`\nmatte check: ${n} tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
