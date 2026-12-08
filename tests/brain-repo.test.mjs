// The B-roll brain in repo mode: it never plans B-roll there. Repo mode keeps its own planner (kit/repo-broll.mjs),
// so the brain gives no slots, no graphics and no full-screen card, only pacing and punch-ins, and Studio does not
// even pass --brain to the reel. With the flag off nothing is passed at all.
// Run: node tests/brain-repo.test.mjs   (npm run check runs it too)
process.env.STUDIO_MODE = 'gated'; // The legacy automatic B-roll brain and its repo exception.
import assert from 'assert';
import { readFileSync, mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), require = createRequire(import.meta.url);
const STATE = mkdtempSync(join(tmpdir(), 'brain-repo-test-')); process.env.STUDIO_DIR = join(STATE, 'studio');
const B = require('../kit/brain.cjs'), BS = require('../kit/broll-slots.cjs'), SEC = require('../kit/sections.cjs');
const { repoRuleBreaks } = await import('../kit/repo-broll.mjs'), C = await import('../kit/studio/core.mjs');
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok ' + name); };
const load = id => { const x = JSON.parse(readFileSync(join(ROOT, 'tests', 'fixtures', 'brain', id + '.json'), 'utf8')), words = x.words.map(([start, end, word]) => ({ start, end, word })); return { ...x, words, len: words[words.length - 1].end + 0.3 }; };

try {
  t('repo mode gives no slots, no graphics and no takeover; punch-ins and pace only', () => {
    for (const id of ['repo', 'educational', 'promo', 'entertainment']) for (const energy of [null, ...B.ENERGIES]) {
      const f = load(id), p = B.plan({ job: id, words: f.words, len: f.len, bounds: SEC.bounds(f.words, f.len), point: f.point, type: 'promo', energy, repo: { on: true, layout: 'split' } });
      assert.deepStrictEqual([p.type, p.typeBy, p.slots.length, p.overs.length, p.stats.shots, p.stats.takeovers], ['repo', 'repo', 0, 0, 0, 0], id);
      assert.ok(p.punches.length >= 1 && p.pace.ceiling > 0, 'pacing still works');
      assert.ok(p.beats.every(b => ['face', 'punch'].includes(b.show.layout)), 'every line stays on the presenter');
      const slots = BS.forBrain(p, f.words), inserts = slots.map(s => BS.insertOf({ ...s, file: '/x/a.mp4' })).filter(Boolean);
      assert.deepStrictEqual(slots, []); assert.deepStrictEqual(repoRuleBreaks(inserts), []);
      assert.deepStrictEqual(B.flips(p), [], 'no mode 8 card and no plain text graphic');
      const rows = B.check(p, null, null, { words: f.words }); assert.ok(rows.some(r => r.id === 'repo-rule' && r.ok)); assert.deepStrictEqual(rows.filter(r => !r.ok), []);
    }
  });
  t('the repo rule row catches a slot, a full-screen card and plain text if one ever got through', () => {
    const f = load('educational'), p = B.plan({ job: 'x', words: f.words, len: f.len, bounds: SEC.bounds(f.words, f.len) });
    assert.ok(p.slots.length && p.overs.length);
    const row = B.check({ ...p, repo: true }, null, null, { words: f.words }).find(r => r.id === 'repo-rule'); assert.ok(row && !row.ok && /slot|text|card/.test(row.detail), JSON.stringify(row));
    assert.ok(repoRuleBreaks(BS.forBrain(p, f.words).filter(s => s.kind === 'full').map(s => BS.insertOf({ ...s, file: '/x/a.mp4' }))).length >= 1, 'a full-screen insert is a break in repo mode');
    assert.ok(!B.check(p, null, null, { words: f.words }).some(r => r.id === 'repo-rule'), 'no row outside repo mode');
  });
  t('Studio passes --brain by default (v2.0), not with STUDIO_BRAIN=0, and never in repo mode', () => {
    const s = C.defaultState(), has = st => C.compose(st).args.includes('--brain');
    delete process.env.STUDIO_BRAIN; assert.ok(has(s), 'on by default');
    process.env.STUDIO_BRAIN = '0'; assert.ok(!has(s), 'STUDIO_BRAIN=0 turns it off');
    process.env.STUDIO_BRAIN = '1'; assert.ok(has(s));
    assert.ok(!has({ ...s, videoPlan: { content: { repoFeature: true, repos: ['https://github.com/a/b'] } } }), 'repo mode plans its own B-roll');
    assert.ok(has({ ...s, videoPlan: { content: { repoFeature: true, repos: [] } } }), 'repo mode with no repo is not repo mode');
    delete process.env.STUDIO_BRAIN;
    // the reel inherits Studio's environment, so it must not read the variable itself: only the flag turns the brain on
    assert.ok(!/STUDIO_BRAIN\s*===/.test(readFileSync(join(ROOT, 'kit', 'reel.cjs'), 'utf8')), 'kit/reel.cjs reads only --brain');
  });
  console.log(`\nbrain in repo mode: ${n} tests passed`);
} finally { rmSync(STATE, { recursive: true, force: true }); }
