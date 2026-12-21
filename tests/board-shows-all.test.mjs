// The storyboard shows what the render will make: the B-roll lane (full frame and split), scenes you built, a picture in the middle of
// every drawn cut, and a line with how long the render takes and what it costs.
// Run: node tests/board-shows-all.test.mjs   (the pictures need ffmpeg, Chrome and Python with OpenCV; it says so and skips without them)
import assert from 'assert';
import { execFileSync, spawnSync } from 'child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit'), work = mkdtempSync(join(tmpdir(), 'board-')); process.env.STUDIO_DIR = join(work, 'studio'); process.env.SCENES_DIR = join(work, 'scenes');
const C = await import('../kit/studio/core.mjs'), BP = await import('../kit/studio/board-preview.mjs'), AR = await import('../kit/studio/as-rendered.mjs'), EST = await import('../kit/studio/estimate.mjs'), { storyboard } = await import('../kit/studio/storyboard.mjs'), { findChrome } = await import('../kit/chrome.mjs'), { PY } = await import('../kit/logo-fetch.mjs');
const FF = spawnSync('ffmpeg', ['-version']).status === 0, CV = spawnSync(PY, ['-c', 'import cv2, numpy, PIL']).status === 0; let CHROME = false; try { CHROME = !!findChrome(); } catch {}
let n = 0; const t = async (name, fn) => { if (await fn() === 'skip') return; n++; console.log('ok ' + name); }, skip = why => { console.log('skip: ' + why); return 'skip'; };
const JOB = `board-test-${process.pid}`, jd = join(ROOT, 'jobs', JOB), b = join(jd, 'build');
const ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a]), words = 'look at this page it has a map and then we go'.split(' ').map((w, i) => [0.1 + i * 0.5, 0.45 + i * 0.5, w]);
const cut = { segs: [{ file: 'take.mp4', in: 0, out: 3 }, { file: 'take.mp4', in: 3, out: 6, transition: 'whip-pan' }], tail: 0, vignette: false };
const scene = { mode: 39, start: 4.6, end: 5.8, text: '', name: 'Green card', id: 'ref-green', html: '<div class="g"></div>', css: '.g{position:absolute;inset:0;background:#00ff00}', seconds: 1, x: 0.3, y: 0.1, w: 0.4, h: 0.1 };

