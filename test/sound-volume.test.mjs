// A volume for each sound, as a share of its own level (kit/sound-volume.cjs). The owner wanted the whooshes of an ad at half volume and there was no setting.
// Run: node --test test/sound-volume.test.mjs   (the mix needs ffmpeg)
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { KEYS } from '../kit/cloud/render-chunks.mjs';

const require = createRequire(import.meta.url), ROOT = dirname(dirname(fileURLToPath(import.meta.url))), WE = require('../kit/word-edits.cjs'), V = require('../kit/sound-volume.cjs');
const ff = spawnSync('ffmpeg', ['-version']).status === 0, errs = sounds => WE.validate({ sounds }).errs;

test('a volume is a share of the sound\'s own level: one cue, every sound of a kind, or one id; anything else is refused in plain words', () => {
  assert.deepEqual(errs([{ say: 'go', id: '05-whoosh-fast', volume: 0.5 }, { at: 3, id: '08-swipe-up', volume: 0 }, { all: 'whoosh', volume: 2 }, { all: '11-pop-sticker', volume: 0.3 }, { say: 'go', id: '05-whoosh-fast' }]), []);
  for (const v of [-0.1, 2.1, '0.5', null]) assert.match(errs([{ say: 'go', id: '05-whoosh-fast', volume: v }])[0], /volume is a share of the sound's own level, from 0 to 2/);
  assert.match(errs([{ all: 'noise', volume: 1 }])[0], /all is a kind of sound \(.*swipe.*whoosh\)/); assert.match(errs([{ all: 'whoosh' }])[0], /needs a volume/); assert.match(errs([{ all: 'whoosh', volume: 1, say: 'go' }])[0], /takes no say/);
  assert.deepEqual(WE.merge({ sounds: [{ all: 'whoosh', volume: 0.5 }, { say: 'go', id: '05-whoosh-fast' }] }, { sounds: [{ all: 'whoosh', volume: 0.8 }] }).sounds, [{ say: 'go', id: '05-whoosh-fast' }, { all: 'whoosh', volume: 0.8 }], 'asked again, the last one counts');
  const cut = { sfxVolume: { whoosh: 0.5, '05-whoosh-fast': 0.25 } };
  assert.deepEqual([V.level(0.4, cut, { id: '05-whoosh-fast', volume: 1.5 }), V.level(0.4, cut, { id: '05-whoosh-fast' }), V.level(0.4, cut, { id: 'whoosh' }), V.level(0.4, cut, { id: '08-swipe-up' }), V.level(0.4, {}, { id: 'whoosh' })], [0.6, 0.1, 0.2, 0.4, 0.4]);
  assert.ok(KEYS.sound.includes('sfxVolume'), 'the cloud makes the sound once, with it');
});

const build = t => { const dir = mkdtempSync(join(tmpdir(), 'volume-')), b = join(dir, 'build'); t.after(() => rmSync(dir, { recursive: true, force: true })); mkdirSync(b);
  writeFileSync(join(b, 'words.json'), JSON.stringify({ 'take.mov': [[0.5, 0.8, 'ready'], [2, 2.4, 'go'], [4, 4.4, 'now']] })); writeFileSync(join(b, 'cut.json'), JSON.stringify({ segs: [{ file: 'take.mov', in: 0, out: 6 }], tail: 0, glitch: false, sfx: { whoosh: [5] }, sfxHits: [{ id: '11-pop-sticker', t: 1, auto: true }] }));
  writeFileSync(join(b, 'captions.js'), 'window.CAPTIONS={"flips":[]};\n'); return { dir, b, cut: () => JSON.parse(readFileSync(join(b, 'cut.json'), 'utf8')), edit: sounds => { WE.write(dir, { sounds }); return WE.applyToBuild(b); } }; };

test('the edit of the reel keeps it over a new build; with no volume it is the edit it always was', t => {
  const j = build(t); j.edit([{ say: 'go', id: '05-whoosh-fast' }]); const plain = readFileSync(join(j.b, 'cut.json'), 'utf8'); assert.ok(!/volume/i.test(plain));
  const said = j.edit([{ say: 'go', id: '05-whoosh-fast', volume: 0.5 }, { all: 'whoosh', volume: 0.4 }]); assert.ok(said.some(l => /every whoosh at 40% of its own level/.test(l)), said.join('\n'));
  assert.deepEqual(j.cut().sfxVolume, { whoosh: 0.4 }); assert.equal(j.cut().sfxHits.find(h => h.wordEdit).volume, 0.5); const once = readFileSync(join(j.b, 'cut.json'), 'utf8'); WE.applyToBuild(j.b); assert.equal(readFileSync(join(j.b, 'cut.json'), 'utf8'), once, 'a second build changes nothing');
  j.edit([{ say: 'go', id: '05-whoosh-fast' }]); assert.equal(readFileSync(join(j.b, 'cut.json'), 'utf8'), plain, 'taken back');
});

test('in the mix: a whoosh at half its level is 6 dB quieter, wherever it came from, and the others stay as they were', { skip: ff ? false : 'no ffmpeg' }, t => {
  const j = build(t); execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=gray:s=64x64:r=24:d=7', '-f', 'lavfi', '-i', 'sine=f=220:r=48000', '-af', 'volume=8dB', '-t', '7', '-c:v', 'libx264', '-c:a', 'pcm_s16le', join(j.b, 'take.mov')]);
  // the voice is a steady low tone, which sets the loudness of the mix; the sounds are read over 2 kHz, where it has nothing
  const mix = out => { execFileSync(process.execPath, [join(ROOT, 'kit', 'assemble.cjs'), out], { cwd: j.b, stdio: ['ignore', 'ignore', 'pipe'], env: { ...process.env, BASE: 'take.mov', SAMPLE_SCALE: '64x114', STUDIO_CLOUD: 'off', NOBED: '1' } });
    const b = execFileSync('ffmpeg', ['-v', 'error', '-i', join(j.b, out), '-map', '0:a', '-af', 'highpass=f=2000:p=2,highpass=f=2000:p=2,highpass=f=2000:p=2', '-f', 'f32le', '-ac', '1', '-ar', '48000', '-'], { maxBuffer: 1 << 28 }), a = new Float32Array(b.buffer, b.byteOffset, b.length >> 2);
    return [[0.95, 1.3], [1.4, 2.8], [4.4, 5.8]].map(([from, to]) => { let e = 0; for (let i = from * 48000 | 0; i < to * 48000; i++) e += (a[i] || 0) ** 2; return 10 * Math.log10(e + 1e-12); }); };
  j.edit([{ say: 'go', id: '05-whoosh-fast' }]); const was = mix('a.mp4'); j.edit([{ say: 'go', id: '05-whoosh-fast' }, { all: 'whoosh', volume: 0.5 }]); const now = mix('b.mp4'), by = now.map((x, i) => +(x - was[i]).toFixed(1));
  t.diagnostic(`pop ${by[0]} dB, the whoosh on "go" ${by[1]} dB, the whoosh on a cut ${by[2]} dB`);
  assert.ok(Math.abs(by[0]) < 0.5, 'the pop stays: ' + by); assert.ok(Math.abs(by[1] + 6) < 0.8 && Math.abs(by[2] + 6) < 0.8, 'both whooshes are half as loud: ' + by);
});
