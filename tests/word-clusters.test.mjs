// A video that copies a kinetic reel has word clusters on several lines, not on one (kit/studio/ref-clusters.mjs, kit/word-clusters.cjs), and what was picked
// from that reel is not taken off the list behind the person's back (kit/studio/picked-kept.mjs). Loop 4c: the first reel had twelve clusters in forty seconds,
// the person picked them, the plan had one, the agent took them off the list, and the draft had none.
// Run: node tests/word-clusters.test.mjs   (npm run check runs it too)
import assert from 'assert';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { join } from 'path';
const work = mkdtempSync(join(tmpdir(), 'clusters-')); process.env.STUDIO_DIR = join(work, 'studio');
const require = createRequire(import.meta.url), ROOT = join(import.meta.dirname, '..'), R = require('../kit/rules.cjs'), SAFE = require('../kit/safe-areas/index.cjs'), { execFileSync } = await import('child_process'), WC = require('../kit/word-clusters.cjs'), RC = await import('../kit/studio/ref-clusters.mjs'), KEPT = await import('../kit/studio/picked-kept.mjs'), C = await import('../kit/studio/core.mjs'), SBR = await import('../kit/studio/sb-ready.mjs');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
const times = k => Array.from({ length: k }, (_, i) => ({ start: 1 + i * 3.2, end: 2.5 + i * 3.2 })), fx = (id, studio_effect, k, status = 'has') => ({ ref: 'r1', id, studio_effect, status, description: id, times: times(k) });
// the two reels of Loop 4c as motion-match measured them: 78 percent of the titles of the first come in with a move, 15 percent of the second's
const PILE = fx('word-pile', 'titleBuild:pile', 12), R1 = { title: 'DfcnXbpOozx', moves: 0.78, picked: [PILE, fx('blur-in-words', 'entrance:blur-rise', 9)], all: [PILE, fx('end', 'titleBuild:card', 1), { ...fx('x', 'transition:cut', 1), times: [{ start: 39, end: 40.3 }] }] }, R2 = { title: 'DgX1p06g24W', moves: 0.15, picked: [fx('stack', 'titleBuild:line', 1)] };
const beat = (n, start, end, said, fires = [], moments = ['story']) => ({ n, start, end, said, moments, fires }), hero = say => ({ id: 'titleStyle:hero-word', say, why: 'x' }), one = say => ({ id: 'titleBuild:word', say, why: 'x' });
// the plan of Loop 4c, line for line
const PLAN = () => [beat(1, 0.66, 5.06, 'I spent two weeks in the dunes with just my radio and our business kept growing the whole time.', [{ id: 'titleStyle:italic-over', say: 'two weeks in the dunes', why: 'x' }, one('kept growing')], ['hook']),
  beat(2, 5.64, 9.3, 'I was out fly fishing cod with only a Wavelink Mini for internet back at base.', [{ id: 'titleBuild:line', say: 'Wavelink Mini for internet', why: 'x' }], ['name', 'story']), beat(3, 11.02, 15.26, 'Every night I check in from base in the Claude app and the newsletter never missed a send', [{ id: 'graphic:app-label', say: 'Claude', why: 'x' }, { id: 'titleBuild:line', say: 'newsletter never missed a send', why: 'x' }], ['objection', 'name']),
  beat(4, 17.01, 20.77, 'Back here, we have numerous AI agents, and each one does a job.', [{ id: 'effect:slow-push', say: 'Back here', why: 'x' }, { id: 'titleBuild:pile', say: 'each one does a job', why: 'x' }]), beat(5, 21.25, 24.13, 'They write our reports, build our widgets, and post our clips.', [one('reports'), one('widgets'), one('clips')], ['claim']),
  beat(6, 24.62, 26.13, 'aigent-os is their operating system.', [hero('aigent-os is their operating system')]), beat(7, 26.73, 27.83, 'Mike and I just set the direction.'), beat(8, 28.41, 32.85, 'We teach this and more in The AIgent Academy on Skool, so your business can run while you are away.', [], ['name', 'story']),
  beat(9, 33.21, 34.15, 'Want two weeks away, too?', [{ id: 'titleStyle:italic-over', say: 'two weeks away', why: 'x' }], ['claim']), beat(10, 34.55, 35.07, 'Comment SUCCESS.', [hero('Comment SUCCESS')], ['cta'])];
const has = b => b.fires.some(f => /^titleBuild:(pile|cluster)$/.test(f.id));

