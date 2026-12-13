// Every reel carries one set of colour tags (tv range, BT.709) from its first frame. Take 2 (12-12): the effects pass's picture
// (vendored fx.py, from raw RGB) had none and B-roll had BT.709, so the Modal chunks of the reel took whichever their first frame
// had and the joined reel-fx changed tags at frame 136; ffmpeg rebuilt its filter graph there and frame-exact reads were off.
// kit/assemble.cjs tags its output; effects/fx_runner.py makes fx.py encode with the BT.709 matrix and tag it.
// Run: node --test test/colour-tags.test.mjs (needs ffmpeg; skips without it)
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const FF = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0;
const tags = f => execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'frame=color_range,color_space,color_primaries,color_transfer', '-of', 'csv=p=0', f], { encoding: 'utf8' }).trim().split(/\r?\n/).map(l => l.replace(/,+$/, ''));

// A Modal chunk is a reel of its own (kit/cloud/render-chunks.mjs), joined to the others with -c copy: one with no B-roll in it
// came out untagged and one with B-roll came out tagged. Both kinds have to come out the same.
test('a reel made only from an untagged picture, and one with tagged B-roll in it, both come out tv / BT.709 on every frame', { skip: !FF && 'no ffmpeg' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'th-tags-')), ff = a => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a]);
  try {
    ff(['-f', 'lavfi', '-i', 'color=c=0x2a2a2a:s=540x960:r=24:d=2', '-f', 'lavfi', '-i', 'sine=f=220:r=48000', '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', join(dir, 'head.mp4')]); // no tags, as fx.py wrote it
    ff(['-f', 'lavfi', '-i', 'color=c=0x806040:s=540x960:r=24:d=2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', join(dir, 'broll.mp4')]);
    assert.equal(tags(join(dir, 'head.mp4'))[0], 'unknown,unknown,unknown,unknown', 'the fixture starts untagged');
    for (const [name, inserts] of [['no B-roll', []], ['B-roll', [{ file: 'broll.mp4', at: 1, dur: 0.5, in: 0, place: 'full' }]]]) {
      writeFileSync(join(dir, 'cut.json'), JSON.stringify({ segs: [{ file: 'head.mp4', in: 0, out: 2 }], tail: 0, punch: false, beatSync: false, vignette: false, inserts }));
      execFileSync(process.execPath, [join(ROOT, 'kit', 'assemble.cjs'), 'out.mp4'], { cwd: dir, env: { ...process.env, NOSFX: '1', NOBED: '1', STUDIO_CLOUD: 'off' }, stdio: 'pipe' });
      const t = tags(join(dir, 'out.mp4')), off = t.map((x, i) => [i, x]).filter(([, x]) => x !== 'tv,bt709,bt709,bt709');
      assert.ok(t.length >= 40, name + ': frames: ' + t.length);
      assert.deepEqual(off.slice(0, 3), [], `${name}: ${off.length} of ${t.length} frames are not tv,bt709,bt709,bt709, first at frame ${off.length ? off[0][0] : '-'} (${off.length ? off[0][1] : ''})`);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the effects pass encodes with the BT.709 matrix and tags it (fx_runner patch on the vendored fx.py)', () => {
  // the runner's patches applied as effects/fx_runner.py load() does: old text replaced by new where it is found
  let fx = readFileSync(join(ROOT, 'effects', 'vendor', 'claude-video-effects', 'scripts', 'fx.py'), 'utf8').replace(/\r\n/g, '\n');
  for (const m of readFileSync(join(ROOT, 'effects', 'fx_runner.py'), 'utf8').replace(/\r\n/g, '\n').matchAll(/\("""([\s\S]*?)""",\s*"""([\s\S]*?)"""\)/g)) fx = fx.split(m[1]).join(m[2]);
  const enc = fx.slice(fx.indexOf("enc = subprocess.Popen(['ffmpeg'"), fx.indexOf("print('Pass 2: adding the effects"));
  assert.match(enc, /'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,setparams=range=tv:colorspace=bt709:color_primaries=bt709:color_trc=bt709'/, 'the encoder converts with BT.709 and tags the frames: ' + enc);
  assert.match(fx, /f'fps=\{fr\},scale=\{W\}:\{H\}:flags=bicubic\+accurate_rnd\+full_chroma_int,format=rgb24'/, 'and the picture is read with exact rounding');
  assert.match(enc, /'-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709'/, 'and tags it');
});

