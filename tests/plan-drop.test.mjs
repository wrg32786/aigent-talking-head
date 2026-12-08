// The plan the agent edits is the plan the plan check reads (lap4a, 2026-12-05: the person dropped the big name over their Skool page, the agent changed
// the plan twice with studio_plan_video { beats, message } and the check still said the title was missing). A change sent with the person's yes was thrown
// away: the yes alone was recorded. Through the agent's own tool (kit/studio/beat-plan.mjs plan), a dropped title must leave the plan, the word edits
// and the planned lines of kit/plan-fidelity, so its flag clears.
// Run: node tests/plan-drop.test.mjs   (part of npm run check; needs nothing but Node)
process.env.STUDIO_MODE = 'gated'; // Legacy beat-plan retention and repair.
import assert from 'assert';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), ROOT = dirname(dirname(fileURLToPath(import.meta.url))), work = mkdtempSync(join(tmpdir(), 'plan-drop-')), JOB = `plan-drop-${process.pid}`;
process.env.STUDIO_DIR = join(work, 'studio');
const C = await import('../kit/studio/core.mjs'), BP = await import('../kit/studio/beat-plan.mjs'), NOTES = await import('../kit/studio/notes.mjs');
const PF = require('../kit/plan-fidelity/index.cjs'), WE = require('../kit/word-edits.cjs');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
const LINES = ['They bake our bread, frost our cakes, and box our orders.', 'crumb-os is their operating system.', 'We teach this in The Crumb Club, so your shop can run while you\'re away.', 'Comment BREAD.'];
const WORDS = []; let at = 0.1; LINES.forEach(l => { for (const w of l.split(' ')) { WORDS.push({ start: +at.toFixed(3), end: +(at + 0.28).toFixed(3), word: w }); at += 0.34; } at += 0.3; });
let k = 0; const beats = LINES.map((said, i) => { const ws = WORDS.slice(k, k += said.split(' ').length); return { n: i + 1, start: ws[0].start, end: ws[ws.length - 1].end, said }; });
const dir = join(ROOT, 'jobs', JOB), build = join(dir, 'build');
const say = (s, id, text) => ({ ...s, chat: [...(s.chat || []), { id, role: 'user', from: 'ui', to: 'agent', text, at: new Date(Date.now() + 5).toISOString() }] });
// the lap's plan: the brand line with its name big (the planner alone keeps this line quiet before the ask)
const NAME = { beats: [{ n: 3, class: 'brand', hero: 'Crumb Club', fires: [{ id: 'titleBuild:word', say: 'Crumb Club', why: 'the name of the club' }] }] };
const club = () => PF.linesFor(build).find(L => L.n === 3), titleOn3 = () => WE.read(dir).titles.some(e => /Crumb Club/.test(e.say));
const missing = () => PF.judge([club()], [{ words: new Map(), seen: new Set(), list: null, twice: new Set() }]).filter(f => f.drift === 'hero-missing'); // nothing big drawn on the line

try {
  mkdirSync(build, { recursive: true }); writeFileSync(join(dir, 'names.json'), JSON.stringify({ version: 1, names: ['crumb-os', 'The Crumb Club', 'BREAD'] }));
  writeFileSync(join(build, 'cut.json'), JSON.stringify({ segs: [{ file: 'take.mp4', in: 0, out: +(at + 0.5).toFixed(2) }], tail: 0.3 }));
  writeFileSync(join(build, 'words.json'), JSON.stringify({ 'take.mp4': WORDS.map(w => [w.start, w.end, w.word]) }));
  const s = { ...C.defaultState(), job: JOB, output: { ...(C.defaultState().output || {}), goal: 'organic' } };
  await t('the first plan puts the club\'s name big on its line, and an empty line there is a missing hero', () => {
    const P0 = BP.plan(s, beats, NAME); assert.ok(club().titled && titleOn3(), JSON.stringify(P0.plan.beats.map(b => [b.n, b.plain, b.fires.map(f => f.id), b.sense.size]))); assert.strictEqual(missing().length, 1);
  });
  await t('lap4a: the agent drops the title with the person\'s yes in the same call; the plan, the word edits and the check follow', () => {
    const r = BP.plan(say(s, 40, 'yes drop the big name on card 4'), beats, { beats: [{ n: 3, fires: [], plain: 'they dropped the big name: their page carries it' }], message: 40 });
    assert.strictEqual(r.agreed, 40, 'their yes is kept too'); const b = NOTES.read(JOB).plan.beats.find(x => x.n === 3);
    assert.deepStrictEqual([b.fires.length, !!b.plain, NOTES.read(JOB).plan.ok], [0, true, 40]);
    assert.deepStrictEqual([club().titled, titleOn3(), missing().length], [false, false, 0]);
  });
  await t('a line made plain with no fires named drops its titles too, so the board draws what the plan says', () => {
    BP.plan(s, beats, NAME); assert.ok(club().titled);
    BP.plan(s, beats, { beats: [{ n: 3, plain: 'no big name here, they said' }] });
    assert.deepStrictEqual([NOTES.read(JOB).plan.beats.find(x => x.n === 3).fires.length, titleOn3(), missing().length], [0, false, 0]);
  });
  await t('a yes from before the plan they last saw is still refused, and then nothing changes', () => {
    BP.plan(s, beats, NAME); const old = { ...s, chat: [{ id: 3, role: 'user', from: 'ui', text: 'ok', at: new Date(Date.now() - 60e3).toISOString() }] };
    assert.throws(() => BP.plan(old, beats, { beats: [{ n: 3, fires: [], plain: 'x' }], message: 3 }), /from before this plan/); assert.ok(club().titled);
  });
  console.log(`\nplan drop: ${n} tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); rmSync(dir, { recursive: true, force: true }); }
