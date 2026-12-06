// The plan check (kit/plan-check.mjs, spec section 10): a drafted job against its builder plan. A filter set to Hook
// only but laid over the whole video is caught, fixed in round 2 and shows green; transitions not picked or outside
// their timing, key words, titles, repo shots and the call to action are checked; the moments to look at; the render's
// own face, text and contrast checks; an agent's looked-at checks are kept beside the measured ones. The B-roll
// brain's rows: green on a good draft, shown with no builder plan, each failing on a crafted bad one, and the repo
// rule also catching a text-only card, a takeover and a full-screen card.
// Run: node tests/plan-check.test.mjs   (npm run check runs it)
import assert from 'assert';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'fs';
import { tmpdir } from 'os';
import { join, dirname } from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import * as PC from '../kit/plan-check.mjs';
import { blank } from '../kit/studio/wizard/plan.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const TMP = mkdtempSync(join(tmpdir(), 'plan-check-test-'));
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
// a 20 s job: hook to 4 s, body, then "Follow for more tools like this." from 16 s, in four pieces of one take
const LINES = [[0, 4, 'This tool saves me hours every single week.'], [4, 8, 'It reads your notes and makes a draft.'], [8, 12, 'The preview shows every change you make.'], [12, 16, 'It sorts the files in your folder too.'], [16, 20, 'Follow for more tools like this.']];
function job(name, { plan = blank(), cut = {}, caps = {} } = {}) {
  const jobs = join(TMP, 'jobs'), build = join(jobs, name, 'build'), clips = join(TMP, 'clips-' + name); mkdirSync(build, { recursive: true }); mkdirSync(clips, { recursive: true });
  const words = []; for (const [a, b, text] of LINES) { const ws = text.split(' '), step = (b - a) / ws.length; ws.forEach((w, i) => words.push([+(a + i * step).toFixed(2), +(a + (i + 0.8) * step).toFixed(2), w])); }
  writeFileSync(join(clips, 'clips.json'), JSON.stringify({ clips: [{ file: 'take.mp4', words }] }));
  const segs = [[0, 4], [4, 8], [8, 12], [12, 16], [16, 20]].map(([a, b]) => ({ file: join(clips, 'take.mp4'), in: a, out: b }));
  writeFileSync(join(build, 'cut.json'), JSON.stringify({ segs, ...cut }));
  writeFileSync(join(build, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ flips: [{ start: 0.2, end: 2, text: 'This tool saves me hours', mode: 0 }], ...caps }) + ';\n');
  writeFileSync(join(build, 'video-plan.json'), JSON.stringify(plan));
  return { jobs, build };
}
const P = f => { const p = blank(); f(p); return p; };

