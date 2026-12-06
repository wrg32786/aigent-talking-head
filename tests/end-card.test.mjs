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
  await t('an ad that ends on its ask gets the end card after the ask, 2 to 4 s long, the ask once with its verb on the button; an organic video gets none', () => {
    const ad = BP.suggest({ ...C.defaultState(), job: JOB, output: { ...(C.defaultState().output || {}), goal: 'ad' } }, beats).beats, f = ad[3].fires.find(x => x.id === 'graphic:end-card');
    assert.ok(f, JSON.stringify(ad[3].fires)); assert.match(f.why, /the end card, with the click on the last word/); assert.strictEqual(ad[3].sense.class, 'cta');
    assert.deepStrictEqual(ad[3].fires.filter(x => /^graphic:/.test(x.id)).map(x => x.id), ['graphic:end-card'], 'the card is the one graphic on the ask: no CTA card under it');
    const org = BP.suggest({ ...C.defaultState(), job: JOB, output: { ...(C.defaultState().output || {}), goal: 'organic' } }, beats).beats; assert.ok(!org[3].fires.some(x => x.id === 'graphic:end-card'));
    edits = BP.editsOf({ beats: ad }); const caps = { flips: [] }; WE.applyCaptions(caps, edits, WORDS); card = caps.flips.find(x => x.scene === 'end-card');
    const ask = WORDS.filter(w => w.start >= 9), last = ask[ask.length - 1];
    assert.ok(card.end - card.start >= 2 && card.end - card.start <= 4.5, `${card.end - card.start} s`); assert.deepStrictEqual([card.start, card.at, card.button, card.text, card.draw], [+(last.end + EC.LAND).toFixed(3), +(last.end + EC.LAND + EC.PRESS_AT).toFixed(3), 'Join', 'our growing bread club', 'end-card']);
    assert.ok(card.end - last.end >= 2, 'it stays after the voice');
  });
  await t('lap3d: the card lands after the last word, never while they talk; it says the ask once, its text and button set from the plan; the ask title hands over as it lands', () => {
    const W = 'Comment SUCCESS.'.split(' ').map((word, i) => ({ start: +(10 + i * 0.4).toFixed(3), end: +(10.3 + i * 0.4).toFixed(3), word })), R = require('../kit/rules.cjs');
    const caps = { flips: [{ mode: 7, start: 9.9, end: 11, text: 'Comment|SUCCESS', key: 'SUCCESS', ask: 10.4, cta: true, words: W.map(w => [w.start, w.end, w.word]) }] };
    WE.applyCaptions(caps, { ...WE.EMPTY(), graphics: [{ say: 'Comment SUCCESS', graphic: 'end-card' }] }, W); const c = caps.flips.find(x => x.scene === 'end-card');
    assert.deepStrictEqual([c.start, c.text, c.button], [+(W[1].end + EC.LAND).toFixed(3), 'SUCCESS', 'Comment'], 'after SUCCESS, the word once over its verb');
    const cut = { segs: [{ file: 'take.mp4', in: 0, out: 11 }], tail: 0.3 }; R.holdCta(caps, cut); assert.strictEqual(caps.flips[0].end, c.start, 'the held title stops where the card comes in: SUCCESS is never on screen twice');
    const own = { flips: [] }; WE.applyCaptions(own, { ...WE.EMPTY(), graphics: [{ say: 'Comment SUCCESS', graphic: 'end-card', fields: { text: 'Comment SUCCESS below', button: 'Comment now' } }] }, W);
    assert.deepStrictEqual([own.flips[0].text, own.flips[0].button], ['Comment SUCCESS below', 'Comment now'], 'the plan or the person sets the card\'s words and its button');
    assert.deepStrictEqual(EC.split('and join our growing bread club.'), { text: 'our growing bread club', button: 'Join' });
  });
  await t('lap3c: a take that ends right after the ask holds its last frame under the end card, or under the ask title when it asks to ("hold"); without either the reel ends with the picture', () => {
    const b = join(work, 'hold'); mkdirSync(b, { recursive: true }); execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=540x960:d=3:r=24', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', join(b, 'take.mp4')]);
    const TE = require('../kit/take-end.cjs'), R = require('../kit/rules.cjs'), mk = () => ({ segs: [{ file: 'take.mp4', in: 0, out: 2.95 }], tail: 2.3 });
    const plain = mk(); assert.match(TE.into(b, plain, { flips: [] }), /^WARNING: the take has only/); assert.ok(plain.tail < 0.2 && plain.ended, 'nothing asked: no frozen frame');
    const card = mk(); assert.match(TE.into(b, card, { flips: [{ mode: 39, scene: 'end-card', start: 3, end: 5.3 }] }), /its last frame holds 2\.\d s under the end card/); assert.deepStrictEqual([card.tail, card.ended], [2.3, undefined]);
    const caps = { flips: [{ mode: 7, start: 2, end: 2.9, text: 'Comment|BREAD', key: 'BREAD', holdLast: 2, words: [[2.1, 2.4, 'Comment'], [2.5, 2.9, 'BREAD']] }] }, asked = { segs: [{ file: 'take.mp4', in: 0, out: 2.95 }], tail: 0.3 };
    R.holdCta(caps, asked); assert.ok(asked.holdLast && asked.tail >= 1.5, JSON.stringify(asked)); assert.match(TE.into(b, asked, caps), /under the closing title, as asked/); assert.ok(asked.tail >= 1.5 && !asked.ended);
    assert.deepStrictEqual(WE.validate({ titles: [{ say: 'Comment BREAD', hold: 2 }] }).errs, []); assert.match(WE.validate({ titles: [{ say: 'Comment BREAD', hold: 20 }] }).errs.join(' '), /hold is a number from 0\.5 to 6/);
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
  await t('item 5: the plan sets the card\'s words and its button, and with none the button is the verb of the ask, also one Studio has no list entry for ("Check"): never a fixed "Go"', () => {
    const ad = BP.suggest({ ...C.defaultState(), job: JOB, output: { ...(C.defaultState().output || {}), goal: 'ad' } }, beats).beats, f = ad[3].fires.find(x => x.id === 'graphic:end-card'); f.fields = { text: 'Join the club', button: 'Join now' };
    const caps = { flips: [] }; WE.applyCaptions(caps, BP.editsOf({ beats: ad }), WORDS); const c = caps.flips.find(x => x.scene === 'end-card'); assert.deepStrictEqual([c.text, c.button], ['Join the club', 'Join now'], 'the plan\'s fields');
    assert.deepStrictEqual(EC.split('Check the link in my bio.'), { text: 'link in my bio', button: 'Check' }); assert.deepStrictEqual(EC.split('so visit crustly dot com'), { text: 'crustly dot com', button: 'Visit' }); assert.strictEqual(EC.verb(''), 'Go', 'only an empty ask');
  });
  if (chrome && py) await t('item 5: while they talk nothing of the card is on the face; it comes after the last word, the ask title hands over, and the face check counts no text of either on the face', () => {
    const d = join(work, 'face'); mkdirSync(d); const W = 'Comment SUCCESS.'.split(' ').map((word, i) => ({ start: +(1 + i * 0.45).toFixed(2), end: +(1.35 + i * 0.45).toFixed(2), word }));
    const caps = { captionStyle: 'classic', faceTrack: { fps: 8, zones: Array.from({ length: 48 }, () => [380, 700, 700, 1100, 640]) }, flips: [{ mode: 7, start: 0.9, end: 2.6, text: 'Comment|SUCCESS', key: 'SUCCESS', ask: 1.45, cta: true, phrase: true, snap: false, build: 'word', layer: 'front', words: W.map(w => [w.start, w.end, w.word]) }] };
    WE.applyCaptions(caps, { ...WE.EMPTY(), graphics: [{ say: 'Comment SUCCESS', graphic: 'end-card' }] }, W); require('../kit/rules.cjs').holdCta(caps, { segs: [{ file: 'take.mp4', in: 0, out: 2.4 }], tail: 0.3 });
    const card = caps.flips.find(x => x.scene === 'end-card'), ask = caps.flips.find(x => x.mode === 7); assert.ok(card.start >= W[1].end && ask.end <= card.start + 1e-6, JSON.stringify([card.start, ask.end]));
    writeFileSync(join(d, 'cut.json'), '{"segs":[]}'); writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify(caps) + ';\n');
    execFileSync(process.execPath, [join(KIT, 'render.mjs'), String(Math.ceil(card.end + 0.5))], { cwd: d, stdio: 'pipe', env: { ...process.env, THEME: 'aigent', SHOWN: '0', TEXTCHECK: '0', WORDCHECK: '0' } });
    const fc = JSON.parse(readFileSync(join(d, 'facecheck.json'), 'utf8')); assert.strictEqual(fc.overlapMoments, 0, JSON.stringify(fc.hits.slice(0, 4)));
    // the face check reads text only: the frame itself, while SUCCESS is said, has nothing of the card on the face (the zone), and once it lands the card fills it
    const say = +(W[1].start + 0.15).toFixed(2), on = +(card.start + 0.5).toFixed(2); execFileSync(process.execPath, [join(KIT, 'render.mjs'), String(Math.ceil(card.end + 0.5)), `${say},${on}`], { cwd: d, stdio: 'pipe', env: { ...process.env, THEME: 'aigent', TEXTCHECK: '0', FACECHECK: '0' } });
    const cover = at => +execFileSync(PY, ['-c', 'import sys, numpy as np\nfrom PIL import Image\na=np.array(Image.open(sys.argv[1]).convert("RGBA"))[700:1100,380:700,3]\nprint(float((a>200).mean()))', join(d, 'stills', `t${at.toFixed(2)}.png`)]).toString();
    assert.ok(cover(say) < 0.2, `while SUCCESS is said the face zone is ${cover(say)} covered`); assert.ok(cover(on) > 0.98, `the card, once it lands: ${cover(on)}`);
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