test('the quick render tags its chunks the same way, so the rough and the final read the same colours', () => {
  const src = readFileSync(join(ROOT, 'kit', 'cloud', 'composite.py'), 'utf8');
  assert.match(src, /"-color_range","tv","-colorspace","bt709","-color_primaries","bt709","-color_trc","bt709"/, 'kit/cloud/composite.py tags each quick chunk tv / BT.709');
});

// Take 2 v7 (row 6386e5e6): the reel with effects came out about 3.5 luma levels darker than its picture. A caption layer
// with alpha makes ffmpeg draw the reel in RGBA, and its default scaler loses about one level on each YUV to RGB and back;
// the effects pass's picture had no transfer or primaries tags, and ffmpeg 8 takes the encode's tags from the frames.
const means = f => { const b = execFileSync('ffmpeg', ['-v', 'error', '-i', f, '-frames:v', '36', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 28 }), t = [0, 0, 0]; for (let i = 0; i < b.length; i++) t[i % 3] += b[i]; return t.map(v => v / (b.length / 3)); };
test('the effects path keeps the picture\'s levels, colours and tags through a caption layer with alpha', { skip: !FF && 'no ffmpeg' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'th-levels-')), ff = a => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a]);
  try {
    // a skin-toned picture with grain, untagged in transfer and primaries as fx.py wrote it, and a clear caption frame
    ff(['-f', 'lavfi', '-i', 'color=c=0x9a6a52:s=540x960:r=24:d=2,noise=alls=40:allf=t', '-f', 'lavfi', '-i', 'sine=f=220:r=48000', '-shortest', '-c:v', 'libx264', '-crf', '12', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_range', 'tv', '-c:a', 'aac', join(dir, 'head.mp4')]);
    ff(['-f', 'lavfi', '-i', 'color=c=black@0:s=1080x1920,format=rgba', '-frames:v', '1', join(dir, 'clear.png')]);
    // the effects pass's picture tags its matrix; a picture with no tags at all (a phone clip, a generated one) must come out the same
    // colours too, with the caption layer (the reel goes through RGBA) and without one (it stays YUV, so a wrong label shows)
    ff(['-f', 'lavfi', '-i', 'color=c=0x9a6a52:s=540x960:r=24:d=2,noise=alls=40:allf=t', '-c:v', 'libx264', '-crf', '12', '-pix_fmt', 'yuv420p', join(dir, 'raw.mp4')]); // no tags at all
    for (const [name, src, tagged, overlay] of [['matrix tagged, captions', 'head.mp4', ['-colorspace', 'bt709', '-color_range', 'tv'], 'clear.png'], ['untagged, captions', 'raw.mp4', [], 'clear.png'], ['untagged, no captions', 'raw.mp4', [], undefined]]) {
      writeFileSync(join(dir, 'cut.json'), JSON.stringify({ segs: [{ file: 'head.mp4', in: 0, out: 2 }], tail: 0, punch: false, beatSync: false, vignette: false, inserts: [], overlay }));
      ff(['-i', join(dir, src), '-vf', 'scale=1080:1920:flags=bicubic+accurate_rnd+full_chroma_int', '-c:v', 'libx264', '-crf', '12', '-pix_fmt', 'yuv420p', ...tagged, join(dir, 'base-fx.mp4')]);
      execFileSync(process.execPath, [join(ROOT, 'kit', 'assemble.cjs'), 'out.mp4'], { cwd: dir, env: { ...process.env, BASE: join(dir, 'base-fx.mp4'), NOSFX: '1', NOBED: '1', STUDIO_CLOUD: 'off' }, stdio: 'pipe' });
      // red, green and blue each within half a level: a range or matrix labelled wrong on the way moves them apart
      const a = means(join(dir, 'base-fx.mp4')), b = means(join(dir, 'out.mp4'));
      assert.ok(a.every((v, i) => Math.abs(b[i] - v) < 0.5), `${name}: mean R G B ${a.map(v => v.toFixed(2))} in, ${b.map(v => v.toFixed(2))} out`);
      assert.deepEqual([...new Set(tags(join(dir, 'out.mp4')))], ['tv,bt709,bt709,bt709'], name + ': every frame tagged tv / BT.709');
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
