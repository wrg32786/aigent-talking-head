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
const tags = f => execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'frame=color_range,color_space', '-of', 'csv=p=0', f], { encoding: 'utf8' }).trim().split(/\r?\n/).map(l => l.replace(/,+$/, ''));

// A Modal chunk is a reel of its own (kit/cloud/render-chunks.mjs), joined to the others with -c copy: one with no B-roll in it
// came out untagged and one with B-roll came out tagged. Both kinds have to come out the same.
test('a reel made only from an untagged picture, and one with tagged B-roll in it, both come out tv / BT.709 on every frame', { skip: !FF && 'no ffmpeg' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'th-tags-')), ff = a => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a]);
  try {
    ff(['-f', 'lavfi', '-i', 'color=c=0x2a2a2a:s=540x960:r=24:d=2', '-f', 'lavfi', '-i', 'sine=f=220:r=48000', '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', join(dir, 'head.mp4')]); // no tags, as fx.py wrote it
    ff(['-f', 'lavfi', '-i', 'color=c=0x806040:s=540x960:r=24:d=2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', join(dir, 'broll.mp4')]);
    assert.equal(tags(join(dir, 'head.mp4'))[0], 'unknown,unknown', 'the fixture starts untagged');
    for (const [name, inserts] of [['no B-roll', []], ['B-roll', [{ file: 'broll.mp4', at: 1, dur: 0.5, in: 0, place: 'full' }]]]) {
      writeFileSync(join(dir, 'cut.json'), JSON.stringify({ segs: [{ file: 'head.mp4', in: 0, out: 2 }], tail: 0, punch: false, beatSync: false, vignette: false, inserts }));
      execFileSync(process.execPath, [join(ROOT, 'kit', 'assemble.cjs'), 'out.mp4'], { cwd: dir, env: { ...process.env, NOSFX: '1', NOBED: '1', STUDIO_CLOUD: 'off' }, stdio: 'pipe' });
      const t = tags(join(dir, 'out.mp4')), off = t.map((x, i) => [i, x]).filter(([, x]) => x !== 'tv,bt709');
      assert.ok(t.length >= 40, name + ': frames: ' + t.length);
      assert.deepEqual(off.slice(0, 3), [], `${name}: ${off.length} of ${t.length} frames are not tv,bt709, first at frame ${off.length ? off[0][0] : '-'} (${off.length ? off[0][1] : ''})`);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the effects pass encodes with the BT.709 matrix and tags it (fx_runner patch on the vendored fx.py)', () => {
  // the runner's patches applied as effects/fx_runner.py load() does: old text replaced by new where it is found
  let fx = readFileSync(join(ROOT, 'effects', 'vendor', 'claude-video-effects', 'scripts', 'fx.py'), 'utf8').replace(/\r\n/g, '\n');
  for (const m of readFileSync(join(ROOT, 'effects', 'fx_runner.py'), 'utf8').replace(/\r\n/g, '\n').matchAll(/\("""([\s\S]*?)""",\s*"""([\s\S]*?)"""\)/g)) fx = fx.split(m[1]).join(m[2]);
  const enc = fx.slice(fx.indexOf("enc = subprocess.Popen(['ffmpeg'"), fx.indexOf("print('Pass 2: adding the effects"));
  assert.match(enc, /'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p'/, 'the encoder converts with BT.709: ' + enc);
  assert.match(enc, /'-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709'/, 'and tags it');
});

test('the quick render tags its chunks the same way, so the rough and the final read the same colours', () => {
  const src = readFileSync(join(ROOT, 'kit', 'cloud', 'composite.py'), 'utf8');
  assert.match(src, /"-color_range","tv","-colorspace","bt709","-color_primaries","bt709","-color_trc","bt709"/, 'kit/cloud/composite.py tags each quick chunk tv / BT.709');
});
