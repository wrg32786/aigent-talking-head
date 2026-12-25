// A reel with no reference is drawn the way it always was: its plan (cut.json, captions.js, theme.js), its picture and sound
// (every ffmpeg command) and its words (every text drawn, with its font, colour and place), kept in tests/fixtures/house-look.json.
// Run: node tests/house-look.test.mjs   (npm run check runs it too; the words need Chrome). UPDATE_SNAPSHOTS=1 rewrites the snapshot.
import { left } from './fixtures/tools.cjs';
import assert from 'assert';
import { execFileSync, spawnSync } from 'child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { delimiter, dirname, join } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
const require = createRequire(import.meta.url), ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit');
if (process.platform === 'win32') { console.log('skip: the stand-in ffmpeg is a shell script'); process.exit(0); }
process.env.STUDIO_MODE = 'gated'; // Snapshot of the legacy Studio preset.
const work = mkdtempSync(join(tmpdir(), 'house-')); process.env.STUDIO_DIR = join(work, 'studio');
const R = require('../kit/rules.cjs'), C = await import('../kit/studio/core.mjs'), { findChrome } = await import('../kit/chrome.mjs');
const SNAP = join(ROOT, 'tests', 'fixtures', 'house-look.json'), json = f => JSON.parse(readFileSync(f, 'utf8'));

// ffmpeg and ffprobe that only write down what they were asked, so no codec, font or machine changes the answer
const bin = join(work, 'bin'), asked = join(work, 'asked'); mkdirSync(bin);
for (const [name, body] of [['ffmpeg', `printf '%s\\n' "$@" >> "$ASKED"`], ['ffprobe', 'echo 0']]) { writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`); chmodSync(join(bin, name), 0o755); }
const env = { ...process.env, PATH: bin + delimiter + process.env.PATH, ASKED: asked };

// four clips of one take, word times only: the hook, a list with numbers, a tip and the call to action
const take = join(work, 'take'); mkdirSync(take);
const clips = ['I spent two weeks building this with my radio.', 'Step one is free and it saves you 30 hours a month.', 'Step two is the part nobody tells you about.', 'Comment success and I will send you the list.'].map((text, i) => {
  const words = text.split(' ').map((w, k) => [+(0.3 + k * 0.36).toFixed(2), +(0.6 + k * 0.36).toFixed(2), w]), dur = +(words[words.length - 1][1] + 0.4).toFixed(2), file = `clip-00${i + 1}.mp4`;
  writeFileSync(join(take, file), ''); return { id: `clip-00${i + 1}`, file, take: 'a.mp4', src_in: 0, src_out: dur, dur, status: 'keep', text, words };
});
writeFileSync(join(take, 'clips.json'), JSON.stringify({ src: ['a.mp4'], clips }));

const REELS = { plain: [], studio: C.compose(C.defaultState()).args, magazine: ['--preset', 'magazine'], hormozi: ['--pack', 'hormozi-bold', '--caption-position', 'top', '--title-effect', 'decode', '--title-exit', 'polaroid'] };
const clean = x => JSON.parse(JSON.stringify(x).replaceAll(work, '<work>').replaceAll(ROOT, '<kit>'));
function draft(name, flags) {
  const r = spawnSync(process.execPath, [join(KIT, 'reel.cjs'), '--clips', take, '--jobs', join(work, 'jobs'), '--name', name, '--draft', '--force', '--no-reframe', '--keep-ends', ...flags], { encoding: 'utf8', env });
  assert.strictEqual(r.status, 0, (r.stdout + r.stderr).slice(-1500));
  const b = join(work, 'jobs', name, 'build'), theme = {}; new Function('window', readFileSync(join(b, 'theme.js'), 'utf8'))(theme);
  const out = { cut: json(join(b, 'cut.json')), captions: R.readCaptions(join(b, 'captions.js')), theme: theme.THEME };
  // the title layer and the person mask are there, as after a render, so their part of the picture is written down too
  mkdirSync(join(b, 'ovlt')); writeFileSync(join(b, 'ovlt', '0000.png'), ''); writeFileSync(join(b, 'mask.mkv'), ''); rmSync(asked, { force: true });
  execFileSync(process.execPath, [join(KIT, 'assemble.cjs'), 'out.mp4'], { cwd: b, env, stdio: 'ignore' });
  return { b, out: clean({ ...out, ffmpeg: readFileSync(asked, 'utf8').split(/\n|;(?=\[)/) }) };
}
// what the overlay page writes on the frame: [text, font, colour, how far down]. Sizes are left out: they follow the machine's fonts
async function words(b, times) {
  execFileSync(process.execPath, [join(KIT, 'render.mjs'), '17', '0'], { cwd: b, stdio: 'ignore' });
  const br = await (await import('playwright-core')).chromium.launch({ executablePath: findChrome(), args: ['--no-sandbox'] });
  try {
    const pg = await br.newPage({ viewport: { width: 1080, height: 1920 } }); await pg.route(/^https?:/, r => r.abort());
    await pg.addInitScript(() => { const P = CanvasRenderingContext2D.prototype; window.__drawn = [];
      for (const [k, s] of [['fillText', 'fillStyle'], ['strokeText', 'strokeStyle']]) { const own = P[k]; P[k] = function (t, x, y, ...a) { const m = this.getTransform(); if (this.globalAlpha > 0.02) window.__drawn.push([String(t), this.font.replace(/[\d.]+px/, 'px'), typeof this[s] === 'string' ? this[s] : 'gradient', Math.round(m.b * x + m.d * y + m.f)]); return own.call(this, t, x, y, ...a); }; } });
    await pg.goto(pathToFileURL(join(b, 'overlay.html')).href); await pg.waitForFunction(() => window.__ready === true);
    return await pg.evaluate(ts => Object.fromEntries(ts.map(t => { window.__drawn = []; window.seek(t, 'all'); return [t, window.__drawn]; })), times);
  } finally { await br.close(); }
}

try {
  let chrome = true; try { findChrome(); } catch { chrome = false; }
  const now = {}, update = process.env.UPDATE_SNAPSHOTS === '1', want = existsSync(SNAP) && !update ? json(SNAP) : {};
  for (const [name, flags] of Object.entries(REELS)) {
    const d = draft(name, flags); now[name] = d.out;
    if (chrome) now[name].words = await words(d.b, [0.5, 1.2, 2.4, 4, 5.5, 7, 9, 10.5, 12]);
    if (update) continue;
    const say = part => `${name} (${flags.join(' ') || 'no flags'}): its ${part} changed (UPDATE_SNAPSHOTS=1 node tests/house-look.test.mjs if that is meant)`;
    for (const part of ['cut', 'captions', 'theme', 'ffmpeg']) assert.deepStrictEqual(now[name][part], want[name][part], say(part));
    if (chrome) for (const [t, list] of Object.entries(want[name].words)) {
      const got = now[name].words[t]; assert.deepStrictEqual(got.map(w => w.slice(0, 3)), list.map(w => w.slice(0, 3)), say(`words at ${t} s`));
      got.forEach((w, i) => assert.ok(Math.abs(w[3] - list[i][3]) < 80, say(`place of "${w[0]}" at ${t} s (${list[i][3]} px down, now ${w[3]})`)));
    }
    console.log(`ok ${name}: ${d.out.cut.segs.length} shots, the same plan, picture${chrome ? ' and words' : ''}`); if (!chrome) left('no Chrome for the words');
  }
  if (update) { writeFileSync(SNAP, JSON.stringify(now) + '\n'); console.log('wrote ' + SNAP); }
} finally { rmSync(work, { recursive: true, force: true }); }
