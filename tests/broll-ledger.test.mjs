// The B-roll ledger (kit/broll-ledger.cjs), after the footage ledger and B-roll rules of Nate Herk's herk-edit-kit (MIT): every B-roll shot of a reel in
// one list, read from cut.json "inserts". The same scene twice, a copy of a file under another name, footage blown up past 2 times to fill the frame,
// and a still over the whole frame come back to Studio's agent as warnings in the judge, never flags.
// Run: node tests/broll-ledger.test.mjs   (part of npm run check)
import { left } from './fixtures/tools.cjs';
import assert from 'assert';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), work = mkdtempSync(join(tmpdir(), 'broll-ledger-'));
const require = createRequire(import.meta.url), BL = require('../kit/broll-ledger.cjs');
const read = f => readFileSync(join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok ' + name); };
const drifts = l => l.map(x => x.drift);
mkdirSync(join(work, 'broll'));
writeFileSync(join(work, 'broll', 'elk.mp4'), Buffer.alloc(4096, 7)); copyFileSync(join(work, 'broll', 'elk.mp4'), join(work, 'broll', 'elk-copy.mp4'));
writeFileSync(join(work, 'broll', 'river.mp4'), Buffer.alloc(4096, 9)); writeFileSync(join(work, 'broll', 'map.png'), Buffer.alloc(512, 3));
const ins = (file, at, dur, x = {}) => ({ file: 'broll/' + file, at, dur, in: 0, place: 'full', nativeFrame: { w: 1080, h: 1920 }, ...x });
const build = inserts => { writeFileSync(join(work, 'cut.json'), JSON.stringify({ segs: [{ in: 0, out: 20 }], inserts })); return BL.flags(work); };

try {
  t('each scene plays once: the same interval twice is a repeat, a moment under 2 s on is the same scene, one further off is fine', () => {
    assert.deepStrictEqual(drifts(build([ins('elk.mp4', 1, 1.5), ins('elk.mp4', 6, 1.5)])), ['repeat']);
    assert.deepStrictEqual(drifts(build([ins('elk.mp4', 1, 1.5), ins('elk.mp4', 6, 1.5, { in: 2.5 })])), ['reuse']);
    assert.deepStrictEqual(drifts(build([ins('elk.mp4', 1, 1.5), ins('elk.mp4', 6, 1.5, { in: 5 })])), []);
    assert.deepStrictEqual(drifts(build([ins('elk.mp4', 1, 1.5), ins('river.mp4', 6, 1.5)])), [], 'two clips');
  });

  t('a copy under another name is the same footage (its fingerprint), and a stock clip is known by its own id', () => {
    assert.deepStrictEqual(drifts(build([ins('elk.mp4', 1, 1.5), ins('elk-copy.mp4', 6, 1.5)])), ['repeat']);
    const r = build([ins('elk.mp4', 1, 1.5, { src: { source: 'pexels', extId: 42 } }), ins('river.mp4', 6, 1.5, { src: { source: 'pexels', extId: 42 } })]);
    assert.deepStrictEqual(drifts(r), ['repeat']); assert.ok(/the same footage as "elk.mp4"/.test(r[0].what));
    assert.strictEqual(BL.print(join(work, 'broll', 'elk.mp4')), BL.print(join(work, 'broll', 'elk-copy.mp4')));
    assert.notStrictEqual(BL.print(join(work, 'broll', 'elk.mp4')), BL.print(join(work, 'broll', 'river.mp4')));
    mkdirSync(join(work, 'cam-a')); mkdirSync(join(work, 'cam-b'));
    writeFileSync(join(work, 'cam-a', 'clip.mp4'), Buffer.alloc(4096, 1)); writeFileSync(join(work, 'cam-b', 'clip.mp4'), Buffer.alloc(4096, 2));
    writeFileSync(join(work, 'cut.json'), JSON.stringify({ segs: [{ in: 0, out: 20 }], inserts: [{ file: 'cam-a/clip.mp4', at: 1, dur: 1.5, in: 0, place: 'full' }, { file: 'cam-b/clip.mp4', at: 6, dur: 1.5, in: 0, place: 'full' }] }));
    assert.deepStrictEqual(drifts(BL.flags(work)), [], 'the same file name in two folders is not the same footage');
  });

  t('every earlier interval is checked: a far first scene does not hide a later exact replay', () => {
    assert.deepStrictEqual(drifts(build([ins('elk.mp4', 1, 1, { in: 0 }), ins('elk.mp4', 6, 2, { in: 10 }), ins('elk.mp4', 12, 2, { in: 10 })])), ['repeat']);
    assert.deepStrictEqual(drifts(build([ins('elk.mp4', 1, 1, { in: 0 }), ins('elk.mp4', 6, 1.5, { in: 2.5 })])), ['reuse']);
  });

  t('footage blown up past 2 times to fill the frame reads soft; in a panel it is fine', () => {
    const r = build([ins('elk.mp4', 5.38, 2, { nativeFrame: { w: 1280, h: 720 } })]);
    assert.deepStrictEqual(drifts(r), ['soft']); assert.ok(/1280 x 720/.test(r[0].what) && /2\.7 times/.test(r[0].what));
    assert.deepStrictEqual(drifts(build([ins('elk.mp4', 5, 2, { nativeFrame: { w: 1920, h: 1080 } })])), [], '1.8 times');
    assert.deepStrictEqual(drifts(build([ins('elk.mp4', 5, 2, { nativeFrame: { w: 1280, h: 720 }, place: 'top' })])), []);
    assert.deepStrictEqual(drifts(build([ins('elk.mp4', 5, 2, { nativeFrame: { w: 480, h: 854 } })])), ['soft'], 'a tall clip fills the width: 2.25 times');
    // when cut.json has no nativeFrame, the ledger reads the file (ffprobe)
    const { spawnSync, execFileSync } = require('child_process');
    if (spawnSync('ffprobe', ['-version']).status === 0 && spawnSync('ffmpeg', ['-version']).status === 0) {
      execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=red:s=1280x720:d=0.2', '-pix_fmt', 'yuv420p', join(work, 'broll', 'soft.mp4')]);
      const p = build([ins('soft.mp4', 5, 2, { nativeFrame: null })]); // no size in cut.json: the ledger reads the file
      assert.deepStrictEqual(drifts(p), ['soft']); assert.ok(/1280 x 720/.test(p[0].what));
    } else left('no ffmpeg or ffprobe for a file with no size in cut.json');
  });

  t('a still over the whole frame is named, cropped to its phrase or in a panel it is not; a still shown twice is a repeat', () => {
    assert.deepStrictEqual(drifts(build([ins('map.png', 3, 2, { image: true })])), ['still']);
    assert.deepStrictEqual(drifts(build([ins('map.png', 3, 2, { image: true, region: [0, 0, 100, 100] })])), []);
    assert.deepStrictEqual(drifts(build([ins('map.png', 3, 2, { place: 'top' }), ins('map.png', 9, 2, { place: 'top', in: 8 })])), ['repeat']);
  });

  t('skipped shots and empty reels say nothing; the judge gets a note that is never a flag, wired beside the other notes', () => {
    assert.deepStrictEqual(build([ins('elk.mp4', 1, 1.5), ins('elk.mp4', 6, 1.5, { skip: true })]), []);
    assert.deepStrictEqual(build([]), []); assert.deepStrictEqual(BL.row(join(work, 'nope')), []);
    build([ins('elk.mp4', 1, 1.5), ins('elk.mp4', 6, 1.5)]);
    const r = BL.row(work); assert.strictEqual(r.length, 1); assert.strictEqual(r[0].id, 'b-roll ledger'); assert.strictEqual(r[0].ok, null);
    assert.ok(/reel-craft\/broll\.md/.test(r[0].note) && r[0].at[0].fix);
    const j = read('kit/studio/judge.mjs'); assert.ok(/BL = require\('\.\.\/broll-ledger\.cjs'\)/.test(j) && /\.\.\.BL\.row\(v\.dir\)/.test(j));
    assert.ok(read('skills/aigent-studio/topics/judge.md').includes('`b-roll ledger`'));
  });
  console.log(`${n} broll-ledger tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
