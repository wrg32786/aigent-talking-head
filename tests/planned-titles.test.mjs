// The titles of a video are the ones in the plan the person said yes to (kit/planned-titles.cjs), and a brush word leaves the word under it and the head
// alone (kit/brush-check.cjs, kit/brush-title.cjs). Loop 4c had BACK HERE on card 4: a brush title in no plan, across more than half of BACK, under the cap.
// Run: node tests/planned-titles.test.mjs   (the frames need Chrome; part of npm run check)
import assert from 'assert';
import { execFileSync } from 'child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit'), work = mkdtempSync(join(tmpdir(), 'planned-'));
const PT = require('../kit/planned-titles.cjs'), BC = require('../kit/brush-check.cjs'), BT = require('../kit/brush-title.cjs'), WE = require('../kit/word-edits.cjs'), R = require('../kit/rules.cjs'), { findChrome } = await import('../kit/chrome.mjs'), SBR = await import('../kit/studio/sb-ready.mjs');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
// the office take of Loop 4c, and the plan they said yes to: a slow camera move on "Back here", a title on "each one does a job"
const SAID = 'Back here we have numerous AI agents and each one does a job Mike and I just set the direction Comment SUCCESS'.split(' ').map((word, i) => ({ start: +(17 + i * 0.4).toFixed(2), end: +(17.3 + i * 0.4).toFixed(2), word }));
const PLAN = ok => ({ at: 1, beats: [{ n: 4, said: 'Back here, we have numerous AI agents, and each one does a job.', fires: [{ id: 'effect:slow-push', say: 'Back here' }, { id: 'titleBuild:pile', say: 'each one does a job' }] }, { n: 7, said: 'Mike and I just set the direction.', fires: [], plain: 'caption only' }, { n: 10, said: 'Comment SUCCESS.', fires: [{ id: 'titleStyle:hero-word', say: 'Comment SUCCESS' }] }], ...(ok ? { ok: 25 } : {}) });
const at = say => WE.find(SAID, say), title = (say, o = {}) => { const w = at(say); return { mode: 7, start: w.start, end: w.end + 0.6, text: say, phrase: true, build: 'word', ...o }; };
const job = (name, plan) => { const d = join(work, 'jobs', name); mkdirSync(join(d, 'build'), { recursive: true }); writeFileSync(join(d, 'notes.json'), JSON.stringify({ version: 1, notes: [], plan })); return d; };

