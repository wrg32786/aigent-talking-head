// The colour drains out of a moment, under the titles (fleet 54): Will graded his own footage grey for the "grey drain" with a raw ffmpeg filter on
// a segment (cut.json "vf"), because a B-roll insert of it covered the titles behind his head. Ported as a finish of its own, drain (kit/beats.cjs
// FINISH): the colour leaves from a time over a length, as much as its strength says, built from numbers only (no text from cut.json reaches the
// filter graph), on the segment's picture before titles and captions go on. No Chrome.
// Run: node tests/finish-drain.test.mjs
import assert from 'assert';
import { execFileSync } from 'child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), KIT = join(dirname(dirname(fileURLToPath(import.meta.url))), 'kit'), B = require('../kit/beats.cjs');
const d = mkdtempSync(join(tmpdir(), 'drain-')); let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok ' + name); };
try {
  t('drain is a finish built from numbers: from, over and strength, and nothing else gets into the filter', () => {
    assert.strictEqual(B.finishChain({ drain: { from: 0.5, over: 1, strength: 0.9 } }), "hue=s='1-0.900*clip((t-0.500)/1.000\\,0\\,1)'");
    assert.strictEqual(B.finishChain('drain'), "hue=s='1-1.000*clip((t-0.000)/0.800\\,0\\,1)'", 'all the colour, from the start, over 0.8 s');
    assert.strictEqual(B.finishChain({ drain: { from: "0';drawtext=text=x", over: -3, strength: 7 } }), "hue=s='1-1.000*clip((t-0.000)/0.040\\,0\\,1)'", 'what is no number is its default, the rest is held in range');
    assert.ok(B.CANON.includes('drain'));
  });
  t('drawn by kit/assemble.cjs: the picture of that shot turns grey over its length, and a title over it keeps its colour', () => {
    const ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a], { cwd: d });
    ff('-f', 'lavfi', '-i', 'color=c=0x2060ff:s=270x480:r=24', '-f', 'lavfi', '-i', 'sine=f=220:sample_rate=48000', '-t', '2.5', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'pcm_s16le', 'src.mov');
    mkdirSync(join(d, 'ovl')); ff('-f', 'lavfi', '-i', 'color=c=red@1:s=200x200:r=24:d=2.3', '-vf', 'format=rgba,pad=1080:1920:440:860:color=black@0', join(d, 'ovl', '%04d.png'));
    writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS={"flips":[]};\n');
    writeFileSync(join(d, 'cut.json'), JSON.stringify({ segs: [{ file: 'src.mov', in: 0, out: 2, fadeIn: 0, finish: { drain: { from: 0.2, over: 1, strength: 1 } } }], tail: 0.3, overlay: 'ovl/%04d.png', glitch: false, grade: false, vignette: false, punch: false }));
    execFileSync(process.execPath, [join(KIT, 'assemble.cjs'), 'out.mp4'], { cwd: d, env: { ...process.env, NOSFX: '1', NOBED: '1', STUDIO_CLOUD: 'off' }, stdio: 'pipe' });
    const at = (s, x, y) => [...execFileSync('ffmpeg', ['-v', 'error', '-ss', String(s), '-i', join(d, 'out.mp4'), '-frames:v', '1', '-vf', `crop=4:4:${x}:${y},scale=1:1,format=rgb24`, '-f', 'rawvideo', '-'])];
    const sat = p => Math.max(...p) - Math.min(...p);
    assert.ok(sat(at(0.05, 100, 200)) > 120, `blue at the start: ${at(0.05, 100, 200)}`); assert.ok(sat(at(1.6, 100, 200)) < 25, `grey once it drained: ${at(1.6, 100, 200)}`);
    const title = at(1.6, 540, 960); assert.ok(title[0] > 200 && title[1] < 60, `the title over it is still red: ${title}`);
  });
  console.log(`\n${n} drain tests passed`);
} finally { rmSync(d, { recursive: true, force: true }); }
