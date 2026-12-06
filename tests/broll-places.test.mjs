// Two more ways a B-roll clip sits on the reel (fleet 7, 44; brief26 F4), kit/broll-places.cjs: "stacked-bands", the clip in a band above
// and a band below you with you in a band across the middle that holds your face for the whole span, and "flicker", the clip strobing in
// against the picture under it for five frames before it holds. Each is drawn by kit/assemble.cjs on a synthetic clip here, each is in
// Studio's B-roll menu with its use, and the bands are laid out again inside a 4:5 frame. ("framed-flat" is the framed cards of
// kit/split.cjs: kit/look.cjs frameOf already gives them a flat backdrop in the reel's colours.)
// Run: node tests/broll-places.test.mjs   (needs ffmpeg)
import assert from 'assert';
import { execFileSync } from 'child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit');
const BP = require('../kit/broll-places.cjs'), SPL = require('../kit/split.cjs'), IG = require('../kit/insert-gaps.cjs'), U = require('../kit/effect-use.cjs'), LANE = await import('../kit/studio/lane.mjs');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
// a face that moves a little over the span: [x0, y0 (eyebrows), x1, y1 (chin), crown], 24 a second
const face = (i, d = 0) => [380, 700 + d, 700, 1080 + d, 600 + d], fz = { fps: 24, zones: Array.from({ length: 72 }, (_, i) => face(i, i < 36 ? 0 : 40)) };
const inside = (g, y0, y1) => [g.face, ...g.clips.map(([a, b]) => ({ y0: a, y1: b }))].every(b => b.y0 >= y0 && b.y1 <= y1 && b.y1 > b.y0);
const d = mkdtempSync(join(tmpdir(), 'broll-places-'));
try {
  await t('the bands: your face band holds the face for the whole span (top of the head to under the chin), the clip in a band above and below', () => {
    const g = BP.bands({ at: 0, dur: 3 }, fz, null);
    assert.ok(g.face.y0 <= 600 && g.face.y1 >= 1120, JSON.stringify(g.face)); assert.strictEqual(g.clips.length, 2); assert.ok(inside(g, 0, 1920));
    assert.deepStrictEqual([g.clips[0][0], g.clips[1][1]], [0, 1920], 'the clip bands reach the edges of the frame');
    const none = BP.bands({ at: 0, dur: 1, faceY: 0.4 }, null, null); assert.ok(none.face.y0 < 768 && none.face.y1 > 768 && inside(none, 0, 1920), 'no face track: round faceY');
    const big = BP.bands({ at: 0, dur: 1 }, { fps: 24, zones: [[100, 150, 980, 1800, 60]] }, null); assert.deepStrictEqual(big.clips, [], 'a face that fills the frame leaves no room: the clip is not drawn over it');
  });
  await t('on a 4:5 version the bands are laid out again inside its frame, none cut off', () => {
    const fr = { y0: 285, h: 1350 }, g = BP.bands({ at: 0, dur: 3 }, fz, fr);
    assert.ok(inside(g, 285, 1635), JSON.stringify(g)); assert.ok(g.face.y0 <= 600 && g.face.y1 >= 1120); assert.deepStrictEqual([g.clips[0][0], g.clips[g.clips.length - 1][1]], [285, 1635]);
  });
  await t('drawn by kit/assemble.cjs on a synthetic clip: the bands round your face, and the flicker frame by frame', () => {
    const ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a], { cwd: d });
    ff('-f', 'lavfi', '-i', 'color=c=gray:s=64x64:r=24', '-f', 'lavfi', '-i', 'sine=f=220:sample_rate=48000', '-t', '3.5', '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'pcm_s16le', 'src.mov');
    ff('-f', 'lavfi', '-i', 'color=c=0x202020:s=1080x1920:r=24:d=3.5', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', 'base.mp4');
    ff('-f', 'lavfi', '-i', 'color=c=0xe8e8e8:s=320x180:r=24:d=3', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', 'ins.mp4');
    writeFileSync(join(d, 'facezone.json'), JSON.stringify(fz)); writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS={"flips":[]};\n');
    writeFileSync(join(d, 'cut.json'), JSON.stringify({ segs: [{ file: 'src.mov', in: 0, out: 3 }], tail: 0.3, glitch: false, grade: false, vignette: false, punch: false,
      inserts: [{ file: 'ins.mp4', at: 0.5, dur: 1, place: 'stacked-bands' }, { file: 'ins.mp4', at: 1.75, dur: 0.75, place: 'flicker' }] }));
    const env = { ...process.env, BASE: 'base.mp4', NOSFX: '1', NOBED: '1', STUDIO_CLOUD: 'off' }; delete env.OVL_OFF;
    execFileSync(process.execPath, [join(KIT, 'assemble.cjs'), 'out.mp4'], { cwd: d, env, stdio: 'pipe' });
    const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', join(d, 'out.mp4'), '-vf', 'scale=108:192:flags=area,format=gray', '-f', 'rawvideo', '-'], { maxBuffer: 1 << 26 }), px = 108 * 192;
    const lum = (f, y) => raw[f * px + Math.round(y / 10) * 108 + 54]; // the middle of row y (in 1080x1920) of frame f
    const g = BP.bands({ at: 0.5, dur: 1 }, fz, null), f0 = 24; // a frame inside the bands
    assert.ok(lum(f0, (g.face.y0 + g.face.y1) / 2) < 70, 'your face band shows you');
    assert.ok(lum(f0, g.clips[0][0] + 60) > 180 && lum(f0, g.clips[1][1] - 60) > 180, 'the clip above and below');
    assert.ok(lum(6, 300) < 70, 'before it, you');
    const n0 = Math.round(1.75 * 24), seen = [0, 1, 2, 3, 4, 5, 6].map(k => lum(n0 + k, 300) > 180);
    assert.deepStrictEqual(seen, [true, false, true, false, true, true, true], 'the clip and the picture under it take turns for five frames, then it holds');
  });
  await t('in Studio\'s B-roll menu and the agent\'s tool, each with its use; kit/assemble.cjs knows them and closes a gap before them', () => {
    for (const p of ['stacked-bands', 'flicker']) {
      assert.ok(LANE.PLACES.includes(p) && LANE.PLACE_LABEL[p] && SPL.PLACES.includes(p), p);
      assert.deepStrictEqual(U.useErrs(U.useOf('cutaway:' + p)), [], p); assert.ok(IG.covers({ file: 'x.mp4', dur: 1, place: p }), p);
    }
    assert.ok(/enum: \['full', 'top', 'pip', 'frame', 'card', 'stacked-bands', 'flicker'\]/.test(readFileSync(join(KIT, 'mcp.mjs'), 'utf8')), 'fill_slot takes them');
    const asm = readFileSync(join(KIT, 'assemble.cjs'), 'utf8'); assert.ok(asm.includes('BP.drawBands(') && asm.includes('BP.flickerOn('), 'one thin call each in kit/assemble.cjs');
  });
  console.log(`\nb-roll places: ${n} tests passed`);
} finally { rmSync(d, { recursive: true, force: true }); }
