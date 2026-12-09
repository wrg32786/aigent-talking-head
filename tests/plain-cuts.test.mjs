// An unplanned transition never replaces a planned cut (lap5d item 1). The person asked for plain cuts and no lime; saying yes to the plan switched on every
// effect both reference reels had, the first reel's shrink-to-card exit (polaroid) took the place of the plain cuts at 0:03 and 0:07, Studio refused to switch
// it off without another exit in its place, and its border came out green. Here on another script (a pottery class), with other references:
//   1. a yes to the plan switches on what the plan's lines fire and the lead reference's fonts, grade and captions; nothing that plays at a cut by itself
//   2. any effect can be switched off with nothing in its place, a title's exit too, and it stays off when the references' picks are carried over
//   3. plain cuts (the person's words, or the transition pick): no title's exit owns a cut, the cut stays a hard cut in the picture and in the overlay
//   4. the print's border is the look's paper, never green: the xfade expression gets its picture in the planes it was written for
import assert from 'assert';
import { execFileSync, spawnSync } from 'child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';

const require = createRequire(import.meta.url), KIT = join(dirname(fileURLToPath(import.meta.url)), '..', 'kit');
const TMP = mkdtempSync(join(tmpdir(), 'plain-cuts-test-'));
process.env.STUDIO_DIR = join(TMP, 'state'); mkdirSync(process.env.STUDIO_DIR, { recursive: true });
const C = await import('../kit/studio/core.mjs'), PU = await import('../kit/studio/plan-use.mjs');
const R = require('../kit/rules.cjs'), LK = require('../kit/look.cjs'), XFX = require('../kit/xfx.cjs');
let n = 0; const ok = async (m, f) => { await f(); n++; console.log('ok ' + m); };

// two references of a pottery class: the lead one (a calm studio reel) and a second, louder one with a polaroid ending, a black and white grade and four entrances
const e = (id, studio_effect, status = 'has') => ({ id, studio_effect, status, times: [{ start: 1, end: 2 }], kind: 'text', description: id });
const lead = { ref: 'calm-studio', lead: true, effects: [e('word-top', 'titleBuild:word'), e('sand-captions', 'captionStyle:classic'), e('warm-grade', 'finish:warm'), e('serif', 'fontFace:fraunces'), e('fade-out', 'titleExit:dip-black', 'partial'), e('punch-ins', 'editing:punch')] };
const loud = { ref: 'loud-wheel', lead: false, effects: [e('pile', 'titleBuild:pile'), e('print-out', 'titleExit:polaroid', 'partial'), e('bw', 'finish:mono'), e('rise', 'entrance:blur-rise'), e('typed', 'entrance:typewriter'), e('whip', 'transition:whip-pan'), e('card', 'editing:colour-card'), e('chips', 'graphic:sparkle', 'missing')] };