try {
  await t('a reel is kinetic when most of its titles come in with a move, and its word clusters count when they picked them', () => {
    const k = RC.kinetic([R1, R2]); assert.deepStrictEqual([k.title, k.times, Math.round(k.seconds), k.moves], ['DfcnXbpOozx', 12, 40, 0.78]);
    assert.strictEqual(RC.kinetic([R2]), null, 'a calm reel asks for none'); assert.strictEqual(RC.kinetic([{ ...R1, picked: [R1.picked[1]] }]), null, 'they left the clusters out: none'); assert.strictEqual(RC.kinetic([{ ...R1, moves: 0.3 }]), null);
    assert.strictEqual(RC.kinetic([{ ...R1, picked: [{ ...PILE, status: 'missing' }] }]), null, 'one Studio cannot make is not asked for'); assert.strictEqual(RC.picked({ ...C.defaultState(), job: 'x' }), null, 'a video that copies nobody');
  });
  await t('the plan of Loop 4c had one cluster: it needs three, gets them on lines that are free, and is not saved with fewer', () => {
    const k = RC.kinetic([R1, R2]), beats = PLAN(), w = RC.need(k, beats); assert.strictEqual(w.n, 3, 'a third as often as the reel, in 34 seconds');
    assert.match(RC.short(beats, k), /^DfcnXbpOozx is kinetic: words of mixed sizes come on round the head and shoulders 12 times in 40 s, and they picked that\. This plan has one line like it: put titleBuild:cluster on 3 lines at least.*One idea to a line/);
    beats[7].broll = 'their Skool page as a phone shows it'; const added = RC.carry(beats, k); assert.deepStrictEqual(added.map(a => a.beat), [6, 7], 'on the lines that have no title of their own or one plain one, and no picture'); assert.strictEqual(beats.filter(has).length, 3); assert.strictEqual(RC.short(beats, k), null);
    const b6 = beats[5], b7 = beats[6]; assert.deepStrictEqual([b6.fires.map(f => f.id), b6.fires[0].say, b6.fires[0].fields], [['titleBuild:cluster'], 'aigent-os is their operating system', { hero: 'aigent-os' }], 'it takes the place of the plain title there: one idea to a line');
    assert.deepStrictEqual([b7.fires[0].say, b7.fires[0].fields.hero], ['Mike and I just set the direction', 'direction']); assert.match(b7.fires[0].why, /DfcnXbpOozx has words like these all through it, 12 times, round the head and shoulders, so yours has them on 3 lines/);
    assert.ok(!has(beats[0]) && !has(beats[9]) && !has(beats[7]) && beats[4].fires.length === 3 && beats[1].fires[0].id === 'titleBuild:line', 'the opening, the ask, the line that shows a page, the list of three and the lines with a title of their own are as they were');
    const none = PLAN().map((b, i) => (i >= 5 && i <= 7 ? { ...b, broll: 'a picture' } : b)); assert.deepStrictEqual(RC.carry(none, k), []); assert.match(RC.short(none, k), /This plan has one line like it/, 'with no free line the agent is told, and chooses');
    assert.deepStrictEqual(RC.carry(beats, k), [], 'a second pass adds nothing'); assert.strictEqual(RC.need(R2.moves >= 0.5 ? R2 : null, PLAN()), null);
    // a short video: one line at least (lap5e: a floor of two made Studio refuse the plan until a second line had a pile), and never more than half of the lines that can carry one
    const few = [beat(1, 0, 3, 'this is the opening line', [], ['hook']), beat(2, 3, 6, 'we have many agents now'), beat(3, 6, 9, 'they write all our reports'), beat(4, 9, 11, 'comment SUCCESS now please', [], ['cta'])]; assert.strictEqual(RC.need(k, few).n, 1); assert.strictEqual(RC.need(k, few.slice(0, 2)), null, 'no room for two: nothing is asked');
    assert.strictEqual(RC.need(k, Array.from({ length: 40 }, (_, i) => beat(i + 1, i * 3, i * 3 + 3, 'a line with enough words in it'))).n, 12, 'a long one: as many as a third of the reel\'s rate');
  });
  await t('the draft is counted too: one cluster where three are called for is a flag before anybody sees the storyboard', () => {
    const d = join(work, 'jobs', 'k'), b = join(d, 'build'), T = (text, at, o = {}) => ({ mode: 7, start: at, end: at + 1.5, text, phrase: true, build: 'word', ...o }), write = flips => writeFileSync(join(b, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ flips }) + ';\n'); mkdirSync(join(b, 'quick'), { recursive: true });
    const flips = [T('two weeks', 1), T('each one does a job', 19, { build: 'pile' }), T('reports', 21), { mode: 0, start: 26, end: 27, text: 'Mike and I' }]; write(flips); assert.deepStrictEqual(WC.flags(b), [], 'no reel that calls for them: no flag');
    writeFileSync(join(d, 'clusters.json'), JSON.stringify({ need: 3, from: 'DfcnXbpOozx', times: 12, seconds: 40.3 })); const [f] = WC.flags(b); assert.strictEqual(WC.count({ flips }), 1);
    assert.deepStrictEqual([f.check, f.at, f.what], ['motion', 1, 'only one title is a cluster of words round the head and shoulders, and DfcnXbpOozx has them all through it (12 in 40 s): 3 lines should have one']); assert.match(f.fix, /studio_plan_video puts them on 3 lines.*titleBuild:cluster on a short phrase of 2 more lines.*their sign-off of the storyboard \("looks good"\) is their answer/);
    write(flips.filter(x => x.build !== 'pile')); assert.match(WC.flags(b)[0].what, /^no title is a cluster/); writeFileSync(join(b, 'quick', 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ flips }) + ';\n'); assert.strictEqual(WC.flags(join(b, 'quick')).length, 1, 'the storyboard and the quick preview draw from a folder below');
    write([...flips, T('so your business can run', 30, { build: 'cluster' }), T('a b c', 32, { each: [{ i: 0, n: 1, place: 'left' }, { i: 1, n: 1, at: [0.5, 0.3] }] })]); assert.deepStrictEqual(WC.flags(b), [], 'three of them: words somebody placed round the head count');
    assert.match(SBR.textMessage({ text: [{ ...f, n: 1 }] }), /^The storyboard is not ready: one place has titles that stand still\. Card 1, 0:01\.0: only one title is a cluster/);
  });
  await t('what they picked from the kinetic reel is not taken off the list by sending the list again', () => {
    const s = { ...C.defaultState(), job: 'k' }, use = [PILE, fx('blur-in-words', 'entrance:blur-rise', 9), fx('rings', 'titleBuild:ring', 1, 'missing')]; s.reference.effects = { for: 'none', use, picks: [], at: Date.now() - 5000 };
    const their = (text, ms) => { const m = { id: s.chat.length + 17, role: 'user', from: 'ui', to: 'agent', at: new Date(Date.now() + ms).toISOString(), text }; s.chat.push(m); return m; }, said = their('from the first one 2, 8, 11', -60000), again = ids => ({ reference: { effects: { use: ids.map(id => ({ ref: 'r1', id })) }, message: said.id } });
    assert.throws(() => KEPT.guardPicks(s, again(['blur-in-words'])), /message 17 is from before they picked it: show it to the person and wait for their answer/, 'the message they picked with is no yes to less');
    assert.throws(() => KEPT.guardPicks(s, { reference: { effects: { use: [{ ref: 'r1', id: 'blur-in-words' }] } } }), /They picked this, and the change takes it out of the video: "word-pile"\. Ask them first/);
    KEPT.guardPicks(s, again(['word-pile', 'blur-in-words'])); KEPT.guardPicks(s, again(['word-pile', 'blur-in-words', 'another'])); KEPT.guardPicks(s, { reference: { mode: 'look' } });
    // the second reel has an effect of the same id, and they picked that too: sending the list with the first reel's only takes the second reel's out
    { const two = { ...s, reference: { ...s.reference, effects: { ...s.reference.effects, use: [...use, { ...PILE, ref: 'r2', description: 'word piles of the second reel' }] } } }, send = use => ({ reference: { effects: { use } } });
      assert.throws(() => KEPT.guardPicks(two, send([{ ref: 'r1', id: 'word-pile' }, { ref: 'r1', id: 'blur-in-words' }])), /the change takes it out of the video: "word piles of the second reel"\. Ask them first/);
      KEPT.guardPicks(two, send([{ ref: 'r1', id: 'word-pile' }, { ref: 'r1', id: 'blur-in-words' }, { ref: 'r2', id: 'word-pile' }])); KEPT.guardPicks(two, send([{ id: 'word-pile' }, { id: 'blur-in-words' }]), undefined); }
    const now = their('leave the word piles out, too busy', 1000); KEPT.guardPicks(s, { reference: { effects: { use: [{ ref: 'r1', id: 'blur-in-words' }] }, message: now.id } }); KEPT.guardPicks(s, again(['blur-in-words']), now.id);
  });
  await t('Loop 4d: where the reel\'s clusters were picked, the piles of a draft stand round the head and shoulders, as the reel\'s do', async () => {
    const d = join(work, 'jobs', 'r'), b = join(d, 'build'); mkdirSync(b, { recursive: true }); const pile = { mode: 7, start: 20.6, end: 22.62, text: 'aigent-os is their operating system', key: 'aigent-os', phrase: true, build: 'pile' }; // a cluster line of the plan of Loop 4d
    writeFileSync(join(b, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ flips: [pile, { ...pile, start: 26, end: 27, text: 'so your business can run' }] }) + ';\n'); assert.deepStrictEqual(WC.into(b), [], 'no reel that calls for them: piles stay piles');
    writeFileSync(join(d, 'clusters.json'), JSON.stringify({ need: 3, from: 'DfcnXbpOozx', times: 11, seconds: 40.3 })); assert.match(WC.into(b)[0], /^titles: 2 word piles round the head and shoulders, as DfcnXbpOozx has its clusters$/);
    assert.deepStrictEqual(R.readCaptions(join(b, 'captions.js')).flips.map(f => f.build), ['cluster', 'cluster']); assert.ok(/\.\.\.WCL\.into\(build\)/.test(readFileSync(join(ROOT, 'kit', 'reel.cjs'), 'utf8')), 'every draft');
    // a pile whose words were placed one by one (set_word_edits) keeps them: a cluster would find spots of its own
    const placed = { ...pile, start: 30, end: 31, text: 'away too', each: [{ i: 0, n: 1, at: [0.3, 0.62] }, { i: 1, n: 1, at: [0.72, 0.64] }] };
    writeFileSync(join(b, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ flips: [pile, placed] }) + ';\n'); WC.into(b); assert.deepStrictEqual(R.readCaptions(join(b, 'captions.js')).flips.map(f => f.build), ['cluster', 'pile']);
    let chrome = true; try { (await import('../kit/chrome.mjs')).findChrome(); } catch { chrome = false; } if (!chrome) return console.log('skipped the frames: no Chrome');
    // drawn with the face of the office take at 0:23 (measured on a replay of the session). A key word said last after three words or more still has them
    // in one line over the head: there is no order to read in a scatter (kit/overlay.html cluster): how many of its words stand off the top, as motion-match counts the
    // titles of a reel (kit/motion-match/manner.mjs "low": not above the head). DfcnXbpOozx has 0.65 of them so
    const ZONE = [555, 870, 918, 1238, 808], draw = build => { const x = join(work, 'd' + build), words = pile.text.split(' ').map((w, i) => [+(0.2 + i * 0.2).toFixed(2), +(0.33 + i * 0.2).toFixed(2), w]); mkdirSync(x); writeFileSync(join(x, 'cut.json'), '{"segs":[]}');
      writeFileSync(join(x, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ captionStyle: 'classic', fonts: 'anton', titleEntrance: 'none', safeFrame: SAFE.frame(), faceTrack: { fps: 8, zones: Array.from({ length: 40 }, () => ZONE) }, flips: [{ ...pile, start: 0.2, end: 3, words, build }] }) + ';\n');
      execFileSync(process.execPath, [join(ROOT, 'kit', 'render.mjs'), '3.5'], { cwd: x, stdio: 'pipe', env: { ...process.env, THEME: 'neutral', SHOWN: 'only', TEXTCHECK: '0', FACECHECK: '0', WORDCHECK: '0' } });
      const W = JSON.parse(readFileSync(join(x, 'shown.json'), 'utf8')).words.filter(w => w.kind === 'title').map(w => ({ w: w.w, x0: w.box[0] * 1080, y0: w.box[1] * 1920, x1: (w.box[0] + w.box[2]) * 1080, y1: (w.box[1] + w.box[3]) * 1920 }));
      return { W, low: W.filter(w => w.y1 > ZONE[4] + 20).length / Math.max(1, W.length) }; };
    const was = draw('pile'), now = draw('cluster'), R0 = SAFE.rect(), face = { x0: ZONE[0], y0: ZONE[1], x1: ZONE[2], y1: ZONE[3] };
    assert.ok(was.low < 0.3, `a pile stacks from the top: ${was.low} of its words stand off it`); assert.ok(now.low >= 0.5 && now.W.length >= 5, `a cluster stands round the head and shoulders: ${now.low} of its words, the reel 0.65`);
    for (const w of now.W) { assert.ok(w.x0 >= R0.x0 - 2 && w.x1 <= R0.x1 + 2 && w.y0 >= R0.y0 - 2 && w.y1 <= R0.y1 + 2, `"${w.w}" inside the safe area`); assert.ok(!(w.x0 < face.x1 && w.x1 > face.x0 && w.y0 < face.y1 && w.y1 > face.y0 + 0.1 * (face.y1 - face.y0)), `"${w.w}" off the face`); }
  });
  console.log(`\nword clusters: ${n} tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