try {
  await t('with a plan they said yes to, the draft makes no title of its own: BACK HERE is gone, and what was planned, asked for or set by hand stays', () => {
    const flips = () => [title('Back here', { stack: 'italic-over', layer: 'behind' }), { mode: 0, start: 18, end: 19, text: 'we have numerous AI agents' }, title('each one does a job', { wordEdit: true }), title('Mike and I', { wordEdit: true }), title('set the direction', { wordEdit: true, asked: 41 }), title('just', { pinned: true }), title('Comment SUCCESS', { made: 'cta' })];
    const caps = { density: 'dense', flips: flips() }, log = [], gone = PT.only(caps, { jobDir: job('signed', PLAN(true)), words: SAID, find: WE.find }, log);
    assert.deepStrictEqual(gone.map(f => f.text), ['Back here']); assert.match(log[0], /^titles: 1 that the draft made by itself is left out, the plan they said yes to has none there \("Back here" at 17s\)$/);
    assert.deepStrictEqual(caps.flips.map(f => [f.text, !!f.unplanned]), [['we have numerous AI agents', false], ['each one does a job', false], ['Mike and I', true], ['set the direction', false], ['just', false], ['Comment SUCCESS', false]], 'a title an edit puts where the plan has none is marked, until they asked for it');
    assert.strictEqual(caps.density, undefined, 'words on screen all the time are planned too'); const dense = { density: 'dense', flips: flips() }; PT.only(dense, { jobDir: job('dense', PLAN(true)), words: SAID, find: WE.find, density: 'dense' }); assert.strictEqual(dense.density, 'dense');
    // the transcript was put right after the plan: "each one does a job" is said another way now, and the title on that line is still a planned one
    const fixed = SAID.map(w => (w.word === 'does' ? { ...w, word: 'has' } : w)), c2 = { flips: [{ ...title('each one', { wordEdit: true }), text: 'each one has a job' }, title('Mike and I', { wordEdit: true })] }; PT.only(c2, { jobDir: job('reworded', { ...PLAN(true), beats: PLAN(true).beats.map(b => (b.n === 4 ? { ...b, start: 17, end: 21.7 } : b)) }), words: fixed, find: WE.find }); assert.deepStrictEqual(c2.flips.map(f => !!f.unplanned), [false, true]);
    // a remake of a reel has the reel's own titles where the reel has them: with a plan signed off too, they stay
    { const d = job('remake', PLAN(true)), c = { density: 'dense', flips: flips() }; writeFileSync(join(d, 'build', 'look.json'), JSON.stringify({ from: 'reference', mode: 'recreate' })); assert.strictEqual(PT.only(c, { jobDir: d, build: join(d, 'build'), words: SAID, find: WE.find }), null); assert.deepStrictEqual([c.flips.length, c.density], [7, 'dense']);
      writeFileSync(join(d, 'build', 'look.json'), JSON.stringify({ from: 'reference', mode: 'look' })); assert.strictEqual(PT.only(c, { jobDir: d, build: join(d, 'build'), words: SAID, find: WE.find }).length, 1, 'a draft that copies the look only is held to the plan'); }
    // no plan, or one that waits for their answer: the draft is as it was
    for (const [name, plan] of [['waiting', PLAN(false)], ['none', null]]) { const c = { density: 'dense', flips: [...flips(), title('Mike and I', { wordEdit: true, unplanned: true })] }; assert.strictEqual(PT.only(c, { jobDir: job(name, plan), words: SAID, find: WE.find }), null); assert.deepStrictEqual([c.flips.length, c.density, c.flips.some(f => f.unplanned)], [8, 'dense', false], name); }
  });

  await t('a real draft: the word edits are applied, the title of the look is left out, and its words get a caption in the next step', () => {
    const d = job('draft', PLAN(true)), b = join(d, 'build'); writeFileSync(join(b, 'cut.json'), JSON.stringify({ segs: [{ file: 'take.mp4', in: 0, out: 27 }], tail: 0 })); writeFileSync(join(b, 'words.json'), JSON.stringify({ 'take.mp4': SAID.map(w => [w.start, w.end, w.word]) }));
    writeFileSync(join(b, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ density: 'dense', flips: [title('Back here', { stack: 'italic-over' }), { mode: 0, start: 18, end: 19.4, text: 'we have numerous AI agents' }] }) + ';\n');
    WE.write(d, { titles: [{ say: 'each one does a job', effect: ['titleBuild:word'], hero: 'job' }, { say: 'Mike and I', effect: ['titleBuild:word'] }] });
    const log = WE.applyToBuild(b), caps = R.readCaptions(join(b, 'captions.js')), T = caps.flips.filter(f => f.mode === 7);
    assert.ok(log.some(l => /^titles: 1 that the draft made by itself is left out/.test(l)), log.join(' | ')); assert.deepStrictEqual(T.map(f => [f.text.replace(/\|/g, ' '), !!f.unplanned]), [['and each one does a job', false], ['Mike and I', true], ['Comment SUCCESS', false]], 'the word they are asked to write is big by itself, as the plan has it'); assert.ok(!T.some(f => f.fill), 'and no piles of words nobody planned');
    assert.deepStrictEqual(WE.applyToBuild(b).filter(l => /left out/.test(l)), [], 'a second pass finds nothing more to leave out'); assert.strictEqual(R.readCaptions(join(b, 'captions.js')).flips.filter(f => f.mode === 7).length, 3);
    // asked for by them: the same title is in
    WE.write(d, { titles: [{ say: 'Mike and I', effect: ['titleBuild:word'], asked: 41 }] }); WE.applyToBuild(b); assert.deepStrictEqual(R.readCaptions(join(b, 'captions.js')).flips.filter(f => f.mode === 7 && !f.cta).map(f => [f.text, f.asked, !!f.unplanned]), [['Mike and I', 41, false]]);
    assert.match(WE.validate({ titles: [{ say: 'Mike', asked: 'yes' }] }).errs[0], /asked is a number/);
  });

  await t('the check of every frame names a title that is in no plan, and the storyboard calls it that', () => {
    const flips = [title('Mike and I', { wordEdit: true, unplanned: true }), title('each one does a job', { wordEdit: true })], c = PT.start({ fps: 24, flips }), word = f => ({ kind: 'title', alpha: 1, start: f.start, w: 'x', box: { x: 0, y: 0, w: 10, h: 10, px: 80 } });
    for (let f = 0; f < 12; f++) c.frame(f, f / 24, [word(flips[0]), word(flips[0]), word(flips[1])]); const [flag, more] = c.end();
    assert.deepStrictEqual([flag.check, flag.what, flag.words, more], ['unplanned', 'the title "Mike and I" is not in the plan they said yes to', ['Mike', 'and', 'I'], undefined]); assert.match(flag.fix, /Take it out.*studio_plan_video.*asked: the id of their message/);
    const quick = PT.start({ fps: 24, flips }); quick.frame(0, 0, [word(flips[0])]); assert.deepStrictEqual(quick.end(), [], 'one frame of it is no title on screen');
    assert.match(SBR.textMessage({ text: [{ ...flag, n: 4, at: 17.3 }] }), /^The storyboard is not ready: one place has a title that is not in the plan they said yes to\. Card 4, 0:17\.3: the title "Mike and I"/);
    assert.match(SBR.textMessage({ text: [{ n: 4, at: 17.3, check: 'brush', what: 'x' }] }), /one place has a brush word that covers what it lies on/); assert.match(SBR.textMessage({ text: [{ n: 4, at: 17.3, check: 'head', what: 'x' }] }), /one place has a word that lies on the head, or is hidden behind it/);
  });

  await t('a brush word across over 35 percent of a bold letter is flagged even when a reference used that placement', () => {
    const S = R.titleSizes(); assert.ok(S.reach >= 0.3 && S.reach <= 0.45, 'measured on the reel the style is from: ' + S.reach);
    assert.strictEqual(BT.room(S, [{ asc: 200, desc: 0 }, { asc: 120, desc: 0 }], [true, false], 1, 0), -60, 'a brush word alone lies on the lower part');
    const word = { w: 300, asc: 72, desc: 2, cap: 72, caps: true }, long = { ...word, w: 600 }, thin = (BT.fit(S, { tall: 200, wide: 700, over: long, under: word }).over * 74) / 100 / 200; assert.ok(thin <= S.reach + 0.05, `with a detail line the long brush starts at the compact size: ${thin}`);
    const short = BT.fit(S, { tall: 200, wide: 700, over: word, under: word }); assert.ok(!short.mid && (short.over * 74) / 100 / 200 > S.reach + 0.1, 'a short one lies on the foot as one alone does, and the line stands under it (NEVER, MISSED, A SEND)');
    // ink: the part of a word's box that is inside the asked part of the frame, as the page counts it
    const inFace = (q, Z) => Math.max(0, Math.min(q.box.x + q.box.w, Z.x1) - Math.max(q.box.x, Z.x0)) * Math.max(0, Math.min(q.box.y + q.box.h, Z.y1) - Math.max(q.box.y, Z.y0)) * 0.5;
    const w = (word, font, x, y, ww, h, o = {}) => ({ kind: 'title', stack: true, alpha: 1, el: '7@17.3#0', start: 17.3, w: word, font, box: { x, y, w: ww, h, px: h }, ...o }), run = (L, zone, flips = []) => { const c = BC.start({ fps: 24, sizes: S, inFace, flips }); for (let f = 0; f < 12; f++) c.frame(f, f / 24, L, zone); return c.end().map(x => x.what); };
    // as it was drawn in Loop 4c (measured on its storyboard picture): HERE from 48 percent down BACK. In the reel: CREATION from 62 percent down CONTENT, and
    // AFFORDABLE across the middle of GOOD with MICROPHONE on its foot, 109 percent as wide as GOOD (measured on its frame, 2026-12-05)
    const back = [w('BACK', 'Alumni Sans', 256, 352, 562, 208), w('HERE', 'Protest Revolution', 336, 452, 444, 156)];
    const content = [w('CONTENT', 'Alumni Sans', 138, 126, 796, 185), w('CREATION', 'Protest Revolution', 140, 240, 804, 150)];
    const good = [w('GOOD', 'Alumni Sans', 170, 238, 640, 275), w('AFFORDABLE', 'Protest Revolution', 141, 338, 698, 120, { brushEmphasis: false }), w('MICROPHONE', 'Alumni Sans', 330, 470, 400, 60)];
    const highReach = flags => flags.filter(f => f.includes('chosen reach'));
    assert.match(highReach(run(back)).join(), /55 percent of the height.*reach of 40 percent/);
    for (const lockup of [content, good]) assert.deepEqual(highReach(run(lockup)), []);
    for (const lockup of [back, content, good]) assert.ok(run(lockup).some(f => /covers .* percent of a letter/.test(f)));
    const requested = run(back, null, [{start: 17.3, overShare: .6}]);
    assert.deepEqual(highReach(requested), []);
    assert.ok(requested.some(f => /55 percent of a letter/.test(f)));
    const early = [w('CREATION', 'Alumni Sans', 138, 226, 796, 185), w('CONTENT', 'Protest Revolution', 140, 150, 804, 150)];
    assert.deepEqual(highReach(run(early)), [], 'a brush word said first can reach across the upper part');
    for (const brush of [w('WOODS', 'Protest Revolution', 200, 280, 650, 90), w('DUNES', 'Protest Revolution', 300, 270, 480, 90)]) {
      const flags = run([w('TWO', 'Alumni Sans', 200, 200, 230, 110), w('WEEKS', 'Alumni Sans', 480, 200, 370, 110), w('in', 'Alumni Sans', 500, 120, 60, 50), brush]);
      assert.deepEqual(flags.filter(f => !f.includes('percent of a letter')), [], 'small words above the bold line are left alone');
      assert.equal(flags.length, brush.w === 'WOODS' ? 0 : 1);
    }
    // where a brush word meets the head or the cap is no matter of this check: the head goes in front of every word that lies on it (kit/head-front.cjs, tests/head-front.test.mjs)
    const head = { x0: 380, y0: 460, x1: 700, y1: 800, crown: 330 }, on = [w('BACK', 'Alumni Sans', 248, 127, 591, 227), w('HERE', 'Protest Revolution', 248, 290, 591, 184)];
    assert.deepStrictEqual(run(on, head), []); assert.deepStrictEqual(run(on.map(q => ({ ...q, back: true })), head), []);
    assert.deepStrictEqual(BT.clear(true, 2, 0), { li: 1, up: 0.45 }); assert.deepStrictEqual(BT.clear(false, 2, 1), { li: 1, up: 0.12 });
  });

  let chrome = true; try { findChrome(); } catch { chrome = false; console.log('skipped: no Chrome to draw frames with'); }
  const zones = z => ({ faceTrack: { fps: 8, zones: Array(24).fill(z) } });
  const draw = (flip, o = {}) => { const d = join(work, 'd' + Math.random().toString(36).slice(2)), words = flip.text.split(/[ |]/).map((w, i) => [+(0.2 + i * 0.15).toFixed(2), +(0.33 + i * 0.15).toFixed(2), w]); mkdirSync(d); writeFileSync(join(d, 'cut.json'), '{"segs":[]}');
    writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ captionStyle: 'classic', fonts: 'anton', fontRoles: { hero: 'alumni-sans', small: 'alumni-sans', accent: 'protest-revolution', sub: 'alumni-sans' }, titleRoles: { caps: ['hero', 'accent', 'sub'] }, titleEntrance: 'none', titleFlicker: false, ...o, flips: [{ start: 0.2, end: 2.6, mode: 7, phrase: true, snap: false, build: 'word', words, ...flip }] }) + ';\n');
    execFileSync(process.execPath, [join(KIT, 'render.mjs'), '3'], { cwd: d, stdio: 'pipe', env: { ...process.env, THEME: 'neutral', SHOWN: 'only', TEXTCHECK: '0', FACECHECK: '0', WORDCHECK: '0' } }); const j = f => JSON.parse(readFileSync(join(d, f), 'utf8')), W = j('shown.json').words; return { of: w => { const x = W.find(q => q.w === w); return { y: x.box[1] * 1920, h: x.box[3] * 1920 }; }, flags: j('textflags.json').flags.map(f => [f.check, f.what]) }; };
  if (chrome) await t('on the frames: BACK HERE as it is drawn now has no flag, on the cap it goes behind the head by itself, and a title set behind the head stands clear of it', () => {
    const brush = { text: 'Back here', stack: 'italic-over', place: 'above' }, a = draw(brush), top = a.of('BACK'), over = a.of('HERE'), share = (top.y + top.h - over.y) / top.h;
    assert.deepStrictEqual(a.flags, []); assert.ok(share > 0.2 && share <= 0.35, `HERE lies over the lower ${Math.round(share * 100)} percent of BACK`);
    assert.deepStrictEqual(draw(brush, zones([380, 460, 700, 800, 330])).flags, [], 'HEAD IN FRONT: on the cap it goes behind the head or off it, and nothing is left to flag');
    const b = draw({ ...brush, layer: 'behind' }, zones([380, 560, 700, 900, 430])), foot = b.of('HERE').y + b.of('HERE').h; assert.deepStrictEqual(b.flags, []); assert.ok(foot < 430 - 40, `the foot of the brush word is at ${Math.round(foot)}, the bare crown at 430`);
    const three = draw({ text: 'Good affordable microphone', key: 'Good', stack: 'italic-over', place: 'above' }), g = three.of('GOOD'), af = three.of('AFFORDABLE'); assert.deepStrictEqual(three.flags, []); assert.ok(af.h < g.h * 0.75 && af.y >= g.y + .65 * g.h - 2 && af.y < g.y + g.h, `with a line under them the brush still crosses the foot: ${JSON.stringify([g, af])}`);
    const plain = draw({ text: 'Game changer', key: 'changer', place: 'above', layer: 'behind' }, zones([380, 560, 700, 900, 430])), f2 = plain.of('CHANGER').y + plain.of('CHANGER').h; assert.ok(f2 > foot && f2 < 440, `a bold word still tucks its foot behind the hair: ${Math.round(f2)}`);
    assert.deepStrictEqual(draw({ text: 'Mike and I', wordEdit: true, unplanned: true }).flags, [['unplanned', 'the title "Mike and I" is not in the plan they said yes to']]);
  });
  console.log(`\nplanned titles and brush words: ${n} tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
