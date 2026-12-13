// A blend at a cut is made of real frames: the shot before held its last frame for the blend (tpad stop_mode=clone),
// so for 0.3 s after each cut his mouth was a still frame over new words. Now it goes on past its out point, read from its own file
// (kit/handles.cjs); a shot whose file has no room there ends on a hard cut. Studio blends a single take only at its hook and call to
// action by default, two or more takes where the topic or the take changes, and a timing taken back brings every seam back.
// Synthetic clips: a white bar that moves 2 px a frame on black, and black. Run: node tests/no-frozen-blend.test.mjs
import assert from 'assert';
import { execFileSync } from 'child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), KIT = join(dirname(dirname(fileURLToPath(import.meta.url))), 'kit');
const d = mkdtempSync(join(tmpdir(), 'blend-')), clips = join(d, 'clips'); mkdirSync(clips); process.env.STUDIO_DIR = join(d, 'studio');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
const ff = (name, src) => execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', src, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', join(clips, name)]);
// the bar's left edge is at 20 + 2 N px (N: the frame), in a 270 x 480 picture
const bar = s => `color=c=black:s=270x480:r=24:d=${s},geq=lum='if(between(X\\,20+2*N\\,29+2*N)\\,235\\,16)':cb=128:cr=128`;
ff('a.mp4', bar(4)); ff('short.mp4', bar(2)); ff('b.mp4', 'color=c=black:s=270x480:r=24:d=3');
// the bar's place in each frame of a picture (its brightest column, at 270 wide), and how bright it is
function bars(file, from, to) {
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-vf', `select='between(n\\,${from}\\,${to})',scale=270:480,format=gray`, '-fps_mode', 'passthrough', '-f', 'rawvideo', '-'], { maxBuffer: 1 << 26 }), px = 270 * 480, out = [];
  for (let k = 0; k * px < raw.length; k++) { const col = new Array(270).fill(0); for (let y = 200; y < 280; y++) for (let x = 0; x < 270; x++) col[x] += raw[k * px + y * 270 + x]; const m = Math.max(...col); out.push({ x: col.indexOf(m), lum: m / 80 }); }
  return out;
}
function render(name, a) {
  const b = join(d, name, 'build'); mkdirSync(b, { recursive: true }); execFileSync('ln', ['-s', clips, join(d, name, 'clips')]);
  writeFileSync(join(b, 'cut.json'), JSON.stringify({ grade: false, vignette: false, tail: 0, segs: [{ file: `../clips/${a}`, in: 0, out: 2 }, { file: '../clips/b.mp4', in: 0, out: 2, transition: 'crossfade', transitionDur: 0.5 }] }));
  const log = execFileSync(process.execPath, [join(KIT, 'assemble.cjs'), 'base.mp4'], { cwd: b, encoding: 'utf8', env: { ...process.env, BASEONLY: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
  return { log, frames: bars(join(b, 'base.mp4'), 44, 56) };
}
try {
  await t('the handle: frames past the out point for the blend, or null when the file has none', () => {
    const HD = require('../kit/handles.cjs');
    assert.strictEqual(HD.frames({ out: 2 }, 4, { d: 0.5, lead: 0 }), 12); assert.strictEqual(HD.frames({ out: 2 }, 2.1, { d: 0.5, lead: 0 }), null, 'room for 2 frames, the blend needs 12');
    assert.strictEqual(HD.frames({ out: 2 }, 2.1, { d: 0.5, lead: 0.5 }), 0, 'a blend that plays before the cut needs none'); assert.strictEqual(HD.frames({ out: 2 }, 4, null), 0);
  });
  await t('the shot before keeps moving through the blend: real frames read past its out point, never its last frame held', () => {
    const { frames: f } = render('real', 'a.mp4'), blend = f.slice(4, 10); // frames 48 to 53: the first quarter of a second of the blend
    assert.ok(blend.every(x => x.lum > 40), 'the bar shows in the blend: ' + JSON.stringify(f));
    for (let k = 1; k < blend.length; k++) assert.ok(blend[k].x > blend[k - 1].x, `the bar moves on in the blend (frame ${48 + k}): ${JSON.stringify(f.map(x => x.x))}`);
  });
  await t('with no room past the out point the cut is hard, and the log says so', () => {
    const { log, frames: f } = render('short', 'short.mp4');
    assert.ok(f.slice(4).every(x => x.lum < 30), 'black from the cut on: ' + JSON.stringify(f));
    // the log names the file, how much it lacks and the fix (kit/handles.cjs shortage, since 12-08)
    assert.match(log, /cut at 2\.00 s: hard cut\. short\.mp4 needs 0\.500 s more after the out point\. Move the out point to 1\.500 s or earlier\./);
  });
  await t('a timing taken back brings every seam back, and the seams it made plain are named', () => {
    const SEC = require('../kit/sections.cjs'), cut = { transitionsWhen: 'hook-cta', segs: [{ in: 0, out: 1, section: 'hook' }, { in: 1, out: 2, section: 'body', transition: 'crossfade' }, { in: 2, out: 3, section: 'body', transition: 'whip' }, { in: 3, out: 4, section: 'cta', transition: 'zoom' }] };
    assert.strictEqual(SEC.applyTransitionsWhen(cut), 1); assert.deepStrictEqual(cut.segs.map(s => s.transition), [undefined, 'crossfade', 'cut', 'zoom']); assert.deepStrictEqual(SEC.plainSeams(cut), [2]);
    cut.transitionsWhen = 'every-cut'; SEC.applyTransitionsWhen(cut); assert.deepStrictEqual(cut.segs.map(s => s.transition), [undefined, 'crossfade', 'whip', 'zoom']); assert.deepStrictEqual(SEC.plainSeams(cut), []);
    assert.ok(/SEC\.plainSeams\(cut\)/.test(readFileSync(join(KIT, 'reel.cjs'), 'utf8')), 'the build log names them');
  });
  await t('Studio blends a single take at its hook and call to action only, unless the person asks for every cut', async () => {
    const C = await import('../kit/studio/core.mjs'), tw = s => { const a = C.compose(s).args, i = a.indexOf('--transitions-when'); return i < 0 ? null : a[i + 1]; };
    const one = { ...C.defaultState(), job: 'blend-one', footage: ['inbox/studio/blend-one/take.mp4'] }, two = { ...C.defaultState(), job: 'blend-two', footage: ['inbox/studio/blend-two/a.mp4', 'inbox/studio/blend-two/b.mp4'] };
    // AI-first Studio (the default since 12-08) decides no timing by itself: the agent or the person sets it. The old opt-in (STUDIO_MODE=gated) still does
    assert.deepStrictEqual([tw(one), tw(two)], [null, null], 'AI-first: nothing decided for them');
    const was = process.env.STUDIO_MODE; process.env.STUDIO_MODE = 'gated';
    try { assert.strictEqual(tw(one), 'hook-cta'); assert.strictEqual(tw(two), 'topic', 'two takes: where the topic or the take changes'); } finally { if (was === undefined) delete process.env.STUDIO_MODE; else process.env.STUDIO_MODE = was; }
    assert.deepStrictEqual(C.applyPatch(one, { transitionsWhen: 'every-cut' }).errs, []); assert.strictEqual(one.transitionsWhen, 'every-cut'); assert.strictEqual(tw(one), null, 'every cut is what the engine does by itself');
  });
  console.log(`\n${n} blend tests passed`);
} finally { rmSync(d, { recursive: true, force: true }); }