try {
  await t('a filter set to Hook only but over the whole video is caught, fixed in round 2 and shows green', () => {
    const { build } = job('filt', { plan: P(p => { p.filters = { ids: ['mono'], when: 'hook' }; }), cut: { finish: 'mono' } });
    const first = PC.run(build); const f1 = first.checks.find(c => c.id === 'filters');
    assert.strictEqual(f1.ok, false); assert.match(f1.note, /covers the whole video/); assert.strictEqual(first.round, 1);
    const r = PC.run(build, { fix: true });
    assert.strictEqual(r.round, 2); assert.deepStrictEqual(r.rounds.map(x => x.failed.includes('filters')), [true, false]);
    assert.ok(r.checks.find(c => c.id === 'filters').ok, 'green after the fix'); assert.ok(r.needsRender && /only on the hook/.test(r.fixed[0].note));
    assert.ok(PC.run(build).needsRender, 'Check again still says to render');
    const cut = JSON.parse(readFileSync(join(build, 'cut.json'), 'utf8'));
    assert.ok(!cut.finish && cut.segs[0].finish === 'mono' && cut.segs.slice(1).every(s => !s.finish), 'only the hook has the filter');
    assert.ok(existsSync(join(build, 'scene-plan.json')) && existsSync(join(build, 'plan-check.json')));
    assert.ok(PC.run(build).checks.find(c => c.id === 'filters').ok, 'and it stays fixed');
  });
  await t('filters: missing on the hook, No filters taken off, and no fix when Studio\'s own setting differs', () => {
    const { build } = job('fmiss', { plan: P(p => { p.filters = { ids: ['mono'], when: 'hook' }; }) });
    const r1 = PC.run(build), f1 = r1.checks.find(c => c.id === 'filters'); assert.strictEqual(f1.ok, false); assert.match(f1.note, /missing on the hook/);
    const held = PC.run(build, { fix: true, state: { finishWhen: 'none' } }); assert.strictEqual(held.fixed.length, 0); assert.match(held.checks.find(c => c.id === 'filters').note, /pick it again/);
    assert.ok(PC.run(build, { fix: true, state: { finishWhen: 'hook' } }).checks.find(c => c.id === 'filters').ok);
    const { build: b2 } = job('fnone', { plan: P(p => { p.filters = { ids: [], when: 'hook' }; }), cut: { finish: 'mono' } });
    const r2 = PC.run(b2, { fix: true }); assert.ok(r2.checks.find(c => c.id === 'filters').ok, 'No filters: taken off, never added');
    const cut = JSON.parse(readFileSync(join(b2, 'cut.json'), 'utf8')); assert.ok(!cut.finish && cut.segs.every(x => !x.finish));
  });
  await t('transitions: only picked ones, only where the timing keeps them, both fixed', () => {
    const { build } = job('tr', { plan: P(p => { p.transitions = { ids: ['whip'], when: 'hook-cta' }; }) });
    const c = JSON.parse(readFileSync(join(build, 'cut.json'), 'utf8')); c.segs[1].transition = 'whip'; c.segs[2].transition = 'zoom'; c.segs[4].transition = 'whip'; writeFileSync(join(build, 'cut.json'), JSON.stringify(c));
    const r1 = PC.run(build); assert.strictEqual(r1.checks.find(x => x.id === 'transitions').ok, false); assert.match(r1.checks.find(x => x.id === 'transitions').note, /zoom/);
    assert.strictEqual(r1.checks.find(x => x.id === 'transitions-when').ok, false);
    const r = PC.run(build, { fix: true }); assert.ok(r.checks.find(x => x.id === 'transitions').ok && r.checks.find(x => x.id === 'transitions-when').ok, JSON.stringify(r.checks));
    const after = JSON.parse(readFileSync(join(build, 'cut.json'), 'utf8')); assert.strictEqual(after.segs[2].transition, 'cut', 'the body seam is a plain cut'); assert.strictEqual(after.segs[1].transition, 'whip');
    // a seam you set yourself stays yours
    const { build: b3 } = job('tr2', { plan: P(p => { p.transitions = { ids: ['whip'], when: 'every-cut' }; }) });
    const c3 = JSON.parse(readFileSync(join(b3, 'cut.json'), 'utf8')); c3.segs[2].transition = 'zoom'; c3.edited = { transitions: [2] }; writeFileSync(join(b3, 'cut.json'), JSON.stringify(c3));
    assert.ok(PC.run(b3, { fix: true }).checks.find(x => x.id === 'transitions').ok); assert.strictEqual(JSON.parse(readFileSync(join(b3, 'cut.json'), 'utf8')).segs[2].transition, 'zoom');
  });
  await t('repo mode: a full screen repo shot or README text fails the repo rule row', () => {
    const on = P(p => { p.content.repoFeature = true; p.content.repos = ['https://github.com/demo/tool']; });
    const bad = job('rr', { plan: on, cut: { inserts: [{ file: 'x.png', at: 5, dur: 2, place: 'full', repo: true }, { file: 'y.png', at: 8, dur: 2, place: 'frame', repo: true }] } });
    const r = PC.run(bad.build), row = r.checks.find(x => x.id === 'repo-rule');
    assert.ok(row && !row.ok && /full screen/.test(row.note) && row.time === 5.3, JSON.stringify(row));
    const good = job('rg', { plan: on, cut: { inserts: [{ file: 'y.png', at: 8, dur: 2, place: 'frame', repo: true }] } });
    assert.ok(PC.run(good.build).checks.find(x => x.id === 'repo-rule').ok);
  });
  await t('auto-fix runs with rounds 1; repo-off puts card b-roll back full screen; the report carries its plan signature', () => {
    const { build } = job('r1', { plan: P(p => { p.filters = { ids: ['mono'], when: 'hook' }; }), cut: { finish: 'mono' } });
    const r = PC.run(build, { fix: true, rounds: 1 }); assert.strictEqual(r.fixed.length, 1, 'one fix pass even with rounds 1');
    assert.strictEqual(r.planSig, PC.planSig(JSON.parse(readFileSync(join(build, 'video-plan.json'), 'utf8'))));
    assert.notStrictEqual(PC.planSig(P(p => { p.filters = { ids: ['mono'], when: 'whole' }; })), r.planSig, 'a plan change gives another signature');
    const off = job('roff', { cut: { inserts: [{ file: 'x.png', at: 5, dur: 2, place: 'top', repo: true }, { file: 'own.mp4', at: 9, dur: 2, place: 'frame', fit: 'whole', fullBefore: true, bands: { repo: 0.45 }, frameBg: ['#fff', '#eee'] }] } });
    PC.run(off.build, { fix: true }); const cut = JSON.parse(readFileSync(join(off.build, 'cut.json'), 'utf8'));
    assert.deepStrictEqual(cut.inserts, [{ file: 'own.mp4', at: 9, dur: 2, place: 'full' }]);
  });
  await t('repo mode with no repo shots still fails on full screen b-roll', () => {
    const on = P(p => { p.content.repoFeature = true; p.content.repos = ['https://github.com/demo/tool']; });
    const { build } = job('rfull', { plan: on, cut: { inserts: [{ file: 'own.mp4', at: 5, dur: 2, place: 'full' }] } });
    const row = PC.run(build).checks.find(x => x.id === 'repo-rule'); assert.ok(row && row.ok === false && /full screen/.test(row.note), JSON.stringify(row));
  });
  await t('key words, titles, repo shots and the call to action', () => {
    const { build } = job('kw', { plan: P(p => { p.words.keyWords.level = 'strong'; p.words.titles.on = false; }), cut: { inserts: [{ file: 'x.png', at: 5, dur: 2, place: 'top', repo: true }] }, caps: { flips: [{ start: 0.2, end: 2, text: 'This tool', mode: 0 }, { start: 5, end: 7, text: 'Big title', mode: 7 }] } });
    const r1 = PC.run(build), by = id => r1.checks.find(x => x.id === id);
    assert.strictEqual(by('key-words').ok, false); assert.strictEqual(by('titles').ok, false); assert.match(by('titles').note, /draft again/);
    assert.strictEqual(by('repo').ok, false); assert.match(by('repo').note, /earlier plan/); assert.ok(by('cta').ok, 'follow for more is a call to action');
    const r = PC.run(build, { fix: true }), b2 = id => r.checks.find(x => x.id === id);
    assert.ok(b2('key-words').ok && !r.checks.some(x => x.id === 'repo'), 'repo shots taken out');
    assert.strictEqual(PC.readCaptions(join(build, 'captions.js')).keyWords, 'strong');
    assert.strictEqual(b2('titles').ok, false, 'titles need a new draft: not fixed here');
  });
  await t('no call to action heard: said on the page, with what to do', () => {
    const { build } = job('nocta', { plan: blank() });
    const c = JSON.parse(readFileSync(join(build, 'cut.json'), 'utf8')); c.segs = c.segs.slice(0, 4); writeFileSync(join(build, 'cut.json'), JSON.stringify(c));
    const r = PC.run(build); const cta = r.checks.find(x => x.id === 'cta');
    assert.strictEqual(cta.ok, false); assert.match(cta.note, /did not hear a call to action/); assert.match(cta.note, /Extras/);
  });
  await t('the moments to look at, and the render\'s own face, text and contrast checks', async () => {
    const { build } = job('pts', { plan: blank(), caps: { flips: [{ start: 0.2, end: 2, text: 'This tool', mode: 0 }, { start: 5, end: 7, text: 'Big title', mode: 7 }] } });
    const c = JSON.parse(readFileSync(join(build, 'cut.json'), 'utf8')); c.segs[2].transition = 'whip'; c.segs[0].finish = 'mono'; writeFileSync(join(build, 'cut.json'), JSON.stringify(c));
    writeFileSync(join(build, 'facecheck.json'), JSON.stringify({ faceSafe: false, hits: [{ t: 6.2 }] })); writeFileSync(join(build, 'legibility.json'), JSON.stringify({ under: 1, spans: [[8.4, 9, 2.1]] }));
    const st = PC.load(build); const pts = PC.checkpoints(st.cut, st.caps, build).map(p => p.id);
    for (const id of ['caption-1', 'hook-end', 'cta', 'title-1-in', 'title-1', 'seam-2', 'filter-1']) assert.ok(pts.includes(id), id + ' in ' + pts.join());
    const r = PC.run(build); const face = r.checks.find(x => x.id === 'face'); assert.strictEqual(face.ok, false); assert.strictEqual(face.time, 6.2);
    assert.strictEqual(r.checks.find(x => x.id === 'contrast').time, 8.4, 'legibility spans are [start, end, ratio]');
    // a render result older than the cut is from an earlier render: left out
    const { utimesSync } = await import('fs'); const old = new Date(Date.now() - 60000); utimesSync(join(build, 'facecheck.json'), old, old);
    assert.ok(!PC.run(build).checks.some(x => x.id === 'face'));
    // a cut changed after the render (its render-sig.json no longer matches) also leaves the results out
    const { createHash } = await import('crypto'), h = n => createHash('sha1').update(readFileSync(join(build, n))).digest('hex');
    writeFileSync(join(build, 'facecheck.json'), JSON.stringify({ faceSafe: false, hits: [{ t: 6.2 }] }));
    writeFileSync(join(build, 'render-sig.json'), JSON.stringify({ cut: h('cut.json'), captions: h('captions.js') }));
    assert.ok(PC.run(build).checks.some(x => x.id === 'face'), 'matching signature: counted');
    const c2 = JSON.parse(readFileSync(join(build, 'cut.json'), 'utf8')); c2.segs[1].transition = 'zoom'; writeFileSync(join(build, 'cut.json'), JSON.stringify(c2));
    const r2 = PC.run(build); assert.ok(!r2.checks.some(x => x.id === 'face'), 'cut edited after the render: not counted');
  });
  await t('an agent\'s looked-at checks sit beside the measured ones; the command line', () => {
    const { jobs, build } = job('cli', { plan: P(p => { p.filters = { ids: ['mono'], when: 'cta' }; }), cut: { finish: 'mono' } });
    const out = execFileSync(process.execPath, [join(ROOT, 'kit', 'plan-check.mjs'), 'check', '--name', 'cli', '--jobs', jobs, '--fix'], { encoding: 'utf8' });
    assert.match(out, /fixed \(round 1\): Filters \(mono\) now show only on the call to action/); assert.match(out, /Render again/);
    const lf = join(TMP, 'looked.json'); writeFileSync(lf, JSON.stringify([{ id: 'title-1', selection: 'Title: slam entrance', ok: false, note: 'The title comes in without the slam.', time: 5.1 }]));
    const rep = JSON.parse(execFileSync(process.execPath, [join(ROOT, 'kit', 'plan-check.mjs'), 'report', '--name', 'cli', '--jobs', jobs, '--looked', lf], { encoding: 'utf8' }));
    assert.strictEqual(rep.looked[0].measured, false); assert.ok(rep.checks.length, 'measured rows stay');
    assert.throws(() => PC.run(join(TMP, 'jobs', 'none', 'build')), /make a draft first/);
    assert.throws(() => execFileSync(process.execPath, [join(ROOT, 'kit', 'plan-check.mjs'), 'check', '--name', '../../x', '--jobs', jobs], { stdio: 'pipe' }), /status 2|Command failed/);
  });
  await t('no word times: nothing made up is written into the cut; edited filters, glitch shakes and a missing call to action', () => {
    const { build } = job('nowords', { plan: P(p => { p.words.keyWords.level = 'strong'; p.filters = { ids: ['mono'], when: 'hook' }; }) });
    rmSync(join(TMP, 'clips-nowords', 'clips.json'));
    const r = PC.run(build, { fix: true }); assert.strictEqual(r.checks.find(c => c.id === 'filters').ok, null, 'timing not checked without words');
    const cut = JSON.parse(readFileSync(join(build, 'cut.json'), 'utf8')); assert.ok(cut.segs.every(x => !x.section), 'no made-up sections saved: ' + JSON.stringify(cut.segs.map(x => x.section)));
    assert.ok(r.checks.find(c => c.id === 'key-words').ok, 'the key words fix still ran');
    const { build: b2 } = job('edf', { plan: P(p => { p.filters = { ids: [], when: 'whole' }; }) });
    const c2 = JSON.parse(readFileSync(join(b2, 'cut.json'), 'utf8')); c2.segs[3].finish = 'warm'; c2.edited = { finishes: [3] }; writeFileSync(join(b2, 'cut.json'), JSON.stringify(c2));
    assert.ok(PC.run(b2, { fix: true }).checks.find(c => c.id === 'filters').ok); assert.strictEqual(JSON.parse(readFileSync(join(b2, 'cut.json'), 'utf8')).segs[3].finish, 'warm', 'your own filter stays');
    const { build: b3 } = job('gl', { plan: P(p => { p.transitions = { ids: [], when: 'every-cut' }; }), cut: { hits: [[4.02, 14], [10, 10]] } });
    const g1 = PC.run(b3); assert.strictEqual(g1.checks.find(c => c.id === 'transitions').ok, false, 'a glitch shake at a seam is not a straight cut');
    PC.run(b3, { fix: true }); assert.deepStrictEqual(JSON.parse(readFileSync(join(b3, 'cut.json'), 'utf8')).hits, [[10, 10]], 'only the seam shake goes');
    // the caption glitches (captions.js glitchAt) and the shakes held aside (cut.heldHits) count too, and the fix takes them off
    const { build: b5 } = job('gl2', { plan: P(p => { p.transitions = { ids: [], when: 'every-cut' }; }), cut: { heldHits: [[8.05, 12]] }, caps: { glitchAt: [12, 2.5] } });
    assert.strictEqual(PC.run(b5).checks.find(c => c.id === 'transitions').ok, false, 'held and caption shakes at seams are caught');
    assert.ok(PC.run(b5, { fix: true }).checks.find(c => c.id === 'transitions').ok);
    assert.ok(!('heldHits' in JSON.parse(readFileSync(join(b5, 'cut.json'), 'utf8')))); assert.deepStrictEqual(PC.readCaptions(join(b5, 'captions.js')).glitchAt, [2.5]);
    const { build: b4 } = job('ctaonly', { plan: P(p => { p.filters = { ids: ['mono'], when: 'cta' }; }) });
    const c4 = JSON.parse(readFileSync(join(b4, 'cut.json'), 'utf8')); c4.segs = c4.segs.slice(0, 4); writeFileSync(join(b4, 'cut.json'), JSON.stringify(c4));
    const f4 = PC.run(b4).checks.find(c => c.id === 'filters'); assert.strictEqual(f4.ok, false); assert.match(f4.note, /nowhere to go/);
  });
  // ---- the B-roll brain's rows (kit/brain.cjs check): a draft the brain planned, with or without a builder plan ----
  const require = createRequire(import.meta.url), B = require('../kit/brain.cjs'), BS = require('../kit/broll-slots.cjs'), SEC = require('../kit/sections.cjs');
  const FX = JSON.parse(readFileSync(join(ROOT, 'tests', 'fixtures', 'brain', 'educational.json'), 'utf8'));
  // the educational fixture as a drafted job: one take, one piece, build/plan.json as kit/reel.cjs writes it
  function brainJob(name, { builder = false, change = null, cut = {}, caps = {}, type = null } = {}) {
    const jobs = join(TMP, 'jobs'), build = join(jobs, name, 'build'), clips = join(TMP, 'clips-' + name); mkdirSync(build, { recursive: true }); mkdirSync(clips, { recursive: true });
    const words = FX.words.map(([start, end, word]) => ({ start, end, word })), len = +(words[words.length - 1].end + 0.3).toFixed(3);
    writeFileSync(join(clips, 'clips.json'), JSON.stringify({ clips: [{ file: 'take.mp4', words: FX.words }] }));
    const full = B.plan({ job: name, words, len, bounds: SEC.bounds(words, len), point: FX.point, type, can: { chrome: true } }), { slots, ...brain } = full;
    const plan = { version: 1, mode: 'brain', broll: BS.forBrain(full, words), brain }; if (change) change(plan);
    writeFileSync(join(build, 'plan.json'), JSON.stringify(plan));
    // the punch-ins as picture-only cuts of the one take
    const edges = [0, ...plan.brain.punches.map(x => x.at), len], segs = edges.slice(1).map((e, i) => ({ file: join(clips, 'take.mp4'), in: edges[i], out: e, ...(i ? { recut: true } : {}) }));
    writeFileSync(join(build, 'cut.json'), JSON.stringify({ segs, ...cut }));
    writeFileSync(join(build, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ flips: [{ start: 0.2, end: 2, text: 'hello', mode: 0 }], ...caps }) + ';\n');
    if (builder) writeFileSync(join(build, 'video-plan.json'), JSON.stringify(builder === true ? blank() : builder));
    return { build, plan, len };
  }
  // and after them the safe-area row, which every check carries (kit/safe-areas; tests/safe-areas.test.cjs has its own cases)
  const NEW = ['brain-words', 'brain-count', 'brain-ceiling', 'brain-share', 'brain-license', 'brain-takeovers', 'brain-face', 'brain-echo', 'safe-area'];
  const failed = build => PC.run(build).checks.filter(c => c.ok === false).map(c => c.id);
  await t('the brain rows: all green on a good draft, shown with no builder plan, and run by themselves at the end of a draft', () => {
    const { build } = brainJob('bgood');
    assert.ok(!existsSync(join(build, 'video-plan.json')));
    const auto = PC.autoRun(build); assert.deepStrictEqual(auto.checks.map(c => c.id), NEW); assert.ok(auto.checks.every(c => c.ok === true && c.measured && c.note && !/\u2014/.test(c.note + c.selection)), JSON.stringify(auto.checks.filter(c => !c.ok)));
    assert.deepStrictEqual(JSON.parse(readFileSync(join(build, 'plan-check.json'), 'utf8')).checks.map(c => c.id), NEW, 'written to build/plan-check.json'); assert.strictEqual(auto.planSig, null);
    assert.deepStrictEqual(PC.run(build).checks.map(c => c.id), NEW, 'Check the plan works with no builder plan');
    // with a builder plan the brain rows sit after the plan's own
    const both = PC.run(brainJob('bboth', { builder: true }).build).checks.map(c => c.id); assert.ok(both.includes('key-words') && NEW.every(id => both.includes(id)) && both.indexOf('key-words') < both.indexOf('brain-words'));
    // a draft the brain did not plan: no rows, no auto run, and the check still asks for a builder plan
    const { build: plain } = job('bplain'); rmSync(join(plain, 'video-plan.json'));
    assert.strictEqual(PC.autoRun(plain), null); assert.ok(!existsSync(join(plain, 'plan-check.json'))); assert.throws(() => PC.run(plain), /no plan for this video/);
    assert.ok(!PC.run(job('bold').build).checks.some(c => /^brain-/.test(c.id)), 'a builder plan with no brain: the rows it always had');
    // the next draft of the same video is one the brain did not plan: its old rows go; a builder report stays
    rmSync(join(build, 'plan.json')); assert.strictEqual(PC.autoRun(build), null); assert.ok(!existsSync(join(build, 'plan-check.json')), 'the old brain report is gone');
    const { build: old } = job('bkeep'); PC.run(old); assert.strictEqual(PC.autoRun(old), null); assert.ok(existsSync(join(old, 'plan-check.json')), 'a builder report is kept');
  });
  await t('the brain rows: each fails on a crafted bad draft', () => {
    const one = (name, opts, id, re) => { const { build } = brainJob(name, opts), r = PC.run(build), row = r.checks.find(c => c.id === id); assert.ok(row && row.ok === false && re.test(row.note), `${id}: ${JSON.stringify(r.checks.filter(c => !c.ok))}`); return r.checks.filter(c => c.ok === false).map(c => c.id); };
    const w20 = (FX.words[20][0] + FX.words[20][1]) / 2;
    one('bw1', { change: p => { p.broll[0].start = w20; } }, 'brain-words', /inside a word/);
    { const { build } = brainJob('bw2'), c = JSON.parse(readFileSync(join(build, 'cut.json'), 'utf8')); c.segs[1].in += 0.4; writeFileSync(join(build, 'cut.json'), JSON.stringify(c)); assert.ok(failed(build).includes('brain-words'), 'a picture cut that drops audio'); }
    assert.deepStrictEqual(one('bcount', { change: p => { p.broll = []; p.brain.overs = p.brain.overs.slice(0, 1); } }, 'brain-count', /1 shots/).filter(id => id !== 'brain-ceiling'), ['brain-count']);
    one('bceil', { change: p => { p.brain.punches = []; p.brain.overs = p.brain.overs.slice(0, 1); p.broll = p.broll.slice(0, 1); } }, 'brain-ceiling', /nothing changes on screen from/);
    one('bshare', { change: p => { Object.assign(p.broll[0], { layout: 'cutaway', start: 3, end: 3 + p.brain.len * 0.7 }); } }, 'brain-share', /70 percent/);
    one('btake', { change: p => { const o = [...p.broll, ...p.brain.overs].find(x => x.takeover), q = p.brain.overs.find(x => !x.takeover && x.start > o.end); Object.assign(q, { layout: 'takeover', takeover: true, start: o.end + 1, end: o.end + 2 }); } }, 'brain-takeovers', /under 4 s apart/);
    one('bface', { change: p => { Object.assign(p.broll[0], { layout: 'cutaway', start: 0.3, end: 1.4 }); } }, 'brain-face', /first 1.2 s/);
    one('becho', { change: p => { const o = p.brain.overs.find(x => x.type === 'kinetic'); o.spec = { text: p.brain.beats[o.beat - 1].text }; } }, 'brain-echo', /repeat most of the line/);
    const ins = lic => [{ file: 'a.mp4', at: 9, dur: 2, place: 'full', src: { stage: 'search', source: 'openverse', ...(lic ? { license: { id: lic } } : {}) } }];
    one('blic1', { cut: { inserts: ins('cc-by-nc-4.0') } }, 'brain-license', /cc-by-nc-4.0, which we do not use/); one('blic2', { cut: { inserts: ins(null) } }, 'brain-license', /no license on record/);
    for (const [k, lic] of ['CC-BY-4.0', 'cc0', 'pexels'].entries()) assert.ok(!failed(brainJob('blok' + k, { cut: { inserts: ins(lic) } }).build).includes('brain-license'), lic);
    assert.ok(!failed(brainJob('blup', { cut: { inserts: [{ file: 'mine.mp4', at: 9, dur: 2, place: 'full', src: { stage: 'vault', source: 'upload' } }, { file: 'card.mp4', at: 14, dur: 2, place: 'full' }] } }).build).includes('brain-license'), 'your own files and our cards need no license');
  });
  await t('repo mode: a card that is only text, a takeover or a full-screen card fails the repo rule row', () => {
    const on = P(p => { p.content.repoFeature = true; p.content.repos = ['https://github.com/demo/tool']; }), repoShot = { file: 'y.png', at: 8, dur: 2, place: 'frame', repo: true };
    const note = (name, cut, caps = {}) => { const row = PC.run(job(name, { plan: on, cut, caps }).build).checks.find(x => x.id === 'repo-rule'); return row && row.ok === false ? row.note : row ? 'ok' : 'no row'; };
    assert.match(note('rt1', { inserts: [repoShot, { file: 'k.mp4', at: 4, dur: 2, place: 'top', type: 'kinetic' }] }), /At 4\.0 s: a card that is only text/);
    for (const type of ['quote', 'headline', 'list']) assert.match(note('rt-' + type, { inserts: [{ file: 'k.mp4', at: 4, dur: 2, place: 'top', type }] }), /only text/);
    assert.match(note('rt2', { inserts: [repoShot, { file: 'k.mp4', at: 5, dur: 2, place: 'top', type: 'counter', takeover: true }] }), /a full-screen takeover/);
    assert.match(note('rt3', { inserts: [repoShot] }, { flips: [{ start: 6, end: 8, mode: 8, bg: 'olive' }] }), /At 6\.0 s: a full-screen card/);
    assert.match(note('rt4', {}, { flips: [{ start: 6, end: 8, mode: 8, bg: 'olive' }] }), /a full-screen card/, 'with no inserts at all');
    assert.strictEqual(note('rt5', { inserts: [repoShot, { file: 'm.mp4', at: 4, dur: 2, place: 'top', type: 'mockup' }] }), 'ok', 'a drawn screen in the card is fine');
    // repo mode off: none of this is the repo rule's business
    assert.strictEqual(PC.run(job('rt6').build).checks.some(x => x.id === 'repo-rule'), false);
    assert.ok(!PC.run(job('rt7', { cut: { inserts: [{ file: 'k.mp4', at: 4, dur: 2, place: 'full', type: 'kinetic', takeover: true }] }, caps: { flips: [{ start: 6, end: 8, mode: 8 }] } }).build).checks.some(x => x.id === 'repo-rule'), 'takeovers are fine outside repo mode');
  });
  console.log(`\nplan check: ${n} tests passed`);
} finally { rmSync(TMP, { recursive: true, force: true }); }