try {
  mkdirSync(b, { recursive: true }); const media = { take: join(b, 'take.mp4'), full: join(work, 'full.mp4'), top: join(work, 'top.mp4') };
  if (FF) for (const [k, c] of [['take', 'gray'], ['full', 'blue'], ['top', 'red']]) ff('-f', 'lavfi', '-i', `color=c=${c}:s=270x480:r=24:d=6`, '-pix_fmt', 'yuv420p', media[k]); else for (const f of Object.values(media)) writeFileSync(f, 'x');
  writeFileSync(join(b, 'words.json'), JSON.stringify({ 'take.mp4': words })); writeFileSync(join(b, 'cut.json'), JSON.stringify(cut)); writeFileSync(join(b, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ runningCaptions: false, flips: [scene] }) + ';\n');
  const lane = { inserts: [{ file: media.full, at: 0.5, dur: 1, in: 0, place: 'full', beat: 1, clip: 'a' }, { file: media.top, at: 2, dur: 0.9, in: 0, place: 'top', beat: 2, clip: 'b' }, { file: media.full, at: 3.4, dur: 0.8, in: 0, place: 'card', beat: 3, clip: 'c' }], skipped: [] }, s = { ...C.defaultState(), job: JOB };

  await t('the B-roll a render adds is on the board, and the draft stays as it was', () => {
    assert.deepStrictEqual(storyboard(ROOT, s, null).cards.flatMap(c => c.broll), [], 'before: none'); AR.keepLane(b, lane); const board = storyboard(ROOT, s, null); assert.deepStrictEqual(board.cards.flatMap(c => c.broll.map(x => [x.place, x.at])), [['full', 0.5], ['top', 2], ['card', 3.4]]);
    assert.ok(board.cards[0].cuts.some(c => c.kind === 'broll in')); assert.strictEqual(readFileSync(join(b, 'cut.json'), 'utf8'), JSON.stringify(cut)); assert.strictEqual((AR.asRendered(b).cut.inserts || []).length, 2, 'a panel is drawn with the graphics');
    const sig = BP.sigOf(b); AR.keepLane(b, { ...lane, inserts: lane.inserts.slice(0, 1) }); assert.notStrictEqual(BP.sigOf(b), sig, 'other B-roll, other pictures'); AR.keepLane(b, null); assert.strictEqual(storyboard(ROOT, s, null).cards.flatMap(c => c.broll).length, 0); AR.keepLane(b, lane);
  });

  await t('a picture in the middle of every drawn cut', () => {
    const m = BP.movesOf(cut, [{ n: 1, cuts: [{ kind: 'scene', at: 3, transition: 'whip-pan' }, { kind: 'scene', at: 5, transition: 'cut' }] }]); assert.deepStrictEqual(m.map(x => [x.tx, x.t]), [['whip-pan', 3.15]], 'a plain cut needs no picture of its own'); assert.deepStrictEqual(BP.movesOf(cut, [{ n: 1, cuts: [{ kind: 'scene', at: 3, transition: 'film-burn' }] }]).map(x => x.t), [3.083], 'the middle of its four frames');
  });

  await t('the pictures: full frame and split B-roll, the scene, and the drawn cut half way', () => {
    if (!FF || !CHROME || !CV) return skip('no ffmpeg, Chrome or Python with OpenCV for the pictures test');
    const board = storyboard(ROOT, s, null); writeFileSync(join(b, 'storyboard', 'cards.json'), JSON.stringify(board.cards)); execFileSync(process.execPath, [join(KIT, 'studio', 'board-preview.mjs'), b], { stdio: 'pipe' });
    const P = BP.saved(b).shots, px = (f, x, y) => JSON.parse(execFileSync(PY, ['-c', 'import sys,json\nfrom PIL import Image\nprint(json.dumps(Image.open(sys.argv[1]).convert("RGB").getpixel((int(sys.argv[2]),int(sys.argv[3])))))', f, String(x), String(y)], { encoding: 'utf8' })), at = x => P.filter(p => !p.transition).reduce((m, p) => (Math.abs(p.t - x) < Math.abs(m.t - x) ? p : m));
    const full = px(at(1.2).file, 270, 480); assert.ok(full[2] > 150 && full[0] < 90, `the full frame clip: ${full}`); const top = px(at(2.5).file, 270, 120), low = px(at(2.5).file, 270, 860); assert.ok(top[0] > 150 && top[1] < 90 && low[0] < 170, `the split panel on top, you below: ${top} ${low}`);
    const g = px(at(5.4).file, 270, 144); assert.ok(g[1] > 180 && g[0] < 90, `the scene: ${g}`); const tx = P.filter(p => p.transition); assert.deepStrictEqual(tx.map(p => p.transition), ['whip-pan']); assert.ok(existsSync(tx[0].file)); assert.ok(storyboard(ROOT, s, null).cards.some(c => c.previews.some(p => p.transition === 'whip-pan')));
    assert.ok(existsSync(join(b, 'storyboard', 'shown.json')), 'and what is where, for a click on the picture');
  });

  await t('the line on the board: how long, how much work, and what costs money; it learns from this computer', () => {
    const board = { seconds: 30, cards: [{ effects: [{ seconds: 2 }] }] }, e = EST.estimate(s, board, false, false); assert.ok(/about \d+ minutes?/.test(e.text) && /CPU minute/.test(e.text) && /No paid services/.test(e.text), e.text); assert.strictEqual(e.work.effects, 16);
    const some = EST.estimate(s, board, false, true).text; assert.ok(/No clips to pay for\. Some steps may run on your Modal account\.$/.test(some) && !/runs on this computer/.test(some), some); // steps on Modal are paid for, so it never says free
    const paid = EST.estimate({ ...s, broll: { [JOB]: { asks: [{ prompt: 'a lake', estimate: { usd: 0.28 } }, { prompt: 'a sky' }] } } }, board); assert.ok(/2 clips to generate wait for your yes, about \$0\.28 \(not every price is known\)/.test(paid.text), paid.text);
    for (let i = 0; i < 3; i++) EST.learn(100, 200); assert.strictEqual(EST.pace(), 2); assert.ok(EST.estimate(s, board).seconds > e.seconds * 1.9); EST.learn(100, 5); assert.strictEqual(EST.pace(), 2, 'a render that stopped at once teaches nothing');
  });
  console.log(`\n${n} storyboard tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); rmSync(jd, { recursive: true, force: true }); }
