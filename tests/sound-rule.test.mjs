// A sound ask covers every sound source (lap5f item 2). "No whooshes" (Studio's sounds off) held the cut and word sounds of the reel, but the
// effects pass planned cues of its own (two sparkles of the moody effect at 0:00 and 0:07) and kit/fx.cjs wrote them over the reel's own sounds in
// cut.json, so they went into the effects copy and would have gone into the next plain render too. Now:
//   1. the ask lives in the edit (cut.json locks.sfx false: no sounds; sfxClicks false: sounds on cuts only) and kit/sound-rule.cjs says what may go in
//   2. kit/assemble.cjs, which mixes every copy (the plain reel, the effects copy, the sizes, the cloud's sound), leaves out every cue the ask does not
//      allow, from any source: the reel's own sounds, a look's, a reference's, and the effects pass's, which come from their own file (FX_HITS) and
//      never into cut.json. Heard on the mix itself: silence where the sparkle was
//   3. the mix says what went in, beside the video (<video>.sounds.json), and the render check (the judge's "sounds" row) flags any added cue the
//      ask does not allow, with its time and where it came from, before it is handed over; the chat says it in plain words
// Run: node tests/sound-rule.test.mjs
import assert from 'assert';
import { execFileSync } from 'child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit');
const read = f => readFileSync(join(ROOT, f), 'utf8');
const d = mkdtempSync(join(tmpdir(), 'sound-rule-')); let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok ' + name); };
try {
  const SR = require('../kit/sound-rule.cjs');
  t('the ask lives in the edit: no sounds, sounds on cuts only, or all', () => {
    assert.strictEqual(SR.rule({ locks: { sfx: false } }), 'none');
    assert.strictEqual(SR.rule({ sfxClicks: false }), 'cuts');
    assert.strictEqual(SR.rule({}), 'all');
    assert.strictEqual(SR.rule({ locks: { sfx: false }, sfxClicks: false }), 'none', 'the stricter one');
    assert.strictEqual(SR.ofAsk({ sfx: 'off' }), 'none'); assert.strictEqual(SR.ofAsk({ sfx: 'cuts' }), 'cuts'); assert.strictEqual(SR.ofAsk({ sfx: 'on' }), 'all');
    const sparkle = { kind: 'shimmer', from: 'effect moody' }, pop = { kind: 'pop', from: 'sound map' }, mine = { kind: 'pop', from: 'placed', mine: true };
    assert.ok(!SR.allows('none', sparkle) && !SR.allows('none', mine), 'no sounds: none of the added ones');
    assert.ok(SR.allows('none', { kind: 'click', from: 'placed', mine: true, named: true }), 'but a sound the person named stays (take 3A: the click on JOIN)');
    assert.ok(SR.allows('cuts', sparkle) && !SR.allows('cuts', pop) && SR.allows('cuts', mine), 'on cuts only: the clicks and pops on phrases go, the ones they placed stay');
    assert.ok(SR.allows('all', pop));
  });

  // a tiny build: a silent take, a picture, and the sounds every source can bring: a look's own pop, a whoosh on the cut, the effects pass's sparkle
  const ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a], { cwd: d });
  ff('-f', 'lavfi', '-i', 'color=c=gray:s=64x64:r=24', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-t', '4', '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'pcm_s16le', 'src.mov');
  ff('-f', 'lavfi', '-i', 'color=c=0x202020:s=1080x1920:r=24:d=3.6', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', 'base.mp4');
  writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS={"flips":[]};\n');
  writeFileSync(join(d, 'fx-hits.json'), JSON.stringify({ hits: [{ id: '24-shimmer-sparkle-b', t: 0.1, gain: 0.38, hit: 0.13, fx: 'moody', role: 'primary' }, { id: '23-shimmer-sparkle-a', t: 2.2, gain: 0.4, hit: 0, fx: 'moody', role: 'primary' }] }));
  const cutOf = extra => ({ segs: [{ file: 'src.mov', in: 0, out: 1.6 }, { file: 'src.mov', in: 2, out: 3.6 }], tail: 0.3, glitch: false, grade: false, vignette: false, punch: false, sfx: { whoosh: [1.6] }, sfxHits: [{ id: '11-pop-sticker', t: 1, look: true }], ...extra });
  const mix = (cut, out, fx = true) => {
    writeFileSync(join(d, 'cut.json'), JSON.stringify(cut));
    const env = { ...process.env, BASE: 'base.mp4', NOBED: '1', STUDIO_CLOUD: 'off', ...(fx ? { FX_HITS: join(d, 'fx-hits.json') } : {}) }; delete env.NOSFX; delete env.OVL_OFF;
    const log = execFileSync(process.execPath, [join(KIT, 'assemble.cjs'), out], { cwd: d, env, stdio: ['ignore', 'pipe', 'pipe'] }).toString();
    const pcm = execFileSync('ffmpeg', ['-v', 'error', '-i', join(d, out), '-ac', '1', '-ar', '8000', '-f', 's16le', '-'], { maxBuffer: 1 << 26 }), peak = (a, b) => { let m = 0; for (let i = Math.floor(a * 8000); i < Math.min(pcm.length / 2, b * 8000); i++) m = Math.max(m, Math.abs(pcm.readInt16LE(i * 2))); return m; };
    return { log, peak, rec: JSON.parse(readFileSync(join(d, out.replace(/\.mp4$/, '.sounds.json')), 'utf8')) };
  };
  let all;
  t('with every sound allowed, the effects pass\'s cues go in beside the reel\'s own, and the mix says so', () => {
    all = mix(cutOf({}), 'all.mp4');
    const from = all.rec.mixed.map(c => c.from).sort();
    assert.deepStrictEqual(from, ['cut', 'effect moody', 'effect moody', 'look'], JSON.stringify(all.rec));
    assert.ok(all.peak(0, 0.4) > 300 && all.peak(2.05, 2.5) > 300, `the sparkles are heard: ${all.peak(0, 0.4)}, ${all.peak(2.05, 2.5)}`);
    assert.ok(!JSON.parse(readFileSync(join(d, 'cut.json'), 'utf8')).sfxHits.some(h => h.fx), 'the effects pass never writes its cues into cut.json');
    // the plain copy, from a cut an effects pass of the old code wrote its sparkles into: they stay out of it
    const plain = mix(cutOf({ sfxHits: [{ id: '11-pop-sticker', t: 1, look: true }, { id: '24-shimmer-sparkle-b', t: 0.209, fx: 'moody', role: 'primary' }] }), 'plain.mp4', false);
    assert.deepStrictEqual(plain.rec.mixed.map(c => c.from).sort(), ['cut', 'look'], JSON.stringify(plain.rec));
  });
  t('no sounds: every cue of every source stays out, heard on the mix itself, and the mix says what it left out and why', () => {
    const none = mix(cutOf({ locks: { sfx: false } }), 'none.mp4');
    assert.deepStrictEqual(none.rec.mixed, []); assert.strictEqual(none.rec.rule, 'none');
    assert.deepStrictEqual(none.rec.left.map(c => c.from).sort(), ['cut', 'effect moody', 'effect moody', 'look'], JSON.stringify(none.rec.left));
    assert.ok(none.peak(0, 3.8) < 60, `silence where the sparkles and the pop were: ${none.peak(0, 3.8)}`);
    assert.ok(/sound rule \(no sounds\): 4 sounds left out[^]*No added sound is in the mix/.test(none.log), none.log);
    const cuts = mix(cutOf({ sfxClicks: false }), 'cuts.mp4');
    assert.deepStrictEqual(cuts.rec.mixed.map(c => c.from).sort(), ['cut', 'effect moody', 'effect moody'], 'on cuts only: the look\'s pop on a phrase goes');
  });
  t('no sounds keeps a sound the person named by its word (take 3A, 12-13: the click on JOIN was left out with the rest)', () => {
    const named = mix(cutOf({ locks: { sfx: false }, sfxHits: [{ id: '11-pop-sticker', t: 1, look: true }, { id: '33-ui-mouse-click', t: 2.4, named: true, wordEdit: true }] }), 'named.mp4');
    assert.deepStrictEqual(named.rec.mixed.map(c => [c.id, c.from, !!c.named]), [['33-ui-mouse-click', 'placed', true]], JSON.stringify(named.rec));
    assert.ok(named.rec.left.every(c => !c.named) && named.rec.left.length === 4, 'the cut whoosh, the look pop and the sparkles still go: ' + JSON.stringify(named.rec.left));
    assert.ok(named.peak(2.3, 2.7) > 300, `the click is heard: ${named.peak(2.3, 2.7)}`);
    assert.ok(/Still in the mix: 33-ui-mouse-click@2\.40/.test(named.log), 'the log says the named one plays: ' + named.log); assert.match(SR.rows({ video: join(d, 'named.mp4'), cut: cutOf({ locks: { sfx: false } }), ask: { sfx: 'off' } })[0].ours, /^1 added sound in the mix: ui mouse click at 0:02$/);
    assert.strictEqual(SR.rows({ video: join(d, 'named.mp4'), cut: cutOf({ locks: { sfx: false } }), ask: { sfx: 'off' } })[0].ok, true, 'and the render check does not flag it');
    // a sound the rule lets through and the cap then takes out is not in the mix, so the log does not say it is
    const near = mix(cutOf({ sfxClicks: false, sfxCap: { per10: 1 } }), 'near.mp4'), said = (near.log.match(/Still in the mix: (.*)/) || [])[1].split(', ');
    assert.strictEqual(said.length, near.rec.mixed.length, `${said} against ${JSON.stringify(near.rec.mixed)}`); assert.ok(near.rec.left.some(c => /too close/.test(c.why)), JSON.stringify(near.rec.left));
  });
  t('the render check flags a cue the ask does not allow, from the mix of the video, with its time and source', () => {
    assert.ok(typeof SR.rows === 'function', 'kit/sound-rule.cjs rows');
    const [row] = SR.rows({ video: join(d, 'all.mp4'), cut: cutOf({}), ask: { sfx: 'off' } });
    assert.ok(row && row.id === 'sounds' && row.ok === false, JSON.stringify(row));
    assert.strictEqual(row.at.length, 4); assert.ok(row.at.some(a => /sparkle|shimmer/.test(a.what) && /moody/.test(a.what) && a.t === 0.1), JSON.stringify(row.at));
    assert.ok(/no sounds/.test(row.fix) && !/\.json|FX_HITS|assemble/.test(row.fix), row.fix);
    assert.strictEqual(SR.rows({ video: join(d, 'all.mp4'), cut: cutOf({}), ask: { sfx: 'on' } })[0].ok, true);
    assert.strictEqual(SR.rows({ video: join(d, 'none.mp4'), cut: cutOf({ locks: { sfx: false } }), ask: { sfx: 'off' } })[0].ok, true);
    assert.deepStrictEqual(SR.rows({ video: join(d, 'nothing.mp4'), cut: {}, ask: {} }), [], 'a video with no record of its mix is not judged on it');
    const CN = read('kit/studio/chat-notes.mjs'); assert.ok(/OFF\.sounds = /.test(CN), 'the chat says it in plain words');
    assert.ok(/SR\.rows\(\{ video: v\.file, cut, ask: s\.sound \}\)/.test(read('kit/studio/judge.mjs')), 'the judge of every render runs it');
  });
  t('every path to the mix: the effects pass reads the ask and hands its cues over in their own file; the cloud mixes them too', () => {
    const fx = read('kit/fx.cjs');
    assert.ok(/SR\.rule\(cut\) === 'none'/.test(fx) && /FX_HITS/.test(fx) && !/keepHits\(/.test(fx), 'kit/fx.cjs');
    const rc = read('kit/cloud/render-chunks.mjs');
    assert.ok(/sound: \[[^\]]*'FX_HITS'/.test(rc) && /sounds\.json/.test(rc), 'the cloud mixes the effects\' cues at home and keeps the record of the mix beside the reel');
    assert.ok(/sounds\.json/.test(read('kit/spoken-fx.cjs')), 'a spoken-effects copy keeps the record of the sound it took');
  });
  console.log(`\nsound rule: ${n} tests passed`);
} finally { rmSync(d, { recursive: true, force: true }); }
