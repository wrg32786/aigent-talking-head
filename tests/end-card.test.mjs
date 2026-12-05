// The end card (brief26 A5; kit/end-card.cjs, kit/scenes.cjs end-card, kit/word-edits.cjs, the planner through kit/script-sense): an ad that ends on its ask
// ends on a card inside the render, its button pressed on the ask's last word, the reel running past the voice by the card's length.
// Run: node tests/end-card.test.mjs   (part of npm run check; the frames need Chrome and the kit's Python, and say so without)
import assert from 'assert';
import { execFileSync, spawnSync } from 'child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit'), work = mkdtempSync(join(tmpdir(), 'end-card-')), JOB = `end-card-${process.pid}`;
process.env.STUDIO_DIR = join(work, 'studio');
const EC = require('../kit/end-card.cjs'), WE = require('../kit/word-edits.cjs'), X = require('../kit/exports.cjs'), SA = require('../kit/safe-areas/index.cjs');
const C = await import('../kit/studio/core.mjs'), BP = await import('../kit/studio/beat-plan.mjs'), SB = await import('../kit/studio/storyboard.mjs'), { findChrome } = await import('../kit/chrome.mjs'), { PY } = await import('../kit/logo-fetch.mjs');
let n = 0; const t = async (name, fn) => { if (await fn() === 'skip') return; n++; console.log('ok ' + name); };
const LINES = ['Why does your bread come out flat?', 'Feed the starter twice a day.', 'Bake it hot and covered.', 'And join our growing bread club.'];
const WORDS = LINES.flatMap((l, k) => l.split(' ').map((w, i) => ({ start: +(k * 3 + 0.2 + i * 0.36).toFixed(3), end: +(k * 3 + 0.2 + i * 0.36 + 0.3).toFixed(3), word: w })));
const beats = LINES.map((said, i) => ({ n: i + 1, start: i * 3, end: i * 3 + 2.8, said }));