await ok('a yes to the plan includes measured moves from both references', () => {
  const use = PU.useOf([lead, loud], new Set(['titleBuild:word', 'titleBuild:pile', 'transition:whip-pan']));
  const ids = use.map(u => u.id).sort();
  assert.deepStrictEqual(ids, ['print-out', 'fade-out', 'rise', 'typed', 'pile', 'sand-captions', 'serif', 'warm-grade', 'whip', 'word-top'].sort(), 'fired on a line, or the lead\'s fonts, grade and captions: ' + ids.join());
  for (const no of ['bw', 'card', 'punch-ins', 'chips']) assert.ok(!ids.includes(no), `${no} goes on only when a line fires it or the person picks it`);
});
await ok('with plain cuts nothing that plays at a cut is switched on, even where a line fires it', () => {
  const use = PU.useOf([lead, loud], new Set(['titleBuild:word', 'transition:whip-pan', 'titleExit:polaroid']), { plain: true }).map(u => u.id);
  assert.ok(!use.includes('whip') && !use.includes('print-out'), use.join());
  assert.ok(use.includes('word-top') && use.includes('warm-grade'));
});
process.env.STUDIO_MODE = 'gated'; // The legacy chat infers plain cuts from a request.
await ok('plain cuts are heard in the person\'s own words, and a no or a complaint is not an ask', () => {
  for (const t of ['plain cuts, music low, no whooshes', 'just hard cuts please', 'Straight cuts only.', 'no transitions', 'keep it simple: cuts only']) assert.ok(PU.hearsPlainCuts(t), t);
  for (const t of ['no plain cuts', "don't do hard cuts", 'the plain cuts feel boring, add some whips', 'cut the intro', 'make the cuts snappier', 'the hard cuts at 0:05 feel jumpy', 'fewer hard cuts']) assert.ok(!PU.hearsPlainCuts(t), t);
  const s = C.defaultState(); C.applyPatch(s, { say: 'here is my plan. plain cuts, music low', from: 'ui' });
  assert.deepStrictEqual(s.picks.transition && s.picks.transition.allow, ['cut'], 'the chat line itself picks the plain cut');
  assert.ok(PU.plainCuts(s));
  const t = C.defaultState(); C.applyPatch(t, { say: 'the plain cuts feel boring', from: 'ui' }); assert.ok(!PU.plainCuts(t));
});
delete process.env.STUDIO_MODE;
await ok('any effect switches off with nothing in its place: a title\'s exit too, and the reel is told', () => {
  const s = C.defaultState(), cat = C.catalog();
  assert.deepStrictEqual(C.applyPatch(s, { picks: { 'titleExit:polaroid': 'allow' } }, cat).errs, []);
  assert.ok(C.compose(s).args.join(' ').includes('--title-exit polaroid'));
  const r = C.applyPatch(s, { picks: { 'titleExit:polaroid': 'deny' } }, cat);
  assert.deepStrictEqual(r.errs, [], 'no "pick another one instead"');
  assert.deepStrictEqual(s.picks.titleExit, { allow: [], deny: ['polaroid'] });
  const { args, locks } = C.compose(s);
  assert.ok(!args.includes('--title-exit'));
  assert.deepEqual(locks.noTitleExits, ['polaroid']);
  const flips = ['polaroid','dip-black'].map((exit,start) => ({mode:7, start, end:start+1, text:'Wheel', exit}));
  assert.deepEqual(R.resolveTitles({flips}, {locks}).map(t=>t.exit), [null,'dip-black']);
  assert.deepStrictEqual(C.applyPatch(s, { picks: { 'titleEffect:decode': 'deny' } }, cat).errs, [], 'a title effect too');
});
process.env.STUDIO_MODE = 'gated'; // The legacy planner restores reference choices unless explicitly denied.
await ok('an effect switched off stays off when the references\' effects are chosen again (a yes to a plan, another lead)', async () => {
  const RFX = await import('../kit/studio/ref-effects.mjs');
  writeFileSync(join(process.env.STUDIO_DIR, 'effects-library.json'), JSON.stringify({ [loud.ref]: { ref: loud.ref, savedAt: 1, effects: loud.effects }, [lead.ref]: { ref: lead.ref, savedAt: 1, effects: lead.effects } }));
  const s = { ...C.defaultState(), reference: { mode: 'influence' } }, cat = C.catalog();
  assert.deepStrictEqual(RFX.choose(s, { use: [{ ref: loud.ref, id: 'print-out' }, { ref: lead.ref, id: 'warm-grade' }] }, { from: 'ui' }).errs, []);
  assert.deepStrictEqual(s.picks.titleExit.allow, ['polaroid'], 'chosen: on');
  C.applyPatch(s, { picks: { 'titleExit:polaroid': 'deny' } }, cat);
  const r = RFX.choose(s, { use: [{ ref: loud.ref, id: 'print-out' }, { ref: lead.ref, id: 'warm-grade' }] }, { from: 'ui' });
  assert.deepStrictEqual(s.picks.titleExit, { allow: [], deny: ['polaroid'] }, 'still off');
  assert.ok(r.notes.some(x => /titleExit:polaroid is switched off by you/.test(x)), r.notes.join('; '));
  assert.ok(s.picks.finish.allow.includes('warm'), 'the rest of the choice holds');
});
await ok('two measured exits land on separate titles after the reference selection', async () => {
  const RFX = await import('../kit/studio/ref-effects.mjs'), mix = require('../kit/title-mix.cjs');
  const s = C.defaultState();
  const result = RFX.choose(s, {use:[{ref:lead.ref,id:'fade-out'}, {ref:loud.ref,id:'print-out'}]}, {from:'ui'});
  assert.deepEqual(result.errs, []);
  const caps = {flips:[0,1,2].map(start => ({mode:7,start,end:start+1,text:'Wheel'}))};
  caps.flips[1].exit = false;
  mix.apply(caps,RFX.titleMix(s));
  assert.deepEqual(new Set(caps.flips.map(f => f.exit)), new Set(['dip-black','polaroid',false]));
});
delete process.env.STUDIO_MODE;
await ok('plain cuts: no title\'s exit owns a cut, in the picture or in the overlay', () => {
  const cut = { segs: [{ file: 'a.mp4', in: 0, out: 2 }, { file: 'b.mp4', in: 0, out: 2, transition: 'cut' }], tail: 0 };
  const caps = { titleExit: 'polaroid', flips: [{ start: 0.3, end: 1.98, mode: 7, text: 'CLAY|Wheel', phrase: true }] };
  const named = {...cut,segs:[cut.segs[0],{...cut.segs[1],transition:'torn-paper',wordCut:true}]};
  assert.deepEqual(R.titleExitSeams(caps, named), {});
  assert.strictEqual(R.titleExitSeams(caps, cut)[1].exit, 'polaroid', 'with no lock the exit is the transition there, as before');
  const locked = { ...cut, locks: { transitions: ['cut'] } };
  assert.deepStrictEqual(R.titleExitSeams(caps, locked), {});
  assert.strictEqual(R.resolveTitles(caps, locked)[0].exit, null, 'the title just ends: its exit needs the cut to move');
  assert.strictEqual(LK.cutsOf(locked, caps)[1], null, 'a hard cut in the picture');
  assert.strictEqual(R.resolveTitles({ ...caps, titleExit: 'blow-up' }, locked)[0].exit, 'blow-up', 'an exit of the title alone still plays');
});
if (spawnSync('ffmpeg',['-version'],{stdio:'ignore'}).status !== 0) {
  console.log('skip the rendered print border: ffmpeg unavailable');
} else await ok('the print\'s border is the look\'s paper and never green, whatever planes the finished shot is in', () => {
  const d = join(TMP, 'asm'), ff = a => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a], { cwd: d, stdio: 'pipe' }); mkdirSync(d);
  for (const [f, c] of [['a.mp4', '0x3a5a7a'], ['b.mp4', '0x7a5a3a']]) ff(['-f', 'lavfi', '-i', `color=c=${c}:s=1080x1920:r=24:d=2`, '-f', 'lavfi', '-i', 'sine=f=300:d=2', '-shortest', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', f]);
  // a graded second shot: the teal grade (colorbalance) works in RGB planes, as on lap5d's 0:03 and 0:07
  writeFileSync(join(d, 'cut.json'), JSON.stringify({ segs: [{ file: 'a.mp4', in: 0, out: 1.5 }, { file: 'b.mp4', in: 0, out: 1.5, finish: 'teal' }], tail: 0, grade: false, glitch: false }));
  writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ flips: [{ start: 0.2, end: 1.45, mode: 7, text: 'ONE|Two', phrase: true, exit: 'polaroid' }] }) + ';\n');
  execFileSync(process.execPath, [join(KIT, 'assemble.cjs'), 'out.mp4'], { cwd: d, env: { ...process.env, NOBED: '1', NOSFX: '1' }, stdio: 'pipe' });
  ff(['-ss', '1.3', '-i', 'out.mp4', '-frames:v', '1', '-vf', 'scale=270:480', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'f.raw']);
  const b = readFileSync(join(d, 'f.raw')); let green = 0, paper = 0;
  const [pr, pg, pb] = [1, 3, 5].map(k => parseInt(LK.open(d).look.paint.cards.light.bg.slice(k, k + 2), 16));
  for (let i = 0; i < b.length; i += 3) { if (b[i + 1] > 170 && b[i] < 150 && b[i + 2] < 150) green++; if (Math.abs(b[i] - pr) < 14 && Math.abs(b[i + 1] - pg) < 14 && Math.abs(b[i + 2] - pb) < 14) paper++; }
  assert.ok(green < 40, `no green border (${green} green pixels)`);
  assert.ok(paper > 400, `the border is the look's paper (${paper} pixels)`);
  assert.ok(XFX.xfadeOpts({ custom: 'polaroid' }, { paper: '#123456' }).includes(`${XFX.yuv('#123456')[0]}`), 'the paper is asked for by the one who draws');
});
rmSync(TMP, { recursive: true, force: true });
console.log(`plain-cuts: ${n} passed`);