try {
  let edits, card, cut;
  await t('an ad that ends on its ask gets the end card on the ask, 2 to 4 s long, its button pressed on the last word; an organic video gets none', () => {
    const ad = BP.suggest({ ...C.defaultState(), job: JOB, output: { ...(C.defaultState().output || {}), goal: 'ad' } }, beats).beats, f = ad[3].fires.find(x => x.id === 'graphic:end-card');
    assert.ok(f, JSON.stringify(ad[3].fires)); assert.match(f.why, /the end card, with the click on the last word/); assert.strictEqual(ad[3].sense.class, 'cta');
    assert.deepStrictEqual(ad[3].fires.filter(x => /^graphic:/.test(x.id)).map(x => x.id), ['graphic:end-card'], 'the card is the one graphic on the ask: no CTA card under it');
    const org = BP.suggest({ ...C.defaultState(), job: JOB, output: { ...(C.defaultState().output || {}), goal: 'organic' } }, beats).beats; assert.ok(!org[3].fires.some(x => x.id === 'graphic:end-card'));
    edits = BP.editsOf({ beats: ad }); const caps = { flips: [] }; WE.applyCaptions(caps, edits, WORDS); card = caps.flips.find(x => x.scene === 'end-card');
    const ask = WORDS.filter(w => w.start >= 9), last = ask[ask.length - 1];
    assert.ok(card.end - card.start >= 2 && card.end - card.start <= 4.5, `${card.end - card.start} s`); assert.deepStrictEqual([card.start, card.at, card.button, card.draw], [+Math.max(ask[0].start, last.start - EC.LEAD).toFixed(3), last.start, 'Join', 'end-card']);
    assert.ok(card.end - last.end >= 2, 'it stays after the voice');
  });
  await t('the reel runs on by the card: its length is the spoken length and the card after the voice, the pieces and the voice untouched', () => {
    cut = { segs: [{ file: 'take.mp4', in: 0, out: 12 }], tail: 0.3 }; const segs = JSON.stringify(cut.segs), log = [];
    WE.applyCut(cut, edits, WORDS, log); const spoken = 12;
    assert.strictEqual(JSON.stringify(cut.segs), segs, 'the cut of the voice is the same'); assert.strictEqual(+(spoken + cut.tail).toFixed(3), +card.end.toFixed(3), `${spoken} + ${cut.tail} against the card's end ${card.end}`);
    assert.ok(log.some(l => /the end card: the reel runs .* s after the voice/.test(l)));
    WE.applyCut(cut, WE.EMPTY(), WORDS); assert.strictEqual(cut.tail, 0.3, 'taking the card off gives the tail back');
  });
  await t('the storyboard lists the card as its last card', () => {
    const build = join(ROOT, 'jobs', JOB, 'build'); mkdirSync(build, { recursive: true }); writeFileSync(join(build, 'cut.json'), JSON.stringify({ segs: [{ file: 'take.mp4', in: 0, out: 12 }], tail: +(card.end - 12).toFixed(3) }));
    writeFileSync(join(build, 'words.json'), JSON.stringify({ 'take.mp4': WORDS.map(w => [w.start, w.end, w.word]) })); writeFileSync(join(build, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ flips: [card] }) + ';\n');
    const B = SB.storyboard(ROOT, { ...C.defaultState(), job: JOB }, C.catalog()), z = B.cards[B.cards.length - 1];
    assert.ok(z.endCard && z.said === card.text && z.n === B.cards.length, JSON.stringify(z).slice(0, 300));
    for (const [k, v] of Object.entries(B.cards[0])) if (Array.isArray(v)) assert.ok(Array.isArray(z[k]), `the end card has ${k} as every card has: the storyboard page and the render estimate loop over it`);
  });
  let chrome = true; try { findChrome(); } catch { chrome = false; } const py = spawnSync(PY, ['-c', 'import PIL, numpy'], { stdio: 'ignore' }).status === 0;
  if (!chrome || !py) console.log('skipped the frames: no Chrome or no Python with Pillow and numpy');
  else await t('drawn, it fills the frame, and in the 4:5 export its words and button stand inside the 4:5 window', () => {
    const at = +(card.at + 0.5).toFixed(2), ink = (name, frame) => { const d = join(work, name); mkdirSync(d); writeFileSync(join(d, 'cut.json'), '{"segs":[]}');
      writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ captionStyle: 'classic', safeFrame: SA.frame(), exportFrame: frame, flips: [card] }) + ';\n');
      execFileSync(process.execPath, [join(KIT, 'render.mjs'), String(Math.ceil(card.end + 1)), String(at)], { cwd: d, stdio: 'pipe', env: { ...process.env, THEME: 'aigent', TEXTCHECK: '0', FACECHECK: '0' } });
      return JSON.parse(execFileSync(PY, ['-c', 'import sys, json, numpy as np\nfrom PIL import Image\na=np.array(Image.open(sys.argv[1]).convert("RGBA")).astype(int)\nbg=a[5,5,:3]\nd=(np.abs(a[...,:3]-bg).sum(-1)>90)&(a[...,3]>200)\nys=np.where(d.any(1))[0]\nprint(json.dumps([float((a[...,3]>200).mean()), int(ys.min()), int(ys.max())]))', join(d, 'stills', `t${at.toFixed(2)}.png`)]).toString()); };
    const tall = ink('t916', X.frameOf('reels')), feed = ink('t45', X.frameOf('feed45')), F = X.frameOf('feed45');
    assert.ok(tall[0] > 0.98, `the card fills the frame: ${tall[0]}`); assert.ok(feed[1] >= 285 && feed[2] <= 285 + 1350, `4:5: words and button from ${feed[1]} to ${feed[2]}, the window is 285 to 1635 (${JSON.stringify(F)})`);
  });
  await t('the button is as wide as its word, and the word shrinks only past the widest button', () => {
    const wide = px => 9 * px * 0.82, B = EC.fitButton(wide, 830); assert.ok(B.w >= wide(B.px) + 60 && B.px === 56, `Subscribe in a wide face: ${JSON.stringify(B)}`);
    assert.deepStrictEqual(EC.fitButton(px => 4 * px * 0.6, 830), { w: 360, px: 56 }, 'a short word keeps the usual button'); const tight = EC.fitButton(wide, 400); assert.ok(tight.w <= 400 && tight.px < 56 && wide(tight.px) <= tight.w, JSON.stringify(tight));
  });
  await t('verify flags a render that has the end card of its plan cut off', () => {
    assert.strictEqual(EC.check({ flips: [card] }, card.end), null); assert.match(EC.check({ flips: [card] }, 12), /the end card of the plan ends at .* but the video ends at 12\.00 s/); assert.strictEqual(EC.check({ flips: [] }, 5), null);
    assert.ok(readFileSync(join(KIT, 'verify.mjs'), 'utf8').includes("('./end-card.cjs').check(CAP, dur)"));
  });
  console.log(`\nthe end card: ${n} tests passed`);
} finally { rmSync(join(ROOT, 'jobs', JOB), { recursive: true, force: true }); rmSync(work, { recursive: true, force: true }); }
